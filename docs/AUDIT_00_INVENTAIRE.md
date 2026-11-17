# AUDIT 00 — Inventaire & cartographie

État au 14/08/2026, branche `audit/full-review`, base **`9e57c80`** (dernier commit de `origin/main`).
**Aucune modification de code n'a été faite à ce stade** : ce document décrit l'existant.

---

## 0. Écarts entre le cahier des charges et l'application réelle

Le cahier des charges décrit une version nettement antérieure. Les écarts commandent la suite :

| Cahier des charges | Réalité constatée |
|---|---|
| 7 onglets : Accueil, Comptes, **Bourse**, **Crypto**, Histo, Objectifs, Réglages | **8 pages** : 4 dans la barre (Accueil, Comptes, Invest, Historique) + 4 dans « Plus » (**Dépenses**, De côté, Objectifs, Réglages). Bourse et Crypto ont fusionné dans **Invest** ; Dépenses et De côté n'existaient pas |
| Logique métier à extraire dans `src/lib/` | Déjà extraite dans **`src/utils/`** — 18 modules purs, sans React ni Firebase |
| « Y a-t-il des tests ? » | **20 fichiers, 465 tests Vitest**, verts |
| Error Boundary à mettre en place | **Existe** (`components/ErrorBoundary.jsx`) |
| Aide contextuelle à ajouter | **Existe** (`components/help/PageHelp.jsx`) + 2 guides (`SetupWizard`, `FeatureTour`) + plan de démarrage (`PlanModal`/`PlanCard`) |
| « Plan_10k », capital trading, PRU ETH/BTC seuls | `trading` est un champ **hérité v1**, plus exposé. Les supports sont **libres** (n'importe quelle crypto/action/ETF) |
| Rappel de snapshot mensuel à vérifier | Snapshot **automatique et resynchronisé** (`useAutoSnapshot`) + badge sur l'onglet Historique |

**Conséquence** : les phases 4 (extraction en fonctions pures), 5 (mise en place de Vitest) et 6 (aide contextuelle) sont en grande partie déjà satisfaites. L'effort utile se concentre sur les phases 1 (bugs), 2 (incohérences) et 3 (ergonomie), plus l'outillage manquant (lint, couverture, émulateur).

---

## 1. Arborescence et rôle de chaque fichier

**Volume** : ~16 000 lignes applicatives + 4 514 lignes de tests.

| Dossier | Lignes | Rôle |
|---|---|---|
| `src/utils/` | 5 516 (+4 514 de tests) | **Toute la logique métier, pure et testée** |
| `src/components/` | 5 781 | UI : design system, modales, guides, import de relevés |
| `src/pages/` | 3 540 | Les 8 écrans |
| `src/hooks/` | 580 | Accès aux sections du document + cours |
| `src/services/` | 346 | Firestore, cours, extraction PDF |
| `src/contexts/` | 221 | Auth, Data, Thème, Toasts |
| `functions/` | 33 | Cloud Function `quote` (proxy Yahoo, contourne CORS) |

### Logique métier (`src/utils/`) — modules purs

| Module | L. | Rôle | Testé |
|---|---|---|---|
| `calculations.js` | ~890 | **Cœur** : comptes, achats/ventes/PRU/PnL, historique, rééquilibrage, cycle de paie, `computeGlobal` | ✅ 840 l. |
| `statementParser.js` | 773 | Lecture d'un relevé bancaire PDF (multi-banques, y c. étrangères) | ✅ 627 l. |
| `investmentPlan.js` | 644 | Plan de démarrage (profils, allocation cible, ETF PEA, projections) | ✅ 446 l. |
| `importPdfAchats.js` | 433 | Import d'achats depuis un PDF de courtier | ✅ 237 l. |
| `depensesMois.js` | 382 | **Dépenses du mois en cours** : ponctuelles + récurrentes, purge des mois clos | ✅ 455 l. |
| `advisor.js` | ~330 | Conseiller : plancher, cascade matelas → invest, cash dormant, DCA | ✅ 543 l. |
| `statementAggregate.js` | 293 | Analyse multi-relevés | ✅ 289 l. |
| `statementCategories.js` | 274 | Classement des opérations | ✅ 243 l. |
| `misesDeCote.js` | 244 | Factures + projets, réserve, « c'est payé ? » | ✅ 204 l. |
| `constants.js` | ~225 | Schéma v1, sections, couleurs, produits d'épargne | — |
| `importPurchases.js` | 215 | Import CSV/TSV | ✅ 115 l. |
| `format.js` | ~160 | **Seule source de formatage** (€, %, dates, quantités) | ✅ 27 l. |
| `historyRebuild.js` | 149 | Reconstitution de l'historique | ✅ 127 l. |
| `statementDiagnostic.js` | 144 | Diagnostic d'un relevé illisible | ✅ 101 l. |
| `onboarding.js` | 102 | Ce qui manque pour que l'app serve | ✅ 81 l. |
| `tourFeatures.js` | 103 | Contenu du tour des fonctions | — |
| `demoData.js` | 90 | Mode démo local (`?demo`), absent du bundle de prod | — |
| `rechercheAnnuaire.js` | 59 | Recherche dans l'annuaire de titres publié avec le site | ✅ 67 l. |
| `investSections.js` | 56 | Quels supports existent pour cet utilisateur | ✅ 58 l. |
| `dataTransfer.js` | 54 | Export/import JSON + `sanitizeImport` | ✅ 32 l. |
| `etfsPea.js` | 50 | **Source unique** des ETF éligibles PEA nommés par l'app | — |
| `exportCsv.js` | 49 | Export CSV du journal | ✅ 45 l. |
| `cryptoSymboles.js` | 39 | Logo/symbole réel d'une crypto | ✅ 30 l. |

### Écrans (`src/pages/`)

`Savings` (756) · `Accounts` (~744) · `Dashboard` (~500) · `Goals` (~457) · `Settings` (~395) · `Depenses` (318) · `Invest` (304) · `History` (243).

### Composants notables

`StatementImportModal` (856) · `PageHelp` (~700) · `SetupWizard` (608) · `PlanModal` (~500) · `ImportModal` (339) · `PurchaseForm` (296) · `AdvisorModal` (~290) · `InvestSectionView` (235) · `HeroPatrimoine` (149) · `PlanCard` (94) · `DepensesCard` (56). Design system : `Card`, `Modal`, `Form`, `Button`, `StatCard`, `ProgressBar`, `EmptyState`, `ConfirmDialog`, `Skeleton`, `Delta`, `SegmentedToggle`, `AllocationDonut`, `PatrimoineChart`.

---

## 2. Schéma des données Firestore

**Un seul document par utilisateur** : `users/{uid}/patrimoine/data`. Aucune sous-collection, aucune requête composite → aucun index requis.

> ⚠️ Ce schéma est celui **déclaré dans le code** (`utils/constants.js` → `DEFAULT_DATA`, et `utils/dataTransfer.js` → `sanitizeImport`). Les documents réels de production **n'ont pas été lus** : la règle n°1 impose la lecture seule et je n'ai pas accès au compte. Une divergence entre le code et un vieux document réel reste possible — premier point à vérifier ensemble.

| Champ | Type | Contenu | Introduit |
|---|---|---|---|
| `comptes[]` | array | `{ id, nom, banque, type: 'Courant'\|'Épargne'\|'Autre', produit?, solde, taux }` | v1 |
| `bourse` | objet | `{ items[], cours, coursAt?, ticker }` — section historique S&P 500 ; `coursAt` : heure ISO de la cotation du cours récupéré (absente pour un cours saisi à la main) | v1 |
| `cryptoEth` / `cryptoBtc` | objet | `{ items[], cours, coursAt? }` | v1 |
| `investissements[]` | array | Supports libres : `{ id, nom, type: 'crypto'\|'action'\|'etf', symbole?, ticker?, cours, coursAt?, items[] }` | v2 |
| `historique[]` | array | `{ id, date, liquidites, bourse, crypto, trading }` — une photo par mois | v1 |
| `depenses[]` | array | **Dépenses du mois en cours** : `{ id, date, montant, categorie: 'obligatoire'\|'plaisir', libelle }`. Le détail des mois clos est purgé (l'historique en porte le total) | v2 |
| `recurrentes[]` | array | Dépenses fixes déclarées une fois : `{ id, libelle, montant, jour, categorie, actif }` | v2 |
| `projets[]` | array | Mises de côté : `{ id, nom, emoji, montantCible, montantActuel, imposee, dateCible, payeLe?, montantPaye? }` | v2 |
| `provisions[]` | array | **Hérité** : `{ id, libelle, montant, mois }`. Lu, affiché dans la même liste, migré vers `projets[]` à la première modification | v2 |
| `objectifs` | objet | `patrimoineNet`, `fondsSecuriteMois`, `coutVieMensuel`, `revenuMensuel`, `primesAnnuelles` (lissées sur 12 mois), `budgetLoisirs`, `epargneMensuelle`, `jourPaie`, `bourse`, `crypto` (+ `cryptoEth`/`cryptoBtc`/`trading` hérités) | v1/v2 |
| `parametres` | objet | `devise`, `cibleEpargne`, `cibleBourse`, `cibleCrypto`, `margeCourantEuros`, `seuilAlerteCrypto`, `seuilRebalancement`, `profilProjets` (+ héritées) | v1/v2 |
| `reglesDepenses` | objet | Relevés : commerçant → catégorie corrigée | v2 |
| `tourEtapes` / `plan` / `theme` / `lastSync` | divers | Progression du tour, plan accepté, thème, horodatage | v1/v2 |

**Champs orphelins** (conservés volontairement — règle « schéma v1 immuable ») : `objectifs.trading`, `objectifs.cryptoEth/cryptoBtc`, `parametres.cibleTrading`, `parametres.cibleLiquidites` (le compte courant n'a plus de cible en %, son besoin se calcule), `parametres.margeCourantMois` (remplacée par `margeCourantEuros`, lue en repli), `parametres.sectionsMasquees`, `parametres.cibleCryptoEth/Btc/Autres`, `historique[].trading` (toujours 0).

**Écritures** : toutes partielles via `patch()` / `updateSection()` → `setDoc(merge)`. Seuls l'import et la réinitialisation réécrivent le document entier (`save()`).

**Règles de sécurité** (`firestore.rules`, déployées par le CI à chaque push sur `main`) :
```
match /users/{uid}/{document=**} → read, write si request.auth.uid == uid
match /{document=**}             → deny
```
Un utilisateur ne peut donc atteindre que son propre document. **Non vérifié dynamiquement** — aucun test contre l'émulateur.

---

## 3. Les écrans : ce qu'ils affichent et d'où vient chaque chiffre

Tous les chiffres proviennent de `computeGlobal(data)` sauf mention contraire.

| Écran | Ce qu'il affiche | Source |
|---|---|---|
| **Accueil** | Héro patrimoine net **en deux blocs (disponible / investi)** ; plan ; Conseiller ; dépenses du mois ; KPI ; courbe ; donut ; allocation vs cible ; rééquilibrage ; mises de côté | `HeroPatrimoine`, `buildAdvice(g)`, `bilanMois`, `liquidites`, `epargneSecurisee`, `misesDeCote.reserve`, `valBourse`, `valCrypto`, `epargneMoy6m`, `processHistory`, `allocationVisible`, `rebalancement` |
| **Comptes** | Total liquidités (+ part promise), épargne livrets, rendement, liste, virement entre comptes, màj rapide, import de relevé PDF | `aggregateAccounts`, `misesDeCote.reserve` |
| **Invest** | Sélecteur de supports, cours, 6 KPI, journal mensuel, tranches de prix | `aggregatePurchases`, `groupPurchasesByMonth`, `priceBuckets`, `cashImpact` |
| **Dépenses** | Dépenses du mois par nature (obligatoire / plaisir), récurrentes, reste à vivre | `bilanDuMois` (`depensesMois.js`) |
| **De côté** | Cumul mis de côté, budget mensuel, profil, liste, « c'est payé ? », réglés | `computeMisesDeCote` |
| **Historique** | Photos mensuelles, Δ vs mois précédent, **effort personnel vs effet marché** | `processHistory`, `splitSavings`, `monthlyInvestFlows` |
| **Objectifs** | Cibles bourse/crypto, projections, matelas, budgets, revenu + primes, jour de paie | `computeBudget`, `monthsToTarget`, `monthlyInvestRate`, `cyclePaie`, `revenuMoyen` |
| **Réglages** | Allocation cible, marge du compte courant **en euros**, seuils, devise, export/import/reset, guides | `parametres`, `pochePresente`, `allocation` |

---

## 4. Graphe de dépendance des calculs

```
patrimoineNet
├── liquidites ─────────── aggregateAccounts(comptes).totalSolde ← data.comptes[].solde
│   └── epargneSecurisee ─ comptes de type « Épargne »
│       └── liquiditesCourantes = liquidites − epargneSecurisee
├── valBourse ──────────── bourse.valeur + Σ supports non-crypto
│   └── aggregatePurchases(items, cours) → qte × cours   ← cours: Yahoo via CF `quote` / cours.json
└── valCrypto ──────────── eth.valeur + btc.valeur + Σ supports crypto
                            └── aggregatePurchases(items, cours) ← cours: Coinbase

allocation[4 poches] = { liquiditesCourantes, epargneSecurisee, valBourse, valCrypto }
   └── totalClasses = Σ des 4
   └── cible ← parametres.cible*  (0 si la poche n'existe pas : investSections.pochePresente)
        └── rebalancement ← rebalanceSuggestions(allocation, totalClasses, seuilRebalancement)

fondsCibleMontant = coutVieMensuel × fondsSecuriteMois
   └── moisCouverts = epargneSecurisee / coutVie   (livrets uniquement)

revenuMoyen = revenuMensuel + primesAnnuelles / 12
capaciteEpargne = revenuMoyen − coutVie − budgetLoisirs
   ├── bilanMois ← bilanDuMois(depenses, recurrentes, …)  → reste à vivre du mois
   ├── misesDeCote ← computeMisesDeCote(capacité, liquidités, épargne, matelas, profil)
   │     ├── reserveImposees = Σ montantCible des factures non réglées
   │     └── reserveSouples  = Σ montantActuel des projets
   └── budgetJusquaPaie = (coutVie + loisirs) × cyclePaie(jourPaie).part

buildAdvice(g)
   ├── plancher = fondsCibleMontant + besoin du compte courant (budgetJusquaPaie + margeCourantEuros)
   ├── disponible = liquidites − plancher − misesDeCote.reserve
   └── actions = cascade [matelas+livret fusionnés] → prorata des déficits de poche

epargneMoy6m ← avgSavings(processHistory(historique) hors mois courant)
   └── splitSavings(…, monthlyInvestFlows(sections)) → effort personnel vs effet marché
```

**Point structurel** : `computeGlobal` est appelé **10 fois** dans l'arbre React, dont **9 sans `useMemo`** → recalcul complet à chaque render, y compris à chaque rafraîchissement de cours (toutes les 60 s).

---

## 5. Dépendances npm

**Aucune dépendance inutilisée détectée.**

| Paquet | Installé | Dernière | Retard |
|---|---|---|---|
| `react` / `react-dom` | 18.3.1 | 19.2.8 | 1 majeure |
| `firebase` | 10.14.1 | 12.17.1 | 2 majeures |
| `vite` | 5.4.21 | 8.2.1 | 3 majeures |
| `tailwindcss` | 3.4.19 | 4.3.3 | 1 majeure |
| `recharts` | 2.15.4 | 3.10.1 | 1 majeure |
| `pdfjs-dist` | 4.10.38 | 6.2.108 | 2 majeures |
| `lucide-react` | 0.451.0 | 1.31.0 | 1 majeure |

**Vulnérabilités** : `npm audit` → **10 en production** (9 modérées, 1 haute), **12 avec les devDeps**. Toutes proviennent de `firebase@10` → `@firebase/functions` / `@firebase/storage` → **`undici`**. Correctif = montée de `firebase` en v12 (majeure). `@firebase/storage` n'est importé nulle part dans l'app mais reste embarqué par le paquet.

---

## 6. Outillage : ce qui existe, ce qui manque

| | État |
|---|---|
| Tests | ✅ Vitest, 20 fichiers, **465 tests**, verts. Couvrent toute la logique métier |
| Couverture | ❌ **Aucun outil installé** (`@vitest/coverage-v8` absent) — chiffrage impossible aujourd'hui |
| Tests de composants | ❌ Aucun (pas de React Testing Library) |
| Tests d'intégration Firestore | ❌ Aucun (pas d'émulateur configuré) |
| Tests E2E | ❌ Aucun |
| Lint | ❌ **Aucun ESLint**, aucun Prettier, aucun script `check` |
| Typage | ❌ JavaScript pur ; JSDoc partiel (`investmentPlan.js`) |
| CI | ✅ 3 workflows : déploiement Hosting + règles Firestore sur push `main` ; publication des cours et de l'annuaire (3×/jour ouvré) ; taux des livrets |
| Error Boundary | ✅ Global, message en français |
| Secrets | ✅ Aucun secret sensible en dur. La clé Firebase `apiKey` dans `src/firebase.js` est un identifiant **public** côté client (la sécurité vient des règles). `.env` ignorés par git |
| `console.log` / `debugger` | ✅ Aucun dans le code applicatif |
| Code splitting | ✅ Les 8 pages en `lazy()` |
| Mode démo | ✅ `?demo` / `?demo=vide`, gated par `import.meta.env.DEV` |

---

## 7. Vérifications déjà faites pendant la cartographie

- **Un seul endroit calcule le patrimoine** : `computeGlobal`. Les `reduce()` des écrans sont des totaux de formulaire, pas de la logique dupliquée. ✅ exigence Phase 2 tenue.
- **Graphe de modules acyclique** ; `format.js`, `etfsPea.js`, `rechercheAnnuaire.js` et `cryptoSymboles.js` sans aucune dépendance interne. ✅
- **Écritures Firestore partielles partout** (`patch`), sauf import/reset. ✅
- **Aucun listener non désabonné** : `subscribeUserData` et les `addEventListener` retournent leur nettoyage ; `toast` est stable (`useCallback`).
- **465 tests verts** sur cette base exacte (`npm ci` + `npx vitest run`, 14/08/2026).
