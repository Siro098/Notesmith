import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export async function loadPdfDocument(buffer: ArrayBuffer): Promise<pdfjsLib.PDFDocumentProxy> {
  // Always slice(0) so pdf.js worker transfer never detaches the caller's ArrayBuffer
  const copy = buffer.slice(0);
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(copy) });
  return loadingTask.promise;
}

export async function extractPdfPreview(
  buffer: ArrayBuffer
): Promise<{ pageCount: number; thumbnailDataUrl: string }> {
  const doc = await loadPdfDocument(buffer);
  try {
    const pageCount = doc.numPages;
    const page = await doc.getPage(1);
    const baseViewport = page.getViewport({ scale: 1 });
    const targetWidth = 340;
    const scale = targetWidth / baseViewport.width;
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { pageCount, thumbnailDataUrl: '' };
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport,
    }).promise;

    const thumbnailDataUrl = canvas.toDataURL('image/jpeg', 0.8);
    return { pageCount, thumbnailDataUrl };
  } finally {
    await doc.destroy();
  }
}

/**
 * Generates a valid, self-contained 2-page sheet-music demo PDF (A4)
 * so users can immediately try setlists, page turning, and annotations.
 */
export function generateDemoMarchPdf(): ArrayBuffer {
  const buildPageStream = (pageTitle: string, subtitle: string, pageNum: number): string => {
    const lines: string[] = [];
    // Header text
    lines.push('BT');
    lines.push('/F1 20 Tf');
    lines.push('180 790 Td');
    lines.push(`(${pageTitle}) Tj`);
    lines.push('ET');

    lines.push('BT');
    lines.push('/F1 11 Tf');
    lines.push('215 770 Td');
    lines.push(`(${subtitle}) Tj`);
    lines.push('ET');

    lines.push('BT');
    lines.push('/F1 10 Tf');
    lines.push('50 755 Td');
    lines.push(pageNum === 1 ? '(1. Fluegelhorn / Trompete in B   -   Marschtempo q = 116)' : '(Trio - cantabile   -   2. Seite)');
    lines.push('ET');

    // Draw 7 music staves (each 5 horizontal lines)
    lines.push('0.7 w');
    const staffTops = [720, 625, 530, 435, 340, 245, 150];
    for (const top of staffTops) {
      for (let l = 0; l < 5; l++) {
        const y = top - l * 8;
        lines.push(`50 ${y} m 545 ${y} l S`);
      }
      // Barlines (4 bars per system)
      const barXs = [50, 175, 300, 422, 545];
      for (const bx of barXs) {
        lines.push(`${bx} ${top} m ${bx} ${top - 32} l S`);
      }

      // Simple decorative noteheads & stems in each bar
      const notePositions = [
        [85, top - 16],
        [115, top - 12],
        [145, top - 8],
        [205, top - 20],
        [240, top - 16],
        [270, top - 12],
        [330, top - 8],
        [365, top - 12],
        [395, top - 16],
        [455, top - 20],
        [495, top - 16],
      ];
      for (const [nx, ny] of notePositions) {
        // Filled small rectangle/oval approximation + stem
        lines.push('1.2 w');
        lines.push(`${nx - 4} ${ny - 2.5} 8 5 re B`);
        lines.push(`${nx + 4} ${ny} m ${nx + 4} ${ny + 22} l S`);
        lines.push('0.7 w');
      }
    }

    // Footer
    lines.push('BT');
    lines.push('/F1 9 Tf');
    lines.push('265 55 Td');
    lines.push(`(- Seite ${pageNum} von 2 -) Tj`);
    lines.push('ET');

    return lines.join('\n');
  };

  const stream1 = buildPageStream('Festmarsch der Musikfreunde', 'Beispiel-Notenblatt zum Testen (Notesmith)', 1);
  const stream2 = buildPageStream('Festmarsch - Trio', 'Mit Stift oder Textmarker direkt markierbar', 2);

  const objects: string[] = [];
  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push('2 0 obj\n<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>\nendobj\n');
  objects.push(
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>\nendobj\n'
  );
  objects.push(
    '4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >>\nendobj\n'
  );
  objects.push('5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
  objects.push(`6 0 obj\n<< /Length ${stream1.length} >>\nstream\n${stream1}\nendstream\nendobj\n`);
  objects.push(`7 0 obj\n<< /Length ${stream2.length} >>\nstream\n${stream2}\nendstream\nendobj\n`);

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  const encoder = new TextEncoder();
  return encoder.encode(pdf).buffer;
}
