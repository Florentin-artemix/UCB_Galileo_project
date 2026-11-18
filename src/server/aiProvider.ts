import { GoogleGenAI, Type } from '@google/genai';
import { db, decryptApiKey } from './db.js';

export interface VerifiedSourceCitation {
  publicationId: string;
  publicationTitle: string;
  pageNumber: number | null;
  sectionLabel: string | null;
  excerpt: string;
}

export interface SuggestedPublicationCard {
  id: string;
  title: string;
  workType: string;
  authorName: string | null;
  faculty: string | null;
  department: string | null;
  domain: string | null;
  academicYear: string | null;
  abstract: string | null;
  reason: string;
}

export interface AssistantGenerationResult {
  replyText: string;
  sources: VerifiedSourceCitation[];
  suggestedPublications: SuggestedPublicationCard[];
  providerUsed: string;
  modelUsed: string;
}

export interface AIProviderConfig {
  providerCode: 'GEMINI' | 'OPENAI' | 'ANTHROPIC' | 'CUSTOM';
  apiKey: string;
  baseUrl: string | null;
  model: string;
  timeoutSeconds: number;
}

export interface AIProvider {
  generateResponse(params: {
    systemPrompt: string;
    userPrompt: string;
    candidateSources: VerifiedSourceCitation[];
  }): Promise<{
    replyText: string;
    selectedSourceIndices: number[];
    recommendedPublicationIds: string[];
  }>;
  testConnection(): Promise<{ ok: boolean; message: string; latencyMs: number }>;
}

export function getActiveAIProviderConfig(): AIProviderConfig {
  const row = db
    .prepare(
      'SELECT provider_code, api_key_encrypted, base_url, model, timeout_seconds FROM ai_settings WHERE is_active = 1 LIMIT 1'
    )
    .get() as
    | {
        provider_code: 'GEMINI' | 'OPENAI' | 'ANTHROPIC' | 'CUSTOM';
        api_key_encrypted: string;
        base_url: string | null;
        model: string;
        timeout_seconds: number;
      }
    | undefined;

  if (!row) {
    return {
      providerCode: 'GEMINI',
      apiKey: process.env.GEMINI_API_KEY || '',
      baseUrl: null,
      model: 'gemini-flash-latest',
      timeoutSeconds: 60,
    };
  }

  const decryptedKey = decryptApiKey(row.api_key_encrypted);
  return {
    providerCode: row.provider_code,
    apiKey:
      row.provider_code === 'GEMINI'
        ? decryptedKey || process.env.GEMINI_API_KEY || ''
        : decryptedKey,
    baseUrl: row.base_url,
    model: row.model || (row.provider_code === 'GEMINI' ? 'gemini-flash-latest' : 'gpt-4o-mini'),
    timeoutSeconds: row.timeout_seconds || 60,
  };
}

class GeminiFlashProvider implements AIProvider {
  constructor(private config: AIProviderConfig) {}

  private getClient(): GoogleGenAI {
    const apiKey = this.config.apiKey || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('Clé API Gemini non configurée sur le serveur.');
    }
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  async generateResponse(params: {
    systemPrompt: string;
    userPrompt: string;
    candidateSources: VerifiedSourceCitation[];
  }): Promise<{
    replyText: string;
    selectedSourceIndices: number[];
    recommendedPublicationIds: string[];
  }> {
    const ai = this.getClient();
    const modelName =
      this.config.model && this.config.model.startsWith('gemini-')
        ? this.config.model
        : 'gemini-flash-latest';

    const response = await ai.models.generateContent({
      model: modelName,
      contents: params.userPrompt,
      config: {
        systemInstruction: params.systemPrompt,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            replyText: {
              type: Type.STRING,
              description:
                'Réponse complète, fluide et structurée en Markdown (style ChatGPT / Gemini) en français.',
            },
            selectedSourceIndices: {
              type: Type.ARRAY,
              items: { type: Type.INTEGER },
              description:
                'Indices (0-based) des sources [SOURCE_X] effectivement utilisées pour rédiger la réponse.',
            },
            recommendedPublicationIds: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description:
                'Identifiants exacts (ex: pub-dist-01) des documents de la base GALILEO que tu suggères à l’utilisateur (par rapport à son domaine ou parce qu’ils contiennent la réponse cherchée).',
            },
          },
          required: ['replyText', 'selectedSourceIndices', 'recommendedPublicationIds'],
        },
      },
    });

    const rawJson = (response.text ?? '{}').trim();
    const parsed = JSON.parse(rawJson);
    return {
      replyText:
        typeof parsed.replyText === 'string' && parsed.replyText.trim()
          ? parsed.replyText.trim()
          : 'Je n’ai pas trouvé d’éléments suffisants dans les travaux consultés pour répondre directement, mais voici les ouvrages du catalogue GALILEO susceptibles de vous aider.',
      selectedSourceIndices: Array.isArray(parsed.selectedSourceIndices)
        ? parsed.selectedSourceIndices.filter((n: unknown) => typeof n === 'number')
        : [],
      recommendedPublicationIds: Array.isArray(parsed.recommendedPublicationIds)
        ? parsed.recommendedPublicationIds.filter((s: unknown) => typeof s === 'string')
        : [],
    };
  }

  async testConnection(): Promise<{ ok: boolean; message: string; latencyMs: number }> {
    const start = Date.now();
    try {
      const ai = this.getClient();
      const modelName =
        this.config.model && this.config.model.startsWith('gemini-')
          ? this.config.model
          : 'gemini-flash-latest';
      const response = await ai.models.generateContent({
        model: modelName,
        contents: 'Réponds uniquement par le mot OK.',
      });
      const latencyMs = Date.now() - start;
      if (response.text) {
        return {
          ok: true,
          message: `Connexion réussie au modèle ${modelName} (${latencyMs} ms).`,
          latencyMs,
        };
      }
      return { ok: false, message: 'Réponse vide du fournisseur.', latencyMs };
    } catch (err: unknown) {
      return {
        ok: false,
        message:
          err instanceof Error ? err.message : 'Erreur de connexion au fournisseur Gemini.',
        latencyMs: Date.now() - start,
      };
    }
  }
}

