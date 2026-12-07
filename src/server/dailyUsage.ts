import { db } from './db.js';

export const VOICE_DAILY_LIMIT = { STANDARD: 20_000, PREMIUM: 200_000 } as const;
export type VoicePlan = keyof typeof VOICE_DAILY_LIMIT;

function utcDay() { return new Date().toISOString().slice(0, 10); }

export function getAiMessagesUsedToday(userId: string, day = utcDay()): number {
  return (db.prepare('SELECT message_count AS count FROM ai_message_usage WHERE user_id = ? AND usage_day = ?')
    .get(userId, day) as { count: number } | undefined)?.count ?? 0;
}

export function reserveAiMessage(userId: string, limit: number, day = utcDay()): boolean {
  if (limit < 1) return false;
  return db.prepare(`
    INSERT INTO ai_message_usage (user_id, usage_day, message_count) VALUES (?, ?, 1)
    ON CONFLICT(user_id, usage_day) DO UPDATE SET message_count = message_count + 1
    WHERE message_count < ?
  `).run(userId, day, limit).changes === 1;
}

export function getVoiceUsage(userId: string, day = utcDay()): number {
  return (db.prepare('SELECT characters FROM voice_usage WHERE user_id = ? AND usage_day = ?')
    .get(userId, day) as { characters: number } | undefined)?.characters ?? 0;
}

/** Atomic capacity reservation; safe even for overlapping requests. */
export function reserveVoiceCharacters(userId: string, day: string, count: number, limit: number): boolean {
  if (!Number.isSafeInteger(count) || count < 1 || count > limit) return false;
  return db.prepare(`
    INSERT INTO voice_usage (user_id, usage_day, characters) VALUES (?, ?, ?)
    ON CONFLICT(user_id, usage_day) DO UPDATE SET characters = characters + excluded.characters
    WHERE characters + excluded.characters <= ?
  `).run(userId, day, count, limit).changes === 1;
}

/** Only refund capacity reserved but never attempted at the external provider. */
export function refundUnsentVoiceCharacters(userId: string, day: string, count: number): void {
  if (count <= 0) return;
  db.prepare('UPDATE voice_usage SET characters = MAX(0, characters - ?) WHERE user_id = ? AND usage_day = ?')
    .run(count, userId, day);
}
