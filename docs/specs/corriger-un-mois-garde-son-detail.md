# Corriger les liquidités d'un mois garde le détail des placements

**Statut : 🟢 Implémenté**

Session du 2027-01-02, avec Jimmy.

## Contexte

Jimmy a saisi son salaire de janvier fin décembre : la photo de décembre le contient, et il veut
la corriger à la main (Historique → Modifier). Or le formulaire n'envoie que les totaux, et
`modifierEntree` (`src/utils/operations.js`) remplaçait l'entrée entière : `details` (chaque
placement et son montant exact) et `actions` (la part détenue en direct) étaient perdus, et
l'écran affichait à la place une répartition estimée.

## Décisions

| #  | Question | Décision | Pourquoi |
| -- | -------- | -------- | -------- |
| Q1 | Modifier un mois sans toucher à la bourse ni à la crypto | `details` et `actions` sont gardés. | Ils restent exacts. |
| Q2 | Modifier le total bourse ou crypto | `details` et `actions` ne sont pas gardés, comme avant. | Leur somme ne correspondrait plus au total saisi : l'estimation sur le nouveau total est plus juste. |
| Q3 | Changer seulement la date du mois | `details` et `actions` suivent l'entrée. | C'est la même photo, dont on corrige la date. |

## Scénarios

### Scénario : corriger les liquidités d'un mois garde le détail des placements
- **Étant donné** décembre photographié avec 5 000 € de liquidités, 900 € de bourse dont 400 € d'actions, et son détail
- **Quand** on passe les liquidités à 3 000 € depuis l'Historique
- **Alors** décembre affiche 3 000 € de liquidités, avec le même détail et les mêmes 400 € d'actions

### Scénario : corriger la bourse d'un mois ne garde pas un détail devenu faux
- **Étant donné** le même mois
- **Quand** on passe la bourse à 700 €
- **Alors** l'ancien détail et l'ancienne part d'actions ne sont pas gardés
