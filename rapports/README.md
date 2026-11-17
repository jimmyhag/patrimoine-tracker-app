# Rapports de lecture refusée

Chaque fichier `*.json` de ce dossier est **un document que l'app a refusé de
lire** — un relevé bancaire PDF, un PDF d'ordres de courtier ou un export CSV
d'achats — déposé automatiquement par l'utilisateur (avec son accord) et relevé
par `npm run rapports`.

## Ce qu'il y a dedans, et ce qu'il n'y a pas

Ce sont des **géométries anonymisées** : la position de chaque morceau de texte,
avec les identités, adresses, IBAN, références et noms de commerçants remplacés
par des `X` et des `9`. Les montants, les dates et le vocabulaire bancaire sont
conservés — sans eux le document ne reproduirait plus le bogue. Aucun nom,
aucun numéro de compte, aucun uid.

Le masquage est fait **dans le navigateur, avant l'envoi** :
`src/utils/statementDiagnostic.js` (relevés et PDF d'achats) et
`src/utils/importDiagnostic.js` (CSV).

## S'en servir comme cas de test

Un rapport n'est pas un indice, c'est un **cas de test** : les lecteurs ne
mangent que ce que le rapport contient.

```js
import rapport from '../../rapports/2026-08-16-lcl-....json'

parseStatement(rapport.items)        // source « releve »
parsePdfAchats(rapport.items)        // source « achats »
parsePurchasesText([rapport.entetes, ...rapport.echantillon].join('\n')) // « achats-csv »
```

Champs utiles pour orienter la correction :

| champ | ce qu'il dit |
| --- | --- |
| `doc.producteur` | le **gabarit** — deux rapports qui le partagent sont la même panne |
| `candidats` | les façons de lire qui ont été tentées |
| `essais` | l'écart obtenu par chacune : « rien repéré » ≠ « ça ne boucle pas à 3 centimes » |
| `soldes` | les soldes retenus — dit si c'est un solde mal lu ou une opération manquante |
| `app` | la version de l'app : le bogue est peut-être déjà corrigé |
| `tronque` | la géométrie a été coupée (document énorme) |
| `entetes` | CSV : la ligne d'en-têtes telle quelle — neuf refus sur dix se corrigent là |

Une fois le lecteur corrigé, garde le rapport en fixture si le cas est
intéressant, sinon supprime-le : ce dossier est une file d'attente, pas une
archive.
