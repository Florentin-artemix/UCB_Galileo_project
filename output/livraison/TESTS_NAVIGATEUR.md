# Contrôle navigateur indépendant de livraison — M1
Date : 7 décembre 2026. Périmètre : catalogue, citation, absence documentaire. Agent de test en lecture seule des sources.

## Environnement
- Skill `.agents/skills/playwright/SKILL.md` lu. npx disponible ; wrapper sans bit exécutable, puis invocation bash limitée/arrêtée (pas de navigateur système utilisable lors du contrôle M1 précédent). Repli Chromium autonome + Playwright Core existants hors du projet.
- Chromium réel headless, viewport 390 × 844. Express réel avec Vite, vrai stockage SQLite temporaire sur DATA_DIR unique, supprimé après test. Fixtures fictives fournies par la base (Aline K., document de quatre pages « Introduction aux systèmes distribués »).
- DEMO_MODE désactivé, connexion fictive membre normale. Aucun secret ni donnée réelle modifié, Git/PR/déploiement non utilisés.
- Réponses OpenAI simulées **au niveau du fetch serveur**, pas du frontend ni de la route API de Galileo. Le preload bloque tout appel fetch qui n'est pas exactement l'endpoint attendu et renvoie une réponse structurée locale avec une fausse clé. Le navigateur bloque les requêtes hors localhost. Aucun appel payant.

## Résultats observés
| Vérification | Statut | Preuve |
|---|---|---|
| Recherche « distribu », type TFC, domaine Informatique ; ouvrir fiche puis Retour à la bibliothèque | RÉUSSI | URL initiale/restaurée `/bibliotheque?q=distribu&type=TFC&domain=Informatique`, valeur de recherche et filtre domaine identiques, TFC aria-pressed=true. Captures 01 et 02. |
| Question fictive sans contenu correspondant (cristaux ZXQ-793) | RÉUSSI — simulation | Le serveur transmet les vrais extraits au mock, qui vérifie l'absence du terme dans le contexte documentaire, renvoie un texte explicite et une liste de citations vide. HTTP 201, message assistant sauvegardé sans sources, texte visible. Capture 03. |
| Citation d'un extrait fictif page 3 du document attaché | RÉUSSI — simulation | Le mock identifie l'indice de SOURCE correspondant réellement à la page 3 (Raft, Paxos et CAP) dans le contexte transmis. Réponse fournisseur structurée, source persistée réellement dans SQLite, publication pub-dist-sys/page_number 3, clic « Ouvrir p. 3 » puis URL `/doc/pub-dist-sys/lire?page=3`, texte chapitre 2 et indicateur « Page 3 sur 4 ». Captures 04 et 05. |
| Erreurs JavaScript navigateur | RÉUSSI | 0 événement pageerror, 1 requête externe navigateur bloquée. |
| Comportement réel du modèle OpenAI / reconnaissance autonome de l'absence | NON EXÉCUTÉ | Interdit par le périmètre (aucun appel payant). Les assertions démontrent seulement le pipeline documentaire et l'affichage avec une réponse simulée. |

Le premier passage des 3 scénarios a réussi sur le code initial. Il a révélé une insuffisance du prompt observé : la règle parlait d'absence de réponse dans le document ENTIER et pas uniquement les extraits sélectionnés. Signalée au développeur, qui a corrigé la formulation. Nouveau passage avec la version intermédiaire corrigée : 3/3 réussis ; second passage présente le bandeau « Limite documentaire : aucune source paginée vérifiée ne soutient cette réponse dans les extraits consultés » visible sur la capture 03, et le backend identifie la source de la capture 04 comme CITATION. Les validations finales devront être rejouées après intégration des autres lots.

## Reproduction
Le dossier contient `test-navigateur-local.mjs` et `mock-openai-local.mjs`. Ces fichiers sont des artefacts de test, **pas des fichiers de production**. Depuis la racine, après npm ci, avec les modules Playwright Core et @sparticuz/chromium installés hors projet dans /tmp/m1-browser/node_modules (ou définir BROWSER_DEPS) : 

    node output/livraison/test-navigateur-local.mjs

