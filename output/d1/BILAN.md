# Galileo D1 · Découverte documentaire mobile

## Avant et après

| Export P3 | D1 |
| --- | --- |
| L’accueil proposait un lien vers la bibliothèque. | L’accueil lance la recherche dans le catalogue existant. Le rapport relève un seul appel au catalogue à la soumission. |
| Le catalogue gardait ses critères dans l’état du composant. | L’URL garde la recherche appliquée, les filtres et le tri. Le retour de la fiche restaure le défilement. Le catalogue dispose d’états de chargement, de résultat vide et d’erreur avec « Réessayer ». |
| Sur la fiche, la commande de lecture se trouvait dans le panneau de métadonnées et les pages étaient visibles dans le corps de la fiche. | La commande de lecture figure près du titre et de l’auteur. La liste des pages extraites se replie et s’ouvre au clavier. |
| L’en-tête affichait « Connexion / Rôles » pour les visiteurs. | Le bouton affiche « Se connecter ». Les profils de démonstration apparaissent uniquement si `DEMO_MODE=true`. |

Les observations P3 proviennent d’une extraction indépendante de l’export. Le dossier partagé contient les sources D1 et aucune métadonnée Git exploitable pour identifier ou créer une branche.

## Fichiers du lot

- [`src/App.tsx`](../../src/App.tsx) — Navigation, critères, position de défilement et reprise de lecture après connexion.
- [`src/components/HomeAndAboutViews.tsx`](../../src/components/HomeAndAboutViews.tsx) — Recherche et actions des cartes de l’accueil.
- [`src/components/LibraryAndReaderViews.tsx`](../../src/components/LibraryAndReaderViews.tsx) — Catalogue, fiche et contraste du sélecteur de lecture.
- [`src/components/NavbarAndMobileNav.tsx`](../../src/components/NavbarAndMobileNav.tsx) — Navigation et profils de démonstration conditionnels.
- [`src/services/api.ts`](../../src/services/api.ts) et [`server.ts`](../../server.ts) — Configuration publique du mode démo. La comparaison avec P3 relève aussi le passage de l’adresse d’écoute à `0.0.0.0` dans `server.ts`.

Skills utilisés pour le lot : `frontend-design` et `playwright`. Les révisions exactes des deux skills sont inconnues.

## Vérifications de l’agent de test

- Validation initiale réussie pour la recherche, le catalogue, les parcours de lecture, le lint et le build. Aucun débordement relevé sur l’accueil, le catalogue et la fiche aux cinq largeurs vérifiées : 320, 360, 390, 768 et 1440 px. [Rapport initial](RESULTAT.md)
- Le contraste du libellé inactif du lecteur est passé de **4,48:1** à **4,91:1** dans les deux modes à 390 × 844. Les deux mesures dépassent le seuil AA de 4,5:1. L’observation à 3,23:1 sur « Interroger l’assistant » demeure hors périmètre D1. [Recontrôle](RECONTROLE.md)
- Sortie Vite en gzip, de l’export P3 au build final D1. Le JavaScript passe de 253,43 à 255,80 kB (+2,37 kB) et le CSS de 16,23 à 16,58 kB (+0,35 kB). Vite signale l’usage de `__dirname` avec le chargeur natif et un chunk JavaScript supérieur à 500 kB. Le rapport relève aussi un conflit de port pour le WebSocket de développement. [Validation finale](VALIDATION_FINALE.md)

Captures : [accueil P3](../playwright/avant-accueil.png), [accueil D1](../playwright/apres-accueil.png), [catalogue P3](../playwright/avant-catalogue.png), [catalogue D1](../playwright/apres-catalogue.png), [fiche P3](../playwright/avant-fiche.png), [fiche D1](../playwright/apres-fiche.png) et [fiche membre D1](../playwright/apres-fiche-membre.png).

## Validation finale

- La connexion ouvre `pub-dist-sys` à la page 37 après rechargement du formulaire, y compris après un détour par l’écran d’inscription.
- Précédent/Suivant restaure le catalogue filtré à 220 puis 500 px. Le bouton « Retour à la bibliothèque » restaure le même filtre et la position de 500 px.
- À 390 × 844 px, la recherche du catalogue tient dans l’écran et le bouton « Lire » est entièrement visible sous le nom de l’auteur. [Catalogue mobile](../playwright/validation-finale-catalogue-mobile.png) · [Fiche mobile](../playwright/validation-finale-fiche-mobile.png)

Le lint et le build réussissent sur les sources partagées. Aucun défaut reproduit dans les scénarios ciblés. D1 est clôturé. [Rapport final](VALIDATION_FINALE.md)
