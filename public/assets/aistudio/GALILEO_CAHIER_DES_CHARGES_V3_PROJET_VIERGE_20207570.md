# GALILEO — Cahier de construction intégral
## Plan directeur ultra détaillé pour Google AI Studio
**Version :** 3.0 — 9 novembre 2026  
**Nature du projet :** nouveau produit, nouveau dépôt et nouvelle base technique  
**Point de départ :** aucun code ni système applicatif préexistant

> **DÉCISION DE CADRAGE — À RESPECTER SANS EXCEPTION**
>
> GALILEO est un **nouveau projet à construire intégralement depuis zéro**. Le travail commence dans un nouveau dossier et un nouveau dépôt Git vides. Il n'existe aucun frontend, backend, schéma SQL, base de données, endpoint, composant, système d'authentification, service métier ou déploiement à reprendre. Il ne faut donc ni auditer, ni corriger, ni migrer, ni refactoriser une ancienne application.
>
> Les éléments déjà discutés et la maquette Figma servent uniquement à définir **le produit à construire, ses fonctionnalités, ses rôles, ses parcours et son apparence**. Ils ne constituent pas une base de code. Google AI Studio doit créer tous les fichiers, toute l'architecture, les migrations, les tests et la documentation nécessaires.
>
> Toute proposition qui suppose l'existence d'un ancien projet est hors périmètre. Toute fonctionnalité doit être conçue puis implémentée dans cette nouvelle base.

---

# 0. Instruction fondamentale à Google AI Studio

Tu dois construire **GALILEO depuis zéro**. Le dépôt, le dossier de travail ou l'espace de développement est vierge. Il ne faut donc pas supposer qu'un frontend, un backend, une base de données, des composants, des routes, des API, des migrations ou des fichiers existent déjà.

**Interdictions absolues :**
- Ne demande pas de rechercher ou de corriger un ancien projet.
- Ne prétends pas réutiliser du code, des composants, des endpoints ou des schémas de base de données préexistants.
- Ne crée pas de fausses intégrations qui donnent l'impression que des fonctions sont opérationnelles.
- Ne remplace pas une vraie persistance par des données en mémoire ou du `localStorage` pour les fonctions métier.
- Ne présente pas un chatbot simulé comme une intelligence artificielle connectée.
- Ne laisse pas de boutons décoratifs sans comportement défini.
- Ne révèle jamais à l'utilisateur final les détails internes de l'IA ou de l'indexation documentaire.

Commence par définir l'architecture, les conventions, le modèle de données et le plan de livraison. Ensuite, génère réellement le projet, les fichiers, les migrations, les tests et la documentation. Si une décision dépend d'une clé ou d'un service externe indisponible, construis l'adaptateur et documente précisément la configuration nécessaire, sans inventer de secret ni prétendre que l'intégration a été testée.

**Règle de qualité :** chaque fonctionnalité doit être classée comme `implémentée et testée`, `implémentée mais non configurée`, `prototype visuel` ou `à faire`. Ne jamais confondre ces états.

---

# 1. Vision du produit

## 1.1 Présentation

GALILEO est une plateforme académique de ressources, de lecture et d'apprentissage. Elle permet aux membres de découvrir des publications, consulter des documents, organiser leurs lectures, poser des questions à un assistant conversationnel à partir de leurs documents, participer à une communauté et suivre des activités pédagogiques.

L'expérience doit être cohérente sur ordinateur, tablette et téléphone. Le mobile n'est pas une version réduite du desktop : c'est une expérience complète avec une navigation, un chatbot et des interactions pensées pour le tactile.

## 1.2 Objectifs principaux

1. Rendre les ressources académiques faciles à découvrir.
2. Permettre la lecture et la consultation des documents.
3. Fournir un chatbot réellement utilisable sur mobile et desktop.
4. Permettre d'ajouter un ou plusieurs livres à une conversation directement depuis la bibliothèque.
5. Faire comprendre à l'utilisateur quels documents sont associés à la conversation active.
6. Organiser les parcours par rôle sans mélanger abonnement et autorisations administratives.
7. Fournir une expérience accessible, rapide, sécurisée et maintenable.

## 1.3 Principes UX non négociables

- Interface claire, moderne, académique et rassurante.
- Priorité au contenu, à la lecture et à la recherche.
- Navigation mobile au pouce, zones tactiles suffisamment grandes.
- Chat accessible sans devoir ouvrir une page desktop.
- Ajout de livres à une conversation en quelques gestes.
- Contexte documentaire visible et modifiable.
- États de chargement, d'erreur, de vide et de succès toujours prévus.
- Langue initiale : français. Prévoir une architecture permettant d'ajouter d'autres langues.
- Ne jamais afficher des termes techniques internes tels que RAG, embeddings, chunks, OCR, vectorisation, indexation ou pipeline dans l'interface utilisateur.

## 1.4 Ce que GALILEO n'est pas

- Ce n'est pas uniquement un lecteur PDF.
- Ce n'est pas seulement un moteur de recherche.
- Ce n'est pas un chatbot générique sans contexte.
- Ce n'est pas un réseau social généraliste.
- Ce n'est pas une plateforme où Premium donne automatiquement des droits de modération ou d'administration.

---

# 2. Périmètre fonctionnel

Les fonctionnalités ci-dessous constituent le périmètre cible. Elles doivent être livrées progressivement et reliées à des règles métier explicites.

## 2.1 Espace public

- Page d'accueil présentant GALILEO, ses avantages et les ressources accessibles.
- Catalogue public limité aux informations autorisées.
- Recherche et filtres publics selon les règles de visibilité.
- Pages de connexion et d'inscription.
- Pages d'information : à propos, aide, confidentialité, conditions d'utilisation.
- Pages d'erreur 404 et accès refusé.

## 2.2 Espace membre

- Tableau de bord personnalisé.
- Profil et paramètres.
- Bibliothèque et catalogue.
- Recherche, filtres, tri et pagination.
- Fiche détaillée d'une publication.
- Lecteur PDF/document lorsque le format et les droits le permettent.
- Favoris.
- Historique de lecture.
- Notifications.
- Conversations avec l'assistant IA.
- Communauté : liste des sujets, détail, création et réponses, selon les permissions.
- Blog et événements, selon les contenus disponibles.
- Parcours d'apprentissage et quiz si les contenus pédagogiques correspondants sont administrables.
- Gestion de l'abonnement et consultation des limites du compte.

## 2.3 Assistant conversationnel

- Liste des conversations.
- Création d'une conversation.
- Renommage et archivage/suppression selon les règles produit.
- Envoi de messages.
- Réponses en streaming si le fournisseur IA et l'infrastructure le permettent.
- Historique persistant.
- Indication de l'état de génération.
- Affichage des erreurs et possibilité de réessayer.
- Sources documentaires attachées aux réponses lorsqu'elles sont disponibles.
- Ajout d'un ou plusieurs livres depuis la bibliothèque à la conversation.
- Retrait d'un livre du contexte de conversation.
- Conservation du contexte attaché à une conversation.
- Séparation claire entre conversation générale et conversation fondée sur des documents.

## 2.4 Espace Premium

Les avantages Premium doivent être définis par une matrice de droits et de quotas configurable. Exemples à activer uniquement si le modèle économique les valide :
- limites de conversations ou de messages plus élevées ;
- nombre supérieur de documents attachés ;
- outils d'étude avancés ;
- historique ou organisation enrichis.

Le statut Premium est un **droit commercial**, pas un rôle de confiance. Il ne confère jamais automatiquement les permissions de modérateur ou d'administrateur.

## 2.5 Modération

- Tableau de bord de modération.
- File de contenus signalés ou en attente de revue.
- Consultation du contenu et de son contexte.
- Décision : approuver, rejeter, masquer ou demander une correction, uniquement si ces états sont définis dans le modèle métier.
- Motif obligatoire pour les décisions sensibles.
- Historique des décisions.
- Gestion des signalements.
- Journal d'audit des actions de modération.

## 2.6 Administration

- Tableau de bord d'administration.
- Gestion des utilisateurs.
- Gestion des rôles et permissions.
- Gestion des publications et métadonnées.
- Gestion des catégories et taxonomies.
- Gestion des contenus éditoriaux et événements.
- Gestion des abonnements, quotas et paramètres.
- Consultation des journaux d'audit.
- Paramètres des intégrations externes.

