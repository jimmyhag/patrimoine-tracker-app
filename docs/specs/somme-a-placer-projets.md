# La somme à placer donne leur part aux projets

**Statut : 🟢 Implémenté**

Session du 2026-10-27, avec Jimmy.

## Contexte

Le Conseiller (`src/utils/advisor.js`, affiché par `src/components/AdvisorModal.jsx`) répond à
« où mettre l'argent disponible ? » en deux temps :

- **la somme disponible maintenant** (`aDeployer`, pré-remplie avec `disponible`, modifiable
  dans « Combien veux-tu placer ? ») : le matelas d'abord (`versMatelas`), puis tout le reste
  (`investissable`) réparti entre les poches de placement au prorata de leurs déficits ;
- **l'épargne de chaque mois** (`dca`) : factures, puis projets (`budgetAlloue`), puis matelas,
  puis placements.

Capture du propriétaire, 2026-10-27 : « Voici où mettre tes 2 066,89 € » ne propose que des ETF
et de la crypto, alors que le plan mensuel juste en dessous donne 249,60 € aux projets. C'est
contraire à la spec `projets-date-cible` (Q1) : les projets et les placements avancent ensemble,
chacun sa part fixe, aucun ne passe devant l'autre. La somme disponible ne respectait cette
règle que pour l'épargne du mois.

Ce qui existe et que la spec réutilise : `PROFILS` (`src/utils/misesDeCote.js`, `part` et
`partSansMatelas`), le profil choisi (`g.misesDeCote.profil`), les projets souples non réglés et
ce qui leur manque (`souples[].reste`), le livret des projets (spec `livret-des-projets` :
`g.misesDeCote.livretProjets`), la ligne mensuelle `Projets (à garder en cash/livret)`.

À ne pas casser : le matelas passe avant tout ; une facture est déjà réservée en entier (elle
ne reçoit rien de plus) ; les lignes de « Voici où mettre » totalisent exactement la somme
annoncée ; chaque chiffre vient de `src/utils/`.

## Décisions

| #  | Question | Décision | Pourquoi |
| -- | -------- | -------- | -------- |
| Q1 | Part des projets dans la somme disponible | La même part fixe que pour l'épargne du mois (le rythme choisi : 🐢 20 %, ⚖️ 40 %, 🔥 60 %), appliquée à ce qui reste **après le matelas**, plafonnée à ce qui manque encore aux projets. Le reste va aux placements, comme aujourd'hui. | Une seule règle de partage, que l'argent arrive chaque mois ou d'un coup. |
| Q2 | Où va l'argent des projets | Sur le livret des projets s'il y en a un ; sinon « à garder en cash ou sur un livret ». | Le livret des projets les alimente déjà tout seul : y verser fait monter les projets et le Conseiller ne le repropose plus. |
| Q3 | Matelas incomplet | **Amendée après inspection.** Pour une somme ponctuelle, le matelas passe avant tout, quel que soit le rythme : tant que la somme ne le comble pas, les projets ne reçoivent rien. Une fois comblé, la part est celle du rythme (`profil.part`). `partSansMatelas` reste la règle du budget **mensuel** seulement. | La règle « le matelas passe AVANT tout » du Conseiller existait déjà pour une somme ponctuelle ; la version précédente de Q3 n'avait aucun effet (inspection, constat 5). |
| Q4 | Quels projets | Tous les projets souples non réglés qui ne sont pas au complet (suivis par le livret ou financés ailleurs). Les factures, non. | Une facture est déjà réservée en entier. |
| Q5 | Cibles des placements | L'argent qui part aux projets quitte la base des pourcentages, comme celui du matelas. | Sinon le plan pousserait les placements au-delà de leur cible avec de l'argent déjà promis. |
| Q6 | Le montant saisi change | La part des projets se recalcule avec le montant saisi, même règle. | « Change le montant, tout se recalcule. » |
| Q7 | Aucun projet à financer | Rien ne change : tout va aux placements, comme aujourd'hui. | — |
| Q9 | Plan mensuel (inspection, constat 1, bloquant) | Inchangé par cette fonctionnalité : ses déficits se calculent sur la base d'avant (`T + argentNeuf − versMatelas`), sans `versProjets`. | Hors périmètre de la spec ; sinon la part ponctuelle des projets bloquait chaque mois de l'argent « à garder sur tes comptes ». |
| Q10 | « passerait de X % à Y % » (inspection, constat 2, bloquant ; défaut préexistant compris) | Le « après » se calcule sur la même base que les cibles (`base`) : une poche qui atteint sa cible affiche exactement sa cible. | Sinon « 33,3 % à 36,7 % (tu vises 50 %) » ou « 70,1 % à 99,0 % (tu vises 70 %) » : des chiffres faux. |
| Q11 | Textes sans cibles fixées (constats 3, 4, 9) | `buildAdvice` expose `sansCibles`. Avertissement : « … je me contente de remplir ton argent de secours et tes projets ». Reste sans cibles : « Il resterait {X} : fixe ta répartition dans Réglages pour savoir où le placer. » (au lieu de « tu as déjà atteint la répartition que tu visais »), idem pour l'état « Tout est déjà à l'équilibre ». État vide : « l'argent de secours d'abord, puis tes projets et tes placements ». | Ces textes devenaient faux avec la ligne Projets. |
| Q12 | Sans livret des projets (non vérifiable, inspection) | Le sous-titre ajoute « — note-le ensuite dans De côté ». | Sans livret, l'app ne voit pas cet argent mis de côté et le reproposerait. |
| Q13 | Coupure du sous-titre | Espace insécable entre l'emoji du rythme et son nom. | « ⚖️ / Équilibré » sur deux lignes. |
| Q8 | Libellé de la ligne | « Projets », sous-titre « sur ton {livret} · ton rythme {emoji} {Label} ({part} %) », ou « à garder en cash ou sur un livret · ton rythme … » sans livret des projets. Placée juste après la ligne des livrets (matelas), avant les placements. | Le lecteur voit où verser et pourquoi ce montant. |

