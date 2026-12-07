# Sélection du modèle IA Premium — 7 décembre 2026

Objectif : Luna par défaut, choix explicite de GPT-6.2 Sol ou GPT-6.1 Terra pour les abonnés Premium actifs. Aucun changement global de modèle ni appel automatique en plus. Un message accepté consomme une unité du quota habituel. En cas d'échec fournisseur, les règles de quota existantes restent valables. Aucun test API réel.

- `src/types/galileo.ts` : trois choix, libellés/identifiants et métadonnée facultative de réponse.
- `src/server/aiProvider.ts` : liste autorisée stricte, validation du plan et fournisseur, configuration par requête.
- `src/server/auth.ts` : prise en compte du statut et des dates d'abonnement.
- `server.ts` : validation avant réservation du quota ; transmission du modèle ; modèle effectivement déclaré par le fournisseur enregistré.
- `src/server/db.ts` : migration additive et idempotente (anciennes réponses sans modèle identifié).
- `src/services/api.ts`, `src/components/AssistantView.tsx` : choix visible Premium et libellé persistant par réponse ; défaut au changement de compte/plan.
- `tests/premium.test.ts` : intégration HTTP/SQLite avec fournisseur simulé strict, refus des accès invalides, historique et quota.
- `README.md` : documentation et limites.

Passation : revue indépendante avec code-review-and-quality, puis réception et vérification des corrections avec receiving-code-review ; test local indépendant avec Playwright. Pas de Git ni PR ni déploiement.
