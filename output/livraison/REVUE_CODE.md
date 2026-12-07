# Relecture indépendante — contrôle local Galileo M1
Date : 7 décembre 2026. Agent : relecteur indépendant, lecture seule. Skill `code-review-and-quality` lu depuis `.agents/skills/`. Référence : Galileo D1 et M1 livré, documents `AGENTS.md`, `REPRISE.md`, `output/m1/`. Périmètre : défauts M1, navigation catalogue, citation paginée, distinction entre preuve et suggestion, réaction à l'absence d'extraits. Aucun Git/PR/déploiement, aucune API payante. Numéros de lignes **avant corrections**, susceptibles de varier ensuite.

## Écarts confirmés

### R1 — Bloquant pour la page exacte : pages vides dans un PDF
- `src/server/pdfExtractor.ts:170–182` rejette les pages de texte vide tout en conservant le numéro physique i+1.
- `src/components/LibraryAndReaderViews.tsx:1087–1093,1099–1108,1158–1159,1181,1249–1254` utilise le nombre de lignes extraites pour borner un numéro de page physique et affiche la première page si le numéro est absent.
- **Preuve réellement exécutée, hors projet** : PDF fictif ReportLab à 3 pages avec p2 blanche. `extractPagesFromPdfBuffer` retourne `[[1,"Page une fictive"],[3,"Page trois preuve unique"]]`; la garde lecteur pour p3 (3 > pages.length=2) donne 1. Une citation authentique de p3 aboutit à p1.
- **Remède** : conserver la numérotation physique et les éventuelles pages vides à l'extraction; lecteur borne sur le maximum du numéro physique (et non la longueur), affiche clairement absence de texte sur une page manquante sans présenter une autre page. Tester lien p3 sur PDF avec p2 vide, y compris données historiques lacunaires. Hérité D1. Correction requise par demande.

### R2 — Requis : formulation concernant une réponse absente des extraits
- `src/server/aiProvider.ts:1657–1660,1706,1721,1760` ne sélectionne que 4/10 pages du document joint et des extraits d'autres documents, jamais systématiquement l'intégralité.
- `src/server/aiProvider.ts:1496,1806–1809` demande pourtant de dire que le document ne contient pas la réponse puis de proposer un document où elle est présente. Cette instruction est trop catégorique pour un échantillon incomplet, y compris les suggestions seulement thématiques. Elle ne fixe pas explicitement la reconnaissance de l'absence de preuve dans les extraits consultés.
- `src/server/aiProvider.ts:1835–1850` garantit l'identité des sources, mais pas la validité sémantique du texte libre `result.replyText`.
- **Remède** : instructions prioritaires distinguant absence d'extrait probant, connaissance générale non sourcée et absence du document complet; pas de citation sans support, alternative décrite comme piste de lecture à moins qu'un extrait ne l'étaye. Test simulé vérifiant le prompt envoyé au fournisseur et la réponse sans sources; ne pas présenter une simulation comme preuve du comportement d'un vrai modèle.

### R3 — Requis : faux extrait page 1 pour document sans texte
- `server.ts:710–718` enregistre, lorsque l'extraction n'a donné aucune page, un texte reconstruit à partir du titre, auteur et résumé comme page 1 intitulée « Métadonnées déposées ».
- `src/server/aiProvider.ts:1627–1670,1676–1721,1728–1770` sélectionne ces lignes sans distinction comme sources documentaires paginées. Le texte peut avoir été saisi par l'utilisateur et n'est pas une preuve du PDF.
- **Preuve code** : en présence d'une seule ligne de ce type, cette ligne peut être candidate SOURCE_0; un indice de citation 0 est accepté par 1835–1850 si le document est publié.
- **Remède** : exclure des candidats les pages synthétiques historiques et extraits vides; ne plus produire de pseudo-page documentaire, ou la marquer de façon explicite et la bannir des candidats. Le résumé de catalogue reste métadonnée accessible, non page de preuve. Hérité D1 mais dans le périmètre d'absence de réponse/citation.

### R4 — Requis : suggestions persistées et distinction des preuves
- `server.ts:1285–1297` persiste une suggestion dans message_sources avec page_number=1 et section_label préfixé « SUGGESTION · ». `server.ts:915–920` recharge toutes les sources; le front les sépare habituellement via `AssistantView.tsx:1151–1156`. Pas de perte de la suggestion identifiée à la simple réhydratation.
- Toutefois `pdfExtractor.ts:179` laisse la première ligne PDF devenir section_label; une vraie citation débutant par « SUGGESTION · » est donc rangée en suggestion. De plus `AssistantView.tsx:551–556` exporte **toutes** les suggestions sous « Sources et références vérifiées » avec une fausse page 1.
- **Remède** : discriminant explicite citation/suggestion (migration additive et compatibilité des anciennes lignes si retenue), aucune page fictive pour une suggestion; réutiliser cette distinction dans affichage et export. Tester rechargement, non-confusion de citation et suggestion. Hérité D1. L'export Premium peut être suivi D2 si hors correctif minimal.