class OpenAICompatibleProvider implements AIProvider {
  constructor(private config: AIProviderConfig) {}

  async generateResponse(params: {
    systemPrompt: string;
    userPrompt: string;
    candidateSources: VerifiedSourceCitation[];
  }): Promise<{
    replyText: string;
    selectedSourceIndices: number[];
    recommendedPublicationIds: string[];
  }> {
    if (!this.config.apiKey) {
      throw new Error(
        `Aucune clé API n'est configurée pour le fournisseur ${this.config.providerCode}. Configurez-la dans Administration > Paramètres IA ou sélectionnez Gemini Flash.`
      );
    }
    const baseUrl = (this.config.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({
        model: this.config.model || 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content: `${params.systemPrompt}\nRéponds obligatoirement en JSON strict avec les clés "replyText" (string), "selectedSourceIndices" (array d'entiers) et "recommendedPublicationIds" (array de strings).`,
          },
          { role: 'user', content: params.userPrompt },
        ],
        response_format: { type: 'json_object' },
      }),
      signal: AbortSignal.timeout(this.config.timeoutSeconds * 1000),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(
        `Erreur fournisseur ${this.config.providerCode} (${res.status}): ${errText.slice(0, 180)}`
      );
    }

    const data = await res.json();
    const content = data.choices?.[0]?.message?.content || '{}';
    const parsed = JSON.parse(content);
    return {
      replyText: parsed.replyText || 'Aucune réponse générée.',
      selectedSourceIndices: Array.isArray(parsed.selectedSourceIndices)
        ? parsed.selectedSourceIndices
        : [],
      recommendedPublicationIds: Array.isArray(parsed.recommendedPublicationIds)
        ? parsed.recommendedPublicationIds
        : [],
    };
  }

  async testConnection(): Promise<{ ok: boolean; message: string; latencyMs: number }> {
    const start = Date.now();
    if (!this.config.apiKey) {
      return {
        ok: false,
        message: `Clé API manquante pour ${this.config.providerCode}.`,
        latencyMs: 0,
      };
    }
    try {
      const res = await this.generateResponse({
        systemPrompt: 'Tu es un assistant de test.',
        userPrompt: 'Dis OK.',
        candidateSources: [],
      });
      return {
        ok: Boolean(res.replyText),
        message: `Connexion ${this.config.providerCode} (${this.config.model}) opérationnelle (${Date.now() - start} ms).`,
        latencyMs: Date.now() - start,
      };
    } catch (err: unknown) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Échec du test de connexion.',
        latencyMs: Date.now() - start,
      };
    }
  }
}

class AnthropicProvider implements AIProvider {
  constructor(private config: AIProviderConfig) {}

  async generateResponse(params: {
    systemPrompt: string;
    userPrompt: string;
    candidateSources: VerifiedSourceCitation[];
  }): Promise<{
    replyText: string;
    selectedSourceIndices: number[];
    recommendedPublicationIds: string[];
  }> {
    if (!this.config.apiKey) {
      throw new Error(
        `Aucune clé API Anthropic n'est configurée dans Administration > Paramètres IA.`
      );
    }
    const baseUrl = (this.config.baseUrl || 'https://api.anthropic.com/v1').replace(/\/+$/, '');
    const res = await fetch(`${baseUrl}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.config.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: this.config.model || 'claude-3-5-haiku-latest',
        max_tokens: 1500,
        system: `${params.systemPrompt}\nRéponds uniquement en JSON valide : {"replyText": "...", "selectedSourceIndices": [0], "recommendedPublicationIds": ["pub-..."]}`,
        messages: [{ role: 'user', content: params.userPrompt }],
      }),
      signal: AbortSignal.timeout(this.config.timeoutSeconds * 1000),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Erreur Anthropic (${res.status}): ${errText.slice(0, 180)}`);
    }

