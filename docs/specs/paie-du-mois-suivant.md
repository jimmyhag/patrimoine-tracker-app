# Une paie reçue avant le 1er compte dans le mois suivant

**Statut : 🟢 Implémenté**

Session du 2027-01-02, avec Jimmy.

## Contexte

Jimmy a reçu et saisi fin décembre son salaire de janvier. La spec `paie-en-avance` empêche le
Conseiller de le proposer au placement, mais la photo de décembre (Historique) le contient :
« est-ce qu'il y a un moyen pour que je dise que l'argent que j'ai rentré correspond à janvier et
pas à décembre ? ». Corriger décembre à la main marche, mais serait à refaire à chaque paie en
avance. Il a accepté que « Ma paie est arrivée » demande le montant et le compte dans le mois
suivant.

Ce qui existe : `photoDuMois` et `valeursDuMois` (`src/utils/operations.js`) photographient le
mois en cours jusqu'à sa fin ; `variationMois` et `epargneMoisCourant` (`computeGlobal`) alimentent
« + X € ce mois-ci » sur l'accueil ; la déclaration est `objectifs.paieRecueLe`.

À ne pas casser : le total du patrimoine et les soldes (l'argent est bien là) ; le calcul du
Conseiller ; un jour de paie qui tombe dans le mois en cours ; une déclaration sans montant.

## Décisions

| #  | Question | Décision | Pourquoi |
| -- | -------- | -------- | -------- |
| Q1 | Quand demander le montant | Quand le jour de paie réglé tombe le mois suivant. « Ma paie est arrivée » ouvre alors un champ, prérempli avec le revenu mensuel. Sinon, le bouton déclare directement, comme avant. | Une paie du 25 reçue le 22 compte déjà dans le bon mois. |
| Q2 | Ce qui est enregistré | `objectifs.paieRecueLe` et `objectifs.paieRecueMontant`, ensemble. « Annuler » efface les deux. La photo du mois est reprise dans la même écriture (`declarerPaie`). | Un seul geste, qui se défait de même. Et il est souvent le dernier du 31 au soir : l'app fermée aussitôt figerait une photo fausse. |
| Q3 | L'app ajoute-t-elle ce montant au compte ? | Non, et elle le dit : le solde se met à jour à part, comme toujours. | Jimmy saisit déjà son solde : l'ajouter compterait le salaire deux fois. Risque accepté : tant que le solde n'est pas à jour, la photo est trop basse du montant de la paie. |
| Q4 | La photo du mois | Ses liquidités sont les soldes moins la paie du mois suivant. Le montant retiré est noté dans la photo (`paieMiseAPart`), et l'Historique l'affiche : « hors paie de janvier 2027 : 2 000 € ». | Un chiffre différent des soldes doit dire pourquoi. |
| Q5 | « + X € ce mois-ci » sur l'accueil | Même retrait, avec « hors paie de janvier 2027 ». Le patrimoine total ne change pas. | L'accueil et l'Historique doivent donner le même écart. |
| Q6 | Le mois suivant | Rien à faire : sa photo contient la paie, et son écart la compte. | La déclaration ne vaut que jusqu'à la fin du mois où la paie est arrivée. |
| Q7 | Une paie avancée par l'app (le 31 pour un 1er férié) | Le bouton reste proposé jusqu'au jour de paie réglé, si celui-ci tombe le mois suivant. Une déclaration reste affichée et annulable jusque-là. | Le Conseiller sait déjà garder le mois complet, mais la photo a encore besoin du montant. |
| Q8 | Corriger à la main les liquidités d'une photo | `paieMiseAPart` est retiré de la photo. | La mention ne décrirait plus le montant saisi. |
| Q8 bis | Le rattrapage de début de mois (Comptes, « J'ai oublié de relever ») | Si la photo du mois passé met une paie à part, l'écran dit de ne pas la compter dans le solde de fin de mois. | La banque affiche un solde qui la contient. |
| Q9 | Reconstituer l'historique depuis un relevé | Inchangé : le mois reconstitué reprend les soldes du relevé. | Action volontaire, hors de cette demande. |

## Scénarios

Jour de paie réglé : le 1er. Comptes : 5 000 €, dont 2 000 € de paie de janvier. Fin novembre : 2 900 €.

### Scénario : la photo de décembre ne compte pas la paie de janvier
- **Étant donné** le 30/12/2026, une paie de 2 000 € déclarée ce jour-là
- **Quand** la photo de décembre est prise
- **Alors** ses liquidités sont de 3 000 €, et elle note 2 000 € mis à part

### Scénario : la photo de janvier compte la paie reçue fin décembre
- **Étant donné** la même déclaration, et le 01/01/2027
- **Quand** la photo de janvier est prise
- **Alors** ses liquidités sont de 5 000 €, sans rien mis à part

### Scénario : l'accueil ne compte pas la paie de janvier dans décembre
- **Étant donné** la même déclaration, le 30/12/2026
- **Quand** on calcule l'écart du mois
- **Alors** il est de +100 €, et le patrimoine reste à 5 000 €

### Scénario : une paie avancée au 31 peut encore être déclarée
- **Étant donné** le 31/12/2026, sans paie déclarée
- **Quand** on calcule si la paie peut être déclarée
- **Alors** elle peut l'être, pour janvier 2027
- **Et** une paie déclarée la veille est toujours affichée et toujours mise à part

### Scénario : une paie du mois en cours n'est pas mise à part
- **Étant donné** un jour de paie réglé au 25, et une paie de 2 000 € déclarée le 22/12/2026
- **Quand** la photo de décembre est prise
- **Alors** ses liquidités sont de 5 000 €

### Scénario : une paie déclarée sans montant ne change pas la photo
- **Étant donné** le 30/12/2026, une paie déclarée sans montant
- **Quand** la photo de décembre est prise
- **Alors** ses liquidités sont de 5 000 €

### Scénario : corriger les liquidités d'une photo retire la mention de la paie
- **Étant donné** une photo de décembre de 3 000 €, avec 2 000 € mis à part
- **Quand** on passe ses liquidités à 3 200 €
- **Alors** la photo ne note plus de paie mise à part

### Scénario : « Ma paie est arrivée » demande le montant avant le 1er
- **Étant donné** le Conseiller ouvert le 30/12/2026, et un revenu mensuel de 2 000 €
- **Quand** on touche « Ma paie est arrivée », puis « Valider »
- **Alors** le champ était prérempli avec 2 000 €
- **Et** la date et le montant sont enregistrés, et la ligne dit « comptée en janvier 2027 »
- **Et** « Annuler » efface les deux

### Scénario : l'Historique dit quelle paie n'est pas comptée
- **Étant donné** une photo de décembre avec 2 000 € mis à part
- **Quand** on ouvre le détail de décembre
- **Alors** on lit « hors paie de janvier 2027 » et 2 000 €

### Scénario : déclarer la paie reprend la photo du mois aussitôt
- **Étant donné** le 31/12/2026 à 23h59, et une photo de décembre déjà prise
- **Quand** on déclare 2 000 € de paie
- **Alors** la photo perd 2 000 € dans la même écriture
- **Et** annuler la rétablit

### Scénario : le rattrapage dit de ne pas compter la paie mise à part
- **Étant donné** une photo de décembre avec 2 000 € mis à part
- **Quand** on coche « J'ai oublié de relever fin décembre » dans Comptes, début janvier
- **Alors** l'écran dit de ne pas compter ces 2 000 € dans le solde de fin de mois
