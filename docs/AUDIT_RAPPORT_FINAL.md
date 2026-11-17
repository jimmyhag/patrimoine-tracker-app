# AUDIT — Rapport final

Branche `audit/full-review`, du 14 au 15 août 2026. Base de départ `9e57c80`.
Tous les correctifs sont **fusionnés dans `main` et déployés en production**, vérifiés à chaque fois par le bundle servi.

---

## 1. Synthèse

L'app était déjà solide : logique métier isolée en fonctions pures, 465 tests, aide contextuelle, écritures Firestore partielles, aucun secret en dur. Le cahier des charges décrivait d'ailleurs une version bien antérieure (7 onglets, `src/lib/` à créer, Vitest à installer) — trois de ses sept phases étaient déjà satisfaites.

L'audit a donc porté sur ce qui restait : **8 bugs** trouvés et corrigés, dont 6 majeurs et un qui **retirait de l'argent d'un compte à tort**. Quatre incohérences redressées, dont le concept central de l'app qui portait **trois noms différents** selon l'écran. Deux frictions supprimées sur les gestes les plus fréquents. Enfin, l'outillage manquant est en place : ESLint, Prettier, `npm run check`, couverture chiffrée.

**Avant → après** : 465 → **507 tests** · couverture métier non mesurable → **90,2 %** · 0 → **1 lint à 0 erreur** · 8 bugs → 0 connu.

---

## 2. Bugs corrigés

| ID | Sévérité | Bug |
|---|---|---|
| B-01 | Majeur | Un compte à découvert disparaissait de la liste sans quitter le total : « Disponible 11 300 € » au-dessus d'une seule ligne « Livrets 11 700 € » |
| B-02 | Majeur (latent) | Un bloc entièrement négatif s'évaporait : `split.total` annonçait 1 000 € au lieu de 700 € |
| B-03 | Mineur | Deux conventions de « mois avant l'échéance » : 375 €/mois d'un écran, 428,57 € de l'autre, pour la même cible |
| B-04 | Majeur | La légende du donut totalisait **103 %** dès qu'un compte était à découvert |
| B-05 | Majeur | `toNum('12,50')` valait **0** : un montant écrit à la française disparaissait en silence (import CSV, relevé PDF, restauration JSON) |
| B-06 | Majeur | Un support sans cours connu affichait « 0 € · −100 % » — deux chiffres faux présentés comme sûrs |
| B-07 | Majeur | Un cours à **0** renvoyé par une API était accepté et **écrasait le dernier cours connu** (`Number.isFinite(0)` vaut `true`) |
| B-08 | **Majeur (argent)** | Déclarer une dépense fixe **après** son jour de prélèvement débitait le compte une seconde fois : **1 240 € → 340 €** pour un loyer déjà payé |

Détail, reproduction et test de non-régression : [AUDIT_01_BUGS.md](AUDIT_01_BUGS.md).

**Aucun bug connu n'est laissé sans correctif.**

---

## 3. Incohérences redressées

| ID | Incohérence |
|---|---|
| I-01 | Le pourcentage était formaté par **4 implémentations** différentes, qui divergeaient déjà (« 7 % » ici, « 7,0 % » là) |
| I-02 | L'argent d'urgence portait **3 noms** : « fonds de sécurité » dans le champ de saisie, « matelas » sur l'accueil, « argent de secours » dans le Conseiller. 27 chaînes unifiées |
| I-03 | « Couverts : 7**.**8 mois » — un point décimal anglais dans une interface qui écrit des virgules partout |
| I-04 | Le bouton d'action à icône existait en **5 copies**, dont deux tailles pour le même geste |

Détail : [AUDIT_02_COHERENCE.md](AUDIT_02_COHERENCE.md).

---

## 4. Ergonomie livrée

| Amélioration | Gain concret |
|---|---|
| **Prix d'achat pré-rempli** avec le cours du jour | Le geste le plus fréquent de l'app (noter un achat DCA) passe de **2 saisies à 1** — et supprime la recopie à 4 décimales d'un chiffre qui détermine le PRU |
| **Soldes sélectionnés au focus** | La « Màj rapide » n'oblige plus à effacer l'ancien solde chiffre par chiffre : ~4 gestes de moins par compte |
| **Zones tactiles 30 → 44 px** | 16 boutons d'action, dont tous les gestes destructifs, atteignent enfin le minimum admis pour le pouce |
| **Actions sous le texte à 320 px** | Sur Mises de côté, la phrase explicative ne se réduit plus à un mot par ligne |

Les deux autres parcours étaient déjà au minimum : le snapshot mensuel **ne demande aucun geste**, et l'accueil montre tout sans défiler. Détail : [AUDIT_03_UX.md](AUDIT_03_UX.md).

---

## 5. Tests et couverture