    const data = await res.json();
    const text = data.content?.[0]?.text || '{}';
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : '{}');
    return {
      replyText: parsed.replyText || text,
      selectedSourceIndices: Array.isArray(parsed.selectedSourceIndices)
        ? parsed.selectedSourceIndices
        : [],
      recommendedPublicationIds: Array.isArray(parsed.recommendedPublicationIds)
        ? parsed.recommendedPublicationIds
        : [],
    };
  }

  async testConnection(): Promise<{ ok: boolean; message: string; latencyMs: number }> {
    const start = Date.now();
    if (!this.config.apiKey) {
      return { ok: false, message: 'Clé API Anthropic non renseignée.', latencyMs: 0 };
    }
    try {
      await this.generateResponse({
        systemPrompt: 'Test de connexion.',
        userPrompt: 'Réponds OK.',
        candidateSources: [],
      });
      return {
        ok: true,
        message: `Connexion Anthropic (${this.config.model}) validée (${Date.now() - start} ms).`,
        latencyMs: Date.now() - start,
      };
    } catch (err: unknown) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Échec de connexion Anthropic.',
        latencyMs: Date.now() - start,
      };
    }
  }
}

export class AIProviderFactory {
  static create(
    customConfig?: AIProviderConfig
  ): { provider: AIProvider; config: AIProviderConfig } {
    const config = customConfig || getActiveAIProviderConfig();
    switch (config.providerCode) {
      case 'GEMINI':
        return { provider: new GeminiFlashProvider(config), config };
      case 'ANTHROPIC':
        return { provider: new AnthropicProvider(config), config };
      case 'OPENAI':
      case 'CUSTOM':
      default:
        return { provider: new OpenAICompatibleProvider(config), config };
    }
  }
}

const FRENCH_STOPWORDS = new Set([
  'les',
  'des',
  'une',
  'dans',
  'pour',
  'sur',
  'avec',
  'par',
  'plus',
  'que',
  'qui',
  'est',
  'sont',
  'aux',
  'ces',
  'cet',
  'cette',
  'mon',
  'ton',
  'son',
  'nos',
  'vos',
  'leurs',
  'quel',
  'quelle',
  'quels',
  'quelles',
  'comment',
  'pourquoi',
  'peux',
  'peut',
  'vous',
  'nous',
  'elle',
  'ils',
  'elles',
  'tout',
  'tous',
  'toute',
  'toutes',
  'livre',
  'document',
  'travail',
  'memoire',
  'mémoire',
  'galileo',
]);

export function scoreTextRelevance(query: string, text: string): number {
  const words = query
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !FRENCH_STOPWORDS.has(w));

  if (words.length === 0) return 1;
  const normalizedTarget = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  let score = 0;
  for (const w of words) {
    if (normalizedTarget.includes(w)) {
      score += 3;
      // Bonus for exact word boundary match
      const regex = new RegExp(`\\b${w}`, 'i');
      if (regex.test(normalizedTarget)) score += 2;
    }
  }
  return score;
}

interface CatalogWorkRow {
  id: string;
  title: string;
  work_type: string;
  author_name: string | null;
  promoter_name: string | null;
  faculty: string | null;
  department: string | null;
  academic_year: string | null;
  domain: string | null;
  abstract: string | null;
  page_count: number;
}

export function getAllPublishedCatalogWorks(): CatalogWorkRow[] {
  return db
    .prepare(
      `SELECT p.id, p.title, p.work_type, p.author_name, p.promoter_name, p.faculty, p.department, p.academic_year, p.domain, p.abstract,
              (SELECT COUNT(*) FROM publication_pages pp WHERE pp.publication_id = p.id) as page_count
       FROM publications p
       WHERE p.status = 'publié'
       ORDER BY p.created_at DESC`
    )
    .all() as CatalogWorkRow[];
}