---

# 3. Rôles, droits et séparation des responsabilités

## 3.1 Rôles applicatifs

Modéliser au minimum les rôles suivants :
- `VISITOR` : utilisateur non authentifié.
- `MEMBER` : membre authentifié standard.
- `MODERATOR` : membre disposant de permissions de modération.
- `ADMIN` : administrateur de la plateforme.

Le rôle `MEMBER` peut avoir un niveau d'abonnement `STANDARD` ou `PREMIUM`. Le niveau d'abonnement ne doit pas être confondu avec le rôle.

## 3.2 Modèle d'autorisation

Mettre en place une autorisation côté backend, avec :
- authentification ;
- rôles ;
- permissions granulaires ;
- contrôle d'accès aux ressources ;
- contrôle des quotas et abonnements ;
- vérification de propriété d'une ressource ;
- journalisation des actions sensibles.

Exemples de permissions à formaliser :
- `publication.read`
- `publication.submit`
- `publication.manage`
- `conversation.create`
- `conversation.read.own`
- `conversation.delete.own`
- `conversation.message.send`
- `moderation.queue.read`
- `moderation.decision.create`
- `user.read`
- `user.manage`
- `role.manage`
- `subscription.manage`
- `audit.read`

Le frontend peut masquer une action non autorisée, mais **le backend doit toujours vérifier l'autorisation**.

## 3.3 Matrice de navigation indicative

| Zone | Visiteur | Membre Standard | Membre Premium | Modérateur | Administrateur |
|---|---:|---:|---:|---:|---:|
| Accueil public | Oui | Oui | Oui | Oui | Oui |
| Catalogue public | Oui, limité | Oui | Oui | Oui | Oui |
| Bibliothèque complète selon droits | Non/limité | Oui | Oui | Oui | Oui |
| Chat général | Selon politique | Oui, quota standard | Oui, quota Premium | Oui | Oui |
| Chat avec livres | Selon politique | Selon quota | Selon quota supérieur | Selon droits | Selon droits |
| Favoris et historique | Non | Oui | Oui | Oui | Oui |
| Communauté | Lecture publique/limitée | Oui | Oui | Oui | Oui |
| Modération | Non | Non | Non par défaut | Oui | Oui |
| Administration | Non | Non | Non | Non | Oui |

Cette matrice est une base de conception : finaliser les limites exactes avant d'implémenter les contrôles d'accès.

---

# 4. Architecture technique recommandée

Construire une architecture simple, modulaire et déployable. Ne pas introduire de microservices prématurément.

## 4.1 Stack proposée

### Frontend
- React 19.
- TypeScript en mode strict.
- Vite.
- React Router.
- Tailwind CSS ou un système de composants cohérent.
- TanStack Query pour les données serveur.
- React Hook Form et Zod pour les formulaires et validations.
- Axios ou `fetch` via un client HTTP centralisé.
- Bibliothèque d'icônes cohérente.
- Tests : Vitest, React Testing Library et Playwright.

### Backend
- Java 21.
- Spring Boot 3.x.
- Spring Web.
- Spring Security.
- Spring Data JPA.
- Bean Validation.
- Spring Actuator.
- Flyway.
- PostgreSQL.
- pgvector uniquement si la recherche sémantique documentaire est retenue.
- Tests : JUnit 5, Mockito, Spring Boot Test et Testcontainers.

### Stockage et fichiers
- Stockage objet compatible S3 ou Cloudflare R2 pour les fichiers PDF.
- Métadonnées des fichiers en PostgreSQL.
- Accès aux fichiers via des URL signées ou un contrôleur sécurisé.
- Ne jamais exposer un bucket privé publiquement.

### IA
- Fournisseur IA configurable par variables d'environnement.
- Un adaptateur backend isolant le fournisseur choisi.
- Clé API exclusivement côté serveur.
- Gestion du timeout, des limites, des erreurs et des coûts.
- Streaming si supporté.
- Journalisation sans enregistrer inutilement le contenu privé des conversations.

### Déploiement
- Frontend et backend déployables indépendamment.
- PostgreSQL managé ou instance administrée avec sauvegardes.
- Stockage objet externe.
- HTTPS obligatoire en production.
- Secrets dans les variables d'environnement ou un gestionnaire de secrets.

**Important :** cette stack est la proposition de référence pour une construction vierge. Si Google AI Studio impose une contrainte d'exécution ou si le développeur choisit un autre hébergement, documenter l'écart avant de modifier les choix.

## 4.2 Architecture logique

```text
Navigateur / Application mobile web
              |
              v
      React + TypeScript
              |
        API HTTPS / JWT
              |
              v
       Spring Boot API
       |      |       |
       |      |       +---- Adaptateur fournisseur IA
       |      |
       |      +------------ Stockage objet PDF
       |
       +------------------- PostgreSQL
                            |
                            +-- comptes et permissions
                            +-- publications et métadonnées
                            +-- conversations et messages
                            +-- favoris et historique
                            +-- modération et audit
                            +-- données pédagogiques
                            +-- vecteurs documentaires si activés
```

## 4.3 Organisation du dépôt

Créer un monorepo simple :

```text
galileo/
├── README.md
├── .gitignore
├── .editorconfig
├── .env.example
├── docs/
│   ├── PRODUCT_SCOPE.md
│   ├── ARCHITECTURE.md
│   ├── DATA_MODEL.md
│   ├── API_CONTRACT.md
│   ├── SECURITY.md
│   ├── AI_ASSISTANT.md
│   ├── UX_FLOWS.md
│   └── DEPLOYMENT.md
├── frontend/
│   ├── package.json
│   ├── vite.config.ts
│   ├── tsconfig.json
│   ├── public/
│   └── src/
│       ├── app/
│       ├── assets/
│       ├── components/
│       ├── features/
│       ├── layouts/
│       ├── pages/
│       ├── routes/
│       ├── services/
│       ├── hooks/
│       ├── lib/
│       ├── types/
│       └── styles/
├── backend/
│   ├── pom.xml
│   └── src/
│       ├── main/java/.../
│       │   ├── config/
│       │   ├── security/
│       │   ├── common/
│       │   ├── users/
│       │   ├── publications/
│       │   ├── storage/
│       │   ├── conversations/
│       │   ├── assistant/
│       │   ├── favorites/
│       │   ├── readinghistory/
│       │   ├── community/
│       │   ├── moderation/
│       │   ├── administration/
│       │   ├── subscriptions/
│       │   └── notifications/
│       └── main/resources/
│           ├── application.yml
│           └── db/migration/
└── infra/
    └── deployment/
```

Adapter les packages à la structure réelle générée, mais conserver une séparation par domaine métier.

---

# 5. Identité visuelle et système de design

## 5.1 Direction artistique

Créer une interface :
- académique sans être austère ;
- contemporaine, minimaliste et lisible ;
- avec une hiérarchie typographique forte ;
- avec des cartes sobres et des espacements généreux ;
- avec des contrastes accessibles ;
- cohérente sur toutes les pages.

Ne pas inventer un logo complexe si aucun logo officiel n'est fourni. Créer un logotype textuel temporaire facilement remplaçable.

## 5.2 Tokens

Définir des tokens centralisés :
- couleurs de marque ;
- couleurs de fond et surfaces ;
- couleurs de texte ;
- couleurs de bordure ;
- états success, warning, danger et info ;
- rayons ;
- ombres ;
- espacements ;
- tailles typographiques ;
- largeurs de contenu ;
- breakpoints.

Ne pas disperser des valeurs arbitraires dans les composants.

## 5.3 Responsive

Définir et tester au minimum :
- petit mobile : 320–374 px ;
- mobile standard : 375–430 px ;
- grand mobile : 431–767 px ;
- tablette : 768–1023 px ;
- desktop : 1024–1439 px ;
- grand écran : 1440 px et plus.

Éviter les largeurs fixes qui provoquent un débordement horizontal. Les tableaux complexes doivent devenir des listes ou cartes sur mobile.

## 5.4 Accessibilité

- Contraste WCAG AA visé.
- Navigation clavier.
- Focus visible.
- Labels explicites.
- Boutons avec noms accessibles.
- Zones tactiles confortables.
- Alternatives textuelles pour les images informatives.
- Ne pas communiquer un état uniquement par la couleur.

