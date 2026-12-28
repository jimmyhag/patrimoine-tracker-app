# Patrimoine Tracker

A personal wealth-tracking web app (React PWA on Firebase): accounts and cash, freely
added investments (any stock, ETF or crypto), monthly expenses, money set aside for
bills and projects, a trading log, a monthly history, goals and a target allocation.
Its owner uses it daily on a phone; it must never show a wrong figure, never lose the
user's data, and never let personal data (bank statements, account numbers) into the
repository.

Identifiers mix French domain words with English technical words, as the existing code
does (`computeGlobal`, `etatTrading`, `totalAllocable`); new code follows its
neighbours. Comments explain *why*, in French. All user-facing text is in French.

This file is the single source of project rules for every contributor, human or AI
assistant. `CLAUDE.md` and `GEMINI.md` only import it: edit this file, not them.

## Getting started

- Node 22 (`.nvmrc`, also used by every workflow: the Firebase CLI requires it since v16), npm with `package-lock.json`, and
  [`just`](https://github.com/casey/just) (`brew install just` on macOS,
  `apt-get install just` on Ubuntu/Debian — a fresh cloud container needs both
  `apt-get install -y just` and `npm ci`).
- `npm ci`, then `just dev` serves the app at http://localhost:5173. No secret is
  needed: `http://localhost:5173/?demo=1` runs on in-memory example data with a fake
  user (`?demo=vide` for an empty account), without any Firebase call. The Firebase web
  config in `src/firebase.js` is public by design; real data needs a Google login.
- `npm run test:rules` checks `firestore.rules` against the Firestore emulator (needs
  Java and `firebase-tools`); it is not part of `just check`.

## Contributing workflow

- Never push to the default branch. Work on a branch and open a pull request: CI runs
  `just check`.
- Merge only when CI is green. Merging on `main` deploys to production: Firebase
  Hosting and the Firestore rules (`.github/workflows/firebase-deploy.yml`).
- The rules below are enforced by the gates (lint, tests, dead code and boundaries)
  wherever a tool can enforce them. When one of them blocks you, fix the code. Do not
  relax the configuration of a gate, and do not skip, delete or weaken a test to make
  a change pass; if a rule is truly wrong, say so in the pull request and change it
  in a dedicated commit.
- What tooling cannot check is still mandatory: the business invariants and the
  conventions described here.
- One pull request per coherent change, with what was verified and what was not.
- A request is specified before it is built: the sparring partner (`.agents/README.md`)
  challenges it with an owner and leaves a spec in `docs/specs/` (starting with
  `**Statut : 🟡 Prêt pour le dev**`). The implementation turns each scenario into a
  test with the same title, in French, as the existing suites are written. When all
  tests pass and the implementation is complete, the developer (human or AI) updates
  the spec file to `**Statut : 🟢 Implémenté**`.

## Commands

`just check` is the gate: it must pass locally and in CI before every commit.
`just preflight` is the fast subset for the edit loop: run it after every change,
`check` before the commit.

| Command          | Purpose                                                                 |
| ---------------- | ----------------------------------------------------------------------- |
| `just dev`       | Vite dev server, http://localhost:5173 (`?demo=1` for the demo data)    |
| `just test`      | Vitest once; `just test <path>` runs the matching files                 |
| `just typecheck` | `tsc` over `src/utils` through JSDoc (`jsconfig.json`). Advisory only: by the owner's documented decision it is in neither `preflight` nor `check` |
| `just lint`      | ESLint, warnings fail; layer boundaries (`no-restricted-imports`)       |
| `just deadcode`  | knip: unused files, exports and dependencies (`functions/` is its own workspace) |
| `just preflight` | lint + test + deadcode: the edit-loop gate (~30 s warm)                 |
| `just check`     | preflight + `vite build`: the commit gate                               |

## Business invariants (non-negotiable)

To be written after the first sparring session. One numbered sentence per invariant,
each one something a test or the inspector can check.

## Architecture

Four layers in `src/`, each importing only downwards; the lint enforces the table
(`eslint.config.js`, "Frontières entre couches"). Everything that computes a figure
lives in the domain layer as pure, tested functions: a component displays, it does not
calculate.

