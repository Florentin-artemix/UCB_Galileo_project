# Résultat D1

Date : 2026-12-07  
Navigateur : Brave 156.1.98.60, Chromium headless via Playwright.  
Code testé : `package.json` indique `0.0.0`; le dossier partagé ne contient pas de métadonnées Git, donc aucun commit n’a pu être identifié.  
Serveur : sources du dossier partagé, `DEMO_MODE=false`, port `4373`, base de test isolée dans `/tmp/galileo-d1-shared-fixtures-20261207`. La copie `/tmp/galileo-d1` diverge dans quatre fichiers de `src/`, `server.ts` et n’a pas `tsconfig.json`; son serveur `4372` n’a pas servi aux résultats ci-dessous. La fixture utilisée contient `pub-dist-sys`, 121 pages et le compte de test demandé.

## 1. Responsive et accueil — Réussi

À 320 × 844, les cartes des dernières publications se chargent; leurs deux actions visiteur sont visibles et restent dans l’écran. Aucun débordement horizontal : `documentElement.scrollWidth` et `body.scrollWidth` égalent la largeur du viewport pour l’accueil, le catalogue et la fiche à 320, 360, 390, 768 et 1440 px.

## 2. Recherche et catalogue — Réussi

La recherche depuis l’accueil déclenche exactement un appel catalogue. Le brouillon, l’ouverture et l’annulation des filtres, Échap, le retour du focus, l’application en un chargement, l’ouverture d’une fiche, le retour navigateur et le retour par le bouton de fiche conservent les critères et le scroll. Réinitialisation par texte seul, état chargement, résultat vide, erreur 503 avec « Réessayer » et réponses inversées de deux recherches vérifiés; aucun résultat obsolète n’est affiché.

## 3. Lecture, connexion et commandes — Échoué

Les parcours suivants réussissent : accès direct à la page 37 puis connexion depuis l’en-tête du lecteur avec maintien de la page et de l’URL; action de lecture depuis une carte d’accueil puis connexion et ouverture page 1; fiche membre et liste des 121 pages ouverte au clavier; lecture de la page 121 et retour à la liste filtrée (`q=distribu`, domaine Informatique, tri alphabétique); quatre entrées mobiles, absence des profils de démonstration et focus clavier visible (`outline: solid 2px`).

Galileo/output/d1/BRIEF.tx**Défaut D1 — Contraste insuffisant du contrôle de lecture**  
Rôle : membre connecté. Route : `/doc/pub-dist-sys/lire?page=37`. Viewport : 390 × 844.  
Reproduction : ouvrir cette route, se connecter avec le compte de test, puis examiner le bouton inactif « Flux PDF original » à côté de « Lecture paginée ».  
Attendu : contraste AA d’au moins 4,5:1 pour le texte normal. Observé : texte `rgb(102, 115, 133)` sur `rgb(245, 247, 250)`, ratio calculé de **4,48:1**.  
Capture : [apres-lecteur-390.png](output/playwright/apres-lecteur-390.png).

## 4. Contraste hors périmètre strict D1 — Observation

Sur l’accueil visiteur à 390 × 844, le bouton « Interroger l’assistant » présente lui aussi un contraste inférieur à AA : `rgb(31, 158, 166)` sur fond blanc, 12 px, ratio **3,23:1**. Reproduction : ouvrir `/`, descendre à la carte « Assistant à deux niveaux de lecture » et examiner ce bouton. Attendu : au moins 4,5:1. Cette action n’appartient pas aux parcours D1 ciblés; elle est signalée séparément.

## Captures

Les captures `avant-*` de l’équipe ont été conservées. Captures après, toutes en 390 × 844 : [accueil](output/playwright/apres-accueil.png), [catalogue](output/playwright/apres-catalogue.png), [fiche visiteur](output/playwright/apres-fiche.png), [fiche membre](output/playwright/apres-fiche-membre.png), [lecteur](output/playwright/apres-lecteur-390.png).

## Vérifications techniques

- `npm run lint` : réussi.
- `npm run build` : réussi. Avertissements Vite : `__dirname` avec le chargeur natif et un chunk JavaScript supérieur à 500 kB.
- Bundle initial Vite : JavaScript **908,05 kB brut / 255,51 kB gzip**; CSS **74,36 kB brut / 16,57 kB gzip**.
- Aucun contrôle demandé bloqué ou non exécuté. Le serveur de test a signalé un port WebSocket Vite `24678` déjà utilisé par une autre instance, sans empêcher les tests sur `4373`.
