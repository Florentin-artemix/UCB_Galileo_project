# Galileo — prompts séquentiels après M1
Version du 7 décembre 2026. **Ne pas exécuter tous ces prompts d'un coup.** M1 restaure Galileo D1 et migre l'assistant et l'enrichissement PDF vers GPT-6 Luna. Il ne livre pas les lots P4–P7 ou D2–D4. Sélectionner le modèle dans Codex/Antigravity avant chaque envoi. Aucun appel payant parallèle ni réaudit intégral par défaut.

## Protocole commun à joindre à chaque prompt (déjà inscrit dans AGENTS.md du ZIP)

Lis AGENTS.md, REPRISE.md, les rapports du dernier lot et les seuls fichiers nécessaires à ta tâche. Réutilise le dossier de communication de Florentin s'il est disponible ; dans cet export, REPRISE.md est le registre de passation et output/<lot>/ contient les rapports. Conserve les preuves précédentes. Identifie modèle, raisonnement, rôle, lot, commit/diff le cas échéant. N'écrase pas les travaux locaux et ne déploie pas. Ne modifie ni les droits ni les données de production. Ne réinstalle pas les skills déjà présents : lis ceux utiles. Utilise une base temporaire et des fixtures isolées. Aucun secret dans les logs ou dans Git.

L'agent développeur ne doit pas exécuter le travail de l'agent de test ni anticiper le lot suivant. Il livre code, fichiers modifiés, décisions, preuves disponibles, scénarios à tester et problèmes restants dans output/<lot>/IMPLEMENTATION.md, actualise REPRISE.md, désigne le modèle suivant et **s'arrête**. L'utilisateur lance manuellement le contrôleur. L'agent contrôleur ne modifie pas le produit ; il livre output/<lot>/VALIDATION.md avec résultats réussis/échoués/non exécutés et captures si possibles, actualise REPRISE.md et **s'arrête**. En cas d'échec, Sol reprend uniquement les défauts signalés ; le contrôleur rejoue les scénarios. N'avance pas tant que le lot n'est pas validé par Florentin et Cousin. Pas de test facturé sans clé configurée et autorisation de l'utilisateur.

Les prompts ci-dessous utilisent ce protocole commun. Les alternatives Gemini sont pour Antigravity, pas le moteur de Galileo : l'application reste sur OpenAI GPT-6 Luna.

---

## 0 — Contrôle local minimal M1 (avant P4)

**Modèle : GPT-6.1 Terra · Medium · Codex · agent de test, lecture seule.**
Alternative : Gemini 4 Hydrogen Medium avec navigateur, si disponible. Skills : playwright et frontend-design.

> Tu reprends Galileo-M1 fourni par Cousin. Lis REPRISE.md puis output/m1/BILAN.md et VERIFICATION_INDEPENDANTE.md. Le code M1 est déjà livré, compilé et contrôlé indépendamment ; ne le réimplémente pas. Respecte AGENTS.md et le protocole de transmission. Sur DATA_DIR temporaire et DEMO_MODE=false, lance la vraie application Express. Ne recommence pas l'audit indépendant déjà consigné. Exécute npm ci si nécessaire, npm run test:m1 et un démarrage local ; contrôle rapidement l'accueil et l'écran admin IA, modèle gpt-6-luna et clé configurée ou non. Ne rejoue les scénarios visuels documentés que si un écart apparaît dans cet environnement. Si Florentin a renseigné OPENAI_API_KEY et autorise le coût, teste une seule génération réelle minimale en gpt-6-luna (une réponse simple structurée) ; sinon note NON EXÉCUTÉ. Ne modifie aucune source ; rédige output/m1/VALIDATION_LOCALE.md, actualise REPRISE.md, et arrête-toi. Si conforme, prochain lot P4 par Sol ; sinon transmet uniquement les défauts à Sol.

### Correctif M1 conditionnel — GPT-6.2 Sol · Medium

