# Galileo — version intégrée P4–P7 et D2–D4 + sélection IA Premium

Bibliothèque universitaire francophone : React/TypeScript + Express, SQLite, lecture et dépôt PDF, assistant académique. M1 restaure D1 et termine la migration du moteur IA ; la version intégrée poursuit les lots techniques P4–P7 et UX D2–D4. Gemini n’est plus appelé par l’application.

## Démarrage local

Node.js 22 ou 24, npm. Installez les dépendances avec `npm ci` (si votre npm impose une résolution de pairs incompatible : `npm ci --legacy-peer-deps`). Le fichier de verrouillage npm est fourni.

1. Copiez `.env.example` vers `.env` **local et non versionné**.
2. Définissez `OPENAI_API_KEY` dans le serveur ou son gestionnaire de secrets. La clé n’est jamais une variable VITE_. Pour Google AI Studio, ajoutez le secret serveur de ce nom ; le compte AI Studio conserve ses propres quotas de génération de code.
3. `npm run dev` lance Express et Vite, pas seulement Vite. Ouvrez http://localhost:3000.
4. Dans Administration → Paramètres IA, vérifiez le modèle `gpt-6-luna`, puis utilisez « Tester la connexion » une seule fois (appel réel facturé).
5. Sans clé OpenAI, la bibliothèque fonctionne ; les fonctions IA affichent une erreur de configuration, et l’extraction PDF reste locale.

## Configuration IA

- OpenAI est le fournisseur par défaut. `AI_MODEL_DEFAULT` initialise le modèle des bases nouvelles et des anciennes configurations Gemini ; le choix administrateur persiste ensuite. `OPENAI_API_KEY` prime sur une clé OpenAI stockée en base. L’API OpenAI est exclusivement `https://api.openai.com/v1/responses`.
- **Sélection Premium** : GPT-6 Luna par défaut (configurable par l’administrateur), GPT-6.2 Sol et GPT-6.1 Terra au choix avec un abonnement actif, pour les prochains messages. Le serveur valide le choix et les droits avant le débit d’un message. Le choix n’affecte ni les autres comptes ni le réglage global ; les réponses conservent le modèle retourné par le fournisseur. Chaque envoi compte dans le quota habituel (pas de relance automatique). Sol et Terra peuvent entraîner un coût API supérieur pour l’opérateur ; leur disponibilité réelle dépend de la clé et de l’accès API et reste à tester avec autorisation.
- Les configurations Gemini existantes sont migrées automatiquement et de façon idempotente vers OpenAI ; leurs anciennes clés ne sont pas réutilisées. Aucune suppression de données documentaires.
- `AI_TIMEOUT_SECONDS` (10–180 s, 60 par défaut) et `AI_MAX_OUTPUT_TOKENS` (3200 par défaut) bornent les appels OpenAI. Le raisonnement ordinaire est faible ; l’extraction PDF est limitée à 900 tokens sortants et les réponses standard à 2200 avant plafond global.
- Les statistiques sont persistées dans `ai_usage_logs` (tokens, latence, état, code d’erreur, aucune clé ni contenu de document).
- Autres adaptateurs préservés : Anthropic utilise son endpoint officiel ; CUSTOM nécessite une URL HTTPS exacte approuvée par l’opérateur dans `AI_CUSTOM_BASE_URL` et une clé distincte. Ne configurez qu’un service de confiance. Les redirections sont refusées. Gemini n’est pas proposé.
- Deepgram (voix) et Cloudflare R2 (stockage) restent indépendants.

## Tests et exploitation

```sh
npm run lint
npm run build
npm run test:local
```

Les tests locaux utilisent une base temporaire et des réponses simulées ; aucun appel payant. Le contrôle réel OpenAI requiert votre clé et une facturation API active. Les comptes fixtures sont refusés en production ; configurez un administrateur réel via une procédure d’exploitation autorisée avant toute publication.

`npm start` sert le build. En production, définissez des secrets JWT_SECRET et AI_ENCRYPTION_KEY robustes : le serveur refuse les valeurs par défaut. Ne changez pas une clé de chiffrement d’une base existante sans procédure de migration. Définissez DATA_DIR sur un volume persistant ; ne partagez ni ne versionnez le dossier de données, les PDF ou le fichier .env. Pour reprendre le développement, lisez AGENTS.md et REPRISE.md. Les résultats M1 historiques sont dans output/m1/ ; les nouveaux rapports dans output/livraison/ et output/p4/ à output/d4/.


## Fonctions livrées et limites

- **Recherche** : SQLite FTS5, recherche multi-mots et accents, pagination de 24 notices, filtres/tri dans l’URL ; aucun moteur payant. L’assistant reçoit une sélection bornée de notices/extraits, signale l’absence de preuve documentaire et distingue suggestions et citations.
- **Étude** : numéros de page physiques, pages blanches explicites, zoom, progression, saut de page, citations avec extrait et ouverture à la page ; espace personnel avec reprise de lecture, favoris et suivi des dépôts.
- **Dépôt** : corrections motivées, notification, resoumission du même dossier, historique, badge « probablement scanné » indicatif ; pas d’OCR.
- **Voix** : session active, quota caractères de synthèse standard/premium, cache, contrôle concurrence, poids réel ; voix française locale si disponible. Le jeton de dictée est réservé aux comptes actifs et limité en fréquence. La dictée distante consomme Internet.
- **PDF et PWA** : Range local/R2, enregistrement explicite hors ligne, accès borné à la session et purge au changement de compte/déconnexion. Le service worker est généré par npm run build et activé sur HTTPS ou localhost en mode production ; les droits ne peuvent pas être revérifiés hors connexion. Les PDF ne sont pas chiffrés au repos par l’application ; éviter un navigateur/appareil partagé.
- **Tests** : aucun appel payant n’est nécessaire pour reproduire les tests. Le dossier output/livraison contient scripts Playwright indépendants et preuves. Pour reproduire le benchmark fictif : node --import tsx tests/d4-benchmark.ts.
- **Avant production** : tests réels OpenAI (accès au modèle, facturation, qualité), Deepgram, R2, téléphone physique et installation PWA sous HTTPS à réaliser avec autorisation et clés valides. Pas de déploiement ni de validation d’une infrastructure réelle dans cette livraison.
