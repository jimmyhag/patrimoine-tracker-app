# Une paie arrivée en avance n'est pas de l'argent à placer

**Statut : 🟢 Implémenté**

Session du 2026-12-31, avec Jimmy.

## Contexte

Constat de Jimmy : « J'ai reçu mon salaire plutôt que le premier du mois, sauf que je l'ai mis
dans l'app et il le détecte comme du surplus. » Son jour de paie est réglé au 1er. Il a reçu son
salaire le mercredi 30/12/2026 ; le 1er janvier 2027 est un vendredi férié.

Cause : `cyclePaie` (`src/utils/calculations.js` ~l. 421) ne connaît que le jour de paie réglé.
Le 30/12, il reste deux jours avant le 1er : `budgetJusquaPaie` ne garde sur le compte courant
que 2/31 du budget du mois. Le salaire qui vient d'arriver passe dans l'excédent du compte
courant (`excedentCourant`, ~l. 803), et le Conseiller propose de le placer. Or ce salaire doit
tenir jusqu'au 1er février.

Ce qui existe : le jour de paie se règle dans Objectifs (`objectifs.jourPaie`, 1 par défaut,
ramené au dernier jour d'un mois court) ; le Conseiller explique « − pour vivre jusqu'à la
prochaine paie · encore N jours » (`src/components/AdvisorModal.jsx` ~l. 51) ; les dépenses du
mois comptent depuis le 1er du mois civil (`src/utils/depensesMois.js`).

À ne pas casser : le calcul les autres jours du mois ; un jour de paie ramené au dernier jour
d'un mois court ; le mode démo ; un document sans les nouveaux champs.

## Décisions

| #  | Question | Décision | Pourquoi |
| -- | -------- | -------- | -------- |
| Q1 | Paie un week-end ou un jour férié | Le jour de paie réglé qui tombe un samedi, un dimanche ou un jour férié français est avancé au jour ouvré d'avant. Jours fériés : 1er janvier, lundi de Pâques, 1er mai, 8 mai, Ascension, lundi de Pentecôte, 14 juillet, 15 août, 1er novembre, 11 novembre, 25 décembre. Fonction pure, testée, dans `src/utils/`. | C'est ce que font les employeurs. Sans rien toucher, la paie du 1er janvier tombe le 31/12. |
| Q2 | Paie encore plus tôt (le cas de Jimmy) | Un bouton « Ma paie est arrivée » dans le Conseiller, sur la ligne « pour vivre jusqu'à la prochaine paie ». Il enregistre la date du jour dans `objectifs.paieRecueLe` (date ISO, champ simple, par `patch`). | L'app ne voit pas les virements : seul l'utilisateur sait que son salaire est là. |
| Q3 | Quand le bouton apparaît | Dans les 7 jours avant la prochaine paie (Q1 compris), si la paie qui vient n'est pas déjà déclarée. | Plus tôt, ce n'est pas la paie du mois. |
| Q4 | Effet d'une paie déclarée | Le cycle commence le jour de la déclaration et finit à la paie suivante (Q1 compris). Les jours restants vont jusqu'à cette paie suivante. Le jour de la déclaration, le budget d'un mois complet est réservé, puis il fond comme d'habitude. | Le salaire reçu doit tenir jusqu'à la paie d'après. |
| Q5 | Une déclaration ancienne | `paieRecueLe` ne vaut que pour la prochaine paie : il est ignoré s'il date de plus de 7 jours avant elle, ou s'il est dans le futur. Rien à effacer : une fois la paie passée, le calcul normal reprend. | Pas de nettoyage à prévoir, pas de déclaration qui traîne d'un mois sur l'autre. |
| Q5 bis | Le passage du jour de paie | Quand le jour de paie réel arrive, la déclaration tombe et le budget complet est de nouveau réservé : la somme gardée peut remonter un peu (environ 45 € pour un budget de 1 500 € et une paie déclarée la veille). | Conséquence de Q5, dans le sens prudent : on garde un peu trop, jamais trop peu. |
| Q6 | Se tromper de bouton | Une fois la paie déclarée, la ligne affiche « paie reçue le 30/12 » et un lien « Annuler », qui efface `paieRecueLe`. | Un geste d'un doigt doit pouvoir se défaire. |
| Q7 | Les dépenses du mois | Inchangées : elles gardent le mois civil et les jours jusqu'au jour de paie réglé. | Elles comptent « depuis le 1er », pas depuis la paie. Hors de cette demande. |

Complété par `paie-du-mois-suivant.md` : quand le jour de paie tombe le mois suivant, le bouton
demande aussi le montant.

## Scénarios

Budget du mois : 1 000 € de dépenses obligatoires et 500 € de loisirs, soit 1 500 €. Jour de
paie réglé : le 1er.

### Scénario : la paie reçue en avance n'est pas comptée comme de l'argent à placer
- **Étant donné** le 30/12/2026, et une paie déclarée reçue le 30/12/2026
- **Quand** on calcule ce qu'il faut pour vivre jusqu'à la prochaine paie
- **Alors** 1 500 € sont gardés, et il reste 33 jours jusqu'à la paie du 01/02/2027

### Scénario : sans paie déclarée, la veille de la paie ne garde que la fin du mois
- **Étant donné** le 30/12/2026, sans paie déclarée
- **Quand** on calcule ce qu'il faut pour vivre jusqu'à la prochaine paie
- **Alors** il reste 1 jour jusqu'à la paie du 31/12/2026, et 50 € sont gardés (1 500 € × 1/30)

### Scénario : un jour de paie férié avance la paie au jour ouvré d'avant
- **Étant donné** le 31/12/2026, sans paie déclarée (le 01/01/2027 est férié)
- **Quand** on calcule ce qu'il faut pour vivre jusqu'à la prochaine paie
- **Alors** 1 500 € sont gardés, et il reste 32 jours jusqu'à la paie du 01/02/2027

### Scénario : un jour de paie un dimanche avance la paie au vendredi
- **Étant donné** le vendredi 30/07/2027, sans paie déclarée (le 01/08/2027 est un dimanche)
- **Quand** on calcule ce qu'il faut pour vivre jusqu'à la prochaine paie
- **Alors** 1 500 € sont gardés, et il reste 33 jours jusqu'à la paie du 01/09/2027

### Scénario : une paie déclarée le mois d'avant est ignorée
- **Étant donné** le 30/12/2026, et une paie déclarée reçue le 30/11/2026
- **Quand** on calcule ce qu'il faut pour vivre jusqu'à la prochaine paie
- **Alors** le calcul est le même que sans paie déclarée : 50 € gardés, 1 jour restant

### Scénario : une paie déclarée dans le futur est ignorée
- **Étant donné** le 28/12/2026, et une paie déclarée reçue le 30/12/2026
- **Quand** on calcule ce qu'il faut pour vivre jusqu'à la prochaine paie
- **Alors** le calcul est le même que sans paie déclarée

### Scénario : le Conseiller propose de déclarer la paie dans les derniers jours
- **Étant donné** le 30/12/2026, sans paie déclarée
- **Quand** on ouvre le Conseiller
- **Alors** le bouton « Ma paie est arrivée » est affiché
- **Et** le 20/12/2026, il ne l'est pas

### Scénario : toucher « Ma paie est arrivée » enregistre la date du jour
- **Étant donné** le Conseiller ouvert le 30/12/2026
- **Quand** on touche « Ma paie est arrivée »
- **Alors** `objectifs.paieRecueLe` vaut « 2026-12-30 », et la ligne affiche « paie reçue le 30/12 »

### Scénario : annuler la paie déclarée
- **Étant donné** le Conseiller ouvert le 30/12/2026, avec une paie déclarée reçue le 30/12/2026
- **Quand** on touche « Annuler »
- **Alors** `objectifs.paieRecueLe` est effacé, et le bouton « Ma paie est arrivée » revient

### Scénario : les dépenses du mois gardent le jour de paie réglé
- **Étant donné** le 30/12/2026, et une paie déclarée reçue le 30/12/2026
- **Quand** on calcule le bilan des dépenses du mois
- **Alors** il compte toujours 2 jours jusqu'au jour de paie réglé, le 01/01/2027