---

# 6. Cartographie des écrans

## 6.1 Public

1. Accueil.
2. Connexion.
3. Inscription.
4. Mot de passe oublié.
5. Réinitialisation du mot de passe.
6. Catalogue public.
7. Détail public d'une publication.
8. À propos.
9. Aide et FAQ.
10. Confidentialité et conditions.
11. Page non trouvée.
12. Page accès refusé.

## 6.2 Membre — desktop

1. Tableau de bord.
2. Bibliothèque.
3. Résultats de recherche.
4. Filtres avancés.
5. Détail d'un livre.
6. Lecteur PDF.
7. Chat — liste des conversations.
8. Chat — conversation vide.
9. Chat — conversation avec messages.
10. Chat — conversation avec documents attachés.
11. Favoris.
12. Historique de lecture.
13. Notifications.
14. Profil.
15. Paramètres.
16. Communauté.
17. Détail d'un sujet.
18. Création d'un sujet.
19. Blog.
20. Détail d'un article.
21. Événements.
22. Détail d'un événement.
23. Parcours d'apprentissage.
24. Détail d'un parcours.
25. Quiz.
26. Résultat d'un quiz.
27. Abonnement et limites.

## 6.3 Membre — mobile

Les écrans mobiles doivent être conçus explicitement, et pas seulement obtenus par réduction des écrans desktop :

1. Accueil mobile.
2. Connexion et inscription.
3. Tableau de bord mobile.
4. Navigation principale mobile.
5. Bibliothèque mobile.
6. Recherche et filtres en panneau/bottom sheet.
7. Fiche d'un livre mobile.
8. Lecteur PDF mobile.
9. Chat mobile — liste des conversations.
10. Chat mobile — conversation vide.
11. Chat mobile — conversation active.
12. Chat mobile — panneau d'ajout de livres.
13. Chat mobile — documents attachés.
14. Favoris mobile.
15. Historique mobile.
16. Notifications mobile.
17. Profil et paramètres mobile.
18. Communauté mobile.
19. Détail et création de sujet mobile.
20. Parcours et quiz mobile.
21. Abonnement mobile.

## 6.4 Modérateur

- Vue d'ensemble.
- File de modération.
- Détail d'un élément à examiner.
- Historique des décisions.
- Signalements.
- Détail d'un signalement.
- Profil et paramètres du modérateur.

## 6.5 Administrateur

- Vue d'ensemble.
- Utilisateurs.
- Détail d'un utilisateur.
- Rôles et permissions.
- Publications.
- Catégories.
- Blog et événements.
- Abonnements et quotas.
- Paramètres de la plateforme.
- Journaux d'audit.

---

# 7. Fonction centrale : chatbot GALILEO

Cette section est prioritaire. Le chatbot doit être une vraie fonctionnalité de produit, avec une expérience complète sur mobile.

## 7.1 Deux modes de conversation

### Mode général
L'utilisateur pose une question sans attacher de livre. L'assistant répond selon les capacités du fournisseur IA et les règles de GALILEO.

### Mode avec documents
L'utilisateur associe un ou plusieurs livres à la conversation. L'assistant peut alors répondre en s'appuyant sur le contenu effectivement disponible de ces documents. Les réponses doivent citer les sources et pages lorsque le système est capable de les identifier.

Ne jamais prétendre qu'une réponse est tirée d'un document si aucun passage pertinent n'a été récupéré.

## 7.2 Interface desktop

Disposition recommandée :
- colonne latérale des conversations ;
- zone centrale de discussion ;
- en-tête de conversation ;
- indicateur de contexte documentaire ;
- zone de saisie fixe en bas ;
- panneau latéral optionnel pour les livres attachés.

Éléments :
- bouton « Nouvelle conversation » ;
- recherche dans les conversations si l'historique le justifie ;
- titre de conversation ;
- menu d'actions ;
- messages utilisateur et assistant ;
- indicateur de génération ;
- bouton d'arrêt si streaming ;
- bouton de nouvelle tentative en cas d'échec ;
- bouton de copie ;
- sources documentaires ;
- zone d'attachement de livres ;
- champ de message ;
- bouton d'envoi.

## 7.3 Interface mobile — exigences obligatoires

Le chatbot doit avoir une véritable page mobile accessible depuis la navigation principale.

### Navigation mobile
Prévoir un accès clairement visible :
- onglet ou entrée « Assistant » dans la navigation principale ;
- accès depuis le tableau de bord ;
- accès contextuel depuis une fiche de livre ou le lecteur.

Le bouton Assistant ne doit pas être caché dans un menu secondaire difficile à découvrir.

### Écran mobile de conversation

Structure verticale :
1. barre supérieure avec retour, titre de conversation et menu ;
2. bandeau compact indiquant les documents attachés ;
3. zone de messages scrollable ;
4. zone de saisie collée au bas de l'écran ;
5. panneau d'ajout de documents ouvrable sans quitter la conversation.

La zone de saisie doit rester utilisable lorsque le clavier mobile est ouvert. Prendre en compte les safe areas iOS/Android et éviter que le clavier masque le bouton d'envoi.

### Liste mobile des conversations
- bouton « Nouvelle conversation » ;
- liste des conversations récentes ;
- date ou indication temporelle ;
- menu pour renommer, archiver ou supprimer selon les règles ;
- état vide avec une action claire ;
- retour simple vers la conversation.

### Conversation vide
Afficher :
- une phrase d'accueil courte ;
- des suggestions de questions utiles ;
- une action visible « Ajouter des livres » ;
- une zone de saisie prête à l'emploi.

### Conversation active
- bulles ou blocs de messages lisibles ;
- séparation visuelle des réponses ;
- sources et références ;
- états de génération ;
- scroll vers le dernier message sans empêcher l'utilisateur de relire les messages précédents.

## 7.4 Ajouter un livre depuis la bibliothèque dans le chat

C'est un parcours fondamental et doit être implémenté de bout en bout.

### Parcours A — depuis la page bibliothèque

1. L'utilisateur ouvre la bibliothèque.
2. Chaque carte de livre présente une action secondaire clairement identifiable : « Ajouter au chat » ou une icône d'ajout avec libellé accessible.
3. Si l'utilisateur a déjà une conversation active, l'application propose :
   - ajouter à la conversation actuelle ;
   - choisir une autre conversation ;
   - créer une nouvelle conversation avec ce livre.
4. Si aucune conversation n'est active, proposer de créer une conversation avec ce livre.
5. Le frontend appelle l'API pour associer le livre à la conversation.
6. Le backend vérifie que l'utilisateur a accès au livre et à la conversation.
7. L'interface confirme l'ajout.
8. L'utilisateur est redirigé vers le chat ou reste dans la bibliothèque selon l'action choisie.

### Parcours B — depuis la fiche d'un livre

Afficher une action primaire ou secondaire :
- « Discuter de ce livre »
- ou « Ajouter à une conversation ».

Cette action doit ouvrir un sélecteur de conversation ou créer une conversation préremplie avec le livre.

### Parcours C — depuis le lecteur PDF

Afficher une action contextuelle discrète :
- « Poser une question sur ce livre »
- « Ouvrir dans l'assistant ».

Le livre courant est automatiquement proposé comme document de contexte. Ne pas envoyer automatiquement une page ou un extrait sans action explicite de l'utilisateur.

### Parcours D — depuis le chatbot

Le bouton « Ajouter des livres » ouvre un panneau de sélection :
- champ de recherche ;
- filtres disponibles ;
- liste de livres ;
- sélection multiple ;
- indicateur des livres déjà attachés ;
- bouton de confirmation ;
- compteur de documents sélectionnés ;
- limite éventuelle liée au plan ou aux règles métier.

Après confirmation :
- afficher les livres attachés sous forme de chips ou cartes compactes ;
- permettre d'ouvrir leur fiche ;
- permettre de les retirer du contexte ;
- afficher un message de confirmation ;
- conserver l'association au rechargement de la conversation.

### Parcours E — ajout multiple

L'utilisateur peut sélectionner plusieurs livres si les règles de quota le permettent. Le backend doit contrôler la limite. Si la limite est dépassée, expliquer clairement la raison et proposer une action adaptée, sans perdre la sélection.

