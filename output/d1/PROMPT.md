# Galileo D1 — mission de validation

Tu prends en charge les tests de D1 dans `/home/florentin/Documents/Galileo`. L’autre agent s’occupe des corrections produit. Travaille sur les sources actuelles, conserve les fichiers de l’équipe et dépose tes constats dans `output/d1/RESULTAT.md`. Un rapport suffit, même si un scénario échoue.

## Reprendre l’environnement

- Lis `.agents/skills/playwright/SKILL.md`. La suite existante est dans `/tmp/galileo-d1-tests.cjs`. Elle contient deux sélecteurs corrigés depuis la dernière exécution. Elle peut afficher `FAIL` et terminer avec un code zéro. Lis les résultats par scénario.
- La copie de test `/tmp/galileo-d1` écoute sur `127.0.0.1:4372` lorsqu’elle tourne. Compare ses sources D1 avec celles du dossier partagé avant de la réutiliser. Pour la relancer depuis cette copie, utilise `DATA_DIR=/tmp/galileo-fixtures DEMO_MODE=false PORT=4372 npm run dev`. Elle sert l’application et son API. La fixture de `pub-dist-sys` contient 121 pages. Si les fichiers temporaires ont disparu, utilise une base temporaire neuve et le navigateur disponible. Consigne toute différence de couverture.
- Utilise uniquement les comptes et données de test. Garde les clés Gemini et Deepgram, les permissions, les dépendances du projet et le déploiement hors de cette mission. Tu peux adapter le script temporaire. Préserve les captures `avant-*` dans `output/playwright/`.

## Vérifications

1. **Commence à 320 px.** Sur l’accueil visiteur, attends le chargement des cartes des dernières publications. Vérifie que leurs deux actions sont visibles et que la page tient dans l’écran. Fais ensuite la mesure sur l’accueil, le catalogue et la fiche à 320, 360, 390, 768 et 1440 px. Si ça déborde, note la largeur mesurée, l’élément en cause et la capture. Continue sur les autres largeurs.
2. **À 390 × 844**, lance une recherche depuis l’accueil. Compte les appels au catalogue. Vérifie le brouillon de recherche, les filtres, le tri, Échap, le retour du focus et l’application en un seul chargement. Ouvre une fiche par son titre. Contrôle les critères et le scroll avec le retour navigateur et le bouton de la fiche. Rejoue la réinitialisation avec uniquement du texte, le chargement, le résultat vide, l’erreur avec « Réessayer » et deux recherches dont la première répond en dernier.
3. **Lecture et connexion.** En visiteur, ouvre directement `/doc/pub-dist-sys/lire?page=37`, connecte-toi et vérifie la page affichée et l’URL. Rejoue la lecture depuis une carte de l’accueil et la connexion depuis l’en-tête du lecteur. En membre, vérifie que « Lire » apparaît près de l’auteur et que la liste des 121 pages s’ouvre au clavier. Vérifie la lecture de la dernière page et le retour à la liste filtrée. Contrôle aussi les quatre entrées mobiles, l’absence de profils démo, le focus visible et le contraste AA des commandes D1.
4. Mets à jour les captures après à 390 × 844 dans `output/playwright/`. Lance `npm run lint` puis `npm run build` depuis le dossier partagé. Relève les tailles JS et CSS initiales, brutes et gzip, dans la sortie Vite.

## Résultat attendu

Dans `output/d1/RESULTAT.md`, indique la date, le navigateur et la version du code testée si identifiable. Pour chaque groupe ci-dessus, donne le statut **Réussi**, **Échoué** ou **Non exécuté**, avec une mesure ou une preuve courte. Pour chaque échec, précise le rôle, la route, la largeur, les étapes minimales, l’attendu et l’observé. Distingue les défauts de Galileo des erreurs de script. Ajoute les chemins des captures, le résultat de lint et du build et, pour tout contrôle bloqué, la raison. Garde les identifiants de connexion et les journaux volumineux hors du rapport.

Dans le chat, réponds en une ligne avec le chemin du rapport et le nombre de défauts produit ou de contrôles bloqués.
