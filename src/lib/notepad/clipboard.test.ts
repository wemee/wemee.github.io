import { describe, it, expect } from 'vitest';
import {
    stripBackground,
    stripAllStyling,
    sanitizeFragmentToHtml,
    sanitizePastedHtml,
    findSoleImage,
    pasteAs,
    safeFragment,
} from './clipboard';

// Build a DocumentFragment from an HTML string. <template>.content is itself
// a DocumentFragment, which is exactly what range.cloneContents() returns.
function makeFragment(html: string): DocumentFragment {
    const template = document.createElement('template');
    template.innerHTML = html;
    return template.content;
}

describe('stripBackground', () => {
    it('removes background-color, background, and background-image', () => {
        const el = document.createElement('div');
        el.setAttribute(
            'style',
            'color:red; background-color:blue; background-image:url(a.png)'
        );
        stripBackground(el);

        expect(el.style.backgroundColor).toBe('');
        expect(el.style.backgroundImage).toBe('');
        expect(el.getAttribute('style') ?? '').not.toMatch(/background/i);
        // unrelated styles survive
        expect(el.style.color).toBe('red');
    });

    it('strips the shorthand `background` form', () => {
        const el = document.createElement('div');
        el.setAttribute('style', 'background: red');
        stripBackground(el);
        expect(el.getAttribute('style') ?? '').not.toMatch(/background/i);
    });

    it('is a no-op when no background is set', () => {
        const el = document.createElement('div');
        el.style.color = 'red';
        stripBackground(el);
        expect(el.style.color).toBe('red');
    });
});

describe('stripAllStyling', () => {
    it('removes both style and class attributes', () => {
        const el = document.createElement('div');
        el.setAttribute('style', 'color:red');
        el.setAttribute('class', 'foo bar');
        stripAllStyling(el);
        expect(el.hasAttribute('style')).toBe(false);
        expect(el.hasAttribute('class')).toBe(false);
    });

    it('does not affect other attributes', () => {
        const el = document.createElement('img');
        el.setAttribute('src', 'data:image/png;base64,X');
        el.setAttribute('style', 'border:1px solid');
        el.setAttribute('class', 'big');
        stripAllStyling(el);
        expect(el.getAttribute('src')).toBe('data:image/png;base64,X');
    });
});

describe('sanitizeFragmentToHtml — keepStyles = true', () => {
    it('strips background-color from inline style', () => {
        const f = makeFragment(
            '<span style="background-color:yellow; color:red">hi</span>'
        );
        const html = sanitizeFragmentToHtml(f, true);
        expect(html).not.toMatch(/background/i);
        expect(html).toMatch(/color:\s*red/);
    });

    it('strips shorthand `background`', () => {
        const f = makeFragment(
            '<span style="background:linear-gradient(red,blue)">hi</span>'
        );
        const html = sanitizeFragmentToHtml(f, true);
        expect(html).not.toMatch(/background/i);
    });

    it('strips background-image', () => {
        const f = makeFragment(
            '<span style="background-image:url(x.png)">hi</span>'
        );
        const html = sanitizeFragmentToHtml(f, true);
        expect(html).not.toMatch(/background/i);
    });

    it('also strips background from nested elements', () => {
        const f = makeFragment(
            '<span style="background-color:#222">' +
                '<strong style="color:white; background-color:#444">text</strong>' +
                '</span>'
        );
        const html = sanitizeFragmentToHtml(f, true);
        expect(html).not.toMatch(/background/i);
        expect(html).toMatch(/<strong/);
        expect(html).toMatch(/color:\s*white/);
    });

    it('preserves <strong> and <em> tags', () => {
        const f = makeFragment('<strong><em>hi</em></strong>');
        const html = sanitizeFragmentToHtml(f, true);
        expect(html).toContain('<strong');
        expect(html).toContain('<em');
    });

    it('preserves <img> with src', () => {
        const f = makeFragment(
            '<img src="data:image/png;base64,iVBOR" alt="">'
        );
        const html = sanitizeFragmentToHtml(f, true);
        expect(html).toContain('src="data:image/png');
    });
});

