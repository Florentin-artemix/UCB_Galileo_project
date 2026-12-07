# D3 — espace personnel
- Carte prioritaire « Continuer à étudier », titre et dernière page, reprise directe par onOpenReader.
- Alerte des dépôts avec corrections, ancrage vers le suivi, liste complète triée par statut/activité, statut explicite, motif, resoumission, historique, badge scanner.
- Tuiles métriques compactes 3 colonnes, cartes favoris/historique en pile mobile, cibles principales min-height 44 px ; CTA utiles dans états vides et notification « à jour ».
- Chargement/erreur avec nouvel essai ; protection contre requête de compte précédent ; aucune nouvelle permission. Identité D1 (#0F2442, #1F5294) préservée.
- Administration : contrôles de décision seulement dans statut autorisé, erreurs visibles, historique et badges.
Fichiers : src/components/DashboardAndAdminViews.tsx, src/services/api.ts, server.ts (tri suivi), types/galileo.ts ; P5 partagé.
Tests : lint/build OK ; suite API P5 OK. Audit visuel navigateur et parcours de reprise exacte/favoris à exécuter indépendamment après fusion. Aucune validation production ni API externe.
