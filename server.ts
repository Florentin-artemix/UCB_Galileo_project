import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { pipeline } from 'node:stream/promises';
import { parsePdfByteRange } from './src/server/pdfRange.js';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  db,
  initDatabase,
  UPLOADS_DIR,
  hashPassword,
  encryptApiKey,
  resolveDefaultOpenAIModel,
  resolveDefaultAITimeoutSeconds,
} from './src/server/db.js';
import {
  attachAuthUser,
  requireAuth,
  requireActiveAccount,
  requirePermission,
  createAuthToken,
  loadUserById,
  logAudit,
  checkLoginRateLimit,
  checkRegisterRateLimit,
  normalizeMatricule,
  isValidMatricule,
  AuthenticatedRequest,
} from './src/server/auth.js';
import { getAiMessagesUsedToday, reserveAiMessage } from './src/server/dailyUsage.js';
import { extractMetadataFromPdf } from './src/server/pdfExtractor.js';
import { isProbablyScanned, recordPublicationDecision } from './src/server/submissionWorkflow.js';
import {
  AIProviderFactory,
  AIProviderError,
  OFFICIAL_OPENAI_API_BASE_URL,
  getMaskedKeyDescription,
  getRecentAIUsageSummary,
  validateExternalEndpointUrl,
  getActiveAIProviderConfig,
  resolveAssistantModelConfig,
  runNativeAcademicAssistant,
  getDomainRecommendationsForUser,
} from './src/server/aiProvider.js';
import { searchPublishedCatalog } from './src/server/catalogSearch.js';
import { buildRealPdfBuffer } from './src/server/pdfGenerator.js';
import {
  initStorageSettingsTable,
  getMaskedStorageSettingsView,
  savePdfToStorage,
  openPdfStorage,
  testCloudflareR2Connection,
} from './src/server/storageProvider.js';
import {
  checkVoiceRateLimit,
  createDeepgramTemporaryToken,
  synthesizeFrenchSpeech,
} from './src/server/voiceService.js';

function validateProductionSecrets(): void {
  if (process.env.NODE_ENV !== 'production') {
    return;
  }
  const missingOrDefault: string[] = [];
  const jwtSecret = (process.env.JWT_SECRET || '').trim();
  const aiEncryptionKey = (process.env.AI_ENCRYPTION_KEY || '').trim();

  if (!jwtSecret || jwtSecret === '2025') {
    missingOrDefault.push('JWT_SECRET');
  }
  if (!aiEncryptionKey || aiEncryptionKey === '2025') {
    missingOrDefault.push('AI_ENCRYPTION_KEY');
  }

  if (missingOrDefault.length > 0) {
    console.error(
      `[GALILEO][SECURITE] Démarrage refusé en mode production (NODE_ENV=production) : ` +
        `variable(s) manquante(s) ou égale(s) à la valeur par défaut non sécurisée ("2025") : ${missingOrDefault.join(', ')}. ` +
        `Veuillez définir une valeur secrète robuste pour chaque variable avant de relancer le serveur.`
    );
    process.exit(1);
  }
}