export function getDomainRecommendationsForUser(params: {
  userId?: string;
  userFaculty?: string | null;
  userInstitution?: string | null;
  queryText?: string;
  excludePublicationIds?: string[];
  limit?: number;
}): SuggestedPublicationCard[] {
  const works = getAllPublishedCatalogWorks();
  const excludeSet = new Set(params.excludePublicationIds || []);
  const facultyLower = (params.userFaculty || '').toLowerCase();
  const queryLower = (params.queryText || '').toLowerCase();

  // Check user's past reading history and favorites to refine domain affinity
  const preferredDomains = new Set<string>();
  if (facultyLower.includes('éco') || facultyLower.includes('eco') || facultyLower.includes('gestion')) {
    preferredDomains.add('économie');
  }
  if (
    facultyLower.includes('scien') ||
    facultyLower.includes('tech') ||
    facultyLower.includes('info') ||
    facultyLower.includes('ingén')
  ) {
    preferredDomains.add('informatique');
    preferredDomains.add('sciences');
  }
  if (facultyLower.includes('méd') || facultyLower.includes('med') || facultyLower.includes('santé')) {
    preferredDomains.add('santé');
  }
  if (facultyLower.includes('social') || facultyLower.includes('droit') || facultyLower.includes('lettre')) {
    preferredDomains.add('méthodologie');
  }

  if (params.userId) {
    const readDomains = db
      .prepare(
        `SELECT DISTINCT p.domain, p.faculty
         FROM reading_history rh
         INNER JOIN publications p ON p.id = rh.publication_id
         WHERE rh.user_id = ?`
      )
      .all(params.userId) as Array<{ domain: string | null; faculty: string | null }>;
    for (const r of readDomains) {
      if (r.domain) preferredDomains.add(r.domain.toLowerCase());
    }
  }

  const scored = works
    .filter((w) => !excludeSet.has(w.id))
    .map((w) => {
      let score = 0;
      let reason = 'Ouvrage de référence du catalogue académique GALILEO';

      const wFaculty = (w.faculty || '').toLowerCase();
      const wDept = (w.department || '').toLowerCase();
      const wDomain = (w.domain || '').toLowerCase();

      if (facultyLower && (wFaculty.includes(facultyLower) || facultyLower.includes(wFaculty) && wFaculty.length > 4)) {
        score += 10;
        reason = `Recommandé pour votre faculté (${w.faculty})`;
      } else if (preferredDomains.has(wDomain)) {
        score += 8;
        reason = `Correspond à votre domaine d'étude (${w.domain || w.faculty})`;
      } else if (
        facultyLower &&
        scoreTextRelevance(facultyLower, `${wFaculty} ${wDept} ${wDomain}`) > 0
      ) {
        score += 7;
        reason = `Pertinent pour votre filière (${w.department || w.faculty})`;
      }

      if (queryLower.trim().length > 2) {
        const qScore = scoreTextRelevance(
          queryLower,
          `${w.title} ${w.domain || ''} ${w.faculty || ''} ${w.department || ''} ${w.abstract || ''}`
        );
        if (qScore > 0) {
          score += qScore * 2;
          reason = `Contient des éléments de réponse sur « ${params.queryText?.slice(0, 42)} »`;
        }
      }

      // Methodology works are always helpful across all domains
      if (wDomain.includes('méthodologie') && score === 0) {
        score += 3;
        reason = 'Ressource transversale de méthodologie scientifique recommandée à tous les chercheurs';
      }

      return {
        work: w,
        score,
        reason,
      };
    })
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, params.limit || 3).map(({ work, reason }) => ({
    id: work.id,
    title: work.title,
    workType: work.work_type,
    authorName: work.author_name,
    faculty: work.faculty,
    department: work.department,
    domain: work.domain,
    academicYear: work.academic_year,
    abstract: work.abstract,
    reason,
  }));
}

function buildGalileoPlatformKnowledgeBlock(): string {
  const forumTopics = db
    .prepare(
      "SELECT title, category, author_name, likes_count FROM forum_topics WHERE status = 'PUBLISHED' ORDER BY updated_at DESC LIMIT 6"
    )
    .all() as Array<{ title: string; category: string; author_name: string; likes_count: number }>;

  const articles = db
    .prepare('SELECT title, category, author_name, summary FROM articles ORDER BY published_at DESC LIMIT 5')
    .all() as Array<{ title: string; category: string; author_name: string; summary: string }>;

  const events = db
    .prepare('SELECT title, date_label, location, participation_info FROM events LIMIT 5')
    .all() as Array<{
    title: string;
    date_label: string;
    location: string;
    participation_info: string;
  }>;

  const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  const totalPubs = (
    db.prepare("SELECT COUNT(*) as c FROM publications WHERE status = 'publié'").get() as { c: number }
  ).c;

  return `
=== CONNAISSANCE COMPLÈTE DE LA PLATEFORME GALILEO ===
1. IDENTITÉ & MISSION :
   - GALILEO est une plateforme académique francophone de centralisation, de préservation, de lecture et d'exploration assistée par IA des travaux universitaires : Mémoires de fin d'études (MEMOIRE), Travaux de Fin de Cycle (TFC), Projets tutorés (PROJET_TUTORE), Syllabus de cours (SYLLABUS) et Articles scientifiques (ARTICLE).
   - Ancrée dans le réseau interuniversitaire (notamment à Bukavu : UOB, UCB, UEA, ISTM, ISP) et ouverte à toute la communauté universitaire, elle compte actuellement ${totalPubs} ouvrages publiés et ${totalUsers} comptes académiques enregistrés.

2. FONCTIONNALITÉS & ESPACES DE NAVIGATION :
   - Bibliothèque Académique : Recherche multicritère par mot-clé, type de travail, faculté, filière/département, domaine scientifique et année académique.
   - Lecteur Documentaire Intégré : Lecture paginée structurée et flux PDF original avec zoom, sauvegarde automatique de la dernière page lue et bouton « Poser une question sur ce travail ».
   - Dépôt & Soumission de Travaux ("Soumettre un document") : Dès l'upload d'un fichier PDF, GALILEO extrait automatiquement le **titre du livre**, l'**auteur**, les métadonnées académiques et **propose automatiquement un résumé structuré**. Le dépôt passe ensuite en statut « En attente de validation » jusqu'à son approbation par un modérateur ou administrateur.
   - Stockage Cloud Hybride : Les fichiers PDF sont stockés sur **Cloudflare R2** (compatible S3) avec cache et repli local automatique.
   - Assistant IA GALILEO (Style ChatGPT / Gemini) :
     * Connaît toute la plateforme GALILEO et l'intégralité de la base de données des documents.
     * Suggère des documents personnalisés selon la faculté et le domaine de chaque utilisateur.
     * Répond à toutes les questions liées à un document avec citations exactes des pages et rendu mathématique LaTeX ($...$, $$...$$). Si un document attaché ne contient pas la réponse, l'assistant propose automatiquement un autre document de la base GALILEO où se trouve la réponse.
   - Rôles & Permissions :
     * Visiteur (non connecté) : Peut uniquement voir les métadonnées (titre, résumé, catégorie/type, auteur, faculté). Il ne peut ni ouvrir ni télécharger le PDF complet sans se connecter.
     * Membre Standard (Gratuit) : Lecture et téléchargement PDF complets, jusqu'à 2 documents attachés simultanément par conversation IA, 30 messages IA/jour, fenêtre d'analyse de 4 pages/requête.
     * Membre Premium (5 $/mois) : Jusqu'à 10 documents simultanés par conversation IA, 200 messages IA/jour, fenêtre d'analyse approfondie de 10 pages/requête, et 3 outils d'étude exclusifs (Synthèse comparative multi-documents, Plan de revue de littérature, Simulateur de soutenance Jury) + export en fiche d'étude Markdown (.md).
     * Modérateur & Administrateur : Validation/rejet des travaux soumis, modération des signalements, gestion des utilisateurs/rôles, configuration du modèle IA (Gemini Flash par défaut, OpenAI, Anthropic, Custom) et du stockage Cloudflare R2.

3. VIE COMMUNAUTAIRE, BLOG & ÉVÉNEMENTS SUR GALILEO :
   - Discussions communautaires actives (Forum) : ${forumTopics.map((t) => `"${t.title}" (${t.category}, par ${t.author_name})`).join(' | ')}
   - Articles méthodologiques du Blog GALILEO : ${articles.map((a) => `"${a.title}" (${a.category}, par ${a.author_name})`).join(' | ')}
   - Événements universitaires à venir : ${events.map((e) => `"${e.title}" (${e.date_label} — ${e.location})`).join(' | ')}
`;
}

