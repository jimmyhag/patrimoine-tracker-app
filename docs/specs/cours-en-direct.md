# Les cours de bourse en direct à chaque actualisation

**Statut : 🟢 Implémenté**

Session du 2026-10-27, avec Jimmy.

## Contexte

Constat du propriétaire : le cours de son ETF (S&P 500 BNP Paribas) « s'actualise, mais pas
à chaque refresh ». Causes trouvées dans le code :

1. `fetchStockPrice` (`src/services/prices.js` ~l. 129) lit **d'abord** `/cours.json`, publié
   par le workflow `cours.yml` trois fois par jour ouvré (8h05, 12h05, 16h05 UTC). Tant que le
   ticker y figure, ce cours (jusqu'à plusieurs heures d'âge) est rendu, même sur un refresh
   manuel. La source en direct (`SOURCES` : Yahoo direct, Cloud Function `quote`, proxys) ne
   sert qu'en secours.
2. `usePrices` (`src/hooks/usePrices.js`) ne rafraîchit à l'ouverture que si le dernier
   refresh date de plus de 15 min (`shouldAutoRefresh`, `PRICE_TTL_MS`), puis la bourse toutes
   les 5 min tant que l'onglet est visible.
3. Limite externe, hors de portée : les cours gratuits d'Euronext ont ~15 min de retard, et
   rien ne bouge hors des heures de cotation.

`CoursCard` (`src/components/invest/CoursCard.jsx`) affiche « màj il y a X » : l'heure de la
dernière **vérification**, pas celle du **cours**. Un cours de la veille au soir, vérifié il y a
une minute, se lit donc comme frais.

À ne pas casser : un échec de toutes les sources conserve le cours connu, silencieusement en
mode auto ; un cours inchangé n'écrit rien dans Firestore ; un cours à 0 ou absurde est refusé
(`parseYahooChart`) ; la conversion USD → EUR ; le mode démo (aucun appel marché) ; la crypto
(Coinbase, déjà en direct).

## Décisions

| #  | Question | Décision | Pourquoi |
| -- | -------- | -------- | -------- |
| Q1 | Ordre des sources pour une action ou un ETF | **Le direct d'abord** (les `SOURCES` actuelles, en parallèle, le premier qui répond gagne) ; `/cours.json` seulement si aucune source directe ne répond. | Le fichier publié a jusqu'à plusieurs heures de retard. |
| Q2 | Délai d'attente du direct | 8 s comme aujourd'hui ; au-delà, le fichier publié. | Ne pas laisser l'écran attendre un proxy mort. |
| Q3 | Rafraîchir à l'ouverture | **À chaque ouverture** de l'app, plus de délai de 15 min. Le rythme pendant que l'app est ouverte ne change pas (crypto 1 min, bourse 5 min). | Ouvrir l'app, c'est vouloir le cours du moment. |
| Q4 | De quand date le cours | Chaque cours récupéré garde l'heure de sa **cotation** : `regularMarketTime` de Yahoo pour le direct, `at` du fichier pour `/cours.json` (remplacé par l'heure de chaque titre : spec `cours-publie-date`, Q1 et Q3), l'heure de la réponse pour la crypto. Stockée avec le cours (`coursAt`, ISO) dans la section ou le support. | Savoir si un cours est frais ou fermé. |
| Q5 | L'afficher | `CoursCard` affiche « cours de 15h42 » si la cotation est d'aujourd'hui, sinon « cours du 24/10 à 17h35 », à côté de « màj il y a X ». Rien si l'heure est inconnue (cours saisi à la main, anciennes données). | Un cours de la veille ne doit plus se lire comme frais. |
| Q7 | Un cours plus ancien que le cours connu (inspection, constat 1) | **Ne s'écrit jamais** : si l'heure de cotation reçue est antérieure à `coursAt`, rien n'est écrit. | Sinon un repli sur le fichier publié (13h05) écrasait le cours direct (15h42) : le chiffre reculait. |
| Q8 | Revenir sur l'app restée en arrière-plan (question du développeur, constat 2) | Compte comme une ouverture : au retour au premier plan, les cours (bourse comprise) sont actualisés et le compteur du rythme repart de zéro. | Sur téléphone, c'est le geste réel « je rouvre l'app pour voir le cours ». |
| Q9 | Le fichier publié et la conversion en euros (constat 3, latence) | `/cours.json` est demandé **en parallèle** du direct, utilisé seulement si le direct ne répond pas, et son taux USD→EUR sert à convertir un cours direct en dollars. | Attente maximale ramenée à 8 s, pas d'appel au service de taux à chaque actualisation. |
| Q10 | Heure d'une crypto au cours inchangé (non vérifiable, inspection) | Elle garde l'heure de son dernier changement de prix ; « màj il y a X » dit la dernière vérification. Remplace, pour la crypto, « l'heure de la réponse » de Q4. | Écrire l'heure à chaque réponse ferait une écriture Firestore par minute. |
| Q6 | La Cloud Function `quote` | Elle reste l'une des sources directes, sans changement. Son déploiement n'a pas pu être vérifié depuis le conteneur : si elle ne répond pas, le repli Q1 couvre le cas. | Ne pas dépendre d'un service non vérifié. |

### Définitions pour le développeur

- `fetchStockPrice(ticker)` rend `{ price, at }` (prix en EUR, `at` ISO ou `null`) au lieu d'un
  nombre ; ses appelants (`usePrices` : `refreshAll`, `refreshOne`) s'adaptent. `fetchCryptoPrice`
  peut garder sa forme, l'heure étant celle de la réponse.
