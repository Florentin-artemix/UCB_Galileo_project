# Galileo — bilan de livraison locale intégrée
7 décembre 2026. Coordinateur et agents indépendants ; code-review-and-quality, receiving-code-review, playwright. Périmètre demandé élargi en cours de mission à tous les lots M1, P4–P7, D2–D4. D1 original conservé, P0–P3 historiques non réimplémentés. Le projet n'a fait l'objet d'aucun déploiement, opération Git/PR ni appel API payant.

## Verdict
**Validation locale des scénarios convenus : réussie.** Tous les défauts bloquants confirmés par la relecture de ce périmètre ont été corrigés et les scénarios de contrôle rejoués. La validation ne constitue ni une certification exhaustive du produit, ni un feu vert de production : tests réels OpenAI/GPT-6 Luna, Deepgram, R2, smartphone physique et rendu du lecteur PDF natif restent non exécutés.

| Lot | Livraison | Contrôle local |
|---|---|---|
| M1 + revue | OpenAI, schéma et logs tokens, limites documentaires, vraie page, distinction suggestion/citation, garde comptes demo production | 10 tests automatiques M1; mock OpenAI serveur et lecture navigateur |
| P4 | Voix authentifiée, quotas 20k/200k, cache, taille réelle, annulation micro et quota IA durable | 9 tests P4, HTTP mock, annulation promesses, quota et cache; micro réel non testé |
| P5 | Corrections motivées, notifications, historique et resoumission même ID, badge probablement scanné | 1 test groupé cycle complet et PDF blanc, permissions; R2 réel non testé |
| P6 | Range PDF local/R2, HEAD/206/416 | 3 tests unitaires/groupés, HTTP réel local, R2 mock |
| P7 | Manifest, SW minimal, stockage PDF explicite, poids, isolation de session et purge | Chromium prod rechargement hors réseau, Blob octets exacts, suppression et autre compte |
| D2 | Page physique, zoom, saut, progression, retour à l'assistant, citation avec extrait et export séparé | 3 tests D2, Chromium normal/lacunaire, rattachement préalable au questionnement |
| D3 | Tableau de bord, reprise, favoris, corrections et droits | Chromium reprise page 3; API workflow P5 |
| D4 | Recherche FTS5 mots/accents, pertinence, pagination, contexte borné, lazy chunks et accueil allégé | 4 tests D4, 2 000 notices factices, retour page 2 filtrée, SW sans modules lazy |

## Mesures de performance (corpus synthétique, pas de tarifs/tokens estimés)
Avant = M1, après = version intégrée. Mesures brutes dans output/d4/ et benchmark-integre.jsonl.
- Catalogue 1 999 résultats : JSON réponse de 2 408 598 à 29 483 octets (24 notices/page), −98,8 %, délai moyen de 9,96 à 2,22 ms local. L'accueil requiert trois notices et total.
- Contexte envoyé au mock : 1 757 449 → 27 123 caractères, −98,46 %, 318,2 → 71,1 ms; citation fixture page 3 conservée. Ce chiffre n'est pas une promesse de réduction équivalente de tokens ou du coût réel.
- JS d'entrée de build : 909,28 → 291,77 kB bruts, 255,89 → 87,96 kB gzip; Assistant 494,48 kB chargé à la demande, SW ne précache que six ressources du shell.
- Limite : sélecteur de bibliothèque dans Assistant charge les métadonnées du catalogue complet seulement à l'ouverture de l'Assistant, non l'ensemble des pages PDF. Qualité sémantique sur corpus réel non attestée.

## Qualité et suites
- npm run lint : PASS.
- npm run build : PASS.
- npm run test:local : 30 tests réussis / 30, zéro échec / ignoré.
- Playwright indépendant final : 17 groupes réussis / 17 (5 normal, 5 lacunaire, 7 intégration production), zéro pageerror. Plus contrôle distinct du retour page 2 filtrée.
- Contrôle lockfile npm ci --dry-run --ignore-scripts --legacy-peer-deps : réussi.
- Revue initiale et finale, réception avec vérification et corrections ciblées : REVUE_CODE.md, REVUE_FINALE.md, REVUE_P6P7_D4.md, RECEPTION.md. Fichiers : FICHIERS_MODIFIES.md. Preuves navigateur : TESTS_NAVIGATEUR.md, JSON et captures.
- Échecs transitoires : conflit textuel de fusion P4/P5/D4/P7 résolu, test P4 fixture refusé en production (test adapté au mode développement, garde production maintenue), premier test D3 naviguait avant montage (attente corrigée), premier Chromium P7 autonome import incorrect (script réparé). Tous rejoués, aucun échec bloquant final connu dans le périmètre local.
- **Non exécutés** : OpenAI réel, validation sémantique réelle du modèle, facturation, Deepgram réel et dictée/micro matériel, R2 réel, smartphone réel/PWA installation physique et affichage moteur PDF natif, audit WCAG exhaustif, sécurité/pentest exhaustif, migrations sur données de production. Tests externes à effectuer avec consentement et clés. Ne jamais changer les secrets ou données réelles à partir de ce lot.
- Limites assumées : OCR complet non prévu ; dictée distante requiert réseau, jeton rate-limité mais pas quota de caractères STT; stockage offline non DRM, droits non revérifiables hors connexion et données locales non chiffrées par l'application; tests sur fixtures temporaires. Déploiement non autorisé.

Arrêt après livraison locale. Voir REPRISE.md.
