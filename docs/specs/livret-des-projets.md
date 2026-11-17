# Livret des projets : le surplus du livret remplit les projets tout seul

**Statut : 🟢 Implémenté**

Session du 2026-10-27, avec Jimmy.

## Contexte

Aujourd'hui, le « déjà mis de côté » d'un projet (`projets[].montantActuel`) est une étiquette
saisie à la main (bouton « Noter un versement », `deposer` dans `src/hooks/useMisesDeCote.js`).
Quand le propriétaire pose de l'argent pour un projet sur son Livret A sans le noter, l'app ne
le sait pas : ce surplus tombe dans « livrets au-delà du secours » (`livretsAuDela`,
`src/utils/calculations.js` ~l. 866), et le Conseiller propose de l'investir (capture du
2026-10-27 : « tu peux placer 2 066,89 € »).

Le propriétaire a fixé la cible « livrets au-delà du secours » à 0 % : sur ses livrets, un
euro au-delà de l'argent de secours est soit promis à un projet, soit en attente d'être placé.
L'app peut donc l'attribuer elle-même.

Ce qui existe et que la spec réutilise :

- `computeMisesDeCote` (`src/utils/misesDeCote.js`) : la cascade des projets souples, triés
  datés d'abord par échéance puis ordre de liste (`trierSouples`, spec
  `projets-date-cible`, Q4) ; `reserve = reserveImposees + reserveSouples`.
- `computeGlobal` (`src/utils/calculations.js`) : `epargneSecurisee` (somme des comptes
  `type: 'Épargne'`), `matelasReserve = min(epargneSecurisee, fondsCibleMontant)`, `promis`,
  `cashAPlacer`, `promisSurLivrets` (les promesses que l'excédent du compte courant ne couvre
  pas sont prises sur les livrets), `livretsAuDela`.
- Le Conseiller (`src/utils/advisor.js`) : `disponible = liquidites − plancher −
  misesDeCote.reserve`. Il n'a qu'à lire la nouvelle réserve.
- `parametres` (`src/hooks/useSettings.js`) : un champ ajouté ne casse rien (schéma v1, aucune
  clé renommée ni supprimée).

À ne pas casser (`AGENTS.md`, « Working rules » et « Architecture ») : chaque chiffre affiché
vient de `src/utils/` ; une facture non réglée reste réservée en entier ; sans livret désigné,
tout se comporte exactement comme aujourd'hui.

## Décisions