> Lis uniquement le rapport M1 de Terra et les fichiers concernés. Corrige les défauts reproduits, sans réimplémenter la migration ni toucher D1, et sans consommer de crédit Gemini. Transmets le diff, la raison et les contrôles à rejouer dans output/m1/CORRECTIF.md. Actualise REPRISE.md et arrête-toi. Le contrôleur Terra reprend ensuite. En cas de blocage critique serveur/sécurité, demande une revue GPT-6.2 Astra High ciblée, sans refonte.

---

## 1 — P4 : sécurisation et quotas de la voix

**Modèle : GPT-6.2 Sol · Medium · Codex.** Alternative : Gemini 4 Hydrogen Medium si accès au même dépôt. Risques complexes de concurrence/quota : Astra High seulement si blocage.

> Précondition M1 validé. Préserve D1, M1 et Deepgram. Les routes POST /api/v1/voice/speak et /voice/token acceptent actuellement potentiellement les anonymes. Exige l'authentification (401 anonyme) et un compte actif ; conserve les permissions. Ajoute une migration SQLite idempotente voice_usage pour comptabiliser les caractères réellement envoyés à la synthèse, après normalisation, par utilisateur et jour ; ne facture pas un HIT cache, borne les appels concurrents, compte les segments facturables même en cas d'échec partiel, sans stocker le texte. Applique les plafonds 20 000 caractères/jour STANDARD et 200 000 PREMIUM, message clair de quota, poids exact de l'audio affiché et repli optionnel vers SpeechSynthesis du téléphone hors ligne si voix locale disponible, sans prétendre qu'un service distant fonctionne hors ligne. Conserve la dictée, cache et UI. N'ajoute pas de nouveau fournisseur. Prépare scénarios : 401, 403 compte inactif, quota, cache sans débit, concurrence, poids, hors ligne, dictée. Respecte le protocole ; rapport output/p4/IMPLEMENTATION.md, REPRISE.md, stop ; Terra valide via le prompt contrôle générique. Deepgram réel seulement après autorisation.

## 2 — P5 : validation des dépôts V2

**Modèle : GPT-6.2 Sol · Medium · Codex.** Alternative : Gemini 4 Hydrogen Medium.

> Précondition P4 validé. Lis uniquement dépôt, modération, permissions et schéma concernés. Ajoute statut « corrections demandées » et motif obligatoire, notification à l'auteur, resoumission du même dossier avec le fichier corrigé, historique de décision, et badge explicite « PDF probablement scanné » lorsque extraction textuelle insuffisante. Ne fais pas d'OCR complet. Préserve extraction M1, permissions et visibilité : jamais de publication par simple resoumission. Migration additive, conservation des identifiants ; vérifie le stockage local/R2, erreurs et droits propriétaire/modérateur/admin. Ne confonds pas un PDF scanné probable avec une certitude. Prépare scénarios motif obligatoire, notification, remplacement autorisé/refusé, statut, badge et retour D1. Rapport output/p5/IMPLEMENTATION.md, REPRISE.md, stop. Terra valide.

## 3 — P6 : lecture PDF par morceaux

**Modèle : GPT-6.2 Sol · Medium · Codex.** Astra High uniquement si architecture de stockage ou règles Range bloquantes.

> Précondition P5 validé. Analyse seulement routes PDF, storageProvider et lecteur. Implémente HTTP Range pour les PDF autorisés en local et R2 : réponse 206 avec Content-Range, Accept-Ranges, longueur exacte, 416 en cas de plage invalide, 200 pour lecture entière sans Range ; gère plages ouvertes et suffixes, sans charger le PDF complet pour une petite plage lorsque stockage le permet. Préserve authentification, droits, URL, lien profond, téléchargements et progression ; ne rends jamais les PDF privés publics. Tests de taille/bytes et permissions, latence/poids mesurés, réseau limité. Aucun changement de design. Rapport output/p6/IMPLEMENTATION.md, REPRISE.md, stop ; Terra valide l'API et le lecteur.

