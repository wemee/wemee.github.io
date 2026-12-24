// Clipboard sanitization helpers for the quick notepad.
//
// Pure logic lives here so it is testable without the page. The two
// browser-only helpers (reencodeAsPng, writeImageToClipboard) are still
// exported here for colocation, but they require a real browser environment
// (createImageBitmap / canvas / ClipboardItem) and are exercised by manual QA,
// not unit tests.

import { isBlank, parse, textOf } from './note';

// LocalStorage key for the copy-with-styles toggle.
export const KEEP_STYLES_KEY = 'wemee-notepad-keep-styles';

// Properties to clear when neutralizing a background. We list every longhand
// because (a) some CSS engines — including jsdom — leave residual longhands
// behind after `removeProperty('background')`, polluting the clipboard HTML,
// and (b) being explicit is a no-op cost in real browsers.
const BACKGROUND_PROPS = [
    'background',
    'background-color',
    'background-image',
    'background-position',
    'background-size',
    'background-repeat',
    'background-origin',
    'background-clip',
    'background-attachment',
] as const;

// Always-applied: remove anything that paints — or merely describes — a
// background, regardless of the keep-styles toggle.
export function stripBackground(el: HTMLElement): void {
    for (const prop of BACKGROUND_PROPS) {
        el.style.removeProperty(prop);
    }
}

// Plain-text mode: drop inline styles and classes entirely. `<img>` still
// keeps src/width/height attributes naturally — we only strip presentation
// hooks, not the image itself.
export function stripAllStyling(el: HTMLElement): void {
    el.removeAttribute('style');
    el.removeAttribute('class');
}

// Sanitize a cloned range fragment into the HTML string we'll put on the
// clipboard. Clones the fragment internally so callers can reuse it.
export function sanitizeFragmentToHtml(
    fragment: DocumentFragment,
    keepStyles: boolean
): string {
    const container = document.createElement('div');
    container.appendChild(fragment.cloneNode(true));

    const elements = container.querySelectorAll<HTMLElement>('*');
    elements.forEach((el) => {
        if (keepStyles) {
            stripBackground(el);
        } else {
            stripAllStyling(el);
        }
    });

    return container.innerHTML;
}

// Tags that run, load or submit something. None of them belong in a note.
// SVG 動畫也算：<animate attributeName="href" values="javascript:…"> 可以在事後把乾淨的連結換掉。
const ACTIVE = 'script, style, link, meta, base, title, iframe, frame, object, embed, applet, form > button, noscript, template, animate, set, animateTransform, animateMotion';

// Remove everything that could run code when the HTML goes into the page.
// Used for pasted HTML, imported files and notes read back from IndexedDB
// (older versions stored pastes without this check).
export function stripActive(root: ParentNode): void {
    root.querySelectorAll(ACTIVE).forEach((el) => el.remove());
    root.querySelectorAll('*').forEach((el) => {
        for (const { name, value } of [...el.attributes]) {
            const url = /^(href|src|action|formaction|xlink:href)$/i.test(name) && value.replace(/[\s\u0000-\u001f]/g, '');
            if (/^on|^srcdoc$|^contenteditable$/i.test(name) || (url && /^(javascript|vbscript|data:text)/i.test(url))) {
                el.removeAttribute(name);
            }
        }
    });
}

// A note's stored HTML, ready to go on the paper. Parsed in a <template>, so
// nothing loads or runs before it has been checked.
export function safeFragment(html: string): DocumentFragment {
    const fragment = parse(html);
    stripActive(fragment);
    return fragment;
}

