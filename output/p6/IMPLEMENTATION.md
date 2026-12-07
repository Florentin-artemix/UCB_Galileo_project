# P6 — PDF Range sur stockage local et R2

## Réalisation
- `src/server/pdfRange.ts` : parse une plage bytes simple, bornes ouvertes/suffixe/fin au-delà de EOF, invalide ou multiple => 416 (multipart non implémenté).
- `src/server/storageProvider.ts` : ouvre le fichier local en flux via FileHandle ; taille réelle par stat. R2 si miroir absent : HEAD signé puis GET signé sur la plage exacte, validation explicite du 206/Content-Range/Content-Length. Refuse une réponse complète 200 sur petite plage et annule son corps. Lecture entière en flux également ; plus de recopie locale automatique des objets téléchargés R2 (les sauvegardes possèdent toujours leur miroir local).
- `server.ts`, route GET/HEAD /api/v1/publications/:id/file : accès et rôle existants inchangés ; 200 sans Range, 206 et Content-Range / Accept-Ranges / Content-Length exacts, 416 bytes */N, no-store et no-referrer. If-Range ignoré (sans validateur fort), download=1 préservé.

## Tests
- `node --import tsx --test tests/p6.test.ts` : 3/3 PASS. Nettoyage base temporaire. Cas R2 entièrement mocké (HEAD+GET signé, réponse invalide refusée) ; aucun appel payant.
- `output/p6/http-fixture.mjs` contre serveur local isolé : visiteur 401, 200 PDF 5013 octets, 206 bytes 0-9 exact 10 octets, 10- 5003 octets, -10 10 octets, 416 invalide, HEAD sans corps. Fournir le compte via `TEST_EMAIL` et `TEST_PASSWORD` ; définir `DEMO_ACCOUNT_PASSWORD` au lancement du serveur isolé pour initialiser le mot de passe correspondant. Aucun mot de passe n'est hardcodé dans le dépôt. Log associé.
- lint/build réussis dans copie isolée.
- R2 réel / réseau lent et profil de latence sur gros PDF : NON EXÉCUTÉS (pas de clé requise dans cette livraison). Le gain en octets sur fixture partielle est 5003 octets (99,8%). Prochaine validation indépendante de l'intégration requise.

## Précaution intégration
Aucun secret ni donnée réelle. Le script utilise la fixture Aline ; avec le blocage de login démo en production du coordinateur, préparer sur DATA_DIR temporaire un compte fictif non-démo, ou changer exclusivement le flag fixture is_demo dans cette base jetable. Le script de contrôle peut aussi être lancé sur le serveur de développement isolé. Aucun Git ni déploiement.
