# 💎 Patrimoine Tracker

App web personnelle de suivi de patrimoine : comptes et liquidités, placements libres (n'importe quelle action, ETF ou crypto), dépenses du mois, argent mis de côté, historique mensuel, objectifs et allocation cible.

**Production :** https://patrimoine-tracker-app.firebaseapp.com/

## Stack

- React 18 + Vite (JavaScript)
- Tailwind CSS (dark mode par défaut)
- Recharts (graphiques) · lucide-react (icônes)
- Firebase : Auth (Google), Firestore (temps réel), Hosting
- PWA installable (manifest + service worker)

## Données

Document Firestore unique par utilisateur : `users/{uid}/patrimoine/data`.
Sections : `comptes`, `bourse`, `cryptoEth`, `cryptoBtc` (les 3 historiques du schéma v1),
`investissements` (supports ajoutés librement), `depenses` + `recurrentes` (mois en cours),
`projets` + `provisions` (mises de côté), `historique`, `objectifs`, `parametres`,
`reglesDepenses`, `tourEtapes`, `plan`, `theme`.
Le schéma complet, champ par champ, est décrit dans [docs/AUDIT_00_INVENTAIRE.md](docs/AUDIT_00_INVENTAIRE.md).
Synchronisation temps réel via `onSnapshot`, écriture `setDoc(merge: true)`.

Cours : Coinbase (ETH/BTC-EUR) + Yahoo Finance (actions et ETF) — en direct, via la Cloud
Function `quote` (`functions/`) et des proxys CORS publics interrogés en parallèle ; le
fichier `/cours.json` publié par le workflow `cours.yml`, demandé en même temps, sert de
repli et fournit le taux USD→EUR. Rafraîchis à chaque ouverture de l'app et à chaque retour
au premier plan, persistés dans Firestore avec l'heure de leur cotation (`coursAt`) ; un
cours plus ancien que celui connu n'est jamais écrit.

Le journal gère les **achats et les ventes** : une vente sort du stock au PRU du moment
(coût moyen) et alimente le PnL réalisé ; le PnL affiché = latent + réalisé.

L'historique mensuel se photographie tout seul : l'entrée du mois courant (badge
« en direct ») est créée à la première ouverture du mois puis resynchronisée après
chaque changement de données — en fin de mois elle contient donc les dernières
valeurs. Les mois passés sont figés (et éditables à la main). Les données sont
exportables **et réimportables** en JSON depuis Paramètres.

## Architecture

```
src/
  firebase.js            # init Firebase
  contexts/              # Auth, Data (doc temps réel), Theme, Toast
  services/              # firestore.js (CRUD doc), prices.js (cours + cache)
  hooks/                 # useAccounts, useInvestSection, useHistory, useGoals, useSettings, usePrices
  utils/
    calculations.js      # PRU, PnL, allocations, fonds de sécurité — fonctions pures
    format.js            # formatEUR, formatPct, dates fr-FR
    constants.js         # schéma par défaut, config sections, couleurs
  components/            # ui/ (Card, Modal, charts…), layout/, invest/
  pages/                 # Dashboard, Accounts, Invest, Depenses, Savings, History, Goals, Settings
```

**Règle d'or** : toute la logique métier vit dans `src/utils/`, en fonctions **pures** (sans
React ni Firebase) et **testées**. Un composant ne calcule rien — il affiche. C'est ce qui
permet de vérifier les formules financières sans monter l'interface.

## Développement

```bash
npm install
npm run dev        # http://localhost:5173
npm run test       # 507 tests Vitest
npm run lint       # ESLint (0 erreur attendue)
npm run coverage   # couverture de la logique métier
npm run types      # vérifie les annotations JSDoc de src/utils (outil, pas une barrière)
npm run check      # lint + tests + build — À PASSER AVANT TOUT PUSH
npm run build      # build production (sourcemaps activées)
npm run deploy     # build + déploiement hosting
npm run deploy:functions   # déploie la Cloud Function quote (plan Blaze requis)
```

**Mode démo** (dev uniquement) : `http://localhost:5173/?demo` ouvre l'app avec un jeu de
données d'exemple, sans Firebase ni connexion — c'est la façon de vérifier une modification
à l'écran. `?demo=vide` simule un compte tout neuf.

Aucune variable d'environnement n'est nécessaire : la configuration Firebase du client est
publique par nature (la sécurité vient des règles Firestore). `.env` et `.env.local` sont
ignorés par git si tu en ajoutes un jour.

ℹ️ La fonction `quote` est **optionnelle** (plan Blaze requis, non activé) : tant
qu'elle n'est pas déployée, l'app retombe automatiquement sur les proxys CORS
publics pour le cours de l'ETF — rien ne casse. Le code reste prêt dans
`functions/` si le plan change un jour.

## Multi-utilisateurs

L'app est multi-utilisateurs par construction : connexion Google, un document Firestore
isolé par compte (`users/{uid}/…`), guide de configuration au premier lancement.
Pour inviter quelqu'un : lui donner l'URL de prod, c'est tout.

Les règles Firestore (`firestore.rules`) sont **déployées automatiquement par le CI** à
chaque push sur `main` : chaque utilisateur ne lit et n'écrit que son propre document.
Le fichier du dépôt fait foi — ne jamais les élargir depuis la console.

Elles sont **prouvées par des tests** exécutés contre le moteur Firestore réel :

```bash
npm run test:rules   # démarre l'émulateur, exécute les 9 tests, l'arrête
```

Ces tests exigent **Java** (l'émulateur en dépend) : `JAVA_HOME` doit pointer sur un JRE 17+.
Ils vérifient qu'un utilisateur ne peut ni lire, ni écrire, ni lister, ni supprimer le
document d'un autre — et qu'un visiteur non connecté n'atteint rien du tout.

## Déploiement

`main` est la production. Un push sur `main` déclenche le workflow `firebase-deploy.yml`,
qui construit l'app, publie le hosting et déploie les règles Firestore. Deux autres
workflows tournent seuls : `cours.yml` (publication des cours et de l'annuaire de titres,
3×/jour ouvré) et `taux-livrets.yml`.

## Audit

Un audit complet a été mené en août 2026 — bugs, incohérences, ergonomie, outillage :
[docs/AUDIT_RAPPORT_FINAL.md](docs/AUDIT_RAPPORT_FINAL.md).

⚠️ Le projet Firebase `patrimoine-tracker-app` existe déjà (données réelles) — ne jamais créer
de nouveau projet ni toucher aux règles Firestore sans validation.