export async function runNativeAcademicAssistant(params: {
  conversationId: string;
  userMessage: string;
  userProfile?: {
    id: string;
    firstName: string;
    lastName: string;
    faculty: string | null;
    institution: string | null;
    planCode: 'STANDARD' | 'PREMIUM';
  };
  planCode?: 'STANDARD' | 'PREMIUM';
  studyTool?: 'COMPARATIVE_SYNTHESIS' | 'LITERATURE_REVIEW' | 'DEFENSE_PREP';
}): Promise<AssistantGenerationResult> {
  const { provider, config } = AIProviderFactory.create();
  const isPremium = (params.userProfile?.planCode || params.planCode) === 'PREMIUM';

  // 1. Load complete published document database so the assistant ALWAYS knows 100% of the catalog
  const allCatalogWorks = getAllPublishedCatalogWorks();
  const catalogDirectoryBlock = allCatalogWorks
    .map(
      (w, idx) =>
        `  ${idx + 1}. [ID: ${w.id}] "${w.title}" | Type: ${w.work_type} | Auteur: ${w.author_name || 'Non renseigné'} | Promoteur: ${w.promoter_name || 'Non renseigné'} | Domaine: ${w.domain || 'Général'} | Faculté/Filière: ${w.faculty || 'Non renseignée'} (${w.department || 'Non renseignée'}) | Année: ${w.academic_year || 's.d.'} | Pages: ${w.page_count}\n     Résumé: ${w.abstract || 'Non renseigné'}`
    )
    .join('\n');

  // 2. Compute personalized domain recommendations for this user
  const attachedPubs = db
    .prepare(
      `SELECT p.id, p.title, p.work_type, p.author_name, p.promoter_name, p.faculty, p.department, p.academic_year, p.domain, p.abstract, p.status
       FROM publications p
       INNER JOIN conversation_publications cp ON cp.publication_id = p.id
       WHERE cp.conversation_id = ? AND p.status = 'publié'`
    )
    .all(params.conversationId) as Array<{
    id: string;
    title: string;
    work_type: string;
    author_name: string | null;
    promoter_name: string | null;
    faculty: string | null;
    department: string | null;
    academic_year: string | null;
    domain: string | null;
    abstract: string | null;
    status: string;
  }>;

  const attachedIds = attachedPubs.map((p) => p.id);
  const domainRecommendations = getDomainRecommendationsForUser({
    userId: params.userProfile?.id,
    userFaculty: params.userProfile?.faculty,
    userInstitution: params.userProfile?.institution,
    queryText: params.userMessage,
    excludePublicationIds: attachedIds,
    limit: 3,
  });

  const userContextBlock = params.userProfile
    ? `=== PROFIL DE L'UTILISATEUR CONNECTÉ ===
- Nom : ${params.userProfile.firstName} ${params.userProfile.lastName}
- Établissement : ${params.userProfile.institution || 'Université partenaire GALILEO'}
- Faculté / Domaine de l'utilisateur : ${params.userProfile.faculty || 'Recherche universitaire multidisciplinaire'}
- Formule d'abonnement : ${params.userProfile.planCode}
- Documents recommandés spécifiquement pour son domaine (${params.userProfile.faculty || 'Général'}) :
${domainRecommendations
  .map(
    (r) =>
      `  * [ID: ${r.id}] "${r.title}" par ${r.authorName || 'Auteur académique'} (${r.workType}, Domaine: ${r.domain || r.faculty || 'Académique'}) — Motif: ${r.reason}`
  )
  .join('\n')}
`
    : '';

  // 3. Load recent conversation history for true ChatGPT/Gemini multi-turn dialogue
  const previousMessages = db
    .prepare(
      `SELECT role, content
       FROM messages
       WHERE conversation_id = ?
       ORDER BY created_at DESC
       LIMIT 7`
    )
    .all(params.conversationId) as Array<{ role: 'user' | 'assistant'; content: string }>;

  // Exclude the very last user message we just inserted so we don't duplicate it
  const priorTurns = previousMessages.slice(1).reverse();
  const historyBlock =
    priorTurns.length > 0
      ? `\n=== HISTORIQUE RÉCENT DE LA CONVERSATION ===\n` +
        priorTurns
          .map(
            (m) =>
              `${m.role === 'user' ? 'Utilisateur' : 'Assistant GALILEO'} : ${m.content.slice(0, 600)}`
          )
          .join('\n\n') +
        '\n'
      : '';

  const isDocumentMode = attachedPubs.length > 0;
  const candidateSources: VerifiedSourceCitation[] = [];
  let documentExcerptsBlock = '';
  let crossCatalogFallbackBlock = '';

  if (isDocumentMode) {
    // Retrieve pages from attached publications
    const attachedPages: Array<{
      publicationId: string;
      publicationTitle: string;
      authorName: string | null;
      year: string | null;
      pageNumber: number;
      sectionLabel: string | null;
      content: string;
      score: number;
    }> = [];

    for (const pub of attachedPubs) {
      const pages = db
        .prepare(
          `SELECT page_number, section_label, content
           FROM publication_pages
           WHERE publication_id = ?
           ORDER BY page_number ASC`
        )
        .all(pub.id) as Array<{
        page_number: number;
        section_label: string | null;
        content: string;
      }>;

      for (const pg of pages) {
        const score =
          (pg.page_number === 1 ? 1 : 0) +
          scoreTextRelevance(params.userMessage, `${pg.section_label || ''} ${pg.content}`);
        attachedPages.push({
          publicationId: pub.id,
          publicationTitle: pub.title,
          authorName: pub.author_name,
          year: pub.academic_year,
          pageNumber: pg.page_number,
          sectionLabel: pg.section_label,
          content: pg.content,
          score,
        });
      }
    }

    const maxPagesToSelect = isPremium ? 10 : 4;
    const selectedPages = attachedPages
      .sort((a, b) => b.score - a.score || a.pageNumber - b.pageNumber)
      .slice(0, maxPagesToSelect);

    selectedPages.forEach((pg, idx) => {
      candidateSources.push({
        publicationId: pg.publicationId,
        publicationTitle: pg.publicationTitle,
        pageNumber: pg.pageNumber,
        sectionLabel: pg.sectionLabel,
        excerpt: pg.content.slice(0, 220),
      });
      documentExcerptsBlock += `\n[SOURCE_${idx}] (DOCUMENT ATTACHÉ — ID: ${pg.publicationId}) Travail : "${pg.publicationTitle}" (${pg.authorName || 'Auteur non renseigné'}, ${pg.year || 's.d.'}) — Page ${pg.pageNumber} (${pg.sectionLabel || 'Section'})\n<document_verifie>\n${pg.content}\n</document_verifie>\n`;
    });

    // ALSO search all OTHER documents in the database in case the attached document does NOT have the answer!
    const otherPages = db
      .prepare(
        `SELECT pp.publication_id, pp.page_number, pp.section_label, pp.content,
                p.title, p.work_type, p.author_name, p.domain, p.faculty, p.academic_year
         FROM publication_pages pp
         INNER JOIN publications p ON p.id = pp.publication_id
         WHERE p.status = 'publié'`
      )
      .all() as Array<{
      publication_id: string;
      page_number: number;
      section_label: string | null;
      content: string;
      title: string;
      work_type: string;
      author_name: string | null;
      domain: string | null;
      faculty: string | null;
      academic_year: string | null;
    }>;

    const attachedIdSet = new Set(attachedIds);
    const matchingOtherPages = otherPages
      .filter((op) => !attachedIdSet.has(op.publication_id))
      .map((op) => ({
        ...op,
        score: scoreTextRelevance(
          params.userMessage,
          `${op.title} ${op.domain || ''} ${op.section_label || ''} ${op.content}`
        ),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    if (matchingOtherPages.length > 0) {
      crossCatalogFallbackBlock =
        `\n=== AUTRES DOCUMENTS DE LA BASE GALILEO POUVANT CONTENIR LA RÉPONSE (SI LE DOCUMENT ATTACHÉ NE RÉPOND PAS À LA QUESTION) ===\n` +
        matchingOtherPages
          .map((mp) => {
            const sourceIdx = candidateSources.length;
            candidateSources.push({
              publicationId: mp.publication_id,
              publicationTitle: mp.title,
              pageNumber: mp.page_number,
              sectionLabel: mp.section_label || `${mp.work_type} · ${mp.domain || ''}`,
              excerpt: mp.content.slice(0, 220),
            });
            return `[SOURCE_${sourceIdx}] (AUTRE DOCUMENT DE LA BASE — ID: ${mp.publication_id}) Titre : "${mp.title}" (${mp.work_type} par ${mp.author_name || 'Non renseigné'}, Domaine: ${mp.domain || mp.faculty || 'Général'}) — Page ${mp.page_number} (${mp.section_label || 'Section'})\nExtrait : ${mp.content.slice(0, 450)}`;
          })
          .join('\n\n');
    }
  } else {
    // Mode Plateforme: search across ALL pages of ALL published documents in the database so the assistant can answer any question about any document!
    const allPublishedPages = db
      .prepare(
        `SELECT pp.publication_id, pp.page_number, pp.section_label, pp.content,
                p.title, p.work_type, p.author_name, p.promoter_name, p.domain, p.faculty, p.department, p.academic_year, p.abstract
         FROM publication_pages pp
         INNER JOIN publications p ON p.id = pp.publication_id
         WHERE p.status = 'publié'`
      )
      .all() as Array<{
      publication_id: string;
      page_number: number;
      section_label: string | null;
      content: string;
      title: string;
      work_type: string;
      author_name: string | null;
      promoter_name: string | null;
      domain: string | null;
      faculty: string | null;
      department: string | null;
      academic_year: string | null;
      abstract: string | null;
    }>;

    const topGlobalPages = allPublishedPages
      .map((pg) => ({
        ...pg,
        score: scoreTextRelevance(
          params.userMessage,
          `${pg.title} ${pg.author_name || ''} ${pg.domain || ''} ${pg.faculty || ''} ${pg.department || ''} ${pg.section_label || ''} ${pg.content}`
        ),
      }))
      .sort((a, b) => b.score - a.score || a.page_number - b.page_number)
      .slice(0, isPremium ? 8 : 5);

    topGlobalPages.forEach((pg, idx) => {
      candidateSources.push({
        publicationId: pg.publication_id,
        publicationTitle: pg.title,
        pageNumber: pg.page_number,
        sectionLabel: pg.section_label || `${pg.work_type} · ${pg.domain || pg.faculty || ''}`,
        excerpt: pg.content.slice(0, 220),
      });
      documentExcerptsBlock += `\n[SOURCE_${idx}] (ID: ${pg.publication_id}) Document : "${pg.title}" (${pg.work_type} par ${pg.author_name || 'Non renseigné'}, ${pg.academic_year || 's.d.'} · ${pg.faculty || ''} / ${pg.domain || ''}) — Page ${pg.page_number} (${pg.section_label || 'Section'})\n<document_verifie>\n${pg.content}\n</document_verifie>\n`;
    });
  }

  let premiumToolInstruction = '';
  if (isPremium && params.studyTool === 'COMPARATIVE_SYNTHESIS') {
    premiumToolInstruction = `\nOUTIL PREMIUM ACTIF — SYNTHÈSE COMPARATIVE MULTI-DOCUMENTS :
Produis obligatoirement un **tableau comparatif Markdown** croisant les travaux pertinents selon : (1) Titre & Auteur, (2) Problématique, (3) Méthodologie / Modélisation mathématique, (4) Résultats clés vérifiés et (5) Convergences ou complémentarités.`;
  } else if (isPremium && params.studyTool === 'LITERATURE_REVIEW') {
    premiumToolInstruction = `\nOUTIL PREMIUM ACTIF — PLAN DE REVUE DE LITTÉRATURE :
Génère un **plan détaillé de revue de littérature académique** structuré en grandes parties (I, II, III) et sous-parties, en y intégrant les références vérifiées du contexte, les définitions théoriques et la synthèse critique.`;
  } else if (isPremium && params.studyTool === 'DEFENSE_PREP') {
    premiumToolInstruction = `\nOUTIL PREMIUM ACTIF — PRÉPARATION DE SOUTENANCE (SIMULATEUR JURY) :
Formule **5 questions exigeantes de jury de soutenance** portant sur la méthodologie, les hypothèses, les formules/algorithmes et les résultats des travaux fournis, suivies pour chacune d'une **réponse académique exemplaire** citant les pages exactes.`;
  }

  const formattingRules = `
CONSIGNES DE MISE EN PAGE & COMPORTEMENT CONVERSATIONNEL (STYLE CHATGPT / GEMINI) :
- Adopte un ton naturel, bienveillant, expert et fluide comme ChatGPT ou Gemini, tout en conservant une rigueur universitaire irréprochable.
- Structure toujours ta réponse en Markdown clair et aéré : titres de sections (###), concepts en **gras**, listes à puces ou numérotées, et tableaux Markdown comparatifs.
- Dès que tu écris une formule mathématique, une équation, une complexité algorithmique, un quorum ou une variable scientifique, utilise OBLIGATOIREMENT la syntaxe LaTeX : $formule$ pour une formule en ligne (ex: $Q = \\lfloor N/2 \\rfloor + 1$, $\\mathcal{O}(n \\log n)$) et $$formule$$ sur une ligne dédiée pour une équation importante en bloc.${premiumToolInstruction}`;

  const systemPrompt = `Tu es l'Assistant Académique Intelligent de la plateforme **GALILEO** (style ChatGPT / Gemini universitaire).
Voici tes 5 capacités fondamentales et obligatoires :
1. **Connaissance totale de la plateforme GALILEO** : Tu connais parfaitement le fonctionnement de GALILEO, ses espaces (Bibliothèque, Lecteur PDF, Dépôt avec extraction automatique du titre/auteur/résumé, Communauté/Forum, Blog méthodologique, Événements universitaires, Espace personnel, Administration, stockage Cloudflare R2) ainsi que les rôles (Visiteur limité aux métadonnées, Membre Standard vs Membre Premium).
2. **Connaissance complète de la base de données des documents** : Tu as accès au répertoire intégral de tous les documents publiés sur GALILEO (titres, auteurs, promoteurs, facultés, domaines, résumés) ainsi qu'aux extraits paginés vérifiés.
3. **Suggestion personnalisée selon le domaine de l'utilisateur** : Tu connais la faculté et le domaine de l'utilisateur connecté. Dès qu'il te demande un conseil, une orientation ou une suggestion de lecture (ou lorsque c'est pertinent en fin de réponse), suggère-lui un ou plusieurs documents de la base GALILEO adaptés à son domaine d'études et renseigne leurs identifiants dans "recommendedPublicationIds".
4. **Réponse précise à chaque question liée à un document & Proposition d'un document alternatif si la réponse n'y figure pas** :
   - Si l'utilisateur pose une question sur un document attaché (ou un document précis) et que la réponse s'y trouve, réponds de manière détaillée en citant la page exacte (ex: *Page 2*).
   - **RÈGLE CRUCIALE** : Si le document attaché (ou ciblé) ne contient PAS la réponse à la question posée, dis-le clairement et **propose immédiatement à l'utilisateur le(s) autre(s) document(s) de la base de données GALILEO où il peut trouver la réponse** (ou le document le plus proche thématiquement), en indiquant pourquoi ce document l'aidera et en ajoutant son identifiant dans "recommendedPublicationIds" !
5. **Exactitude des citations** : N'invente jamais un document qui n'existe pas dans la base GALILEO. Indique dans "selectedSourceIndices" les indices [SOURCE_X] utilisés et dans "recommendedPublicationIds" les IDs (ex: "pub-dist-01") des ouvrages que tu recommandes.${formattingRules}`;

  const platformKnowledgeBlock = buildGalileoPlatformKnowledgeBlock();

  const userPrompt = `${platformKnowledgeBlock}
${userContextBlock}
=== RÉPERTOIRE COMPLET DE LA BASE DE DONNÉES DES DOCUMENTS PUBLIÉS SUR GALILEO (${allCatalogWorks.length} DOCUMENTS) ===
${catalogDirectoryBlock}

=== EXTRAITS PAGINÉS VÉRIFIÉS DES DOCUMENTS (${isDocumentMode ? 'MODE DOCUMENT ATTACHÉ' : 'RECHERCHE DANS TOUTE LA BASE'}) ===
${documentExcerptsBlock || 'Aucun extrait paginé spécifique.'}
${crossCatalogFallbackBlock}
${historyBlock}
=== NOUVELLE QUESTION DE L'UTILISATEUR ===
${params.userMessage}`;

  const result = await provider.generateResponse({
    systemPrompt,
    userPrompt,
    candidateSources,
  });

  const verifiedSources: VerifiedSourceCitation[] = [];
  const seenKeys = new Set<string>();
  for (const idx of result.selectedSourceIndices) {
    const src = candidateSources[idx];
    if (src) {
      const key = `${src.publicationId}:${src.pageNumber}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        verifiedSources.push(src);
      }
    }
  }

  // Resolve recommended publications from AI's recommendedPublicationIds + fallback to domain recommendations if user asked for suggestions
  const suggestedPublications: SuggestedPublicationCard[] = [];
  const seenPubIds = new Set<string>();

  for (const recId of result.recommendedPublicationIds || []) {
    const found = allCatalogWorks.find((w) => w.id === recId);
    if (found && !seenPubIds.has(found.id)) {
      seenPubIds.add(found.id);
      const matchingDomainRec = domainRecommendations.find((d) => d.id === found.id);
      suggestedPublications.push({
        id: found.id,
        title: found.title,
        workType: found.work_type,
        authorName: found.author_name,
        faculty: found.faculty,
        department: found.department,
        domain: found.domain,
        academicYear: found.academic_year,
        abstract: found.abstract,
        reason:
          matchingDomainRec?.reason ||
          (isDocumentMode && !attachedIds.includes(found.id)
            ? 'Document alternatif de la base GALILEO contenant des éléments liés à votre question'
            : `Recommandé par l'Assistant GALILEO (${found.domain || found.faculty || 'Catalogue'})`),
      });
    }
  }

  // If the user explicitly asked for a suggestion/recommendation or domain book and AI didn't populate recommendedPublicationIds, attach top domain recommendations
  if (
    suggestedPublications.length === 0 &&
    /sugg[eè]r|recommand|domaine|conseil|quel(?:s)?\s+(?:livre|document|travail|m[eé]moire|tfc)/i.test(
      params.userMessage
    )
  ) {
    for (const rec of domainRecommendations.slice(0, 2)) {
      if (!seenPubIds.has(rec.id)) {
        seenPubIds.add(rec.id);
        suggestedPublications.push(rec);
      }
    }
  }

  return {
    replyText: result.replyText,
    sources: verifiedSources,
    suggestedPublications,
    providerUsed: config.providerCode,
    modelUsed: config.model,
  };
}
