/**
 * 一段演出：照順序 await 的劇本，任何時候都能被打斷。
 * 打斷不是停在半路，是把剩下的等待全部跳過，讓劇本自己走到最後的樣子。
 */
interface Wait { left: number; total: number; each?: (k: number) => void; done: () => void }

export class Act {
  private waits: Wait[] = [];
  private skipped = false;
  private rushed = false;
  /** 這一段演了幾秒 */
  age = 0;

  /** 新的一段開始：上一段被跳過，這一段還是要演 */
  scene(): void {
    this.skipped = this.rushed;
    this.age = 0;
  }

  /** 等這麼多秒；each 每一幀收到 0～1，最後一定會收到 1 */
  wait(seconds: number, each?: (k: number) => void): Promise<void> {
    return new Promise((done) => {
      if (this.skipped || seconds <= 0) {
        each?.(1);
        done();
      } else {
        each?.(0);
        this.waits.push({ left: seconds, total: seconds, each, done });
      }
    });
  }

  update(dt: number): void {
    this.age += dt;
    const over = this.waits.filter((w) => (w.left -= dt) <= 0);
    this.waits = this.waits.filter((w) => w.left > 0);
    for (const w of this.waits) w.each?.(1 - w.left / w.total);
    for (const w of over) {
      w.each?.(1);
      w.done();
    }
  }

  /** 跳過這一段 */
  skip(): void {
    this.skipped = true;
    for (const w of this.waits.splice(0)) {
      w.each?.(1);
      w.done();
    }
  }

  /** 要換地方了：後面每一段也都不演 */
  rush(): void {
    this.rushed = true;
    this.skip();
  }
}
