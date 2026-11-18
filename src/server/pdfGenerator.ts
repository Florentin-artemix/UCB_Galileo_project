import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export interface GeneratedPdfPage {
  pageNumber: number;
  sectionLabel: string;
  lines: string[];
}

function escapePdfText(text: string): string {
  // Normalize common French accents to Latin-1 / WinAnsi octal escapes for standard Type1 Helvetica
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (text[i] === '(' || text[i] === ')' || text[i] === '\\') {
      out += '\\' + text[i];
    } else if (code >= 32 && code <= 126) {
      out += text[i];
    } else if (code >= 160 && code <= 255) {
      out += '\\' + code.toString(8).padStart(3, '0');
    } else if (text[i] === 'œ') {
      out += 'oe';
    } else if (text[i] === 'Œ') {
      out += 'OE';
    } else if (text[i] === '’' || text[i] === '‘') {
      out += "'";
    } else if (text[i] === '“' || text[i] === '”' || text[i] === '«' || text[i] === '»') {
      out += '"';
    } else if (text[i] === '—' || text[i] === '–' || text[i] === '•') {
      out += '-';
    } else {
      out += ' ';
    }
  }
  return out;
}

export function buildRealPdfBuffer(pages: GeneratedPdfPage[]): Buffer {
  const objects: string[] = [];
  const addObject = (content: string) => {
    objects.push(content);
    return objects.length;
  };

  // 1: Catalog, 2: Pages, 3: Font Regular, 4: Font Bold
  const catalogId = addObject('');
  const pagesId = addObject('');
  const fontRegularId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const fontBoldId = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  const pageIds: number[] = [];

  for (const page of pages) {
    const streamOps: string[] = [];
    streamOps.push('BT');
    streamOps.push(`/F2 11 Tf`);
    streamOps.push(`56 785 Td`);
    streamOps.push(`(${escapePdfText(`GALILEO ARCHIVE ACADEMIQUE - Page ${page.pageNumber} - ${page.sectionLabel}`)}) Tj`);
    streamOps.push(`/F1 10.5 Tf`);
    streamOps.push(`0 -28 Td`);

    for (let idx = 0; idx < page.lines.length; idx++) {
      const rawLine = page.lines[idx];
      const isHeading = idx === 0 || rawLine.startsWith('CHAPITRE') || rawLine.startsWith('SECTION') || rawLine.startsWith('TITRE :');
      if (isHeading) {
        streamOps.push(`/F2 12 Tf`);
      } else {
        streamOps.push(`/F1 10.5 Tf`);
      }
      streamOps.push(`(${escapePdfText(rawLine)}) Tj`);
      streamOps.push(`0 -18 Td`);
    }
    streamOps.push('ET');

    const streamContent = streamOps.join('\n');
    const contentId = addObject(`<< /Length ${Buffer.byteLength(streamContent, 'latin1')} >>\nstream\n${streamContent}\nendstream`);
    const pageObjId = addObject(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageObjId);
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];

  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += `0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${offsets[i].toString().padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'latin1');
}

export function writeSeedPdfFile(uploadsDir: string, filename: string, pages: GeneratedPdfPage[]) {
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  const filePath = path.join(uploadsDir, filename);
  const buffer = buildRealPdfBuffer(pages);
  fs.writeFileSync(filePath, buffer);
  const checksum = crypto.createHash('sha256').update(buffer).digest('hex');
  return {
    storageKey: filename,
    sizeBytes: buffer.length,
    checksum,
  };
}