- `parseYahooChart` lit aussi `meta.regularMarketTime` (secondes epoch) et le rend en `at`.
- `coursAt` s'écrit à côté de `cours` (sections `bourse`, `cryptoEth`, `cryptoBtc`, et chaque
  élément de `investissements`) ; il ne s'écrit que si le cours a changé ou si `coursAt` change
  (règle « on n'écrit que ce qui a changé » conservée).
- Le formatage de l'heure est une fonction pure de `src/utils/format.js`, testée, qui prend
  `today` en paramètre.

## Scénarios

# language: fr
Fonctionnalité: Les cours de bourse en direct

  Scénario: Le cours en direct passe avant le fichier publié
    Soit une source directe qui cote l'ETF à 30,12 € et le fichier publié qui le cote à 29,80 €
    Quand le cours de l'ETF est demandé
    Alors le cours rendu est 30,12 €

  Scénario: Sans réponse du direct, le fichier publié prend le relais
    Soit aucune source directe qui réponde et le fichier publié qui cote l'ETF à 29,80 €
    Quand le cours de l'ETF est demandé
    Alors le cours rendu est 29,80 €

  Scénario: Sans aucune source, le cours connu est conservé
    Soit aucune source directe qui réponde et un fichier publié indisponible
    Quand les cours sont actualisés
    Alors le cours connu de l'ETF ne change pas

  Scénario: Le cours en direct garde l'heure de sa cotation
    Soit une source directe dont la cotation date du 27/10/2026 à 15h42 (heure de Paris)
    Quand le cours de l'ETF est demandé
    Alors son heure de cotation est le 27/10/2026 à 15h42

  Scénario: Le cours du fichier publié garde l'heure du fichier
    Soit aucune source directe qui réponde et un fichier publié daté du 27/10/2026 à 13h05
    Quand le cours de l'ETF est demandé
    Alors son heure de cotation est le 27/10/2026 à 13h05

  Scénario: Chaque ouverture de l'app actualise les cours
    Soit des cours actualisés il y a 2 minutes
    Quand l'app s'ouvre à nouveau
    Alors les cours sont actualisés

  Scénario: Un cours inchangé n'écrit rien
    Soit un ETF dont le cours et l'heure de cotation n'ont pas changé
    Quand les cours sont actualisés
    Alors rien n'est écrit dans les données

  Scénario: Un cours plus ancien que le cours connu ne l'écrase pas
    Soit un ETF connu à 30,20 € coté à 15h42
    Et seul le fichier publié qui répond, avec 29,80 € daté de 13h05
    Quand les cours sont actualisés
    Alors le cours reste 30,20 € coté à 15h42

  Scénario: Revenir sur l'app actualise les cours
    Soit l'app ouverte puis passée en arrière-plan
    Quand elle revient au premier plan
    Alors les cours, bourse comprise, sont actualisés

  Scénario: Une saisie à la main efface l'heure de cotation
    Soit un ETF dont le cours a une heure de cotation
    Quand on saisit un cours à la main
    Alors le cours est enregistré sans heure de cotation

  Scénario: La carte affiche l'heure d'un cours du jour
    Soit un cours coté aujourd'hui à 15h42
    Alors la carte du cours affiche « cours de 15h42 »

  Scénario: La carte affiche le jour d'un cours plus ancien
    Soit un cours coté le 24/10 à 17h35 et nous sommes le 27/10
    Alors la carte du cours affiche « cours du 24/10 à 17h35 »

  Scénario: Sans heure connue, la carte n'invente rien
    Soit un cours saisi à la main, sans heure de cotation
    Alors la carte du cours n'affiche ni « cours de » ni « cours du »

## UI & Layout Contract

- **Référence visuelle** : aucune ; une mention ajoutée à la ligne d'aide existante de `CoursCard`.
- **Arbre de composants** :

  | Composant | Couche | Statut |
  | --------- | ------ | ------ |
  | `fetchStockPrice`, `parseYahooChart` (`src/services/prices.js`) | adapter | modifiés : ordre des sources, `{ price, at }` |
  | `usePrices` (`src/hooks/usePrices.js`) | state | modifié : plus de délai à l'ouverture, retour au premier plan, `coursAt` écrit, jamais un cours plus ancien |
  | formatage de l'heure (`src/utils/format.js`) | domain | créé : pure, testée |
  | `CoursCard` (`src/components/invest/CoursCard.jsx`) | ui | modifié : « cours de … » |
  | `InvestSectionView` | ui | modifié si besoin pour passer `coursAt` |

- **États** : cours du jour → « cours de 15h42 · màj il y a 1 min » ; cours ancien → « cours du
  24/10 à 17h35 · màj il y a 1 min » ; heure inconnue → la ligne d'aujourd'hui ; démo → inchangé.
- **Focus** : inchangé.
- **Libellés** : « cours de {HH}h{MM} » ; « cours du {JJ}/{MM} à {HH}h{MM} » (heure de Paris, à
  deux chiffres).

## Hors périmètre

- La fréquence du robot `cours.yml` et la Cloud Function `quote` (inchangées).
- Une source de cours payante ou temps réel (le retard d'Euronext reste).
- Le cours affiché ailleurs que sur la carte du cours (accueil, historique).

## Concepts travaillés

| Concept | Avant | Après |
| ------- | ----- | ----- |
| Fraîcheur d'une donnée (heure de la valeur vs heure de la vérification) | | applied |
