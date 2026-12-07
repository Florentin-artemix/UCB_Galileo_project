# Galileo M1 — bilan de reprise (7 décembre 2026)

## Origine

Les deux archives fournies ont été comparées. L'export AI Studio dupliquait D1 dans Galileo-D1/ et créait à la racine une app vide (App.tsx 8 lignes, db.ts 0 octet, aucun serveur Express). La copie D1 était identique à la référence, hormis l'absence du Dockerfile. M1 utilise D1 complète comme racine unique, Dockerfile compris ; seules les deux sources IA récupérables de l'export sont reprises et intégrées.

## Réalisation

- Adaptateur OpenAI Responses (gpt-6-luna par défaut), JSON Schema strict, validation de réponses, refus, statuts incomplets, erreurs et délai global, une nouvelle tentative maximum pour erreurs transitoires. Aucune nouvelle tentative sur quota épuisé/401. Endpoint officiel imposé, redirections refusées.
- Configuration SQLite initiale et migration idempotente des configurations Gemini (ancienne clé effacée), table ai_usage_logs et compteurs administrateur. Secret serveur OpenAI prioritaire ; ancienne clé non recyclée au changement de fournisseur. Anthropic sur endpoint officiel ; CUSTOM limité à l'URL approuvée par l'opérateur du serveur.
- Extraction PDF OpenAI, schéma de métadonnées validé, repli local si aucune clé ou erreur.
- Interface d'administration et badge assistant dynamiques ; aucun libellé Gemini opérationnel. Aucune refonte de D1. Correction du défaut historique d'identifiant de conversation de démonstration imposé à tous les comptes : initialisation et remise à zéro lors du changement de compte, sélection limitée aux conversations disponibles.
- Retrait de @google/genai du package et du lockfile ; metadata/config/README actualisés. Scripts Node --import tsx compatibles avec les environnements qui bloquent les IPC de la CLI tsx. Retrait du bun.lock vide de D1. Le build copie les trois images D1 référencées par URL dans dist/src/assets et utilise import.meta.dirname pour la configuration Vite.
- Tests automatiques sans réseau avec base temporaire, nouveau test:m1. Aucune clé réelle, aucune facturation.

## Fichiers modifiés

src/server/aiProvider.ts, src/server/pdfExtractor.ts, src/server/db.ts, server.ts, src/App.tsx, src/components/AssistantView.tsx, src/components/DashboardAndAdminViews.tsx, src/components/NavbarAndMobileNav.tsx, src/services/api.ts, src/types/galileo.ts, package.json, package-lock.json, .env.example, .gitignore, metadata.json, vite.config.ts, README.md, AGENTS.md et REPRISE.md. Nouveau tests/m1.test.ts et output/m1/. index.css, accueil, catalogue, lecteur, communauté, voix, stockage et autres zones de D1 sont identiques à la référence.

## Tests exécutés par le développeur

- npm run lint : réussi.
- npm run build : réussi, JS 909,28 kB brut / 255,89 kB gzip. Seul avertissement Vite restant : chunk > 500 kB. Pas d'optimisation D4 anticipée.
- npm run test:m1 : 8 tests/groupes réussis (migration/absence de perte des utilisateurs, clé/priorité/endpoint, réponse valide et télémétrie, refus/JSON invalide/incomplet, 401/quota/503, délai et connexion, clé manquante/endpoint interdit, citations et références inconnues, enrichissement et repli PDF). Toutes réponses fournisseurs simulées.
- npm ci --dry-run --ignore-scripts : réussi, lockfile cohérent.
- Contrôle indépendant sur serveur réel : voir VERIFICATION_INDEPENDANTE.md. Les comptes de test et données temporaires ne sont pas inclus dans le ZIP.
- Appels OpenAI réels : NON EXÉCUTÉS (clé utilisateur non fournie). Dès que l'utilisateur configure OPENAI_API_KEY, effectuer un test minimal autorisé.
- Voix Deepgram réelle, R2 réel : NON EXÉCUTÉS (hors M1 et absence de clés). Aucune prétention de validation.

## Limites

D1 préservé, mais l'ancien catalogue intégral est toujours envoyé à l'IA : optimisation à mesurer en D4, pas de refonte prématurée. P4–P7 et D2–D4 restent à réaliser. Comptes fixtures D1 : risque de production, ne pas publier cette version avec ces comptes ni les secrets par défaut. Les permissions serveur D1 n'ont pas été élargies. Les tests réels sur la plateforme AI Studio ne sont pas exécutés ; démarrage local Express validé. Le ZIP est une base de développement, pas une certification production.

## Reprise

Configurer OPENAI_API_KEY côté serveur, jamais dans le code. Voir README. Agent de contrôle local : Terra Medium ; ensuite P4 : Sol Medium, si M1 est accepté. Prompts et passations dans PROMPTS_SUITE.md.
