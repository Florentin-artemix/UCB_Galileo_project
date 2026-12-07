# Revue indépendante — choix de modèle Premium

**Méthode :** skill local `code-review-and-quality`, lecture seule des différences entre `Galileo-M1-controle` et `Galileo-premium` (sans Git ni PR). Contrôle des sources, des appelants, des guards, et de la première trace de tests ; aucun appel externe, aucune lecture de secret, aucun changement de source par le contrôleur.

## Verdict initial : corrections requises

### R1 — Requis : conserver les quotas nuls des comptes en attente

- **Régression**, `src/server/auth.ts:81-84,134-136`. Le nouveau prédicat du LEFT JOIN ne retient que les abonnements actifs dans leur période de validité, ce qui est correct pour les privilèges Premium. En revanche, une inscription non-étudiante crée explicitement un utilisateur et un abonnement PENDING, avec zéro document et zéro message (`server.ts:222-224,249-251`). Cette ligne est maintenant exclue ; le fallback de `loadUserById` indique 2 documents et 30 messages aux comptes PENDING, contre 0/0 auparavant. Le tableau de bord expose notamment `user.maxAttachedDocs` (`src/components/DashboardAndAdminViews.tsx:374-376`).
- **Impact :** information de quota trompeuse pour les comptes PENDING. Il ne s'agit pas d'un contournement d'accès : `requireActiveAccount` refuse ces utilisateurs (`src/server/auth.ts:227-247`).
- **Correction :** conserver 0/0 pour les comptes PENDING dès la construction du profil, y compris lorsque la jointure ne trouve aucun abonnement actif. Conserver le comportement Standard 2/30 des comptes actifs sans abonnement actif. Ajouter un test du profil avant activation, puis après activation.

### R2 — Requis : modèle choisi obsolète lors d'un envoi vocal

- **Régression**, `src/components/AssistantView.tsx:417-430,448-482,993-1005`. Le callback asynchrone `onEndOfTurn` du micro capture `handleSend` au moment de la création du recognizer. Cette fermeture utilise `selectedModel` capturé à cet instant. Le menu reste cependant modifiable durant connecting/listening/stopping puisqu'il est désactivé seulement pendant `sending`. Déroulement : commencer la dictée avec Sol choisi ; avant fin du tour, sélectionner Luna ; le callback déjà enregistré envoie Sol alors que Luna est désormais affiché. `src/services/voiceClient.ts:292-299,406-425` confirme que le callback peut être exécuté bien après son enregistrement.
- **Impact :** recours à un autre modèle, potentiellement plus coûteux, que celui choisi au moment de l'envoi.
- **Correction :** lire le modèle courant via une référence synchronisée à chaque choix, ou bloquer explicitement la sélection sur toute la durée du cycle vocal (connecting, listening, stopping), comme pour sending, afin de garantir un choix stable entre enregistrement et envoi. Tester le comportement ainsi retenu sans API vocale payante.

### V1 — Contrôle manquant : test Premium non vert au premier passage

- **Preuve** : `output/premium/test-premium.log` rapporte un échec à `tests/premium.test.ts:76` (1 !== 0). Il existe des conversations/messages dans les fixtures de démonstration ; le compteur durable est initialisé à partir de ces messages (`src/server/db.ts:468`). Ce test suppose un compteur nul initial, à tort lorsque les fixtures sont incluses.
- Corriger l'oracle par des compteurs de référence initiaux puis des deltas (rejet = +0 ; envoi accepté = +1), et ajuster le test du plafond. La trace observée lors de la revue n'est pas une preuve d'échec du contrôle des permissions lui-même. Faire rejouer le test corrigé et la suite complète.

## Axes contrôlés

| Axe | Éléments vérifiés |
|---|---|
| Exactitude | Les choix sont partagés dans `src/types/galileo.ts:3-12` ; le résolveur valide strictement DEFAULT/SOL/TERRA, utilise la config existante pour DEFAULT et ne crée qu'une config éphémère par requête pour Sol/Terra (`src/server/aiProvider.ts:110-125`). Identité du modèle issue du retour fournisseur (`:778-782,909-913,1903-1904`) et persistée sur l'assistant (`server.ts:1375-1377`), ancienne conversation compatible via colonne nullable et migration additive (`src/server/db.ts:234-235,411-415`). La saisie vocale fait l'objet de R2. |
| Sécurité | Le token est vérifié et le profil relu à chaque requête (`src/server/auth.ts:202-208`), compte actif et conversation propre exigés (`server.ts:1267-1282`). L'abonnement expiré, annulé ou futur ne donne pas accès aux choix avancés. Le modèle arbitraire est refusé, ainsi que les choix avancés Standard et les fournisseurs non OpenAI. Validation avant réservation atomique (`server.ts:1312-1339`) ; refus = aucune réservation, aucune requête fournisseur. Endpoint OpenAI inchangé, fixé localement, redirects bloquées (`src/server/aiProvider.ts:641-652`). Aucune entrée modèle interpolée dans une requête SQL. |
| Lisibilité | Types et table de choix simples, libellé partagé, contrôle d'accès isolé dans une fonction ; quelques lignes dans les gros fichiers préexistants, mais changement circonscrit et sans duplication de la décision Premium. |
| Architecture | Aucun nouveau provider, nouveau package, ou chemin d'exécution documentaire alternatif. Réutilise factory, JSON schema strict, garde-fous documentaires et quota quotidien existants. Le chemin `providerConfig` est injecté par le serveur à partir de la résolution autorisée (pas depuis le JSON client). |
| Performance | Résolution de la config une fois par envoi comme précédemment, aucune requête IA supplémentaire, pas de boucle ni de N+1 supplémentaire. Le JOIN utilise la clé UNIQUE user_id. Le coût relatif et la latence réels des modèles restent à observer en production après autorisation. |

## Vérification nécessaire avant clôture

- Première trace lint verte consultée ; première trace du test ciblé rouge (V1) au moment de la revue. Les tests et le build définitifs relèvent du contrôleur de livraison.
- Tests à couvrir : Standard choix avancés refusés ; Premium actif Luna, Sol, Terra, retour au défaut ; choix arbitraire ; expiration, annulation, début futur ; quota durable ; modèle réellement sélectionné dans le payload et persisté ; config globale inchangée ; fournisseur non OpenAI ; R1 et R2 ; vérification mobile.
- La mutation de source demandée à titre général par le skill n'a pas été réalisée : la mission est strictement en lecture seule. Le test d'accès refusé conditionne directement les guards modifiés. Aucune mutation des sources ni données réelles.
- Les identifiants techniques codés correspondent à GPT-6.2 Sol et GPT-6.1 Terra. L'accès de la clé de production à ces modèles et la qualité réelle des réponses ne sont pas démontrés par les mocks ; les appels payants ne sont pas autorisés.
- Conformité finale conditionnée à la réception technique R1/R2, V1 et nouveaux contrôles vérifiés. **Ne pas présenter cette revue initiale comme une validation finale.**
