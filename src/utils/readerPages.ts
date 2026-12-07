import type { PublicationPage } from '../types/galileo';

/** Legacy records may omit blank pages. Never treat array length as page count. */
export function physicalPageCount(pages: readonly PublicationPage[], declaredCount?: number): number {
  let count = Number.isSafeInteger(declaredCount) && declaredCount! > 0 ? declaredCount! : 0;
  for (const page of pages) {
    if (Number.isSafeInteger(page.page_number) && page.page_number > count) {
      count = page.page_number;
    }
  }
  return count;
}

export function clampReaderPage(requested: number, totalPages: number): number {
  const page = Number.isSafeInteger(requested) ? Math.max(1, requested) : 1;
  // No extracted page count: preserve the requested PDF position instead of
  // implying that the unknown document has only one physical page.
  return totalPages > 0 ? Math.min(totalPages, page) : page;
}

export function readablePage(
  pages: readonly PublicationPage[], pageNumber: number,
): PublicationPage | null {
  const page = pages.find((item) => item.page_number === pageNumber);
  if (!page || !page.content.trim() || page.section_label === 'Métadonnées déposées') return null;
  return page;
}

export function readerProgress(pageNumber: number, totalPages: number): number {
  return totalPages > 0 ? Math.round(100 * clampReaderPage(pageNumber, totalPages) / totalPages) : 0;
}
