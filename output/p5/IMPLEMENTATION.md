# P5 — dépôt scientifique, décisions et nouvelle soumission
Implémentation locale isolée (sans Git, sans API externe). Environnement Node/TypeScript, SQLite.
## Changements
- Migration additive idempotente : `publications.probably_scanned` (0/1) et table `publication_decisions`, sans réécrire les données historiques. Les décisions anciennes non journalisées restent honnêtement non disponibles.
- Statut `corrections_demandees` distinct du rejet ; nouveau POST admin `/api/v1/admin/publications/:id/request-corrections`, motif 1–2000 caractères obligatoire, permission publication.validate et compte actif. Publication limitée au statut attente ; rejet peut encore retirer une publication. Demander des corrections est réservé aux dépôts en attente.
- Notification, inscription de décision et transition de statut transactionnelles. GET `/api/v1/publications/:id/decisions` réservé à l'auteur/modération, avec action/motif/date.
- POST `/api/v1/publications/:id/resubmit` exige compte actif, permission publication.submit, propriétaire et statut corrections_demandees, vérifié avant upload et après travail asynchrone ; nouveau fichier/version unique ; préserve ID de publication et métadonnées éditées ; extrait et remplace les pages, remet en attente sans visibilité catalogue ; conserve ancien fichier lié au journal, pas de suppression de données. Aucun OCR.
- PDF vérifié par signature puis extraction. D2 conserve toutes pages physiques, y compris vides ; aucune pseudo-page de métadonnées n'est fabriquée. Le badge « PDF probablement scanné » avertit si moins de la moitié des pages atteignent 80 caractères non blancs (heuristique, pas une preuve). Badge preview, auteur, modérateur ; nouveaux dépôts seulement ou fichiers resoumis. 
- L'espace personnel permet la resoumission et affiche l'historique ; l'administration affiche décision et badge, boutons selon statut. Erreurs visibles. 
## Fichiers
server.ts, src/server/db.ts, src/server/submissionWorkflow.ts (nouveau), src/types/galileo.ts, src/services/api.ts, src/components/DashboardAndAdminViews.tsx, src/components/LibraryAndReaderViews.tsx (uniquement SubmitWorkView), tests/p5.test.ts.
## Tests
- npm run lint : OK.
- npm run build : OK ; avertissement taille chunk >500 kB, à traiter D4.
- node --import tsx --test tests/p5.test.ts : OK (serveur Express isolé, base et stockage local temporaires, clés IA/R2/Deepgram vides). Test couvre preview faible texte, création, statut, motif obligatoire, permissions, notification, absence catalogue, approbation interdite avant correction, resoumission même ID et fichier différent, badge mise à jour, pages et bytes remplacés, approbation, visibilité catalogue, historique.
- R2 réel non exécuté ; utilise toujours savePdfToStorage existant (miroir local et R2 si configuré). En cas d'échec transaction après upload, un nouveau blob non référencé peut subsister (aucune perte du précédent document ; nettoyage stockage à prévoir en production). Aucun appel API réel. PDF purement image/blank nécessite branche D2 intégrée (l'extraction M1 ignorait les pages vides) : test final après fusion.
## Reprise
Fusionner les fichiers avec P4/D2/P6-P7 et D4 sans écraser les autres lots ; exécuter le test intégration. Contrôleur indépendant : API et navigation mobile auteur/modérateur. Vérifier badge et historique sur navigateur après intégration. 
