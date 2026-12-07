# Réception de la revue indépendante et intégration
7 décembre 2026. Skills code-review-and-quality, receiving-code-review, playwright, installés localement dans .agents/skills (les deux nouveaux ZIP sources AutoGineer, avec attribution et licence). Aucun Git/PR/déploiement.

L'utilisateur a explicitement élargi le périmètre de M1 à P4–P7 et D2–D4. D1 et la migration OpenAI sont conservées. Pour éviter des modifications concurrentes, chaque lot est développé dans une copie isolée, puis comparé à la même base M1 sans Git et intégré par fusion à trois versions.

| Finding | Vérification | Décision |
|---|---|---|
| R1 page blanche fausse navigation | Extraction omet les pages vides, lecteur borne à longueur; reproduction indépendante | D2 : préserver numéros physiques et adapter lecteur |
| R2 absence documentaire | Consignes affirmaient absence dans document entier, alors que sélection partielle | Corrigé aiProvider : limites extraits, suggestions non preuves, bandeau lorsque sans citation vérifiée |
| R3 pseudo-page métadonnées | Ancien endpoint crée page 1 artificielle; filtre SQL vérifié contre schéma | Exclue de la recherche IA (legacy); P5 ne crée plus de pseudo-page |
| R4 suggestions pseudo-citations | Stockage page 1, label libre et export mélange | Migration source_kind, nouvelle suggestion sans page; D2 affichage/export |
| R5 quota supprimable | Reproduction indépendante, compteur basé sur messages supprimables | P4 réserve quota durable avant appel, indépendamment des conversations |
| Fixtures prod | is_demo marqué; demo-switch acceptait identifiants arbitraires, login prod fixture | Protection authentification production et demo-switch limité aux comptes demo, aucune donnée supprimée, aucun secret changé |
| Progression de lecture | POST acceptait hors limites/non-public sans contrôle | Validation page entière positive, autorisation document et limites physiques |

Tests M1 après corrections centrales : 10/10, y compris pseudo-page, limite documentaire, comptes fixture refusés en production sans modifier les lignes. Le contrôle complet intervient après intégration.

## Revue finale après intégration
Lecture et vérification des rapports REVUE_FINALE.md et REVUE_P6P7_D4.md (contrôleurs indépendants).

| Finding | Correction retenue |
|---|---|
| RF-01 — question avant attachement | handleSend reçoit le document cible, crée une conversation déjà attachée ou attend attachPublications avant d'envoyer le message sur le même ID. |
| RF-02 — microphone après annulation | Identifiant de génération contrôle chaque promesse et callback WebSocket; stop invalide la génération et arrête les pistes; pas de fallback socket si annulé. |
| D4 — accueil transférait catalogue intégral | État accueil distinct, requête limit=3&page=1, libellé utilise total serveur; sélecteur assistant reste complet, chargé seulement en entrant dans assistant. |
| D4/P7 — SW précache excessif | Génération manifest Vite, graphe statique (imports mais pas dynamicImports), cache 6 ressources de shell; modules optionnels non téléchargés pendant installation. |

Lint/build réussis après corrections. Tests automatiques : 30/30 dont régression annulation micro. Rejeu Playwright dans TESTS_NAVIGATEUR.md.