### Définitions pour le développeur

- `resteProjets` : somme des `reste` des projets souples non réglés (Q4).
- `partProjets` (Q3 amendée) : `profil.part` si `versMatelas >= manqueMatelas`, sinon `0`.
- `versProjets` : `min(resteProjets, (aDeployer − versMatelas) × partProjets)`.
- `investissable` : `aDeployer − versMatelas − versProjets` ; `base` des déficits : la base
  actuelle diminuée aussi de `versProjets` (Q5).
- Une action `{ key: 'projets', label: 'Projets', montant, versLivret: { nom } | null, rythme: { emoji, label, part } }`
  dans `actions`, entre la ligne `epargne` et les placements, quand `versProjets > 0,5 €`.
  `totalActions` l'inclut : `resteLiquidites` ne la compte pas comme un reste.

## Scénarios

# language: fr
Fonctionnalité: La somme à placer donne leur part aux projets

  Scénario: La somme à placer donne leur part aux projets
    Soit 2 000 € à placer, le matelas plein, le rythme ⚖️ Équilibré
    Et un projet auquel il manque 3 000 €
    Quand le Conseiller répartit la somme
    Alors les projets reçoivent 800 €
    Et les placements se partagent 1 200 €

  Scénario: Les projets ne reçoivent jamais plus que ce qui leur manque
    Soit 2 000 € à placer, le matelas plein, le rythme ⚖️ Équilibré
    Et un projet auquel il manque 300 €
    Quand le Conseiller répartit la somme
    Alors les projets reçoivent 300 €
    Et les placements se partagent 1 700 €

  Scénario: Sans projet à financer, tout va aux placements
    Soit 2 000 € à placer, le matelas plein et aucun projet incomplet
    Quand le Conseiller répartit la somme
    Alors aucune ligne « Projets » n'apparaît
    Et les placements se partagent 2 000 €

  Scénario: Le matelas passe d'abord, les projets prennent leur part sur le reste
    Soit 2 000 € à placer, 500 € qui manquent au matelas, le rythme ⚖️ Équilibré
    Et un projet auquel il manque 3 000 €
    Quand le Conseiller répartit la somme
    Alors le matelas reçoit 500 €
    Et les projets reçoivent 600 €
    Et les placements se partagent 900 €

  Scénario: Tant que le matelas n'est pas comblé, les projets attendent
    Soit 2 000 € à placer, 3 000 € qui manquent au matelas, le rythme 🔥 Agressif
    Et un projet auquel il manque 3 000 €
    Quand le Conseiller répartit la somme
    Alors le matelas reçoit 2 000 €
    Et aucune ligne « Projets » n'apparaît

  Scénario: Une facture ne reçoit rien de la somme à placer
    Soit 2 000 € à placer, le matelas plein, le rythme ⚖️ Équilibré
    Et une facture de 900 € et aucun projet
    Quand le Conseiller répartit la somme
    Alors aucune ligne « Projets » n'apparaît

  Scénario: Les lignes totalisent exactement la somme à placer
    Soit 2 066,89 € à placer, le matelas plein, le rythme ⚖️ Équilibré et un projet auquel il manque 3 000 €
    Quand le Conseiller répartit la somme
    Alors la somme des lignes vaut 2 066,89 €

  Scénario: Changer le montant recalcule la part des projets
    Soit le matelas plein, le rythme ⚖️ Équilibré et un projet auquel il manque 3 000 €
    Quand on saisit 1 000 € à placer
    Alors les projets reçoivent 400 €

  Scénario: L'argent des projets ne compte pas dans les cibles des placements
    Soit 2 000 € à placer, le matelas plein, le rythme ⚖️ Équilibré, un projet auquel il manque 3 000 €
    Et une seule poche de placement visée à 100 %
    Quand le Conseiller répartit la somme
    Alors cette poche reçoit 1 200 €, pas davantage

  Scénario: La base des cibles ne compte pas l'argent promis aux projets
    Soit 1 000 € à placer, le matelas plein, le rythme ⚖️ Équilibré, un projet auquel il manque 3 000 €
    Et deux poches visées à 50 % chacune, dont la bourse déjà à sa part
    Quand le Conseiller répartit la somme
    Alors la bourse ne reçoit que ce qui la ramène à 50 % de la base sans les projets

  Scénario: Le plan mensuel ne change pas avec la ligne Projets
    Soit deux poches visées à 50 % chacune, 500 € d'épargne par mois, un projet incomplet
    Quand le Conseiller calcule le plan mensuel avec ou sans somme à placer
    Alors le plan mensuel est identique et ne garde rien « sur tes comptes »

  Scénario: Une poche qui atteint sa cible affiche exactement sa cible
    Soit deux poches visées à 50 % chacune et une somme à placer qui les y amène
    Quand le Conseiller répartit la somme
    Alors chacune affiche « passerait … à 50,0 % (tu vises 50 %) »

  Scénario: Sans cibles fixées, le reste renvoie vers Réglages
    Soit aucune cible fixée, 1 000 € à placer et un projet incomplet
    Quand le Conseiller répartit la somme
    Alors il affiche « Il resterait 600 € : fixe ta répartition dans Réglages pour savoir où le placer. »
    Et l'avertissement dit « je me contente de remplir ton argent de secours et tes projets »

  Scénario: La ligne Projets dit où verser, avec le livret des projets
    Soit le livret des projets « Livret A » et une ligne Projets de 800 € au rythme ⚖️ Équilibré
    Alors « Voici où mettre » affiche « Projets » et 800 €
    Et le sous-titre « sur ton Livret A · ton rythme ⚖️ Équilibré (40 %) »

  Scénario: La ligne Projets sans livret des projets
    Soit aucun livret des projets et une ligne Projets de 800 € au rythme ⚖️ Équilibré
    Alors le sous-titre est « à garder en cash ou sur un livret · ton rythme ⚖️ Équilibré (40 %) — note-le ensuite dans De côté »

