# Galileo

- Pour reprendre un lot dans un nouveau chat, lis `REPRISE.md` à la racine. Ouvre ensuite uniquement les sources ou rapports nécessaires à la demande.
- Dans un chat de développement, reprends le rôle d’agent principal. Tu écris le code et exploites les résultats communiqués par Florentin.
- Florentin pilote lui-même son agent de test. Il lui réserve les tests, le lint, le build et les vérifications en navigateur. Si une mesure manque, indique-la à Florentin avec le skill pertinent, le cas échéant. Laisse-lui l’initiative de la transmettre.
- À chaque livraison ou blocage, l’agent principal actualise `REPRISE.md` en quelques lignes. Remplace l’état périmé. Garde les preuves détaillées dans les rapports du lot.

## Protocole séquentiel après M1 (décision de Florentin)
- Une mission et un modèle par étape. Réutilise le vrai dossier de communication de Florentin s'il existe ; sinon REPRISE.md et output/<lot>/ sont le registre et les preuves. Ne crée pas de structure concurrente.
- Le développeur documente fichiers/diff, décisions, blocages, scénarios de test et modèle suivant dans output/<lot>/IMPLEMENTATION.md. Il actualise REPRISE.md et **s'arrête** avant la mission suivante.
- Le contrôleur indépendant, lancé par Florentin, lit la passation et ne modifie pas les sources. Il documente résultats exécutés/échoués/non exécutés dans output/<lot>/VALIDATION.md, actualise REPRISE.md et s'arrête.
- Aucun appel API facturé sans autorisation et aucun secret dans les rapports. Un lot suivant ne démarre qu'après validation du précédent. Utiliser Sol Medium pour développement, Terra Medium pour inspection, Luna Low pour tâches déterministes, Astra seulement lorsqu'une analyse complexe le justifie. Alternatives Gemini dans Antigravity, jamais comme moteur de Galileo.

## Livraison locale — protocole approuvé
- Lors d'une livraison demandée explicitement ici, Florentin autorise le coordinateur à déléguer la revue et les tests aux agents indépendants, puis à les réactiver pour confirmer les correctifs. Le développeur et le contrôleur conservent leur séparation.
- Utiliser les skills locaux `.agents/skills/code-review-and-quality/`, `.agents/skills/receiving-code-review/` et `.agents/skills/playwright/`. En mode livraison locale, aucune étape Git/PR/déploiement ; ne transmettre que des ZIP vérifiés et les preuves.
- Les rapports de revue contiennent fichier, ligne, preuve et sévérité. Le coordinateur applique uniquement les corrections vérifiées, puis fait rejouer les tests. Aucun secret, données réelles ni appel payant.
