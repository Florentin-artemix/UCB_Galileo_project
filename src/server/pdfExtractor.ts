import { extractText, getDocumentProxy } from 'unpdf';
import { GoogleGenAI, Type } from '@google/genai';

export interface ExtractedPage {
  pageNumber: number;
  sectionLabel: string;
  content: string;
}

export interface ExtractedAcademicMetadata {
  title: string | null;
  workType: 'TFC' | 'MEMOIRE' | 'PROJET_TUTORE' | 'SYLLABUS' | 'ARTICLE' | null;
  authorName: string | null;
  promoterName: string | null;
  faculty: string | null;
  department: string | null;
  academicYear: string | null;
  domain: string | null;
  abstract: string | null;
  summaryProposedByAi: boolean;
  pages: ExtractedPage[];
  extractionMethod: string;
}

function fallbackExtractTextFromPdfBuffer(buffer: Buffer): ExtractedPage[] {
  const raw = buffer.toString('latin1');
  const streamMatches = [...raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)];
  const pages: ExtractedPage[] = [];

  for (let i = 0; i < streamMatches.length; i++) {
    const streamBody = streamMatches[i][1];
    const textTokens = [...streamBody.matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g)].map((m) =>
      m[1]
        .replace(/\\([0-7]{3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)))
        .replace(/\\\(/g, '(')
        .replace(/\\\)/g, ')')
        .replace(/\\\\/g, '\\')
    );
    if (textTokens.length > 0) {
      const lines = textTokens.filter((l) => !l.startsWith('GALILEO ARCHIVE ACADEMIQUE'));
      const firstLine = lines[0] || `Page ${pages.length + 1}`;
      pages.push({
        pageNumber: pages.length + 1,
        sectionLabel: firstLine.slice(0, 90),
        content: lines.join('\n'),
      });
    }
  }
  return pages;
}

export async function extractPagesFromPdfBuffer(buffer: Buffer): Promise<ExtractedPage[]> {
  try {
    const uint8 = new Uint8Array(buffer);
    const pdf = await getDocumentProxy(uint8);
    const { text } = await extractText(pdf, { mergePages: false });
    if (Array.isArray(text) && text.length > 0) {
      const result: ExtractedPage[] = [];
      for (let i = 0; i < text.length; i++) {
        const pageContent = (text[i] || '').trim();
        if (pageContent) {
          const lines = pageContent
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter((l) => l && !l.startsWith('GALILEO ARCHIVE ACADEMIQUE'));
          result.push({
            pageNumber: i + 1,
            sectionLabel: (lines[0] || `Page ${i + 1}`).slice(0, 90),
            content: lines.join('\n'),
          });
        }
      }
      if (result.length > 0) return result;
    }
  } catch {
    // Fallback to stream text parser
  }

  return fallbackExtractTextFromPdfBuffer(buffer);
}

