# D4 — recherche et performance, implémentation locale
Lot réalisé en copie isolée `worklots/d4`, sans Git/PR/déploiement ni appel externe. Voir PLAN_MESURE.md. L'agent principal doit intégrer avec les correctifs M1, P4–P7 et D2–D3 avant validation finale.

## Changements
- `src/server/catalogSearch.ts` (nouveau) : recherche FTS5 SQLite locale, unicode61 remove_diacritics 2, préfixes, poids BM25 (titre/auteur prioritaires), opérateurs neutralisés par tokenisation/paramètres liés. Deux indexes external content (publications et pages) synchronisés avec les lignes canoniques par triggers insert/update/delete; reconstruits une seule fois sur DB historique. SELECT final limite aux documents publiés, exclut pages synthétiques et vides dans récupération IA. Aucun service ou dépendance supplémentaire.
- `src/server/db.ts` : import/initCatalogSearch après migration/seeds, idempotent. L'environnement SQLite de cette livraison supporte FTS5 (test réel).
- `server.ts` : route GET /api/v1/publications délègue au nouveau moteur. Contrat historique sans `limit` ni `page`: {items,total}; nouveaux params optionnels `limit=24&page=N`: {items,total,limit,page,pages}. Limite bornée 1–100, page ajustée si dépassement. Tri title/oldest/recent explicite préservé; défaut par pertinence quand recherche, par date sinon. Recherche par mots combinés (AND, préfixe et accents insensibles), pas sous-chaîne au milieu d'un mot. page_count via MAX(page_number) sur données historiques lacunaires.
- `src/services/api.ts`, `src/components/LibraryAndReaderViews.tsx` : paramètres de pagination/total typés, 24 notices par écran, lien URL page=N, contrôles précédent/suivant, retour à p1 sur nouveaux critères, page hors limites ajustée; filtre/tri/recherche préservés dans URL D1. UX mobile et retour catalogue à revalider par Playwright. Modification uniquement des premières sections catalogue, ne pas écraser lecteur D2/P7.
- `src/server/aiProvider.ts` : shortlist notices via FTS OR + sélection des pièces jointes/pages citées/recommandations et 6 récentes. 40 notices max, résumé 500 caractères, métadonnées bornées; seul ensemble réellement transmis valide les recommandations du modèle. Recherche sur toutes pages publiées via shortlist de 48 pages textuelles + max 36 pages de notices pertinentes (au lieu de matérialisation intégrale de corpus), puis sélection existante 5/8 pages globales, 4/10 jointes (balayage des pièces jointes uniquement) et 3 alternatives. Extraits max 3000 caractères ou 450 alternative, fenêtre près terme pertinent; conserver numéro physique, contexte non fiable et format de citations. Contexte annonce honnêtement sélection, pas lecture intégrale. Recommandations réutilisent déjà catalogue chargé pour éviter deuxième requête. Le serveur conserve map de toutes métadonnées publiées pour validation et fonctions de recommandations. Prompt R2/UIs D2 à fusionner, ne pas réintroduire promesse de « tout lu ».
- `src/App.tsx` : imports lazy React des vues bibliothèque, assistant, communauté, administration, profil ; fallback Suspense, modal d'ajout chargé uniquement quand ouvert. Accueil/navigation restent immédiats. Garder changements de navigation/auth des autres lots.
- `src/components/AssistantView.tsx` : 3 libellés seulement (catalogue complet indexé, extraits sélectionnés), sans changement logique UI. Fusionner avec D2.
- `tests/d4.test.ts`, `tests/d4-benchmark.ts` : fixtures locales, fetch intercepté, temporaires supprimés. Aucun npm script modifié; commandes ci-dessous.

## Résultats mesurés (dans cette copie, avant intégration)
Même environnement local. Corpus synthétique injecté : 2 000 notices + 8 000 pages, plus fixtures semées. Bench moyenne 10 itérations par q, taille JSON UTF-8 non compressée. Une seule requête structurée simulée côté IA. Valeurs finales dans benchmark-avant/apres.jsonl et logs build.

| Mesure | Avant | Après |
|---|---:|---:|
| Recherche « reseaux quasar » : résultats total / octets / délai moyen | 0 / 22 / 1.22 ms | 1 / 1263 / 0.79 ms |
| Recherche « quasar » : résultats total / octets / délai moyen | 1 / 1233 / 1.05 ms | 1 / 1263 / 0.47 ms |
| Recherche « notice » : résultats total / octets / délai moyen | 1999 / 2408598 / 9.96 ms | 1999 / 28979 / 3.29 ms |
| Recherche « algorithme réseaux » : résultats total / octets / délai moyen | 0 / 22 / 2.01 ms | 1 / 1263 / 0.37 ms |
| Assistant entrée caractères | 1757449 | 27189 (−98.45 %) |
| Assistant entrée octets | 1851734 | 28196 |
| Assistant latence préparation + réponse mock | 318.2 ms | 40.7 ms |
| Source fixture attendue | d4-bench-1999 p3 | d4-bench-1999 p3 |
| JS initial build (gzip) | 909,28 kB (255,89) | 277,57 kB (83,85) |
| CSS initial build (gzip) | 74,36 kB (16,57) | 44,67 kB (8,58) |

Chunk assistant seul après : 492,66 kB, chargé à l'ouverture; les autres espaces ont leurs chunks séparés. Le corpus synthétique large démontre une réduction de transfert de la page catalogue et de longueur du prompt; il ne prouve pas une baisse exacte de tokens payants. Analyse réelle API non effectuée (consigne).

## Tests réalisés dans copie (à rejouer après fusion)
- `npm run lint` : réussi.
- `npm run build` : réussi.
- `npm run test:m1` : 8/8 réussi.
- `node --import tsx --test tests/d4.test.ts` : 4/4 réussi (multi-termes et accents/filtres, statut non publié et page physique lacunaire, pagination sans doublons et borne, synchronisation triggers après correction/suppression et init idempotente, mock assistant avec preuve p3 conservée et document privé exclu).
- `node --import tsx tests/d4-benchmark.ts` : réussi (preuves JSONL).
- Playwright mobile/offline après fusion : réservé testeur indépendant. Tests API payants non exécutés. Mesures mémoire CPU de production, corpus académique réel et dépenses de tokens non exécutées/ne pas extrapoler.
- Reste explicitement : ancien contrat non paginé conserve la possibilité de demander toutes notices (accueil et sélecteur assistant existants), mais bibliothèque interactive paginée ; préparation des recommandations de domaine charge toujours les métadonnées publiées, jamais tout le texte paginé global. Passage centré sur terme est heuristique, ne garantit pas le rappel de toutes preuves; règles d'absence de preuve M1 à préserver. Saisie des messages et contexte plateforme ont leurs limites propres dans lot M1. FTS5 augmente stockage d'index et coût d'écriture, bénéfice relevé en lecture; sauvegarde DB réelle avant migration production (aucune effectuée ici).
- Diff de fichiers précis D4 ci-dessus. Aucune modification de secrets/données réelles.

Fin de mission — STOP. Modèle suivant : contrôle indépendant intégration par testeur (Terra).
