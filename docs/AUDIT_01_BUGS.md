# AUDIT 01 — Bugs

Branche `audit/full-review`, base `9e57c80`. Suite complète verte à chaque étape (**469 tests**).

**Méthode** : recalcul à la main sur un jeu de données connu, comparé à la sortie des fonctions pures (sondes jetables), puis vérification du rendu réel en mode démo à 375 px. Chaque correctif est couvert par un test de non-régression.

**Lot 1 — le cas du compte à découvert.** Le premier jeu de sondes a visé les cas limites annoncés par le cahier des charges (valeurs négatives, pourcentages qui ne somment pas à 100, cohérence inter-écrans). Trois défauts confirmés, un quatrième laissé à ta décision.

---

## Tableau de synthèse

| ID | Sévérité | Zone | Description | Corrigé |
|---|---|---|---|---|
| B-01 | **Majeur** | Accueil (héro) | Un compte à découvert disparaît de la liste, mais reste dans le total du bloc | ✅ |
| B-02 | **Majeur** (latent) | Calculs (`splitPatrimoine`) | Un bloc entier disparaît si tout son cash est négatif ⇒ total supérieur à la réalité | ✅ |
| B-03 | Mineur | Objectifs vs De côté | Deux conventions pour « mois avant l'échéance » ⇒ deux mensualités pour la même cible | ✅ |
| B-04 | **Majeur** | Accueil (donut) | La légende de répartition affiche 103 % quand un compte est à découvert | ✅ |
| B-05 | **Majeur** | `format.toNum` | « 12,50 » et « 1 200 » valaient **0** : un montant écrit à la française disparaissait en silence | ✅ |
| B-06 | **Majeur** | Invest | Sans cours connu, un support détenu s'affichait « 0 € · −100 % » — deux chiffres faux présentés comme sûrs | ✅ |
| B-07 | **Majeur** | `services/prices` | Un cours à **0** renvoyé par une API était accepté et écrasait le dernier cours connu | ✅ |
| B-08 | **Majeur** | Dépenses | Déclarer une dépense fixe **après** son jour de prélèvement débitait le compte une seconde fois | ✅ |

---

## B-01 — Le découvert disparaît de la liste mais pas du total

**Sévérité** : Majeur · **Zone** : `components/ui/HeroPatrimoine.jsx` + `utils/calculations.js` (`splitPatrimoine`)

**Description.** Le bloc « Disponible » du héro affiche son total (courant + livrets) puis le détail ligne par ligne. Une ligne au montant négatif était supprimée du détail. Résultat à l'écran : **« Disponible 11 300 € »** au-dessus d'une **seule** ligne **« Livrets 11 700 € »**. Les deux chiffres se contredisent, sans aucune explication possible pour le lecteur.

**Reproduction.**
1. Comptes → modifier le compte courant → solde `-400`.
2. Aller sur l'Accueil.
3. Bloc « Disponible » : total 11 300 €, une seule ligne à 11 700 €.

**Cause racine.** `splitPatrimoine` construisait ses lignes avec `montant > 0 ? {…} : null`. Le filtre servait à ne pas afficher de ligne à 0 € — il éliminait aussi les négatives. Le montant du groupe, lui, était calculé indépendamment (`liquiditesCourantes + epargneSecurisee`).

**Pourquoi le filtre existait.** Un test de la session parallèle l'affirmait explicitement : « on ne dessine pas une barre à l'envers ». L'intention était juste pour la **barre**, mais elle avait été appliquée à la **liste**.

**Correctif.** La ligne négative est conservée (`montant !== 0`) ; la barre reçoit une largeur `largeur` calculée dans le module sur les seuls montants positifs, donc bornée à `[0, 100 %]`. Le composant ne fait plus d'arithmétique.

**Test** : `calculations.test.js` → « garde un compte à découvert visible, et les lignes somment au groupe » + « ne produit jamais une largeur de barre négative ou supérieure à 100 % ». Le test existant de la session parallèle a été **réécrit** (voir Décisions).

**Vérifié à l'écran** : Accueil, 375 px, thème sombre — « Disponible 11 300 € · Compte courant −400 € · Livrets 11 700 € ». La barre reste intacte.