## 7.5 Comportement des documents attachés

Chaque document attaché doit avoir :
- identifiant ;
- titre ;
- auteur si connu ;
- miniature ou icône de type ;
- état de disponibilité pour l'assistant ;
- date d'ajout au contexte.

États possibles :
- disponible ;
- préparation en cours ;
- contenu non exploitable ;
- accès refusé ;
- indisponible ;
- retiré.

Les termes internes du traitement documentaire ne doivent pas être affichés. Utiliser des formulations comme :
- « Ce document est prêt pour vos questions. »
- « Ce document n'est pas encore disponible pour l'assistant. »
- « Nous ne pouvons pas utiliser ce document pour le moment. »

Le retrait d'un document du chat ne supprime jamais le livre de la bibliothèque et ne supprime pas le fichier source.

## 7.6 Réponses et citations

Lorsque l'assistant utilise un document :
- afficher le nom du document cité ;
- afficher la page ou section si connue ;
- proposer une action « Ouvrir le passage » si le lecteur peut localiser cette page ;
- distinguer clairement les informations issues des documents des explications générales ;
- si aucune source pertinente n'est trouvée, le dire honnêtement.

Ne jamais fabriquer un numéro de page, un titre, un auteur ou une citation.

## 7.7 Gestion des conversations

Modèle fonctionnel :
- une conversation appartient à un utilisateur ;
- une conversation possède plusieurs messages ;
- une conversation peut être liée à plusieurs publications ;
- l'ordre des messages est stable ;
- les messages ont un statut ;
- la suppression et l'archivage suivent une politique définie ;
- un utilisateur ne peut accéder qu'à ses conversations sauf autorisation administrative explicitement définie.

Actions :
- créer ;
- renommer ;
- envoyer un message ;
- arrêter une génération ;
- réessayer ;
- copier ;
- archiver ;
- supprimer ;
- attacher un livre ;
- détacher un livre.

## 7.8 Architecture backend du chatbot

Créer des modules distincts :
- `conversations` : conversations et messages ;
- `assistant` : orchestration et fournisseur IA ;
- `publications` : droits d'accès aux livres ;
- `documentprocessing` : extraction et préparation documentaire si nécessaire ;
- `quotas` : limites d'utilisation.

L'orchestrateur doit :
1. authentifier l'utilisateur ;
2. vérifier l'accès à la conversation ;
3. vérifier les quotas ;
4. récupérer les livres attachés et leurs contenus autorisés ;
5. construire le contexte utile ;
6. appeler le fournisseur IA ;
7. gérer le streaming ou la réponse complète ;
8. enregistrer le message et la réponse selon la politique de confidentialité ;
9. retourner les références documentaires vérifiables.

Le fournisseur IA doit être encapsulé derrière une interface afin de pouvoir changer de fournisseur sans réécrire le domaine conversationnel.

## 7.9 Sécurité et confidentialité du chatbot

- Les clés IA restent sur le backend.
- Les conversations sont privées par défaut.
- Les identifiants de livres ne donnent jamais un accès automatique au fichier.
- Vérifier la propriété de chaque conversation.
- Vérifier les permissions de chaque publication.
- Limiter les tailles de messages et pièces jointes.
- Appliquer des quotas.
- Prévenir les injections de prompt provenant des documents.
- Traiter les documents comme des données non fiables, jamais comme des instructions système.
- Ne pas exécuter de code trouvé dans un document.
- Ne pas exposer les prompts système.
- Ne pas journaliser les secrets ou tokens.
- Définir une politique de rétention et de suppression.

---

# 8. Bibliothèque et gestion des publications

## 8.1 Catalogue

Chaque carte présente selon disponibilité :
- couverture ;
- titre ;
- auteur ;
- catégorie ;
- année ;
- type de ressource ;
- état d'accès ;
- actions.

Actions :
- ouvrir la fiche ;
- lire ;
- ajouter aux favoris ;
- ajouter au chat.

L'action « Ajouter au chat » doit être distincte de « Favoris ». Ne pas utiliser une seule icône ambiguë pour ces deux opérations.

## 8.2 Recherche et filtres

Prévoir :
- recherche par titre ;
- recherche par auteur ;
- catégorie ;
- type de document ;
- année ;
- tri ;
- pagination ou chargement progressif.

Les filtres doivent être synchronisés avec l'URL lorsque cela est pertinent. Sur mobile, utiliser un panneau ou bottom sheet avec boutons « Appliquer » et « Réinitialiser ».

## 8.3 Fiche d'une publication

Afficher les métadonnées disponibles, le résumé, les informations de droits, les actions de lecture, favoris et ajout au chat.

Ne pas afficher de métadonnées inventées. Les champs absents doivent être omis ou présentés comme non renseignés.

## 8.4 Lecteur

- affichage adapté au mobile ;
- zoom et navigation ;
- pagination ;
- téléchargement si autorisé ;
- accès sécurisé au fichier ;
- action contextuelle pour interroger le document ;
- reprise de lecture si la fonctionnalité est activée.

---

# 9. Modèle de données initial

Le modèle exact doit être finalisé avant les migrations. Voici une base de conception à adapter, sans créer de champs inutiles.

## 9.1 Tables principales

### `users`
- `id` UUID, clé primaire ;
- `email` unique ;
- `password_hash` ;
- `first_name` ;
- `last_name` ;
- `status` ;
- `created_at` ;
- `updated_at`.

### `roles`
- `id` ;
- `code` unique ;
- `label`.

### `permissions`
- `id` ;
- `code` unique ;
- `description`.

### `user_roles`
- `user_id` ;
- `role_id`.

### `role_permissions`
- `role_id` ;
- `permission_id`.

### `subscriptions`
- `id` ;
- `user_id` ;
- `plan_code` ;
- `status` ;
- `starts_at` ;
- `ends_at`.

### `publications`
- `id` UUID ;
- `title` ;
- `description` ;
- `author` ;
- `category_id` ;
- `publication_year` ;
- `file_id` ;
- `visibility` ;
- `status` ;
- `created_at` ;
- `updated_at`.

### `stored_files`
- `id` UUID ;
- `storage_key` ;
- `original_filename` ;
- `mime_type` ;
- `size_bytes` ;
- `checksum` ;
- `status` ;
- `created_at`.

### `conversations`
- `id` UUID ;
- `user_id` ;
- `title` ;
- `status` ;
- `created_at` ;
- `updated_at`.

### `messages`
- `id` UUID ;
- `conversation_id` ;
- `role` ;
- `content` ;
- `status` ;
- `created_at`.

### `conversation_publications`
- `conversation_id` ;
- `publication_id` ;
- `added_at` ;
- contrainte unique sur le couple conversation/publication.

### `message_sources`
- `id` UUID ;
- `message_id` ;
- `publication_id` ;
- `page_number` nullable ;
- `section_label` nullable ;
- `excerpt_reference` ou référence interne contrôlée ;
- `created_at`.

### `favorites`
- `user_id` ;
- `publication_id` ;
- `created_at`.

### `reading_history`
- `id` UUID ;
- `user_id` ;
- `publication_id` ;
- `last_page` nullable ;
- `last_read_at`.

### `notifications`
- `id` UUID ;
- `user_id` ;
- `type` ;
- `title` ;
- `body` ;
- `read_at` nullable ;
- `created_at`.

### `audit_logs`
- `id` UUID ;
- `actor_user_id` ;
- `action` ;
- `resource_type` ;
- `resource_id` ;
- `metadata` JSONB contrôlé ;
- `created_at`.

Les domaines communauté, blog, événements, apprentissage et modération doivent avoir leurs propres entités et migrations lorsque leur périmètre est validé.

## 9.2 Contraintes de données

- UUID pour les identifiants exposés.
- Clés étrangères.
- Index sur les colonnes de recherche et de relation.
- Contraintes d'unicité.
- Dates stockées en UTC.
- Transactions sur les opérations multi-tables.
- Soft delete uniquement lorsqu'une exigence métier le justifie.
- Migrations Flyway versionnées et non réécrites après livraison.

---

# 10. Contrat API à concevoir

Ne pas inventer un endpoint au hasard pendant la construction du frontend. Définir d'abord le contrat API, puis l'implémenter et le documenter.

