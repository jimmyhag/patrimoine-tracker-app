# AUDIT 02 — Incohérences

Branche `audit/full-review`. Suite verte à chaque étape (**496 tests**).

Ce que Phase 2 traque : le même concept nommé différemment, le même chiffre formaté différemment, la même couleur qui veut dire deux choses, et la même logique écrite deux fois.

---

## Tableau de synthèse

| ID | Nature | Constat | État |
|---|---|---|---|
| I-01 | Format | Le pourcentage était formaté par **4 implémentations différentes** | ✅ corrigé |
| I-02 | Vocabulaire | L'argent d'urgence portait **3 noms** dans l'interface | ✅ corrigé |
| I-03 | Format | `moisCouverts` formaté à la main dans 2 écrans, **avec un point décimal anglais** | ✅ corrigé |
| I-04 | Composant + ergonomie | Le bouton d'action à icône existait en **5 copies**, avec une zone tactile de **30 px** | ✅ corrigé |

---

## I-01 — Quatre façons d'écrire un pourcentage ✅

`format.js` s'annonce comme « SEULE source de formatage ». Trois écrans avaient pourtant leur propre formateur :

| Endroit | Implémentation | Rendu de 7 % |
|---|---|---|
| `format.formatPct` | `toFixed(1)` | « 7,0 % » |
| `PlanModal.pct` (local) | 1 décimale sous 10 %, puis suppression de « ,0 » | « 7 % » |
| `Accounts` (×2, taux des livrets) | `(taux*100).toFixed(1).replace('.', ',')` | « 7,0 % » |
| `ImportModal` (frais) | `(fraisPct*100).toFixed(2)` | « 7,00 % » |

Quatre implémentations d'un même affichage finissent toujours par diverger — celle du plan avait d'ailleurs déjà un rendu différent des autres.

**Correctif.** `formatPct` reçoit une option `court` qui reproduit **exactement** le comportement du plan (décimale seulement sous 10 %, pas de « ,0 » inutile). Les quatre appels passent par elle. **Aucun changement visuel** : vérifié en démo, le plan affiche toujours « 25 % / 35 % / 40 % » et Comptes toujours « 2,4 % ».

**Tests** : 3 cas (rendu par défaut, mode court, signe du positif).

---

## I-02 — L'argent d'urgence portait trois noms ✅

C'est **le** concept central de l'app : la somme qu'on garde pour tenir en cas de coup dur. Il s'appelle, selon l'écran :