## UI & Layout Contract

- **Référence visuelle** : capture du Conseiller fournie le 2026-10-27 (non versée : données
  personnelles). Aucun composant nouveau.
- **Arbre de composants** :

  | Composant | Couche | Statut |
  | --------- | ------ | ------ |
  | `buildAdvice` (`src/utils/advisor.js`) | domain | modifié : `versProjets`, action `projets`, base des déficits |
  | `AdvisorModal` (`src/components/AdvisorModal.jsx`) | ui | modifié : sous-titre de la ligne `projets` |
  | `misesDeCote` (`src/utils/misesDeCote.js`) | domain | lu tel quel (profil, souples, livret) ; exposer ce qui manque si besoin |

- **États** : aucun projet incomplet → page actuelle ; matelas non comblé en 🐢 → pas de ligne
  Projets ; montant saisi → recalcul immédiat (comportement existant du champ).
- **Focus** : inchangé.
- **Libellés** (sous-titres remplacés le 2026-10-27 par `part-des-projets-stable.md`, Q6) :
  - ligne : « Projets » ;
  - sous-titre avec livret : « sur ton {livret} · ton rythme {emoji} {Label} ({part} %) » ;
  - sous-titre sans livret : « à garder en cash ou sur un livret · ton rythme {emoji} {Label} ({part} %) — note-le ensuite dans De côté » ;
  - espace insécable entre {emoji} et {Label} ;
  - textes sans cibles : voir Q11.
- **Titres des tests** : identiques aux scénarios, caractère pour caractère (apostrophe droite ' comme dans cette spec).

## Hors périmètre

- Le bloc « D'où vient le montant à placer » : il retire déjà ce qui est promis (ligne « − promis, pas encore payé 🎯 »).
- Le plan mensuel (`dca`) : il donnait déjà leur part aux projets.
- Le Plan (`PlanModal`) et l'accueil.

## Concepts travaillés

| Concept | Avant | Après |
| ------- | ----- | ----- |
| Une même règle de partage pour un flux mensuel et une somme ponctuelle | | applied |