## 4 — P7 : PWA et documents hors ligne

**Modèle : GPT-6.2 Sol · Medium · Codex.** Astra High uniquement pour audit sécurité du cache si nécessaire.

> Précondition P6 validé. Ajoute PWA installable, service worker et parcours explicite d'enregistrement de documents autorisés hors ligne, indiquant le poids réel du fichier. Page « Mes documents hors-ligne » avec lecture/suppression manuelle, états quota stockage et échec. Pas de synchronisation automatique, pas de mise en cache des secrets ou des réponses IA, pas d'accès hors ligne pour un autre compte : cloisonne et purge les données privées lors de la déconnexion, protège les droits existants ; signale les limitations liées à la révocation hors connexion. Ne prétends pas que l'IA ou la voix distante fonctionnent hors ligne. Préserve l'identité D1. Tests installation, mode avion, stockage réel, déconnexion/changement de compte, lecture et suppression. Rapport output/p7/IMPLEMENTATION.md, REPRISE.md, stop ; Terra valide.

---

## 5 — D2.1 : audit expérientiel lecteur / assistant

**Modèle : GPT-6.1 Terra · Medium · Codex, lecture seule.** Skills : playwright, frontend-design.

> Précondition P4–P7 validés ou écarts explicitement arbitrés par Florentin. D2 a pour objectif l'expérience d'étude : lecteur, progression, zoom, assistant, citations, en s'inspirant de Zotero et NotebookLM sans copier leurs interfaces. Consulte les preuves D1/M1 et les rapports techniques. Observe les vrais parcours sur 390 px et ordinateur : lecture paginée/original, zoom, saut de page, reprise/progression, attacher un document, question, citation et retour à la page exacte. Mesure les écarts de contraste, cibles tactiles, accessibilité clavier, états chargement/erreur, traçabilité des sources. Ne fais pas de refonte, ne génère pas de nouvelles fonctions, n'appelle pas d'IA réelle sans autorisation. Classe les défauts reproduits (bloquant/important/mineur), propose critères vérifiables et fichiers concernés. Rapport output/d2/AUDIT_TERRA.md, REPRISE.md, stop ; Sol reprend.

## 6 — D2.2 : amélioration de l'expérience d'étude

**Modèle : GPT-6.2 Sol · Medium · Codex.** Alternative Gemini 4 Hydrogen Medium pour changements UI limités. Astra High exclusivement en cas de risque de conception de citations/permissions.

> Précondition audit D2.1 livré. Corrige uniquement les défauts D2 confirmés. Préserve le lecteur paginé et PDF original, les liens profonds et reprise de page, l'historique et les quotas Standard/Premium. Améliore zoom, progression et commandes, retour du lecteur à la fiche/catalogue et continuité avec l'assistant. Rends les citations réellement traçables (titre, page exacte, extrait accessible, navigation), distingue citation vérifiée et suggestion documentaire, éléments soutenus par une source et connaissances générales. Ne transforme pas une recommandation en citation. Préserve la bibliothèque et le design mobile-first : #0F2442, #1F5294, Fraunces, Plus Jakarta Sans, WCAG AA, cibles 44×44 px. Ne refais pas le RAG ni le moteur de recherche, n'ajoute pas de nouvelles prestations IA. Consigne scénarios et rapport output/d2/IMPLEMENTATION.md, REPRISE.md, stop. Terra rejoue les mêmes scénarios du rapport d'audit.

## 7 — D3 : espace personnel

**Modèle : GPT-6.2 Sol · Medium · Codex**, avec audit visuel préalable Terra si nécessaire. Alternative Gemini 4 Hydrogen Medium.

