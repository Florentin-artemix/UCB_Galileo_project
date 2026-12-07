# P4 · Voix sécurisée et quotas — livraison pour intégration

## Périmètre et corrections

- Les deux routes `POST /api/v1/voice/speak` et `POST /api/v1/voice/token` exigent désormais `requireActiveAccount` : 401 sans session, 403 pour membre en attente. Les comptes suspendus/révoqués ne sont pas authentifiés par le middleware existant (401). Rate limiter par utilisateur conservé. Jeton Deepgram à durée courte conservé.
- Migration SQLite additive `voice_usage(user_id, usage_day, characters)`, plafonds STANDARD 20 000 / PREMIUM 200 000 caractères/jour UTC. Comptage des segments normalisés réellement tentés, en points de code Unicode, avant envoi ; pas de stockage textuel dans le registre. Réservation atomique avant toute synthèse, remboursement des segments jamais tentés si échec partiel, nouvelle réservation pour une tentative de repli Flux. Une tentative au résultat ambigu compte de manière conservatrice ; les métriques internes ne constituent pas une facture fournisseur.
- Cache audio disque + mémoire conservé, désormais cloisonné par compte ; aucun débit sur HIT, y compris génération déjà en vol, une même génération est mutualisée. Max 2 générations distinctes simultanées/compte, 12 globalement dans un processus. Réservations atomiques SQLite protègent les quotas en cas de concurrence inter-processus ; la déduplication et la limite de jobs sont locales à chaque processus. Les entrées cache anciennes (clé non cloisonnée) ne sont plus utilisées.
- Le fractionnement limite également les mots sans espace à 1800 points de code et préserve les caractères Unicode. Les redirections des appels Deepgram sont bloquées.
- Taille exacte du fichier en octets (Blob.size et Content-Length) affichée dans lecteur/fiche et assistant ; en l'absence de réseau, voix française locale uniquement si le navigateur expose une voix `localService`. Si aucune voix locale, état explicite ; la dictée Deepgram n'est jamais annoncée disponible hors ligne. Le cache client est cloisonné par jeton de session et effacé lors de la lecture après changement de session. Un contrôle réel sur téléphone reste nécessaire ; le cache audio mémoire n'est pas un téléchargement hors ligne.
- Défaut de quota IA signalé par Code Review : migration `ai_message_usage(user_id, usage_day, message_count)`, reprise des messages historiques (max avec compteur durable); réservation et insertion du message dans une transaction avant tout appel payant; supprimer une conversation ne restitue plus son quota. Les tentatives de messages déjà enregistrées, même si le fournisseur échoue, comptent comme dans D1. Limites propres au plan IA existant conservées.

## Fichiers modifiés

- `server.ts` : import dailyUsage, transaction quota message, routes voix.
- `src/server/db.ts` : deux tables et reprise des anciens compteurs après seed/migration.
- `src/server/auth.ts` : lecture du compteur persistant IA.
- `src/server/dailyUsage.ts` : NOUVEAU ; opérations atomiques.
- `src/server/voiceService.ts` : quota, cache, concurrence, segmentation, redirections.
- `src/services/voiceClient.ts` : récupération audio retourne `{ url, sizeBytes }` (nom de fonction inchangé pour limiter le diff) ; helpers voix locale.
- `src/components/VoiceAudioPlayer.tsx` : poids, états, protection réponses obsolètes.
- `src/components/AssistantView.tsx` : uniquement zones voix (imports, état, fonctions playback, rendu).
- `tests/p4.test.ts` : NOUVEAU ; fixtures unitaires et serveur HTTP réel préchargé avec fournisseurs simulés.
- Ce rapport.

## Tests exécutés dans copie isolée

- `node --import tsx --test tests/p4.test.ts` : **8/8 réussis**. Auth anonyme 401 / compte en attente 403 sur les deux routes ; audio 5 octets, en-têtes et jeton simulé ; suppression conversation et quota durable via vrai serveur HTTP ; backfill ; standard/premium/cache ; normalisation ; échec partiel ; fallback flux ; concurrence ; voix française locale simulée.
- `npm run lint` : réussi.
- `npm run build` : réussi ; avertissement connu chunk > 500 kB (D4).
- Aucun appel réel aux API, aucun dépôt, déploiement ou donnée réelle.
- Non exécutés : écoute Deepgram réelle, dictée au microphone réel, écoute locale sur appareil, mobile UI Playwright, exercices P4 avec intégration finale P5–D4 ; contrôleur indépendant à relancer. Le token STT n'impose pas un quota temporel fournisseur : hors périmètre du quota caractères de synthèse, limiter les sessions STT côté fournisseur avant usage massif.

## Passation

Intégration via agent principal (fusion des zones server/db/assistant avec les autres lots), puis agent contrôleur. Rejouer `node --import tsx --test tests/p4.test.ts` après fusion ; si schéma de sortie assistant change en D2, adapter la réponse simulée uniquement. Le test HTTP utilise des comptes fixtures temporaires, jamais des comptes réels. Vérifier notamment que les tests ne dépendent pas de l'activation des comptes de démonstration dans le futur code de production, et retester poids/lecture locale sur navigateur. Aucun modèle suivant ne doit produire de génération payante.