// Google Docs wraps the whole clipboard in <b style="font-weight:normal"> and
// marks real bold with styled spans. Dropping styles without this step turns
// everything bold and loses the parts that were.
function keepEmphasis(root: ParentNode): void {
    root.querySelectorAll<HTMLElement>('b, strong').forEach((el) => {
        if (/^(normal|[1-4]00)$/.test(el.style.fontWeight)) el.replaceWith(...el.childNodes);
    });
    root.querySelectorAll<HTMLElement>('span').forEach((el) => {
        const { fontWeight, fontStyle } = el.style;
        for (const tag of [/^(bold|bolder|[6-9]00)$/.test(fontWeight) && 'b', fontStyle === 'italic' && 'i']) {
            if (!tag) continue;
            const wrap = document.createElement(tag);
            wrap.append(...el.childNodes);
            el.append(wrap);
        }
    });
}

// Sanitize an HTML string coming from an external clipboard before we
// insert it into the editor. External sources (Google Sheets, Word, web
// pages) ship inline `color` / `background` / `font` declarations sized
// for *their* surface. On yellow ruled paper those break both the look and
// the line grid, so we always strip presentation, regardless of the
// keep-styles copy toggle.
//
// What survives: semantic tags (<p>, <br>, <strong>, <em>, <ul>, <li>,
// <table>, <img>, …) and structural attributes like <img src>.
// What gets dropped: active content, comments, every inline `style`
// attribute, every `class` and `id`.
export function sanitizePastedHtml(html: string): string {
    const template = document.createElement('template');
    template.innerHTML = html;
    const root = template.content;

    stripActive(root);
    keepEmphasis(root);
    root.querySelectorAll<HTMLElement>('*').forEach((el) => {
        stripAllStyling(el);
        el.removeAttribute('id');
        for (const old of ['bgcolor', 'color', 'face', 'align', 'valign']) el.removeAttribute(old);
    });
    const comments = document.createNodeIterator(root, 128 /* SHOW_COMMENT */);
    for (let node = comments.nextNode(); node; node = comments.nextNode()) (node as Comment).remove();

    return template.innerHTML;
}

// What to insert when the clipboard offers several versions of one thing.
// Excel and Word add a rendered picture of the text — the words win. "Copy
// image" in a browser adds an <img> pointing at the original site — the file
// wins, because a link to someone else's server is gone when we're offline.
export function pasteAs(html: string, text: string, images: number): 'images' | 'html' | 'text' | null {
    const words = !!html && !!textOf(html).trim();
    if (images && !words) return 'images';
    if (html && !isBlank(html)) return 'html';
    return text ? 'text' : null;
}

// Returns the `<img>` if the fragment is essentially just one image (no
// other meaningful text content). Used to decide whether to additionally
// write image/png to the clipboard.
export function findSoleImage(fragment: DocumentFragment): HTMLImageElement | null {
    const probe = document.createElement('div');
    probe.appendChild(fragment.cloneNode(true));

    const images = probe.querySelectorAll('img');
    if (images.length !== 1) return null;

    const text = probe.textContent?.trim() ?? '';
    if (text.length > 0) return null;

    return images[0];
}

// Re-encode an arbitrary image blob as PNG via canvas. ClipboardItem only
// supports image/png reliably across browsers, so we normalize. Browser-only.
export async function reencodeAsPng(blob: Blob): Promise<Blob> {
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');
    ctx.drawImage(bitmap, 0, 0);
    return new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => {
            if (b) resolve(b);
            else reject(new Error('canvas.toBlob returned null'));
        }, 'image/png');
    });
}

// Write a single image to the system clipboard as image/png so it can be
// pasted into Photoshop, Figma, chat apps, etc. Destinations that only read
// raw image formats won't see the text/html version. Browser-only.
export async function writeImageToClipboard(img: HTMLImageElement): Promise<void> {
    const src = img.getAttribute('src') ?? '';
    if (!src.startsWith('data:image/')) return;

    try {
        const res = await fetch(src);
        const blob = await res.blob();
        const pngBlob = blob.type === 'image/png' ? blob : await reencodeAsPng(blob);
        await navigator.clipboard.write([
            new ClipboardItem({ 'image/png': pngBlob }),
        ]);
    } catch (err) {
        // Non-fatal: text/html is already on the clipboard via the sync path.
        console.warn('Failed to write image/png to clipboard:', err);
    }
}
