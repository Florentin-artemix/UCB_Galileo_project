import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { initCatalogSearch } from './catalogSearch.js';
import { writeSeedPdfFile, GeneratedPdfPage } from './pdfGenerator.js';

const DATA_DIR = process.env.DATA_DIR || path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const dbPath = path.join(DATA_DIR, 'galileo.db');
export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// AES-256-GCM encryption for ai_settings.api_key_encrypted
function getEncryptionKey(): Buffer {
  const secret = process.env.AI_ENCRYPTION_KEY || '2025';
  return crypto.createHash('sha256').update(secret).digest();
}

export function encryptApiKey(plainKey: string): string {
  if (!plainKey) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plainKey, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptApiKey(cipherText: string): string {
  if (!cipherText || !cipherText.includes(':')) return '';
  try {
    const [ivHex, tagHex, dataHex] = cipherText.split(':');
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getEncryptionKey(),
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

export function maskApiKey(plainKey: string): string {
  if (!plainKey) return 'Non renseignée (Clé serveur par défaut)';
  if (plainKey.length <= 8) return '••••••••';
  return `${plainKey.slice(0, 3)}...${plainKey.slice(-4)}`;
}

export function hashPassword(password: string): string {
  const salt = 'galileo_academic_salt_2026';
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

export function resolveDefaultOpenAIModel(): string {
  const model = (process.env.AI_MODEL_DEFAULT || '').trim();
  return model && !/^gemini/i.test(model) ? model : 'gpt-6-luna';
}

export function resolveDefaultAITimeoutSeconds(): number {
  const value = Number(process.env.AI_TIMEOUT_SECONDS || 60);
  return Number.isFinite(value) ? Math.min(180, Math.max(10, Math.round(value))) : 60;
}

export function migrateAISettings(): void {
  db.transaction(() => {
    const now = new Date().toISOString();
    // Never carry a Gemini credential over to OpenAI.
    db.prepare(`UPDATE ai_settings SET provider_code='OPENAI', api_key_encrypted='',
      base_url=NULL, model=?, timeout_seconds=?, updated_by='Système (Migration M1)', updated_at=?
      WHERE UPPER(provider_code)='GEMINI'`).run(resolveDefaultOpenAIModel(), resolveDefaultAITimeoutSeconds(), now);
    // A pre-existing database can have no active settings row.
    const active = db.prepare('SELECT id FROM ai_settings WHERE is_active=1 LIMIT 1').get();
    if (!active) {
      db.prepare(`INSERT INTO ai_settings (id, provider_code, api_key_encrypted, base_url, model, timeout_seconds,
        is_active, updated_by, updated_at) VALUES (?, 'OPENAI', '', NULL, ?, ?, 1, 'Système (Migration M1)', ?)`)
        .run('ai-' + crypto.randomUUID(), resolveDefaultOpenAIModel(), resolveDefaultAITimeoutSeconds(), now);
    }
  })();
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      institution TEXT,
      faculty TEXT,
      matricule TEXT,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      label TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS permissions (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      description TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_roles (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
      PRIMARY KEY (user_id, role_id)
    );

    CREATE TABLE IF NOT EXISTS role_permissions (
      role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
      permission_id TEXT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
      PRIMARY KEY (role_id, permission_id)
    );

    CREATE TABLE IF NOT EXISTS subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      plan_code TEXT NOT NULL DEFAULT 'STANDARD',
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      max_attached_docs INTEGER NOT NULL DEFAULT 2,
      daily_ai_messages INTEGER NOT NULL DEFAULT 30,
      starts_at TEXT NOT NULL,
      ends_at TEXT
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      name TEXT NOT NULL,
      parent_name TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stored_files (
      id TEXT PRIMARY KEY,
      storage_key TEXT NOT NULL,
      original_filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      checksum TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'READY',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS publications (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      work_type TEXT NOT NULL,
      author_name TEXT,
      promoter_name TEXT,
      faculty TEXT,
      department TEXT,
      academic_year TEXT,
      domain TEXT,
      abstract TEXT,
      file_id TEXT REFERENCES stored_files(id) ON DELETE SET NULL,
      visibility TEXT NOT NULL DEFAULT 'PUBLIC',
      status TEXT NOT NULL DEFAULT 'en_attente_validation',
      extraction_status TEXT NOT NULL DEFAULT 'non_tentée',
      rejection_reason TEXT,
      submitted_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      validated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      validated_at TEXT,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS publication_pages (
      id TEXT PRIMARY KEY,
      publication_id TEXT NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
      page_number INTEGER NOT NULL,
      section_label TEXT,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS publication_decisions (
      id TEXT PRIMARY KEY,
      publication_id TEXT NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
      actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      reason TEXT,
      file_id TEXT REFERENCES stored_files(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_publication_decisions_pub ON publication_decisions(publication_id, created_at);

    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'plateforme',
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS conversation_publications (
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      publication_id TEXT NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
      added_at TEXT NOT NULL,
      PRIMARY KEY (conversation_id, publication_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'COMPLETED',
      created_at TEXT NOT NULL,
      model_used TEXT
    );

    -- Daily counters deliberately independent of conversations and messages:
    -- deleting a conversation must not restore already consumed quota.
    CREATE TABLE IF NOT EXISTS ai_message_usage (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      usage_day TEXT NOT NULL,
      message_count INTEGER NOT NULL DEFAULT 0 CHECK(message_count >= 0),
      PRIMARY KEY (user_id, usage_day)
    );

    CREATE TABLE IF NOT EXISTS voice_usage (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      usage_day TEXT NOT NULL,
      characters INTEGER NOT NULL DEFAULT 0 CHECK(characters >= 0),
      PRIMARY KEY (user_id, usage_day)
    );

    CREATE TABLE IF NOT EXISTS message_sources (
      id TEXT PRIMARY KEY,
      message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      publication_id TEXT NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
      publication_title TEXT NOT NULL,
      page_number INTEGER,
      source_kind TEXT NOT NULL DEFAULT 'CITATION',
      section_label TEXT,
      excerpt TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS favorites (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      publication_id TEXT NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, publication_id)
    );

    CREATE TABLE IF NOT EXISTS reading_history (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      publication_id TEXT NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
      last_page INTEGER DEFAULT 1,
      last_read_at TEXT NOT NULL,
      UNIQUE(user_id, publication_id)
    );

    CREATE TABLE IF NOT EXISTS forum_topics (
      id TEXT PRIMARY KEY,
      author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      author_name TEXT NOT NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      likes_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'PUBLISHED',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS forum_replies (
      id TEXT PRIMARY KEY,
      topic_id TEXT NOT NULL REFERENCES forum_topics(id) ON DELETE CASCADE,
      author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      author_name TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      resource_type TEXT NOT NULL,
      resource_id TEXT NOT NULL,
      target_title TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      decision_note TEXT,
      resolved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      resolved_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS articles (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      reading_minutes INTEGER NOT NULL DEFAULT 5,
      summary TEXT NOT NULL,
      content TEXT NOT NULL,
      author_name TEXT NOT NULL,
      featured INTEGER NOT NULL DEFAULT 0,
      image_url TEXT,
      published_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      date_label TEXT NOT NULL,
      day_badge TEXT NOT NULL,
      month_badge TEXT NOT NULL,
      time_range TEXT NOT NULL,
      location TEXT NOT NULL,
      tags TEXT NOT NULL,
      participation_info TEXT NOT NULL,
      description TEXT NOT NULL,
      image_url TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS event_registrations (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      registered_at TEXT NOT NULL,
      PRIMARY KEY (user_id, event_id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      read_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_settings (
      id TEXT PRIMARY KEY,
      provider_code TEXT NOT NULL DEFAULT 'OPENAI',
      api_key_encrypted TEXT NOT NULL DEFAULT '',
      base_url TEXT,
      model TEXT NOT NULL DEFAULT 'gpt-6-luna',
      timeout_seconds INTEGER NOT NULL DEFAULT 60,
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_by TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_usage_logs (
      id TEXT PRIMARY KEY,
      task_type TEXT NOT NULL,
      provider_code TEXT NOT NULL,
      model TEXT NOT NULL,
      input_tokens INTEGER NOT NULL DEFAULT 0,
      output_tokens INTEGER NOT NULL DEFAULT 0,
      cached_input_tokens INTEGER NOT NULL DEFAULT 0,
      reasoning_tokens INTEGER NOT NULL DEFAULT 0,
      total_tokens INTEGER NOT NULL DEFAULT 0,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      error_code TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ai_usage_logs_created ON ai_usage_logs(created_at);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_user_id TEXT,
      actor_name TEXT,
      action TEXT NOT NULL,
      resource_type TEXT NOT NULL,
      resource_id TEXT NOT NULL,
      metadata TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_publications_status ON publications(status);
    CREATE INDEX IF NOT EXISTS idx_publications_type ON publications(work_type);
    CREATE INDEX IF NOT EXISTS idx_publication_pages_pub ON publication_pages(publication_id, page_number);
    CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id);
    CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id);
  `);

  // Previous conversations remain readable; old model identities are unknown.
  const messageColumns = db.prepare('PRAGMA table_info(messages)').all() as Array<{ name: string }>;
  if (!messageColumns.some(col => col.name === 'model_used')) {
    db.exec('ALTER TABLE messages ADD COLUMN model_used TEXT');
  }

  // Explicitly distinguish documentary citations from reading suggestions.
  const sourceColumns = db.prepare('PRAGMA table_info(message_sources)').all() as Array<{ name: string }>;
  if (!sourceColumns.some((col) => col.name === 'source_kind')) {
    db.exec(`ALTER TABLE message_sources ADD COLUMN source_kind TEXT NOT NULL DEFAULT 'CITATION';
      UPDATE message_sources SET source_kind = 'SUGGESTION', page_number = NULL
      WHERE section_label LIKE 'SUGGESTION ·%' AND page_number = 1
        AND NOT EXISTS (
          SELECT 1 FROM publication_pages pp
          WHERE pp.publication_id = message_sources.publication_id
            AND pp.page_number = message_sources.page_number
            AND pp.section_label = message_sources.section_label
        );`);
  }

  // Idempotent migration: ensure matricule column exists on pre-existing databases
  const userColumns = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userColumns.some((col) => col.name === 'matricule')) {
    db.exec('ALTER TABLE users ADD COLUMN matricule TEXT');
  }

  // Additive migration: preserve prior publications and all existing decisions.
  const publicationColumns = db.prepare('PRAGMA table_info(publications)').all() as Array<{ name: string }>;
  if (!publicationColumns.some(col => col.name === 'probably_scanned')) {
    db.exec('ALTER TABLE publications ADD COLUMN probably_scanned INTEGER NOT NULL DEFAULT 0');
  }

  // Unique index on users(matricule); fall back to non-unique index if legacy duplicates exist
  try {
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_matricule_unique ON users(matricule)');
  } catch (err) {
    console.warn(
      '[GALILEO][DB] Impossible de créer un index unique sur users(matricule) à cause de doublons existants ; création d’un index simple à la place.',
      err instanceof Error ? err.message : err
    );
    db.exec('CREATE INDEX IF NOT EXISTS idx_users_matricule ON users(matricule)');
  }

  // Idempotent migration: switch legacy .jpg image URLs to .webp in articles and events
  db.exec(`
    UPDATE articles SET image_url = REPLACE(image_url, '.jpg', '.webp') WHERE image_url LIKE '%.jpg';
    UPDATE events SET image_url = REPLACE(image_url, '.jpg', '.webp') WHERE image_url LIKE '%.jpg';
  `);

  seedInitialDataIfNeeded();
  migrateAISettings();
  initCatalogSearch(db);

  // Backfill legacy usage without resetting already recorded usage (including deleted chats).
  db.exec(`
    INSERT INTO ai_message_usage (user_id, usage_day, message_count)
    SELECT c.user_id, substr(m.created_at, 1, 10), COUNT(*)
      FROM messages m JOIN conversations c ON c.id = m.conversation_id
      WHERE m.role = 'user'
      GROUP BY c.user_id, substr(m.created_at, 1, 10)
      ON CONFLICT(user_id, usage_day) DO UPDATE SET
        message_count = MAX(ai_message_usage.message_count, excluded.message_count);
  `);

  // Upgrade demo message msg-demo-2 with rich Markdown + LaTeX equation & comparison table
  const richDemoReply = `D’après le travail **Introduction aux systèmes distribués** de Jean-Baptiste M. (2024-2025) :

### 1. Arbitrage du théorème CAP
En présence d’un partitionnement réseau ($P$), un système distribué doit arbitrer entre :
- **Cohérence forte (*Consistency*, $C$)** : toutes les lectures renvoient la dernière écriture validée.
- **Disponibilité immédiate (*Availability*, $A$)** : chaque nœud non défaillant répond sans attendre la résorption de la partition.

### 2. Algorithmes de consensus & Quorum mathématique
Les protocoles **Raft** et **Paxos** garantissent la sécurité d’une machine à états répliquée tant qu’un quorum majoritaire $Q$ de nœuds sur $N$ serveurs (tolérant $f$ pannes) demeure actif :

$$Q = \\left\\lfloor \\frac{N}{2} \\right\\rfloor + 1 \\quad \\text{avec} \\quad N \\ge 2f + 1$$

| Propriété évaluée | Consensus Raft / Paxos (CP) | Réplication asynchrone (AP) |
| :--- | :--- | :--- |
| **Condition de validation** | Quorum strict $Q > N/2$ | Réponse locale immédiate |
| **Disponibilité mesurée (p. 4)** | $99,94\\%$ sous panne isolée | $\\approx 99,99\\%$ (cohérence à terme) |
| **Latence médiane** | $+14\\%$ (accord inter-nœuds) | Minimale |

### 3. Ordonnancement causal
Les **horloges logiques de Lamport** ($L(a) < L(b)$) et les **horloges vectorielles** ordonnent partiellement les événements distribués sans dépendre d’une horloge physique globale.`;

  db.prepare('UPDATE messages SET content = ? WHERE id = ?').run(richDemoReply, 'msg-demo-2');
}

function seedInitialDataIfNeeded() {
  const existingRoles = db.prepare('SELECT COUNT(*) as cnt FROM roles').get() as { cnt: number };
  if (existingRoles.cnt > 0) {
    return;
  }

  const now = '2026-11-09T08:00:00Z';

  // 1. Roles & Permissions
  const roles = [
    { id: 'role-member', code: 'MEMBER', label: 'Membre' },
    { id: 'role-moderator', code: 'MODERATOR', label: 'Modérateur' },
    { id: 'role-admin', code: 'ADMIN', label: 'Administrateur' },
  ];
  const insertRole = db.prepare('INSERT INTO roles (id, code, label) VALUES (?, ?, ?)');
  for (const r of roles) insertRole.run(r.id, r.code, r.label);

  const perms = [
    { id: 'p-pub-read', code: 'publication.read', desc: 'Lire les publications publiées' },
    { id: 'p-pub-submit', code: 'publication.submit', desc: 'Déposer un travail académique' },
    { id: 'p-pub-validate', code: 'publication.validate', desc: 'Valider ou rejeter un dépôt' },
    { id: 'p-conv-create', code: 'conversation.create', desc: 'Créer une conversation IA' },
    { id: 'p-conv-read', code: 'conversation.read.own', desc: 'Lire ses propres conversations' },
    { id: 'p-conv-send', code: 'conversation.message.send', desc: 'Envoyer un message à l’assistant' },
    { id: 'p-mod-read', code: 'moderation.queue.read', desc: 'Consulter la file de modération' },
    { id: 'p-mod-decide', code: 'moderation.decision.create', desc: 'Prendre une décision de modération' },
    { id: 'p-user-manage', code: 'user.manage', desc: 'Gérer les utilisateurs' },
    { id: 'p-role-manage', code: 'role.manage', desc: 'Gérer les rôles et permissions' },
    { id: 'p-ai-manage', code: 'ai_settings.manage', desc: 'Configurer le fournisseur IA' },
    { id: 'p-audit-read', code: 'audit.read', desc: 'Consulter les journaux d’audit' },
  ];
  const insertPerm = db.prepare('INSERT INTO permissions (id, code, description) VALUES (?, ?, ?)');
  for (const p of perms) insertPerm.run(p.id, p.code, p.desc);

  const insertRolePerm = db.prepare('INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)');
  // MEMBER permissions
  for (const pId of ['p-pub-read', 'p-pub-submit', 'p-conv-create', 'p-conv-read', 'p-conv-send']) {
    insertRolePerm.run('role-member', pId);
  }
  // MODERATOR permissions
  for (const pId of ['p-pub-read', 'p-pub-submit', 'p-pub-validate', 'p-conv-create', 'p-conv-read', 'p-conv-send', 'p-mod-read', 'p-mod-decide']) {
    insertRolePerm.run('role-moderator', pId);
  }
  // ADMIN permissions (all)
  for (const p of perms) {
    insertRolePerm.run('role-admin', p.id);
  }

  // 2. Demo Accounts (clearly marked is_demo = 1 as required by specification)
  const demoPass = hashPassword(
    process.env.DEMO_ACCOUNT_PASSWORD || crypto.randomBytes(32).toString('hex')
  );
  const insertUser = db.prepare(`
    INSERT INTO users (id, email, password_hash, first_name, last_name, institution, faculty, status, is_demo, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', 1, ?, ?)
  `);
  const insertUserRole = db.prepare('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)');
  const insertSub = db.prepare(`
    INSERT INTO subscriptions (id, user_id, plan_code, status, max_attached_docs, daily_ai_messages, starts_at)
    VALUES (?, ?, ?, 'ACTIVE', ?, ?, ?)
  `);

  // User 1: Aline K. (Membre Standard)
  insertUser.run('user-aline', 'aline.k@galileo-edu.org', demoPass, 'Aline', 'K.', 'Université Officielle de Bukavu', 'Sciences / Informatique', now, now);
  insertUserRole.run('user-aline', 'role-member');
  insertSub.run('sub-aline', 'user-aline', 'STANDARD', 2, 30, now);

  // User 2: Jean-Baptiste M. (Membre Premium)
  insertUser.run('user-jb', 'jb.m@galileo-edu.org', demoPass, 'Jean-Baptiste', 'M.', 'Université Catholique de Bukavu', 'Sciences / Informatique', now, now);
  insertUserRole.run('user-jb', 'role-member');
  insertSub.run('sub-jb', 'user-jb', 'PREMIUM', 10, 200, now);

  // User 3: David M. (Modérateur)
  insertUser.run('user-david', 'david.mod@galileo-edu.org', demoPass, 'David', 'M.', 'Comité Scientifique GALILEO', 'Économie & Gestion', now, now);
  insertUserRole.run('user-david', 'role-member');
  insertUserRole.run('user-david', 'role-moderator');
  insertSub.run('sub-david', 'user-david', 'STANDARD', 5, 100, now);

  // User 4: Sarah N. (Administratrice)
  insertUser.run('user-admin', 'admin@galileo-edu.org', demoPass, 'Sarah', 'N.', 'Direction Académique GALILEO', 'Administration & Recherche', now, now);
  insertUserRole.run('user-admin', 'role-member');
  insertUserRole.run('user-admin', 'role-moderator');
  insertUserRole.run('user-admin', 'role-admin');
  insertSub.run('sub-admin', 'user-admin', 'PREMIUM', 15, 500, now);

  // 3. Categories / Taxonomies
  const insertCat = db.prepare('INSERT INTO categories (id, kind, name, parent_name, created_at) VALUES (?, ?, ?, ?, ?)');
  const initialCategories = [
    ['cat-fac-sci', 'FACULTY', 'Faculté des Sciences', null],
    ['cat-fac-eco', 'FACULTY', 'Faculté des Sciences Économiques et de Gestion', null],
    ['cat-fac-med', 'FACULTY', 'Faculté de Médecine et Santé Publique', null],
    ['cat-fac-dro', 'FACULTY', 'Faculté de Droit et Sciences Politiques', null],
    ['cat-dep-inf', 'DEPARTMENT', 'Informatique & Systèmes', 'Faculté des Sciences'],
    ['cat-dep-mat', 'DEPARTMENT', 'Mathématiques & Data Science', 'Faculté des Sciences'],
    ['cat-dep-eco', 'DEPARTMENT', 'Économie du Développement', 'Faculté des Sciences Économiques et de Gestion'],
    ['cat-dep-fin', 'DEPARTMENT', 'Gestion Financière', 'Faculté des Sciences Économiques et de Gestion'],
    ['cat-dep-san', 'DEPARTMENT', 'Épidémiologie & Santé Publique', 'Faculté de Médecine et Santé Publique'],
    ['cat-type-tfc', 'WORK_TYPE', 'TFC (Travail de fin de cycle)', null],
    ['cat-type-mem', 'WORK_TYPE', 'Mémoire', null],
    ['cat-type-syl', 'WORK_TYPE', 'Syllabus', null],
    ['cat-type-prj', 'WORK_TYPE', 'Projet tutoré', null],
    ['cat-type-art', 'WORK_TYPE', 'Article scientifique', null],
  ];
  for (const [id, kind, name, parent] of initialCategories) {
    insertCat.run(id, kind, name, parent, now);
  }

  // 4. Seed Real PDFs & Publications (Published + Pending Validation)
  const insertFile = db.prepare(`
    INSERT INTO stored_files (id, storage_key, original_filename, mime_type, size_bytes, checksum, status, created_at)
    VALUES (?, ?, ?, 'application/pdf', ?, ?, 'READY', ?)
  `);
  const insertPub = db.prepare(`
    INSERT INTO publications (
      id, title, work_type, author_name, promoter_name, faculty, department, academic_year,
      domain, abstract, file_id, visibility, status, extraction_status, submitted_by, validated_by, validated_at, is_demo, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PUBLIC', ?, ?, ?, ?, ?, 1, ?, ?)
  `);
  const insertPage = db.prepare(`
    INSERT INTO publication_pages (id, publication_id, page_number, section_label, content, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const seedWorks: Array<{
    id: string;
    filename: string;
    title: string;
    workType: string;
    author: string;
    promoter: string | null;
    faculty: string;
    department: string;
    year: string;
    domain: string;
    abstract: string;
    status: 'publié' | 'en_attente_validation';
    extractionStatus: 'validée' | 'extraite';
    submittedBy: string;
    pages: GeneratedPdfPage[];
  }> = [
    {
      id: 'pub-dist-sys',
      filename: 'tfc_systemes_distribues_jb_2025.pdf',
      title: 'Introduction aux systèmes distribués',
      workType: 'TFC',
      author: 'Jean-Baptiste M.',
      promoter: 'Prof. Emmanuel K.',
      faculty: 'Faculté des Sciences',
      department: 'Informatique',
      year: '2024-2025',
      domain: 'Informatique',
      abstract: 'Ce travail présente les principes fondamentaux des systèmes distribués, leurs architectures, leurs mécanismes de communication et leurs enjeux de disponibilité et de tolérance aux pannes dans les réseaux académiques.',
      status: 'publié',
      extractionStatus: 'validée',
      submittedBy: 'user-jb',
      pages: [
        {
          pageNumber: 1,
          sectionLabel: 'Page de garde & Métadonnées',
          lines: [
            'TITRE : Introduction aux systèmes distribués',
            'TYPE DE TRAVAIL : Travail de fin de cycle (TFC)',
            'AUTEUR : Jean-Baptiste M.',
            'DIRECTEUR / PROMOTEUR : Prof. Emmanuel K.',
            'FACULTE : Faculté des Sciences',
            'FILIERE / DEPARTEMENT : Informatique',
            'ANNEE ACADEMIQUE : 2024-2025',
            'RESUME : Ce travail présente les principes fondamentaux des systèmes distribués,',
            'leurs architectures, leurs mécanismes de communication et leurs enjeux de disponibilité.',
          ],
        },
        {
          pageNumber: 2,
          sectionLabel: 'Chapitre 1 — Architectures et Modèles de Communication',
          lines: [
            'CHAPITRE 1 : ARCHITECTURES ET MODELES DE COMMUNICATION',
            'Un système distribué est un ensemble de noeuds autonomes interconnectés par un réseau',
            'qui apparaissent aux utilisateurs comme un système unique et cohérent.',
            'On distingue trois grandes architectures : les architectures client-serveur multi-niveaux,',
            'les architectures pair-à-pair (P2P) décentralisées et les architectures orientées microservices.',
            'Les mécanismes de communication reposent sur les appels de procédures à distance (RPC/gRPC)',
            'ainsi que sur les files de messages asynchrones garantissant le découplage temporel.',
          ],
        },
        {
          pageNumber: 3,
          sectionLabel: 'Chapitre 2 — Horloges Logiques, Consensus et Théorème CAP',
          lines: [
            'CHAPITRE 2 : HORLOGES LOGIQUES, CONSENSUS ET THEOREME CAP',
            'En l absence d une horloge physique globale parfaitement synchronisée, les horloges logiques',
            'de Lamport et les horloges vectorielles permettent d ordonner partiellement les événements.',
            'Le théorème CAP démontre qu en présence d un partitionnement réseau (P), un système distribué',
            'doit arbitrer entre la cohérence forte (Consistency) et la disponibilité immédiate (Availability).',
            'Les algorithmes de consensus Raft et Paxos assurent la réplication fiable d une machine à états',
            'tant qu une majorité stricte de noeuds (quorum N/2 + 1) demeure opérationnelle.',
          ],
        },
        {
          pageNumber: 4,
          sectionLabel: 'Chapitre 3 — Application aux Infrastructures Universitaires',
          lines: [
            'CHAPITRE 3 : APPLICATION AUX INFRASTRUCTURES UNIVERSITAIRES DE BUKAVU',
            'Dans un contexte de connectivité intermittente entre campus universitaires,',
            'nous proposons une architecture hybride combinant un cache local répliqué et une synchronisation',
            'différée basée sur des journaux d événements immuables.',
            'Les tests expérimentaux menés sur 5 noeuds locaux montrent une disponibilité de 99,4 pourcent',
            'et un temps moyen de resynchronisation inférieur à 1,8 seconde après rétablissement du lien.',
          ],
        },
      ],
    },
    {
      id: 'pub-methodo',
      filename: 'memoire_methodologie_recherche_2025.pdf',
      title: 'Méthodologie de recherche scientifique',
      workType: 'MEMOIRE',
      author: 'Aline K.',
      promoter: 'Prof. Chantal B.',
      faculty: 'Faculté des Sciences',
      department: 'Méthodologie & Recherche',
      year: '2024-2025',
      domain: 'Méthodologie',
      abstract: 'Guide méthodologique approfondi sur la formulation de la problématique, la construction de la revue de littérature, l’échantillonnage empirique et les normes de citation académique pour les mémoires de master.',
      status: 'publié',
      extractionStatus: 'validée',
      submittedBy: 'user-aline',
      pages: [
        {
          pageNumber: 1,
          sectionLabel: 'Page de garde',
          lines: [
            'TITRE : Méthodologie de recherche scientifique',
            'TYPE DE TRAVAIL : Mémoire',
            'AUTEUR : Aline K.',
            'PROMOTEUR : Prof. Chantal B.',
            'FACULTE : Faculté des Sciences',
            'DEPARTEMENT : Méthodologie & Recherche',
            'ANNEE ACADEMIQUE : 2024-2025',
            'RESUME : Ce mémoire détaille les étapes rigoureuses de conception d un travail scientifique :',
            'question de départ, revue systématique de littérature, protocole empirique et intégrité.',
          ],
        },
        {
          pageNumber: 2,
          sectionLabel: 'Section 1 — Formulation de la Problématique et Hypothèses',
          lines: [
            'SECTION 1 : FORMULATION DE LA PROBLEMATIQUE ET DES HYPOTHESES',
            'Une problématique scientifique valide doit articuler un écart de connaissance clairement identifié',
            'dans la littérature avec une question centrale falsifiable et mesurable.',
            'Chaque hypothèse de recherche doit définir explicitement ses variables indépendantes,',
            'ses variables dépendantes et ses indicateurs empiriques de vérification.',
          ],
        },
        {
          pageNumber: 3,
          sectionLabel: 'Section 2 — Structuration de la Revue de Littérature et Citations',
          lines: [
            'SECTION 2 : STRUCTURATION DE LA REVUE DE LITTERATURE ET CITATIONS',
            'La revue de littérature ne doit jamais être un simple catalogue chronologique d auteurs.',
            'Elle doit organiser les travaux antérieurs par courants thématiques, confronter les méthodes',
            'et justifier le positionnement théorique du mémoire.',
            'Toute affirmation factuelle ou emprunt conceptuel exige une référence vérifiable (norme APA 7e éd.)',
            'incluant l auteur, l année de publication et la pagination exacte.',
          ],
        },
      ],
    },
    {
      id: 'pub-data-exp',
      filename: 'memoire_analyse_donnees_experimentales_2025.pdf',
      title: 'Analyse des données expérimentales',
      workType: 'MEMOIRE',
      author: 'Dr. Olivier M.',
      promoter: 'Prof. Henri N.',
      faculty: 'Faculté des Sciences',
      department: 'Mathématiques & Data Science',
      year: '2024-2025',
      domain: 'Sciences',
      abstract: 'Étude des méthodes statistiques paramétriques et non paramétriques, intervalles de confiance, régression multivariée et reproductibilité des protocoles expérimentaux sous Python et R.',
      status: 'publié',
      extractionStatus: 'validée',
      submittedBy: 'user-jb',
      pages: [
        {
          pageNumber: 1,
          sectionLabel: 'Page de garde',
          lines: [
            'TITRE : Analyse des données expérimentales',
            'TYPE DE TRAVAIL : Mémoire',
            'AUTEUR : Dr. Olivier M.',
            'PROMOTEUR : Prof. Henri N.',
            'FACULTE : Faculté des Sciences',
            'DEPARTEMENT : Mathématiques & Data Science',
            'ANNEE ACADEMIQUE : 2024-2025',
          ],
        },
        {
          pageNumber: 2,
          sectionLabel: 'Chapitre 1 — Nettoyage, Normalité et Tests Statistiques',
          lines: [
            'CHAPITRE 1 : NETTOYAGE, NORMALITE ET TESTS STATISTIQUES',
            'Avant tout test d hypothèse, la distribution des résidus doit être vérifiée par le test de Shapiro-Wilk.',
            'Lorsque l hypothèse de normalité est rejetée (p < 0.05), les tests non paramétriques tels que',
            'Mann-Whitney ou Kruskal-Wallis doivent être privilégiés afin d éviter les biais d estimation.',
          ],
        },
      ],
    },
    {
      id: 'pub-db-adv',
      filename: 'syllabus_bases_de_donnees_avancees_2025.pdf',
      title: 'Bases de données avancées',
      workType: 'SYLLABUS',
      author: 'Prof. Emmanuel K.',
      promoter: null,
      faculty: 'Faculté des Sciences',
      department: 'Informatique',
      year: '2024-2025',
      domain: 'Informatique',
      abstract: 'Support de cours universitaire couvrant l’optimisation des requêtes SQL, l’indexation B-Tree et GIN, l’isolation transactionnelle ACID/MVCC et la modélisation hybride relationnelle-documentaire.',
      status: 'publié',
      extractionStatus: 'validée',
      submittedBy: 'user-admin',
      pages: [
        {
          pageNumber: 1,
          sectionLabel: 'Syllabus — Optimisation et Transactions MVCC',
          lines: [
            'TITRE : Bases de données avancées',
            'TYPE DE TRAVAIL : Syllabus',
            'AUTEUR : Prof. Emmanuel K.',
            'FACULTE : Faculté des Sciences',
            'DEPARTEMENT : Informatique',
            'ANNEE ACADEMIQUE : 2024-2025',
            'Ce syllabus étudie le contrôle de concurrence multi-versions (MVCC), les plans d exécution',
            'et le dimensionnement des index composites pour les charges transactionnelles élevées.',
          ],
        },
      ],
    },
    {
      id: 'pub-eco-dev',
      filename: 'memoire_economie_developpement_2025.pdf',
      title: 'Économie du développement et entrepreneuriat local',
      workType: 'MEMOIRE',
      author: 'Clarisse B.',
      promoter: 'Prof. Dieudonné M.',
      faculty: 'Faculté des Sciences Économiques et de Gestion',
      department: 'Économie du Développement',
      year: '2024-2025',
      domain: 'Économie',
      abstract: 'Analyse économétrique de l’impact du microcrédit numérique et des coopératives universitaires sur la création de PME innovantes au Sud-Kivu entre 2021 et 2025.',
      status: 'publié',
      extractionStatus: 'validée',
      submittedBy: 'user-david',
      pages: [
        {
          pageNumber: 1,
          sectionLabel: 'Synthèse et Résultats Économétriques',
          lines: [
            'TITRE : Économie du développement et entrepreneuriat local',
            'TYPE DE TRAVAIL : Mémoire',
            'AUTEUR : Clarisse B.',
            'PROMOTEUR : Prof. Dieudonné M.',
            'FACULTE : Faculté des Sciences Économiques et de Gestion',
            'ANNEE ACADEMIQUE : 2024-2025',
            'L étude porte sur un échantillon de 240 petites entreprises locales à Bukavu.',
            'L accès aux réseaux de mentorat académique augmente de 34 pourcent la survie à 3 ans.',
          ],
        },
      ],
    },
    {
      id: 'pub-net-sec',
      filename: 'projet_tutore_reseaux_informatiques_2025.pdf',
      title: 'Réseaux informatiques et sécurité des campus',
      workType: 'PROJET_TUTORE',
      author: 'Cédric L.',
      promoter: 'Ir. Patrick B.',
      faculty: 'Faculté des Sciences',
      department: 'Informatique',
      year: '2024-2025',
      domain: 'Informatique',
      abstract: 'Conception d’une architecture VLAN segmentée avec authentification 802.1X (RADIUS) et supervision temps réel pour l’interconnexion sécurisée des laboratoires de recherche.',
      status: 'publié',
      extractionStatus: 'validée',
      submittedBy: 'user-jb',
      pages: [
        {
          pageNumber: 1,
          sectionLabel: 'Architecture VLAN & Authentification 802.1X',
          lines: [
            'TITRE : Réseaux informatiques et sécurité des campus',
            'TYPE DE TRAVAIL : Projet tutoré',
            'AUTEUR : Cédric L.',
            'PROMOTEUR : Ir. Patrick B.',
            'FACULTE : Faculté des Sciences',
            'ANNEE ACADEMIQUE : 2024-2025',
            'Déploiement de trois VLAN distincts (Administration, Recherche, Invités) avec filtrage pare-feu.',
          ],
        },
      ],
    },
    // Pending works in Moderation / Admin queue (matching Figma Moderation screen!)
    {
      id: 'pub-pending-1',
      filename: 'pending_tfc_gestion_financiere_david_2026.pdf',
      title: 'Gestion financière et résilience des coopératives agricoles',
      workType: 'TFC',
      author: 'David M.',
      promoter: 'Prof. Dieudonné M.',
      faculty: 'Faculté des Sciences Économiques et de Gestion',
      department: 'Gestion Financière',
      year: '2025-2026',
      domain: 'Économie',
      abstract: 'Évaluation des ratios de solvabilité et des mécanismes de gouvernance financière des coopératives agricoles de la région des Grands Lacs.',
      status: 'en_attente_validation',
      extractionStatus: 'extraite',
      submittedBy: 'user-david',
      pages: [
        {
          pageNumber: 1,
          sectionLabel: 'Page de garde extraite',
          lines: [
            'TITRE : Gestion financière et résilience des coopératives agricoles',
            'TYPE DE TRAVAIL : Travail de fin de cycle (TFC)',
            'AUTEUR : David M.',
            'PROMOTEUR : Prof. Dieudonné M.',
            'FACULTE : Faculté des Sciences Économiques et de Gestion',
            'DEPARTEMENT : Gestion Financière',
            'ANNEE ACADEMIQUE : 2025-2026',
            'RESUME : Évaluation des ratios de solvabilité et des mécanismes de gouvernance financière.',
          ],
        },
      ],
    },
    {
      id: 'pub-pending-2',
      filename: 'pending_article_sante_publique_sarah_2026.pdf',
      title: 'Surveillance épidémiologique communautaire et santé publique',
      workType: 'ARTICLE',
      author: 'Sarah N.',
      promoter: null,
      faculty: 'Faculté de Médecine et Santé Publique',
      department: 'Épidémiologie & Santé Publique',
      year: '2025-2026',
      domain: 'Santé',
      abstract: 'Analyse des dispositifs numériques de collecte de données sanitaires de terrain et protocoles d’alerte précoce en milieu périurbain.',
      status: 'en_attente_validation',
      extractionStatus: 'extraite',
      submittedBy: 'user-aline',
      pages: [
        {
          pageNumber: 1,
          sectionLabel: 'Manuscrit soumis',
          lines: [
            'TITRE : Surveillance épidémiologique communautaire et santé publique',
            'TYPE DE TRAVAIL : Article scientifique',
            'AUTEUR : Sarah N.',
            'FACULTE : Faculté de Médecine et Santé Publique',
            'ANNEE ACADEMIQUE : 2025-2026',
          ],
        },
      ],
    },
  ];

  for (const w of seedWorks) {
    const fileMeta = writeSeedPdfFile(UPLOADS_DIR, w.filename, w.pages);
    const fileId = `file-${w.id}`;
    insertFile.run(fileId, fileMeta.storageKey, w.filename, fileMeta.sizeBytes, fileMeta.checksum, now);
    insertPub.run(
      w.id,
      w.title,
      w.workType,
      w.author,
      w.promoter,
      w.faculty,
      w.department,
      w.year,
      w.domain,
      w.abstract,
      fileId,
      w.status,
      w.extractionStatus,
      w.submittedBy,
      w.status === 'publié' ? 'user-admin' : null,
      w.status === 'publié' ? now : null,
      now,
      now
    );
    for (const p of w.pages) {
      insertPage.run(`page-${w.id}-${p.pageNumber}`, w.id, p.pageNumber, p.sectionLabel, p.lines.join('\n'), now);
    }
  }

  // 5. Initial Favorites & Reading History for Aline K.
  db.prepare('INSERT INTO favorites (user_id, publication_id, created_at) VALUES (?, ?, ?)').run('user-aline', 'pub-dist-sys', now);
  db.prepare('INSERT INTO favorites (user_id, publication_id, created_at) VALUES (?, ?, ?)').run('user-aline', 'pub-methodo', now);
  db.prepare('INSERT INTO reading_history (id, user_id, publication_id, last_page, last_read_at) VALUES (?, ?, ?, ?, ?)').run(
    'rh-1',
    'user-aline',
    'pub-dist-sys',
    2,
    now
  );

  // 6. Seed Forum Discussions (matching Figma PDF screens)
  const insertTopic = db.prepare(`
    INSERT INTO forum_topics (id, author_id, author_name, category, title, content, likes_count, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'PUBLISHED', ?, ?)
  `);
  const insertReply = db.prepare(`
    INSERT INTO forum_replies (id, topic_id, author_id, author_name, content, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  insertTopic.run(
    'topic-memoire',
    'user-aline',
    'Aline K.',
    'Méthodologie',
    'Comment bien structurer un mémoire scientifique ?',
    'Bonjour à tous, je commence la rédaction de mon mémoire et je voudrais connaître les bonnes pratiques pour structurer les chapitres, formuler la problématique et organiser la revue de littérature. Quels conseils pourriez-vous partager ?',
    12,
    '2026-11-04T10:00:00Z',
    '2026-11-09T07:00:00Z'
  );
  insertReply.run(
    'reply-1',
    'topic-memoire',
    'user-jb',
    'Jean-Baptiste M.',
    "Commence par définir clairement ton objectif de recherche et valide le plan détaillé avec ton directeur avant de rédiger les chapitres empiriques.",
    '2026-11-04T11:30:00Z'
  );
  insertReply.run(
    'reply-2',
    'topic-memoire',
    'user-david',
    'David M.',
    "Pour la revue de littérature, classe les sources par thèmes scientifiques plutôt que par ordre chronologique et compare systématiquement leurs méthodes.",
    '2026-11-05T09:15:00Z'
  );
  insertReply.run(
    'reply-3',
    'topic-memoire',
    'user-admin',
    'Sarah N.',
    "Je recommande également de consulter le mémoire « Méthodologie de recherche scientifique » disponible dans la bibliothèque GALILEO et de l'attacher à l'assistant IA pour vérifier tes normes de citation.",
    '2026-11-06T14:20:00Z'
  );

  insertTopic.run(
    'topic-orientation',
    'user-jb',
    'Jean-Baptiste M.',
    'Informatique',
    'Quelle orientation choisir après une licence en informatique ?',
    'Quelles sont les meilleures pistes de spécialisation entre l’ingénierie des systèmes distribués, la science des données et la cybersécurité pour un master de recherche ?',
    8,
    '2026-11-07T15:00:00Z',
    '2026-11-08T18:00:00Z'
  );
  insertReply.run(
    'reply-4',
    'topic-orientation',
    'user-aline',
    'Aline K.',
    'Les systèmes distribués et l’analyse de données offrent d’excellentes synergies pour les projets de recherche appliquée sur nos campus.',
    '2026-11-08T09:00:00Z'
  );

  insertTopic.run(
    'topic-python',
    'user-david',
    'David M.',
    'Sciences',
    'Ressources pour apprendre Python et la data science',
    'Partageons ici les syllabus, notebooks et mémoires de la bibliothèque GALILEO qui utilisent Python pour le traitement statistique des données expérimentales.',
    15,
    '2026-11-06T08:00:00Z',
    '2026-11-08T12:00:00Z'
  );

  // 7. Seed Blog Articles & Bukavu Scientific Events (matching Figma PDF)
  const insertArticle = db.prepare(`
    INSERT INTO articles (id, title, category, reading_minutes, summary, content, author_name, featured, image_url, published_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertArticle.run(
    'art-collab',
    'Pourquoi la recherche collaborative est essentielle ?',
    'RECHERCHE',
    8,
    'De l’accès partagé aux travaux de fin de cycle jusqu’aux projets inter-facultés, découvrez comment l’ouverture des connaissances accélère l’innovation universitaire.',
    `La recherche scientifique contemporaine ne peut plus s'exercer en silo. Dans de nombreuses universités, des centaines de travaux de fin de cycle (TFC) et de mémoires de grande valeur restent archivés sous forme papier sans être consultables par les promotions suivantes.\n\nEn centralisant des travaux vérifiés et validés, GALILEO permet à chaque étudiant et chercheur de bâtir sur des fondations solides, d'éviter la duplication des sujets et d'initier des collaborations interdisciplinaires entre l'informatique, l'économie et les sciences de la santé.`,
    'Comité Éditorial GALILEO',
    1,
    '/src/assets/images/galileo_blog_research_1794249581375.webp',
    '2026-11-05T10:00:00Z'
  );
  insertArticle.run(
    'art-lire',
    'Méthodes pour lire et analyser un article scientifique',
    'MÉTHODOLOGIE',
    5,
    'L’approche en trois passes pour extraire rapidement la problématique, le protocole expérimental et les limites d’une publication académique.',
    `Lire efficacement un article scientifique repose sur une méthode en trois étapes : une première passe rapide sur le titre, le résumé et les conclusions ; une deuxième passe attentive sur les figures, tableaux et protocoles méthodologiques ; puis une troisième passe critique qui reconstruit le raisonnement de l'auteur.`,
    'Aline K.',
    0,
    null,
    '2026-11-02T10:00:00Z'
  );
  insertArticle.run(
    'art-outils',
    'Les outils numériques au service des étudiants et chercheurs',
    'INNOVATION',
    6,
    'Comment structurer sa bibliographie, organiser ses notes de lecture et interroger un corpus documentaire vérifié sans perdre la rigueur académique.',
    `L'adoption d'outils numériques dédiés à la recherche documentaire transforme le quotidien universitaire. L'essentiel demeure la traçabilité des sources : chaque réponse ou synthèse doit toujours renvoyer à la page exacte du manuscrit original.`,
    'Jean-Baptiste M.',
    0,
    null,
    '2026-10-28T10:00:00Z'
  );

  const insertEvent = db.prepare(`
    INSERT INTO events (id, title, subtitle, date_label, day_badge, month_badge, time_range, location, tags, participation_info, description, image_url, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertEvent.run(
    'evt-bukavu-1',
    'Rencontre des jeunes chercheurs',
    'Un moment pour apprendre, présenter ses travaux et créer des collaborations.',
    '20 novembre 2026',
    '20',
    'NOV',
    '09:00 – 15:00',
    'Bukavu — Campus Universitaire Principal',
    'Conférences · Présentations · Questions-réponses · Réseautage',
    'Participation gratuite sur inscription',
    'Cette rencontre réunit étudiants, enseignants et jeunes chercheurs autour de présentations de mémoires, d’échanges méthodologiques et d’opportunités de collaboration interuniversitaire à Bukavu.',
    '/src/assets/images/galileo_event_bukavu_1794249581051.webp',
    now
  );
  insertEvent.run(
    'evt-atelier-doc',
    'Atelier de recherche documentaire et rédaction de TFC',
    'Structurer sa revue de littérature et maîtriser les normes de citation.',
    '12 novembre 2026',
    '12',
    'NOV',
    '14:00 – 17:00',
    'Bukavu — Salle Numérique GALILEO',
    'Atelier pratique · Méthodologie · Rédaction scientifique',
    'Participation gratuite sur inscription',
    'Session pratique dédiée aux étudiants de fin de cycle pour apprendre à formuler une problématique rigoureuse et vérifier ses sources bibliographiques.',
    null,
    now
  );
  insertEvent.run(
    'evt-conf-dec',
    'Conférence scientifique annuelle GALILEO',
    'Faire circuler les connaissances pour faire naître les découvertes.',
    '02 décembre 2026',
    '02',
    'DÉC',
    '09:30 – 16:30',
    'Bukavu — Grand Auditoire Académique',
    'Plénière · Table ronde · Distinction des meilleurs mémoires',
    'Participation gratuite sur inscription',
    'Conférence annuelle rassemblant les facultés partenaires pour présenter les travaux de recherche appliquée les plus remarquables de l’année académique.',
    null,
    now
  );

  // 8. Seed a Sample Conversation for Aline K. with attached publication
  db.prepare(`
    INSERT INTO conversations (id, user_id, title, mode, status, created_at, updated_at)
    VALUES ('conv-demo-1', 'user-aline', 'Résumé des systèmes distribués', 'document', 'ACTIVE', ?, ?)
  `).run(now, now);
  db.prepare(`
    INSERT INTO conversation_publications (conversation_id, publication_id, added_at)
    VALUES ('conv-demo-1', 'pub-dist-sys', ?)
  `).run(now);
  db.prepare(`
    INSERT INTO messages (id, conversation_id, role, content, status, created_at)
    VALUES ('msg-demo-1', 'conv-demo-1', 'user', 'Quels sont les mécanismes de consensus et l’arbitrage du théorème CAP présentés dans ce travail ?', 'COMPLETED', ?)
  `).run(now);
  db.prepare(`
    INSERT INTO messages (id, conversation_id, role, content, status, created_at)
    VALUES (
      'msg-demo-2',
      'conv-demo-1',
      'assistant',
      'D’après le travail **Introduction aux systèmes distribués** de Jean-Baptiste M. (2024-2025) :\n\n### 1. Arbitrage du théorème CAP\nEn présence d’un partitionnement réseau ($P$), un système distribué doit arbitrer entre la **cohérence forte** ($C$) et la **disponibilité immédiate** ($A$).\n\n### 2. Algorithmes de consensus & Quorum mathématique\nLes algorithmes **Raft** et **Paxos** assurent la réplication fiable tant qu’une majorité stricte de nœuds reste opérationnelle :\n\n$$Q = \\left\\lfloor \\frac{N}{2} \\right\\rfloor + 1 \\quad \\text{avec} \\quad N \\ge 2f + 1$$\n\n### 3. Ordonnancement des événements\nLes horloges logiques de Lamport et les horloges vectorielles permettent d’ordonner partiellement les événements sans horloge physique globale.',
      'COMPLETED',
      ?
    )
  `).run(now);
  db.prepare(`
    INSERT INTO message_sources (id, message_id, publication_id, publication_title, page_number, section_label, excerpt, created_at)
    VALUES (
      'src-demo-1',
      'msg-demo-2',
      'pub-dist-sys',
      'Introduction aux systèmes distribués',
      3,
      'Chapitre 2 — Horloges Logiques, Consensus et Théorème CAP',
      'Le théorème CAP démontre qu en présence d un partitionnement réseau (P), un système distribué doit arbitrer entre la cohérence forte (Consistency) et la disponibilité immédiate (Availability).',
      ?
    )
  `).run(now);

  // 9. Seed Moderation Report
  db.prepare(`
    INSERT INTO reports (id, reporter_id, resource_type, resource_id, target_title, reason, status, created_at)
    VALUES ('rep-1', 'user-jb', 'FORUM_TOPIC', 'topic-orientation', 'Commentaire hors charte signalé dans le fil Orientation', 'Réponse promotionnelle hors sujet signalée pour vérification par la modération.', 'PENDING', ?)
  `).run(now);

  // 10. Seed Notifications for Aline K.
  const insertNotif = db.prepare(`
    INSERT INTO notifications (id, user_id, type, title, body, read_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertNotif.run('notif-1', 'user-aline', 'FAVORITE', 'Document ajouté aux favoris', 'Vous avez ajouté « Introduction aux systèmes distribués » à vos favoris.', null, now);
  insertNotif.run('notif-2', 'user-aline', 'FORUM', 'Nouvelles réponses dans le forum', 'Jean-Baptiste M. et Sarah N. ont répondu à votre discussion « Comment bien structurer un mémoire scientifique ? ».', null, now);
  insertNotif.run('notif-3', 'user-aline', 'SUBMISSION', 'Document en cours de modération', 'Votre soumission est en cours de vérification des métadonnées par l’équipe académique.', null, now);

  // 11. Default AI Settings (OpenAI active by default)
  db.prepare(`
    INSERT INTO ai_settings (id, provider_code, api_key_encrypted, base_url, model, timeout_seconds, is_active, updated_by, updated_at)
    VALUES ('ai-default', 'OPENAI', '', null, ?, ?, 1, 'Système (Initialisation)', ?)
  `).run(resolveDefaultOpenAIModel(), resolveDefaultAITimeoutSeconds(), now);

  // 12. Initial Audit Log
  db.prepare(`
    INSERT INTO audit_logs (id, actor_user_id, actor_name, action, resource_type, resource_id, metadata, created_at)
    VALUES ('audit-init-1', 'user-admin', 'Sarah N.', 'AI_SETTINGS_INITIALIZED', 'ai_settings', 'ai-default', ?, ?)
  `).run(JSON.stringify({provider: 'OPENAI', model: resolveDefaultOpenAIModel()}), now);
}
