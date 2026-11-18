import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { db } from './db.js';

const TOKEN_SECRET = process.env.JWT_SECRET || '2025';

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  institution: string | null;
  faculty: string | null;
  roles: string[];
  permissions: string[];
  planCode: 'STANDARD' | 'PREMIUM';
  maxAttachedDocs: number;
  dailyAiMessages: number;
  aiMessagesUsedToday: number;
  isDemo: boolean;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export function createAuthToken(userId: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ sub: userId, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 7 * 24 * 3600 })
  ).toString('base64url');
  const unsignedToken = `${header}.${payload}`;
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(unsignedToken).digest('base64url');
  return `${unsignedToken}.${sig}`;
}

export function verifyAuthToken(token: string): string | null {
  try {
    const parts = token.split('.');
    if (parts.length === 3) {
      const [header, payload, sig] = parts;
      const unsignedToken = `${header}.${payload}`;
      const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(unsignedToken).digest('base64url');
      if (sig !== expected) return null;
      const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      const nowSec = Math.floor(Date.now() / 1000);
      if (decoded.exp && decoded.exp < nowSec) return null;
      return decoded.sub || null;
    }
    if (parts.length === 2) {
      const [payload, sig] = parts;
      const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
      if (sig !== expected) return null;
      const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      if (decoded.exp && decoded.exp < Date.now()) return null;
      return decoded.sub || null;
    }
    return null;
  } catch {
    return null;
  }
}

export function loadUserById(userId: string): AuthUser | null {
  const row = db
    .prepare(
      `SELECT u.id, u.email, u.first_name, u.last_name, u.institution, u.faculty, u.status, u.is_demo,
              s.plan_code, s.max_attached_docs, s.daily_ai_messages
       FROM users u
       LEFT JOIN subscriptions s ON s.user_id = u.id
       WHERE u.id = ? AND u.status = 'ACTIVE'`
    )
    .get(userId) as
    | {
        id: string;
        email: string;
        first_name: string;
        last_name: string;
        institution: string | null;
        faculty: string | null;
        status: string;
        is_demo: number;
        plan_code: 'STANDARD' | 'PREMIUM' | null;
        max_attached_docs: number | null;
        daily_ai_messages: number | null;
      }
    | undefined;

  if (!row) return null;

  const roleRows = db
    .prepare(
      `SELECT r.code FROM roles r
       INNER JOIN user_roles ur ON ur.role_id = r.id
       WHERE ur.user_id = ?`
    )
    .all(userId) as Array<{ code: string }>;

  const permRows = db
    .prepare(
      `SELECT DISTINCT p.code FROM permissions p
       INNER JOIN role_permissions rp ON rp.permission_id = p.id
       INNER JOIN user_roles ur ON ur.role_id = rp.role_id
       WHERE ur.user_id = ?`
    )
    .all(userId) as Array<{ code: string }>;

  const todayPrefix = new Date().toISOString().slice(0, 10);
  const usedTodayRow = db
    .prepare(
      `SELECT COUNT(*) as c
       FROM messages m
       INNER JOIN conversations conv ON conv.id = m.conversation_id
       WHERE conv.user_id = ? AND m.role = 'user' AND m.created_at >= ?`
    )
    .get(userId, `${todayPrefix}T00:00:00.000Z`) as { c: number } | undefined;

  return {
    id: row.id,
    email: row.email,
    firstName: row.first_name,
    lastName: row.last_name,
    institution: row.institution,
    faculty: row.faculty,
    roles: roleRows.map((r) => r.code),
    permissions: permRows.map((p) => p.code),
    planCode: row.plan_code || 'STANDARD',
    maxAttachedDocs: row.max_attached_docs ?? 2,
    dailyAiMessages: row.daily_ai_messages ?? 30,
    aiMessagesUsedToday: usedTodayRow?.c ?? 0,
    isDemo: Boolean(row.is_demo),
  };
}

export function attachAuthUser(req: AuthenticatedRequest, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  let token: string | undefined;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else if (typeof req.query.token === 'string') {
    token = req.query.token;
  }

  if (token) {
    const userId = verifyAuthToken(token);
    if (userId) {
      const user = loadUserById(userId);
      if (user) {
        req.user = user;
      }
    }
  }
  next();
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({
      code: 'UNAUTHORIZED',
      message: 'Authentification requise pour accéder à cette ressource.',
      timestamp: new Date().toISOString(),
      traceId: crypto.randomUUID(),
    });
    return;
  }
  next();
}

export function requirePermission(permission: string) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({
        code: 'UNAUTHORIZED',
        message: 'Veuillez vous connecter pour effectuer cette opération.',
        timestamp: new Date().toISOString(),
        traceId: crypto.randomUUID(),
      });
      return;
    }
    if (!req.user.permissions.includes(permission) && !req.user.roles.includes('ADMIN')) {
      res.status(403).json({
        code: 'FORBIDDEN',
        message: `Accès refusé : la permission « ${permission} » est requise. Le statut d'abonnement (${req.user.planCode}) ne confère aucun droit administratif ou de modération.`,
        timestamp: new Date().toISOString(),
        traceId: crypto.randomUUID(),
      });
      return;
    }
    next();
  };
}

export function logAudit(
  actor: AuthUser | null | undefined,
  action: string,
  resourceType: string,
  resourceId: string,
  metadata: Record<string, unknown> = {}
) {
  db.prepare(
    `INSERT INTO audit_logs (id, actor_user_id, actor_name, action, resource_type, resource_id, metadata, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    actor?.id || null,
    actor ? `${actor.firstName} ${actor.lastName}` : 'Système',
    action,
    resourceType,
    resourceId,
    JSON.stringify(metadata),
    new Date().toISOString()
  );
}
