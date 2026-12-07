# Réception technique de la revue
Méthode : skill receiving-code-review, confrontation du rapport indépendant à la source ; aucune étape Git/PR.

| Écart | Vérification et décision | Correction |
|---|---|---|
| R1 : quota comptes PENDING | Confirmé : inscription crée souscription PENDING 0/0 ; le JOIN actif ne la ramène plus. | Profil PENDING conserve 0/0. Test inscription fictive puis activation admin 2/30. |
| R2 : sélection modèle pendant dictée | Confirmé : closure onEndOfTurn de voiceClient est enregistrée au démarrage puis appelée de façon asynchrone ; select initialement modifiable. | Sélecteur désactivé de connecting à stopping et pendant envoi ; info-bulle explicite, aucune modification de la logique vocale. |
| V1 : compteur initial fixture | Confirmé par seed/migration des messages ; échec 1!=0 n'indique pas un accès non autorisé. | Test compare les deltas au compteur initial réel ; limite simulée ajustée. Test ciblé vert après cette correction. |

Aucun élargissement fonctionnel, aucun changement des secrets/données réelles. Contrôles finaux exécutés séparément, voir VALIDATION.md et VALIDATION_NAVIGATEUR.md.

Observation Playwright confirmée : en mobile, le défilement automatique vers le dernier message pouvait masquer le menu situé tout en haut. Le même sélecteur (sans duplication) est placé près du champ de saisie afin que le choix avant le prochain message soit visible au point d’envoi.
