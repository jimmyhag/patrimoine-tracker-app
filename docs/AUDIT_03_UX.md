# AUDIT 03 — Ergonomie et confort d'usage

Branche `audit/full-review`. App utilisée surtout au téléphone, quelques minutes par mois : elle doit être **immédiate**.

Méthode : les parcours réels sont exécutés dans le navigateur à 320 px, gestes comptés un par un — pas estimés.

---

## Les quatre parcours, mesurés

| Parcours | Avant | Après | Gain |
|---|---|---|---|
| **Je note un achat DCA** (ETH) | 4 taps + **2 saisies** (montant **et prix**) | 4 taps + **1 saisie** | Le prix du jour est pré-rempli — plus besoin d'aller le chercher |
| **Je saisis mes soldes** (3 comptes) | 2 taps + 3 champs à **effacer puis retaper** | 2 taps + 3 champs qui se **remplacent d'un geste** | ~4 gestes d'effacement en moins par compte |
| **Mon snapshot mensuel** | **0 geste** — déjà automatique | inchangé | — |
| **Je regarde où j'en suis** | **0 geste** — l'Accueil montre tout sans défiler | inchangé | — |

Les deux derniers parcours étaient déjà au minimum : le snapshot se crée et se resynchronise seul (`useAutoSnapshot`), et l'Accueil affiche patrimoine, structure et Conseiller sans défilement.

---

## U-01 — Le prix d'achat était vide alors que l'app le connaît ✅

**Constat.** Noter un achat DCA — le geste le plus fréquent de l'app — demandait de saisir **le montant ET le prix unitaire**. Or le prix du jour est affiché juste au-dessus, dans la carte cours : il fallait le lire, le mémoriser, puis le recopier à 4 décimales dans le formulaire.

**Impact.** Deux champs au lieu d'un, dont un à recopier — c'est-à-dire une occasion de se tromper, sur un chiffre qui détermine le PRU et donc toute la performance affichée ensuite.

**Correctif.** Le champ « Prix d'achat » arrive **pré-rempli avec le cours connu**, avec la mention « *Cours du jour — corrige si tu as payé autre chose* ». Modifiable évidemment : celui qui a payé un autre prix le corrige, les autres ne tapent rien. Le champ se sélectionne au focus, donc le corriger ne demande pas de l'effacer d'abord.

Le pré-remplissage ne concerne que les **nouveaux** achats — éditer une opération ancienne garde son prix d'origine.

**Vérifié à l'écran** : 100 € saisis seuls → journal « 15/08/2026 · Deblock · 100,00 € · 3 150,00 € · 0,031746 ETH ». Le calcul est juste.

---

## U-02 — Les soldes pré-remplis obligeaient à effacer avant de taper ✅

**Constat.** La « Màj rapide » pré-remplit chaque compte avec son **ancien** solde — ce qui est utile pour se repérer. Mais au moment de taper le nouveau, il fallait d'abord effacer l'ancien, chiffre par chiffre sur un clavier mobile.

**Correctif.** Le champ se **sélectionne entièrement au focus** : le premier chiffre tapé remplace la valeur. Le repère reste visible, l'effacement disparaît.

---

## Déjà au bon niveau (vérifié, rien à faire)

| Point du cahier des charges | Constat |
|---|---|
| Clavier numérique sur mobile | ✅ `inputMode="decimal"` sur tous les champs numériques, `text-base` pour éviter le zoom iOS au focus |
| Zones tactiles ≥ 44 px | ✅ **corrigé en Phase 2** (I-04) : les boutons d'action passaient de 30 à 44 px |
| Confirmation avant suppression | ✅ `ConfirmDialog` partout, avec saisie d'un mot pour les suppressions dangereuses |
| Possibilité d'annuler | ✅ supprimer une dépense **rend** l'argent au compte ; un règlement de mise de côté se défait |
| États vides | ✅ `EmptyState` sur chaque page, avec l'action à faire — pas de page blanche |
| Messages d'erreur | ✅ en français et actionnables (« Cours indisponibles — tes valeurs actuelles sont conservées, tu peux aussi les saisir à la main ») |
| États de chargement | ✅ squelettes (`PageSkeleton`), pas de spinner plein écran |
| Rappel de snapshot | ✅ badge discret sur l'onglet Historique, jamais bloquant |
| `aria-label` sur les boutons icône | ✅ imposé par le composant `IconButton` |
| Hiérarchie de l'accueil | ✅ patrimoine net, structure et Conseiller visibles sans défiler |

---

## U-03 — Contraste AA : 19 textes sous la norme ✅

**Méthode.** Mesure dans le navigateur, sur les 8 pages. Le calcul remonte les ancêtres jusqu'au premier fond opaque — et sait désormais lire un **dégradé** : ses arrêts de couleur sont extraits et le **pire cas** est retenu. C'est ce qui manquait à ma première tentative, qui comparait le texte du héros au fond de la page et criait au loup. Les nœuds ne contenant qu'un emoji sont exclus : ce sont des images, leur couleur CSS ne dit rien de leur rendu.

**Constat initial : 19 textes sous le seuil** de 4,5 (AA, petit texte) :

| Zone | Ratio mesuré |
|---|---|
| Gains/pertes du héros (`emerald-300`) | **3,39** |
| Libellés du héros (`blue-200`) | 3,64 |
| Onglets inactifs de la navigation | 3,94 |
| Textes secondaires (`text-gray-400 dark:text-zinc-500`) — **48 occurrences dans l'app** | 3,67 |

**Correctifs.**
1. La paire « texte secondaire » passe à `text-gray-500 dark:text-zinc-400`, déjà majoritaire ailleurs — 48 occurrences, contraste 3,67 → 4,6+.
2. Les onglets inactifs suivent la même paire.
3. Sur le héros, **le fond a été assombri plutôt que le texte éclairci** : `to-[#2563eb]` → `to-[#1d4ed8]`.

**Pourquoi ce troisième choix mérite d'être expliqué.** J'avais d'abord éclairci les couleurs du héros jusqu'aux teintes 50. Le contraste passait — mais un vert quasi blanc **ne dit plus « gain »**. J'aurais gagné la mesure en perdant l'information, alors que la Phase 2 avait justement vérifié que vert = gain partout. Assombrir le fond garde les deux : les gains restent verts (`emerald-200`), à **5,23** de contraste.

**Résultat : 461 textes mesurés sur les 8 pages, 0 échec.**

## Reste à traiter
- **Saisie à la virgule sur mobile** : `toNum` accepte désormais « 12,50 », mais le comportement du champ `type="number"` dépend du navigateur — à vérifier sur ton téléphone (voir B-05).
- **Navigation clavier et focus visible** : non audités.