---

## B-02 — Un bloc entier disparaît, et le total ment

**Sévérité** : Majeur (latent — non affiché aujourd'hui) · **Zone** : `utils/calculations.js` (`splitPatrimoine`)

**Description.** Même cause que B-01, un cran plus loin : si **toutes** les lignes d'un groupe sont négatives ou nulles (compte courant à découvert, aucun livret), le groupe entier est éliminé par `.filter((g) => g.parts.length > 0)`. Son montant sort alors du total.

**Reproduction (fonction pure).**
```js
splitPatrimoine({ liquiditesCourantes: -300, epargneSecurisee: 0, valBourse: 1000 })
// avant : { total: 1000, groupes: ['investi'] }   ← 300 € de dette évaporés
// après : { total:  700, groupes: ['liquidites', 'investi'] }
```

**Impact réel aujourd'hui : nul.** Le héro affiche `g.patrimoineNet` (juste), pas `split.total`, et `split.total` n'est consommé nulle part. C'est une **bombe à retardement** : la première vue qui affichera ce total annoncera un patrimoine supérieur à la réalité.

**Correctif.** Les groupes ne sont plus éliminés dès lors qu'ils portent une ligne, négative comprise.

**Test** : « ne perd pas un groupe entièrement négatif » + assertion `g.split.total === g.patrimoineNet` dans le test d'intégration `computeGlobal`.

---

## B-03 — Deux conventions de « mois avant l'échéance » ✅ CORRIGÉ (option A)

**Sévérité** : Mineur · **Zone** : `utils/calculations.js` (`planPourEcheance`) vs `utils/misesDeCote.js` (`moisRestants`)

**Description.** Les deux modules répondent à la même question — combien de mois avant l'échéance — et ne comptent pas pareil. Pour **3 000 € à trouver pour mars 2027**, au 15 août 2026 :

| Écran | Mois comptés | Mensualité annoncée |
|---|---|---|
| De côté (`misesDeCote`) | 8 (le mois en cours **et** le mois cible) | **375,00 €** |
| Objectifs (`planPourEcheance`) | 7 (le mois en cours ne compte pas) | **428,57 €** |

Soit **14 % d'écart** sur le même objectif.

**Cause racine.** Deux conventions défendables, jamais arbitrées : « je peux encore mettre de côté ce mois-ci » (De côté) contre « ce que je gagne ce mois-ci est déjà engagé, je commence le mois prochain » (Objectifs).

**Décision (validée) : option A.** Objectifs adopte la convention de « De côté » — le mois en cours est un versement possible, le mois cible aussi. C'est la convention la plus ancienne, celle des factures, donc de l'argent qui sort vraiment.

**Correctif.** `planPourEcheance` expose désormais `versements` (= `moisRestants + 1`) et divise par ce nombre. `moisRestants` reste l'écart affichable, inchangé.

**Conséquence visible.** Les mensualités d'Objectifs **baissent** : pour 3 000 € en mars 2027, 428,57 € → **375,00 €** — le même chiffre que « De côté ».

**Ambiguïté d'affichage levée au passage.** L'écran annonçait « Pour Mars 2027 (7 mois) : il faut 1 728,34 €/mois » — un lecteur qui refait la division tombe sur autre chose. Il annonce maintenant le nombre de versements : « **Pour Mars 2027 : 8 versements, ce mois-ci compris — il faut 1 728,34 €/mois** ».

**Tests** : « Objectifs et De côté comptent les versements pareil » (compare les deux modules) + les trois bords (ce mois-ci, le mois prochain, une échéance passée). Le test de la session parallèle a été mis à jour : 12 mois d'écart = 13 versements ⇒ 923,08 € et non 1 000 €.

**Ce qui a été écarté.**

**Options.**

| Option écartée | Pourquoi |
|---|---|
| De côté adopte la convention d'Objectifs | Ça aurait **augmenté** les mensualités de factures pour tout le monde, y compris sur des factures en cours — on ne touche pas à l'argent réellement provisionné |
| Statu quo documenté | L'écart de 14 % restait, et rien n'aurait empêché quelqu'un de « corriger » un seul des deux côtés plus tard |

---

## B-04 — La légende du donut affiche 103 %

**Sévérité** : Majeur · **Zone** : `utils/calculations.js` (`repartition`) + `components/ui/AllocationDonut.jsx`

**Description.** Le donut ne dessine que les poches positives (`filter(montant > 0)`) — normal, un secteur négatif n'existe pas. Mais les pourcentages de la légende étaient calculés sur `totalClasses`, **amputé du découvert**. Les parts affichées dépassaient donc 100 %.

**Reproduction.** Compte courant à `-150 €`, livret 4 000 €, bourse 1 200 € → légende : `Livrets 79,2 % · Bourse 23,8 %` = **103 %**.

**Cause racine.** Deux bases différentes pour le même camembert : le dessin excluait les négatifs, le calcul non.

**Correctif.** Les poids de `repartition` sont calculés sur la base **positive**. Une poche à découvert reste listée avec son vrai montant et un poids de 0 % — on ne masque pas de l'argent, et les parts dessinées font exactement 100.

**Test** : « donne une répartition dont les parts affichées font 100 % » (vérifie aussi que la poche négative garde son montant et que `patrimoineNet` en tient compte).

**Vérifié à l'écran** : légende `78,3 % + 14,9 % + 6,8 % = 100,0 %` avec un compte à −400 €.

---

## B-05 — Un montant écrit à la française valait zéro

**Sévérité** : Majeur · **Zone** : `utils/format.js` (`toNum`)

**Description.** `toNum` se résumait à `Number(v)`. Or `Number('12,50')` vaut `NaN`, donc **0** après repli. Idem pour `'1 200'` et `'1 234,56'` (espace insécable, format des relevés PDF).

**Reproduction (fonction pure).**
```js
toNum('12,50')     // 0   ← attendu 12,5
toNum('1 200')     // 0   ← attendu 1200
toNum('1 234,56')  // 0   ← espace insécable
```

**Chemins concernés.** Toute chaîne qui traverse `toNum` sans passer par un champ `type="number"` : import CSV, lecture de relevé PDF, restauration d'un JSON exporté, et tout clavier produisant une virgule décimale.

**Correctif.** `toNum` normalise avant d'abandonner : virgule → point, retrait des espaces (y compris insécables). Les formats déjà valides sont inchangés, et ce qui n'est pas un nombre rend toujours 0.

**Test** : `format.test.js` → 3 cas (virgule/milliers, formats valides, non-nombres).

**✅ Tranché par un test réel (15/08/2026).** Les champs de saisie sont des `<input type="number">`, dont le traitement de la virgule dépend du navigateur — et je ne pouvais pas le vérifier d'ici, les événements clavier synthétiques ne modifiant pas la valeur d'un champ. **L'utilisateur a tapé « 12,5 » dans un solde de compte : la valeur s'affiche correctement.** Le navigateur accepte donc la virgule décimale, et les champs restent en `type="number"` (qui apporte le clavier numérique sur mobile). Le correctif de `toNum` garde tout son sens pour les autres chemins : import CSV, relevé PDF, restauration JSON.

---

## B-06 — Un support sans cours affichait « 0 € · −100 % »

**Sévérité** : Majeur · **Zone** : `utils/calculations.js` (`aggregatePurchases`) + `components/invest/CoursCard.jsx`

**Description.** La valeur d'une position vaut `quantité × cours`. Quand aucun cours n'est connu — support ajouté à la main, ou API muette au tout premier appel —, `cours` vaut 0 : l'écran annonçait **« Valeur actuelle 0 € »** et une **perte de 100 %** sur de l'argent bien présent. Le cahier des charges l'interdit explicitement : *« l'app doit dégrader proprement, jamais afficher un patrimoine faux »*.

**Reproduction.**
1. Invest → Ajouter → saisie manuelle → nom « Jeton Test », symbole `ZZZTEST`.
2. Opération : 300 € au prix de 30 €.
3. La carte cours affichait `0 €` et `−300 € (−100 %)`.

**Cause racine.** Aucune distinction entre « ça ne vaut plus rien » et « je ne sais pas ce que ça vaut ».

**Correctif.** `aggregatePurchases` expose `coursInconnu` (position détenue **et** cours ≤ 0). **Aucun chiffre n'est modifié** — on ne devine aucune valorisation. L'écran affiche `—`, la raison (« Cours inconnu : non valorisé »), l'action possible, et ce qu'on sait de sûr : la quantité détenue et le montant investi.

**Test** : « signale un support détenu sans cours connu » + le cas où le cours est connu et le cas sans position.

**Vérifié à l'écran** : Invest, 375 px — `—` · « Cours inconnu : non valorisé. Touche « Cours », ou saisis-le à la main. » · « Tu détiens 10 ZZZTEST · investi 300 € ».

---

## B-07 — Un cours à zéro était accepté

**Sévérité** : Majeur · **Zone** : `services/prices.js`

**Description.** Les deux parseurs validaient le prix avec `Number.isFinite(price)` — or **`Number.isFinite(0)` vaut `true`**. Une API répondant `0` (réponse partielle, instrument suspendu, proxy qui tronque) voyait donc son zéro **enregistré dans Firestore**, écrasant le dernier cours connu. Conséquence en cascade : la poche tombe à 0 €, le PnL à −100 %, l'allocation se déforme et le Conseiller recommande de renforcer une poche « vide ».

**Correctif.** `!(price > 0)` au lieu de `!Number.isFinite(price)`, côté Coinbase **et** côté Yahoo. Rien ne cote 0 : une réponse à 0 est une réponse cassée, pas une information. L'échec est déjà silencieux par ailleurs — le dernier cours connu est conservé, ce qui est le comportement voulu.

**Tests** : nouveau fichier `services/prices.test.js`, 10 cas de réponses hostiles (prix à 0, négatif, `null`, absent, non numérique, structure inattendue, HTTP 503, réponse vide ou tronquée). `parseYahooChart` est exporté pour être testable.

---

## B-08 — Une dépense fixe déclarée trop tard était débitée deux fois

**Sévérité** : Majeur (touche l'argent) · **Zone** : `hooks/useDepenses.js` + `utils/depensesMois.js`

**Description.** On déclare ses dépenses fixes le jour où on installe l'app — pas le 1er du mois. Déclarer **le 15** un loyer prélevé **le 5**, c'est décrire un prélèvement **déjà parti** : le solde recopié de la banque en tient déjà compte. L'app le considérait pourtant comme « échéance due » et **débitait le compte immédiatement**.

**Reproduction (mesurée en démo).**
1. Compte courant : **1 240 €**.
2. Dépenses → Obligatoire → « Loyer », 900 €, jour **5** (on est le **15**).
3. Retour sur Comptes : **340 €**. 900 € retirés d'un compte qui les avait déjà perdus.

**Cause racine.** `echeancesAAppliquer` sélectionne les échéances dont le jour est atteint et qui n'ont pas de `dernierApplique` pour le mois. À la création, ce champ était absent — la ligne était donc « due » dès sa naissance, quelle que soit la date du jour.

**Correctif.** Fonction pure `sansRattrapage(r, today)` : si le jour de prélèvement est déjà passé, le mois en cours est marqué comme appliqué. Le prélèvement automatique **démarre au mois suivant**. Une échéance encore à venir (le 25 quand on est le 15) n'est pas marquée et se prélèvera normalement. Même règle au **changement de jour** et à la **réactivation** d'une ligne : l'app ne peut pas savoir si le prélèvement a eu lieu, et se tromper en débitant coûte plus cher que se tromper en s'abstenant — une dépense manquante se voit, un solde silencieusement amputé, non.

**Ce qui ne change pas** : le **budget** du mois compte toujours le loyer (« 🏠 Obligatoire 900 € / 1 500 € ») — il a bien été payé ce mois-ci. Seul le solde n'est plus touché.

**Tests** : 5 cas (jour passé, jour à venir, jour même, jour 31 dans un mois court, reprise le mois suivant).

**Vérifié à l'écran** : même scénario, le solde reste à **1 240 €** et le budget affiche bien 900 €.

---

## Formules PRU / PnL : relecture

Passées au crible sur des scénarios non couverts par la suite existante — **aucun défaut**.

| Scénario | Attendu | Obtenu |
|---|---|---|
| Vendre **tout** puis racheter plus cher | Le PRU repart du nouvel achat (200 €), pas de moyenne avec l'ancien | ✅ 200 € |
| Idem — décomposition du gain | Réalisé 500 €, latent 40 €, net 540 € | ✅ |
| Vente sans achat préalable | Tout est gain (50 €), quantité 0 | ✅ cohérent |
| Frais à 100 % | Net investi 0, quantité 0 | ✅ |
| Prix d'achat à 0 | Rejeté à la source | ✅ `required` au formulaire, ligne écartée à l'import CSV (`prixAchat <= 0 && qte <= 0`) |

## Front : campagne de vérification

| Vérification | Résultat |
|---|---|
| Les 8 pages rendent du contenu | ✅ aucune page vide |
| Console navigateur (8 pages + navigation) | ✅ **aucune erreur** |
| F5 sur une page profonde (`#parametres`) | ✅ la page est restaurée, pas de retour à l'accueil |
| Retour / avant du navigateur | ✅ `#objectifs` → retour → `#parametres` → avant → `#objectifs` |
| Débordement horizontal à **320 px** | ✅ aucun sur les 8 pages (`scrollWidth == 320`). Les tableaux larges (journal, historique) sont dans des conteneurs à défilement propre |
| Thème clair à 320 px | ✅ lisible (vérifié en capture) |

**Une limite de méthode, assumée.** Ma mesure automatique de contraste a signalé 8 « échecs » qui n'en sont pas : le héros a un fond en **dégradé** (`background-image`), invisible pour un calcul qui ne lit que `background-color` — il comparait donc du texte blanc au fond clair de la page. Un vrai audit de contraste AA demande soit un outil qui rend les pixels, soit une lecture visuelle. Fait visuellement ici, à faire proprement en Phase 3.

## Vérifié, aucun défaut trouvé

| Point du cahier des charges | Constat |
|---|---|
| Division par zéro, NaN, patrimoine vide | Aucun champ non fini sur un compte entièrement vide ; `patrimoineNet` et `pctObjectif` à 0 |
| Doublons de snapshot mensuel | La page Historique refuse déjà un mois qui existe (« modifie la ligne existante ») ; `takeSnapshot` remplace l'entrée du mois |
| Bascule de mois | `monthKey('2026-08-31T23:30:00')` → `2026-08` ; `currentMonthKey()` en heure **locale** (corrigé lors d'une session antérieure) |
| Vendre puis garder le cash | N'est pas compté comme de l'épargne (`splitSavings` : épargne réelle = 0) |
| Cumul de flottants | 300 achats de 0,10 € → 30,0000000000002, invisible après formatage (2 décimales) |

## Décisions prises pendant ce lot

1. **Réécriture d'un test de la session parallèle** (`un découvert ne gonfle pas la part des autres poches ni ne casse la barre`). Il figeait le masquage de la ligne négative. Son intention — ne pas dessiner une barre à l'envers — est préservée par le champ `largeur`, mais elle ne peut pas justifier un total qui contredit ses propres lignes. **À me signaler si tu n'es pas d'accord.**
2. **Aucun changement de comportement sur l'argent réellement provisionné** (mises de côté, Conseiller) : les correctifs de ce lot ne touchent que des vues de structure.

## Couverture ajoutée : lecture d'un relevé par SOLDE COURANT

`lectureSoldeCourant` (97 lignes, ajoutée récemment pour les banques qui n'impriment aucune colonne débit/crédit) et `identifiantCompte` n'avaient **aucun test direct**. La première décide à elle seule si une ligne est une dépense ou une recette : le trou méritait d'être bouché.

4 tests écrits, **aucun défaut trouvé** : le signe déduit de l'écart de solde est correct, y compris quand le solde passe en négatif, et la lecture est bien refusée quand la colonne prise pour un solde n'en est pas un — l'app préfère renoncer plutôt que livrer des signes faux.

## Reste à couvrir en Phase 1

**Phase 1 close.** 8 bugs trouvés, 8 corrigés. Il reste, en marge : tester `identifiantCompte` (sans test direct, mais sans effet sur des montants) et vérifier la saisie à la virgule sur un vrai téléphone (voir B-05).