**507 tests**, verts. Couverture de la logique métier :

| Module | Instructions | Lignes |
|---|---|---|
| `calculations.js` | **99,1 %** | 99,3 % |
| `misesDeCote.js` | 98,4 % | 98,1 % |
| `depensesMois.js` | 97,1 % | 99,0 % |
| `statementParser.js` | 97,2 % | 99,3 % |
| `advisor.js` | 96,5 % | 96,7 % |
| `format.js` | **94,5 %** (était 50,7 %) | 95,1 % |
| **Ensemble** | **90,2 %** | **91,2 %** |

42 tests ajoutés pendant l'audit, dont un par bug corrigé, plus la couverture de deux fonctions qui n'en avaient aucune (`lectureSoldeCourant`, qui décide seule si une ligne de relevé est une dépense ou une recette) et un fichier entier sur les réponses hostiles des API de cours.

---

## 6. Ce que je n'ai pas fait, et pourquoi

| Point | Raison |
|---|---|
| ~~Tests d'intégration contre l'émulateur Firestore~~ | ✅ **Fait après coup** : un JRE 21 a été installé localement (`~/.local/java`), et **9 tests s'exécutent contre le moteur Firestore réel** (`npm run test:rules`). Voir §10 |
| **Tests E2E (Playwright)** | Écarté d'un commun accord : installe des navigateurs et demande de contourner le login Google |
| ~~Tests de composants React~~ | ✅ **Fait** (§12) : 31 tests couvrant tout ce qui manipule de l'argent |
| **Montée de `firebase` v10 → v12** | Reportée volontairement. Corrige les 10 vulnérabilités `undici`, mais touche Auth et Firestore : à faire seule, dans son propre commit |
| **Migration TypeScript** | Écartée au profit de JSDoc sur les calculs (décision prise en début d'audit) — **fait**, voir §13 |
| **Lecture de la production Firestore** | Interdite par ta règle n°1 (lecture seule) et je n'ai pas accès au compte. Le schéma documenté est **celui déclaré dans le code** |
| ~~Contraste AA mesuré~~ | ✅ **Fait** : la mesure sait maintenant lire les dégradés (arrêts de couleur, pire cas retenu). 19 échecs réels trouvés et corrigés |
| ~~Saisie à la virgule sur mobile~~ | ✅ **Vérifié par l'utilisateur le 15/08/2026** : « 12,5 » tapé dans un solde s'affiche correctement. Le navigateur accepte la virgule décimale — les champs restent en `type="number"`, et `toNum` couvre désormais le cas de toute façon (B-05) |
| **Renommage `matelas` dans le code** | Volontaire : les identifiants et commentaires ne sont vus que par nous ; les renommer aurait gonflé la revue de 24 fichiers sans rien apporter à l'utilisateur |

---

## 7. Top 10 des améliorations recommandées

Classées par rapport valeur / effort.

1. ✅ ~~Prouver les règles Firestore~~ — **fait** (§10).
2. ✅ ~~Tester « 12,50 » sur ton téléphone~~ — **fait, rien à corriger** : la virgule passe.
3. ✅ ~~Monter `firebase` en v12~~ — **fait et validé en production** : 0 vulnérabilité restante (contre 10). Voir §11.
4. ✅ ~~`useMemo` sur `computeGlobal`~~ — **fait** : les 7 sites qui n'en avaient pas sont mémorisés.
5. ✅ ~~Ne pas écrire un cours identique~~ — **fait** : seuls les cours qui ont changé sont écrits.
6. ✅ ~~Tests de composants~~ — **25 tests** sur tout ce qui manipule de l'argent : formulaire d'opération, carte cours, héro, carte dépenses, **Màj rapide et Virement**. Voir §12.
7. 🟡 **Avertissements de lint** — le seul qui cachait un vrai défaut est corrigé : `StatementImportModal` définissait un composant **pendant le rendu**, ce qui démonte et remonte tout son sous-arbre à chaque frappe. Restent 23 avertissements sur des patterns délibérés (refs au rendu, `setState` dans un effet).
8. ✅ ~~Contraste AA~~ — **fait** : 19 textes étaient sous la norme, dont une classe utilisée **48 fois**. 461 textes mesurés, 0 échec (AUDIT_03_UX, U-03).
9. ✅ ~~JSDoc sur `src/utils`~~ — **fait**, et il a trouvé de la documentation qui mentait. Voir §13.
10. **Unifier `matelas` dans le code** si l'app grossit et que d'autres personnes y contribuent. *Effort : petit, valeur nulle tant que tu es seul.*

---

## 8. Dette technique restante

- **10 vulnérabilités** en dépendances de production (chaîne `firebase@10` → `undici`), plus 9 paquets en retard d'au moins une version majeure (React 18 → 19, Vite 5 → 8, Tailwind 3 → 4…).
- **25 avertissements ESLint**, tous liés aux règles issues du React Compiler : elles signalent des patterns délibérés et documentés, laissés en avertissement pour ne pas transformer `npm run check` en obstacle sans bénéfice.
- **`identifiantCompte`** (`statementParser`) n'a aucun test direct — sans effet sur des montants.
- **Aucun test d'interface** : la couverture est réelle sur les calculs, nulle sur les composants.
- **`prices.js` à 14 %** de couverture : les fonctions réseau ne sont pas testées, seuls leurs parseurs le sont.

---

## 9. Journal des commits de l'audit

| Commit | Contenu |
|---|---|
| `b3a9014` | Phase 0 — inventaire, schéma, graphe des calculs |
| `c52dcc0` | B-01/B-02/B-04 — le découvert n'est plus escamoté |
| `fee3f67` | B-05/B-06 — montant à la française, cours inconnu |
| `84c4c2a` | B-03 — une échéance, une seule mensualité |
| `c069600` | B-07 — un cours à zéro n'est pas un cours |
| `d09b4c2` | B-08 — la dépense fixe débitée deux fois |
| `5672fa0` | I-01 — un seul formateur de pourcentage |
| `4ecd14e` | I-02/I-03 — un seul nom pour l'argent de secours |
| `b82705b` | I-04 — les boutons d'action passent à 44 px |
| `a92459f` | U-01/U-02 — le geste le plus fréquent perd un champ |
| `a36cd4e` | Phases 4 & 5 — lint, format, couverture |


---

## 10. Les règles Firestore, prouvées

Le point n°1 du top 10 a été traité après la clôture de l'audit : un JRE 21 installé dans `~/.local/java` a permis de faire tourner l'émulateur Firestore.

**9 tests** (`firestore.rules.test.js`, lancés par `npm run test:rules`) s'exécutent contre le **moteur Firestore réel**, pas contre une relecture :

| Ce qui est prouvé | Résultat |
|---|---|
| Je lis et j'écris mon propre document | ✅ autorisé |
| Je lis le document d'un autre (qui existe vraiment) | ⛔ refusé |
| J'écris chez un autre, ou je le supprime | ⛔ refusé |
| Je liste la collection d'un autre | ⛔ refusé |
| Non connecté, je lis ou j'écris quoi que ce soit | ⛔ refusé |
| Un uid qui ressemble au mien (`moi2` vs `moi`) | ⛔ refusé |
| Tout ce qui est hors de `users/{uid}` | ⛔ refusé |
| Toute la sous-arborescence de mon espace | ✅ autorisée |

**Une correction en cours de route** : mon premier test supposait que `users/{moi}` — le document *parent* — était interdit. L'émulateur a dit l'inverse, et il a raison : le joker `{document=**}` couvre zéro segment ou plus, donc le parent entre dans la règle. Ce document est le mien, il doit m'être accessible. C'est le test qui était faux, pas les règles.

Les tests de règles ne font **pas** partie de `npm test` (qui doit rester instantané et hors ligne) : ils ont leur propre commande et leur propre config.


---

## 11. Montée `firebase` v10 → v12 (en attente de validation)

**Pourquoi.** Les 10 vulnérabilités de production venaient toutes de la chaîne `firebase@10` → `undici`. Après montée : **0 vulnérabilité** en dépendances de production.

**Pourquoi c'était peu risqué, finalement.** L'app n'utilise que 11 fonctions du SDK, toutes stables entre v10 et v12 — et surtout, elle emploie déjà l'API **moderne** de cache (`persistentLocalCache`), qui était le vrai piège des migrations récentes (`enableIndexedDbPersistence`, supprimée, n'est utilisée nulle part).

**Ce qui est vérifié :**

| Vérification | Résultat |
|---|---|
| `npm ci` + 507 tests unitaires + build | ✅ |
| **Le chemin de données de l'app** contre un vrai Firestore (émulateur, SDK v12) | ✅ 3 tests : écriture/relecture, **écriture partielle qui ne détruit pas le reste**, temps réel `onSnapshot` |
| Les 9 tests de règles, rejoués avec le nouveau SDK | ✅ |
| Démarrage de l'app, écran de connexion, chargement des modules `firebase/app` et `firebase/firestore` | ✅ |
| Vulnérabilités de production | ✅ 10 → **0** |

**Ce qui NE PEUT PAS être vérifié ici :** la **connexion Google réelle** (`signInWithPopup`) et la synchronisation d'un compte authentifié. Cela demande un compte Google, auquel je n'ai pas accès — et c'est précisément le chemin le plus sensible de cette montée de version.

**Validé en production le 15/08/2026** : connexion Google, affichage des données et synchronisation vérifiés par l'utilisateur sur l'app déployée (bundle `index-iu8kvi9y.js`, chunk `firebase-DLRD9ay_.js`). La seule zone que les tests ne pouvaient pas couvrir est donc confirmée bonne.

**Reste non éprouvé** : la synchronisation temps réel **entre deux appareils ouverts simultanément**. Elle est testée contre l'émulateur (`onSnapshot`), jamais en conditions réelles.


---

## 12. Tests de composants — premier lot

**25 tests** sur les composants qui décident ce qui part en base et combien un compte est débité. Tous montés avec React Testing Library, sans Firebase : ces composants reçoivent tout par props, ce qui les rend testables tels quels.

| Composant | Ce qui est vérifié |
|---|---|
| `PurchaseForm` (8) | Prix pré-rempli au cours du jour (U-01) et **pas** à l'édition · l'achat transmis avec le bon compte à débiter · un montant ou un prix nul est refusé · frais saisis en euros convertis en part du brut · vente et cadeau (un cadeau ne débite aucun compte) |
| `CoursCard` (3) | Valeur et performance quand le cours est connu · **« — » et non « 0 € · −100 % » quand il est inconnu** (garde-fou B-06) · nom accessible du champ |
| `HeroPatrimoine` (3) | Structure disponible/investi · **un compte à découvert reste visible avec son signe** (B-01) · le bloc ne disparaît pas quand tout le cash est négatif (B-02) |
| `DepensesCard` (2) | Résumé du mois · aucun `NaN` quand rien n'est renseigné |
| `QuickUpdateModal` (5) | Soldes pré-remplis · **un nom accessible par compte** · écart de patrimoine affiché avant validation · alerte sur un livret qui monte sans que son compte lié baisse |
| `TransferModal` (4) | Virement transmis · montant nul refusé · découvert montré mais **pas bloqué** · **invariant : la somme des comptes ne bouge pas** |

**Deux défauts trouvés par ces tests, corrigés à la source :**

1. **Le champ « Frais » n'avait aucun nom accessible** — c'est le seul champ hors `<Field>` de l'app. Un lecteur d'écran annonçait « champ de saisie », sans plus. `aria-label` ajouté, qui dit aussi l'unité en cours (% ou €).
2. **Le champ de cours et les champs de la « Màj rapide » non plus** : leur intitulé est affiché à côté, mais rien ne le **relie** au champ. Sur la Màj rapide, un lecteur d'écran annonçait trois « champ de saisie » d'affilée, sans dire de quel compte il s'agissait. Corrigé (`aria-label={`Solde de ${c.nom}`}`).

Ces tests-là auraient été impossibles à écrire sans ces noms : l'accessibilité et la testabilité sont le même problème vu de deux côtés.

**Un défaut de rendu corrigé au passage** (avertissement `react-hooks/static-components`) : `StatementImportModal` définissait le composant `Detail` **à l'intérieur de son rendu**. Pour React, c'est un **type nouveau à chaque frappe** : il démonte et remonte tout le sous-arbre — état perdu, focus perdu, DOM refait pour rien. Le composant est maintenant défini au niveau du module et reçoit ce dont il a besoin par props.


---

## 13. JSDoc vérifié sur la logique métier

**Ce n'est pas de la décoration.** Les annotations sont contrôlées par TypeScript en mode `checkJs` (`npm run types`) : une doc fausse devient une erreur, pas un commentaire poli.

**Premier passage : 45 erreurs.** Trois familles, dont deux réelles :

| Famille | Verdict |
|---|---|
| **Documentation qui ment** | `construirePlan` utilise `coeur` et `allocPerso` — **aucun des deux n'était documenté**. `computeMisesDeCote` utilise `data` et `profil` : idem. Quelqu'un lisant la doc pour appeler ces fonctions se serait trompé |
| **JSDoc invalide, ignorée en silence** | `bilanDuMois` déclarait `@param {Array} e.depenses` **sans jamais déclarer `e`** (TS8032). Le bloc entier était donc ignoré par les éditeurs — il décrivait sans rien documenter |
| Paramètres déstructurés sans doc | 31 cas : le vérificateur ne pouvait rien savoir des entrées des formules financières |

**Après correction : 10 erreurs restantes**, toutes des artefacts d'inférence sur du JS parfaitement légitime — un tableau `[[regex, valeur], …]` est élargi en `RegExp | boolean`, donc `re.exec()` est signalé alors qu'à l'exécution `re` est toujours une regex. J'ai vérifié les deux cas de `statementParser` un par un : ce ne sont pas des bugs.

**Décision : `npm run types` est un OUTIL, pas une barrière.** Il n'est volontairement pas branché sur `npm run check`. Une barrière qui crie au loup pousse à contorsionner le code pour satisfaire le vérificateur — exactement ce qu'on cherche à éviter dans un module de calculs financiers où la lisibilité prime.