describe('sanitizeFragmentToHtml — keepStyles = false', () => {
    it('removes the style attribute entirely', () => {
        const f = makeFragment(
            '<span style="color:red; font-weight:bold">hi</span>'
        );
        const html = sanitizeFragmentToHtml(f, false);
        expect(html).not.toContain('style=');
        expect(html).toContain('>hi<');
    });

    it('removes the class attribute', () => {
        const f = makeFragment('<span class="foo">hi</span>');
        const html = sanitizeFragmentToHtml(f, false);
        expect(html).not.toContain('class=');
    });

    it('keeps <img> with src but drops its class', () => {
        const f = makeFragment(
            '<p>hi <img src="data:image/png;base64,X" class="floating"></p>'
        );
        const html = sanitizeFragmentToHtml(f, false);
        expect(html).toContain('<img');
        expect(html).toContain('src="data:image/png');
        expect(html).not.toContain('class=');
    });

    it('keeps semantic tags but drops their inline styles', () => {
        const f = makeFragment(
            '<strong style="color:red"><em style="font-style:italic">hi</em></strong>'
        );
        const html = sanitizeFragmentToHtml(f, false);
        expect(html).toContain('<strong');
        expect(html).toContain('<em');
        expect(html).not.toContain('color');
        expect(html).not.toContain('font-style');
    });
});

describe('sanitizeFragmentToHtml — input isolation', () => {
    it('does not mutate the input fragment', () => {
        const f = makeFragment(
            '<span style="background-color:red; color:blue">hi</span>'
        );
        const styleBefore = (f.firstChild as HTMLElement).getAttribute('style');
        sanitizeFragmentToHtml(f, true);
        const styleAfter = (f.firstChild as HTMLElement).getAttribute('style');
        expect(styleAfter).toBe(styleBefore);
    });
});

describe('sanitizePastedHtml', () => {
    it('strips inline color (the gsheet-black-on-dark-bg bug)', () => {
        const html =
            '<span style="color:#000000; background-color:#ffffff">cell</span>';
        const out = sanitizePastedHtml(html);
        expect(out).not.toMatch(/color/i);
        expect(out).not.toMatch(/background/i);
        expect(out).toContain('>cell<');
    });

    it('strips class attributes (MsoNormal etc.)', () => {
        const out = sanitizePastedHtml('<p class="MsoNormal">x</p>');
        expect(out).not.toContain('class=');
        expect(out).toContain('<p');
    });

    it('removes <style>, <link>, <script>, <meta> entirely', () => {
        const out = sanitizePastedHtml(
            '<style>.a{color:red}</style>' +
                '<link rel="stylesheet" href="x.css">' +
                '<script>alert(1)</script>' +
                '<meta charset="utf-8">' +
                '<p>kept</p>'
        );
        expect(out).not.toMatch(/<style/i);
        expect(out).not.toMatch(/<link/i);
        expect(out).not.toMatch(/<script/i);
        expect(out).not.toMatch(/<meta/i);
        expect(out).toContain('<p>kept</p>');
    });

    it('preserves semantic structure (p, br, strong, em, ul, li)', () => {
        const out = sanitizePastedHtml(
            '<p style="color:red"><strong>bold</strong> and <em>italic</em></p>' +
                '<ul><li>one</li><li>two</li></ul>'
        );
        expect(out).toContain('<p');
        expect(out).toContain('<strong>bold</strong>');
        expect(out).toContain('<em>italic</em>');
        expect(out).toContain('<ul>');
        expect(out).toContain('<li>one</li>');
        expect(out).not.toContain('color');
    });

    it('preserves <img src> but drops its inline style', () => {
        const out = sanitizePastedHtml(
            '<img src="data:image/png;base64,X" style="width:99px" class="x">'
        );
        expect(out).toContain('src="data:image/png');
        expect(out).not.toContain('style=');
        expect(out).not.toContain('class=');
    });
});

