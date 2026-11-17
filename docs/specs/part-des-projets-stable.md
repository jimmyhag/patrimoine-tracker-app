# La part des projets ne tourne plus en boucle

**Statut : 🟢 Implémenté**

Session du 2026-10-27, avec Jimmy.

## Contexte

Spec précédente : `docs/specs/somme-a-placer-projets.md`. Dans `buildAdvice`
(`src/utils/advisor.js`), la ligne « Projets » de « Voici où mettre » vaut
`min(resteProjets, (aDeployer − versMatelas) × part)` : un pourcentage appliqué à un **stock**
(l'argent disponible), sans mémoire de ce qui a déjà été conseillé.

Constat du propriétaire, 2026-10-27 : il a versé sur son Livret A (livret des projets) les
~827 € conseillés. « Tu peux placer » a bien baissé à ~1 240 €, mais le Conseiller redonne
40 % de ce reste aux projets (~496 €), puis ~298 €, puis ~179 €… Suivre le conseil fait
tourner le partage en boucle : à la longue, presque tout irait aux projets.

Les placements n'ont pas ce défaut : leurs cibles portent sur le stock et le Conseiller ne
propose que le **déficit** (ce qui manque pour atteindre la cible). La décision est de
traiter les projets de la même manière.

Ce qui existe : `g.misesDeCote.souples` (projets non réglés, avec `montantActuel` et `reste`),
`g.misesDeCote.profil.part`, `versMatelas`, `manqueMatelas`, la règle « matelas d'abord »
(spec précédente, Q3 amendée), le plan mensuel (inchangé).

## Décisions

| #  | Question | Décision | Pourquoi |
| -- | -------- | -------- | -------- |
| Q1 | Que vise la part des projets dans une somme ponctuelle ? | Les projets doivent **détenir** `part` (le rythme : 🐢 20 %, ⚖️ 40 %, 🔥 60 %) de l'argent libre : ce qu'ils ont déjà mis de côté plus ce qui reste à placer après le matelas. Le Conseiller ne propose que **ce qui manque** pour y arriver, jamais plus que ce qui manque aux projets eux-mêmes. | Même logique que les cibles des placements : idempotente, suivre le conseil le fait taire. |
| Q2 | Quels projets comptent dans « déjà mis de côté » ? | Tous les projets souples non réglés, suivis par le livret ou financés ailleurs. Pas les factures. | Une facture est réservée à part, en entier. |
| Q3 | Une rentrée exceptionnelle quand les projets ont déjà beaucoup | Elle va surtout aux placements : si les projets détiennent déjà leur part, ils ne reçoivent rien de plus. Accepté par le propriétaire. | Contrepartie assumée de Q1 ; le plan mensuel continue de leur donner leur part chaque mois. |
| Q4 | Ce qui ne change pas | Le matelas d'abord ; rien aux projets tant que la somme ne le comble pas ; le plan mensuel ; la base des cibles des placements (sans l'argent qui part aux projets). | Hors du défaut constaté. |
| Q5 | Un projet au complet, pas encore réglé (inspection, constat 1) | Il **ne compte pas** dans `dejaProjets` : son argent va sortir à l'achat, comme une facture. | Sinon un projet en attente d'achat faisait taire la ligne pour tous les autres. |
| Q6 | Le sous-titre de la ligne Projets (inspection, constat 4) | Il dit ce que le montant vise, plus « (40 %) » seul : « sur ton {livret} · pour que tes projets aient {part} % de ton argent libre », suivi de « · ils ont déjà {X} » quand `dejaProjets > 0`. Sans livret : « à garder en cash ou sur un livret · pour que tes projets aient {part} % de ton argent libre[ · ils ont déjà {X}] — note-le ensuite dans De côté ». Remplace les libellés Q8, Q12 et Q13 de `somme-a-placer-projets` ; les deux tests de ces libellés suivent le nouveau texte. | « (40 %) » sous 620 € sur 2 000 € se lisait comme une erreur de calcul. |
| Q7 | Commentaires (inspection, constats 2 et 3) | L'en-tête de l'étape « 2 bis » de `advisor.js` et le commentaire de la ligne Projets dans `AdvisorModal.jsx` décrivent la cible sur un stock, plus « la même part que l'épargne du mois ». | Ils décrivaient l'ancienne règle. |

### Définitions pour le développeur

