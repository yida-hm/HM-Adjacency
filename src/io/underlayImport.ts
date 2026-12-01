import { linesBounds, readDxf } from './dxf';
import { centreOn, pdfMetresPerPixel, scaleFromText, sheetName } from '../model/underlay';
import type { Point, Underlay } from '../model/types';

/**
 * Brings a file in as an underlay: a DXF's lines, a PDF page drawn as a picture, or a PNG or JPG. Read in the browser;
 * nothing is uploaded. The new underlay is centred on `target` (the footprint's middle) on `level`.
 */

const MAX_SIDE = 4000; // pixels, for a PDF page drawn as a picture

export async function readUnderlay(file: File, level: string, target: Point, askPage: (pages: number) => number | null): Promise<{ underlay: Underlay; note?: string }> {
  const name = file.name;
  const ext = name.toLowerCase().split('.').pop() ?? '';
  const id = `U${Date.now().toString(36)}`;
  const base = { id, name, rotation: 0, opacity: 0.6, levels: [level], snap: true, x: 0, y: 0 };

  if (ext === 'dxf') {
    const d = readDxf(await file.text());
    // Rounded to 0.1 mm in drawing units to keep the project file smaller.
    const lines = d.lines.map((v) => Math.round(v * 10000) / 10000);
    const ext0 = linesBounds(lines);
    // Not said in the file: a plan over 2 km across is taken to be in millimetres.
    const scale = d.unitsToMetres ?? (Math.max(ext0.w, ext0.h) > 2000 ? 0.001 : 1);
    const u: Underlay = { ...base, kind: 'dxf', lines, layerOf: d.layerOf, layers: d.layers, scale };
    return { underlay: centreOn(u, ext0, target) };
  }
  if (ext === 'dwg') throw new Error('DWG files can\'t be read in the browser. Save it as DXF first (AutoCAD: Save As → DXF; Revit: Export → CAD formats → DXF).');
  if (ext === 'pdf') {
    const { image, px, pxPerPoint, text } = await pdfPage(file, askPage);
    // The page's size on paper, in millimetres (a PDF point is 1/72 inch).
    const mm: [number, number] = [(px[0] / pxPerPoint) * (25.4 / 72), (px[1] / pxPerPoint) * (25.4 / 72)];
    const found = scaleFromText(text, mm);
    const paperScale = found?.paperScale ?? 100;
    const sheet = sheetName(mm);
    const note = found?.note ?? `No scale found on the page, so it's taken as 1:100 on this ${sheet ?? `${Math.round(mm[0])} × ${Math.round(mm[1])} mm`} page. An A1 drawing saved as A3 is 1:200: set "Drawn at", or scale it from two points.`;
    const u: Underlay = { ...base, kind: 'image', image, px, scale: pdfMetresPerPixel(paperScale, pxPerPoint), paperScale, snap: false };
    return { underlay: centreOn(u, { x: 0, y: 0, w: px[0], h: px[1] }, target), note };
  }
  if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext)) {
    const image = await dataUrl(file);
    const px = await imageSize(image);
    // A picture has no scale of its own: about 1 cm a pixel to start with, then set it from two points.
    const u: Underlay = { ...base, kind: 'image', image, px, scale: 0.01, snap: false };
    return { underlay: centreOn(u, { x: 0, y: 0, w: px[0], h: px[1] }, target), note: 'A picture has no scale of its own: set it from two points a known distance apart.' };
  }
  throw new Error(`"${name}" isn't a drawing the underlay can take: use a DXF, a PDF, or a PNG or JPG.`);
}

function dataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('The file could not be read.'));
    r.readAsDataURL(file);
  });
}

function imageSize(url: string): Promise<[number, number]> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve([img.naturalWidth, img.naturalHeight]);
    img.onerror = () => reject(new Error('That picture could not be opened.'));
    img.src = url;
  });
}

/** A PDF page drawn as a PNG with pdf.js (loaded only when a PDF is brought in), at most 4000 pixels across. */
async function pdfPage(file: File, askPage: (pages: number) => number | null): Promise<{ image: string; px: [number, number]; pxPerPoint: number; text: string }> {
  const pdfjs = await import('pdfjs-dist');
  if (!pdfjs.GlobalWorkerOptions.workerPort) {
    // The worker is bundled with the app (no separate file), so the locked build stays one file.
    const { default: code } = await import('pdfjs-dist/build/pdf.worker.min.mjs?raw');
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    pdfjs.GlobalWorkerOptions.workerPort = new Worker(url, { type: 'module' });
  }
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  try {
    let n = 1;
    if (doc.numPages > 1) {
      const pick = askPage(doc.numPages);
      if (pick === null) throw new Error('No page was chosen.');
      n = Math.min(doc.numPages, Math.max(1, Math.round(pick)));
    }
    const page = await doc.getPage(n);
    const v1 = page.getViewport({ scale: 1 });
    const pxPerPoint = Math.min(4, MAX_SIDE / Math.max(v1.width, v1.height));
    const vp = page.getViewport({ scale: pxPerPoint });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
    // The page's words, to find the scale in its title block. A page with no text layer gives none.
    let text = '';
    try { text = (await page.getTextContent()).items.map((i) => ('str' in i ? i.str : '')).join(' '); } catch { /* no text */ }
    return { image: canvas.toDataURL('image/png'), px: [canvas.width, canvas.height], pxPerPoint, text };
  } finally {
    void task.destroy();
  }
}