describe('findSoleImage', () => {
    it('returns the img when the fragment is just one image', () => {
        const f = makeFragment('<img src="data:image/png;base64,X">');
        const result = findSoleImage(f);
        expect(result).not.toBeNull();
        expect(result?.getAttribute('src')).toBe('data:image/png;base64,X');
    });

    it('returns the img when wrapped in <p>', () => {
        const f = makeFragment('<p><img src="data:image/png;base64,X"></p>');
        expect(findSoleImage(f)).not.toBeNull();
    });

    it('treats whitespace-only surrounding text as empty', () => {
        const f = makeFragment(
            '<p>   <img src="data:image/png;base64,X">   </p>'
        );
        expect(findSoleImage(f)).not.toBeNull();
    });

    it('returns null when there is real text alongside the image', () => {
        const f = makeFragment(
            '<p>hello <img src="data:image/png;base64,X"></p>'
        );
        expect(findSoleImage(f)).toBeNull();
    });

    it('returns null when there are multiple images', () => {
        const f = makeFragment(
            '<img src="data:image/png;base64,a"><img src="data:image/png;base64,b">'
        );
        expect(findSoleImage(f)).toBeNull();
    });

    it('returns null when there is no image', () => {
        const f = makeFragment('<p>just text</p>');
        expect(findSoleImage(f)).toBeNull();
    });

    it('does not consume the input fragment', () => {
        const f = makeFragment('<img src="data:image/png;base64,X">');
        findSoleImage(f);
        expect(f.childNodes.length).toBeGreaterThan(0);
    });
});

describe('會跑的東西一律拿掉', () => {
    const html = (h: string) => {
        const div = document.createElement('div');
        div.append(safeFragment(h));
        return div.innerHTML;
    };

    it('事件屬性、script、iframe、javascript: 都不留', () => {
        expect(html('<img src="x" onerror="alert(1)">')).toBe('<img src="x">');
        expect(html('<script>alert(1)</script><iframe src="//a"></iframe>好')).toBe('好');
        expect(html('<a href=" java\nscript:alert(1)">按</a>')).toBe('<a>按</a>');
    });
    it('SVG 動畫不能事後把連結換成 javascript:', () => {
        for (const tag of ['animate', 'set', 'animateTransform', 'animateMotion']) {
            const out = html(`<svg><a href="https://a.tw/"><${tag} attributeName="href" values="javascript:alert(1)" to="javascript:alert(1)"></${tag}><text y="20">x</text></a></svg>`);
            expect(out).toBe('<svg><a href="https://a.tw/"><text y="20">x</text></a></svg>');
        }
    });
    it('舊筆記的樣式、圖片、連結照舊', () => {
        const old = '<div style="color:red">a</div><img src="data:image/png;base64,X"><a href="https://a.tw/">b</a>';
        expect(html(old)).toBe(old);
    });
});

describe('Google 文件', () => {
    it('整包的 <b font-weight:normal> 拆掉，真的粗體留著', () => {
        const out = sanitizePastedHtml(
            '<b style="font-weight:normal;" id="docs-internal-guid-1"><p><span style="font-weight:400">一般</span><span style="font-weight:700">重點</span></p></b>'
        );
        expect(out).toBe('<p><span>一般</span><span><b>重點</b></span></p>');
    });
});

describe('pasteAs — 剪貼簿同時有好幾份時挑哪一份', () => {
    it('截圖是圖', () => expect(pasteAs('', '', 1)).toBe('images'));
    it('網頁「複製圖片」用檔案，不用連到別人網站的網址', () => {
        expect(pasteAs('<meta charset="utf-8"><img src="https://a.tw/1.png">', '', 1)).toBe('images');
    });
    it('Excel 附的那張圖不要，要字', () => {
        expect(pasteAs('<table><tr><td>米</td></tr></table>', '米', 1)).toBe('html');
    });
    it('只有文字就是文字', () => expect(pasteAs('', 'a', 0)).toBe('text'));
    it('空的什麼都不做', () => expect(pasteAs('', '', 0)).toBeNull());
});