Le port par défaut est 4398 (AUDIT_PORT pour le changer). Les preuves sont les cinq captures, `resultats-navigateur.json` et `serveur-mock.log` (sans clé réelle). Aucun changement de source par le vérificateur.

## Suite
Une vérification sur la version intégrée finale est nécessaire. Ce rapport n'approuve pas une livraison complète tant que les autres contrôles demandés ne sont pas exécutés.

---

## Contrôle final après intégration P4–P7 / D2–D4

Les trois scénarios demandés ont été rejoués sur la version assemblée. En plus, `AUDIT_SPARSE=1` a supprimé exclusivement dans la base temporaire les extraits de pages 2 et 4, conservant les numéros 1 et 3 du PDF fictif. Le même pipeline de citation ouvre bien **la page 3**, non la première. Le saut arrière vers p. 2 montre « Aucun texte exploitable extrait pour cette page » ; le saut suivant retrouve le contenu de p. 3. Captures 05b et 06. Les deux passages sont **3/3 chacun**, sans aucune erreur JavaScript. Les JSON normal/lacunaire et les logs mock conservent la preuve des instructions transmises au fournisseur et des identifiants de sources.

Sur la version assemblée en build de production, le script additionnel `test-integration-lots.mjs` a exécuté **7/7 groupes** indépendants avec succès. Un dossier DATA_DIR temporaire neuf, de faux secrets d'exécution et trois comptes de test ordinaires (rôles clonés, identités example.invalid, is_demo=0), strictement locaux, ont été utilisés. Le refus de connexion au compte de démo en environnement production a été vérifié préalablement. Aucun appel API réel. Deepgram simulé par `mock-fournisseurs-integration.mjs`, toute autre requête fetch serveur externe bloquée. Cinq requêtes externes navigateur bloquées, zéro erreur JavaScript.

| Lot | Résultat et contrôles effectivement exécutés |
|---|---|
| P4 | **RÉUSSI** — anonyme 401 sur synthèse et jeton, compte inactif 403 ; réponse mock 8 octets, Content-Length et X-Voice-Bytes exacts, 31 caractères normalisés comptés ; MISS puis HIT sans nouvelle facturation, compteur local au plafond 20 000 puis 429 VOICE_DAILY_QUOTA_EXCEEDED ; jeton temporaire simulé 60 s. |
| P5 | **RÉUSSI** — dépôt PDF HTTP 201 en attente, visiteur interdit, demande corrections sans motif refusée 400, membre non autorisé 403, correction motivée visible en notification, approbation prématurée 409, resoumission autre utilisateur 403, resoumission propriétaire même ID/nouveau fichier réellement remplacé (octets comparés), état en attente et toujours non public, approbation publiée, accès public métadonnées seules, historique des décisions accessible à l'auteur et refusé à l'autre membre. |
| P6 | **RÉUSSI** — PDF intégral de référence %PDF-, trois plages HTTP (0–9, suffixe 10, ouverte 10–fin) comparées octet pour octet, 206, Content-Range/Length exacts ; hors plage 416 avec bytes */N ; HEAD 206 sans corps ; anonyme 401, document non publié appartenant à un autre membre 403. |
| P7 | **RÉUSSI** — navigateur production : enregistrer depuis vraie fiche, ouvrir Mes documents hors ligne, service worker actif, passer contexte hors réseau et recharger, Lire le PDF crée iframe blob: avec taille identique au serveur et signature %PDF-, déconnexion/suppression locale, connexion d'un autre compte ne retrouve aucun PDF ; vérifier que caches du service worker ne contiennent aucune route API ni URL avec token. Captures 09–12. |
| D2 | **RÉUSSI** — voir parcours normal et lacunaire ci-dessus, preuve page existante et absence de texte sur page extraite manquante. |
| D3 | **RÉUSSI** — enregistrer p. 3 de lecture, ouvrir Mon Espace, vérifier carte Continuer à étudier et « Dernière page lue : 3 », clic Reprendre restaure URL de p. 3 et lecteur correct. Captures 07–08. |
| D4 | **RÉUSSI** — requêtes « méthodologie » et « METHODOLOGIE » retournent IDs identiques ; limit=2&page=1 puis page=2, deux résultats distincts par page, total stable et métadonnées pagination cohérentes. |