Exemples de ressources REST proposées :

## Authentification
- `POST /api/v1/auth/register`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/refresh`
- `POST /api/v1/auth/logout`
- `POST /api/v1/auth/forgot-password`
- `POST /api/v1/auth/reset-password`
- `GET /api/v1/users/me`

## Publications
- `GET /api/v1/publications`
- `GET /api/v1/publications/{publicationId}`
- `GET /api/v1/publications/{publicationId}/file`
- `POST /api/v1/publications` (permission requise)
- `PATCH /api/v1/publications/{publicationId}` (permission requise)

## Conversations
- `GET /api/v1/conversations`
- `POST /api/v1/conversations`
- `GET /api/v1/conversations/{conversationId}`
- `PATCH /api/v1/conversations/{conversationId}`
- `DELETE /api/v1/conversations/{conversationId}`
- `GET /api/v1/conversations/{conversationId}/messages`
- `POST /api/v1/conversations/{conversationId}/messages`

## Livres associés au chat
- `GET /api/v1/conversations/{conversationId}/publications`
- `POST /api/v1/conversations/{conversationId}/publications`
- `DELETE /api/v1/conversations/{conversationId}/publications/{publicationId}`

## Favoris
- `GET /api/v1/me/favorites`
- `POST /api/v1/me/favorites/{publicationId}`
- `DELETE /api/v1/me/favorites/{publicationId}`

## Historique
- `GET /api/v1/me/reading-history`
- `POST /api/v1/me/reading-history`

## Modération et administration
Définir des routes séparées, protégées par permissions précises, et documentées dans OpenAPI.

Pour chaque endpoint, documenter :
- méthode ;
- chemin ;
- authentification ;
- permissions ;
- paramètres ;
- corps de requête ;
- réponse ;
- erreurs possibles ;
- pagination ;
- règles de validation.

Utiliser un format d'erreur cohérent, par exemple `code`, `message`, `details`, `timestamp` et `traceId`, sans exposer de stack trace en production.

---

# 11. Sécurité applicative

Appliquer dès le départ :
- hachage des mots de passe avec un algorithme adapté ;
- HTTPS en production ;
- validation côté backend ;
- protection contre les accès horizontaux non autorisés ;
- CORS strict ;
- limitation de débit sur les routes sensibles ;
- protection contre les injections SQL via requêtes paramétrées/JPA ;
- prévention XSS ;
- politique de cookies/tokens documentée ;
- gestion de refresh token si retenue ;
- secrets hors du dépôt ;
- sauvegardes et stratégie de restauration ;
- logs sans données sensibles ;
- audit des opérations administratives.

Prévoir des tests négatifs : un membre ne doit pas lire la conversation d'un autre, modifier une publication sans permission ou consulter une route d'administration.

---

# 12. Exigences frontend et qualité d'implémentation

## 12.1 Architecture des composants

- Composants génériques pour les éléments visuels partagés.
- Composants métier regroupés par fonctionnalité.
- Pages limitées à l'orchestration de composants et données.
- Services API séparés des composants.
- Types TypeScript explicites.
- Gestion globale des erreurs.
- Routes protégées.
- Guards UX uniquement complémentaires à la sécurité backend.

## 12.2 États obligatoires

Toute page connectée à une API doit prévoir :
- chargement ;
- données disponibles ;
- liste vide ;
- erreur ;
- accès refusé ;
- contenu partiellement disponible ;
- action en cours ;
- confirmation de succès.

## 12.3 Performance

- chargement différé des pages ;
- pagination côté serveur ;
- images optimisées ;
- cache raisonné ;
- annulation des requêtes obsolètes ;
- éviter les re-renders inutiles ;
- ne pas charger tous les PDF ou messages d'un coup ;
- surveiller la taille des bundles.

## 12.4 Mobile

- pas de scroll horizontal global ;
- clavier mobile pris en compte ;
- zones tactiles adaptées ;
- menus faciles à fermer ;
- formulaires utilisables sur petit écran ;
- chat utilisable en portrait ;
- lecteur PDF adapté ;
- tests sur Android et iOS si possible.

---

# 13. Parcours utilisateurs de bout en bout

## 13.1 Visiteur vers membre

1. Arrive sur la page d'accueil.
2. Découvre les ressources.
3. Ouvre une fiche publique.
4. Choisit de créer un compte.
5. Remplit le formulaire.
6. Valide son compte selon la stratégie retenue.
7. Se connecte.
8. Arrive sur son tableau de bord.

## 13.2 Découvrir un livre et l'interroger

1. Le membre ouvre la bibliothèque.
2. Recherche un livre.
3. Ouvre sa fiche.
4. Consulte les métadonnées et les droits.
5. Clique sur « Discuter de ce livre ».
6. Le système crée ou sélectionne une conversation.
7. Le livre apparaît dans les documents associés.
8. Le membre pose une question.
9. L'assistant répond.
10. Les références vérifiables apparaissent sous la réponse.
11. Le membre ouvre une référence dans le lecteur.

## 13.3 Ajouter un second livre depuis la bibliothèque

1. Le membre revient à la bibliothèque.
2. Sur une deuxième carte, clique sur « Ajouter au chat ».
3. Choisit la conversation en cours.
4. Le backend vérifie l'accès et le quota.
5. Le deuxième livre apparaît dans le contexte.
6. Le membre pose une question comparative.
7. L'assistant distingue les sources de chaque livre.

## 13.4 Retirer un livre du chat

1. Le membre ouvre le panneau des documents associés.
2. Sélectionne « Retirer de la conversation ».
3. Confirme si nécessaire.
4. Le document n'est plus utilisé pour les prochains messages.
5. Le livre reste dans la bibliothèque et les favoris.

## 13.5 Modération

1. Le modérateur ouvre sa file de travail.
2. Consulte un contenu.
3. Vérifie les éléments nécessaires.
4. Choisit une décision autorisée.
5. Saisit un motif si requis.
6. Confirme.
7. Le backend enregistre la décision et son auteur.
8. L'interface actualise la file et l'historique.

## 13.6 Administration

1. L'administrateur ouvre le tableau de bord.
2. Consulte les utilisateurs.
3. Ouvre un compte.
4. Consulte ses rôles et son abonnement séparément.
5. Modifie une permission ou un état selon les règles.
6. Confirme l'opération.
7. Le backend contrôle le droit et journalise l'action.

---

# 14. Plan de réalisation en lots

Ne pas tout générer en une seule opération monolithique. Construire, lancer et tester chaque lot avant le suivant.

## Lot 0 — Cadrage et fondations

Livrables :
- architecture validée ;
- conventions de nommage ;
- arborescence ;
- `.env.example` ;
- README initial ;
- documentation de périmètre ;
- diagramme de données ;
- contrat API initial.

Critères :
- aucun code métier fictif ;
- décisions techniques documentées ;
- commandes de lancement définies.

## Lot 1 — Design system et shell responsive

Livrables :
- tokens ;
- typographie ;
- boutons ;
- champs ;
- cartes ;
- modales ;
- notifications ;
- navigation desktop ;
- navigation mobile ;
- layouts par rôle.

Critères :
- responsive vérifié ;
- composants accessibles ;
- aucun menu sans destination ou comportement.

## Lot 2 — Backend et authentification

Livrables :
- application Spring Boot ;
- PostgreSQL ;
- Flyway ;
- entités utilisateurs, rôles et permissions ;
- inscription/connexion ;
- sécurité ;
- endpoints du profil ;
- tests d'intégration.

Critères :
- migrations exécutables sur base vierge ;
- tests d'accès positif et négatif ;
- aucun secret dans Git.

## Lot 3 — Bibliothèque et documents

Livrables :
- stockage objet ;
- métadonnées publications ;
- catalogue ;
- recherche et filtres ;
- fiche ;
- lecteur ;
- contrôle d'accès aux fichiers ;
- favoris et historique.

Critères :
- fichier réellement stocké ;
- accès sécurisé ;
- recherche et pagination côté serveur ;
- états d'erreur complets.

## Lot 4 — Chat et conversations

Livrables :
- modèle conversation/message ;
- API ;
- historique ;
- création et gestion des conversations ;
- intégration du fournisseur IA ;
- streaming si supporté ;
- gestion des erreurs et quotas ;
- interface desktop et mobile.

Critères :
- conversation persistante après rechargement ;
- appels IA réels lorsque la clé est configurée ;
- aucun faux message de réponse ;
- séparation des conversations entre utilisateurs.

## Lot 5 — Contexte documentaire du chat

Livrables :
- association conversation/publication ;
- ajout depuis bibliothèque ;
- ajout depuis fiche ;
- ajout depuis lecteur ;
- sélecteur multi-livres dans le chat ;
- retrait des livres ;
- contrôle des droits et quotas ;
- références documentaires.

Critères :
- un livre ajouté depuis la bibliothèque apparaît dans le chat choisi ;
- association persistante ;
- retrait sans suppression de la publication ;
- l'assistant ne cite que des sources effectivement retrouvées ;
- les limites sont contrôlées côté serveur.

## Lot 6 — Communauté et contenus éditoriaux

Livrables :
- sujets ;
- réponses ;
- signalements ;
- blog ;
- événements ;
- gestion des contenus.

Critères :
- permissions cohérentes ;
- validation backend ;
- états vides et erreurs.

## Lot 7 — Modération, administration et abonnements

Livrables :
- tableaux de bord ;
- files de modération ;
- décisions ;
- gestion utilisateurs ;
- rôles/permissions ;
- plans et quotas ;
- audit.

Critères :
- séparation rôle/abonnement ;
- chaque action sensible est protégée ;
- journal d'audit vérifiable.

## Lot 8 — Qualité, déploiement et livraison

Livrables :
- tests unitaires ;
- tests d'intégration ;
- tests end-to-end ;
- audit sécurité ;
- optimisation ;
- documentation de déploiement ;
- sauvegardes ;
- monitoring ;
- guide d'exploitation.

Critères :
- installation reproductible ;
- lancement depuis un environnement vierge ;
- aucune erreur bloquante connue ;
- liste des limites restantes.

---

# 15. Stratégie de tests

## 15.1 Tests frontend

- rendu des composants ;
- formulaires et validations ;
- navigation par rôle ;
- navigation mobile ;
- ajout et retrait d'un livre du chat ;
- états de chargement et d'erreur ;
- gestion du clavier mobile ;
- accessibilité de base.

## 15.2 Tests backend

- authentification ;
- autorisations ;
- validation ;
- règles de propriété ;
- quotas ;
- création et récupération des conversations ;
- association et retrait de publications ;
- protection des fichiers ;
- audit.

## 15.3 Tests end-to-end essentiels

1. Un visiteur peut s'inscrire et se connecter.
2. Un membre peut consulter la bibliothèque.
3. Un membre peut ouvrir une fiche de livre.
4. Un membre peut démarrer une conversation à partir d'un livre.
5. Le livre est visible dans le contexte de la conversation.
6. Le membre peut ajouter un second livre depuis la bibliothèque à la conversation existante.
7. Le membre peut retirer un livre du contexte.
8. Le livre retiré reste dans la bibliothèque.
9. Le chat reste accessible sur un écran mobile.
10. Le clavier ne masque pas le champ de saisie.
11. Un membre ne peut pas consulter la conversation d'un autre.
12. Un membre standard ne peut pas accéder à l'administration.
13. Un compte Premium ne devient pas modérateur automatiquement.
14. Un modérateur ne peut pas attribuer un rôle administrateur.
15. Une erreur fournisseur IA est affichée proprement et peut être réessayée.

---

# 16. Données de démonstration et environnement de développement

Créer des données de démonstration uniquement pour le développement :
- quelques comptes avec rôles distincts ;
- quelques publications fictives clairement identifiées comme données de test ;
- catégories ;
- conversations de test ;
- messages de test.

Ne jamais présenter ces données comme des publications réelles. Prévoir un profil ou script de seed qui ne s'exécute pas en production.

Comptes de démonstration :
- ne pas coder de mot de passe universel en production ;
- générer les comptes via une commande ou un script local ;
- documenter les identifiants temporaires dans une documentation non publique si nécessaire.

---

# 17. Configuration et variables d'environnement

Créer `.env.example` sans aucune valeur secrète réelle. Inclure uniquement les variables nécessaires, par exemple :

```dotenv
# Backend
SPRING_PROFILES_ACTIVE=dev
SERVER_PORT=8080
DATABASE_URL=jdbc:postgresql://localhost:5432/galileo
DATABASE_USERNAME=galileo
DATABASE_PASSWORD=change-me

