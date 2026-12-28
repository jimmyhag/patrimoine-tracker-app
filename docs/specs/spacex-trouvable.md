# SpaceX se trouve en tapant « SpaceX », et son cours arrive

**Statut : 🟢 Implémenté**

Session du 2026-12-28, avec Jimmy.

## Contexte

Demande de Jimmy : « J'ai un ami qui a envie d'avoir SpaceX comme action et il la trouve pas. »

SpaceX est cotée au NASDAQ sous le symbole `SPCX`. Le répertoire du Nasdaq, d'où vient la cote
américaine de l'annuaire (`src/utils/coteUs.js`, `titresDeLaCote`), la nomme « Space
Exploration Technologies Corp. ». L'annuaire publié (`recherche.json`) la contient donc bien,
mais :

1. **La recherche « SpaceX » ne la montre pas.** Aucun mot du nom officiel ne contient
   « spacex ». La recherche (`chercherInstruments`, `src/utils/rechercheAnnuaire.js`) rend à la
   place les ETF à levier qui ont « SpaceX » dans leur nom (`LOFF`, `SPCF`, `SPAL`…), assez
   nombreux pour remplir les huit lignes. Quelqu'un qui tape « SpaceX » voit des produits à
   levier, pas l'action.
2. **Son cours n'arrive pas.** `SPCX` n'est pas dans le fichier des cours publiés (`/cours.json`,
   `scripts/fetch-cours.mjs`) : il ne contient que les tickers de l'app, les cryptos, les ETF et
   actions françaises de l'annuaire, le S&P 500 et la liste `POPULAIRES`. Les sources en direct ne répondent pas aujourd'hui (le
   relais est une autre spec). Une ligne SPCX ajoutée resterait donc sans cours.

À ne pas casser : le nom des autres titres de la cote ; l'ordre des résultats pour les autres
recherches ; la règle « un cours n'est publié que s'il a été vu » (`coterPourPublier`).

## Décisions

| #  | Question | Décision | Pourquoi |
| -- | -------- | -------- | -------- |
| Q1 | Comment « SpaceX » trouve-t-il l'action ? | Une courte table des noms usuels, écrite à la main dans `src/utils/coteUs.js` (`NOMS_USUELS`, ticker → nom usuel). Un titre de la cote qui y figure est nommé « nom usuel (nom officiel) » : « SpaceX (Space Exploration Technologies Corp.) ». | La recherche cherche dans le nom. Avec le nom usuel en tête, « SpaceX » commence le nom et passe avant les ETF qui ne font que le contenir. Le nom officiel reste lisible. |
| Q2 | Quels titres dans la table ? | `SPCX` seulement pour l'instant. Les autres noms usuels sont ajoutés quand on les demande. | On ne devine pas d'avance ce que les gens tapent. |
| Q3 | Le cours de SPCX | Tout ticker de `NOMS_USUELS` est ajouté aux cours publiés, en plus de `POPULAIRES`. Il passe par `coterPourPublier` comme les autres : s'il ne cote pas, il n'est pas publié. | Un titre qu'on prend la peine de nommer est un titre qu'on détient. Il ne doit pas rester sans cours. |
| Q4 | Le titre canadien `SPCX.TO` et les ETF à levier | Inchangés. | Ce ne sont pas l'action. Ils restent trouvables comme aujourd'hui, mais après elle. |

## Scénarios

### Scénario : une action de la cote porte son nom usuel
- **Étant donné** la ligne du Nasdaq `SPCX|Space Exploration Technologies Corp. - Class A Common Stock|…`
- **Quand** la cote est lue
- **Alors** le titre `SPCX` s'appelle « SpaceX (Space Exploration Technologies Corp.) »

### Scénario : un titre sans nom usuel garde son nom de la cote
- **Étant donné** la ligne du Nasdaq `IONQ|IonQ, Inc. - Common Stock|…`
- **Quand** la cote est lue
- **Alors** le titre `IONQ` s'appelle toujours « IonQ, Inc. »

### Scénario : taper « SpaceX » montre l’action avant les ETF qui portent son nom
- **Étant donné** un annuaire avec l'action `SPCX` nommée par la cote et huit ETF dont le nom contient « SpaceX »
- **Quand** on cherche « SpaceX », sans filtre de type
- **Alors** le premier résultat est l'action `SPCX`

### Scénario : le nom officiel trouve toujours l’action
- **Étant donné** le même annuaire
- **Quand** on cherche « Space Exploration »
- **Alors** le premier résultat est l'action `SPCX`

## Hors tests

- Avec le nom usuel en tête, « Space Exploration » ne trouve plus l'action par le début de son
  nom, mais par un mot du nom : un titre dont le nom commencerait par « Space Exploration »
  passerait devant. Il n'en existe pas dans la cote aujourd'hui (vérifié sur `recherche.json`
  régénéré le 28/12).
- Le repli `fetchSP500` (quand la cote du Nasdaq ne répond pas) ne lit pas `NOMS_USUELS` : SPCX
  n'est pas au S&P 500, sans effet aujourd'hui.

- La publication du cours de `SPCX` (Q3) : `scripts/fetch-cours.mjs` n'a pas de tests. Elle se
  vérifie après la mise en ligne, en lançant le robot `cours.yml` et en lisant `/cours.json`.