- `dejaProjets` : somme des `montantActuel` des projets souples non réglés et **pas au complet** (`!finance`) (Q2, Q5).
- L'action `projets` porte aussi `dejaProjets`, pour le sous-titre (Q6).
- `libre` : `aDeployer − versMatelas`.
- `cibleProjets` : `part × (dejaProjets + libre)` quand le matelas est comblé, sinon `0`.
- `versProjets` : `min(resteProjets, max(0, cibleProjets − dejaProjets))`, au centime, et `0`
  en dessous de 0,50 € (règle existante).

## Scénarios

# language: fr
Fonctionnalité: La part des projets ne tourne plus en boucle

  Scénario: Suivre le conseil des projets le fait taire
    Soit le matelas plein, le rythme ⚖️ Équilibré, un projet auquel il manque 3 500 €
    Et 2 066,89 € à placer, rien encore mis de côté pour le projet
    Quand le Conseiller répartit la somme
    Alors les projets reçoivent 826,76 €
    Quand on verse ces 826,76 € pour le projet et que 1 240,13 € restent à placer
    Alors le Conseiller ne propose plus rien aux projets
    Et les placements se partagent 1 240,13 €

  Scénario: Le premier conseil est le même qu'avant
    Soit le matelas plein, le rythme ⚖️ Équilibré, un projet auquel il manque 3 000 € et rien de mis de côté
    Et 2 000 € à placer
    Quand le Conseiller répartit la somme
    Alors les projets reçoivent 800 €

  Scénario: Des projets déjà en partie servis ne reçoivent que le complément
    Soit le matelas plein, le rythme ⚖️ Équilibré, 300 € déjà mis de côté pour un projet auquel il manque encore 3 000 €
    Et 2 000 € à placer
    Quand le Conseiller répartit la somme
    Alors les projets reçoivent 620 €

  Scénario: Des projets qui ont déjà leur part ne reçoivent rien
    Soit le matelas plein, le rythme ⚖️ Équilibré, 5 000 € déjà mis de côté pour un projet auquel il manque encore 1 000 €
    Et 2 000 € à placer
    Quand le Conseiller répartit la somme
    Alors aucune ligne « Projets » n'apparaît
    Et les placements se partagent 2 000 €

  Scénario: Le complément ne dépasse jamais ce qui manque aux projets
    Soit le matelas plein, le rythme 🔥 Agressif, 100 € déjà mis de côté pour un projet auquel il manque encore 200 €
    Et 2 000 € à placer
    Quand le Conseiller répartit la somme
    Alors les projets reçoivent 200 €

  Scénario: L'argent d'un projet financé ailleurs compte dans ce que les projets ont déjà
    Soit le matelas plein, le rythme ⚖️ Équilibré
    Et un projet financé ailleurs avec 800 € notés et un projet suivi auquel il manque 3 000 € sans rien de mis de côté
    Et 2 000 € à placer
    Quand le Conseiller répartit la somme
    Alors les projets reçoivent 320 €

  Scénario: Une facture ne compte pas dans ce que les projets ont déjà
    Soit le matelas plein, le rythme ⚖️ Équilibré, une facture de 900 € dont 900 € mis de côté
    Et un projet auquel il manque 3 000 € sans rien de mis de côté, et 2 000 € à placer
    Quand le Conseiller répartit la somme
    Alors les projets reçoivent 800 €

  Scénario: Un projet au complet en attente d'achat ne bloque pas les autres
    Soit le matelas plein, le rythme ⚖️ Équilibré, un projet de 5 000 € au complet pas encore réglé
    Et un projet auquel il manque 3 000 € sans rien de mis de côté, et 2 000 € à placer
    Quand le Conseiller répartit la somme
    Alors les projets reçoivent 800 €

  Scénario: Le sous-titre dit ce que vise le montant
    Soit le livret des projets « Livret A », le rythme ⚖️ Équilibré et une ligne Projets alors que les projets ont déjà 300 €
    Alors le sous-titre est « sur ton Livret A · pour que tes projets aient 40 % de ton argent libre · ils ont déjà 300 € »

  Scénario: Le sous-titre sans rien de mis de côté ni livret des projets
    Soit aucun livret des projets, le rythme ⚖️ Équilibré et une ligne Projets alors que les projets n'ont rien
    Alors le sous-titre est « à garder en cash ou sur un livret · pour que tes projets aient 40 % de ton argent libre — note-le ensuite dans De côté »

## Hors périmètre

- Le titre « Voici où mettre » et les autres lignes.
- Le plan mensuel, le bloc « D'où vient le montant à placer », le matelas.
- Toute mémoire des conseils passés : la règle se suffit à elle-même.

## Concepts travaillés

| Concept | Avant | Après |
| ------- | ----- | ----- |
| Règle idempotente (cible sur un stock) vs pourcentage d'un flux | | applied |