validateProductionSecrets();
initDatabase();
initStorageSettingsTable();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '10mb' }));
  app.use(attachAuthUser);

  // Healthcheck for Railway / VPS / Monitoring
  app.get('/api/v1/health', (_req, res) => {
    const aiConfig = getActiveAIProviderConfig();
    const storageInfo = getMaskedStorageSettingsView();
    res.json({
      status: 'UP',
      service: 'GALILEO Academic Platform',
      aiProvider: aiConfig.providerCode,
      aiModel: aiConfig.model,
      storageProvider: storageInfo.provider,
      storageBackendActive: storageInfo.activeBackend,
      r2Bucket: storageInfo.bucketName,
      timestamp: new Date().toISOString(),
    });
  });

  // Public UI configuration. This keeps demo-only controls out of the normal
  // visitor journey without exposing any permissions or account data.
  app.get('/api/v1/config', (_req, res) => {
    const config = getActiveAIProviderConfig();
    res.json({ demoMode: process.env.NODE_ENV !== 'production' && process.env.DEMO_MODE === 'true', aiProvider: config.providerCode, aiModel: config.model });
  });

  // ============================================================================
  // 1. AUTHENTICATION & USER PROFILE / DEMO ROLE SWITCHER
  // ============================================================================
  const MATRICULE_INVALID_MESSAGE =
    "Le numéro matricule saisi n'a pas un format valide. Il figure sur votre carte d'étudiant.";
  const MATRICULE_EXISTS_MESSAGE =
    "Ce numéro matricule est déjà associé à un compte. Si c'est le vôtre, connectez-vous. Si quelqu'un l'a utilisé à votre place, signalez-le à l'administration, qui vérifiera et vous rendra votre matricule.";

  function resolveAccountType(raw: unknown): 'STUDENT' | 'TEACHER' | 'RESEARCHER' | 'OTHER' {
    const val = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
    if (val === 'TEACHER' || val === 'ENSEIGNANT') return 'TEACHER';
    if (val === 'RESEARCHER' || val === 'CHERCHEUR') return 'RESEARCHER';
    if (val === 'OTHER' || val === 'AUTRE' || val === 'EXTERNAL' || val === 'EXTERNE') return 'OTHER';
    return 'STUDENT';
  }

  function isSqliteUniqueConstraintError(err: unknown): boolean {
    if (!err || typeof err !== 'object') return false;
    const e = err as { code?: string; message?: string };
    return (
      e.code === 'SQLITE_CONSTRAINT_UNIQUE' ||
      (typeof e.message === 'string' &&
        (e.message.includes('SQLITE_CONSTRAINT_UNIQUE') || e.message.includes('UNIQUE constraint failed')))
    );
  }

  app.post('/api/v1/auth/register', (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRegisterRateLimit(clientIp)) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        message: 'Trop de tentatives. Veuillez réessayer ultérieurement.',
      });
      return;
    }

    const { email, password, firstName, lastName, institution, faculty, accountType, matricule } =
      req.body || {};
    if (!email || !password || !firstName) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        message: 'Le nom complet, l’adresse e-mail et le mot de passe sont obligatoires.',
      });
      return;
    }

    const resolvedAccountType = resolveAccountType(accountType);
    const isStudent = resolvedAccountType === 'STUDENT';
    let storedMatricule: string | null = null;

    if (isStudent) {
      if (typeof matricule !== 'string' || !matricule.trim()) {
        res.status(400).json({
          code: 'MATRICULE_REQUIRED',
          message: 'Le numéro matricule est obligatoire pour un étudiant UCB.',
        });
        return;
      }
      const normalizedMat = normalizeMatricule(matricule);
      if (!isValidMatricule(normalizedMat)) {
        res.status(400).json({
          code: 'MATRICULE_INVALID',
          message: MATRICULE_INVALID_MESSAGE,
        });
        return;
      }
      storedMatricule = normalizedMat;
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
    if (existing) {
      res.status(409).json({
        code: 'EMAIL_EXISTS',
        message: 'Un compte existe déjà avec cette adresse e-mail.',
      });
      return;
    }

    if (storedMatricule) {
      const existingMatricule = db
        .prepare('SELECT id FROM users WHERE matricule = ?')
        .get(storedMatricule);
      if (existingMatricule) {
        res.status(409).json({
          code: 'MATRICULE_EXISTS',
          message: MATRICULE_EXISTS_MESSAGE,
        });
        return;
      }
    }

    const userId = `user-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const passHash = hashPassword(String(password));
    const initialStatus = isStudent ? 'ACTIVE' : 'PENDING';
    const initialMaxDocs = isStudent ? 2 : 0;
    const initialDailyMessages = isStudent ? 30 : 0;
    const welcomeBody = isStudent
      ? 'Votre espace académique est prêt. Explorez la bibliothèque ou interrogez l’assistant IA.'
      : 'Votre compte est en attente de validation par un administrateur. Vous pouvez déjà consulter le catalogue public ; l’assistant IA et les fonctions vocales seront activés après validation.';

    const createTx = db.transaction(() => {
      db.prepare(
        `INSERT INTO users (id, email, password_hash, first_name, last_name, institution, faculty, matricule, status, is_demo, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
      ).run(
        userId,
        normalizedEmail,
        passHash,
        String(firstName).trim(),
        String(lastName || '').trim(),
        institution ? String(institution).trim() : null,
        faculty ? String(faculty).trim() : null,
        storedMatricule,
        initialStatus,
        now,
        now
      );

      db.prepare('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)').run(userId, 'role-member');
      db.prepare(
        `INSERT INTO subscriptions (id, user_id, plan_code, status, max_attached_docs, daily_ai_messages, starts_at)
         VALUES (?, ?, 'STANDARD', ?, ?, ?, ?)`
      ).run(`sub-${userId}`, userId, initialStatus, initialMaxDocs, initialDailyMessages, now);

      db.prepare(
        `INSERT INTO notifications (id, user_id, type, title, body, created_at)
         VALUES (?, ?, 'WELCOME', 'Bienvenue sur GALILEO', ?, ?)`
      ).run(crypto.randomUUID(), userId, welcomeBody, now);
    });

    try {
      createTx();
    } catch (err: unknown) {
      if (isSqliteUniqueConstraintError(err)) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.toLowerCase().includes('matricule')) {
          res.status(409).json({
            code: 'MATRICULE_EXISTS',
            message: MATRICULE_EXISTS_MESSAGE,
          });
          return;
        }
        res.status(409).json({
          code: 'EMAIL_EXISTS',
          message: 'Un compte existe déjà avec cette adresse e-mail.',
        });
        return;
      }
      throw err;
    }

    const user = loadUserById(userId);
    const token = createAuthToken(userId);
    logAudit(user, 'USER_REGISTERED', 'users', userId, {
      email: normalizedEmail,
      accountType: resolvedAccountType,
      matricule: storedMatricule,
    });

    res.status(201).json({ token, user });
  });

  app.post('/api/v1/auth/login', (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        message: 'Veuillez renseigner votre adresse e-mail et votre mot de passe.',
      });
      return;
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkLoginRateLimit(clientIp, normalizedEmail)) {
      res.status(429).json({
        code: 'RATE_LIMITED',
        message: 'Trop de tentatives. Veuillez réessayer ultérieurement.',
      });
      return;
    }

    const row = db
      .prepare('SELECT id, password_hash, status, is_demo FROM users WHERE email = ?')
      .get(normalizedEmail) as
      | { id: string; password_hash: string; status: string; is_demo: number }
      | undefined;

    if (!row || (process.env.NODE_ENV === 'production' && row.is_demo) || row.password_hash !== hashPassword(String(password))) {
      res.status(401).json({
        code: 'INVALID_CREDENTIALS',
        message: 'Identifiants incorrects. Vérifiez votre adresse e-mail et votre mot de passe.',
      });
      return;
    }

    if (row.status !== 'ACTIVE' && row.status !== 'PENDING') {
      res.status(403).json({
        code: 'ACCOUNT_SUSPENDED',
        message: 'Ce compte est actuellement suspendu.',
      });
      return;
    }

    const user = loadUserById(row.id);
    const token = createAuthToken(row.id);
    res.json({ token, user });
  });

  // Quick Demo Account Switcher — locked behind explicit DEMO_MODE=true
  app.post('/api/v1/auth/demo-switch', (req, res) => {
    if (process.env.NODE_ENV === 'production' || process.env.DEMO_MODE !== 'true') {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Route introuvable.' });
      return;
    }

    const { demoUserId, email } = req.body || {};
    if ((!demoUserId && !email) || demoUserId === 'VISITOR') {
      res.json({ token: null, user: null });
      return;
    }
    let resolvedId = demoUserId ? String(demoUserId) : null;
    if (!resolvedId && email) {
      const row = db
        .prepare('SELECT id FROM users WHERE email = ?')
        .get(String(email).trim().toLowerCase()) as { id: string } | undefined;
      resolvedId = row?.id || null;
    }
    const user = resolvedId ? loadUserById(resolvedId) : null;
    if (!user?.isDemo) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Profil de démonstration introuvable.' });
      return;
    }
    const token = createAuthToken(user.id);
    res.json({ token, user });
  });

  app.get('/api/v1/users/me', (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user || null });
  });

  app.patch('/api/v1/users/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const { firstName, lastName, institution, faculty } = req.body || {};
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE users
       SET first_name = COALESCE(?, first_name),
           last_name = COALESCE(?, last_name),
           institution = COALESCE(?, institution),
           faculty = COALESCE(?, faculty),
           updated_at = ?
       WHERE id = ?`
    ).run(firstName || null, lastName ?? null, institution ?? null, faculty ?? null, now, req.user!.id);

    res.json({ user: loadUserById(req.user!.id) });
  });

  // Commercial subscription switch (STANDARD vs PREMIUM) — restricted to user.manage permission
  app.post('/api/v1/users/me/subscription', requirePermission('user.manage'), (req: AuthenticatedRequest, res) => {
    const { planCode } = req.body || {};
    const nextPlan = planCode === 'PREMIUM' ? 'PREMIUM' : 'STANDARD';
    const maxDocs = nextPlan === 'PREMIUM' ? 10 : 2;
    const dailyMsgs = nextPlan === 'PREMIUM' ? 200 : 30;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO subscriptions (id, user_id, plan_code, status, max_attached_docs, daily_ai_messages, starts_at)
       VALUES (?, ?, ?, 'ACTIVE', ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         plan_code = excluded.plan_code,
         max_attached_docs = excluded.max_attached_docs,
         daily_ai_messages = excluded.daily_ai_messages`
    ).run(`sub-${req.user!.id}`, req.user!.id, nextPlan, maxDocs, dailyMsgs, now);

    logAudit(req.user, 'SUBSCRIPTION_CHANGED', 'subscriptions', req.user!.id, { planCode: nextPlan });
    res.json({ user: loadUserById(req.user!.id) });
  });

  // ============================================================================
  // 2. PUBLICATIONS, REAL PDF EXTRACTION & READER
  // ============================================================================
  app.get('/api/v1/publications', (req: AuthenticatedRequest, res) => {
    res.json(searchPublishedCatalog(db, req.query));
  });

  // Download a generated sample academic PDF so users can test uploading a real PDF file
  app.get('/api/v1/publications/sample-pdf', (_req, res) => {
    const sampleBuffer = buildRealPdfBuffer([
      {
        pageNumber: 1,
        sectionLabel: 'Page de garde académique',
        lines: [
          'TITRE : Apprentissage fédéré et confidentialité des données médicales',
          'TYPE DE TRAVAIL : Mémoire',
          'AUTEUR : Dr. Nadine K.',
          'DIRECTEUR / PROMOTEUR : Prof. Emmanuel K.',
          'FACULTE : Faculté des Sciences',
          'FILIERE / DEPARTEMENT : Informatique & Intelligence Artificielle',
          'ANNEE ACADEMIQUE : 2025-2026',
          'RESUME : Ce mémoire propose un protocole d apprentissage fédéré permettant aux hôpitaux',
          'universitaires d entraîner conjointement des modèles prédictifs sans centraliser les dossiers patients.',
        ],
      },
      {
        pageNumber: 2,
        sectionLabel: 'Chapitre 1 — Agrégation Sécurisée et Confidentialité Différentielle',
        lines: [
          'CHAPITRE 1 : AGREGATION SECURISEE ET CONFIDENTIALITE DIFFERENTIELLE',
          'L algorithme FedAvg pondère les gradients locaux de chaque centre hospitalier selon la taille',
          'de son échantillon clinique tout en injectant un bruit gaussien calibré (epsilon = 1.2).',
          'Les résultats montrent une précision diagnostique de 94,8 pourcent sur 1 200 observations.',
        ],
      },
    ]);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="modele_memoire_galileo_2026.pdf"');
    res.send(sampleBuffer);
  });

  app.get('/api/v1/publications/:id', (req: AuthenticatedRequest, res) => {
    const pub = db.prepare('SELECT * FROM publications WHERE id = ?').get(req.params.id) as
      | Record<string, unknown>
      | undefined;

    if (!pub) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Travail académique introuvable.' });
      return;
    }

    const physicalCount = db.prepare('SELECT COALESCE(MAX(page_number),0) AS n FROM publication_pages WHERE publication_id = ?').get(pub.id) as { n: number };
    pub.page_count = physicalCount.n;

    // Security check: non-published works can only be viewed by their submitter, a moderator, or an admin
    if (pub.status !== 'publié') {
      const canViewPending =
        req.user &&
        (req.user.id === pub.submitted_by ||
          req.user.permissions.includes('publication.validate') ||
          req.user.roles.includes('ADMIN'));
      if (!canViewPending) {
        res.status(403).json({
          code: 'FORBIDDEN',
          message: 'Ce travail est en attente de validation et n’est pas encore public.',
        });
        return;
      }
    }

    // Visitor role restriction: unauthenticated visitors can only view document metadata (title, abstract, category, etc.), never the document pages or PDF file
    if (!req.user) {
      res.json({ publication: pub, pages: [], file: null, visitorMetadataOnly: true });
      return;
    }

    const pages = db
      .prepare('SELECT page_number, section_label, content FROM publication_pages WHERE publication_id = ? ORDER BY page_number ASC')
      .all(req.params.id);

    const fileMeta = pub.file_id
      ? db.prepare('SELECT id, original_filename, mime_type, size_bytes, created_at FROM stored_files WHERE id = ?').get(pub.file_id)
      : null;

    res.json({ publication: pub, pages, file: fileMeta, visitorMetadataOnly: false });
  });

  // Stream PDF file securely (Reserved to authenticated members — Visitors cannot consult/download the PDF)
  app.get('/api/v1/publications/:id/file', async (req: AuthenticatedRequest, res) => {
    if (!req.user) {
      res.status(401).json({
        code: 'VISITOR_METADATA_ONLY',
        message: 'Accès refusé : le rôle visiteur permet uniquement de consulter les métadonnées (titre, résumé, catégorie). Veuillez vous connecter pour lire ou télécharger ce document.',
      });
      return;
    }

    const pub = db.prepare('SELECT * FROM publications WHERE id = ?').get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!pub || !pub.file_id) {
      res.status(404).json({ code: 'FILE_NOT_FOUND', message: 'Fichier PDF introuvable.' });
      return;
    }

    if (pub.status !== 'publié') {
      const canViewPending =
        req.user &&
        (req.user.id === pub.submitted_by ||
          req.user.permissions.includes('publication.validate') ||
          req.user.roles.includes('ADMIN'));
      if (!canViewPending) {
        res.status(403).json({ code: 'FORBIDDEN', message: 'Accès au fichier non autorisé avant validation.' });
        return;
      }
    }

    const stored = db.prepare('SELECT * FROM stored_files WHERE id = ?').get(pub.file_id) as
      | { storage_key: string; original_filename: string }
      | undefined;

    if (!stored) {
      res.status(404).json({ code: 'FILE_NOT_FOUND', message: 'Entrée de stockage introuvable.' });
      return;
    }

    try {
      const reader = await openPdfStorage(stored.storage_key);
      if (!reader) {
        res.status(404).json({ code: 'FILE_MISSING', message: 'Le fichier PDF est absent du stockage Cloudflare R2 et du cache local.' });
        return;
      }
      try {
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('Referrer-Policy', 'no-referrer');
        let range;
        try {
          // No strong validator is currently emitted: ignore Range with If-Range.
          range = parsePdfByteRange(req.headers['if-range'] ? undefined : req.headers.range, reader.size);
        } catch (err) {
          if (!(err instanceof RangeError)) throw err;
          res.status(416).setHeader('Content-Range', `bytes */${reader.size}`);
          res.end();
          return;
        }
        const length = range ? range.end - range.start + 1 : reader.size;
        // Open the upstream range before committing headers, so transport failures
        // return a clean error instead of an apparently successful truncated PDF.
        const body = req.method === 'HEAD' || length === 0 ? null : await reader.stream(range);
        res.status(range ? 206 : 200);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Length', String(length));
        if (range) res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${reader.size}`);
        res.setHeader(
          'Content-Disposition',
          `${req.query.download === '1' ? 'attachment' : 'inline'}; filename="${encodeURIComponent(stored.original_filename)}"`
        );
        if (!body) res.end();
        else await pipeline(body, res);
      } finally {
        await reader.close().catch(() => {});
      }
    } catch {
      if (res.headersSent) {
        res.destroy();
      } else {
        for (const header of ['Content-Length', 'Content-Type', 'Content-Disposition', 'Content-Range']) res.removeHeader(header);
        res.status(500).json({ code: 'STORAGE_READ_ERROR', message: 'Erreur lors de la lecture du fichier PDF depuis le stockage.' });
      }
    }
  });

  // Check the file content as well as the browser's untrusted MIME label.
  function isPdf(file: Express.Multer.File): boolean {
    return file.buffer.subarray(0, 1024).includes(Buffer.from('%PDF-'));
  }

  // Real PDF metadata extraction preview (never invents missing fields)
  app.post(
    '/api/v1/publications/extract-preview',
    requireActiveAccount,
    requirePermission('publication.submit'),
    upload.single('file'),
    async (req: AuthenticatedRequest, res) => {
      if (!req.file) {
        res.status(400).json({ code: 'FILE_REQUIRED', message: 'Veuillez sélectionner un fichier PDF.' });
        return;
      }
      if (!isPdf(req.file)) {
        res.status(400).json({ code: 'INVALID_MIME', message: 'Seuls les fichiers au format PDF sont acceptés.' });
        return;
      }

      try {
        const extracted = await extractMetadataFromPdf(req.file.buffer, req.file.originalname);
        if (extracted.pages.length === 0) {
          res.status(422).json({ code: 'INVALID_PDF', message: 'Le PDF ne peut pas être ouvert. Vérifiez qu’il est valide et non protégé.' }); return;
        }
        res.json({
          filename: req.file.originalname,
          sizeBytes: req.file.size,
          extractedMetadata: {
            title: extracted.title,
            workType: extracted.workType,
            authorName: extracted.authorName,
            promoterName: extracted.promoterName,
            faculty: extracted.faculty,
            department: extracted.department,
            academicYear: extracted.academicYear,
            domain: extracted.domain,
            abstract: extracted.abstract,
          },
          summaryProposedByAi: extracted.summaryProposedByAi,
          pageCount: extracted.pages.length,
          probablyScanned: isProbablyScanned(extracted.pages),
          extractionMethod: extracted.extractionMethod,
        });
      } catch {
        res.status(500).json({ code: 'EXTRACTION_FAILED', message: 'L’extraction du PDF a échoué.' });
      }
    }
  );

  // Submit a new academic work (creates stored_file + publication in en_attente_validation + extracted pages)
  app.post(
    '/api/v1/publications',
    requireActiveAccount,
    requirePermission('publication.submit'),
    upload.single('file'),
    async (req: AuthenticatedRequest, res) => {
      if (!req.file) {
        res.status(400).json({ code: 'FILE_REQUIRED', message: 'Un fichier PDF est obligatoire pour tout dépôt.' });
        return;
      }

      if (!isPdf(req.file)) {
        res.status(400).json({ code: 'INVALID_MIME', message: 'Seuls les fichiers PDF valides sont acceptés.' });
        return;
      }
      try {
      const extracted = await extractMetadataFromPdf(req.file.buffer, req.file.originalname);
      if (extracted.pages.length === 0) {
        res.status(422).json({ code: 'INVALID_PDF', message: 'Le PDF ne peut pas être ouvert. Vérifiez qu’il est valide et non protégé.' }); return;
      }
      const body = req.body || {};
      const cleanField = (val: unknown, fallback: string | null): string | null => {
        if (typeof val === 'string' && val.trim().length > 0) return val.trim();
        return fallback;
      };

      const finalTitle = cleanField(body.title, extracted.title);
      if (!finalTitle) {
        res.status(400).json({
          code: 'TITLE_REQUIRED',
          message: 'Le titre du document n’a pas pu être détecté automatiquement : veuillez le renseigner.',
        });
        return;
      }

      const finalWorkType = cleanField(body.workType, extracted.workType) || 'TFC';
      const finalAuthor = cleanField(body.authorName, extracted.authorName);
      const finalPromoter = cleanField(body.promoterName, extracted.promoterName);
      const finalFaculty = cleanField(body.faculty, extracted.faculty);
      const finalDepartment = cleanField(body.department, extracted.department);
      const finalYear = cleanField(body.academicYear, extracted.academicYear);
      const finalDomain = cleanField(body.domain, extracted.domain);
      const finalAbstract = cleanField(body.abstract, extracted.abstract);

      const pubId = `pub-${crypto.randomUUID().slice(0, 8)}`;
      const fileId = `file-${pubId}`;
      const storageKey = `${pubId}_${req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      await savePdfToStorage(storageKey, req.file.buffer);
      const checksum = crypto.createHash('sha256').update(req.file.buffer).digest('hex');
      const now = new Date().toISOString();

      const pages = extracted.pages;
      const probablyScanned = isProbablyScanned(extracted.pages);

      const tx = db.transaction(() => {
        db.prepare(
          `INSERT INTO stored_files (id, storage_key, original_filename, mime_type, size_bytes, checksum, status, created_at)
           VALUES (?, ?, ?, 'application/pdf', ?, ?, 'READY', ?)`
        ).run(fileId, storageKey, req.file!.originalname, req.file!.size, checksum, now);

        db.prepare(
          `INSERT INTO publications (
            id, title, work_type, author_name, promoter_name, faculty, department, academic_year,
            domain, abstract, file_id, visibility, status, extraction_status, probably_scanned, submitted_by, is_demo, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PUBLIC', 'en_attente_validation', 'extraite', ?, ?, 0, ?, ?)`
        ).run(
          pubId,
          finalTitle,
          finalWorkType,
          finalAuthor,
          finalPromoter,
          finalFaculty,
          finalDepartment,
          finalYear,
          finalDomain,
          finalAbstract,
          fileId,
          Number(probablyScanned),
          req.user!.id,
          now,
          now
        );

        const insertPage = db.prepare(
          `INSERT INTO publication_pages (id, publication_id, page_number, section_label, content, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`
        );
        for (const pg of pages) {
          insertPage.run(crypto.randomUUID(), pubId, pg.pageNumber, pg.sectionLabel, pg.content, now);
        }
        // Never fabricate a page from catalogue metadata.
        recordPublicationDecision(pubId, req.user!.id, 'SUBMITTED', null, fileId, now);

        db.prepare(
          `INSERT INTO notifications (id, user_id, type, title, body, created_at)
           VALUES (?, ?, 'SUBMISSION', 'Dépôt enregistré — En attente de validation', ?, ?)`
        ).run(
          crypto.randomUUID(),
          req.user!.id,
          `Votre travail « ${finalTitle} » a été déposé avec succès. Il sera visible dans le catalogue dès validation par l’équipe académique.`,
          now
        );
      });

      tx();
      logAudit(req.user, 'PUBLICATION_SUBMITTED', 'publications', pubId, {
        title: finalTitle,
        workType: finalWorkType,
        pagesExtracted: pages.length,
      });

      const created = db.prepare('SELECT * FROM publications WHERE id = ?').get(pubId);
      res.status(201).json({ publication: created, pagesExtracted: pages.length });
      } catch {
        res.status(500).json({ code: 'SUBMISSION_FAILED', message: 'Le dépôt du PDF a échoué.' });
      }
    }
  );

  // Same publication ID, immutable prior stored files and decision history.
  function requireCorrectionOwner(req: AuthenticatedRequest, res: express.Response, next: express.NextFunction) {
    const pub = db.prepare('SELECT submitted_by, status FROM publications WHERE id = ?').get(req.params.id) as
      { submitted_by: string | null; status: string } | undefined;
    if (!pub) { res.status(404).json({ code: 'NOT_FOUND', message: 'Dépôt introuvable.' }); return; }
    if (pub.submitted_by !== req.user!.id) {
      res.status(403).json({ code: 'FORBIDDEN', message: 'Seul l’auteur du dépôt peut transmettre une correction.' }); return;
    }
    if (pub.status !== 'corrections_demandees') {
      res.status(409).json({ code: 'INVALID_STATUS', message: 'Ce dépôt n’attend pas de corrections.' }); return;
    }
    next();
  }

  const resubmittingPublications = new Set<string>();
  app.post('/api/v1/publications/:id/resubmit', requireActiveAccount, requirePermission('publication.submit'),
    requireCorrectionOwner, upload.single('file'), async (req: AuthenticatedRequest, res) => {
      if (!req.file || !isPdf(req.file)) {
        res.status(400).json({ code: 'FILE_REQUIRED', message: 'Sélectionnez un fichier PDF corrigé valide.' }); return;
      }
      const id = String(req.params.id);
      if (resubmittingPublications.has(id)) {
        res.status(409).json({ code: 'RESUBMISSION_IN_PROGRESS', message: 'Un remplacement est déjà en cours.' }); return;
      }
      resubmittingPublications.add(id);
      try {
        const extracted = await extractMetadataFromPdf(req.file.buffer, req.file.originalname);
        if (extracted.pages.length === 0) {
          res.status(422).json({ code: 'INVALID_PDF', message: 'Le PDF corrigé ne peut pas être ouvert.' }); return;
        }
        const pages = extracted.pages;
        const scanned = isProbablyScanned(extracted.pages);
        const fileId = `file-${crypto.randomUUID()}`;
        const storageKey = `${id}_${crypto.randomUUID()}_${req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        await savePdfToStorage(storageKey, req.file.buffer);
        const now = new Date().toISOString();
        const updated = db.transaction(() => {
          // Recheck after async extraction/upload; never overwrite a concurrent moderation decision.
          const row = db.prepare('SELECT status, submitted_by FROM publications WHERE id = ?').get(id) as
            { status: string; submitted_by: string } | undefined;
          if (!row || row.status !== 'corrections_demandees' || row.submitted_by !== req.user!.id) return false;
          db.prepare(`INSERT INTO stored_files (id, storage_key, original_filename, mime_type, size_bytes, checksum, status, created_at)
                     VALUES (?, ?, ?, 'application/pdf', ?, ?, 'READY', ?)`)
            .run(fileId, storageKey, req.file!.originalname, req.file!.size, crypto.createHash('sha256').update(req.file!.buffer).digest('hex'), now);
          db.prepare(`UPDATE publications SET file_id = ?, status = 'en_attente_validation', extraction_status = 'extraite',
                       probably_scanned = ?, rejection_reason = NULL, validated_by = NULL, validated_at = NULL, updated_at = ?
                       WHERE id = ?`).run(fileId, Number(scanned), now, id);
          db.prepare('DELETE FROM publication_pages WHERE publication_id = ?').run(id);
          const insert = db.prepare('INSERT INTO publication_pages (id, publication_id, page_number, section_label, content, created_at) VALUES (?, ?, ?, ?, ?, ?)');
          for (const pg of pages) insert.run(crypto.randomUUID(), id, pg.pageNumber, pg.sectionLabel, pg.content, now);
          recordPublicationDecision(id, req.user!.id, 'RESUBMITTED', null, fileId, now);
          db.prepare(`INSERT INTO notifications (id, user_id, type, title, body, created_at)
                     VALUES (?, ?, 'SUBMISSION', 'Correction transmise', ?, ?)`).run(
                       crypto.randomUUID(), req.user!.id, 'Votre fichier corrigé attend une nouvelle validation académique.', now);
          return true;
        })();
        if (!updated) { res.status(409).json({ code: 'INVALID_STATUS', message: 'Le statut du dépôt a changé pendant la correction.' }); return; }
        logAudit(req.user, 'PUBLICATION_RESUBMITTED', 'publications', id, { fileId, pagesExtracted: pages.length });
        res.json({ publication: db.prepare('SELECT * FROM publications WHERE id = ?').get(id), pagesExtracted: pages.length });
      } catch {
        res.status(500).json({ code: 'RESUBMISSION_FAILED', message: 'Le remplacement a échoué. Le dépôt actuel reste inchangé.' });
      } finally {
        resubmittingPublications.delete(id);
      }
    }
  );

  app.get('/api/v1/publications/:id/decisions', requireAuth, (req: AuthenticatedRequest, res) => {
    const pub = db.prepare('SELECT submitted_by, status FROM publications WHERE id = ?').get(req.params.id) as
      { submitted_by: string | null; status: string } | undefined;
    if (!pub) { res.status(404).json({ code: 'NOT_FOUND', message: 'Dépôt introuvable.' }); return; }
    if (pub.submitted_by !== req.user!.id && !req.user!.permissions.includes('publication.validate') && !req.user!.roles.includes('ADMIN')) {
      res.status(403).json({ code: 'FORBIDDEN', message: 'Historique réservé à l’auteur et à la modération.' }); return;
    }
    res.json({ items: db.prepare('SELECT id, action, reason, created_at FROM publication_decisions WHERE publication_id = ? ORDER BY created_at ASC, rowid ASC').all(req.params.id) });
  });

  app.get('/api/v1/me/submissions', requireAuth, (req: AuthenticatedRequest, res) => {
    const items = db
      .prepare("SELECT * FROM publications WHERE submitted_by = ? ORDER BY CASE WHEN status = 'corrections_demandees' THEN 0 ELSE 1 END, updated_at DESC")
      .all(req.user!.id);
    res.json({ items });
  });

  // ============================================================================
  // 3. FAVORITES, READING HISTORY, NOTIFICATIONS & PERSONAL DASHBOARD
  // ============================================================================
  app.get('/api/v1/me/favorites', requireAuth, (req: AuthenticatedRequest, res) => {
    const items = db
      .prepare(
        `SELECT p.*, f.created_at as favorited_at
         FROM favorites f
         INNER JOIN publications p ON p.id = f.publication_id
         WHERE f.user_id = ? AND p.status = 'publié'
         ORDER BY f.created_at DESC`
      )
      .all(req.user!.id);
    res.json({ items });
  });

  app.post('/api/v1/me/favorites/:publicationId', requireAuth, (req: AuthenticatedRequest, res) => {
    const pub = db
      .prepare("SELECT id, title FROM publications WHERE id = ? AND status = 'publié'")
      .get(req.params.publicationId) as { id: string; title: string } | undefined;
    if (!pub) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Publication introuvable.' });
      return;
    }
    db.prepare('INSERT OR IGNORE INTO favorites (user_id, publication_id, created_at) VALUES (?, ?, ?)').run(
      req.user!.id,
      pub.id,
      new Date().toISOString()
    );
    res.status(201).json({ status: 'ADDED', publicationId: pub.id });
  });

  app.delete('/api/v1/me/favorites/:publicationId', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare('DELETE FROM favorites WHERE user_id = ? AND publication_id = ?').run(
      req.user!.id,
      req.params.publicationId
    );
    res.json({ status: 'REMOVED', publicationId: req.params.publicationId });
  });

  app.get('/api/v1/me/reading-history', requireAuth, (req: AuthenticatedRequest, res) => {
    const items = db
      .prepare(
        `SELECT p.*, rh.last_page, rh.last_read_at
         FROM reading_history rh
         INNER JOIN publications p ON p.id = rh.publication_id
         WHERE rh.user_id = ? AND p.status = 'publié'
         ORDER BY rh.last_read_at DESC`
      )
      .all(req.user!.id);
    res.json({ items });
  });

  app.post('/api/v1/me/reading-history', requireAuth, (req: AuthenticatedRequest, res) => {
    const { publicationId, lastPage } = req.body || {};
    if (typeof publicationId !== 'string' || !publicationId || !Number.isSafeInteger(lastPage) || lastPage < 1) {
      res.status(400).json({ code: 'VALIDATION_ERROR', message: 'Publication et numéro de page entier positif requis.' });
      return;
    }
    const pub = db.prepare(`SELECT p.status, p.submitted_by,
      (SELECT MAX(pp.page_number) FROM publication_pages pp WHERE pp.publication_id = p.id) AS max_page
      FROM publications p WHERE p.id = ?`).get(publicationId) as {status:string; submitted_by:string; max_page:number|null} | undefined;
    if (!pub || (pub.status !== 'publié' && req.user!.id !== pub.submitted_by &&
        !req.user!.permissions.includes('publication.validate') && !req.user!.roles.includes('ADMIN'))) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Publication inaccessible.' });
      return;
    }
    if (lastPage > Math.max(1, pub.max_page || 0)) {
      res.status(400).json({ code: 'INVALID_PAGE', message: 'Page hors du document.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO reading_history (id, user_id, publication_id, last_page, last_read_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, publication_id) DO UPDATE SET
         last_page = excluded.last_page,
         last_read_at = excluded.last_read_at`
    ).run(crypto.randomUUID(), req.user!.id, publicationId, lastPage, now);
    res.json({ ok: true });
  });

  app.get('/api/v1/me/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
    const items = db
      .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
      .all(req.user!.id);
    res.json({ items });
  });

  app.post('/api/v1/me/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
    const now = new Date().toISOString();
    db.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL').run(
      now,
      req.user!.id
    );
    res.json({ ok: true });
  });

  app.get('/api/v1/me/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;
    const favoritesCount = (
      db.prepare('SELECT COUNT(*) as c FROM favorites WHERE user_id = ?').get(userId) as { c: number }
    ).c;
    const submissionsCount = (
      db.prepare('SELECT COUNT(*) as c FROM publications WHERE submitted_by = ?').get(userId) as { c: number }
    ).c;
    const discussionsCount = (
      db.prepare('SELECT COUNT(*) as c FROM forum_topics WHERE author_id = ?').get(userId) as { c: number }
    ).c;
    const historyCount = (
      db.prepare('SELECT COUNT(*) as c FROM reading_history WHERE user_id = ?').get(userId) as { c: number }
    ).c;
    const conversationsCount = (
      db.prepare('SELECT COUNT(*) as c FROM conversations WHERE user_id = ?').get(userId) as { c: number }
    ).c;

    const notifications = db
      .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 6')
      .all(userId);
    const submissions = db
      .prepare("SELECT * FROM publications WHERE submitted_by = ? ORDER BY CASE WHEN status = 'corrections_demandees' THEN 0 ELSE 1 END, updated_at DESC LIMIT 5")
      .all(userId);
    const recentFavorites = db
      .prepare(
        `SELECT p.* FROM favorites f
         INNER JOIN publications p ON p.id = f.publication_id
         WHERE f.user_id = ? AND p.status = 'publié'
         ORDER BY f.created_at DESC LIMIT 4`
      )
      .all(userId);

    res.json({
      metrics: {
        favoritesCount,
        submissionsCount,
        discussionsCount,
        historyCount,
        conversationsCount,
      },
      notifications,
      submissions,
      recentFavorites,
    });
  });

  // ============================================================================
  // 4. CONVERSATIONS & NATIVE AI ASSISTANT (PLATFORM MODE & DOCUMENT MODE)
  // ============================================================================
  function getConversationWithDetails(conversationId: string) {
    const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(conversationId) as
      | {
          id: string;
          user_id: string;
          title: string;
          mode: string;
          status: string;
          created_at: string;
          updated_at: string;
        }
      | undefined;
    if (!conv) return null;

    const attachedPublications = db
      .prepare(
        `SELECT p.id, p.title, p.work_type, p.author_name, p.faculty, p.department, p.academic_year, cp.added_at
         FROM conversation_publications cp
         INNER JOIN publications p ON p.id = cp.publication_id
         WHERE cp.conversation_id = ?
         ORDER BY cp.added_at ASC`
      )
      .all(conversationId);

    const messages = db
      .prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC')
      .all(conversationId) as Array<Record<string, unknown>>;

    const sourceStmt = db.prepare(
      'SELECT * FROM message_sources WHERE message_id = ? ORDER BY page_number ASC'
    );
    const enrichedMessages = messages.map((m) => ({
      ...m,
      sources: sourceStmt.all(m.id as string),
    }));

    return {
      ...conv,
      mode: attachedPublications.length > 0 ? 'document' : 'plateforme',
      attachedPublications,
      messages: enrichedMessages,
    };
  }

  app.get('/api/v1/conversations', requireActiveAccount, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare('SELECT * FROM conversations WHERE user_id = ? ORDER BY updated_at DESC')
      .all(req.user!.id) as Array<Record<string, unknown>>;

    const attachStmt = db.prepare(
      `SELECT p.id, p.title, p.work_type, p.author_name, p.academic_year
       FROM conversation_publications cp
       INNER JOIN publications p ON p.id = cp.publication_id
       WHERE cp.conversation_id = ?`
    );

    const items = rows.map((r) => {
      const attached = attachStmt.all(r.id as string);
      return {
        ...r,
        mode: attached.length > 0 ? 'document' : 'plateforme',
        attachedPublications: attached,
      };
    });

    res.json({ items });
  });

  app.get('/api/v1/assistant/recommendations', requireActiveAccount, (req: AuthenticatedRequest, res) => {
    const items = getDomainRecommendationsForUser({
      userId: req.user!.id,
      userFaculty: req.user!.faculty,
      userInstitution: req.user!.institution,
      limit: 4,
    });
    res.json({
      items,
      userDomain: req.user!.faculty || 'Recherche universitaire multidisciplinaire',
    });
  });

  app.post('/api/v1/conversations', requireActiveAccount, requirePermission('conversation.create'), (req: AuthenticatedRequest, res) => {
    const { title, publicationIds } = req.body || {};
    const convId = `conv-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();

    const idsToAttach: string[] = Array.isArray(publicationIds)
      ? publicationIds.map(String)
      : [];

    if (idsToAttach.length > req.user!.maxAttachedDocs) {
      res.status(403).json({
        code: 'QUOTA_EXCEEDED',
        message: `Votre formule ${req.user!.planCode} autorise au maximum ${req.user!.maxAttachedDocs} documents attachés par conversation.`,
      });
      return;
    }

    let resolvedTitle = typeof title === 'string' && title.trim() ? title.trim() : 'Nouvelle conversation';
    if (!title && idsToAttach.length === 1) {
      const pub = db
        .prepare("SELECT title FROM publications WHERE id = ? AND status = 'publié'")
        .get(idsToAttach[0]) as { title: string } | undefined;
      if (pub) {
        resolvedTitle = `Étude : ${pub.title.slice(0, 48)}`;
      }
    }

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO conversations (id, user_id, title, mode, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'ACTIVE', ?, ?)`
      ).run(
        convId,
        req.user!.id,
        resolvedTitle,
        idsToAttach.length > 0 ? 'document' : 'plateforme',
        now,
        now
      );

      const insertAttach = db.prepare(
        `INSERT OR IGNORE INTO conversation_publications (conversation_id, publication_id, added_at)
         VALUES (?, ?, ?)`
      );
      for (const pubId of idsToAttach) {
        const pubExists = db
          .prepare("SELECT id FROM publications WHERE id = ? AND status = 'publié'")
          .get(pubId);
        if (pubExists) {
          insertAttach.run(convId, pubId, now);
        }
      }
    });

    tx();
    res.status(201).json({ conversation: getConversationWithDetails(convId) });
  });

  app.get('/api/v1/conversations/:id', requireActiveAccount, (req: AuthenticatedRequest, res) => {
    const conv = getConversationWithDetails(req.params.id);
    if (!conv) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Conversation introuvable.' });
      return;
    }
    // Strict horizontal ownership check (SEC-01)
    if (conv.user_id !== req.user!.id) {
      res.status(403).json({
        code: 'FORBIDDEN_OWNERSHIP',
        message: 'Accès interdit : vous ne pouvez consulter que vos propres conversations.',
      });
      return;
    }
    res.json({ conversation: conv });
  });

  app.patch('/api/v1/conversations/:id', requireActiveAccount, (req: AuthenticatedRequest, res) => {
    const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id) as
      | { id: string; user_id: string }
      | undefined;
    if (!conv) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Conversation introuvable.' });
      return;
    }
    if (conv.user_id !== req.user!.id) {
      res.status(403).json({ code: 'FORBIDDEN', message: 'Modification non autorisée.' });
      return;
    }

    const { title } = req.body || {};
    if (typeof title === 'string' && title.trim()) {
      db.prepare('UPDATE conversations SET title = ?, updated_at = ? WHERE id = ?').run(
        title.trim(),
        new Date().toISOString(),
        conv.id
      );
    }
    res.json({ conversation: getConversationWithDetails(conv.id) });
  });

  app.delete('/api/v1/conversations/:id', requireActiveAccount, (req: AuthenticatedRequest, res) => {
    const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id) as
      | { id: string; user_id: string }
      | undefined;
    if (!conv) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Conversation introuvable.' });
      return;
    }
    if (conv.user_id !== req.user!.id) {
      res.status(403).json({ code: 'FORBIDDEN', message: 'Suppression non autorisée.' });
      return;
    }
    db.prepare('DELETE FROM conversations WHERE id = ?').run(conv.id);
    res.json({ ok: true });
  });

  // Attach one or multiple publications to a conversation (with quota check)
  app.post('/api/v1/conversations/:id/publications', requireActiveAccount, (req: AuthenticatedRequest, res) => {
    const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id) as
      | { id: string; user_id: string }
      | undefined;
    if (!conv) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Conversation introuvable.' });
      return;
    }
    if (conv.user_id !== req.user!.id) {
      res.status(403).json({ code: 'FORBIDDEN', message: 'Accès refusé à cette conversation.' });
      return;
    }

    const { publicationId, publicationIds } = req.body || {};
    const requestedIds: string[] = Array.isArray(publicationIds)
      ? publicationIds.map(String)
      : publicationId
        ? [String(publicationId)]
        : [];

    const existingRows = db
      .prepare('SELECT publication_id FROM conversation_publications WHERE conversation_id = ?')
      .all(conv.id) as Array<{ publication_id: string }>;
    const mergedSet = new Set(existingRows.map((r) => r.publication_id));
    for (const id of requestedIds) mergedSet.add(id);

    if (mergedSet.size > req.user!.maxAttachedDocs) {
      res.status(403).json({
        code: 'QUOTA_EXCEEDED',
        message: `Limite atteinte : votre formule ${req.user!.planCode} permet d'associer jusqu'à ${req.user!.maxAttachedDocs} travaux par conversation. Passez à la formule Premium pour associer jusqu'à 10 travaux simultanément.`,
      });
      return;
    }

    const now = new Date().toISOString();
    const insertStmt = db.prepare(
      'INSERT OR IGNORE INTO conversation_publications (conversation_id, publication_id, added_at) VALUES (?, ?, ?)'
    );
    for (const id of requestedIds) {
      const pub = db
        .prepare("SELECT id FROM publications WHERE id = ? AND status = 'publié'")
        .get(id);
      if (pub) {
        insertStmt.run(conv.id, id, now);
      }
    }

    db.prepare("UPDATE conversations SET mode = 'document', updated_at = ? WHERE id = ?").run(now, conv.id);
    res.json({ conversation: getConversationWithDetails(conv.id) });
  });

  // Detach a publication from a conversation (never deletes the publication itself!)
  app.delete(
    '/api/v1/conversations/:id/publications/:publicationId',
    requireActiveAccount,
    (req: AuthenticatedRequest, res) => {
      const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id) as
        | { id: string; user_id: string }
        | undefined;
      if (!conv || conv.user_id !== req.user!.id) {
        res.status(403).json({ code: 'FORBIDDEN', message: 'Action non autorisée.' });
        return;
      }

      db.prepare(
        'DELETE FROM conversation_publications WHERE conversation_id = ? AND publication_id = ?'
      ).run(conv.id, req.params.publicationId);

      const remaining = (
        db
          .prepare('SELECT COUNT(*) as c FROM conversation_publications WHERE conversation_id = ?')
          .get(conv.id) as { c: number }
      ).c;

      db.prepare('UPDATE conversations SET mode = ?, updated_at = ? WHERE id = ?').run(
        remaining > 0 ? 'document' : 'plateforme',
        new Date().toISOString(),
        conv.id
      );

      res.json({ conversation: getConversationWithDetails(conv.id) });
    }
  );

  // Send a message to the GALILEO native AI assistant
  app.post(
    '/api/v1/conversations/:id/messages',
    requireActiveAccount,
    requirePermission('conversation.message.send'),
    async (req: AuthenticatedRequest, res) => {
      const conv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(req.params.id) as
        | { id: string; user_id: string; title: string }
        | undefined;
      if (!conv) {
        res.status(404).json({ code: 'NOT_FOUND', message: 'Conversation introuvable.' });
        return;
      }
      if (conv.user_id !== req.user!.id) {
        res.status(403).json({
          code: 'FORBIDDEN',
          message: 'Vous ne pouvez envoyer des messages que dans vos propres conversations.',
        });
        return;
      }

      const { content, studyTool, modelChoice } = req.body || {};
      if (!content || typeof content !== 'string' || !content.trim()) {
        res.status(400).json({ code: 'EMPTY_MESSAGE', message: 'Le message ne peut pas être vide.' });
        return;
      }

      if (content.trim().length > 12000) {
        res.status(400).json({ code: 'MESSAGE_TOO_LONG', message: 'Limitez votre message à 12 000 caractères.' });
        return;
      }


      // 2. Enforce Premium-only Study Tools (Comparative Synthesis, Literature Review Plan, Defense Jury Simulator)
      if (
        studyTool &&
        ['COMPARATIVE_SYNTHESIS', 'LITERATURE_REVIEW', 'DEFENSE_PREP'].includes(String(studyTool)) &&
        req.user!.planCode !== 'PREMIUM'
      ) {
        res.status(403).json({
          code: 'PREMIUM_REQUIRED',
          message:
            'Cet outil d’étude avancé (Synthèse comparative multi-documents, Plan de revue de littérature, Simulateur de soutenance) est exclusivement réservé aux membres GALILEO Premium.',
        });
        return;
      }

      let providerConfig;
      try {
        providerConfig = resolveAssistantModelConfig(modelChoice, req.user!.planCode);
      } catch (err) {
        if (!(err instanceof AIProviderError)) throw err;
        res.status(err.statusCode).json({ code: err.code, message: err.message });
        return;
      }

      const userMessageText = content.trim();
      const userMsgId = `msg-${crypto.randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();

      // Reserve and persist in the same transaction, before any billable async call.
      // Conversation deletion cannot refund usage, including provider failures.
      const accepted = db.transaction(() => {
        if (!reserveAiMessage(req.user!.id, req.user!.dailyAiMessages, now.slice(0, 10))) return false;
        db.prepare(
          `INSERT INTO messages (id, conversation_id, role, content, status, created_at)
           VALUES (?, ?, 'user', ?, 'COMPLETED', ?)`
        ).run(userMsgId, conv.id, userMessageText, now);
        return true;
      })();
      if (!accepted) {
        res.status(403).json({
          code: 'DAILY_QUOTA_EXCEEDED',
          message: `Quota quotidien atteint (${getAiMessagesUsedToday(req.user!.id)}/${req.user!.dailyAiMessages} messages). Votre quota sera réinitialisé demain.`,
        });
        return;
      }

      // Update conversation title if it was still generic
      if (conv.title === 'Nouvelle conversation') {
        const autoTitle = userMessageText.slice(0, 52);
        db.prepare('UPDATE conversations SET title = ?, updated_at = ? WHERE id = ?').run(
          autoTitle,
          now,
          conv.id
        );
      }

      try {
        const aiResult = await runNativeAcademicAssistant({
          conversationId: conv.id,
          providerConfig,
          userMessage: userMessageText,
          userProfile: {
            id: req.user!.id,
            firstName: req.user!.firstName,
            lastName: req.user!.lastName,
            faculty: req.user!.faculty,
            institution: req.user!.institution,
            planCode: req.user!.planCode,
          },
          planCode: req.user!.planCode,
          studyTool: studyTool as 'COMPARATIVE_SYNTHESIS' | 'LITERATURE_REVIEW' | 'DEFENSE_PREP' | undefined,
        });

        const assistantMsgId = `msg-${crypto.randomUUID().slice(0, 8)}`;
        const replyTime = new Date().toISOString();

        const saveTx = db.transaction(() => {
          db.prepare(
            `INSERT INTO messages (id, conversation_id, role, content, status, created_at, model_used)
             VALUES (?, ?, 'assistant', ?, 'COMPLETED', ?, ?)`
          ).run(assistantMsgId, conv.id, aiResult.replyText, replyTime, aiResult.modelUsed);

          const insertSource = db.prepare(
            `INSERT INTO message_sources (id, message_id, publication_id, publication_title, page_number, source_kind, section_label, excerpt, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          );
          const citedPubIds = new Set<string>();
          for (const src of aiResult.sources) {
            citedPubIds.add(src.publicationId);
            insertSource.run(
              crypto.randomUUID(),
              assistantMsgId,
              src.publicationId,
              src.publicationTitle,
              src.pageNumber,
              'CITATION',
              src.sectionLabel,
              src.excerpt,
              replyTime
            );
          }

          for (const rec of aiResult.suggestedPublications || []) {
            if (!citedPubIds.has(rec.id)) {
              citedPubIds.add(rec.id);
              insertSource.run(
                crypto.randomUUID(),
                assistantMsgId,
                rec.id,
                rec.title,
                null,
                'SUGGESTION',
                `SUGGESTION · ${rec.reason}`,
                (rec.abstract || '').slice(0, 220),
                replyTime
              );
            }
          }

          db.prepare('UPDATE conversations SET updated_at = ? WHERE id = ?').run(replyTime, conv.id);
        });

        saveTx();
        const updatedUser = loadUserById(req.user!.id);
        res.status(201).json({
          conversation: getConversationWithDetails(conv.id),
          suggestedPublications: aiResult.suggestedPublications,
          providerUsed: aiResult.providerUsed,
          modelUsed: aiResult.modelUsed,
          aiMessagesUsedToday: updatedUser?.aiMessagesUsedToday ?? req.user!.aiMessagesUsedToday + 1,
          dailyAiMessages: updatedUser?.dailyAiMessages ?? req.user!.dailyAiMessages,
        });
      } catch (err: unknown) {
        const errMessage =
          err instanceof Error
            ? err.message
            : 'Le service d’assistance IA est temporairement indisponible.';
        res.status(err instanceof AIProviderError ? err.statusCode : 502).json({
          code: err instanceof AIProviderError ? err.code : 'AI_PROVIDER_ERROR',
          message: err instanceof AIProviderError ? errMessage : 'Le service d’assistance IA est temporairement indisponible.',
          timestamp: new Date().toISOString(),
        });
      }
    }
  );

  // ============================================================================
  // 5. COMMUNITY FORUM, BLOG ARTICLES, BUKAVU EVENTS & CATEGORIES
  // ============================================================================
  app.get('/api/v1/forum/topics', (req, res) => {
    const { q, category } = req.query;
    let sql = `
      SELECT t.*,
             (SELECT COUNT(*) FROM forum_replies r WHERE r.topic_id = t.id) as replies_count
      FROM forum_topics t
      WHERE t.status = 'PUBLISHED'
    `;
    const params: unknown[] = [];

    if (typeof category === 'string' && category && category !== 'Tous') {
      sql += ` AND t.category = ?`;
      params.push(category);
    }
    if (typeof q === 'string' && q.trim()) {
      const like = `%${q.trim()}%`;
      sql += ` AND (t.title LIKE ? OR t.content LIKE ? OR t.author_name LIKE ?)`;
      params.push(like, like, like);
    }

    sql += ` ORDER BY t.updated_at DESC`;
    const items = db.prepare(sql).all(...params);
    res.json({ items });
  });

  app.get('/api/v1/forum/topics/:id', (req, res) => {
    const topic = db.prepare('SELECT * FROM forum_topics WHERE id = ?').get(req.params.id);
    if (!topic) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Sujet de discussion introuvable.' });
      return;
    }
    const replies = db
      .prepare('SELECT * FROM forum_replies WHERE topic_id = ? ORDER BY created_at ASC')
      .all(req.params.id);
    res.json({ topic, replies });
  });

  app.post('/api/v1/forum/topics', requireAuth, (req: AuthenticatedRequest, res) => {
    const { title, category, content } = req.body || {};
    if (!title || !content) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        message: 'Le titre et le message du sujet sont obligatoires.',
      });
      return;
    }

    const topicId = `topic-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const authorName = `${req.user!.firstName} ${req.user!.lastName}`.trim();

    db.prepare(
      `INSERT INTO forum_topics (id, author_id, author_name, category, title, content, likes_count, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, 'PUBLISHED', ?, ?)`
    ).run(
      topicId,
      req.user!.id,
      authorName,
      category || 'Méthodologie',
      String(title).trim(),
      String(content).trim(),
      now,
      now
    );

    const created = db.prepare('SELECT * FROM forum_topics WHERE id = ?').get(topicId);
    res.status(201).json({ topic: created });
  });

  app.post('/api/v1/forum/topics/:id/replies', requireAuth, (req: AuthenticatedRequest, res) => {
    const { content } = req.body || {};
    if (!content || !String(content).trim()) {
      res.status(400).json({ code: 'VALIDATION_ERROR', message: 'Votre réponse ne peut pas être vide.' });
      return;
    }
    const topic = db.prepare('SELECT * FROM forum_topics WHERE id = ?').get(req.params.id) as
      | { id: string; author_id: string; title: string }
      | undefined;
    if (!topic) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Discussion introuvable.' });
      return;
    }

    const replyId = `reply-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const authorName = `${req.user!.firstName} ${req.user!.lastName}`.trim();

    db.prepare(
      `INSERT INTO forum_replies (id, topic_id, author_id, author_name, content, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(replyId, topic.id, req.user!.id, authorName, String(content).trim(), now);

    db.prepare('UPDATE forum_topics SET updated_at = ? WHERE id = ?').run(now, topic.id);

    if (topic.author_id !== req.user!.id) {
      db.prepare(
        `INSERT INTO notifications (id, user_id, type, title, body, created_at)
         VALUES (?, ?, 'FORUM', 'Nouvelle réponse dans le forum', ?, ?)`
      ).run(
        crypto.randomUUID(),
        topic.author_id,
        `${authorName} a répondu à votre sujet « ${topic.title} ».`,
        now
      );
    }

    const replies = db
      .prepare('SELECT * FROM forum_replies WHERE topic_id = ? ORDER BY created_at ASC')
      .all(topic.id);
    res.status(201).json({ replies });
  });

  app.post('/api/v1/forum/topics/:id/like', requireAuth, (req, res) => {
    db.prepare('UPDATE forum_topics SET likes_count = likes_count + 1 WHERE id = ?').run(req.params.id);
    const updated = db.prepare('SELECT * FROM forum_topics WHERE id = ?').get(req.params.id);
    res.json({ topic: updated });
  });

  app.post('/api/v1/reports', requireAuth, (req: AuthenticatedRequest, res) => {
    const { resourceType, resourceId, targetTitle, reason } = req.body || {};
    if (!resourceId || !reason) {
      res.status(400).json({ code: 'VALIDATION_ERROR', message: 'Veuillez préciser le motif du signalement.' });
      return;
    }
    const reportId = `rep-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO reports (id, reporter_id, resource_type, resource_id, target_title, reason, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?)`
    ).run(
      reportId,
      req.user!.id,
      resourceType || 'FORUM_TOPIC',
      String(resourceId),
      targetTitle || 'Contenu communautaire',
      String(reason).trim(),
      now
    );
    res.status(201).json({ ok: true, reportId });
  });

  app.get('/api/v1/articles', (_req, res) => {
    const items = db.prepare('SELECT * FROM articles ORDER BY published_at DESC').all();
    res.json({ items });
  });

  app.get('/api/v1/events', (req: AuthenticatedRequest, res) => {
    const items = db.prepare('SELECT * FROM events ORDER BY created_at ASC').all() as Array<
      Record<string, unknown>
    >;
    const regStmt = db.prepare(
      'SELECT COUNT(*) as c FROM event_registrations WHERE event_id = ?'
    );
    const userRegStmt = db.prepare(
      'SELECT 1 FROM event_registrations WHERE event_id = ? AND user_id = ?'
    );

    const enriched = items.map((ev) => ({
      ...ev,
      registrationsCount: (regStmt.get(ev.id as string) as { c: number }).c + 24,
      isRegistered: req.user ? Boolean(userRegStmt.get(ev.id as string, req.user.id)) : false,
    }));
    res.json({ items: enriched });
  });

  app.post('/api/v1/events/:id/register', requireAuth, (req: AuthenticatedRequest, res) => {
    const ev = db.prepare('SELECT id, title FROM events WHERE id = ?').get(req.params.id) as
      | { id: string; title: string }
      | undefined;
    if (!ev) {
      res.status(404).json({ code: 'NOT_FOUND', message: 'Événement introuvable.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      'INSERT OR IGNORE INTO event_registrations (user_id, event_id, registered_at) VALUES (?, ?, ?)'
    ).run(req.user!.id, ev.id, now);

    db.prepare(
      `INSERT INTO notifications (id, user_id, type, title, body, created_at)
       VALUES (?, ?, 'EVENT', 'Inscription confirmée', ?, ?)`
    ).run(
      crypto.randomUUID(),
      req.user!.id,
      `Votre participation à « ${ev.title} » est enregistrée.`,
      now
    );

    res.json({ ok: true, eventId: ev.id });
  });

  app.get('/api/v1/categories', (_req, res) => {
    const items = db.prepare('SELECT * FROM categories ORDER BY kind ASC, name ASC').all();
    res.json({ items });
  });

  // ============================================================================
  // 6. MODERATION & ADMINISTRATION (RBAC + AUDIT LOGS + AI SETTINGS)
  // ============================================================================
  app.get(
    '/api/v1/admin/overview',
    requirePermission('moderation.queue.read'),
    (_req: AuthenticatedRequest, res) => {
      const pendingPublicationsCount = (
        db
          .prepare("SELECT COUNT(*) as c FROM publications WHERE status = 'en_attente_validation'")
          .get() as { c: number }
      ).c;
      const publishedCount = (
        db.prepare("SELECT COUNT(*) as c FROM publications WHERE status = 'publié'").get() as {
          c: number;
        }
      ).c;
      const pendingReportsCount = (
        db.prepare("SELECT COUNT(*) as c FROM reports WHERE status = 'PENDING'").get() as {
          c: number;
        }
      ).c;
      const usersCount = (
        db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }
      ).c;

      res.json({
        metrics: {
          pendingPublicationsCount,
          publishedCount,
          pendingReportsCount,
          usersCount,
        },
      });
    }
  );

  app.get(
    '/api/v1/admin/publications/pending',
    requirePermission('publication.validate'),
    (_req, res) => {
      const items = db
        .prepare(
          `SELECT p.*,
                  (SELECT COUNT(*) FROM publication_pages pp WHERE pp.publication_id = p.id) as page_count
           FROM publications p
           ORDER BY CASE WHEN p.status = 'en_attente_validation' THEN 0 ELSE 1 END, p.created_at DESC`
        )
        .all();
      res.json({ items });
    }
  );

  // Correct or complete extracted metadata before approving
  app.patch(
    '/api/v1/admin/publications/:id',
    requireActiveAccount,
    requirePermission('publication.validate'),
    (req: AuthenticatedRequest, res) => {
      const {
        title,
        workType,
        authorName,
        promoterName,
        faculty,
        department,
        academicYear,
        domain,
        abstract,
      } = req.body || {};

      const now = new Date().toISOString();
      db.prepare(
        `UPDATE publications
         SET title = COALESCE(?, title),
             work_type = COALESCE(?, work_type),
             author_name = ?,
             promoter_name = ?,
             faculty = ?,
             department = ?,
             academic_year = ?,
             domain = ?,
             abstract = ?,
             updated_at = ?
         WHERE id = ?`
      ).run(
        title || null,
        workType || null,
        authorName ?? null,
        promoterName ?? null,
        faculty ?? null,
        department ?? null,
        academicYear ?? null,
        domain ?? null,
        abstract ?? null,
        now,
        req.params.id
      );

      logAudit(req.user, 'PUBLICATION_METADATA_UPDATED', 'publications', req.params.id, {
        title,
        workType,
        authorName,
      });

      const updated = db.prepare('SELECT * FROM publications WHERE id = ?').get(req.params.id);
      res.json({ publication: updated });
    }
  );

  function decidePublication(action: 'APPROVED' | 'REJECTED' | 'CORRECTIONS_REQUESTED') {
    return (req: AuthenticatedRequest, res: express.Response) => {
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
      if (action !== 'APPROVED' && (!reason || reason.length > 2000)) {
        res.status(400).json({ code: 'REASON_REQUIRED', message: 'Un motif explicite (1 à 2 000 caractères) est obligatoire.' }); return;
      }
      const pub = db.prepare('SELECT * FROM publications WHERE id = ?').get(req.params.id) as
        { id: string; title: string; submitted_by: string | null; status: string; file_id: string | null } | undefined;
      if (!pub) { res.status(404).json({ code: 'NOT_FOUND', message: 'Publication introuvable.' }); return; }
      // Reject can still withdraw a published document (existing moderation capability).
      const allowed = pub.status === 'en_attente_validation' || (action === 'REJECTED' && pub.status === 'publié');
      if (!allowed) {
        res.status(409).json({ code: 'INVALID_STATUS', message: 'Ce dépôt ne peut pas recevoir cette décision dans son statut actuel.' }); return;
      }
      const now = new Date().toISOString();
      const status = action === 'APPROVED' ? 'publié' : action === 'REJECTED' ? 'rejeté' : 'corrections_demandees';
      const notificationTitle = action === 'APPROVED' ? 'Travail validé et publié' : action === 'REJECTED' ? 'Dépôt rejeté' : 'Corrections demandées';
      const notificationBody = action === 'APPROVED'
        ? `Votre travail « ${pub.title} » a été validé et est disponible dans la bibliothèque.`
        : `Votre dépôt « ${pub.title} » : ${reason}`;
      db.transaction(() => {
        db.prepare(`UPDATE publications SET status = ?, rejection_reason = ?, validated_by = ?, validated_at = ?,
                     extraction_status = CASE WHEN ? = 'publié' THEN 'validée' ELSE extraction_status END, updated_at = ?
                     WHERE id = ?`).run(status, reason || null, req.user!.id, now, status, now, pub.id);
        recordPublicationDecision(pub.id, req.user!.id, action, reason || null, pub.file_id, now);
        if (pub.submitted_by) db.prepare(
          'INSERT INTO notifications (id, user_id, type, title, body, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(crypto.randomUUID(), pub.submitted_by, 'PUBLICATION_' + action, notificationTitle, notificationBody, now);
      })();
      logAudit(req.user, 'PUBLICATION_' + action, 'publications', pub.id, { title: pub.title, reason: reason || null });
      res.json({ publication: db.prepare('SELECT * FROM publications WHERE id = ?').get(pub.id) });
    };
  }

  app.post('/api/v1/admin/publications/:id/approve', requireActiveAccount, requirePermission('publication.validate'), decidePublication('APPROVED'));
  app.post('/api/v1/admin/publications/:id/reject', requireActiveAccount, requirePermission('publication.validate'), decidePublication('REJECTED'));
  app.post('/api/v1/admin/publications/:id/request-corrections', requireActiveAccount, requirePermission('publication.validate'), decidePublication('CORRECTIONS_REQUESTED'));

  // Moderation reports queue
  app.get('/api/v1/admin/reports', requirePermission('moderation.queue.read'), (_req, res) => {
    const items = db.prepare('SELECT * FROM reports ORDER BY created_at DESC').all();
    res.json({ items });
  });

  app.post(
    '/api/v1/admin/reports/:id/resolve',
    requirePermission('moderation.decision.create'),
    (req: AuthenticatedRequest, res) => {
      const { status, decisionNote } = req.body || {};
      if (!decisionNote || !String(decisionNote).trim()) {
        res.status(400).json({
          code: 'REASON_REQUIRED',
          message: 'Un motif de décision est obligatoire pour clôturer un signalement.',
        });
        return;
      }
      const nextStatus = status === 'DISMISSED' ? 'DISMISSED' : 'RESOLVED';
      const now = new Date().toISOString();

      db.prepare(
        `UPDATE reports
         SET status = ?, decision_note = ?, resolved_by = ?, resolved_at = ?
         WHERE id = ?`
      ).run(nextStatus, String(decisionNote).trim(), req.user!.id, now, req.params.id);

      logAudit(req.user, 'REPORT_RESOLVED', 'reports', req.params.id, {
        status: nextStatus,
        decisionNote: String(decisionNote).trim(),
      });

      const items = db.prepare('SELECT * FROM reports ORDER BY created_at DESC').all();
      res.json({ items });
    }
  );

  // Admin: Users, Roles & Subscriptions Management
  app.get('/api/v1/admin/users', requirePermission('user.manage'), (_req, res) => {
    const users = db
      .prepare(
        `SELECT u.id, u.email, u.first_name, u.last_name, u.institution, u.faculty, u.matricule, u.status, u.is_demo, u.created_at,
                s.plan_code, s.max_attached_docs
         FROM users u
         LEFT JOIN subscriptions s ON s.user_id = u.id
         ORDER BY u.created_at ASC`
      )
      .all() as Array<Record<string, unknown>>;

    const roleStmt = db.prepare(
      `SELECT r.code FROM roles r INNER JOIN user_roles ur ON ur.role_id = r.id WHERE ur.user_id = ?`
    );

    const enriched = users.map((u) => ({
      ...u,
      roles: (roleStmt.all(u.id as string) as Array<{ code: string }>).map((r) => r.code),
    }));

    res.json({ items: enriched });
  });

  app.patch(
    '/api/v1/admin/users/:id/roles',
    requirePermission('role.manage'),
    (req: AuthenticatedRequest, res) => {
      const { roleCode, planCode } = req.body || {};
      const targetUserId = req.params.id;
      const now = new Date().toISOString();

      const tx = db.transaction(() => {
        if (roleCode) {
          db.prepare('DELETE FROM user_roles WHERE user_id = ?').run(targetUserId);
          db.prepare('INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)').run(
            targetUserId,
            'role-member'
          );
          if (roleCode === 'MODERATOR' || roleCode === 'ADMIN') {
            db.prepare('INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)').run(
              targetUserId,
              'role-moderator'
            );
          }
          if (roleCode === 'ADMIN') {
            db.prepare('INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)').run(
              targetUserId,
              'role-admin'
            );
          }
        }

        if (planCode === 'STANDARD' || planCode === 'PREMIUM') {
          db.prepare(
            `UPDATE subscriptions
             SET plan_code = ?, max_attached_docs = ?, daily_ai_messages = ?
             WHERE user_id = ?`
          ).run(
            planCode,
            planCode === 'PREMIUM' ? 10 : 2,
            planCode === 'PREMIUM' ? 200 : 30,
            targetUserId
          );
        }
      });

      tx();
      logAudit(req.user, 'USER_ROLE_OR_PLAN_UPDATED', 'users', targetUserId, {
        roleCode,
        planCode,
        updatedAt: now,
      });

      res.json({ user: loadUserById(targetUserId) });
    }
  );

  app.patch(
    '/api/v1/admin/users/:id/matricule',
    requirePermission('role.manage'),
    (req: AuthenticatedRequest, res) => {
      const targetUserId = req.params.id;
      const targetUser = db
        .prepare('SELECT id, email, matricule FROM users WHERE id = ?')
        .get(targetUserId) as { id: string; email: string; matricule: string | null } | undefined;

      if (!targetUser) {
        res.status(404).json({
          code: 'NOT_FOUND',
          message: 'Utilisateur introuvable.',
        });
        return;
      }

      const rawMatricule = req.body?.matricule;
      let nextMatricule: string | null = null;

      if (rawMatricule === null || rawMatricule === undefined || (typeof rawMatricule === 'string' && !rawMatricule.trim())) {
        nextMatricule = null;
      } else if (typeof rawMatricule === 'string') {
        const normalized = normalizeMatricule(rawMatricule);
        if (!isValidMatricule(normalized)) {
          res.status(400).json({
            code: 'MATRICULE_INVALID',
            message: MATRICULE_INVALID_MESSAGE,
          });
          return;
        }
        const conflict = db
          .prepare('SELECT id FROM users WHERE matricule = ? AND id != ?')
          .get(normalized, targetUserId);
        if (conflict) {
          res.status(409).json({
            code: 'MATRICULE_EXISTS',
            message: MATRICULE_EXISTS_MESSAGE,
          });
          return;
        }
        nextMatricule = normalized;
      } else {
        res.status(400).json({
          code: 'MATRICULE_INVALID',
          message: MATRICULE_INVALID_MESSAGE,
        });
        return;
      }

      const now = new Date().toISOString();
      try {
        db.prepare('UPDATE users SET matricule = ?, updated_at = ? WHERE id = ?').run(
          nextMatricule,
          now,
          targetUserId
        );
      } catch (err: unknown) {
        if (isSqliteUniqueConstraintError(err)) {
          res.status(409).json({
            code: 'MATRICULE_EXISTS',
            message: MATRICULE_EXISTS_MESSAGE,
          });
          return;
        }
        throw err;
      }

      logAudit(req.user, 'USER_MATRICULE_UPDATED', 'users', targetUserId, {
        previousMatricule: targetUser.matricule ?? null,
        newMatricule: nextMatricule,
        updatedAt: now,
      });

      res.json({ user: loadUserById(targetUserId) });
    }
  );

  app.post(
    '/api/v1/admin/users/:id/activate',
    requirePermission('user.manage'),
    (req: AuthenticatedRequest, res) => {
      const targetUserId = req.params.id;
      const targetUser = db
        .prepare('SELECT id, email, status FROM users WHERE id = ?')
        .get(targetUserId) as { id: string; email: string; status: string } | undefined;

      if (!targetUser) {
        res.status(404).json({
          code: 'NOT_FOUND',
          message: 'Utilisateur introuvable.',
        });
        return;
      }

      const now = new Date().toISOString();
      const tx = db.transaction(() => {
        db.prepare("UPDATE users SET status = 'ACTIVE', updated_at = ? WHERE id = ?").run(
          now,
          targetUserId
        );
        db.prepare(
          `UPDATE subscriptions
           SET status = 'ACTIVE',
               max_attached_docs = CASE WHEN plan_code = 'PREMIUM' THEN 10 ELSE 2 END,
               daily_ai_messages = CASE WHEN plan_code = 'PREMIUM' THEN 200 ELSE 30 END
           WHERE user_id = ?`
        ).run(targetUserId);
      });
      tx();

      logAudit(req.user, 'USER_ACTIVATED_BY_ADMIN', 'users', targetUserId, {
        previousStatus: targetUser.status,
        newStatus: 'ACTIVE',
        targetEmail: targetUser.email,
        updatedAt: now,
      });

      res.json({ user: loadUserById(targetUserId) });
    }
  );

  app.post(
    '/api/v1/admin/users/:id/reset-password',
    requirePermission('user.manage'),
    (req: AuthenticatedRequest, res) => {
      const targetUserId = req.params.id;
      const { password } = req.body || {};

      if (typeof password !== 'string' || password.trim().length < 6) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          message: 'Le mot de passe temporaire doit contenir au moins 6 caractères.',
        });
        return;
      }

      const targetUser = db
        .prepare('SELECT id, email FROM users WHERE id = ?')
        .get(targetUserId) as { id: string; email: string } | undefined;

      if (!targetUser) {
        res.status(404).json({
          code: 'NOT_FOUND',
          message: 'Utilisateur introuvable.',
        });
        return;
      }

      const now = new Date().toISOString();
      const newHash = hashPassword(password);
      db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(
        newHash,
        now,
        targetUserId
      );

      logAudit(req.user, 'USER_PASSWORD_RESET_BY_ADMIN', 'users', targetUserId, {
        targetEmail: targetUser.email,
        updatedAt: now,
      });

      res.json({ ok: true, userId: targetUserId });
    }
  );

  // Admin: Categories Management
  app.post('/api/v1/admin/categories', requirePermission('user.manage'), (req: AuthenticatedRequest, res) => {
    const { kind, name, parentName } = req.body || {};
    if (!kind || !name) {
      res.status(400).json({ code: 'VALIDATION_ERROR', message: 'Le type et le nom de la catégorie sont requis.' });
      return;
    }
    const id = `cat-${crypto.randomUUID().slice(0, 8)}`;
    db.prepare('INSERT INTO categories (id, kind, name, parent_name, created_at) VALUES (?, ?, ?, ?, ?)').run(
      id,
      String(kind),
      String(name).trim(),
      parentName ? String(parentName).trim() : null,
      new Date().toISOString()
    );
    logAudit(req.user, 'CATEGORY_CREATED', 'categories', id, { kind, name });
    const items = db.prepare('SELECT * FROM categories ORDER BY kind ASC, name ASC').all();
    res.status(201).json({ items });
  });

  app.delete('/api/v1/admin/categories/:id', requirePermission('user.manage'), (req: AuthenticatedRequest, res) => {
    db.prepare('DELETE FROM categories WHERE id = ?').run(req.params.id);
    logAudit(req.user, 'CATEGORY_DELETED', 'categories', req.params.id);
    const items = db.prepare('SELECT * FROM categories ORDER BY kind ASC, name ASC').all();
    res.json({ items });
  });

  // Admin: AI settings (OpenAI by default; Gemini disabled). Never return secrets.
  function aiSettingsView() {
    const config = getActiveAIProviderConfig();
    const row = db.prepare('SELECT updated_by, updated_at FROM ai_settings WHERE is_active=1 LIMIT 1').get() as
      {updated_by: string | null; updated_at: string} | undefined;
    return {provider: config.providerCode, model: config.model, baseUrl: config.baseUrl || '',
      timeoutSeconds: config.timeoutSeconds, maskedKey: getMaskedKeyDescription(config),
      updatedBy: row?.updated_by || 'Système', updatedAt: row?.updated_at || new Date().toISOString(),
      usage: getRecentAIUsageSummary()};
  }
  app.get('/api/v1/admin/ai-settings', requirePermission('ai_settings.manage'), (_req, res) => {
    res.json(aiSettingsView());
  });

  app.put('/api/v1/admin/ai-settings', requirePermission('ai_settings.manage'), (req: AuthenticatedRequest, res) => {
    const {provider, model, baseUrl, timeoutSeconds, externalEndpointToken} = req.body || {};
    if (!['OPENAI', 'ANTHROPIC', 'CUSTOM'].includes(provider)) {
      res.status(400).json({code: 'INVALID_PROVIDER', message: 'Fournisseur IA invalide ou désactivé.'}); return;
    }
    const nextModel = typeof model === 'string' && model.trim() ? model.trim() :
      provider === 'OPENAI' ? resolveDefaultOpenAIModel() : provider === 'ANTHROPIC' ? 'claude-3-5-haiku-latest' : '';
    if (!nextModel || /^gemini/i.test(nextModel) || nextModel.length > 160) {
      res.status(400).json({code:'INVALID_MODEL', message:'Modèle IA invalide ou désactivé.'}); return;
    }
    const timeout = timeoutSeconds === undefined ? resolveDefaultAITimeoutSeconds() : Number(timeoutSeconds);
    if (!Number.isInteger(timeout) || timeout < 10 || timeout > 180) {
      res.status(400).json({code:'INVALID_TIMEOUT', message:'Le délai doit être compris entre 10 et 180 secondes.'}); return;
    }
    let endpoint = provider === 'OPENAI' ? OFFICIAL_OPENAI_API_BASE_URL : 'https://api.anthropic.com/v1';
    try {
      if (provider === 'CUSTOM') endpoint = validateExternalEndpointUrl(typeof baseUrl === 'string' ? baseUrl : '');
      else if (baseUrl && String(baseUrl).replace(/\/+$/, '') !== endpoint) {
        throw new AIProviderError({code:'INVALID_ENDPOINT_URL', message:'Utilisez exclusivement l’endpoint officiel du fournisseur.', statusCode:400});
      }
    } catch (err) {
      res.status(400).json({code:'INVALID_ENDPOINT_URL', message: err instanceof AIProviderError ? err.message : 'Endpoint invalide.'}); return;
    }
    const current = db.prepare('SELECT id, provider_code, api_key_encrypted FROM ai_settings WHERE is_active=1 LIMIT 1').get() as
      {id:string; provider_code:string; api_key_encrypted:string} | undefined;
    const supplied = typeof externalEndpointToken === 'string' ? externalEndpointToken.trim() : '';
    if (provider !== 'OPENAI' && supplied && supplied === (process.env.OPENAI_API_KEY || '').trim()) {
      res.status(400).json({code:'INVALID_KEY', message:'Ne réutilisez pas la clé OpenAI pour un autre fournisseur.'}); return;
    }
    const encryptedKey = supplied ? encryptApiKey(supplied) :
      current && current.provider_code === provider ? current.api_key_encrypted : '';
    const now = new Date().toISOString();
    const actorName = `${req.user!.firstName} ${req.user!.lastName}`.trim();
    const id = current?.id || 'ai-' + crypto.randomUUID();
    db.prepare(`INSERT INTO ai_settings(id, provider_code, api_key_encrypted, base_url, model, timeout_seconds, is_active, updated_by, updated_at)
      VALUES(?,?,?,?,?,?,1,?,?) ON CONFLICT(id) DO UPDATE SET provider_code=excluded.provider_code,
      api_key_encrypted=excluded.api_key_encrypted, base_url=excluded.base_url, model=excluded.model,
      timeout_seconds=excluded.timeout_seconds, updated_by=excluded.updated_by, updated_at=excluded.updated_at`)
      .run(id, provider, encryptedKey, endpoint, nextModel, timeout, actorName, now);
    logAudit(req.user, 'AI_SETTINGS_UPDATED', 'ai_settings', id, {provider, model:nextModel, baseUrl:endpoint});
    res.json(aiSettingsView());
  });

  app.post('/api/v1/admin/ai-settings/test', requirePermission('ai_settings.manage'), async (_req, res) => {
    try {
      const {provider, config} = AIProviderFactory.create();
      const result = await provider.testConnection();
      res.json({...result, provider:config.providerCode, model:config.model});
    } catch (err) {
      res.status(err instanceof AIProviderError ? err.statusCode : 502).json({ok:false, message:err instanceof AIProviderError ? err.message : 'Test de connexion impossible.'});
    }
  });

  // Admin: Cloudflare R2 Storage Settings & Connection Test
  app.get('/api/v1/admin/storage-settings', requirePermission('ai_settings.manage'), (_req, res) => {
    res.json(getMaskedStorageSettingsView());
  });

  app.put('/api/v1/admin/storage-settings', requirePermission('ai_settings.manage'), (req: AuthenticatedRequest, res) => {
    const { provider, accountId, bucketName, accessKeyId, secretAccessKey, publicDomain } = req.body || {};
    const current = db.prepare('SELECT * FROM storage_settings WHERE id = ?').get('storage-default') as
      | { secret_access_key_encrypted: string | null }
      | undefined;

    const encryptedSecret =
      typeof secretAccessKey === 'string' && secretAccessKey.trim()
        ? encryptApiKey(secretAccessKey.trim())
        : current?.secret_access_key_encrypted || '';

    const now = new Date().toISOString();
    const actorName = `${req.user!.firstName} ${req.user!.lastName}`.trim();

    db.prepare(
      `UPDATE storage_settings
       SET provider = ?,
           account_id = ?,
           bucket_name = ?,
           access_key_id = ?,
           secret_access_key_encrypted = ?,
           public_domain = ?,
           updated_by = ?,
           updated_at = ?
       WHERE id = 'storage-default'`
    ).run(
      provider === 'LOCAL' ? 'LOCAL' : 'CLOUDFLARE_R2',
      typeof accountId === 'string' ? accountId.trim() : '',
      typeof bucketName === 'string' && bucketName.trim() ? bucketName.trim() : 'galileo-academic-pdfs',
      typeof accessKeyId === 'string' ? accessKeyId.trim() : '',
      encryptedSecret,
      typeof publicDomain === 'string' ? publicDomain.trim() : '',
      actorName,
      now
    );

    logAudit(req.user, 'STORAGE_SETTINGS_UPDATED', 'storage_settings', 'storage-default', {
      provider: provider === 'LOCAL' ? 'LOCAL' : 'CLOUDFLARE_R2',
      bucketName: bucketName || 'galileo-academic-pdfs',
    });

    res.json(getMaskedStorageSettingsView());
  });

  app.post('/api/v1/admin/storage-settings/test', requirePermission('ai_settings.manage'), async (_req, res) => {
    const result = await testCloudflareR2Connection();
    res.json(result);
  });

  app.get('/api/v1/admin/audit-logs', requirePermission('audit.read'), (_req, res) => {
    const items = db
      .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100')
      .all();
    res.json({ items });
  });

  // ============================================================================
  // 6. DEEPGRAM VOICE SERVICES (TTS WITH FRENCH NUMBER NORMALIZATION & FLUX TOKEN)
  // ============================================================================
  app.post('/api/v1/voice/speak', requireActiveAccount, async (req: AuthenticatedRequest, res) => {
    const clientKey = req.user!.id;
    if (!checkVoiceRateLimit(`speak:${clientKey}`)) {
      res.status(429).json({
        code: 'VOICE_RATE_LIMITED',
        message: 'Trop de requêtes vocales. Patientez quelques secondes avant de réessayer.',
      });
      return;
    }

    const { text, model } = req.body || {};
    if (typeof text !== 'string' || !text.trim()) {
      res.status(400).json({
        code: 'VALIDATION_ERROR',
        message: 'Le texte à lire est obligatoire.',
      });
      return;
    }

    if (text.length > 8000) {
      res.status(400).json({
        code: 'TEXT_TOO_LONG',
        message: 'Le texte dépasse la longueur maximale autorisée pour une lecture audio.',
      });
      return;
    }

    try {
      const result = await synthesizeFrenchSpeech({ rawText: text, model, userId: req.user!.id, planCode: req.user!.planCode });
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Length', String(result.audioBuffer.length));
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Voice-Cache', result.cacheStatus);
      res.setHeader('X-Voice-Model', result.model);
      res.setHeader('X-Voice-Bytes', String(result.audioBuffer.length));
      res.send(result.audioBuffer);
    } catch (err: unknown) {
      const typedErr = err as Error & { statusCode?: number; code?: string };
      const status = typedErr.statusCode || 502;
      res.status(status).json({
        code: typedErr.code || 'VOICE_TTS_ERROR',
        message:
          typedErr.message || 'Impossible de générer la lecture audio pour le moment.',
      });
    }
  });

  app.post('/api/v1/voice/token', requireActiveAccount, async (req: AuthenticatedRequest, res) => {
    const clientKey = req.user!.id;
    if (!checkVoiceRateLimit(`token:${clientKey}`)) {
      res.status(429).json({
        code: 'VOICE_RATE_LIMITED',
        message: 'Trop de requêtes vocales. Patientez quelques secondes avant de réessayer.',
      });
      return;
    }

    try {
      const grant = await createDeepgramTemporaryToken();
      res.setHeader('Cache-Control', 'no-store');
      res.json(grant);
    } catch (err: unknown) {
      const typedErr = err as Error & { statusCode?: number; code?: string };
      const status = typedErr.statusCode || 502;
      res.status(status).json({
        code: typedErr.code || 'VOICE_TOKEN_ERROR',
        message:
          typedErr.message || 'Impossible d’initialiser la reconnaissance vocale pour le moment.',
      });
    }
  });

  // Catch-all JSON 404 for unknown API routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ code: 'API_ROUTE_NOT_FOUND', message: 'Route API introuvable.' });
  });

  // ============================================================================
  // 7. VITE DEV MIDDLEWARE OR PRODUCTION STATIC ASSETS
  // ============================================================================
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use('/src/assets', express.static(path.resolve(process.cwd(), 'src/assets')));
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GALILEO Full-Stack Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
