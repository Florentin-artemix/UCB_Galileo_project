/**
 * French Number-to-Words Converter & Speech Text Preprocessor
 * Converts numeric expressions into natural spoken French words (e.g., 1250 -> "mille deux cent cinquante")
 * and strips Markdown / LaTeX syntax for clean Deepgram TTS narration.
 */

const UNITS = [
  'zéro',
  'un',
  'deux',
  'trois',
  'quatre',
  'cinq',
  'six',
  'sept',
  'huit',
  'neuf',
  'dix',
  'onze',
  'douze',
  'treize',
  'quatorze',
  'quinze',
  'seize',
  'dix-sept',
  'dix-huit',
  'dix-neuf',
];

const TENS = [
  '',
  'dix',
  'vingt',
  'trente',
  'quarante',
  'cinquante',
  'soixante',
  'soixante',
  'quatre-vingt',
  'quatre-vingt',
];

function underHundred(n: number, isFinal: boolean): string {
  if (n < 20) return UNITS[n];

  const ten = Math.floor(n / 10);
  const unit = n % 10;

  if (ten === 7) {
    // 70..79
    if (unit === 1) return 'soixante et onze';
    return `soixante-${UNITS[10 + unit]}`;
  }

  if (ten === 8) {
    // 80..89
    if (unit === 0) return isFinal ? 'quatre-vingts' : 'quatre-vingt';
    return `quatre-vingt-${UNITS[unit]}`;
  }

  if (ten === 9) {
    // 90..99
    return `quatre-vingt-${UNITS[10 + unit]}`;
  }

  // 20..69
  if (unit === 0) return TENS[ten];
  if (unit === 1) return `${TENS[ten]} et un`;
  return `${TENS[ten]}-${UNITS[unit]}`;
}

function underThousand(n: number, isFinal: boolean): string {
  if (n < 100) return underHundred(n, isFinal);

  const hundreds = Math.floor(n / 100);
  const remainder = n % 100;

  let prefix: string;
  if (hundreds === 1) {
    prefix = 'cent';
  } else {
    prefix =
      remainder === 0 && isFinal
        ? `${UNITS[hundreds]} cents`
        : `${UNITS[hundreds]} cent`;
  }

  if (remainder === 0) return prefix;
  return `${prefix} ${underHundred(remainder, isFinal)}`;
}

export function integerToFrenchWords(num: number): string {
  if (!Number.isFinite(num)) return String(num);
  if (num < 0) return `moins ${integerToFrenchWords(Math.abs(num))}`;
  const n = Math.floor(num);
  if (n === 0) return 'zéro';
  if (n >= 1_000_000_000_000) {
    // Spell digit by digit for astronomical values to stay accurate
    return String(n)
      .split('')
      .map((d) => UNITS[Number(d)] ?? d)
      .join(' ');
  }

  const parts: string[] = [];

  const billions = Math.floor(n / 1_000_000_000);
  const millions = Math.floor((n % 1_000_000_000) / 1_000_000);
  const thousands = Math.floor((n % 1_000_000) / 1_000);
  const rest = n % 1_000;

  if (billions > 0) {
    parts.push(
      billions === 1
        ? 'un milliard'
        : `${underThousand(billions, false)} milliards`
    );
  }

  if (millions > 0) {
    parts.push(
      millions === 1
        ? 'un million'
        : `${underThousand(millions, false)} millions`
    );
  }

  if (thousands > 0) {
    if (thousands === 1) {
      parts.push('mille');
    } else {
      parts.push(`${underThousand(thousands, false)} mille`);
    }
  }

  if (rest > 0) {
    parts.push(underThousand(rest, true));
  }

  return parts.join(' ');
}

function fractionalPartToFrench(fracStr: string): string {
  // Leading zeros are pronounced individually (e.g. ",08" -> "zéro huit")
  const leadingZerosMatch = fracStr.match(/^(0+)(.*)$/);
  if (leadingZerosMatch) {
    const zeros = leadingZerosMatch[1]
      .split('')
      .map(() => 'zéro')
      .join(' ');
    const rest = leadingZerosMatch[2];
    if (!rest) return zeros;
    return `${zeros} ${integerToFrenchWords(Number(rest))}`;
  }
  if (fracStr.length <= 4) {
    return integerToFrenchWords(Number(fracStr));
  }
  return fracStr
    .split('')
    .map((d) => UNITS[Number(d)] ?? d)
    .join(' ');
}

/**
 * Converts all numbers in a French text string into French words.
 * Examples:
 * - "1250" -> "mille deux cent cinquante"
 * - "1 200" -> "mille deux cents"
 * - "99,4%" -> "quatre-vingt-dix-neuf virgule quatre pour cent"
 * - "2024-2025" -> "deux mille vingt-quatre à deux mille vingt-cinq"
 */
