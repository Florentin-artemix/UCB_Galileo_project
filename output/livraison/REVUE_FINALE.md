# Revue finale indépendante — intégration Galileo (lecture seule)

**Objet.** Revue selon code-review-and-quality (correction, sécurité, performance, maintenabilité, tests) du projet central intégré P4–P7 / D2–D4, en ciblant P4, P5, D2, migration et interfaces partagées. Aucun Git, PR, déploiement, appel API réel, modification de source ou de données réelles. Les constats ci-dessous désignent le code relu avant réception des corrections éventuelles.

## Corrections requises confirmées

### RF-01 — Important : la question « Interroger ce livre » peut être envoyée sans le livre

- **Fichier et lignes :** `src/components/AssistantView.tsx:1155–1159`, `436–465`, `496–525`.
- **Preuve statique reproductible :** le clic lance `handleQuickAttachSuggestedBook(rec.id, rec.title)` (async) sans attendre, puis `handleSend(...)`. Sans conversation sélectionnée, chaque fonction lit le même état React vide et exécute indépendamment `api.createConversation` avant toute résolution de la première promesse. L'une crée une conversation avec publication, l'autre crée une conversation sans publication et appelle `api.sendMessage` sur cette dernière. Dans une conversation existante, rien n'impose l'achèvement du POST d'association avant le POST message. En plus, la fonction d'association absorbe les erreurs : le message peut partir malgré un échec d'association. La réponse peut donc ne pas étudier le document sélectionné, et deux conversations peuvent être créées.
- **Correction attendue :** rendre l'action séquentielle et atomique du point de vue de l'UI : obtenir explicitement l'identifiant de la conversation après association réussie (ou création avec le livre), puis envoyer la question sur cet identifiant. Ne pas compter sur une mise à jour asynchrone de l'état React pour transmettre l'identifiant. Empêcher les doubles clics pendant la séquence et ne pas envoyer si l'association échoue. Rejouer un test avec délais simulés, sans modèle payant.
- **Périmètre :** défaut hérité, mais directement lié à D2 (continuité étude du document / assistant).

### RF-02 — Important, confidentialité : la dictée peut démarrer après annulation

- **Fichier et lignes :** `src/services/voiceClient.ts:155–215` (démarrage asynchrone), `229–250` (ouverture), `378–407` (arrêt) ; `src/components/AssistantView.tsx:158–164` (arrêt au démontage), `392–425` (bouton micro).
- **Preuve :** `start()` attend `getUserMedia` puis `api.voiceToken` sans recontrôler une annulation. `stop(false)` appelle cleanup mais il n'existe pas encore de `this.stream` si la permission microphone est toujours en attente. Quand la promesse se résout, le démarrage reprend et peut transmettre le flux après navigation ou arrêt volontaire. Le même problème existe pendant la demande de jeton ; une tentative de repli peut aussi rouvrir un socket après arrêt.
- **Vérification locale exécutée (aucun réseau) :** `getUserMedia` à résolution contrôlée ; `api.voiceToken` remplacée par une fonction factice ; le constructeur WebSocket est factice et lève une exception. Appel `start()`, puis `stop(false)`, puis résolution de la permission micro. Résultat exact :
  ```json
  {"statuses":["connecting","idle","idle"],"tokenCalls":1,"socketCalls":2,"trackStops":1}
  ```
  Le test ne transmet aucun son ; il démontre que le démarrage, la demande de jeton et les deux tentatives de connexion ont malgré tout lieu **après** l'arrêt. Avec un socket disponible, le callback d'ouverture appelle la capture audio.
- **Correction attendue :** identifiant de génération / drapeau d'annulation contrôlé après chaque attente et dans chaque callback de socket ; arrêter les tracks obtenues tardivement, interrompre le jeton ou ignorer sa réponse, fermer les sockets obsolètes, interdire le fallback après annulation. Tester les deux étapes d'attente et le démontage ; zéro appel jeton/socket après annulation préalable de la permission.
- **Périmètre :** sécurité et fonctionnement voix P4.

## Conformités constatées statiquement

| Zone | Éléments vérifiés | Conclusion de revue |
| --- | --- | --- |
| Quotas voix P4 | `server.ts:2218–2288` ; `src/server/voiceService.ts:197–276` ; `src/server/dailyUsage.ts` | Authentification du compte actif, limite par utilisateur, réservation atomique des caractères avant synthèse, remboursement des segments non tentés, cache par compte et déduplication des requêtes. Pas de clé Deepgram longue durée fournie au navigateur dans le flux normal. |
| Quota IA | `server.ts:1315–1324`, `src/server/dailyUsage.ts` | Réservation + insertion message utilisateur avant appel fournisseur ; durée journalière indépendante de la suppression d'une conversation. |
| P5 | `server.ts:751–816` et `1741–1777` | Authentification/permission/propriétaire contrôlés, transition correction depuis attente, motif obligatoire, recontrôle de statut avant transaction, version de fichier unique, pages remplacées avec conservation ID et journal, notification et décision transactionnelles. Aucun nouveau contournement de ces contrôles confirmé. |
| D2 | `src/utils/readerPages.ts:3–27`, `server.ts:1362–1405` | Pages physiques lacunaires non remplacées par une page voisine ; distinction citation / suggestion et page nulle pour suggestion à la persistance. |
| Intégration DB | `src/server/db.ts:410–421`, `457–465` ; tables usages et décisions | Migration additive de type de source, traitement des marqueurs hérités, compteurs repris par maximum. Index de recherche D4 couplé aux pages via déclencheurs ; pas d'incohérence additionnelle confirmée lors de cette revue. |
| Cache voix côté client | `src/services/voiceClient.ts:4–40` | Purge lorsque le jeton change ; rejet de réponse audio obsolète ; cache borné. |
| Maintenabilité | Lots et rapports séparés, API existantes conservées | Aucun autre écart requis confirmé dans le temps de revue imparti. |

## Limites et non-exécutés

- Cette revue n'est pas un second rejeu de la batterie complète de tests navigateur et intégration ; le contrôleur indépendant les réalise séparément. Aucune validation de livraison totale annoncée ici.
- Aucun test de modèle réel, Deepgram réel, micro réel, voix locale réelle, R2 réel, ou rendu natif du PDF sur téléphone. La reconnaissance de l'absence d'information par un modèle réel ne peut pas être attestée par un mock.
- D2 ne peut pas retrouver le total de pages vides finales omises dans un ancien index sans réindexation ; ne pas fabriquer de numéro ou d'extrait.
- La durée d'utilisation STT n'est pas couverte par le quota de caractères TTS (limite documentée P4), à contrôler côté fournisseur avant usage massif. Cela ne justifie pas d'appeler un fournisseur pour ce contrôle local.
- P5 peut laisser un blob sans référence si l'écriture stockage réussit puis la transaction échoue ; l'ancien document reste intact. Risque de maintenance connu, pas de perte de donnée confirmée.
- Erreurs fournisseur détaillées: à traiter comme un risque de durcissement, mais aucune fuite effective de secret démontrée ; pas classée comme anomalie confirmée.
- Les numéros de lignes réfèrent à la version relue ; ils peuvent changer après réception des corrections.

**Passation :** RF-01 et RF-02 transmis à l'intégrateur. Rejouer les tests concernés et enregistrer leur résultat après correction. Rapport seul modifié ; arrêt de l'agent de revue.
