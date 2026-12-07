# M1 — vérification indépendante de non-régression D1

Contrôle indépendant, le 7 décembre 2026, sur l'application corrigée de M1; comparaison avec l'archive D1 de référence. Aucun appel OpenAI, Gemini ou Deepgram effectué; aucune clé API réelle utilisée. Données SQLite de test exclusivement dans un répertoire temporaire; `DEMO_MODE=false`. Aucun fichier source modifié par l'agent de contrôle.

## Exécution du serveur et API réelles

Le serveur démarre à l'adresse locale `127.0.0.1:4388` via `node --import tsx server.ts`. La commande CLI `npm run dev` a rencontré une limitation du bac à sable sur son socket IPC (`EPERM /tmp/tsx-1000/23.pipe`); le chargement direct du module tsx a contourné cette limitation d'environnement.

| Scénario | Verdict et preuve |
|---|---|
| Accueil HTTP | 200 |
| Configuration publique | 200 : `demoMode:false`, `aiProvider:OPENAI`, `aiModel:gpt-6-luna` |
| Santé serveur | 200, service UP, stockage local de secours |
| Catalogue filtré `q=distribu&domain=Informatique` | 200, un résultat : Introduction aux systèmes distribués (`pub-dist-sys`) |
| Fiche visiteur | 200, métadonnées seules, aucune page renvoyée |
| PDF visiteur | 401 |
| Connexion des comptes fixtures membre/admin | 200 pour les deux sur la base temporaire |
| Fiche membre | 200, quatre pages et accès non limité aux métadonnées |
| Paramètres IA visiteur/membre | 401/403 |
| Paramètres IA admin | 200, OPENAI, gpt-6-luna, URL officielle, état de clé non configurée, compteurs de consommation à zéro |
| Tentative de sélection Gemini | 400, INVALID_PROVIDER |
| Tentative de configuration d'un endpoint OpenAI non officiel | 400, INVALID_ENDPOINT_URL |
| Test de connexion en absence de clé | Réponse explicite `ok:false`; aucune génération |
| Liste des conversations membre | 200 |

Ces scénarios constituent des contrôles indépendants des routes serveur; le contrôle navigateur supplémentaire figure ci-dessous.

## Comparaison du code de l'interface

Comparaison binaire D1/M1 avant correction de l’anomalie de sélection de conversation : `src/App.tsx`, `src/index.css`, `HomeAndAboutViews.tsx`, `LibraryAndReaderViews.tsx`, `CommunityAndEventsViews.tsx` identiques. Les compositions, classes CSS, couleurs, polices, comportement de recherche et lecture de ces zones n'ont donc pas été réécrits. Dans les zones IA/administration, les différences inspectées concernent l'état du modèle, les libellés, la sélection du fournisseur, la gestion des erreurs et l'affichage de la consommation. Pas de refonte UI générale.

La duplication de hook signalée lors du premier contrôle a été retirée par le développeur dans la version finale.

## Contrôle navigateur (exécuté)

Le navigateur système était incomplet et le téléchargement Playwright initial bloqué. Une distribution Chromium autonome, installée hors du projet, a permis un contrôle réel via Playwright Core. Aucune dépendance du projet n'a été modifiée par cet audit.

Viewport 390 × 844, navigateur Chromium headless, données de test isolées, aucun appel à un modèle externe.

| Scénario interactif | Verdict |
|---|---|
| Accueil | Rendu correct : identité GALILEO, palette bleu nuit, turquoise, fond clair, typographie et navigation préservées. |
| Recherche depuis accueil (« distribu ») | Navigation vers /bibliotheque?q=distribu ; document Introduction aux systèmes distribués trouvé. |
| Ouverture de la fiche | Navigation vers /doc/pub-dist-sys ; informations de publication visibles et invitation à se connecter pour lire. |
| Connexion depuis la fiche (compte administrateur fixture) | Retour à la fiche et bouton Lire visible. |
| Assistant connecté | Interface affichée, suggestions, champ de saisie, quota. Retest après correction : message d’accès interdit absent. Aucune génération déclenchée. |
| Administration > IA (OPENAI) & Stockage | Écran affiché, modèle GPT-6 Luna/gpt-6-luna, fournisseurs autorisés (OpenAI, Anthropic, Custom), absence de Gemini, clé non configurée et compteurs à zéro. |
| Dimensions mobiles | Sur les cinq vues capturées, largeur du document égale à 390 px : aucun débordement horizontal. |
| Erreurs d'exécution JavaScript | Aucun événement pageerror observé durant le parcours. |

Captures nouvelles M1, produites par cet agent et inspectées visuellement :
- `audit-m1-accueil-390.png`
- `audit-m1-catalogue-390.png`
- `audit-m1-fiche-390.png`
- `audit-m1-assistant-390.png`
- `audit-m1-admin-390.png`

La vérification visuelle ciblée est favorable : structure, palette, identité et lisibilité des vues contrôlées préservées. Elle ne constitue pas un comparatif pixel par pixel de tous les écrans D1 ni un test des gestes, de restauration du scroll ou des autres parcours.

### Anomalie préexistante D1 repérée par le navigateur

En ouvrant l'Assistant sous le compte administrateur fixture, le message « Accès interdit : vous ne pouvez consulter que vos propres conversations » a été observé. D1 et M1 initialisent tous deux `activeConversationId` à `conv-demo-1` dans App.tsx ; les bases fixtures D1 et M1 attribuent cette conversation à `user-aline`. L'Assistant tente donc de charger une conversation qui n'appartient pas au compte administrateur. Le serveur refuse correctement cet accès (403) : c'est une anomalie de sélection initiale héritée, et non une fuite de données ni une régression de la migration IA. Une initialisation à null permettrait au mécanisme existant de sélectionner une conversation du compte courant. L'agent de contrôle a communiqué ce point au développeur. Celui-ci a initialisé et réinitialisé l'ID à null lors des changements de compte, et l'Assistant ne sélectionne désormais que les conversations présentes dans sa liste autorisée. Le parcours navigateur complet a été rejoué après correction : le message d'accès interdit a disparu, l'Assistant est affiché, aucun événement pageerror, aucune génération et aucun débordement horizontal. Les cinq captures ont été actualisées.

## Conclusion

**Validés indépendamment :** démarrage, API ciblées de D1, modèle OpenAI par défaut GPT-6 Luna, contrôle des fournisseurs, protections d'accès ciblées et parcours mobile accueil → recherche → fiche → connexion, rendu Assistant et administration IA. Contrôle visuel ciblé favorable, sans refonte visible. L'erreur héritée D1 de sélection initiale de conversation a été identifiée, corrigée par le développeur et le correctif confirmé au navigateur. Génération réelle et facturation OpenAI non testées indépendamment : elles nécessitent une clé officielle côté serveur et un test réel minimal.

Risque historique, hors migration M1 : les comptes fixtures créés par D1 (dont un compte administrateur) restent utilisables par login même si le raccourci DEMO_MODE est désactivé. Les fixtures ne doivent pas être déployées telles quelles en production. Le développeur a été averti.
