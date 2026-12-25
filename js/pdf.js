// PDF text extraction with a bundled copy of Mozilla's pdf.js, loaded only when a PDF is chosen.
import { linesFromItems } from './import.js';

let lib;
const load = () => (lib ||= (async () => {
  // Registering the worker module here makes pdf.js run on this page, with no separate worker to fail.
  globalThis.pdfjsWorker = await import('../vendor/pdfjs/pdf.worker.min.js');
  return import('../vendor/pdfjs/pdf.min.js');
})().catch(e => { lib = null; throw new Error('The PDF reader could not be loaded. Paste the statement text instead.', { cause: e }); }));

export async function readPDF(buf) {
  const pdfjs = await load();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 }).promise;
  try {
    const out = [];
    for (let n = 1; n <= doc.numPages; n++) out.push(...linesFromItems((await (await doc.getPage(n)).getTextContent()).items));
    return out.join('\n');
  } finally { doc.destroy(); }
}
