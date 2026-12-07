# Recontrôle ciblé D1 — contraste du sélecteur de lecture

Date : 2026-12-07  
Navigateur : Chromium 158.0.0.0, HeadlessChrome sous Linux (Playwright CLI).  
Route : `/doc/pub-dist-sys/lire?page=37`  
Viewport : 390 × 844 px  
Application : sources actuelles du dossier partagé, servies avec `DEMO_MODE=false` et les fixtures de test D1 isolées.

## Résultats

| Mode actif | Libellé inactif mesuré | Texte | Fond | Ratio | Statut |
|---|---|---|---|---:|---|
| Lecture paginée | Flux PDF original | `#5F6D80` (`rgb(95, 109, 128)`) | `rgb(245, 247, 250)` | 4,91:1 | Réussi |
| Flux PDF original | Lecture paginée | `#5F6D80` (`rgb(95, 109, 128)`) | `rgb(245, 247, 250)` | 4,91:1 | Réussi |

La couleur corrigée `#5F6D80` est appliquée dans les deux cas. Les deux mesures dépassent le seuil AA de 4,5:1 pour du texte normal.

## Captures

- Mode paginé : [recontrole-lecteur-pagine.png](../playwright/recontrole-lecteur-pagine.png)
- Mode PDF original : [recontrole-lecteur-pdf.png](../playwright/recontrole-lecteur-pdf.png)

## Défauts reproduits

Aucun défaut reproduit pendant ce recontrôle ciblé.