| Terme | Occurrences visibles | Où |
|---|---|---|
| **« matelas »** | ~35 | Accueil (« Priorité matelas »), plan, Conseiller, Mises de côté |
| **« argent de secours »** | 15 | Conseiller (« D'abord : ton argent de secours »), aides |
| **« fonds de sécurité »** | 4 | **Le champ de saisie** d'Objectifs (« Fonds de sécurité (mois) ») |

Pour un débutant — la cible affichée de l'app — c'est trois notions, pas une : il règle un « fonds de sécurité » dans Objectifs, l'Accueil lui parle de son « matelas », et le Conseiller de son « argent de secours ». Rien ne dit que c'est la même chose.

**Décision retenue : « argent de secours » partout.** C'est le seul des trois qui s'explique tout seul, sans connaître la métaphore du matelas ni le vocabulaire financier.

**Correctif.** 27 chaînes visibles réécrites, en soignant l'élision (« le matelas » → « l'argent de secours », « du matelas » → « de l'argent de secours ») :

| Où | Avant | Après |
|---|---|---|
| Objectifs, libellé du champ | « Fonds de sécurité (mois) » | « **Argent de secours (mois)** » |
| Accueil, carte Conseiller | « Priorité matelas : il manque X » | « **Priorité argent de secours** : il manque X » |
| Guide de démarrage, étape 5 | « Matelas » | « **Secours** » (chip court) |
| Guide de démarrage, résumé | « Matelas visé : X » | « **Argent de secours visé** : X » |
| Aide contextuelle, deux titres | « Fonds de sécurité (le matelas) », « Combien de mois de matelas ? » | « **Ton argent de secours** », « **Combien de mois d'argent de secours ?** » |
| Plan de démarrage | « Livrets (au-delà du matelas) » | « Livrets (**au-delà de l'argent de secours**) » |
| Profils de mises de côté | « ton filet de sécurité se remplit » | « **ton argent de secours** se remplit » |
| Navigation, description d'Objectifs | « Revenu, budgets, matelas, allocation » | « …, **argent de secours**, allocation » |
| + 19 autres (Conseiller, plan, aides, tour des fonctions) | | |

**Ce qui n'a PAS été touché, volontairement** : les identifiants du code (`matelasCible`, `manqueMatelas`, `versMatelas`…) et les commentaires internes. Ils ne sont vus que par nous, `matelas` y est court et sans ambiguïté, et les renommer aurait gonflé la revue de ~24 fichiers sans rien apporter à l'utilisateur.

**Vérifié à l'écran** : plus aucune occurrence de « matelas » ni de « fonds de sécurité » sur l'Accueil, Objectifs, Mises de côté, Réglages, dans le Conseiller ni dans les aides contextuelles.

---

## I-03 — `moisCouverts` formaté à la main, avec un point anglais ✅

`g.moisCouverts.toFixed(1) + ' mois'` apparaissait à l'identique dans l'Accueil et dans Objectifs — et `toFixed` produit un **point décimal** : l'app affichait « Couverts : 7.8 mois » dans une interface qui écrit « 7,8 » partout ailleurs.

**Correctif.** `formatMois` dans `format.js`, utilisée par les deux écrans. Rendu : « **7,8 mois** ».

---

## I-04 — Cinq copies du même bouton, et une cible de 30 px ✅

Le bouton d'action à icône (modifier, supprimer, déplacer, « j'ai mis de côté »…) était recopié à la main dans **5 fichiers**, avec les mêmes classes Tailwind — et déjà **deux tailles pour le même geste** : « Supprimer » en `p-2` ici, en `p-1.5` là.

**Le vrai problème n'était pas la duplication.** Mesuré dans le navigateur à 320 px : ces boutons faisaient **30 × 30 px**, et les flèches de réordonnancement **26 × 26 px**. Le minimum admis pour le pouce est de **44 px** (Apple HIG, WCAG 2.5.5). Ce sont précisément les boutons qui portent les gestes destructifs.

**Correctif.** Un composant `ui/IconButton` : zone cliquable de **44 × 44 px**, l'icône garde sa taille visuelle — on agrandit la cible, pas le dessin. Trois tons (neutre, danger, succès) au lieu de classes recopiées. **16 boutons** remplacés dans 6 fichiers.

**Une régression introduite, puis corrigée.** Sur la page Mises de côté, quatre cibles de 44 px plus une phrase explicative sur 320 px : le texte se réduisait à un mot par ligne. Les actions passent maintenant **sous** le texte en dessous de 640 px, et restent à côté au-dessus.

**Vérifié à l'écran (320 px)** : toutes les actions à 44 px sur Mises de côté, Comptes, Historique et Invest ; aucun débordement horizontal ; texte lisible.

## Vérifié, aucune incohérence

| Point | Constat |
|---|---|
| **Couleurs sémantiques** | Vert = gain, rouge = perte, **partout**. `Delta` utilise `emerald-500`/`red-500` ; le héros utilise `emerald-300`/`red-300`, plus clairs — c'est une adaptation au fond bleu du héros, pas un changement de sens |
| **Palette par poche** | `POCKET_COLORS` est l'unique source : mêmes couleurs dans le donut, l'allocation, le Conseiller et le plan |
| **Montants** | `formatEUR` partout. Les rares `toFixed` restants sont légitimes : format CSV (virgule décimale imposée par Excel FR), message d'erreur d'un écart comptable, arrondi de quantités |
| **Calcul du patrimoine** | Un seul endroit (`computeGlobal`) — déjà vérifié en Phase 0. Les `reduce()` des écrans sont des totaux de formulaire, pas de la logique métier |
| **Structure de données** | Aucun champ ne porte deux noms selon l'endroit. Les clés héritées (`provisions`, `cibleLiquidites`, `trading`) sont conservées volontairement et documentées, jamais lues en parallèle d'une clé moderne équivalente |