| Layer   | Folders                                              | May import                                   |
| ------- | ---------------------------------------------------- | -------------------------------------------- |
| domain  | `src/utils/`                                         | `src/utils/` only — no React, no Firebase    |
| adapter | `src/services/`, `src/firebase.js`                   | domain, the Firebase SDK, pdf.js             |
| state   | `src/hooks/`, `src/contexts/`                        | adapter, domain, React                       |
| ui      | `src/components/`, `src/pages/`, `src/App.jsx`, `src/main.jsx` | everything                         |

Outside `src/`: `scripts/` (Node scripts run by hand or by GitHub Actions) and
`functions/` (the `quote` Cloud Function, a price proxy with its own `package.json`)
have their own dependencies and import nothing from `src/`.

### Ports and adapters

The direction for new code; the existing code is brought to it spec by spec.

- Every external service (an API, a database, a model, a clock, the file system) goes
  through a contract written with domain types only. Today: Firestore and Auth are
  reached only from `src/services/firestore.js`, `src/contexts/DataContext.jsx` and
  `src/contexts/AuthContext.jsx`; prices from `src/services/prices.js`.
- Every contract has at least two adapters: a real one and a fake one. The fake is
  deterministic: injected clock, injected latency, recorded calls. Today Firestore has
  one, `src/services/firestoreFaux.js` (it also plays another device writing, a lost
  commit response, a delayed or silent network and the offline mode), injected into
  `DataProvider` by the tests; the shared suite `src/services/firestore.contrat.js`
  runs against it in `just check` and against the real adapter on the emulator
  (`npm run test:rules`); the demo mode
  (`isDemoMode()`, `src/utils/demoData.js`) stands in for Auth and keeps the app on
  local state; the domain functions take `today` as a parameter where the date matters.
- A single composition root chooses the adapters (from an environment variable) and
  injects them. Nothing else imports an adapter.
- Contract tests: one shared suite run against every adapter of a contract.
- Operations never throw for expected failures: they return a typed result with a
  typed error.
- No dead code: an export appears with its first consumer (knip enforces it).

### Layout

```
src/
  main.jsx             entry: React root, service worker registration
  App.jsx              routing between pages, onboarding, bottom navigation
  firebase.js          Firebase init (public web config)
  utils/               domain: calculations, plan, advisor, statements, trading, the named list operations (operations.js)… pure and tested
  services/            adapters: firestore.js (the user's single document) and its fake firestoreFaux.js, prices.js, pdfStatement.js, rapports.js
  hooks/               state: one hook per section of the document (accounts, investments, history…)
  contexts/            Auth, Data (the live document), Theme, Toast
  components/          ui/ (Card, Modal, charts, hero…), layout/, invest/, comptes/, depenses/, help/
  pages/               one file per screen: Dashboard, Accounts, Invest, Depenses, Savings, History, Goals, Settings, Trading
public/                manifest, icons, sw.js (template versioned at build by vite.config.js)
functions/             Cloud Function `quote` (price proxy), own package.json
scripts/               Node scripts: prices, savings rates, reports, users (run by GitHub Actions)
docs/                  audits and the user guide
.agents/               the roles AI assistants play and the skills they load (README.md)
docs/specs/            one spec per request, written by the sparring partner
docs/harness/          what each full round of the harness taught, with the agents' reports
```

Do not create empty folders: a folder appears with its first file.

## Working rules

- Versions are resolved with the registry at install time (`npm view <pkg> version`),
  never from memory.
- Read the official documentation of a tool before configuring it. Report any
  incompatibility instead of working around it.
- Never say "it works" without having run it.
- No secret in the repository, ever. Service accounts live only in GitHub Actions
  secrets; the Firebase web config is public. No personal data either: bank statements
  and exports stay out of the repository, and test fixtures are anonymised (card
  `X0000`, names like `JIMMY EXEMPLE`).
- Money is displayed in French format (`1 234,56 €`, non-breaking spaces are
  deliberate in strings and regexes), and every figure shown comes from `src/utils/`.
- The user's document is changed in three ways only (`src/contexts/DataContext.jsx`). A
  list (expenses, accounts, projects, history…) is changed only through `modifier(nom,
  args)`: a named, pure operation in `src/utils/operations.js`, written by transaction
  and recorded once in `operationsAppliquees`. `patch` writes simple fields only and
  refuses any array. `save` is kept for wholesale replacement (import, reset). Two
  devices on one account are the everyday case (`docs/specs/synchro-multi-appareils.md`).

## Out of scope

To be dictated by the owner, once the first specs have shown what the project keeps
refusing to build.