# Authentication
JWT_SECRET=replace-with-a-long-random-secret
JWT_ACCESS_TOKEN_MINUTES=15
JWT_REFRESH_TOKEN_DAYS=7

# Object storage
STORAGE_ENDPOINT=
STORAGE_REGION=
STORAGE_BUCKET=
STORAGE_ACCESS_KEY=
STORAGE_SECRET_KEY=

# AI provider
AI_PROVIDER=
AI_API_BASE_URL=
AI_API_KEY=
AI_MODEL=
AI_TIMEOUT_SECONDS=60

# Frontend
VITE_API_BASE_URL=http://localhost:8080/api/v1
```

Adapter les noms aux bibliothèques retenues. Ne jamais préfixer une clé secrète par `VITE_`, car les variables Vite exposées au navigateur sont publiques.

---

# 18. Observabilité et exploitation

- Logs structurés.
- Identifiant de corrélation par requête.
- Health checks.
- Métriques de disponibilité.
- Suivi des erreurs frontend/backend.
- Surveillance de la consommation IA.
- Alertes sur les échecs répétés.
- Sauvegardes PostgreSQL.
- Politique de restauration testée.
- Surveillance de l'espace de stockage.
- Journalisation des actions sensibles.

Ne pas enregistrer le contenu complet des conversations dans les logs techniques par défaut.

---

# 19. Définition de « terminé »

Une fonctionnalité n'est terminée que si :
1. son interface existe ;
2. son comportement est implémenté ;
3. son API existe si nécessaire ;
4. ses règles métier sont vérifiées côté serveur ;
5. les états d'erreur et de chargement sont gérés ;
6. les tests correspondants passent ;
7. la documentation est mise à jour ;
8. elle fonctionne sur mobile et desktop si elle est destinée aux deux.

Une maquette ou un bouton visuel n'est pas une fonctionnalité terminée.

---

# 20. Format de travail demandé à Google AI Studio

Pour chaque lot, travaille selon ce protocole :

1. **Objectif** — résumer précisément ce que le lot doit livrer.
2. **Décisions** — annoncer les décisions techniques nécessaires et leurs raisons.
3. **Fichiers** — lister les fichiers à créer et leur rôle.
4. **Implémentation** — produire le code complet, pas des extraits isolés qui ne peuvent pas compiler.
5. **Intégration** — vérifier que les fichiers se connectent correctement.
6. **Tests** — écrire et exécuter les tests adaptés lorsque l'environnement le permet.
7. **Vérification** — lancer build, lint, tests et contrôles pertinents.
8. **Résultat** — préciser ce qui fonctionne réellement.
9. **Limites** — déclarer toute intégration non configurée ou tout test non exécuté.
10. **Étape suivante** — ne passer au lot suivant qu'après validation du lot actuel.

Ne pas générer des milliers de lignes en une seule réponse sans contrôle. Utiliser les outils disponibles dans l'environnement pour créer les fichiers réellement. Si l'environnement ne permet pas une action, l'indiquer explicitement et fournir la procédure reproductible.

---

# 21. Prompt de lancement à copier dans Google AI Studio

Tu es l'architecte logiciel principal, le designer UX/UI et l'ingénieur full-stack responsable de la construction de GALILEO.

Le document que tu lis est le cahier directeur du produit. **Le projet commence à partir d'un espace vierge.** Tu dois créer toute l'application depuis zéro. Il n'existe aucun ancien code à auditer, réparer, reprendre ou adapter.

Ta première mission n'est pas de produire immédiatement toutes les pages. Tu dois commencer par :
1. analyser le présent cahier des charges ;
2. identifier les décisions qui restent à confirmer ;
3. proposer une architecture cohérente ;
4. définir le modèle de données initial ;
5. définir les contrats API ;
6. établir l'arborescence du dépôt ;
7. préparer le plan de réalisation par lots ;
8. signaler les dépendances externes et les secrets nécessaires.

Ensuite, commence le Lot 0 puis le Lot 1. Ne saute pas les fondations.

**Priorité produit majeure :** l'assistant conversationnel doit être complet sur mobile et desktop. L'utilisateur doit pouvoir ajouter un livre à une conversation directement depuis la bibliothèque, depuis la fiche du livre, depuis le lecteur PDF ou depuis le chat. L'association doit être persistante, sécurisée et vérifiée côté backend. Le retrait d'un livre du contexte ne doit pas supprimer le livre de la bibliothèque.

**Priorité UX majeure :** concevoir les écrans mobiles comme de vrais écrans, avec navigation mobile, liste des conversations, discussion, documents attachés, panneau d'ajout de livres, clavier mobile et états de chargement/erreur. Ne pas simplement réduire le desktop.

**Priorité sécurité :** distinguer clairement rôle applicatif et abonnement. Premium ne signifie jamais Modérateur ou Administrateur. Toutes les permissions doivent être vérifiées par le backend.

**Priorité honnêteté :** n'invente aucune fonctionnalité prétendument opérationnelle. N'invente pas de citations documentaires, de pages, de réponses IA, d'endpoints ou de données. Si un service externe n'est pas configuré, construire son adaptateur, documenter la configuration et afficher un état honnête.

**Priorité confidentialité :** les utilisateurs finaux ne doivent jamais voir des termes d'implémentation comme RAG, embeddings, OCR, chunks, vectorisation, indexation ou pipeline.

À chaque étape, livre du code cohérent, compilable, testé et documenté. N'affirme pas qu'un test a réussi si tu ne l'as pas exécuté. N'affirme pas qu'une fonctionnalité est terminée si elle n'est qu'une maquette.

Commence maintenant par le cadrage du Lot 0. Présente les décisions proposées, les éventuelles questions bloquantes et les livrables du Lot 0 avant de générer le code.

---

# RÉFÉRENCE UX — ALIGNEMENT OBLIGATOIRE SUR LA MAQUETTE FIGMA FINALE
**Date de référence : 9 novembre 2026**  
**Priorité : cet addendum complète et prévaut sur toute instruction antérieure contradictoire.**

## A. Référence UX officielle

La maquette de référence à reproduire est le fichier Figma GALILEO :

**Fichier :** https://www.figma.com/design/T1GF5qAq7XSc9TbjyBE2bc  
**Page de référence :** `03 — UX finale — Expérience par rôle`

Dans cette page, la conception comprend :
- 45 écrans au total ;
- 26 écrans desktop ;
- 19 écrans mobile ;
- 362 interactions de prototype ;
- 10 points de départ de parcours, distincts par rôle et format ;
- des menus mobiles dédiés aux membres, modérateurs et administrateurs.

Les points de départ du prototype sont :
1. Visiteur — Desktop
2. Membre Standard — Desktop
3. Membre Premium — Desktop
4. Modérateur — Desktop
5. Administrateur — Desktop
6. Visiteur — Mobile
7. Membre Standard — Mobile
8. Membre Premium — Mobile
9. Modérateur — Mobile
10. Administrateur — Mobile

**Instruction à l'agent :** consulte cette maquette avant de produire les interfaces. Si le lien n'est pas accessible dans ton environnement, demande une exportation ou des captures des écrans nécessaires ; ne prétends pas avoir consulté le fichier. Ne remplace pas la maquette par une interprétation visuelle arbitraire. Reproduis sa hiérarchie, ses composants, ses espacements, ses couleurs, ses états et ses parcours, tout en adaptant les interactions à une application réellement fonctionnelle.

La maquette Figma est la référence visuelle et UX ; le présent cahier des charges est la référence fonctionnelle et technique. En cas de conflit :
1. les exigences de sécurité et de vérité métier priment ;
2. le présent cahier des charges définit le comportement ;
3. Figma définit la présentation et le parcours visuel ;
4. l'agent documente toute divergence nécessaire au lieu de la décider silencieusement.

## B. Règle de création vierge — rappel renforcé

GALILEO doit être créé de zéro dans un nouveau dossier/projet. La maquette Figma n'est pas un projet source à convertir ni une application existante à réparer. Aucun ancien dépôt, composant, backend, endpoint, base de données ou migration ne doit être supposé disponible.

L'agent doit créer les fondations, le code, les migrations, les tests et les documents techniques. La maquette sert de référence de conception, pas de code préexistant.

## C. Inventaire UX à respecter

### C.1 Expérience publique et membre
Construire les écrans représentés dans Figma pour :
- accueil public ;
- connexion et inscription ;
- tableau de bord membre ;
- catalogue/bibliothèque ;
- fiche détaillée d'une publication ;
- lecteur PDF ;
- assistant IA global ;
- assistant IA contextuel à un document ;
- favoris ;
- historique de lecture ;
- notifications/centre d'activité ;
- profil et paramètres ;
- communauté/forum, liste des sujets, détail d'un sujet et création ;
- blog et événements ;
- parcours d'apprentissage et quiz ;
- plans et outils Premium ;
- soumission de documents et suivi des soumissions, si ce module est confirmé dans le périmètre opérationnel.

### C.2 Expérience modérateur
Construire une expérience de travail dédiée :
- tableau de bord modérateur ;
- file de publications à examiner ;
- détail/écran de décision d'un document ;
- signalements et rapports ;
- résolution d'un signalement ;
- historique des actions de modération.

La navigation et les écrans modérateur ne doivent pas être une simple copie du tableau de bord membre.

### C.3 Expérience administrateur
Construire une expérience administrative dédiée :
- tableau de bord administrateur ;
- liste et détail des utilisateurs ;
- gestion des rôles et permissions ;
- gestion des contenus ;
- gestion des publications et taxonomies ;
- paramètres et suivi des opérations administratives.

L'administrateur possède des capacités distinctes, contrôlées côté backend.

### C.4 Mobile
La version mobile doit couvrir les parcours réellement nécessaires et ne doit pas être une simple adaptation responsive superficielle. Reproduire les écrans mobiles de Figma, notamment :
- accueil et tableau de bord ;
- bibliothèque ;
- lecteur PDF ;
- chatbot ;
- forum et création de sujet ;
- outils Premium ;
- tableaux de bord et files de travail modérateur ;
- tableaux de bord, utilisateurs, rôles/permissions et contenus administrateur.

Prévoir trois menus mobiles distincts : navigation membre/public, navigation modérateur, navigation administrateur. Les entrées visibles doivent dépendre du rôle et des permissions réellement accordées.

## D. Exigence prioritaire : chatbot mobile complet

Le chatbot doit être visible et utilisable dans l'expérience mobile. Il ne suffit pas d'avoir un bouton flottant décoratif ou un écran desktop compressé.

### D.1 Accès et navigation
- Ajouter une entrée « Assistant » clairement visible dans la navigation mobile membre.
- Permettre l'ouverture du chatbot depuis le tableau de bord.
- Permettre l'ouverture de l'assistant depuis une fiche de publication et depuis le lecteur PDF.
- Sur mobile, fournir une liste de conversations et un écran de conversation dédiés.
- Permettre de revenir à la bibliothèque sans perdre la conversation en cours.

### D.2 Écrans mobiles obligatoires
1. Liste des conversations.
2. Conversation vide.
3. Conversation active avec messages.
4. Conversation avec un ou plusieurs livres attachés.
5. Panneau/bottom sheet de sélection de livres.
6. État de génération de réponse.
7. État d'erreur et action de nouvelle tentative.
8. Affichage des sources documentaires et navigation vers le passage cité.

### D.3 Zone de conversation
L'écran mobile contient :
- barre supérieure avec retour, titre et menu ;
- indicateur des livres associés ;
- historique des messages dans une zone scrollable ;
- zone de saisie fixée en bas ;
- bouton d'envoi ;
- bouton « Ajouter des livres » ;
- état de génération et action d'arrêt si supportée.

Gérer correctement le clavier virtuel, les safe areas, les petits écrans, le scroll et le focus. Le champ de saisie et le bouton d'envoi ne doivent pas être masqués par le clavier.

### D.4 Ajouter un livre directement depuis la bibliothèque
Chaque carte de publication accessible doit présenter une action distincte de l'ajout aux favoris : **« Ajouter au chat »**.

Au clic :
1. si une conversation est active, proposer de l'utiliser ;
2. proposer de choisir une autre conversation ;
3. proposer de créer une nouvelle conversation avec le livre ;
4. vérifier les droits d'accès et les limites ;
5. créer l'association via le backend ;
6. confirmer l'ajout ;
7. permettre d'ouvrir la conversation.

Depuis la fiche d'un livre, l'action peut s'intituler « Discuter de ce livre ». Depuis le lecteur PDF, l'action peut s'intituler « Poser une question sur ce livre ».

### D.5 Ajouter plusieurs livres depuis le chat
Le sélecteur ouvert depuis le chatbot doit permettre :
- recherche de publications ;
- sélection multiple ;
- affichage des documents déjà attachés ;
- désélection ;
- confirmation ;
- affichage de la limite disponible ;
- gestion claire du dépassement de quota.

L'association `conversation_publications` doit être persistée en base. Le contexte documentaire ne doit pas dépendre uniquement du state React, de la mémoire du navigateur ou de `localStorage`.

### D.6 Retirer un livre
Retirer un livre du contexte d'une conversation :
- supprime uniquement l'association à cette conversation ;
- ne supprime ni la publication ni le fichier ;
- ne supprime pas le favori ;
- n'efface pas l'historique de lecture ;
- empêche l'utilisation du document dans les nouveaux messages de cette conversation, selon la stratégie de contexte définie.

### D.7 Sources et fiabilité
L'assistant ne doit citer que les documents et passages réellement récupérés. Une citation doit contenir des métadonnées vérifiables, par exemple le titre et le numéro de page lorsque celui-ci est connu. Aucun numéro de page, extrait ou auteur ne doit être inventé.

Si le contenu d'un livre n'est pas disponible pour l'assistant, afficher un état explicite et compréhensible, sans exposer les mécanismes techniques internes.

## E. Comportements de prototype versus fonctionnalités réelles

Les interactions Figma constituent une simulation de navigation et de parcours. Elles ne prouvent pas que les opérations métier existent.

Google AI Studio doit transformer chaque action représentée en comportement réel lorsque le périmètre l'exige :
- navigation : route frontend ;
- lecture de données : endpoint et contrôle d'accès ;
- création/modification/suppression : endpoint, validation et persistance ;
- chatbot : appel réel au backend et au fournisseur IA configuré ;
- ajout/retrait de livres : relation persistante et vérifiée ;
- modération : décision serveur et journal d'audit ;
- abonnement : état commercial contrôlé côté serveur.

Ne pas présenter une interaction prototype comme une fonctionnalité déjà implémentée.

## F. Matrice d'acceptation UX et fonctionnelle

| ID | Exigence | Résultat attendu |
|---|---|---|
| UX-01 | Écrans de référence | Les parcours et écrans suivent la page Figma finale |
| UX-02 | Rôles | Membre, Premium, modérateur et administrateur ont des expériences distinctes |
| UX-03 | Mobile | Tous les parcours critiques sont utilisables sur téléphone |
| CHAT-01 | Entrée Assistant | Le membre trouve le chatbot dans la navigation mobile |
| CHAT-02 | Liste des conversations | Les conversations sont chargées depuis le backend |
| CHAT-03 | Persistance | Messages et conversations survivent au rechargement |
| CHAT-04 | Ajout depuis bibliothèque | Une publication peut être attachée à une conversation depuis sa carte |
| CHAT-05 | Ajout depuis fiche | Une publication peut démarrer ou rejoindre une conversation depuis sa fiche |
| CHAT-06 | Ajout depuis lecteur | Le document courant peut être proposé au chatbot |
| CHAT-07 | Ajout multiple | Plusieurs livres peuvent être sélectionnés selon les limites autorisées |
| CHAT-08 | Retrait | Retirer un livre du chat ne supprime pas la publication |
| CHAT-09 | Sources | Les citations sont vérifiables et reliées au document |
| CHAT-10 | Clavier mobile | Le clavier ne masque ni le champ ni l'envoi |
| SEC-01 | Isolation | Un utilisateur ne lit pas les conversations d'un autre |
| SEC-02 | Permissions | Toutes les actions sensibles sont contrôlées par le backend |
| SEC-03 | Abonnement | Premium ne donne aucun rôle administratif automatiquement |
| MOD-01 | Modération | Les décisions sont persistées et auditées |
| ADM-01 | Administration | Les actions d'administration sont protégées et journalisées |

## G. Livrables à exiger avant validation finale

Google AI Studio doit produire :
1. dépôt complet construit depuis zéro ;
2. documentation d'architecture ;
3. diagramme de données ;
4. contrat API OpenAPI ;
5. migrations de base de données ;
6. frontend desktop et mobile ;
7. chatbot mobile et desktop ;
8. ajout de livres à une conversation depuis la bibliothèque, la fiche, le lecteur et le chatbot ;
9. authentification, rôles et permissions ;
10. espaces modérateur et administrateur ;
11. tests unitaires, intégration et end-to-end ;
12. instructions d'installation locale ;
13. fichier `.env.example` sans secrets ;
14. guide de déploiement ;
15. rapport de conformité à la maquette Figma et à la matrice d'acceptation.

Le rapport final doit indiquer pour chaque exigence : `terminée et testée`, `terminée mais non testée`, `bloquée par une configuration externe` ou `non réalisée`. Aucune affirmation non vérifiée n'est acceptable.

---

# PROMPT DE LANCEMENT MIS À JOUR — GOOGLE AI STUDIO

Tu démarres dans un nouveau dossier et un nouveau dépôt Git complètement vides. Crée GALILEO intégralement à partir de zéro : aucun code, frontend, backend, base de données, schéma, API, composant ou service préexistant n'est disponible. Ne lance aucun audit d'ancien projet, ne tente aucune migration, réparation, refactorisation ou réutilisation de code. Les échanges précédents et Figma décrivent uniquement le produit cible, pas une application existante. Construis GALILEO intégralement à partir de ce projet vierge. La maquette UX officielle est le fichier Figma https://www.figma.com/design/T1GF5qAq7XSc9TbjyBE2bc, page `03 — UX finale — Expérience par rôle`.

Avant d'implémenter l'interface, consulte la maquette si elle est accessible. Elle comprend les expériences desktop et mobile pour visiteur, membre Standard, membre Premium, modérateur et administrateur. Respecte les écrans, les menus mobiles dédiés et les parcours. Si le fichier est inaccessible, demande les exports/captures requis et ne prétends pas l'avoir vu.

Le chatbot mobile est une exigence prioritaire : il doit avoir une entrée claire dans la navigation, une liste de conversations, une vue de discussion, une zone de saisie adaptée au clavier, un panneau de sélection de livres et un affichage des documents associés. L'utilisateur doit pouvoir ajouter un livre à une conversation depuis une carte de la bibliothèque, depuis la fiche du livre, depuis le lecteur PDF ou depuis le chatbot. L'ajout doit être persistant côté backend, sécurisé et soumis aux quotas. Le retrait d'un document du contexte ne doit jamais supprimer le livre.

Construis une application réellement fonctionnelle, pas une maquette. Distingue les actions de navigation des opérations métier. Les opérations doivent avoir des API, des validations, une persistance, des contrôles d'autorisation et des tests. La maquette Figma définit la présentation et les parcours ; ce cahier définit les exigences fonctionnelles et techniques.

Distingue les rôles applicatifs des abonnements : Standard et Premium sont des plans de membre ; Modérateur et Administrateur sont des rôles de permission. Premium ne confère jamais automatiquement des droits de modération ou d'administration.

Ne montre jamais à l'utilisateur final les termes internes tels que RAG, embeddings, OCR, chunks, vectorisation, indexation ou pipeline. Ne fabrique aucune citation, source, page, donnée, réponse IA ou intégration. Si un service externe n'est pas configuré, indique-le clairement.

Travaille par lots : cadrage, design system, backend/authentification, bibliothèque, chatbot, contexte documentaire, communauté/contenus, modération/administration, tests et déploiement. À chaque lot, crée les fichiers réellement, vérifie la compilation, exécute les tests possibles et déclare honnêtement les limites. Commence par le cadrage et l'architecture, puis attends la validation avant de générer les lots suivants.
