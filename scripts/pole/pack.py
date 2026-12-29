# /// script
# dependencies = ["polars", "numpy", "pyproj"]
# ///
"""台電全台電桿開放資料 → public/pole/*.bin 和測試用的抽樣。跑法見 README.md。

檔案格式寫在 src/lib/tools/pole/pack.ts 檔頭，換算參數和 grid.ts 是同一組，改一邊就要改另一邊
（測試會拿真桿子對，漏改會失敗）。
"""
import json
import sys
from pathlib import Path

import numpy as np
import polars as pl
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public/pole"
FIXTURE = ROOT / "src/lib/tools/pole/poles.fixture.json"
SAMPLE = "B9560AD43"

A, B = 0.00001549, 0.000006521
ORIGIN = {
    "A": (170000, 2750000), "B": (250000, 2750000), "C": (330000, 2750000),
    "D": (170000, 2700000), "E": (250000, 2700000), "F": (330000, 2700000),
    "G": (170000, 2650000), "H": (250000, 2650000),
    "J": (90000, 2600000), "K": (170000, 2600000), "L": (250000, 2600000),
    "M": (90000, 2550000), "N": (170000, 2550000), "O": (250000, 2550000),
    "P": (90000, 2500000), "Q": (170000, 2500000), "R": (250000, 2500000),
    "T": (170000, 2450000), "V": (170000, 2400000), "W": (250000, 2400000),
    "X": (275000, 2614000), "Y": (275000, 2564000),
}  # fmt: skip
STEP = np.array([-100, -50, -30, -20, -14, -9, -5, -2, 2, 5, 9, 14, 20, 30, 50, 100])


def ground(letter, u, v):
    """塊內公尺 → TWD97"""
    if letter == "Z":  # 編號 50–99 接在 00 的西邊
        u = np.where(u >= 40000, u - 80000, u)
        return 179823 + u + 0.01443 * v, 2676152 + v - 0.01443 * u
    if letter == "S":
        return 340396 + 0.99914 * u + 0.01534 * v, 2870914 + 0.99921 * v - 0.01551 * u
    x, y = ORIGIN[letter][0] + u, ORIGIN[letter][1] + v
    return x + 807.8 + A * x + B * y, y - 248.6 + A * y + B * x


def main(csv: str) -> None:
    raw = pl.read_csv(csv, infer_schema=False)
    df = raw.select(
        pl.col("圖號座標").str.strip_chars().str.to_uppercase().alias("code"),
        pl.col("TWD_97_X").cast(pl.Float64, strict=False).alias("x"),
        pl.col("TWD_97_Y").cast(pl.Float64, strict=False).alias("y"),
    ).filter(pl.col("code").str.contains(r"^[A-HJ-TV-Z]\d{4}[A-H][A-E]\d{2}(\d{2})?$") & pl.col("x").is_not_null())
    print(f"{len(raw)} 筆，格式正確 {len(df)} 筆")

    OUT.mkdir(parents=True, exist_ok=True)
    far, errors, samples, total = bytearray(), [], [], 0
    to_wgs = {z: Transformer.from_crs(e, 4326, always_xy=True) for z, e in ((121, 3826), (119, 3825))}
    for letter in sorted([*ORIGIN, "Z", "S"]):
        d = df.filter(pl.col("code").str.starts_with(letter))
        ch = np.array([list(c[:9].encode()) for c in d["code"]], dtype=int)
        n = ch - 48
        sheet = n[:, 1] * 1000 + n[:, 2] * 100 + n[:, 3] * 10 + n[:, 4]
        col, row = (ch[:, 5] - 65) * 10 + n[:, 7], (ch[:, 6] - 65) * 10 + n[:, 8]
        x, y = ground(letter, sheet // 100 * 800 + col * 10 + 5.0, sheet % 100 * 500 + row * 10 + 5.0)
        dx, dy = d["x"].to_numpy() - x, d["y"].to_numpy() - y
        e = np.hypot(dx, dy)
        errors.append(e)
        off = np.concatenate([np.abs(p[:, None] - STEP).argmin(1) * 16 + np.abs(q[:, None] - STEP).argmin(1)
                              for p, q in zip(np.array_split(dx, 8), np.array_split(dy, 8))]).astype(np.uint8)  # fmt: skip

        # 同一格有好幾根，留離格子最近的那根
        key = sheet * 4000 + col * 50 + row
        order = np.lexsort((e, key))
        key, off = key[order], off[order]
        keep = np.r_[True, key[1:] != key[:-1]]
        key, off = key[keep], off[keep]

        sheets, first, count = np.unique(key // 4000, return_index=True, return_counts=True)
        cell = key % 4000
        step = np.diff(cell, prepend=0)
        step[first] = cell[first]
        big = step >= 255
        at = np.cumsum(np.where(big, 3, 1)) - np.where(big, 3, 1)
        body = np.zeros(int(np.where(big, 3, 1).sum()), np.uint8)
        body[at] = np.where(big, 255, step)
        body[at[big] + 1], body[at[big] + 2] = step[big] & 255, step[big] >> 8
        data = (np.uint16(len(sheets)).tobytes() + sheets.astype("<u2").tobytes() + count.astype("<u2").tobytes()
                + np.uint32(len(body)).tobytes() + body.tobytes() + off.tobytes())  # fmt: skip
        (OUT / f"{letter}.bin").write_bytes(data)
        total += len(data)

        density = np.zeros(10000, np.uint8)
        density[sheets] = np.clip(np.ceil(np.sqrt(count) * 4), 1, 255)
        far += density.tobytes()
        nine = d.filter(pl.col("code").str.len_chars() == 9)
        for code, px, py in nine.sample(min(12, len(nine)), seed=7).iter_rows():
            lng, lat = to_wgs[119 if letter in "XYZS" else 121].transform(px, py)
            samples.append([code, round(lat, 6), round(lng, 6)])
    (OUT / "far.bin").write_bytes(far)

    code, px, py = df.filter(pl.col("code") == SAMPLE).row(0)
    lng, lat = to_wgs[121].transform(px, py)
    samples.append([code, round(lat, 6), round(lng, 6)])
    FIXTURE.write_text("[\n" + ",\n".join(json.dumps(s) for s in samples) + "\n]\n")

    e = np.concatenate(errors)
    print(f"桿牌位置與實際位置：中位 {np.median(e):.1f} 公尺，≤10 {np.mean(e <= 10):.1%}，≤20 {np.mean(e <= 20):.1%}，≤100 {np.mean(e <= 100):.1%}")
    print(f"共 {total / 1e6:.1f} MB")


main(sys.argv[1])
