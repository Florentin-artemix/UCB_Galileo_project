import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { physicalPageCount, clampReaderPage, readablePage, readerProgress } from '../src/utils/readerPages.js';

const temporaryData = fs.mkdtempSync(path.join(os.tmpdir(), 'galileo-d2-'));
process.env.DATA_DIR = temporaryData;
delete process.env.OPENAI_API_KEY;
const { extractPagesFromPdfBuffer, extractMetadataFromPdf } = await import('../src/server/pdfExtractor.js');
const { buildRealPdfBuffer } = await import('../src/server/pdfGenerator.js');

test('physical numbering: legacy non-contiguous text pages are not folded or substituted', () => {
  const pages = [
    { page_number: 1, section_label: 'Introduction', content: 'Page un' },
    { page_number: 3, section_label: 'Résultat', content: 'Page trois' },
  ];
  const count = physicalPageCount(pages);
  assert.equal(count, 3);
  assert.equal(clampReaderPage(3, count), 3);
  assert.equal(clampReaderPage(4, count), 3);
  assert.equal(clampReaderPage(8, 0), 8);
  assert.equal(readablePage(pages, 2), null);
  assert.equal(readablePage(pages, 3)?.content, 'Page trois');
  assert.equal(readerProgress(2, 3), 67);
  assert.equal(physicalPageCount(pages, 5), 5);
});

test('PDF text extraction retains the true numbers of middle and trailing blank pages', async () => {
  // Blank fixture pages contain only the generator's standard archive header,
  // which the extractor deliberately removes.
  const buffer = buildRealPdfBuffer([
    { pageNumber: 1, sectionLabel: 'Introduction', lines: ['Titre : Travail fictif'] },
    { pageNumber: 2, sectionLabel: '', lines: [] },
    { pageNumber: 3, sectionLabel: 'Résultat', lines: ['Résultat fictif numéro 123'] },
    { pageNumber: 4, sectionLabel: '', lines: [] },
  ]);
  const pages = await extractPagesFromPdfBuffer(buffer);
  assert.deepEqual(pages.map(page => page.pageNumber), [1, 2, 3, 4]);
  assert.equal(pages[1].content, '');
  assert.match(pages[2].content, /123/);
  assert.equal(pages[3].content, '');
});

test('a blank or unreadable text layer never manufactures page 1 from metadata', async () => {
  const buffer = buildRealPdfBuffer([{ pageNumber: 1, sectionLabel: '', lines: [] }]);
  const metadata = await extractMetadataFromPdf(buffer, 'document-fictif.pdf');
  assert.equal(metadata.pages.length, 1);
  assert.equal(metadata.pages[0].content, '');
  assert.equal(metadata.summaryProposedByAi, false);
  assert.equal(readablePage([{ page_number: 1, section_label: 'Métadonnées déposées', content: 'Résumé catalogue' }], 1), null);
});

test.after(async () => {
  const { db } = await import('../src/server/db.js');
  db.close();
  fs.rmSync(temporaryData, { recursive: true, force: true });
});
