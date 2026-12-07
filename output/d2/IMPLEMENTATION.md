# D2 — continuité d’étude et citations traçables — 7 décembre 2026

**Développeur D2, copie isolée et sans Git.** D1 et ses choix bleu nuit #0F2442, bleu institutionnel #1F5294, fond #F5F7FA, Fraunces et Plus Jakarta Sans préservés. Skills frontend-design et Playwright consultés. Le navigateur a été utilisé via Playwright Core et Chromium autonome (fallback du Chromium système absent), sur base temporaire et réponses simulées. Aucun appel payant, stockage distant ou donnée réelle.

## Audit ciblé et décisions

- L'extracteur ignorait les pages vides puis l'interface assimilait le nombre de pages extraites au numéro physique maximal. Une citation vers une page 3 d'un PDF comportant les seuls extraits 1 et 3 pouvait ouvrir la page 1; un trou affichait faussement le contenu de la page 1. Le fallback par flux PDF ne prouvait pas la correspondance aux pages.
- Le lecteur affichait le zoom mais des tailles Tailwind fixes sur titres/contenus neutralisaient son effet. Les commandes étaient petites et il manquait le saut direct, une progression lisible et un état d'erreur explicite.
- Le flux original ne recevait pas la page initiale. Le retour lecteur remettait toujours sur la fiche, rompant la conversation d'où provenait une citation.
- La carte citation tronquait le titre sur mobile et n'offrait pas son extrait; l'export Markdown mêlait les suggestions à la preuve documentaire.
- Plan UI: préserver le papier blanc, la toolbar bleu nuit et les contrôles AA, commandes à 44px, découper l'en-tête en titre/progression + outils ; privilégier la lecture en un seul flux sans refaire l'identité du catalogue.

## Modifications

| Fichier | Changement |
|---|---|
| src/server/pdfExtractor.ts | PDF.js par page physique, y compris page vide. Erreur d'analyse PDF globale renvoie [] (pas de numéro approximatif); erreur de texte d'une page préserve le numéro. Libération du document. Métadonnées locales et IA ne consomment que le texte disponible. |
| src/utils/readerPages.ts | Calcul du total selon maximum réel et éventuel décompte déclaré; bornage, progression et récupération d'une page exacte sans substituer une autre page. Anciennes pseudo-pages « Métadonnées déposées » ignorées. |
| src/components/LibraryAndReaderViews.tsx | Lecteur : contrôle de page physique, champ de saut, progression, zoom appliqué au texte (80–160 %), bouton réinitialiser, focus, commandes 44px, absence de texte explicite et action PDF original. Erreur/retenter et annulation des chargements obsolètes. Fragment #page=N&zoom=V sur le flux original; message clair quant aux limites de son lecteur natif. |
| src/App.tsx | Retour vers le parcours réel (assistant, fiche, catalogue, espace personnel, accueil) par historique, avec retour fiche de secours pour liens directs. Le catalogue filtré reste intact. |
| src/components/AssistantView.tsx | Sépare source_kind explicite et anciens marqueurs de suggestion; titre complet, page exacte, extrait consultable, actions 44px. Export Markdown : citations liées à page exacte/extrait et suggestions séparées sans pseudo-page. |
| tests/d2.test.ts | Régressions unitaires sur numéros physiques lacunaires, PDF à pages blanches intermédiaire/finale, absence de texte/pseudo-page. |

Compatibilité intégration : le parent ajoute source_kind côté serveur/types et sécurise les citations IA ; les pages sans texte et les anciennes pseudo-pages doivent être exclues des candidats côté serveur. P5 doit traiter pages physiques != nombre de pages avec texte pour le badge scanner. P7 peut ajouter ses fonctionnalités en fusionnant ses propres zones du lecteur/App ; D4 conserve l'URL et le retour.

## Contrôles exécutés dans la copie D2

- npm run lint : réussi.
- npm run build : réussi, avertissement de taille de bundle (>500 kB) préexistant, traité D4.
- npm run test:m1 : 8/8.
- node --import tsx --test tests/d2.test.ts : 3/3.
- Playwright / Chromium 390x844 réel, module IA simulé sur serveur Express local : trois scénarios PASS. Catalogue filtré et retour; réponse simulée absence sans citation; citation page 3 réelle dans le pipeline de sélection/persistance serveur, lien exact; augmentation du CSS font-size; saut page 2 URL; iframe fragment p2 + zoom 110; retour conversation, extrait affiché; fixture navigateur lacunaire (page 2 retirée), p3 s'ouvre correctement, p2 ne substitue pas p1 et offre PDF original. Aucune erreur JavaScript, largeur 390 au dernier contrôle. Les captures 01–07 et resultats-navigateur.json sont jointes. Le script test-d2-navigateur.mjs est reproductible depuis la racine avec dépendances navigateur BROWSER_DEPS et port AUDIT_PORT, les fichiers module mock et script ne sont pas utilisés en production.

**Limites/non exécuté :** parcours réalisés sur mobile, contrôle desktop exhaustif et rendu effectif de l'iframe PDF non attestés (fragment d'entrée seulement, le lecteur PDF natif peut ignorer les paramètres ou les modifier en interne; les sauts via la barre Galileo enregistrent la progression). Aucun modèle IA réel. L'export Markdown n'a pas fait l'objet d'un téléchargement navigateur dans ce contrôle ; sa séparation est vérifiée dans le code. Les anciens enregistrements qui omettaient les toutes dernières pages vides et n'ont pas de total déclaré ne permettent pas de deviner ce total sans réindexation ; les nouvelles extractions gardent toutes les pages. Pas d'OCR ni refonte du catalogue, pas de déploiement.

**Passation :** intégrer les six fichiers source/test ci-dessus, le rapport et les preuves; fusionner les zones communes App.tsx/LibraryAndReaderViews.tsx avec P5/P7. Relancer les tests et le contrôle navigateur après intégration. Agent suivant : contrôleur indépendant Terra.