function humanizeFilename(filename?: string): string | null {
  if (!filename) return null;
  const cleaned = filename
    .replace(/\.pdf$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function buildAutomaticProposedSummary(
  pages: ExtractedPage[],
  title: string | null,
  authorName: string | null,
  workType: string | null,
  domain: string | null
): string {
  const allText = pages
    .slice(0, 3)
    .map((p) => p.content)
    .join('\n')
    .replace(/\s+/g, ' ')
    .trim();

  // Filter out pure metadata header lines to synthesize the actual body content
  const meaningfulSentences = pages
    .slice(0, 3)
    .flatMap((p) => p.content.split(/\r?\n/))
    .map((l) => l.trim())
    .filter(
      (l) =>
        l.length > 35 &&
        !/^(TITRE|AUTEUR|PROMOTEUR|DIRECTEUR|FACULT[EÉ]|FILI[EÈ]RE|D[EÉ]PARTEMENT|ANN[EÉ]E|TYPE)\s*:/i.test(l)
    );

  if (meaningfulSentences.length > 0) {
    const excerpt = meaningfulSentences.slice(0, 4).join(' ').replace(/\s+/g, ' ').trim();
    const cleanExcerpt = excerpt.length > 520 ? `${excerpt.slice(0, 517)}...` : excerpt;
    const intro = title
      ? `Ce document intitulé « ${title} »${authorName ? ` (par ${authorName})` : ''} explore ${domain ? `le domaine ${domain.toLowerCase()} : ` : ':'}`
      : 'Résumé automatique extrait du document : ';
    if (cleanExcerpt.toLowerCase().startsWith('résumé')) {
      return cleanExcerpt.replace(/^r[eé]sum[eé]\s*:\s*/i, '').trim();
    }
    return `${intro} ${cleanExcerpt}`.replace(/\s+/g, ' ').trim();
  }

  if (allText.length > 20) {
    return `Ce document académique${title ? ` intitulé « ${title} »` : ''}${authorName ? `, rédigé par ${authorName},` : ''} présente une étude structurée sur ${pages.length} page(s)${domain ? ` dans le domaine ${domain}` : ''}. Extrait principal : ${allText.slice(0, 360)}.`;
  }

  return `Ouvrage académique${title ? ` « ${title} »` : ''}${workType ? ` (${workType})` : ''}${authorName ? ` présenté par ${authorName}` : ''}, déposé sur la bibliothèque scientifique GALILEO pour consultation et analyse documentaire.`;
}

function parseHeuristicMetadata(
  frontText: string,
  pages: ExtractedPage[],
  originalFilename?: string
): Omit<ExtractedAcademicMetadata, 'pages' | 'extractionMethod' | 'summaryProposedByAi'> {
  const matchField = (patterns: RegExp[]): string | null => {
    for (const pat of patterns) {
      const m = frontText.match(pat);
      if (m && m[1] && m[1].trim().length > 1) {
        return m[1].trim();
      }
    }
    return null;
  };

  let title = matchField([
    /TITRE\s*:\s*([^\n\r]+)/i,
    /INTITUL[EÉ]\s*:\s*([^\n\r]+)/i,
    /SUJET\s*:\s*([^\n\r]+)/i,
    /OUVRAGE\s*:\s*([^\n\r]+)/i,
  ]);

  const rawType = matchField([
    /TYPE(?:\s+DE\s+TRAVAIL)?\s*:\s*([^\n\r]+)/i,
    /\b(Travail de fin de cycle|TFC|Mémoire de fin d'études|Mémoire|Projet tutoré|Syllabus|Cours|Article scientifique)\b/i,
  ]);

  let workType: ExtractedAcademicMetadata['workType'] = null;
  if (rawType) {
    const upper = rawType.toUpperCase();
    if (upper.includes('TFC') || upper.includes('FIN DE CYCLE')) workType = 'TFC';
    else if (upper.includes('MEMOIRE') || upper.includes('MÉMOIRE')) workType = 'MEMOIRE';
    else if (upper.includes('PROJET')) workType = 'PROJET_TUTORE';
    else if (upper.includes('SYLLABUS') || upper.includes('COURS')) workType = 'SYLLABUS';
    else if (upper.includes('ARTICLE')) workType = 'ARTICLE';
  }

  let authorName = matchField([
    /(?:AUTEUR(?:\(S\))?|PRESENTE PAR|PRÉSENTÉ PAR|REALISE PAR|RÉALISÉ PAR|REDIGE PAR|RÉDIGÉ PAR|PAR)\s*:\s*([^\n\r]+)/i,
    /(?:Présenté et soutenu par|Réalisé par|Rédigé par|Auteur)\s+([A-ZÀ-ÖØ-Ý][^\n\r,;]{3,60})/i,
  ]);

  const promoterName = matchField([
    /(?:DIRECTEUR(?:\s*\/\s*PROMOTEUR)?|PROMOTEUR|DIRIGE PAR|DIRIGÉ PAR|ENCADREUR|SOUS LA DIRECTION DE)\s*:?\s*([^\n\r]+)/i,
  ]);

  const faculty = matchField([
    /FACULT[EÉ]\s*:\s*([^\n\r]+)/i,
    /\b(Faculté\s+[^\n\r,;]+)/i,
  ]);

  const department = matchField([
    /(?:FILI[EÈ]RE(?:\s*\/\s*D[EÉ]PARTEMENT)?|D[EÉ]PARTEMENT|OPTION|SECTION)\s*:\s*([^\n\r]+)/i,
  ]);

  const academicYear = matchField([
    /ANN[EÉ]E(?:\s+ACAD[EÉ]MIQUE)?\s*:\s*([0-9]{4}(?:\s*[-/]\s*[0-9]{4})?)/i,
    /\b(20[12][0-9]\s*[-/]\s*20[12][0-9])\b/,
  ]);

  let abstract = matchField([
    /R[EÉ]SUM[EÉ]\s*:\s*([\s\S]{20,800}?)(?:\n\n|\r\n\r\n|$)/i,
    /ABSTRACT\s*:\s*([\s\S]{20,800}?)(?:\n\n|\r\n\r\n|$)/i,
  ]);

  // If no explicit TITRE: label was found, infer title from the prominent lines of page 1 or filename
  if (!title && pages.length > 0) {
    const firstPageLines = pages[0].content
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(
        (l) =>
          l.length >= 6 &&
          l.length <= 160 &&
          !/^(UNIVERSIT[EÉ]|INSTITUT|FACULT[EÉ]|D[EÉ]PARTEMENT|SECTION|ANN[EÉ]E|RÉPUBLIQUE|REPUBLIQUE|ENSEIGNEMENT|BP\s)/i.test(l)
      );
    if (firstPageLines.length > 0) {
      title = firstPageLines[0];
    }
  }
  if (!title) {
    title = humanizeFilename(originalFilename);
  }

  // If no explicit author was found with colon, inspect cover page lines for "Par ...", "Dr.", "Prof.", "Ir."
  if (!authorName && pages.length > 0) {
    const lines = pages[0].content.split(/\r?\n/).map((l) => l.trim());
    for (const line of lines) {
      const m = line.match(/^(?:Par|De|By|Dr\.?|Prof\.?|Ir\.?)\s+([A-ZÀ-ÖØ-Ý][a-zA-ZÀ-ÿ\s.-]{3,50})$/i);
      if (m && m[1]) {
        authorName = line.replace(/^(?:Par|De|By)\s+/i, '').trim();
        break;
      }
    }
  }

  let domain: string | null = null;
  const combinedForDomain = `${title || ''} ${department || ''} ${faculty || ''} ${frontText}`;
  if (/info|syst[eè]me|r[eé]seau|logici|algorith|consensus|raft|ia|donn[eé]es|cyber/i.test(combinedForDomain)) {
    domain = 'Informatique';
  } else if (/éco|eco|gestion|financ|march[eé]|mon[eé]t|banq| PME |microfinance/i.test(combinedForDomain)) {
    domain = 'Économie';
  } else if (/sant|m[eé]d|épid|clinique|h[oô]pit|palud|maladie/i.test(combinedForDomain)) {
    domain = 'Santé';
  } else if (/m[eé]thod|r[eé]daction|recherche|norme|apa/i.test(combinedForDomain)) {
    domain = 'Méthodologie';
  } else if (/math|stat|physiq|chimie|biolog|g[eé]olog|scien/i.test(combinedForDomain)) {
    domain = 'Sciences';
  }

  if (!abstract) {
    abstract = buildAutomaticProposedSummary(pages, title, authorName, workType, domain);
  } else {
    abstract = abstract.replace(/\s+/g, ' ').trim();
  }

  return {
    title,
    workType: workType || 'MEMOIRE',
    authorName,
    promoterName,
    faculty,
    department,
    academicYear,
    domain,
    abstract,
  };
}

export async function extractMetadataFromPdf(
  buffer: Buffer,
  originalFilename?: string
): Promise<ExtractedAcademicMetadata> {
  const pages = await extractPagesFromPdfBuffer(buffer);
  const frontPagesText = pages
    .slice(0, 3)
    .map((p) => `[Page ${p.pageNumber}]\n${p.content}`)
    .join('\n\n')
    .slice(0, 5000);

  const heuristic = parseHeuristicMetadata(frontPagesText, pages, originalFilename);

  // Use Gemini Flash to automatically extract Title, Author, and propose a high-quality academic summary upon upload
  if (frontPagesText.trim().length > 15 && process.env.GEMINI_API_KEY) {
    try {
      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
        httpOptions: {
          headers: { 'User-Agent': 'aistudio-build' },
        },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-flash-latest',
        contents: `Tu es l'assistant d'indexation documentaire de la bibliothèque universitaire GALILEO.
Analyse le texte extrait des premières pages de ce livre/document PDF (nom de fichier : "${originalFilename || 'document.pdf'}") et effectue les opérations suivantes :
1. Extrais automatiquement le **titre du livre/document** ("title").
2. Extrais automatiquement le **nom de l'auteur** ("authorName") et, s'il est mentionné, le promoteur/directeur ("promoterName").
3. Identifie le type ("workType" : TFC, MEMOIRE, PROJET_TUTORE, SYLLABUS ou ARTICLE), la faculté ("faculty"), le département ("department"), l'année académique ("academicYear") et le domaine ("domain" : Informatique, Économie, Santé, Méthodologie, Sciences, Droit, etc.).
4. **Propose systématiquement un résumé académique clair, structuré et pertinent ("abstract")** de 3 à 5 phrases en français synthétisant le sujet, la problématique et le contenu du livre à partir du texte fourni.

TEXTE EXTRAIT DU LIVRE PDF :
"""
${frontPagesText}
"""`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Titre du livre ou document extrait automatiquement.' },
              workType: { type: Type.STRING, description: 'TFC, MEMOIRE, PROJET_TUTORE, SYLLABUS ou ARTICLE.' },
              authorName: { type: Type.STRING, description: 'Auteur(s) du livre ou document.' },
              promoterName: { type: Type.STRING, description: 'Promoteur ou directeur si mentionné, sinon chaîne vide.' },
              faculty: { type: Type.STRING, description: 'Faculté si mentionnée, sinon chaîne vide.' },
              department: { type: Type.STRING, description: 'Filière ou département si mentionné, sinon chaîne vide.' },
              academicYear: { type: Type.STRING, description: 'Année académique si mentionnée, sinon chaîne vide.' },
              domain: { type: Type.STRING, description: 'Domaine académique principal du document.' },
              abstract: {
                type: Type.STRING,
                description: 'Résumé académique proposé automatiquement (3 à 5 phrases claires en français) synthétisant le document.',
              },
            },
            required: ['title', 'authorName', 'abstract'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const clean = (val: unknown): string | null =>
        typeof val === 'string' && val.trim().length > 0 ? val.trim() : null;

      const validTypes = ['TFC', 'MEMOIRE', 'PROJET_TUTORE', 'SYLLABUS', 'ARTICLE'] as const;
      const aiType = clean(parsed.workType)?.toUpperCase();
      const resolvedType =
        heuristic.workType ||
        (aiType && (validTypes as readonly string[]).includes(aiType)
          ? (aiType as ExtractedAcademicMetadata['workType'])
          : 'MEMOIRE');

      return {
        title: clean(parsed.title) || heuristic.title,
        workType: resolvedType,
        authorName: clean(parsed.authorName) || heuristic.authorName,
        promoterName: heuristic.promoterName || clean(parsed.promoterName),
        faculty: heuristic.faculty || clean(parsed.faculty),
        department: heuristic.department || clean(parsed.department),
        academicYear: heuristic.academicYear || clean(parsed.academicYear),
        domain: clean(parsed.domain) || heuristic.domain,
        abstract: clean(parsed.abstract) || heuristic.abstract,
        summaryProposedByAi: true,
        pages,
        extractionMethod: 'EXTRACTION_AUTOMATIQUE_IA_GALILEO',
      };
    } catch {
      // Fallback cleanly to deterministic heuristic extraction + automatic summary synthesis
    }
  }

  return {
    ...heuristic,
    summaryProposedByAi: true,
    pages,
    extractionMethod: 'EXTRACTION_AUTOMATIQUE_GALILEO',
  };
}
