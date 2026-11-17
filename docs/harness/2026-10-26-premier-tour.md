# Premier tour du harnais — 2026-10-26

Spec : `docs/specs/projets-date-cible.md`. Propriétaire : Jimmy. Assistant : Claude Code
(session cloud, conteneur Ubuntu 24.04, Node 22, `just` 1.21 via apt).

## Temps passé (à la louche)

| Étape | Durée | Notes |
| ----- | ----- | ----- |
| Installation (`/harness-setup`) | ~1 h 40 | Inventaire 15 min ; une porte par commit ; chaque porte vue échouer une fois |
| PR du harnais → merge | ~10 min | CI verte au premier passage (1 min 44) |
| Sparring | ~25 min | 2 questions de calibrage, 2 tours de 5 et 7 questions, spec écrite d'un bloc |
| PR de la spec → merge | ~5 min | |
| Développeur, tour 1 | 15 min 30 | 56 appels d'outils, 137 k jetons ; 15 scénarios, 15 tests |
| Inspecteur | 5 min 30 | 20 appels d'outils, 69 k jetons ; 6 constats conseillés |
| Décisions + spec amendée | ~5 min | Propriétaire délégué |
| Développeur, tour 2 | 3 min 30 | 1 scénario, 1 suppression |
| Captures (vérification `ui`) | ~5 min | Faites par le coordinateur, pas par le développeur (voir écarts) |
| PR de la fonctionnalité → merge | ~5 min | CI verte (1 min 46) |

## Ce que le tour a appris

### Ce qui a tenu

1. **Sparring** : calibrage d'abord (deux questions ouvertes, « toi tu proposerais quoi ? »
   a révélé le niveau `discovered` sur l'arbitrage), puis deux tours numérotés avec une
   réponse recommandée et « oui » qui l'accepte, puis la spec au format, statut 🟡. Le
   propriétaire a répondu « Ok parfait » puis « Je te fais confiance vas-y » : les tours
   étaient assez courts pour être lus.
