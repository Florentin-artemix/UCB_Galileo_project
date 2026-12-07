# Validation indépendante du choix de modèle Premium — navigateur local

## Méthode et environnement

- Contrôle indépendant du code, en lecture seule pour les sources ; scripts, journaux et captures limités à `output/premium/`.
- Skill Playwright local lu et prérequis npx vérifié. Wrapper CLI essayé en mode hors réseau ; indisponible car le paquet requis n'est pas en cache (ENOTCACHED). Exécution des scénarios Playwright Core avec Chromium déjà disponible, sous `/tmp/m1-browser/node_modules`. Navigation et interactions véritables sur serveur Express local.
- Base SQLite temporaire, comptes et documents fictifs. Requêtes OpenAI exclusivement interceptées par les preloads stricts : correspondance endpoint officiel, faux jeton, modèle réellement transmis, aucun fetch réseau externe possible ; les routes réseau du navigateur externes à localhost sont également bloquées.
- Aucune API payante, aucune installation supplémentaire, aucun Git/PR/déploiement.

## Contrôles du lot

| Scénario | Résultat |
|---|---|
| Standard : sélecteur absent, envoi sur Luna | PASS |
| Premium : 3 options et Luna sélectionné par défaut, mobile 390 × 844 ; contrôle et preuve visuelle du sélecteur à proximité du compositeur | PASS |
| Choix verrouillé pendant connexion de dictée simulée, puis réactivé au retour à idle après erreur du jeton vocal | PASS |
| Sol : requête réelle vers mock avec `gpt-6.2-sol`, réponse étiquetée, même conversation | PASS |
| Terra : requête réelle vers mock avec `gpt-6.1-terra`, réponse étiquetée, même conversation | PASS |
| Retour Luna, quota +1 par message, configuration globale inchangée | PASS |
| Après rechargement, retour à l'assistant et affichage des identités de modèles de chaque réponse, bureau 1280 × 840 | PASS |

Le test serveur simulé vérifie aussi que les messages sont stockés avec `model_used`. Le script vérifie le corps des requêtes navigateur, les réponses API, leur historique après rechargement et le rendu des étiquettes.
**7/7 réussis après la réception de la revue et correction du verrou lors de la dictée ainsi que du placement mobile.** L’erreur simulée du jeton vocal est attendue et ne déclenche aucun appel IA. Preuves : `resultats-premium-navigateur.json`, `serveur-premium-navigateur.log`, `test-navigateur-premium.log`, captures 01–05 (02b : dictée simulée). La capture 02 et la capture 03 ont été inspectées visuellement : choix visible près du compositeur, étiquettes Luna et Sol distinctes.

## Régressions vérifiées

Exécution d'une copie du scénario indépendant standard et recommandation précédemment validé, avec nouveaux artefacts dans `regression/`.

| Scénario | Résultat |
|---|---|
| Accueil : pagination à 3 et total exact | PASS |
| Catalogue filtré et retour depuis la fiche (URL, recherche, type et domaine) | PASS |
| Réponse simulée reconnaissant l'absence dans les extraits, sans citation | PASS |
| Citation d'un document fictif par le vrai pipeline serveur ; lien atteint la page 3 exacte | PASS |
| Recommandation : une conversation, document attaché avant l'appel IA, citation | PASS |

**5/5 réussis sur les sources finales ; aucun échec et aucune erreur JavaScript.** Preuves : `regression/resultats-navigateur.json`, `test-regressions.log`, captures dans `regression/`.

## Limites

- Qualité de génération réelle des trois modèles et accès API réel non exécutés (intentionnel, aucun appel payant).
- Parcours microphone et TTS avec périphérique physique non exécutés. Le test dictée simule un flux microphone vide et un jeton HTTP local en attente puis refusé ; il ne valide pas la transcription réelle. Tests de redirection historique lacunaire et hors-ligne déjà traités dans le lot précédent, non rejoués ici.
- Lint/build et tests backend pris en charge par les autres agents, hors de ce rapport.
- Le modèle Terra proposé correspond à l'identifiant `gpt-6.1-terra` ; le test prouve le routage de cet identifiant, pas la disponibilité réelle du modèle auprès de l'API.

## Rejeu

Depuis la racine : `node output/premium/test-navigateur-premium.mjs` puis `AUDIT_PORT=4429 node output/premium/test-regressions.mjs`. Après adaptation de deux assertions du harnais (préfixe documentaire volontaire et retour à l’assistant après rechargement de l’accueil), les tests ont été rejoués intégralement sur les sources corrigées.
