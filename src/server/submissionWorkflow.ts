import crypto from 'node:crypto';
import { db } from './db.js';
import type { ExtractedPage } from './pdfExtractor.js';

/** Heuristic only: short/image-only or sparse documents may trigger this warning. */
export function isProbablyScanned(pages: ExtractedPage[]): boolean {
  const meaningfulPages = pages.filter(page => page.content.replace(/\s/g, '').length >= 80);
  const physicalPages = pages.reduce((max, page) => Math.max(max, page.pageNumber), 1);
  return meaningfulPages.length / physicalPages < 0.5;
}

export function recordPublicationDecision(
  publicationId: string,
  actorId: string,
  action: 'SUBMITTED' | 'CORRECTIONS_REQUESTED' | 'RESUBMITTED' | 'APPROVED' | 'REJECTED',
  reason: string | null,
  fileId: string | null,
  now: string
): void {
  db.prepare(`INSERT INTO publication_decisions (id, publication_id, actor_user_id, action, reason, file_id, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)`).run(crypto.randomUUID(), publicationId, actorId, action, reason, fileId, now);
}