export function convertNumbersInFrenchText(input: string): string {
  let text = input;

  // 1. Academic year / numeric ranges like 2024-2025 or 2021–2025
  text = text.replace(/\b(\d{4})\s*[-–—]\s*(\d{4})\b/g, (_m, y1: string, y2: string) => {
    return `${integerToFrenchWords(Number(y1))} à ${integerToFrenchWords(Number(y2))}`;
  });

  // 2. Ordinals like 1er, 1ère, 2e, 7e, 2ème
  text = text.replace(/\b1er\b/gi, 'premier');
  text = text.replace(/\b1[eè]re\b/gi, 'première');
  text = text.replace(/\b(\d+)(?:e|ème|eme)\b/gi, (_m, digits: string) => {
    const val = Number(digits);
    if (val === 1) return 'premier';
    const base = integerToFrenchWords(val);
    if (base.endsWith('e')) return `${base.slice(0, -1)}ième`;
    if (base.endsWith('f')) return `${base.slice(0, -1)}vième`;
    if (base.endsWith('cinq')) return `${base}uième`;
    return `${base}ième`;
  });

  // 3. Space-grouped thousands with optional decimal & percent: e.g. "1 250", "12 500,50%"
  text = text.replace(
    /(?<![\w-])(-?)(\d{1,3}(?:[\s\u00A0\u202F]\d{3})+)(?:([,.])(\d+))?(%)?/g,
    (_m, sign: string, intGroup: string, sep: string | undefined, frac: string | undefined, pct: string | undefined) => {
      const cleanedInt = Number(intGroup.replace(/[\s\u00A0\u202F]/g, ''));
      const intWords = `${sign === '-' ? 'moins ' : ''}${integerToFrenchWords(cleanedInt)}`;
      const withFrac = sep && frac ? `${intWords} virgule ${fractionalPartToFrench(frac)}` : intWords;
      return pct ? `${withFrac} pour cent` : withFrac;
    }
  );

  // 4. Standard integers / decimals with optional leading minus and optional %
  text = text.replace(
    /(?<![\w])(-?)(\d+)(?:([,.])(\d+))?(%)?(?![\w])/g,
    (_m, sign: string, intPart: string, sep: string | undefined, frac: string | undefined, pct: string | undefined) => {
      // Preserve long IDs or phone-like sequences > 12 digits as individual digits
      const intWords =
        intPart.length > 12
          ? intPart
              .split('')
              .map((d) => UNITS[Number(d)] ?? d)
              .join(' ')
          : `${sign === '-' ? 'moins ' : ''}${integerToFrenchWords(Number(intPart))}`;
      const withFrac = sep && frac ? `${intWords} virgule ${fractionalPartToFrench(frac)}` : intWords;
      return pct ? `${withFrac} pour cent` : withFrac;
    }
  );

  return text;
}

/**
 * Prepares Markdown / LaTeX academic text for natural French TTS playback:
 * cleans Markdown/LaTeX markup and converts all numbers into spoken French words.
 */
export function prepareTextForFrenchSpeech(rawText: string): string {
  let text = rawText
    .replace(/\r\n/g, '\n')
    // Remove fenced code blocks' triple backticks
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[a-zA-Z0-9_-]*\n?/g, ' ').replace(/```/g, ' '))
    // Markdown links [label](url) -> label
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    // Markdown headings
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    // Markdown table separator lines
    .replace(/^\s*\|?[\s:-]+\|[\s|:-]*$/gm, ' ')
    // Table pipes to pauses
    .replace(/\|/g, ', ')
    // Bold / italic / inline code markers
    .replace(/(\*\*|__|~~)/g, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(^|\s)\*([^*]+)\*(?=\s|[.,;:!?]|$)/g, '$1$2')
    // Bullet points
    .replace(/^\s*[-*•]\s+/gm, '')
    // Common LaTeX symbols inside $...$ or $$...$$
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '$1 sur $2')
    .replace(/\\lfloor/g, 'partie entière de ')
    .replace(/\\rfloor/g, '')
    .replace(/\\ge|\\geq/g, ' supérieur ou égal à ')
    .replace(/\\le|\\leq/g, ' inférieur ou égal à ')
    .replace(/\\approx/g, ' environ ')
    .replace(/\\times|\\cdot/g, ' fois ')
    .replace(/\\quad|\\qquad/g, ', ')
    .replace(/\\text\{([^}]+)\}/g, '$1')
    .replace(/\\mathcal\{([^}]+)\}/g, '$1')
    .replace(/\\left|\\right/g, '')
    .replace(/\\%/g, '%')
    .replace(/\$\$/g, ' ')
    .replace(/\$/g, ' ')
    // Common academic abbreviations for smoother French speech
    .replace(/\bp\.\s*(\d+)/gi, 'page $1')
    .replace(/\bN\/2\b/g, 'N sur 2')
    .replace(/\s*·\s*/g, ', ')
    .replace(/\s*—\s*/g, ', ');

  text = convertNumbersInFrenchText(text);

  // Clean stray % signs and collapse whitespace
  text = text
    .replace(/%/g, ' pour cent')
    .replace(/\s*\n+\s*/g, '. ')
    .replace(/\.\s*\./g, '.')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return text;
}