2. **Développeur** : a refusé de travailler sans spec (voir écart 1 pour la suite), a écrit
   chaque test avant le code et l'a vu rouge « pour la bonne raison », a passé `just
   preflight` à chaque pas et `just check` avant le commit, a rendu les cinq sections.
   Ses écarts et questions étaient précis et utiles : les quatre décisions Q13–Q16 en
   viennent.
3. **Inspecteur** : dépôt intact (lecture seule, `npx vitest run` et `npx eslint` sur le
   diff seulement) ; chaque constat avec fichier et ligne ; couverture scénario → test
   complète ; a su dire « je ne suis pas sûr que la règle s'applique » (typographie) au
   lieu d'inventer une règle. Son constat n° 1 (les flèches ↑↓ devenues mensongères) était
   une vraie régression d'usage que ni la spec ni le développeur n'avaient vue.
4. **Les portes** : `just check` a tourné quatre fois en CI (harnais, spec, fonctionnalité,
   main) et n'a jamais menti ; 25 s en local pour `preflight`, ~40 s pour `check`.

### Les écarts (la partie utile)

1. **Le worktree du développeur est coupé depuis `main`, pas depuis la session.** La spec
   venait d'être fusionnée (#3) mais le worktree est parti de `main` *avant* le merge :
   le développeur n'avait pas la spec. De lui-même, il l'a **cherry-pickée** depuis la
   branche de spec — une initiative hors rôle (il ne doit pas toucher `docs/specs/` ni
   choisir son point de départ). Sur consigne du coordinateur il a tout annulé
   (`git reset --hard`) et fait `git merge --ff-only origin/main`. Leçon : **fusionner la
   spec sur `main`, mettre à jour la copie locale de `main`, et seulement ensuite lancer le
   développeur** ; ou dire dans le brief le commit de départ attendu.
2. **« Aucun navigateur dans ce conteneur »** : faux. Chromium est à
   `/opt/pw-browsers/chromium-1194/chrome-linux/chrome` et Playwright est installé. Le
   développeur (puis l'inspecteur) ont déclaré la vérification `ui` « non vérifiable » ;
   le coordinateur l'a faite à leur place (quatre captures à 390 px, textes relus mot pour
   mot contre le contrat). Leçon : la colonne « Extra verification » de
   `.agents/skills/index.md` doit **nommer le binaire et la commande**, pas seulement le
   geste ; corrigé dans le commit qui accompagne ce document.
3. **La spec ne définissait pas tous les cas** : `retardMois` sans budget (🐢 + matelas
   incomplet), le libellé au-dessus des deux boutons, l'ordre des alertes de l'accueil, les
   flèches ↑↓ sur un projet daté. Le développeur a tranché proprement et l'a dit dans
   « Écarts » ; l'inspecteur l'a relevé ; le propriétaire délégué a amendé la spec sur la
   branche (commit dédié, statut repassé à 🟡 puis 🟢). Le circuit a absorbé ça en un tour
   de 3 min 30. Leçon pour le sparring : demander systématiquement « et quand la mesure
   n'existe pas ? » et « qu'est-ce qui existe déjà sur cette ligne et que la nouvelle règle
   rend faux ? ».
4. **Titres de tests en français** : le kit dit « l'équivalent anglais du titre du
   scénario » ; ce dépôt a 867 tests en français. `AGENTS.md` et le rôle sparring ont été
   adaptés à l'installation : même titre, en français. Mise en correspondance scénario ↔
   test triviale pour l'inspecteur (grep du titre).
5. **`/sparring` n'était pas invocable comme skill** dans la session qui venait d'installer
   le harnais (la liste des skills est lue au démarrage). Le coordinateur a lu `SKILL.md`
   et l'a suivi à la main — ce que le kit prévoit (« ou simplement lire le SKILL.md »).
   Dans une session neuve, `/sparring` existera.
6. **Le kit lui-même** : (a) la liste de sortie de `harness-setup` demande que
   `grep -rn "TO DEFINE"` soit vide, mais sa propre prose contient ces mots ; le critère
   utile est `grep -rn "\[TO DEFINE"` (le marqueur avec son crochet). (b) Le bloc
   `[windows] set shell` du justfile exige just ≥ 1.31 ; avec le 1.21 des dépôts Ubuntu il
   casse le fichier entier — retiré ici. (c) Le modèle `AGENTS.template.md` dit « Code and
   identifiers are in English » ; ce dépôt mêle français métier et anglais technique, et
   `AGENTS.md` décrit cette réalité plutôt que la règle du modèle.
7. **Le propriétaire a délégué les décisions d'inspection** (« fais tout jusqu'à push sur
   main »). Le coordinateur a joué le propriétaire sur les six constats et l'a écrit dans
   la conversation et dans la PR. Ça a marché parce que les constats étaient conseillés ;
   un constat bloquant aurait mérité une vraie question.

### Ce qu'on garde pour le prochain tour

- Lancer le développeur depuis un `main` local à jour qui contient la spec.
- Faire la vérification `ui` avec la commande maintenant inscrite dans `skills/index.md`.
- Aucun skill métier n'est encore apparu (domaine, ui) : attendre le deuxième ou troisième
  tour avant d'en écrire un, comme le kit le dit.
- Le constat n° 6 de l'inspecteur reste ouvert : `formatEUR(plan.mensualiteImposee +
  plan.budgetMensuel)` dans `Dashboard.jsx` (addition préexistante dans un composant). À
  prendre dans une prochaine spec qui touche cette carte.

## Rapport du développeur, tour 1 (mot pour mot)

## Rapport — spec `docs/specs/projets-date-cible.md`

Préalable : la spec n'était pas sur ma branche (coupée avant la fusion #3). J'ai d'abord cherry-pické le commit de spec, puis, sur consigne du coordinateur, annulé ce cherry-pick (`git reset --hard 3434e72`) et fait `git fetch origin main` + `git merge --ff-only origin/main` : la branche repose sur `527e8db` (origin/main), spec identique à celle lue dans le checkout principal. Routage (`.agents/skills/index.md`) : types `domain` (src/utils) et `ui` (src/pages, src/components) ; aucune skill n'existe encore pour ces types.

### Fait

Quinze scénarios, un test chacun, titre identique à la spec.

Domaine — `src/utils/misesDeCote.test.js`, bloc `describe('Projets à date cible')` :
1. « Un projet daté ne prend jamais la priorité sur l'investissement »
2. « Un projet daté dit de combien de mois il est en retard »
3. « Un projet daté à l'heure n'affiche aucun retard »
4. « Le verdict nomme le plus petit rythme qui mettrait à l'heure »
5. « Quand aucun rythme ne suffit, le verdict le dit »
6. « Le rythme qui mettrait à l'heure tient compte du matelas qui se remplit »
7. « Les projets datés passent avant les projets sans date, par échéance »
8. « Une facture garde la priorité sur tout »

UI — `src/pages/Savings.test.jsx` :
9. « Le formulaire distingue une facture d'un projet sans parler de date »
10. « Un projet peut recevoir une date cible » (vérifie `ajouter` appelé avec `imposee: false` et la `dateCible`)
11. « La ligne d'un projet en retard affiche le retard et le rythme à adopter »
12. « La ligne d'un projet qu'aucun rythme ne rattrape le dit »

UI — `src/pages/Dashboard.test.jsx` :
13. « L'accueil signale un projet daté en retard, en orange » (classe `text-amber-500`)
14. « Une facture échue passe avant un projet en retard sur l'accueil »

UI — `src/components/help/PageHelp.test.jsx` :
15. « L'aide de page ne parle plus de date précise »

Code modifié :
- `src/utils/misesDeCote.js` : tri `trierSouples` (Q4, stable : datés par échéance puis ordre de liste) ; cascade extraite dans `repartirSouples(souples, budget, today)` pour être rejouée ; chaque ligne de `souples` porte `retardMois` (`ceil(moisRestants − moisAvantEcheance)` si en retard, sinon `0`) et `rythmePourEtreALHeure` (clé du premier rythme 🐢→⚖️→🔥 avec lequel la ligne n'est plus en retard, tout le reste égal — `partSansMatelas` si le matelas manque ; `null` si même 🔥 ne suffit ; `undefined` sinon). Commentaire d'en-tête réécrit (la « seule question » ne parle plus de date).
- `src/pages/Savings.jsx` : libellés des deux boutons, aide projet, champ « Je le veux pour… (optionnel) » avec son aide ; nouveau petit composant `VerdictDate` (lit `retardMois`/`rythmePourEtreALHeure`, ne calcule rien) affiché sur la ligne d'un projet en retard, y compris dans la branche « Aucun budget mensuel ».
- `src/pages/Dashboard.jsx` : la carte « Mises de côté » devient `export function MisesDeCoteCard({ plan, onNavigate })` dans le même fichier (comme les modales exportées d'`Accounts.jsx`), avec la branche orange après la facture échue.
- `src/components/help/PageHelp.jsx` : entrée « La seule question » réécrite, nouvelle entrée « La date d'un projet », entrée « Un projet à la fois » ajustée au tri Q4.
- `docs/specs/projets-date-cible.md` : seule la ligne de statut → `**Statut : 🟢 Implémenté**`.
- `AGENTS.md` : rien à mettre à jour, les lignes de layout décrivent toujours ce qui existe.

### Vérifié

- `npm ci` : OK.
- `npx vitest run src/utils/misesDeCote.test.js` avant implémentation : 6 des 8 nouveaux tests rouges pour la bonne raison (champs `undefined`, ordre `velo, japon, ski`) ; les scénarios 1 et 8 passaient déjà (comportement conservé, gardés en non-régression).
- Les 7 tests UI rouges avant implémentation (libellés absents, export `MisesDeCoteCard` absent, ancien texte d'aide).
- `just preflight` après l'étape domaine et après l'étape UI : vert (eslint `--max-warnings 0`, 52 fichiers / 882 tests, knip).
- `just check` : vert (preflight + `vite build`, ✓ built, sw.js écrit).
- Aucun fichier de porte touché (`eslint.config.js`, `knip.json`, `vite.config.js`, `justfile`, workflows) ; aucun test supprimé ou affaibli ; aucune dépendance ajoutée.

### Non vérifié

- La capture d'écran en mode démo à largeur téléphone (vérification `ui` de `skills/index.md`) : aucun navigateur ni pilote headless dans ce conteneur (ni chromium, ni firefox, ni playwright/puppeteer). À faire par un propriétaire : `just dev`, `/?demo=1`, pages « De côté » (formulaire ouvert ; ligne d'un projet daté en retard) et accueil (carte « Mises de côté »).
- Le rendu réel des trois lignes de verdict sur 320 px (deux `<br/>` sous « bouclé dans ~N mois ») — jugé lisible en lecture de code, pas vu à l'écran.

### Écarts

1. **Retard non mesurable** : la formule `ceil(moisRestants − moisAvantEcheance)` est indéfinie quand aucun budget n'arrive (`moisRestants` = `null`, cas 🐢 avec matelas incomplet — scénario 6). J'ai mis `retardMois: null` dans ce cas ; la ligne affiche alors « Aucun budget mensuel : ce projet n'avance pas pour l'instant. » puis la phrase de rythme seule ; l'accueil écrit « en retard sur ta date » sans nombre. Le scénario 6 exige aussi que ce projet soit `enRetard` : la condition est passée de `moisRest > dispo` à `moisRest == null || moisRest > dispo` (un projet daté sans aucun budget n'arrivera jamais à sa date). Les projets sans date ne sont pas concernés.
2. **Phrase « Pour tenir ta date : X €/mois nécessaires »** retirée de la ligne, remplacée par les deux phrases de verdict (Q7 / Q3 : le levier montré est le rythme, pas un montant à trouver). `effortRequis` reste calculé et testé dans le domaine ; rien d'autre ne l'affiche pour l'instant.
3. **Libellé au-dessus des deux boutons** : la spec ne le fixe pas ; j'ai mis « C'est quel genre d'argent ? » (aucune mention de date). Ordre des boutons conservé (projet à gauche, valeur par défaut ; facture à droite), la spec listant facture puis projet sans l'exiger à l'écran.
4. **Accueil, ordre des alertes** : facture échue (rouge) → projet daté en retard (orange) → prochaine échéance → prochain projet. La spec ne tranche que « échue avant projet » ; j'ai placé le projet en retard avant la « prochaine échéance » d'une facture à jour, puisque c'est ce qui presse.
5. **Carte « Mises de côté » extraite** en composant exporté `MisesDeCoteCard` dans `Dashboard.jsx` (même fichier, même JSX) : nécessaire pour tester Q8 sans monter tout l'accueil (recharts, historique, conseiller). Aucune logique ajoutée.
6. **Aide « Un projet à la fois »** ajustée (non demandée par un scénario) : elle décrivait un ordre que Q4 rend faux pour les projets datés.
7. Hors de mon périmètre mais constaté : le commentaire `coverage` de `vite.config.js` dit que « les composants React n'ont pas de tests », ce qui était déjà faux avant (Depenses.test.jsx) ; c'est une configuration de porte, je n'y ai pas touché.

### Questions

- **Flèches ↑↓ sur un projet daté** : elles réordonnent `projets[]`, mais l'affichage et la cascade suivent désormais le tri Q4 ; déplacer un projet daté n'a donc plus d'effet visible (il reste à sa place par échéance). Les masquer pour les projets datés, ou les laisser ? La spec ne le dit pas ; je n'ai rien changé.
- **Ordre des boutons du formulaire** (écart 3) : garder projet à gauche, ou suivre l'ordre d'énumération de la spec (facture d'abord) ?
- Valider les libellés que la spec laissait ouverts : « C'est quel genre d'argent ? » et, pour l'accueil sans mesure du retard, « en retard sur ta date ».

### Branche et commit

- Worktree : `.claude/worktrees/agent-a0830a2b595209429`, branche `worktree-agent-a0830a2b595209429`, basée sur `527e8db` (origin/main).
- Commit unique : `99e23fd` — « feat: projets à date cible — la date est une cible, jamais une priorité ». Rien poussé, aucune PR ouverte.

## Rapport de l'inspecteur (mot pour mot)

# Inspection — `origin/main...worktree-agent-a0830a2b595209429` (99e23fd) contre `docs/specs/projets-date-cible.md`

Routage : `domain` (`src/utils/misesDeCote.js`), `ui` (`src/pages/Savings.jsx`, `src/pages/Dashboard.jsx`, `src/components/help/PageHelp.jsx`), `harness` (statut de la spec). Aucun skill à charger. Fichiers lus dans le worktree.

Commandes exécutées (lecture seule, dans le worktree) : `npx vitest run` sur les 4 fichiers de test touchés → 4 fichiers, 35 tests verts ; `npx eslint --max-warnings 0` sur les 9 fichiers du diff → OK. `just deadcode` et `vite build` non lancés.

### 1. Verdict

**Conforme** — aucun constat ne casse une règle d'`AGENTS.md` ni un scénario de la spec. Le constat n° 1 mérite toutefois une décision du propriétaire avant la fusion : c'est une régression d'usage que la spec n'avait pas vue.

### 2. Constats

| # | Gravité | Fichier:ligne | Règle | Constat | Proposition |
|---|---------|---------------|-------|---------|-------------|
| 1 | conseillé | `src/pages/Savings.jsx:554-557` (et `src/utils/misesDeCote.js:104`) | Spec Q4 + axe accessibilité (« unavailable actions explained, not merely disabled ») | La page affiche `plan.lignes`, désormais triées « datés d'abord, par échéance » ; les flèches « Financer plus tôt / plus tard » (`deplacer`, qui permute deux voisins du tableau stocké) restent affichées et actives sur un projet daté : les presser change l'ordre stocké sans rien changer à l'écran (et `disabled={i === 0}` raisonne sur l'index affiché, plus sur l'index stocké). Idem pour un projet sans date dont le voisin stocké est daté. | Masquer les deux flèches quand `m.echeance` est renseigné (la date commande, pas la liste) et faire porter `deplacer` sur les seuls projets sans date ; ou, si le propriétaire préfère garder l'ordre manuel visible, trier seulement pour la cascade et rendre `lignes` dans l'ordre stocké. À trancher par le propriétaire, puis ajouter un scénario à la spec. |
| 2 | conseillé | `src/utils/misesDeCote.js:237` et `src/pages/Dashboard.jsx:532` | Spec, « Définitions pour le développeur » (`retardMois` : `ceil(…)` quand `enRetard`, « sinon 0 ») | L'implémentation introduit un troisième état `retardMois: null` (budget nul, 🐢 + matelas manquant) que la spec ne définit pas, et l'accueil affiche alors un libellé hors spec : « en retard sur ta date ». La ligne de « De côté » omet dans ce cas la phrase « En retard de N mois ». | Choix défendable (le retard n'a pas de mesure) mais la spec est passée à 🟢 : ajouter une ligne à la définition (« `null` quand aucun budget n'arrive ») et le libellé d'accueil correspondant dans « Libellés ». |
| 3 | conseillé | `src/pages/Savings.jsx:122` | Spec Q6 / « Libellés » ; procédure « ce que la spec n'a pas demandé » | Nouveau libellé visible « C'est quel genre d'argent ? » au-dessus des deux boutons : absent de la spec, qui ne fixe que les deux boutons et leurs aides. | Soit le retirer (les deux boutons se suffisent), soit l'ajouter aux « Libellés » de la spec pour que le propriétaire valide la formulation. |
| 4 | conseillé | `src/utils/misesDeCote.js:133` | Architecture, « Ports and adapters » (« No dead code ») — hors portée de knip (propriété, pas export) | `effortRequis` est toujours calculé et testé (`misesDeCote.test.js:180`) mais la phrase « Pour tenir ta date : X €/mois nécessaires » qui l'affichait a été retirée de `Savings.jsx` : plus aucun consommateur. | Supprimer `effortRequis` et son assertion dans un commit dédié, ou le garder avec un consommateur ; la spec disait « réutilise tel quel », à mettre à jour dans les deux cas. |
| 5 | conseillé | `src/pages/Savings.jsx:122, 174, 209` ; `src/components/help/PageHelp.jsx` (section « La date d'un projet ») | Axe « Wording » : typographie française (espace insécable avant `:` `?`) | Les nouvelles chaînes utilisent une espace simple avant `:` et `?` (« Une cible, pas une contrainte : … », « Aucun rythme ne suffit : … », « C'est quel genre d'argent ? »). Je ne suis pas sûr que la règle s'applique : `AGENTS.md` ne la fixe que pour les montants (« non-breaking spaces are deliberate in strings and regexes ») et l'existant de `src/pages` et `src/components` ne contient aucune insécable hors un test. | Si le propriétaire veut la typographie stricte, l'écrire dans `AGENTS.md` et l'appliquer à l'ensemble dans un commit dédié ; sinon rien à faire ici. |
| 6 | conseillé | `src/pages/Dashboard.jsx:508` | Architecture (« a component displays, it does not calculate ») | `formatEUR(plan.mensualiteImposee + plan.budgetMensuel)` : addition d'un chiffre affiché dans le composant. Préexistant (code déplacé à l'identique dans `MisesDeCoteCard`), mais la ligne est dans le diff. | Exposer un `mensualiteTotale` depuis `computeMisesDeCote` et l'afficher ; peut attendre un commit séparé. |

Rien à signaler sur : la part fixe (un projet daté ne reçoit jamais plus que `budgetDuRythme`), le rejeu de la cascade « tout le reste égal » (même `matelasOk`, même ordre `candidats`), l'absence d'écriture Firestore hors des adaptateurs, les fixtures (anonymes), la gestion du focus (formulaire inchangé, `Modal` réutilisé), `aria-pressed` sur les deux boutons, l'ordre d'affichage de l'accueil (rouge avant orange, comme Q8), le passage de la spec à 🟢 (prévu par « Contributing workflow »).

### 3. Couverture de la spec

15 scénarios, 15 tests du même titre (`misesDeCote.test.js` ×8, `Savings.test.jsx` ×4, `Dashboard.test.jsx` ×2, `PageHelp.test.jsx` ×1) ; aucun test sans scénario ; aucun test ignoré, supprimé ou affaibli (les 4 fichiers sont des ajouts purs). Les tests UI assertent le texte rendu et les appels du hook, pas l'implémentation ; seul `fireEvent.submit(document.getElementById('mdc-form'))` (`Savings.test.jsx:67`) s'appuie sur un identifiant interne — anodin.

### 4. Non vérifiable ici

- Rendu sur téléphone (`just dev`, `/?demo=1`, largeur 320-390 px) : le libellé long « C'est un projet, c'est moi qui décide » dans une grille à deux colonnes, et la ligne de projet avec deux phrases de verdict supplémentaires (`VerdictDate`, trois `<br />`).
- Ton des textes nouveaux non fixés par la spec : « C'est quel genre d'argent ? » (constat 3), la section d'aide « La date d'un projet » et la reformulation de « Un projet à la fois » dans `PageHelp.jsx`.
- Jugement du propriétaire sur l'ordre d'affichage de l'accueil : un projet en retard (orange) passe désormais avant « Prochaine échéance » d'une facture non échue ; la spec ne tranche que le cas de la facture échue.
- `just deadcode` et `vite build` (le gate complet `just check`) : non lancés ici ; le CI les exécutera.

## Décisions du propriétaire délégué sur les constats

1 → corrigé (Q13, scénario 16). 2 → spec amendée (définition « retard sans mesure », libellés). 3 → libellé validé (Q16). 4 → `effortRequis` supprimé (Q15). 5 → rien : aucune règle dans `AGENTS.md`, tout l'existant fait pareil. 6 → rien maintenant, noté ci-dessus.

## Rapport du développeur, tour 2 (mot pour mot)

## Rapport — second tour, spec `docs/specs/projets-date-cible.md` (amendée en 3fff477)

### Fait

- Nouveau scénario « Les flèches de réordonnancement disparaissent sur un projet daté » — test du même titre dans `src/pages/Savings.test.jsx` (bloc « Ligne d'un projet daté ») : la ligne « Japon » (datée) n'a ni « Financer plus tôt » ni « Financer plus tard », la ligne « Vélo » (sans date) a les deux. Écrit d'abord, vu rouge pour la bonne raison (les flèches existaient sur la ligne datée), puis vert.
- Q13, `src/pages/Savings.jsx` : les deux flèches ne s'affichent que si `!m.imposee && !m.echeance` ; leurs butées (`disabled`) se jugent sur `sansDate = souples.filter((m) => !m.echeance)` (`indexOf(m) === 0` / `=== sansDate.length - 1`), plus sur l'index affiché ; l'index `i` du `map` a disparu.
- Q13, `src/hooks/useMisesDeCote.js` : `deplacer` refuse une ligne datée, et permute deux projets **sans date** (`!p.imposee && !p.dateCible`) en sautant ceux qui ont une date entre eux ; rien d'autre ne bouge dans le document.
- Q15 : `effortRequis` retiré de `src/utils/misesDeCote.js` et son assertion de `src/utils/misesDeCote.test.js` (test « signale un projet en retard sur sa date souhaitée », qui garde `enRetard`). Plus aucune mention dans `src/`.
- Statut de la spec remis à `**Statut : 🟢 Implémenté**` (seule modification de la spec).

### Vérifié

- `npx vitest run src/pages/Savings.test.jsx` : 1 rouge avant implémentation (bouton trouvé sur la ligne datée) ; après : `Savings.test.jsx` + `misesDeCote.test.js` 33/33 verts.
- `just check` : vert (lint, tests, knip, `vite build` ✓ built).
- Aucun fichier de porte touché, aucun test supprimé ou affaibli hors l'assertion `effortRequis` que Q15 demande explicitement.

### Non vérifié

- Capture d'écran en mode démo à largeur téléphone (vérification `ui`) : toujours aucun navigateur dans ce conteneur. À voir : page « De côté » avec un projet daté et un projet sans date (flèches présentes uniquement sur le second).
- Le geste réel ↑↓ dans l'app (la permutation de `projets[]` entre deux projets sans date séparés par un projet daté) : couvert par lecture de code, pas par un test du hook — aucun test de hook n'existe pour `useMisesDeCote`, et la spec n'en demande pas.

### Écarts

- Aucun : les quatre décisions (Q13–Q16) sont appliquées telles qu'écrites ; Q14 et Q16 étaient déjà dans le code du premier tour.

### Questions

- Aucune.

### Branche et commit

- Nouveau commit `cf5011b` — « feat: projets à date cible — second tour après inspection (Q13, Q15) », au-dessus de `3fff477` (spec amendée) et `99e23fd` (premier tour, non amendé). Rien poussé, aucune PR.

## Vérification `ui` faite par le coordinateur

Branche du développeur servie par `npx vite --port 5199`, Playwright + Chromium
(`/opt/pw-browsers/chromium-1194/chrome-linux/chrome`), 390 × 844, `/?demo=1#projets` et
`/?demo=1#`. Textes relus mot pour mot contre le contrat : liste (Japon : « Reçoit 140 € ce
mois-ci · bouclé dans ~17 mois », « En retard de 10 mois sur ta date », « Aucun rythme ne
suffit : repousse la date ou note un versement »), formulaire (les deux boutons, « Je le
veux pour… (optionnel) » et son aide), carte de l'accueil (« ✈️ Voyage au Japon — en retard
de 10 mois sur ta date », orange), flèches (0 sur le Japon, 2 sur le MacBook).