> Précondition D2 validé. Évalue les écrans existants tableau de bord, favoris, reprise de lecture, dépôt et modération à partir des rapports. Améliore hiérarchie et continuité des parcours d'étude, états vides, accès à la page lue, suivi de dépôt (P5) et actions autorisées. Rends les tâches principales visibles et optimisées smartphone ; ne crée pas de doublon des fonctionnalités et ne change pas les permissions. Réutilise l'identité D1 et les composants existants. Prépare tests par rôle et parcours. Rapport output/d3/IMPLEMENTATION.md, REPRISE.md, stop ; Terra valide.

## 8 — D4.1 : mesures et plan performance/recherche avancée

**Modèle : GPT-6.2 Astra · Medium · Codex**, ou Sol Medium si problèmes bien localisés. Lecture seule, pas de refonte.

> Précondition D3 validé. Mesure avant d'optimiser : transferts réels, requêtes catalogue, mémoire, bundle, recherche SQLite, croissance du contexte IA, appels/token logs M1 (données anonymisées), comportement mobile/réseau limité. Identifie changements à bénéfice mesurable pour pagination, transferts, indexation/recherche et sélection de contexte IA. N'ajoute pas de base vectorielle ou API payante par défaut. Propose une séquence limitée, seuils et tests comparables avant/après. Rapport output/d4/PLAN_MESURE.md, REPRISE.md, stop.

## 9 — D4.2 : implémentation ciblée

**Modèle : GPT-6.2 Sol · Medium · Codex.** Hydrogen Medium pour sous-lots simples.

> Précondition plan D4.1 accepté. Implémente uniquement les optimisations priorisées et mesurables. Préserve recherche sur tout le catalogue, filtres/tri/liens, permissions et citations exactes. En cas de sélection de contexte IA, compare la qualité académique avant/après sur corpus représentatif, borne passages et historique, exploite les journaux M1 et ne communique pas de données personnelles inutiles. Maintiens P6/P7. Rapport output/d4/IMPLEMENTATION.md et REPRISE.md, stop. Terra valide l'UX et Luna peut exécuter mesures répétitives sous contrôle. Astra ne revient que pour arbitrer les défauts critiques.

---

## Contrôle générique à réutiliser après CHAQUE lot P4 à D4

**Modèle : GPT-6.1 Terra · Medium si navigateur ; GPT-6 Luna · Low pour lint/build/tests déterministes uniquement.** Utilise un seul modèle si suffisant.

> Tu es contrôleur indépendant du lot indiqué par REPRISE.md. Lis uniquement le rapport d'implémentation, les scénarios et les fichiers concernés. N'applique aucun correctif. Exécute les tests du lot avec fixtures isolées (lint/build, test:m1 si disponible, tests spécifiques, Playwright mobile/desktop si pertinent). Mesure les résultats annoncés ; vérifie les parcours D1/M1 concernés et les permissions. Ne confonds jamais HTTP 200 avec validation visuelle. Ne rends pas un test non exécuté comme réussi. Si navigateur, API ou environnement absent, note le blocage précis. Aucun appel API facturé sauf autorisation. Rédige output/<lot>/VALIDATION.md, actualise REPRISE.md avec verdict et modèle suivant, puis STOP. Si échec, demande un correctif Sol borné aux défauts prouvés ; pas de lancement automatique du lot suivant.

### Correction ciblée générique — GPT-6.2 Sol · Medium (Luna Low si texte/CSS simple)

> Lis le rapport de validation du lot ciblé. Corrige uniquement les défauts reproduits et documentés ; préserve le reste. Liste les modifications, effets et tests à rejouer ; actualise le dossier de communication et REPRISE.md. Arrête-toi et laisse le contrôleur indépendant valider. Aucune extension du lot.

## Limites et préparation de production

P0–P3 historiques : ne pas les réimplémenter, mais le contrôle de production doit notamment vérifier et neutraliser les comptes fixtures publics même lorsque DEMO_MODE=false. Ne pas publier un serveur avec secrets par défaut, comptes de test ou données non autorisées. Aucun OCR complet, multi-établissements, OAI-PMH ou refonte générale dans ces lots. Après chaque validation, sauvegarde le ZIP de référence et le diff/commit Git si disponible.
