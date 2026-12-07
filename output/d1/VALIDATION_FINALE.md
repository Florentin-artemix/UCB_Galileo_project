# Validation finale D1

Date : 2026-12-07  
Navigateur : Chromium 158.0.0.0 (HeadlessChrome, Linux via Playwright CLI)  
Sources : dossier partagé actuel, application et API sur `127.0.0.1:4373`, `DEMO_MODE=false`, fixtures D1 isolées. Viewport mobile : 390 × 844 px.

## Scénarios du bilan

| Scénario | Verdict | Résultat |
|---|---|---|
| Connexion après rechargement | Réussi | Depuis `/doc/pub-dist-sys/lire?page=37`, le formulaire de connexion reste affiché après rechargement. Une fois connecté, l’application ouvre `pub-dist-sys` à la page 37 et l’URL conserve `?page=37`. |
| Retour depuis l’inscription puis rechargement | Réussi | « Créer un compte » puis « Se connecter » conserve l’intention de lecture. Sans créer de compte, le rechargement laisse le formulaire affiché ; la connexion ouvre ensuite le même document à la page 37. |
| Précédent/Suivant et scroll du catalogue | Réussi | Filtre `domain=Informatique` : 3 résultats. Après ouverture d’une fiche depuis `scrollY=220`, Précédent restaure `scrollY=220` et le filtre. Après défilement à `scrollY=500`, Suivant rouvre la fiche et Précédent restaure `scrollY=500`, toujours avec les 3 résultats filtrés. |
| Retour par le bouton de la fiche | Réussi | Depuis une autre fiche ouverte à `scrollY=500`, « Retour à la bibliothèque » restaure le catalogue filtré à `scrollY=500`. |
| Recherche et fiche sur mobile | Réussi | Voir les mesures ci-dessous et les captures. Aucun débordement horizontal constaté. |

## Inspection mobile

- **Recherche catalogue** : champ de 207 × 44 px, commande vocale de 44 × 44 px et bouton de recherche de 91 × 44 px ; les trois restent dans le viewport de 390 px, dont la largeur de document mesurée est également 390 px. La recherche « distribu » aboutit à un résultat et conserve `q=distribu&domain=Informatique` dans l’URL.
- **Fiche** : titre à `y=173`, bouton « Lire » sous le nom de l’auteur à `y=305`, taille 89 × 44 px et entièrement visible dans le viewport. Largeur de document : 390 px.
- Captures : [catalogue mobile](../playwright/validation-finale-catalogue-mobile.png) et [fiche mobile](../playwright/validation-finale-fiche-mobile.png).

## Vérifications techniques

- `npm run lint` : **réussi** (`tsc --noEmit`).
- `npm run build` : **réussi**.
- Bundle Vite : JavaScript **908,93 kB brut / 255,80 kB gzip** ; CSS **74,43 kB brut / 16,58 kB gzip**.
- Avertissements de build : usage de `__dirname` avec le chargeur natif Vite et chunk JavaScript supérieur à 500 kB.
- La console du navigateur a signalé 5 erreurs Vite liées à l’échec du WebSocket HMR sur le port `24678` (déjà occupé). L’application et ses API de test ont répondu, et aucun échec d’interface ou de scénario n’a été observé.

**Verdict global : réussi.** Aucun défaut reproduit dans les scénarios ciblés ; aucune source produit modifiée pour cette validation.
