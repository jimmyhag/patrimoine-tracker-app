# Un cours publié est daté de sa cotation, pas de sa publication

**Statut : 🟡 Prêt pour le dev**

Session du 2026-11-30, avec Jimmy.

## Contexte

Constat du propriétaire, le lundi 30/11 à 9h11 : la carte du S&P 500 affiche
« 33,7725 · cours du 28/11 à 01h16 », quand son courtier affiche 34,170 €. Causes trouvées :

1. Le robot `cours.yml` ne tourne plus que le soir et la nuit : GitHub retarde ou saute la
   plupart des passages programmés. Le fichier `/cours.json` ne contient donc que le cours de
   clôture de la veille. Hors de portée de cette spec ; le cours en direct fera l'objet d'une
   spec à part (relais Cloudflare).
2. **Le défaut traité ici** : `scripts/fetch-cours.mjs` (`fetchQuote`, ~l. 178) ne garde de
   Yahoo que `price` et `currency`, et le fichier n'a qu'une heure, `at`, celle de sa
   publication. `fetchStockPrice` (`src/services/prices.js` ~l. 167) date donc tout cours publié
   de l'heure de publication. Le cours de clôture du vendredi 27/11 (17h35) se lit
   « cours du 28/11 à 01h16 » : une heure inventée, qui fait passer un vieux cours pour un plus
   récent.

Ce qui existe : la voie directe date déjà chaque cours de sa cotation (`parseYahooChart` lit
`regularMarketTime`) ; `heureDuCours` (`src/utils/format.js`) affiche « cours de 15h42 » ou
« cours du 27/11 à 17h35 » ; un cours plus ancien ne remplace jamais un plus récent
(spec `cours-en-direct`).

À ne pas casser : le taux USD → EUR publié et sa date ; le repli sur le fichier quand aucune
source directe ne répond ; la règle « un cours plus ancien ne remplace pas un plus récent » ; un
cours à 0 ou absurde refusé ; le mode démo.

## Décisions

| #  | Question | Décision | Pourquoi |
| -- | -------- | -------- | -------- |
| Q1 | Quelle heure pour un cours publié ? | Chaque titre du fichier porte sa propre heure `at` (ISO), tirée de `regularMarketTime` de Yahoo. L'`at` du fichier reste l'heure de publication. | L'heure affichée doit être celle de la cotation. |
| Q2 | Un titre dont Yahoo ne donne pas l'heure | Il n'est pas publié, comme un titre sans cours. | Jamais une heure devinée : l'app garde alors le dernier cours connu. |
| Q3 | Quelle heure l'app affiche pour un cours publié ? | L'heure du titre. Celle du fichier seulement pour un fichier ancien, sans heure par titre. | Un ancien fichier encore en cache ne doit pas casser l'affichage. |
| Q4 | Le taux USD → EUR | Inchangé : daté de la publication du fichier. | Il est relevé au moment de la publication. |
| Q5 | Le libellé | Inchangé (`heureDuCours`). | Seule la date fournie était fausse. |
| Q6 | Le bouton « Cours » | Même règle que l'actualisation automatique : un cours plus ancien que le cours connu n'est pas écrit (`coursAEcrire`). | Le bouton écrivait sans ce contrôle : le cours du vendredi remplaçait celui du lundi matin. |
| Q7 | Une heure de titre illisible dans le fichier | L'app la traite comme une source qui ne répond pas : le cours connu reste. | Jamais une heure devinée ni un cours sans heure qui écrase un cours daté. |
| Q8 | Une heure de cotation dans le futur | Le robot ne publie pas le titre (heure postérieure à la publication). | Une heure future bloquerait ensuite tout cours de ce titre, sans fin. |
| Q9 | Les documents déjà datés de l'heure de publication | Rien à migrer : la carte se corrige à la première cotation postérieure à l'ancienne heure de publication (en séance). | Le chiffre affiché reste le bon cours ; seule son heure reste fausse, jusqu'à la prochaine séance au plus. |

## Scénarios

```gherkin
Fonctionnalité: Un cours publié est daté de sa cotation

  Scénario: Le fichier publié garde l'heure de chaque cotation
    Soit Yahoo qui cote ESE.PA à 33,7725 € avec une cotation du 27/11 à 17h35
    Quand le robot publie les cours le 28/11 à 01h16
    Alors le fichier donne ESE.PA à 33,7725 € coté le 27/11 à 17h35

  Scénario: Un titre sans heure de cotation n'est pas publié
    Soit Yahoo qui cote un titre sans donner l'heure de la cotation
    Quand le robot publie les cours
    Alors le titre n'est pas dans le fichier publié, les autres oui

  Scénario: La carte affiche l'heure de la cotation, pas celle de la publication
    Soit le fichier publié le 28/11 à 01h16, avec ESE.PA à 33,7725 € coté le 27/11 à 17h35
    Et aucune source directe qui réponde
    Quand l'app actualise le cours le 30/11
    Alors le cours rendu est 33,7725 € coté le 27/11 à 17h35
    Et la carte affiche « cours du 27/11 à 17h35 »

  Scénario: Un ancien fichier sans heure par titre reste daté par sa publication
    Soit un fichier publié le 28/11 à 01h16, sans heure pour ESE.PA
    Et aucune source directe qui réponde
    Quand l'app actualise le cours
    Alors le cours rendu est daté du 28/11 à 01h16

  Scénario: Un cours publié plus ancien ne remplace pas un cours connu plus récent
    Soit ESE.PA connu à 34,17 € coté le 30/11 à 09h10
    Et seul le fichier publié qui répond, avec 33,7725 € coté le 27/11 à 17h35
    Quand l'app actualise le cours
    Alors le cours reste 34,17 € coté le 30/11 à 09h10

  Scénario: Le bouton Cours ne remplace pas un cours plus récent par un plus ancien
    Soit ESE.PA connu à 34,17 € coté le 30/11 à 09h10
    Et seul le fichier publié qui répond, avec 33,7725 € coté le 27/11 à 17h35
    Quand on touche le bouton « Cours »
    Alors le cours reste 34,17 € coté le 30/11 à 09h10

  Scénario: Un cours publié à l'heure illisible garde le cours connu
    Soit seul le fichier publié qui répond, avec ESE.PA à une heure illisible
    Quand l'app actualise le cours
    Alors le cours connu reste

  Scénario: Un titre coté dans le futur n'est pas publié
    Soit Yahoo qui donne pour un titre une heure de cotation postérieure à la publication
    Quand le robot publie les cours
    Alors le titre n'est pas dans le fichier
```

## Hors périmètre

- Le cours en direct pendant la séance (relais Cloudflare) : spec à part.
- La fréquence du robot `cours.yml` : GitHub ne garantit pas l'heure des passages programmés.
