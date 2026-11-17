# Une facture déjà couverte par les comptes ne se paie pas deux fois

**Statut : 🟢 Implémenté**

Session du 2026-10-27, avec Jimmy.

## Contexte

Constat du propriétaire, sur ses vraies données (export du 2026-10-27, non versé : données
personnelles) : il ajoute un « Voyage Maroc », 700 €, « Cet argent sortira de toute façon »,
à payer en novembre, rien de noté comme déjà mis de côté. Calcul de l'app :

- la facture est **réservée en entier** sur l'argent actuel (`reserveImposees`,
  `src/utils/misesDeCote.js`) : « tu peux placer » passe de 1 974,90 € à 1 274,90 € — juste,
  l'argent est sur le compte et va partir ;
- **et** sa mensualité vaut `reste ÷ mois` avec `reste = cible − montantActuel` (saisi à la
  main, 0 €) : le plan mensuel du Conseiller demande 350 €/mois, puis 700 € le 1er novembre,
  pris sur l'épargne du mois ; le budget des projets (`capacité − mensualitéImposée`) baisse
  d'autant, et l'Appartement passe de 5 à 11 mois de retard.

Le même argent est donc compté deux fois : bloqué sur les comptes **et** réclamé à l'épargne.

Ce qui existe et que la spec réutilise : `computeMisesDeCote` reçoit déjà `excedentCourant`
(compte courant au-delà de sa réserve jusqu'à la paie), `epargneSecurisee`, `matelasCible` et
`livretProjets` (spec `livret-des-projets`) ; l'ordre sur les comptes y est déjà fixé : secours,
puis factures, puis projets (`facturesSurLivrets`). Même principe que le livret des projets :
un montant **dérivé** de l'argent réellement présent remplace une étiquette saisie à la main.

À ne pas casser : une facture non réglée reste **réservée en entier** (règle existante, l'argent
va sortir) ; le règlement (« c'est payé ? ») et l'échéance ne changent pas ; le livret des
projets reste servi après les factures.

## Décisions

| #  | Question | Décision | Pourquoi |
| -- | -------- | -------- | -------- |
| Q1 | Qu'est-ce qui est « déjà mis de côté » pour une facture ? | La part de la facture que l'**argent libre des comptes** couvre déjà : l'excédent du compte courant, puis les livrets au-delà du secours. Elle remplace la saisie à la main quand elle est plus grande (jamais additionnée à elle : c'est le même argent). | Une facture couverte par les comptes n'a plus rien à recevoir de l'épargne du mois. |
| Q2 | Plusieurs factures | Couvertes dans l'ordre des échéances, la plus proche d'abord, chacune jusqu'à son montant. | Ce qui sort en premier est servi en premier. |
| Q3 | Ce qui n'est jamais pris pour couvrir | La trésorerie jusqu'à la paie et l'argent de secours. | Ce sont des besoins, pas de l'argent libre (décisions antérieures). |
| Q4 | La mensualité | `reste ÷ mois restants` sur ce qui n'est **pas** couvert. Une facture entièrement couverte a une mensualité de 0 €. | Le plan mensuel ne réclame que ce qui manque vraiment. |
| Q5 | Ce qui reste réservé | Inchangé : le montant **entier** de la facture reste bloqué jusqu'au règlement. | L'argent va sortir. |
| Q6 | Le livret des projets | Les factures passent avant les projets suivis sur le livret (déjà vrai) ; la couverture d'une facture ne fait que le dire. | Cohérence avec `livret-des-projets` Q5. |
| Q7 | L'afficher | Une facture couverte, même en partie, dit « couvert par tes comptes » sous son montant. Entièrement couverte : « Déjà couvert par l'argent de tes comptes — rien à mettre de côté chaque mois. » à la place de la phrase de mensualité. | Le montant change sans que l'utilisateur l'ait saisi : il doit comprendre pourquoi. |
| Q9 | Les saisies à la main et la couverture (inspection, constat 1, bloquant) | L'argent déjà **noté** (saisies des factures et des projets non suivis par le livret) est de l'argent présent sur les comptes : il est retiré de l'argent libre **avant** la couverture. Chaque facture ne se fait couvrir que ce qui lui manque au-delà de sa saisie. | Sinon deux factures (ou une facture et un projet) se partageaient les mêmes euros. |
| Q10 | Une facture échue couverte (constat 2, bloquant) | Elle reste « échue » et « à régler » : l'état échu ne dépend que de la date et de la saisie, jamais de la couverture ; son affichage passe avant « au complet ». | L'échéance ne change pas (« À ne pas casser »). |
| Q11 | L'alerte « plus que tes liquidités » (constat 3, bloquant) | Elle ne compte que ce que l'utilisateur a **saisi**, jamais la couverture calculée. | Un montant dérivé est plafonné par construction à l'argent réel. |
| Q12 | « J'ai mis de côté » sur une facture couverte en partie (constat 5) | Le versement s'ajoute à la **saisie**, jamais au montant effectif ; l'aperçu « X → Y » montre ce que le domaine calculera (fonction pure de `src/utils/`). | Ne pas figer dans les données un montant recalculé à chaque fois. |
| Q13 | Finitions (constats 6, 7) | Le domaine expose `couvertEntier` ; la phrase « Déjà couvert… » est en `text-emerald-700 dark:text-emerald-400`. | Un composant ne calcule pas ; contraste 4,5:1 en thème clair. |
| Q14 | Aide de page | La section « Déjà mis de côté » de l'aide ajoute : « Une facture que l'argent libre de tes comptes couvre déjà ne te demande plus rien chaque mois : l'app la compte comme mise de côté. » | L'aide disait « une étiquette, pas un compte à part ». |
| Q15 | Le chiffre de l'alerte de dépassement (re-inspection, constat 1, bloquant) | L'alerte affiche le total **noté** (`totalNote`, exposé par le domaine), le même qui la déclenche (Q11). | Elle affichait un total couverture comprise : « 1 000 € » pour 300 € notés. |
| Q16 | Une facture échue et couverte (re-inspection, constat 3) | Son affichage reste celui d'une facture échue : pas de mention « couvert par tes comptes », bouton 🐷 conservé. | « Échue → inchangé » (États). |
| Q17 | Accueil, facture couverte en entier | Elle reste « Prochaine échéance » sur l'Accueil, avec « déjà couverte par tes comptes » à la place de la mensualité. | Savoir qu'elle arrive reste utile, même sans rien à mettre de côté. |
| Q18 | Tests de `apercuVersement` | Tests unitaires de Q12, dans leur propre bloc : acceptés sans scénario. | — |
| Q8 | Le contournement en attendant | Saisir « Déjà mis de côté » = 700 € sur le voyage (dit au propriétaire). Avec Q1, la saisie reste possible et n'est jamais additionnée. | — |

### Définitions pour le développeur

- `dispoFactures` : `excedentCourant + max(0, epargneSecurisee − min(epargneSecurisee, matelasCible))`.
- `libreFactures` (Q9) : `max(0, dispoFactures − Σ min(saisie, cible))` sur les factures non
  réglées et les projets souples non réglés **non suivis** par le livret des projets.
- Pour chaque facture non réglée, dans l'ordre des échéances : `couvertParComptes =
  min(montantCible − min(saisie, montantCible), libreFactures restant)` ; le restant diminue d'autant.
- `montantActuel` (effectif) = `min(saisie, montantCible) + couvertParComptes` ;
  `couvertEntier` = `couvertParComptes > 0` et `montantActuel >= montantCible` ;
  `echue` se calcule sur la saisie (Q10) ; `reste`,
  `finance`, `mensualite` et `progression` en découlent comme aujourd'hui. La ligne porte aussi
  `couvertParComptes` et `montantSaisi` (la saisie d'origine, pour le formulaire).
- `reserveImposees` reste la somme des `montantCible` (Q5).
- Tout se calcule dans `src/utils/` ; la page lit `couvertParComptes`.

## Scénarios

# language: fr
Fonctionnalité: Une facture déjà couverte par les comptes

  Scénario: Une facture couverte par les comptes ne demande plus rien chaque mois
    Soit 2 000 € sur le compte courant au-delà de sa réserve et un secours complet sur le livret
    Et une facture de 700 € à payer dans 2 mois, rien de noté
    Quand le plan est calculé
    Alors la facture a 700 € mis de côté, couverts par les comptes
    Et sa mensualité est de 0 €

  Scénario: Une facture en partie couverte ne demande que le reste
    Soit 200 € sur le compte courant au-delà de sa réserve et un livret qui ne porte que le secours
    Et une facture de 900 € à payer dans 3 mois, rien de noté
    Quand le plan est calculé
    Alors la facture a 200 € mis de côté, couverts par les comptes
    Et sa mensualité est de 233,33 €

  Scénario: La trésorerie jusqu'à la paie et le secours ne couvrent jamais une facture
    Soit un compte courant exactement à sa réserve et un livret exactement au secours
    Et une facture de 900 € à payer dans 3 mois, rien de noté
    Quand le plan est calculé
    Alors la facture n'est pas couverte
    Et sa mensualité est de 300 €

  Scénario: La facture la plus proche est couverte d'abord
    Soit 1 000 € sur le compte courant au-delà de sa réserve et un livret qui ne porte que le secours
    Et une facture de 600 € dans 4 mois et une facture de 800 € dans 2 mois
    Quand le plan est calculé
    Alors la facture de 800 € est entièrement couverte et a une mensualité de 0 €
    Et la facture de 600 € a 200 € couverts et une mensualité de 100 €

  Scénario: La saisie à la main n'est jamais additionnée à la couverture
    Soit 2 000 € sur le compte courant au-delà de sa réserve
    Et une facture de 700 € avec 300 € notés à la main
    Quand le plan est calculé
    Alors la facture a 700 € mis de côté, pas 1 000 €

  Scénario: Une facture couverte reste réservée en entier
    Soit 2 000 € sur le compte courant au-delà de sa réserve et une facture de 700 € couverte
    Quand le plan est calculé
    Alors 700 € restent réservés pour la facture

  Scénario: Une facture couverte n'ampute plus le budget des projets
    Soit une capacité d'épargne de 1 248 € par mois, le rythme 🐢 Tranquille, le matelas plein
    Et 2 000 € sur le compte courant au-delà de sa réserve et une facture de 700 € dans 2 mois
    Quand le plan est calculé
    Alors le budget mensuel des projets est de 249,60 €

  Scénario: Les livrets couvrent une facture avant le livret des projets
    Soit le Livret A désigné comme livret des projets, à 2 056 €, avec un secours de 1 356 €
    Et un compte courant exactement à sa réserve
    Et une facture de 700 € et un projet suivi de 4 500 €
    Quand le plan est calculé
    Alors la facture est entièrement couverte
    Et le projet suivi a 0 € mis de côté

  Scénario: Deux factures ne se partagent pas le même argent
    Soit 700 € sur le compte courant au-delà de sa réserve et un livret qui ne porte que le secours
    Et une facture de 700 € dans 2 mois sans rien de noté, et une facture de 700 € dans 3 mois avec 700 € notés
    Quand le plan est calculé
    Alors la facture notée a 700 € mis de côté
    Et la facture sans rien de noté n'est pas couverte et a une mensualité de 350 €

  Scénario: L'argent noté pour un projet ne couvre pas une facture
    Soit aucun livret des projets, 2 000 € sur le compte courant au-delà de sa réserve
    Et un projet avec 2 000 € notés et une facture de 700 € dans 2 mois sans rien de noté
    Quand le plan est calculé
    Alors la facture n'est pas couverte et a une mensualité de 350 €

  Scénario: Une facture échue couverte reste à régler
    Soit une facture de 700 € dont l'échéance est passée, rien de noté, et 2 000 € libres sur les comptes
    Quand le plan est calculé
    Alors la facture est échue et à régler

  Scénario: L'alerte de dépassement ne compte que les saisies
    Soit un secours incomplet, 2 000 € sur le compte courant au-delà de sa réserve et une facture de 700 € sans rien de noté
    Quand le plan est calculé
    Alors l'alerte « plus que tes liquidités disponibles » ne se déclenche pas

  Scénario: Un versement sur une facture couverte en partie s'ajoute à la saisie
    Soit une facture de 900 € dont 200 € couverts par les comptes et rien de noté
    Quand on note un versement de 233 €
    Alors la saisie enregistrée est de 233 €

  Scénario: Modifier une facture couverte propose la saisie à la main, pas le montant calculé
    Soit une facture de 900 € avec 300 € notés, couverte en entier par les comptes
    Quand on la modifie
    Alors le champ « Déjà mis de côté (€) » propose 300

  Scénario: L'aide de page explique la facture couverte
    Soit l'aide « Comprendre cette page » de « De côté »
    Alors elle dit qu'une facture couverte par l'argent libre des comptes ne demande plus rien chaque mois

  Scénario: L'alerte de dépassement affiche le total noté
    Soit un secours incomplet, 300 € notés sur un projet et une facture de 700 € couverte par les comptes
    Et l'alerte de dépassement déclenchée par les saisies
    Alors elle affiche 300 €, pas 1 000 €

  Scénario: Une facture échue couverte garde l'affichage d'une facture échue
    Soit une facture de 700 € échue, rien de noté, couverte par les comptes
    Alors sa ligne n'affiche pas « couvert par tes comptes »
    Et elle garde son bouton « J'ai mis de côté »

  Scénario: L'accueil annonce une facture couverte qui arrive
    Soit une facture de 700 € à payer le mois prochain, couverte en entier, et aucune facture échue
    Alors la carte « Mises de côté » de l'accueil affiche « Prochaine échéance » avec cette facture et « déjà couverte par tes comptes »

  Scénario: La ligne d'une facture couverte le dit
    Soit une facture de 700 € entièrement couverte par les comptes
    Alors sa ligne affiche « couvert par tes comptes »
    Et « Déjà couvert par l'argent de tes comptes — rien à mettre de côté chaque mois. »

  Scénario: La ligne d'une facture en partie couverte garde sa mensualité
    Soit une facture de 900 € dont 200 € couverts, à payer dans 3 mois
    Alors sa ligne affiche « couvert par tes comptes »
    Et « 233,33 € à mettre de côté chaque mois pendant 3 mois »

## UI & Layout Contract

- **Référence visuelle** : aucune (données personnelles) ; texte ajouté aux lignes existantes.
- **Arbre de composants** :

  | Composant | Couche | Statut |
  | --------- | ------ | ------ |
  | `computeMisesDeCote` (`src/utils/misesDeCote.js`) | domain | modifié : `couvertParComptes`, `montantActuel` effectif |
  | Ligne d'une facture (`src/pages/Savings.jsx`, ~l. 670) | ui | modifié : mention et phrase de Q7 |
  | Formulaire de modification | ui | la saisie d'origine (`montantSaisi`) est proposée, jamais le montant calculé |

- **États** : facture non couverte → ligne actuelle ; en partie → « couvert par tes comptes » + mensualité ; entièrement → « couvert par tes comptes » + « Déjà couvert… » ; échue → inchangé.
- **Focus** : inchangé.
- **Libellés** : « couvert par tes comptes » ; « Déjà couvert par l'argent de tes comptes — rien à mettre de côté chaque mois. » ; accueil : « {emoji} {nom} — déjà couverte par tes comptes ».

## Hors périmètre

- Le règlement d'une facture, son échéance, sa réservation entière.
- Les projets (ils ont déjà le livret des projets).
- Le Conseiller : il lit la nouvelle `mensualiteImposee`, sa présentation ne change pas.

## Concepts travaillés

| Concept | Avant | Après |
| ------- | ----- | ----- |
| Double comptage d'un même argent (réservé et réclamé) | | applied |
