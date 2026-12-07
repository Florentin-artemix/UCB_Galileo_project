import { Publication } from '../types/galileo';

export type CitationFormat = 'APA' | 'ISO690' | 'BIBTEX';

export type CitablePublication = Pick<
  Publication,
  | 'id'
  | 'title'
  | 'author_name'
  | 'academic_year'
  | 'faculty'
  | 'department'
  | 'work_type'
  | 'promoter_name'
>;

const WORK_TYPE_LABELS: Record<string, string> = {
  TFC: 'Travail de fin de cycle',
  MEMOIRE: 'Mémoire',
  PROJET_TUTORE: 'Projet tutoré',
  SYLLABUS: 'Syllabus',
  ARTICLE: 'Article scientifique',
};

function getWorkTypeLabel(workType: string | null | undefined): string {
  if (!workType) return 'Document académique';
  return WORK_TYPE_LABELS[workType.toUpperCase()] || workType;
}

function cleanField(value: string | null | undefined): string {
  return (value || '').trim();
}

function extractPrimaryYear(academicYear: string | null | undefined): string {
  const cleaned = cleanField(academicYear);
  if (!cleaned) return 's.d.';
  const matches = cleaned.match(/\b(19|20)\d{2}\b/g);
  if (matches && matches.length > 0) {
    return matches[matches.length - 1];
  }
  return cleaned;
}

function formatAuthorApa(authorName: string | null | undefined): string {
  const raw = cleanField(authorName);
  if (!raw) return 'Auteur inconnu';
  if (raw.includes(',')) return raw;
  const parts = raw.split(/\s+/).filter(Boolean);
  if (parts.length < 2) return raw;
  const last = parts[parts.length - 1];
  const initials = parts
    .slice(0, -1)
    .map((p) => {
      const stripped = p.replace(/\.$/, '');
      return stripped ? `${stripped[0].toUpperCase()}.` : '';
    })
    .filter(Boolean)
    .join(' ');
  const normalizedLast = last.endsWith('.') ? last : last;
  return `${normalizedLast}, ${initials}`;
}

function formatAuthorIso690(authorName: string | null | undefined): string {
  const raw = cleanField(authorName);
  if (!raw) return 'AUTEUR INCONNU';
  const parts = raw.split(/\s+/).filter(Boolean);
  if (parts.length < 2) return raw.toUpperCase();
  const last = parts[parts.length - 1].toUpperCase();
  const given = parts.slice(0, -1).join(' ');
  return `${last}, ${given}`;
}

function escapeBibtex(value: string): string {
  return value.replace(/[{}]/g, (m) => `\\${m}`);
}

function buildBibtexKey(pub: CitablePublication): string {
  const authorToken = (cleanField(pub.author_name).split(/\s+/).pop() || 'galileo')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase();
  const yearToken = extractPrimaryYear(pub.academic_year).replace(/[^0-9]/g, '') || 'nd';
  const titleToken = (cleanField(pub.title).split(/\s+/).find((w) => w.length >= 4) || 'doc')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase();
  return `${authorToken || 'galileo'}${yearToken}${titleToken || 'doc'}`;
}

function ensureTerminalPeriod(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

export function generateCitation(
  pub: CitablePublication,
  format: CitationFormat,
  shareUrl?: string
): string {
  const title = cleanField(pub.title) || 'Sans titre';
  const academicYear = cleanField(pub.academic_year) || 's.d.';
  const faculty = cleanField(pub.faculty);
  const promoter = cleanField(pub.promoter_name);
  const workTypeLabel = getWorkTypeLabel(pub.work_type);
  const url = cleanField(shareUrl);

  if (format === 'APA') {
    const author = formatAuthorApa(pub.author_name);
    const bracketParts = [workTypeLabel, faculty].filter(Boolean).join(', ');
    const segments = [
      `${author} (${academicYear}).`,
      `${title} [${bracketParts}].`,
      promoter ? ensureTerminalPeriod(`Sous la direction de ${promoter}`) : '',
      'GALILEO — Université Catholique de Bukavu.',
      url,
    ].filter(Boolean);
    return segments.join(' ');
  }

  if (format === 'ISO690') {
    const author = formatAuthorIso690(pub.author_name);
    const segments = [
      ensureTerminalPeriod(author),
      ensureTerminalPeriod(title),
      ensureTerminalPeriod(`${workTypeLabel}${faculty ? `, ${faculty}` : ''}`),
      `Bukavu : Université Catholique de Bukavu (GALILEO), ${academicYear}.`,
      promoter ? ensureTerminalPeriod(`Dir. ${promoter}`) : '',
      url ? `Disponible sur : ${url}.` : '',
    ].filter(Boolean);
    return segments.join(' ');
  }

  // BIBTEX
  const entryType =
    pub.work_type === 'ARTICLE'
      ? 'article'
      : pub.work_type === 'MEMOIRE' || pub.work_type === 'TFC'
        ? 'mastersthesis'
        : 'misc';
  const key = buildBibtexKey(pub);
  const authorBib = cleanField(pub.author_name) || 'Auteur inconnu';
  const yearBib = extractPrimaryYear(pub.academic_year);
  const schoolValue = faculty
    ? `${faculty}, Université Catholique de Bukavu`
    : 'Université Catholique de Bukavu';

  const lines: string[] = [
    `@${entryType}{${key},`,
    `  author = {${escapeBibtex(authorBib)}},`,
    `  title = {${escapeBibtex(title)}},`,
    `  year = {${escapeBibtex(yearBib)}},`,
  ];

  if (entryType === 'mastersthesis') {
    lines.push(`  school = {${escapeBibtex(schoolValue)}},`);
    lines.push(`  type = {${escapeBibtex(workTypeLabel)}},`);
  } else if (entryType === 'article') {
    lines.push(`  journal = {${escapeBibtex(`GALILEO — ${schoolValue}`)}},`);
  } else {
    lines.push(`  howpublished = {${escapeBibtex(`${workTypeLabel}, ${schoolValue}`)}},`);
  }

  if (academicYear && academicYear !== yearBib) {
    lines.push(`  note = {${escapeBibtex(
      `Année académique : ${academicYear}${promoter ? ` ; Promoteur : ${promoter}` : ''}`
    )}},`);
  } else if (promoter) {
    lines.push(`  note = {${escapeBibtex(`Promoteur : ${promoter}`)}},`);
  }

  if (url) {
    lines.push(`  url = {${escapeBibtex(url)}},`);
  }

  // Remove trailing comma on last field
  const lastIdx = lines.length - 1;
  lines[lastIdx] = lines[lastIdx].replace(/,$/, '');
  lines.push('}');
  return lines.join('\n');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below when Clipboard API is denied or unavailable
    }
  }

  if (typeof document === 'undefined') {
    return false;
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);

  try {
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
  }
}