| #   | Question | Décision | Pourquoi |
| --- | -------- | -------- | -------- |
| Q1  | Quels comptes alimentent les projets ? | **Un livret désigné** (« le livret des projets »), pas tous les comptes Épargne. | Un LDDS ou un autre livret gardé pour autre chose n'est pas aspiré par erreur. |
| Q2  | Que devient la saisie à la main ? | Pour un projet suivi par le livret, le montant **calculé remplace** la saisie : le livret fait foi. Un projet peut être marqué « financé ailleurs » et garde alors la saisie à la main. | Additionner compterait deux fois le même argent. |
| Q3  | Surplus plus grand que tous les projets ? | Une fois tous les projets au complet, l'excédent redevient de l'argent libre (à placer), et le Conseiller le propose. | Rien n'est bloqué sans raison. |
| Q4  | Montrer d'où vient le chiffre | Sur chaque projet suivi : « pris sur ton {nom du livret} ». | Le montant bouge sans que l'utilisateur l'ait touché : il doit comprendre pourquoi. |
| Q5  | Ordre sur le livret | Argent de secours → factures → projets → libre. | Le secours est un besoin, une facture sortira de toute façon, un projet est un choix. |
| Q6  | Plusieurs livrets : où est l'argent de secours ? | Le secours se compte **d'abord sur les autres livrets** ; le livret des projets ne le porte que pour ce que les autres ne couvrent pas. | Désigner un livret pour les projets, c'est dire que les autres portent le reste. |
| Q7  | Le livret baisse sous secours + factures | Les projets suivis tombent à 0 € mis de côté, jamais en négatif ; rien d'autre ne change (le Conseiller réclame déjà le secours manquant). | Pas de ruine maquillée, pas d'alerte en double. |
| Q8  | Où choisir le livret | En haut de la page « De côté », un choix « Livret des projets » : tes comptes Épargne + « Aucun — je note à la main » (par défaut). Stocké dans `parametres.livretProjetsId`. | Là où on regarde ses projets. Par défaut, rien ne change pour personne. |
| Q9  | Livret supprimé ou devenu un compte courant | Comme « Aucun » : retour à la saisie à la main, les anciennes saisies réapparaissent. | Jamais de projet qui pointe dans le vide. |
| Q10 | Le bouton « Noter un versement » | Masqué sur un projet suivi (le livret fait foi) ; inchangé sur un projet « financé ailleurs » et sur les factures. | Un bouton sans effet serait un mensonge (même règle que les flèches, spec précédente Q13). |
| Q11 | Les factures | Hors de ce mécanisme : leur argent est déjà pris en priorité sur les livrets, leur « déjà mis de côté » reste à la main. | Elles ont déjà leur garde-fou ; le demandeur parlait des projets. |
| Q12 | Payer un projet suivi (« c'est payé ? ») | Le compte proposé par défaut est le livret des projets. | C'est de là que l'argent sort vraiment. |
| Q13 | Mode démo | Le Livret A de démo est le livret des projets. | Pour que la vérification `ui` voie la fonctionnalité. |
| Q14 | Verdict « aucun rythme ne suffit » d'un projet suivi (inspection, constat 1) | « Aucun rythme ne suffit : repousse la date ou verse sur ton {livret} ». Inchangé pour un projet non suivi. | On ne peut plus « noter un versement » sur un projet suivi. |
| Q15 | Aide de page « Déjà mis de côté » (inspection, constat 2) | Ajouter : « Avec un livret des projets, c'est lui qui fait foi : ce qu'il porte au-delà du secours et des factures remplit tes projets tout seul. » | L'aide décrivait encore la seule saisie à la main. |
| Q16 | Argent d'un projet « financé ailleurs » (inspection, non vérifiable) | Il passe **avant** les projets suivis dans l'ordre du livret, comme les factures : l'excédent du compte courant le couvre d'abord, le reste se prend sur les livrets et réduit `dispoProjets`. | Sinon le même argent est promis deux fois (« never show a wrong figure »). |
| Q17 | Place de la case « Je le finance ailleurs » | Après la question « C'est quel genre d'argent ? », visible seulement pour un projet. | Elle dépend de ce choix. |
| Q18 | Choisir le livret | Un toast confirme : « Livret des projets : {nom} », ou « Tes projets se notent à la main » pour « Aucun ». | Même retour que le choix du rythme, juste à côté. |
| Q19 | Contraste de « pris sur ton … » (inspection, constat 3) | `text-blue-600 dark:text-blue-400`. | 3,7:1 en thème clair, sous le seuil de 4,5:1. |
| Q20 | `today` (inspection, constat 5, préexistant) | `computeGlobal` transmet son `today` à `computeMisesDeCote`, dans un commit à part. | Une fonction du domaine prend la date en paramètre (`AGENTS.md`, « Ports and adapters »). |

### Définitions pour le développeur

- **Livret des projets** : le compte d'id `parametres.livretProjetsId`, s'il existe et qu'il est
  de type `Épargne` ; sinon aucun (Q9).
- **Factures sur livrets** (`facturesSurLivrets`) : `max(0, reserveImposees − max(0,
  liquiditesCourantes − reserveCourant))` — la part des factures que l'excédent du compte
  courant ne couvre pas (même règle que `promisSurLivrets` aujourd'hui, restreinte aux factures).
- **Ailleurs sur livrets** (`ailleursSurLivrets`, Q16) : `max(0, reserveAilleurs − max(0,
  excedentCourant − reserveImposees))`, où `reserveAilleurs` est la somme des `montantActuel`
  des projets « financés ailleurs » non réglés.
- **Disponible pour les projets** (`dispoProjets`) : `min(soldeDuLivret, max(0,
  epargneSecurisee − matelasReserve − facturesSurLivrets − ailleursSurLivrets))`. Le `min`
  applique Q6 : le secours, les factures et les projets financés ailleurs se prennent d'abord
  sur les autres livrets.
- **Répartition** : `dispoProjets` se distribue sur les projets **suivis** non réglés, dans
  l'ordre de `trierSouples`, chacun plafonné à `montantCible` ; le résultat est leur
  `montantActuel`. Un projet suivi porte `suiviPar: { id, nom }` (le livret) ; un projet
  « financé ailleurs » (`financeAilleurs: true` dans `projets[]`) ou une facture n'en porte pas.
- **D'où sort l'argent promis** : l'argent attribué aux projets suivis est sur le livret ; il
  se déduit donc de `livretsAuDela`, jamais de `cashAPlacer`. Les autres promesses (factures,
  projets financés ailleurs) gardent la règle actuelle (courant d'abord, puis livrets).
- Tout se calcule dans `src/utils/` ; les composants lisent `suiviPar` et `montantActuel`.

## Scénarios

# language: fr
Fonctionnalité: Livret des projets

  Scénario: Sans livret des projets, rien ne change
    Soit aucun livret des projets choisi
    Et un projet de 3 500 € avec 1 200 € notés à la main
    Quand le plan est calculé
    Alors le projet a 1 200 € mis de côté et n'est suivi par aucun livret

  Scénario: Le surplus du livret au-delà du secours remplit le projet
    Soit un seul livret, le Livret A, à 5 000 €, désigné comme livret des projets
    Et un argent de secours visé de 3 000 €, aucune facture, aucun excédent sur le compte courant
    Et un projet de 3 500 € sans rien de noté
    Quand le plan est calculé
    Alors le projet a 2 000 € mis de côté
    Et il est suivi par le Livret A

  Scénario: Verser sur le livret fait monter le projet tout seul
    Soit la même situation avec le Livret A passé à 5 300 €
    Quand le plan est calculé
    Alors le projet a 2 300 € mis de côté

  Scénario: Retirer du livret fait descendre le projet, jamais sous zéro
    Soit la même situation avec le Livret A passé à 2 500 €
    Quand le plan est calculé
    Alors le projet a 0 € mis de côté

  Scénario: Les projets datés sont servis d'abord, chacun jusqu'à sa cible
    Soit 2 500 € disponibles pour les projets sur le livret
    Et, dans cet ordre, « Vélo » 1 800 € sans date, « Ski » 1 000 € voulu dans 3 mois
    Quand le plan est calculé
    Alors « Ski » a 1 000 € mis de côté et « Vélo » 1 500 €

  Scénario: Ce qui dépasse tous les projets redevient libre
    Soit 5 000 € disponibles pour les projets et un seul projet de 1 000 €
    Quand le plan est calculé
    Alors le projet a 1 000 € mis de côté
    Et les livrets au-delà du secours comptent 4 000 €

  Scénario: Les factures passent avant les projets sur le livret
    Soit le Livret A à 5 000 €, désigné, un secours visé de 3 000 €, aucun excédent sur le compte courant
    Et une facture de 900 € et un projet de 3 500 €
    Quand le plan est calculé
    Alors le projet a 1 100 € mis de côté

  Scénario: Le secours se compte d'abord sur les autres livrets
    Soit un LDDS à 3 000 € et le Livret A à 2 000 €, désigné, un secours visé de 3 000 €
    Et un projet de 3 500 €
    Quand le plan est calculé
    Alors le projet a 2 000 € mis de côté

  Scénario: Un projet financé ailleurs garde sa saisie à la main
    Soit un livret des projets désigné avec 2 000 € au-delà du secours et 1 000 € d'excédent sur le compte courant
    Et un projet « financé ailleurs » avec 400 € notés et un projet suivi de 3 500 €
    Quand le plan est calculé
    Alors le projet financé ailleurs a 400 € et le projet suivi 2 000 €

  Scénario: L'argent d'un projet financé ailleurs n'est pas compté deux fois
    Soit 2 000 € au-delà du secours sur le seul livret, désigné, aucun excédent sur le compte courant
    Et un projet « financé ailleurs » avec 400 € notés et un projet suivi de 3 500 €
    Quand le plan est calculé
    Alors le projet suivi a 1 600 € mis de côté

  Scénario: L'argent des projets suivis sort du livret, pas du compte courant
    Soit 1 000 € d'excédent sur le compte courant, aucune facture
    Et 2 000 € disponibles pour un projet suivi de 3 500 €
    Quand le patrimoine est calculé
    Alors l'argent à placer sur le compte courant reste de 1 000 €
    Et les livrets au-delà du secours comptent 0 €

  Scénario: Le Conseiller ne propose plus d'investir l'argent d'un projet
    Soit 2 000 € sur le livret des projets au-delà du secours et un projet suivi de 3 500 €
    Quand le Conseiller calcule ce qu'on peut placer
    Alors ces 2 000 € n'en font pas partie

  Scénario: Un projet réglé ne prend plus rien sur le livret
    Soit 2 000 € disponibles, un projet réglé de 1 000 € et un projet suivi de 3 500 €
    Quand le plan est calculé
    Alors le projet suivi a 2 000 € mis de côté

  Scénario: Un livret supprimé ou devenu courant redonne la saisie à la main
    Soit un livret des projets désigné puis passé en type Courant
    Et un projet avec 1 200 € notés à la main
    Quand le plan est calculé
    Alors le projet a 1 200 € mis de côté et n'est suivi par aucun livret

  Scénario: Modifier un projet suivi ne remplace pas sa saisie à la main
    Soit un projet suivi avec 1 200 € notés à la main autrefois
    Quand on le modifie et qu'on enregistre
    Alors sa saisie à la main n'est pas remplacée par le montant calculé

  Scénario: On choisit le livret des projets sur la page De côté
    Soit la page « De côté » avec un Livret A et un LDDS
    Quand on choisit « Livret A » dans « Livret des projets »
    Alors les paramètres sont enregistrés avec `livretProjetsId` égal à l'id du Livret A
    Et le choix propose aussi « Aucun — je note à la main »

  Scénario: La ligne d'un projet suivi dit d'où vient l'argent
    Soit un projet suivi par le Livret A
    Alors sa ligne affiche « pris sur ton Livret A »
    Et elle n'a pas de bouton « Noter un versement »

  Scénario: Un projet peut être marqué financé ailleurs
    Soit le formulaire d'un projet avec un livret des projets désigné
    Quand on coche « Je le finance ailleurs (je note à la main) » et qu'on enregistre
    Alors la ligne est sauvée avec `financeAilleurs: true`
    Et le champ « Déjà mis de côté (€) » est proposé

  Scénario: Le verdict d'un projet suivi dit de verser sur le livret
    Soit un projet suivi par le Livret A qu'aucun rythme ne rattrape
    Alors sa ligne affiche « Aucun rythme ne suffit : repousse la date ou verse sur ton Livret A »

  Scénario: L'aide de page explique le livret des projets
    Soit l'aide « Comprendre cette page » de « De côté »
    Alors elle dit qu'avec un livret des projets, c'est lui qui fait foi

  Scénario: Payer un projet suivi propose le livret des projets
    Soit un projet suivi par le Livret A, à régler
    Quand on ouvre « C'est payé ? »
    Alors le compte proposé par défaut est le Livret A

## UI & Layout Contract

- **Référence visuelle** : capture du Conseiller fournie par le propriétaire le 2026-10-27 (non
  versée au dépôt : données personnelles). Aucun composant nouveau.
- **Arbre de composants** :

  | Composant | Couche | Statut |
  | --------- | ------ | ------ |
  | `computeMisesDeCote` (`src/utils/misesDeCote.js`) | domain | modifié : répartition du disponible sur les projets suivis, `suiviPar` |
  | `computeGlobal` (`src/utils/calculations.js`) | domain | modifié : `facturesSurLivrets`, `dispoProjets`, l'argent des projets suivis se déduit des livrets |
  | Page « De côté » (`src/pages/Savings.jsx`) | ui | modifié : choix « Livret des projets » en haut ; ligne « pris sur ton … » ; bouton de versement masqué ; case « financé ailleurs » dans le formulaire ; compte par défaut du paiement |
  | `useMisesDeCote` (`src/hooks/useMisesDeCote.js`) | state | modifié si besoin pour `financeAilleurs` (champ de `projets[]`) |
  | `src/utils/demoData.js` | domain | modifié : `parametres.livretProjetsId` = le Livret A de démo |
  | Select, Field, Card, Modal | ui | réutilisés tels quels |

- **États** :
  - aucun livret choisi : la page est celle d'aujourd'hui, avec le choix « Livret des projets »
    sur « Aucun — je note à la main » ;
  - livret choisi, projet suivi : « {montant} / {cible} » calculé, « pris sur ton {livret} »,
    pas de bouton de versement ;
  - livret sous secours + factures : projets suivis à 0 €, toujours « pris sur ton {livret} » ;
  - aucun compte Épargne : le choix ne propose que « Aucun — je note à la main » ;
  - hors connexion : inchangé.
- **Focus** : inchangé ; le choix du livret est un `Select` natif, enregistré au changement.
- **Libellés** :
  - choix : « Livret des projets », aide « L'argent posé dessus au-delà du secours remplit tes projets tout seul » ;
  - option par défaut : « Aucun — je note à la main » ;
  - ligne d'un projet suivi : « pris sur ton {nom du livret} » ;
  - case du formulaire (visible seulement si un livret est choisi et que c'est un projet) :
    « Je le finance ailleurs (je note à la main) », placée après « C'est quel genre d'argent ? » ;
  - toast du choix : « Livret des projets : {nom} » ou « Tes projets se notent à la main » ;
  - verdict d'un projet suivi sans rythme suffisant : « Aucun rythme ne suffit : repousse la date ou verse sur ton {livret} » ;
  - aide de page : « Avec un livret des projets, c'est lui qui fait foi : ce qu'il porte au-delà du secours et des factures remplit tes projets tout seul. »

## Hors périmètre

- Les factures (Q11) : leur « déjà mis de côté » reste à la main.
- Plusieurs livrets des projets, ou un livret par projet.
- Tout mouvement réel d'argent : l'app ne vire rien, elle attribue ce qui est déjà là.
- Le texte du Conseiller : il lit la nouvelle réserve, sa présentation ne change pas.

## Concepts travaillés

| Concept | Avant | Après |
| ------- | ----- | ----- |
| Montant dérivé (calculé depuis un solde) vs montant saisi | | applied |
| Ordre d'attribution sur un même compte (secours → factures → projets) | | applied |