### R5 — Critique avant appels réels, risque financier hérité (décision de périmètre)
- `src/server/auth.ts:119–127` quota quotidien calculé sur COUNT des messages utilisateur encore présents; `server.ts:1067–1080` autorise suppression d'une conversation propriétaire; `src/server/db.ts:216–218` cascade messages à la suppression; `db.ts:20` foreign_keys ON. `server.ts:1195–1205` utilise ce compteur pour bloquer une requête.
- **Preuve exécutée, base de données fictive temporaire** : quota user-aline avant=0, après ajout d'un message=1, après suppression conversation=0. Un utilisateur peut retrouver son quota par suppression de conversations, avec exposition financière illimitée si le fournisseur réel est actif.
- **Remède** : journal de débit des requêtes indépendant de la vie des conversations, réservé dans une transaction atomique avant l'appel; migration idempotente des messages quotidiens existants sans double comptage. Local sans appel réel : risque peut être isolé/explicitement différé, jamais annoncer prêt pour une utilisation avec clé facturable tant que non traité. Aucun changement de secrets demandé.

## Vérifications positives (code)
- Navigation catalogue : `App.tsx:173–193,212–227,257–285,472–479` transporte bien le nombre de pas vers l'entrée catalogue exacte et conserve ses paramètres de requête. Pas de défaut statique identifié sur parcours direct demandé. Playwright doit encore le confirmer (filtres, détail et retour).
- Citation de numéro valide et contigu : `AssistantView.tsx:1286–1297` transmet publication_id/page_number; `App.tsx:528–529,93–103` construit une route `/doc/:id/lire?page=N`. Rapport navigateur en charge du testeur.
- M1 fournisseur : `aiProvider.ts:221–239,624–633` impose endpoint officiel et precedence du secret serveur, redirections désactivées; validations d'indices/dédoublonnage et persistance serveur paramétrée; administration `server.ts:2049–2104` protégée par permission. Aucun appel Gemini requis.
- Rendu Markdown : `AcademicMarkdown.tsx:83–87,189–197` ReactMarkdown sans HTML brut, liens avec noopener noreferrer. Pas de faille nouvelle confirmée dans ce parcours.

## Cinq axes
1. Exactitude : R1 à R4. Les tests M1 existants (voir `tests/m1.test.ts`) couvrent refus, délai, sortie invalide, clé, filtrage indices et repli PDF; pas les cas décrits R1–R4.
2. Lisibilité : les composants existants et l'adaptateur IA sont volumineux (aiProvider 1903 lignes contre 1034 D1) ; une séparation du transport fournisseur et du contexte de recherche rendrait la maintenance plus simple. Ni refonte ni suppression de fonctions dans ce contrôle.
3. Architecture : modèle de configuration/stockage SQLite cohérent; R4 signale discriminant implicite de données et R5 une comptabilité dérivée de données destructibles.
4. Sécurité : R5 et risques déjà connus de fixtures de démonstration. `server.ts:57–82` refuse secrets JWT/chiffrement par défaut en production; ne pas toucher aux secrets de l'utilisateur. P4 voix, durcissement production et P7 hors ligne demeurent des lots identifiés.
5. Performance : catalogue intégral (aiProvider.ts:1527–1535) et parcours de toutes pages (1674–1707 / 1727–1760) coûtent mémoire et tokens ; D4 est explicitement prévu. Pas de refonte dans cette livraison.

## Vérification, statut et passation
- Reproduction PDF et quota en environnement isolé : **écarts reproduits**, zéro réseau.
- Lecture tests unitaires : effectuée. Mutation de sources et exécution du lint/build : non effectuées par ce relecteur lecture seule, réservé au contrôleur. Le rapport M1 précédent note 8 tests passés et build/lint OK; il ne prouve pas les nouvelles corrections.
- Playwright : non exécuté par ce relecteur (mission distincte).
- Appels API réels : non exécutés, interdits.
- **Verdict avant correction : changements requis**, notamment R1–R3, puis contrôles demandés. Le responsable de réception vérifie chaque finding, décide et documente la correction minimale. R5 à traiter avant une vraie clé facturable. Signaler explicitement les contrôles non effectués et tout risque reporté.

Fin de mission : aucune modification des sources, seul ce rapport dans le dossier de communication.
