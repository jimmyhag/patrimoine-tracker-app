# Projets à date cible : la date est une cible, jamais une priorité

**Statut : 🟢 Implémenté**

Session du 2026-10-26, avec Jimmy.

## Contexte

La page « De côté » (`src/pages/Savings.jsx`, moteur `src/utils/misesDeCote.js`) tient une
seule liste d'argent déjà promis, en deux natures : la **facture** (`imposee: true`, la date
commande, mensualité = reste ÷ mois restants, montant entier réservé, servie avant tout) et
le **projet** (`imposee: false`, il reçoit une **part fixe** de la capacité d'épargne selon le
rythme choisi — `PROFILS` : 🐢 20 %, ⚖️ 40 %, 🔥 60 % — en cascade dans l'ordre de la liste).

Le problème constaté par le propriétaire : « quand je mets une date à un projet, il prend la
priorité sur ce que je dois investir ». La cause n'est pas la cascade, c'est le formulaire :
la question « Tu dois payer à une date précise ? » envoie vers la facture dès qu'on veut une
date. Le projet souple a bien un champ « Date souhaitée (optionnel) », discret, qui ne sert
qu'à signaler `enRetard` et `effortRequis`.

Ce qui existe déjà et que la spec réutilise tel quel : la part fixe par rythme ; la cascade ;
la règle du matelas qui se remplit (`partSansMatelas`) ; les champs `enRetard`,
`effortRequis`, `moisRestants`, `moisAvantEcheance` d'un projet souple ; le Conseiller
(`src/utils/advisor.js`) et le Plan (`src/components/PlanModal.jsx`), qui prennent déjà
`mensualiteImposee + budgetAlloue` ; la carte « Mises de côté » de l'accueil
(`src/pages/Dashboard.jsx`, ~l. 480) ; l'aide de page (`src/components/help/PageHelp.jsx`,
l. 324, qui parle encore de « date précise »).

Ce que la spec ne doit pas casser (`AGENTS.md`, « Working rules » et « Architecture ») :
chaque chiffre affiché vient de `src/utils/` ; les composants n'additionnent rien ; une facture
non réglée reste réservée en entier ; un projet ne réserve que ce qui est déjà fléché ; le
Conseiller et le Plan ne se contredisent jamais (même cascade).

## Décisions

