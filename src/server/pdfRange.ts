/** One RFC 9110 byte range. Multipart is intentionally unsupported. */
export type ByteRange = { start: number; end: number };

export function parsePdfByteRange(value: string | undefined, size: number): ByteRange | null {
  if (!value) return null;
  const m = /^bytes=(\d*)-(\d*)$/i.exec(value.trim());
  if (!m || (!m[1] && !m[2]) || !Number.isSafeInteger(size) || size <= 0) {
    throw new RangeError('Plage invalide ou non satisfaisable.');
  }
  const safeNumber = (s: string) => {
    const n = Number(s);
    if (!Number.isSafeInteger(n) || n < 0) throw new RangeError('Plage invalide.');
    return n;
  };
  if (!m[1]) {
    const suffix = safeNumber(m[2]);
    if (!suffix) throw new RangeError('Suffixe vide.');
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = safeNumber(m[1]);
  const end = m[2] ? Math.min(safeNumber(m[2]), size - 1) : size - 1;
  if (start >= size || end < start) throw new RangeError('Plage non satisfaisable.');
  return { start, end };
}