**Écart transitoire de test** : le premier passage additionnel avait temporisé sur D3. Après ajout d'une attente du montage du catalogue puis du tableau de bord avant recherche de la carte, D3 isolé puis la suite complète ont passé. Aucun code fonctionnel n'a été changé pour ce point par l'agent de test.

**Non exécuté par ce contrôleur** : appels réels OpenAI, Deepgram, R2, mic/dictée/audio audible (simulé), navigateur physique/mode avion matériel, certification accessibilité WCAG exhaustive, comparaison de performance volumétrique et tous cas limites de chaque lot. Les tests unitaires/compilation et les rapports de lots complètent ce contrôle. La reconnaissance sémantique par GPT-6 Luna réel n'est pas certifiée par un mock.

### Scripts reproductibles
Après `npm ci` et `npm run build`, puis installation des dépendances de test externes à la racine du projet (p. ex. `npm install --prefix /tmp/m1-browser playwright-core @sparticuz/chromium`) :

    node output/livraison/test-navigateur-local.mjs
    AUDIT_SPARSE=1 node output/livraison/test-navigateur-local.mjs
    node output/livraison/test-integration-lots.mjs

Les scripts utilisent des ports localhost 4398 et 4399, configurables via AUDIT_PORT. Ils génèrent les rapports JSON et captures locales, suppriment leur base temporaire à l'issue et n'utilisent aucune clé réelle. L'ensemble des tests attendus par l'utilisateur pour cette vérification locale a été exécuté avec succès. Le verdict final du projet dépend du lint/build/tests et de la lecture du rapport de revue par l'agent principal.

## Revalidation après derniers correctifs de revue et optimisations

Dernier passage sur le code révisé et le build 15:12 (7 décembre). **17 groupes réussis sur 17**, 5/5 navigateur normal, 5/5 navigateur lacunaire, 7/7 intégration production. Zéro erreur JavaScript. Les chiffres précédents correspondent à la version intermédiaire et sont supplantés par ce résultat.

Deux scénarios supplémentaires ont été exécutés dans chacun des deux premiers passages :
- **Accueil allégé** : attente de la vraie réponse HTTP catalogue. Requête `/api/v1/publications?limit=3&page=1`, réponse de 3 éléments et total 6, bouton « Voir toute la bibliothèque (6) » affiché, toutes requêtes catalogue sur cette vue limitées à 3. Capture 00.
- **Interroger ce livre sans conversation active** : connexion d'un second membre fictif dans un contexte navigateur séparé, GET conversations = 0 avant le clic. Recommandation « Introduction aux systèmes distribués » (pub-dist-sys), clic « Interroger ce livre », POST create retourne une conversation avec ce seul document, POST messages retourne le même ID et mode document. GET conversations = exactement 1 après envoi. Le vrai prompt reçu par le mock contient le bloc MODE DOCUMENT ATTACHÉ et une SOURCE associée au titre/ID de la recommandation ; réponse avec citation de ce document répercutée et persistée. Captures 13/14, preuve du mock dans les JSON.

Le test P7 a aussi contrôlé le contenu effectif du cache du service worker du build final : exactement six URLs locales (`/assets/index-B7VzMbur.css`, `/assets/index-CUl7rp3Z.js`, deux icônes PNG, `/index.html`, `/manifest.webmanifest`) ; ni chunk AssistantView, ni API, ni token. Le parcours hors ligne et changement de compte reste réussi. Les scripts et JSON ont été actualisés. Aucun appel réel ni modification de source par le vérificateur. Annulation asynchrone du microphone non testée matériellement par ce contrôleur.