| #   | Question | Décision | Pourquoi |
| --- | -------- | -------- | -------- |
| Q1  | Règle de partage projets / investissement | **Part fixe** (les trois rythmes existants) appliquée à la capacité une fois les factures retirées. Ni les projets ni l'investissement ne passent devant l'autre. | L'investissement n'a pas de besoin mensuel propre : un prorata des besoins n'aurait rien à quoi s'accrocher. |
| Q2  | Sens de la date sur un projet | Une **cible**, jamais une contrainte : l'app calcule ce qu'il faudrait, compare à la part reçue, et rend un verdict « à l'heure » / « en retard de N mois ». La facture reste la seule vraie priorité. | C'est exactement la confusion qui faisait passer un projet devant l'investissement. |
| Q3  | Le mois où ça ne rentre pas | Pas de manque à absorber : la part fixe tranche. L'app montre la conséquence (retard) et **le réglage qui l'annule** (le plus petit rythme suffisant), sans le changer elle-même. | L'utilisateur décide, l'app éclaire. |
| Q4  | Plusieurs projets dans la même part | Les projets **datés** d'abord, par échéance croissante ; puis les projets **sans date**, dans l'ordre de la liste. | Une date, même souple, dit lequel presse. |
| Q5  | Matelas qui se remplit | Inchangé : `partSansMatelas` du rythme (🐢 attend, ⚖️ moitié, 🔥 maintenu). | Décision antérieure : le secours est un besoin, pas un choix d'allocation. |
| Q6  | Formulaire | La question devient **« Cet argent sortira de toute façon »** (facture) / **« C'est un projet, c'est moi qui décide »**. La date est proposée dans les deux cas ; pour le projet : « Je le veux pour… (optionnel) », aide « Une cible, pas une contrainte : l'app te dira si ton rythme suffit. » | Plus personne n'est poussé vers la facture pour obtenir une date. |
| Q7  | Verdict sur la ligne du projet | « **En retard de N mois sur ta date** », puis « **Passe au rythme 🔥 Agressif pour être à l'heure** » (plus petit rythme suffisant) ou « **Aucun rythme ne suffit : repousse la date ou note un versement** ». | Le bouton de rythme est déjà sur la page. |
| Q8  | Accueil | La carte « Mises de côté » signale, en **orange**, le premier projet daté en retard. Une facture échue (rouge) garde la priorité d'affichage. | Rien n'est dû : orange, pas rouge. |
| Q9  | Réglage de la part | On garde **trois rythmes**, pas de curseur. | Trois choix nommés se lisent sur un téléphone ; le verdict peut les nommer. |
| Q10 | Projets déjà saisis en « facture » pour avoir une date | **Pas de migration** : correction à la main via le formulaire (le choix est désormais clair). | L'app ne peut pas deviner lesquels étaient de vraies factures. |
| Q11 | Hors périmètre | Conseiller et Plan inchangés ; pas de graphique ; pas de « coup de pouce » ponctuel. | Ils respectent déjà la part fixe. |
| Q12 | Référence visuelle | Aucune : Card, Modal, Field, ProgressBar existants servent tels quels. | Rien de nouveau à dessiner. |
| Q13 | Flèches « Financer plus tôt / plus tard » sur un projet daté (constat n° 1 de l'inspection) | **Masquées** sur un projet daté ; `deplacer` ne concerne que les projets sans date. | La date commande, pas la liste : une flèche qui ne change rien à l'écran est un mensonge. |
| Q14 | Ordre des alertes de l'accueil | Facture échue (rouge) → projet daté en retard (orange) → prochaine échéance → prochain projet. | Ce qui presse d'abord. |
| Q15 | `effortRequis` (« X €/mois nécessaires ») | **Supprimé** du moteur et des tests : la phrase qui l'affichait est remplacée par le verdict de rythme (Q7). | Pas de code mort (AGENTS.md, « No dead code »). |
| Q16 | Libellé au-dessus des deux boutons | « C'est quel genre d'argent ? » | Validé par le propriétaire. |

### Définitions pour le développeur

- **Retard d'un projet daté** (`retardMois`) : `ceil(moisRestants − moisAvantEcheance)` quand
  `enRetard`, sinon `0`. `moisRestants` est déjà le délai de bouclage **file d'attente
  comprise** ; `moisAvantEcheance` vient de `moisRestants(echeance, today)`.
- **Rythme qui mettrait à l'heure** (`rythmePourEtreALHeure`) : la clé du plus petit rythme
  (ordre 🐢 → ⚖️ → 🔥) avec lequel ce projet ne serait **plus** en retard, tout le reste égal
  (mêmes factures, même matelas — donc `partSansMatelas` si le matelas manque, même cascade) ;
  `null` quand même 🔥 ne suffit pas ; absent (`undefined`) pour un projet à l'heure ou sans
  date. Se calcule en rejouant le plan avec chaque rythme : fonction pure, déterministe.
- **Retard sans mesure** : quand aucun budget n'arrive au projet (`moisRestants` = `null`, par
  exemple 🐢 avec un matelas incomplet), `retardMois` vaut `null` et le projet daté est
  `enRetard` (il n'arrivera jamais à sa date). La ligne affiche alors « Aucun budget mensuel :
  ce projet n'avance pas pour l'instant. » puis la phrase de rythme ; l'accueil écrit
  « en retard sur ta date », sans nombre.
- Les deux champs sont portés par chaque ligne de `souples` ; les composants les lisent, ils
  ne calculent rien.

## Scénarios

# language: fr
Fonctionnalité: Projets à date cible

  Scénario: Un projet daté ne prend jamais la priorité sur l'investissement
    Soit une capacité d'épargne de 600 € par mois, le rythme ⚖️ Équilibré et un matelas plein
    Et un projet de 3 000 € sans rien de mis de côté, voulu dans 10 mois
    Quand le plan des mises de côté est calculé
    Alors la mensualité imposée est de 0 €
    Et le budget mensuel des projets est de 240 €
    Et le projet reçoit 240 € ce mois-ci, pas 300 €

  Scénario: Un projet daté dit de combien de mois il est en retard
    Soit le même projet servi à 240 € par mois
    Quand le plan est calculé
    Alors le projet est en retard
    Et son retard est de 3 mois

  Scénario: Un projet daté à l'heure n'affiche aucun retard
    Soit une capacité de 600 €, le rythme 🔥 Agressif et un projet de 3 000 € voulu dans 10 mois
    Quand le plan est calculé
    Alors le projet n'est pas en retard
    Et son retard est de 0 mois
    Et aucun rythme à adopter n'est proposé

  Scénario: Le verdict nomme le plus petit rythme qui mettrait à l'heure
    Soit une capacité de 600 €, le rythme ⚖️ Équilibré et un projet de 3 000 € voulu dans 10 mois
    Quand le plan est calculé
    Alors le rythme qui mettrait à l'heure est 🔥 Agressif

  Scénario: Quand aucun rythme ne suffit, le verdict le dit
    Soit une capacité de 600 € et un projet de 5 000 € voulu dans 10 mois
    Quand le plan est calculé
    Alors le rythme qui mettrait à l'heure est « aucun »

  Scénario: Le rythme qui mettrait à l'heure tient compte du matelas qui se remplit
    Soit une capacité de 600 €, un matelas qui manque, le rythme 🐢 Tranquille
    Et un projet de 1 000 € voulu dans 10 mois
    Quand le plan est calculé
    Alors le projet est en retard, car 🐢 fait attendre les projets tant que le matelas manque
    Et le rythme qui mettrait à l'heure est ⚖️ Équilibré, dont la part réduite de moitié (20 %) donne 120 € par mois

  Scénario: Les projets datés passent avant les projets sans date, par échéance
    Soit la liste, dans cet ordre : « Vélo » sans date, « Japon » voulu dans 6 mois, « Ski » voulu dans 3 mois
    Et un budget mensuel des projets de 200 €
    Quand le plan est calculé
    Alors « Ski » reçoit 200 € ce mois-ci, « Japon » 0 €, « Vélo » 0 €

  Scénario: Une facture garde la priorité sur tout
    Soit une capacité de 600 €, une facture de 1 200 € à payer dans 4 mois et un projet daté
    Quand le plan est calculé
    Alors la mensualité imposée est de 300 €
    Et le budget des projets se calcule sur les 300 € restants

  Scénario: Le formulaire distingue une facture d'un projet sans parler de date
    Soit le formulaire « Mettre de côté pour… » ouvert
    Alors il propose « Cet argent sortira de toute façon » et « C'est un projet, c'est moi qui décide »
    Et il ne contient plus la question « Tu dois payer à une date précise ? »

  Scénario: Un projet peut recevoir une date cible
    Soit le formulaire avec « C'est un projet, c'est moi qui décide » choisi
    Alors un champ « Je le veux pour… (optionnel) » est visible
    Et son aide dit « Une cible, pas une contrainte : l'app te dira si ton rythme suffit. »
    Quand on enregistre avec une date
    Alors la ligne est sauvée avec `imposee: false` et cette `dateCible`

  Scénario: La ligne d'un projet en retard affiche le retard et le rythme à adopter
    Soit la page « De côté » avec un projet en retard de 3 mois dont le rythme suffisant est 🔥 Agressif
    Alors sa ligne affiche « En retard de 3 mois sur ta date »
    Et « Passe au rythme 🔥 Agressif pour être à l'heure »

  Scénario: La ligne d'un projet qu'aucun rythme ne rattrape le dit
    Soit un projet en retard dont le rythme suffisant est « aucun »
    Alors sa ligne affiche « Aucun rythme ne suffit : repousse la date ou note un versement »

  Scénario: L'accueil signale un projet daté en retard, en orange
    Soit l'accueil avec un projet « Japon » en retard de 2 mois et aucune facture échue
    Alors la carte « Mises de côté » affiche « ✈️ Japon — en retard de 2 mois sur ta date » en orange

  Scénario: Une facture échue passe avant un projet en retard sur l'accueil
    Soit une facture échue et un projet en retard
    Alors la carte « Mises de côté » affiche la facture échue, en rouge, et pas le projet

  Scénario: Les flèches de réordonnancement disparaissent sur un projet daté
    Soit la page « De côté » avec un projet daté et un projet sans date
    Alors la ligne du projet daté n'a ni « Financer plus tôt » ni « Financer plus tard »
    Et la ligne du projet sans date les a

  Scénario: L'aide de page ne parle plus de date précise
    Soit l'aide « Comprendre cette page » de « De côté »
    Alors elle explique la distinction « sortira de toute façon » / « projet, je décide »
    Et elle ne contient plus « Tu dois payer à une date précise ? »

## UI & Layout Contract

- **Référence visuelle** : aucune — tous les composants existent et servent tels quels (Q12).
- **Arbre de composants** :

  | Composant | Couche | Statut |
  | --------- | ------ | ------ |
  | `FormulaireMiseDeCote` (`src/pages/Savings.jsx`) | ui | modifié : libellés des deux boutons, champ date proposé dans les deux cas |
  | Ligne de projet (`src/pages/Savings.jsx`, ~l. 580-610) | ui | modifié : deux phrases de verdict, lues depuis `retardMois` et `rythmePourEtreALHeure` |
  | Carte « Mises de côté » (`src/pages/Dashboard.jsx`, ~l. 480) | ui | modifié : une branche orange pour le premier projet daté en retard |
  | `PageHelp` entrée « De côté » (`src/components/help/PageHelp.jsx`, l. 324) | ui | modifié : texte |
  | `computeMisesDeCote` (`src/utils/misesDeCote.js`) | domain | modifié : tri des souples (Q4), `retardMois`, `rythmePourEtreALHeure` |
  | Card, Modal, Field, Input, Select, ProgressBar | ui | réutilisés tels quels |

- **États** :
  - vide : inchangé (`EmptyState` existant) ;
  - nominal, projet à l'heure : la ligne actuelle (« bouclé dans ~N mois (vers …) »), sans verdict ;
  - nominal, projet en retard : la ligne actuelle + « En retard de N mois sur ta date » + la phrase de rythme ;
  - matelas manquant : la bannière de rythme existante reste ; le verdict tient compte de la part réduite ;
  - hors connexion : inchangé (lecture du document local) ;
  - dialogue ouvert : le formulaire, avec le champ date visible quel que soit le choix.
- **Focus** : inchangé — le formulaire garde `autoFocus` sur le nom ; après « Enregistrer », la
  modale se ferme et le focus revient sur le bouton qui l'a ouverte (comportement de `Modal`).
- **Libellés** (dans les composants, comme le reste de l'app) :
  - bouton facture : « Cet argent sortira de toute façon » ;
  - bouton projet : « C'est un projet, c'est moi qui décide » ;
  - aide facture (inchangée) : « Une **facture** : impôts, assurance, vacances réservées. L'app calcule ce qu'il faut mettre de côté chaque mois pour être prêt à temps, et met cet argent à l'abri. » ;
  - aide projet : « Un **projet** : il avance avec une part de ce qui te reste chaque mois, jamais devant tes placements. Mets une date si tu en as une en tête : l'app te dira si ton rythme suffit. » ;
  - champ date du projet : « Je le veux pour… (optionnel) », aide « Une cible, pas une contrainte : l'app te dira si ton rythme suffit. » ;
  - champ date de la facture (inchangé) : « À payer en », aide « La mensualité en découle » ;
  - verdict retard : « En retard de {N} mois sur ta date » (N ≥ 1 ; « 1 mois » au singulier) ;
  - verdict rythme : « Passe au rythme {emoji} {Label} pour être à l'heure » ;
  - verdict sans issue : « Aucun rythme ne suffit : repousse la date ou note un versement » ;
  - accueil : « {emoji} {nom} — en retard de {N} mois sur ta date », classe orange (`text-amber-500`) ;
    sans mesure du retard : « {emoji} {nom} — en retard sur ta date » ;
  - au-dessus des deux boutons du formulaire : « C'est quel genre d'argent ? » ;
  - ligne sans budget : « Aucun budget mensuel : ce projet n'avance pas pour l'instant. »

## Hors périmètre

- Le Conseiller et le Plan : ils appliquent déjà la part fixe (`mensualiteImposee + budgetAlloue`).
- Un curseur de part libre (Q9), un « coup de pouce » ponctuel sur un projet (Q11), tout graphique.
- La migration des projets saisis en facture pour obtenir une date (Q10) : correction à la main.
- Toute règle sur le rééquilibrage ou les cibles d'investissement : elles ne bougent pas.

## Concepts travaillés

| Concept | Avant | Après |
| ------- | ----- | ----- |
| Part fixe vs priorité (cascade de l'épargne mensuelle) | discovered | applied |
| Date cible vs date imposée (facture) | applied | applied |
| Arbitrage d'un mois insuffisant (qui absorbe le manque) | discovered | applied |
