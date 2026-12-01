import { download } from '../io/browserFiles';

/** Downloads of a drawing as SVG or PNG (Q31). Elements marked data-ui (handles, selection, grid) are left out. */

export const FONT = '"HK Grotesk Pro", "Hanken Grotesk", "Segoe UI", Arial, sans-serif';

export const safeName = (name: string) => (name || 'Untitled project').replace(/[\\/:*?"<>|]+/g, '-').trim();

/** A group id that Illustrator shows as a readable layer name ("Level First floor" → "Level-First-floor"). */
export const layerId = (name: string) => name.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'Layer';

/**
 * Makes the drawing easier to take on in Illustrator (and other editors): named groups are already in place, and
 * here text with a white halo (paint-order, which Illustrator ignores, so the halo would cover the letters) becomes
 * two copies, the halo behind; tooltips, pointer and cursor settings go.
 */
function forEditors(el: SVGSVGElement) {
  el.querySelectorAll('title').forEach((x) => x.remove());
  el.querySelectorAll('[pointer-events]').forEach((x) => x.removeAttribute('pointer-events'));
  el.querySelectorAll('[style]').forEach((x) => { if (/cursor/.test(x.getAttribute('style') ?? '')) x.removeAttribute('style'); });
  el.querySelectorAll('text[paint-order]').forEach((t) => {
    const halo = t.cloneNode(true) as Element;
    halo.removeAttribute('paint-order');
    halo.setAttribute('fill', 'none');
    halo.querySelectorAll('tspan[fill]').forEach((s) => s.removeAttribute('fill'));
    t.removeAttribute('paint-order');
    t.removeAttribute('stroke'); t.removeAttribute('stroke-width'); t.removeAttribute('stroke-linejoin');
    t.parentNode?.insertBefore(halo, t);
  });
}

export function svgMarkup(svg: SVGSVGElement, w: number, h: number, title?: string, background: 'white' | 'transparent' = 'white'): string {
  const el = svg.cloneNode(true) as SVGSVGElement;
  el.querySelectorAll('[data-ui]').forEach((x) => x.remove());
  el.querySelectorAll('[data-dim]').forEach((x) => x.removeAttribute('opacity'));
  forEditors(el);
  el.removeAttribute('class');
  const ns = 'http://www.w3.org/2000/svg';
  el.setAttribute('xmlns', ns);
  el.setAttribute('width', String(w));
  el.setAttribute('height', String(h));
  el.setAttribute('viewBox', `0 0 ${w} ${h}`);
  el.setAttribute('font-family', FONT);
  el.setAttribute('style', 'font-variant-ligatures: no-common-ligatures');
  const bg = document.createElementNS(ns, 'rect');
  bg.setAttribute('width', String(w)); bg.setAttribute('height', String(h)); bg.setAttribute('fill', '#fff');
  if (background === 'white') el.insertBefore(bg, el.firstChild);
  if (title) {
    const t = document.createElementNS(ns, 'text');
    t.setAttribute('x', '16'); t.setAttribute('y', '26'); t.setAttribute('font-size', '15');
    t.setAttribute('font-weight', '600'); t.setAttribute('fill', '#1D3C5E');
    t.textContent = title;
    el.appendChild(t);
  }
  return new XMLSerializer().serializeToString(el);
}

export function downloadSvg(svg: SVGSVGElement, w: number, h: number, title: string, fileName: string, background: 'white' | 'transparent' = 'white') {
  download(`${fileName}.svg`, svgMarkup(svg, w, h, title, background), 'image/svg+xml');
}

/** At twice the screen resolution. */
export async function downloadPng(svg: SVGSVGElement, w: number, h: number, title: string, fileName: string, background: 'white' | 'transparent' = 'white') {
  const url = URL.createObjectURL(new Blob([svgMarkup(svg, w, h, title, background)], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('The drawing could not be made into a picture.'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = w * 2; canvas.height = h * 2;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(2, 2);
    ctx.drawImage(img, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('The picture could not be made.');
    download(`${fileName}.png`, blob);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Word-wraps a label into at most `max` lines of about `width` characters. */
export function wrap(text: string, width: number, max: number): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if (!cur) cur = w;
    else if (`${cur} ${w}`.length <= width) cur = `${cur} ${w}`;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  const out = lines.slice(0, max).map((l) => (l.length > width ? `${l.slice(0, Math.max(1, width - 1))}…` : l));
  if (lines.length > max) {
    const last = out[max - 1];
    out[max - 1] = `${last.length >= width ? last.slice(0, Math.max(1, width - 1)) : last}…`;
  }
  return out;
}

/** A round length for a scale bar: 1, 2 or 5 × 10ⁿ metres. */
export function niceMetres(target: number): number {
  const p = 10 ** Math.floor(Math.log10(Math.max(target, 0.1)));
  const f = target / p;
  return (f >= 5 ? 5 : f >= 2 ? 2 : 1) * p;
}
