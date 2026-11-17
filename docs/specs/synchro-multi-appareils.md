# Plusieurs appareils sur le même compte ne s'écrasent plus

**Statut : 🟢 Implémenté**

Session du 2026-10-30, avec Jimmy.

## Contexte

Constat du propriétaire : « parfois la synchro entre plusieurs appareils sur mon compte crée
des problèmes ». Cause trouvée dans le code :

- Les données tiennent dans un document Firestore unique. `patch` (`src/contexts/DataContext.jsx`)
  écrit `setDoc(…, { merge: true })` : les champs simples d'une section sont fusionnés champ par
  champ, mais **les listes sont remplacées en entier** (Firestore ne fusionne pas un tableau).
- 53 écritures, dans 17 fichiers, calculent ces listes depuis la copie **locale** de l'appareil :
  `comptes`, `projets`, `historique`, `investissements`, `provisions`, `depenses`, `recurrentes`,
  `recurrentesAppliquees`, et les listes imbriquées (`bourse.items`, `cryptoEth.items`,
  `cryptoBtc.items`, `trading.mouvements`, `trading.resultats`…).
- Deux appareils ouverts : celui qui n'a pas encore reçu le dernier changement de l'autre le
  **fait disparaître** à sa prochaine écriture. Le dernier qui écrit gagne, sans message.
- Écritures automatiques sur chaque appareil : `useRecurrentesAuto` (`src/hooks/useDepenses.js`)
  réécrit `comptes` et peut **débiter deux fois** une échéance si deux appareils s'ouvrent
  ensemble ; `useAutoSnapshot` (`src/hooks/useHistory.js`) réécrit `historique` sur chaque appareil.

Firestore est configuré avec un cache local persistant (`src/firebase.js`) : les écritures faites
hors ligne sont gardées et envoyées au retour du réseau.

À ne pas casser : le schéma du document (v1, aucune clé renommée ni supprimée : les listes
restent des listes) ; l'affichage immédiat d'une modification ; le mode hors ligne et le miroir
local (`src/utils/miroirLocal.js`) ; la session en lecture seule (`lectureSeule`) ; le
remplacement total (`save`, import et remise à zéro) ; le mode démo.

## Modèle final (2026-10-30, après cinq inspections)

**Cette section fait foi. Elle remplace Q4, Q13, Q16 à Q20, Q23, Q24, Q27 et Q28** ; le tableau
plus bas garde l'historique des décisions. Cause commune des cinq tours : le *repli* réécrivait
des listes entières depuis une copie locale ; tout mécanisme d'affichage greffé dessus ouvrait un
nouveau cas où une écriture confirmée était effacée ou ressuscitée sur le serveur.

- **M1 — Opérations nommées.** Chaque modification d'une liste est une opération nommée
  (`ajouterDepense`, `supprimerProjet`, …) : une fonction pure `(document, arguments) → partiel`,
  rangée dans `src/utils/` (registre), et des arguments sérialisables qui fixent tout ce qui doit
  l'être (identifiants, dates). Toutes restent idempotentes (Q10).
- **M2 — Transaction seulement.** Une opération ne s'écrit **que** par transaction sur la version
  à jour du serveur. Il n'existe plus aucune écriture de liste hors transaction (plus de repli,
  plus de `rev`, plus de liste « confirmées »). `save` (import, remise à zéro) et `patch` (champs
  simples) ne changent pas.
- **M3 — File persistante.** Toute opération entre d'abord dans une file enregistrée sur
  l'appareil (clé propre à l'utilisateur, à côté du miroir), puis part en transaction. Elle quitte
  la file quand sa transaction est confirmée. Hors ligne, sur un réseau qui ne répond pas, ou si
  l'app est fermée avant, elle reste dans la file et est rejouée **dans l'ordre** au retour du
  réseau (`online`), à la prochaine ouverture de l'app, et par nouvelles tentatives espacées.
- **M4 — Refus définitif.** Une opération refusée par le serveur (règles, erreur dans la
  fonction) quitte la file et l'écran, avec le message en français de Q21/Q26.
- **M5 — Affichage.** L'écran montre la dernière version reçue (serveur ou cache) avec les
  opérations **encore en file** réappliquées dans l'ordre. Une opération confirmée cesse d'être
  réappliquée à la première version reçue ensuite qui ne vient pas du cache, ou au bout de 30 s :
  au pire, un chiffre revient un instant à l'ancienne valeur avant de se corriger — c'est
  l'affichage seulement, jamais les données.
- **M6 — Déconnexion.** Se déconnecter vide la file de cet utilisateur et ne rejoue rien ; une
  transaction déjà partie et pas encore écrite est arrêtée (elle n'écrit rien).
- **M7 — Remise à zéro et import.** `save` vide la file : rien d'ancien n'est rejoué sur le nouveau document.
- **M8 — Une seule fois, quoi qu'il arrive entre-temps.** Le document tient un registre
  `operationsAppliquees` : les identifiants des 500 dernières opérations *de l'utilisateur*
  appliquées (M14) (ajout, aucune
  clé renommée ni supprimée). Dans la même transaction, une opération dont l'identifiant y est déjà
  n'écrit rien ; sinon elle s'applique et s'y inscrit. Une transaction relancée, abandonnée puis
  aboutie, ou rejouée après d'autres modifications (f∘g∘f) n'a donc jamais d'effet double.
- **M9 — Une seule transaction en vol par opération.** Un réveil (`online`, délai) attend la
  transaction déjà lancée au lieu d'en lancer une seconde. Après trois délais sans réponse de
  suite, elle est oubliée et une nouvelle part : la file ne reste jamais bloquée pour la session,
  et M8 (ou M14 pour une opération automatique) garantit que les deux n'ont qu'un effet.
- **M10 — Remise à zéro avec une transaction en vol.** `save` inscrit dans `operationsAppliquees`
  les identifiants des opérations envoyées et pas encore confirmées : une transaction tardive n'écrit rien.
  Le registre du nouveau document est l'union du registre du serveur (dernière version reçue), de
  celui du document fourni, et des identifiants de la file en mémoire **et** de la file enregistrée
  (relue avant d'être vidée : un autre onglet a pu y mettre les siennes, M13). Ce qui avait déjà
  été appliqué une fois ne revient pas sur le nouveau document.
- **M11 — Dates rejouées tard.** `dernierApplique` ne recule jamais (prélèvement et modification
  d'une récurrente gardent le plus grand des deux) ; une échéance n'est retenue que si
  `dernierApplique` est antérieur au mois visé. Une photo du mois rejouée après la fin de son mois
  n'écrit rien ; c'est la seule garde de la photo : une entrée d'historique datée d'un mois plus
  tard (saisie à la main) n'empêche pas la photo du mois en cours.
- **M12 — Contention.** Une opération refusée pour contention (`conflit`) reste en file ; seuls le
  refus des règles et l'erreur dans la fonction sont définitifs (M4).
- **M13 — Plusieurs onglets.** L'écriture de la file relit la file enregistrée et fusionne par
  identifiant au lieu de l'écraser.
- **M14 — Opérations automatiques.** Les opérations que l'app lance seule (`coursSupports`,
  `photoDuMois`, `prelevement`) ne s'inscrivent pas au registre : elles se protègent elles-mêmes
  (un cours plus ancien n'écrase jamais un plus récent, la photo remplace celle de son mois,
  `dernierApplique` ne recule pas) et n'ont donc jamais d'effet double. Sinon les cours d'un
  appareil resté ouvert rempliraient le registre en une heure et en chasseraient les opérations
  de l'utilisateur.
- **M15 — Une opération de l'utilisateur sans effet compte quand même.** Elle s'inscrit au
  registre (l'écriture ne touche que le registre) : rejouée plus tard, après qu'un autre appareil
  a changé les données, elle n'agit pas. Q6 reste vrai pour les opérations automatiques : sans
  effet, elles n'écrivent rien du tout.
- **M16 — Remise à zéro ou import refusé.** Si le serveur refuse `save`, rien n'est perdu : les
  transactions en vol ne sont plus arrêtées, la file d'avant est remise (en mémoire et sur
  l'appareil) et repart, l'écran revient à la dernière version du serveur, et le message en
  français de Q26 le dit.
- M8 à M10 complétés et M14 à M16 ajoutés après la huitième inspection.
- Restent valables : Q1–Q3, Q5–Q12 (Q12 devient M4), Q14, Q15, Q17, Q21, Q22, Q25, Q26, Q29.

## Décisions

| #  | Question | Décision | Pourquoi |
| -- | -------- | -------- | -------- |
| Q1 | Comment écrire une liste sans écraser l'autre appareil | Toute modification d'une liste s'exprime comme une **fonction** de l'état du document (`modifier(d => partiel)`), appliquée dans une **transaction Firestore** à la version à jour du serveur. Firestore rejoue la fonction si le document a changé entre-temps. | Chaque appareil ajoute, modifie ou retire **son** élément dans la liste la plus récente : rien ne disparaît. |
| Q2 | Le schéma | **Inchangé** : les listes restent des listes, dans le même ordre. | Pas de migration, exports et scripts intacts. |
| Q3 | L'affichage | La fonction s'applique **aussi tout de suite** à la copie locale (affichage et miroir), comme aujourd'hui ; l'écouteur Firestore remet ensuite la version du serveur. | Rien ne doit paraître plus lent. |
| Q4 | Hors ligne | La transaction échoue sans réseau : la fonction est alors appliquée à la copie locale et écrite comme aujourd'hui (fusion, gardée par le cache Firestore jusqu'au retour du réseau). C'est la seule situation où le dernier qui écrit gagne encore. | Garder le hors ligne ; une transaction ne peut pas attendre le réseau sans perdre la saisie à la fermeture de l'app. |
| Q5 | Prélèvement automatique des récurrentes | Il se fait dans une transaction qui relit `dernierApplique` sur le serveur : une échéance n'est **jamais débitée deux fois**, même si deux appareils s'ouvrent au même moment. | Débit en double constaté possible. |
| Q6 | Photo du mois | Elle se compare à la photo **du serveur**, dans une transaction : un appareil n'écrit que si sa photo diffère de celle déjà enregistrée. | Plus de va-et-vient entre deux appareils. |
| Q7 | Garde-fou | `patch` **refuse** tout tableau, à toute profondeur (erreur en développement et en test, écriture refusée et signalée en production) : une liste ne s'écrit que par `modifier`. Les champs simples gardent `patch`. | La règle tient d'elle-même pour toute écriture future, et les tests échouent si on l'oublie. |
| Q8 | Ce qui ne change pas | `save` (remplacement total : import, remise à zéro) ; la lecture seule ; le mode démo (état local seulement). | Hors du défaut. |
| Q10 | Toute fonction est rejouable sans effet double (inspection, constats 4, 6) | Chaque ajout est gardé par son identifiant (déjà présent sur le serveur → rien) ; un débit ou un crédit de compte se fait **dans la même fonction** que l'élément qui le porte, et seulement si l'élément est ajouté ou retiré à cet instant ; marquer payé vérifie `payeLe` sur le serveur. | Un commit arrivé dont la réponse se perd est rejoué par Firestore : sans garde, dépense, achat ou débit en double. |
| Q11 | Migration d'une provision héritée (constat 1, bloquant) | Elle lit la provision **sur le serveur** ; déjà migrée → elle modifie le projet existant, ou ne fait rien. | Sinon deux projets de même identifiant, argent compté deux fois. |
| Q12 | Échec de la transaction (constat 2, bloquant) | Sur un refus (règles, contention, erreur dans la fonction), l'écran et le miroir reviennent à la **dernière version du serveur**, et un toast le dit. | Un chiffre jamais enregistré ne doit pas rester affiché. |
| Q13 | Attente bornée et repli (constats 3, 5, bloquant) | La transaction a **5 s** pour aboutir ; passé ce délai, ou hors ligne (`navigator.onLine === false` ou erreur « client hors ligne »), le repli écrit la fonction appliquée à la copie locale **la plus récente au moment du repli** (pas celle d'avant la transaction). Une erreur `unavailable`/`deadline-exceeded` en ligne n'est plus un « hors ligne » : la transaction est retentée jusqu'au délai. Grâce à Q10, une transaction qui aboutit après le repli ne double rien. | Ne jamais perdre une saisie à la fermeture de l'app ; ne pas effacer l'écriture d'un autre appareil quand on n'est pas hors ligne. |
| Q14 | Réglages (constat 7) | Les appelants ne passent que les champs changés ; `saveSettings` fusionne avec `d.parametres`. | Sinon tout `parametres` repart d'une copie ancienne. |
| Q15 | Horloge (constat 8) | La date du jour est prise **hors** de la fonction et passée en `today`. | Un rejeu autour de minuit doit calculer la même chose. |
| Q16 | Affichage pendant une transaction (constat 9, question du développeur) | Les fonctions en attente sont **réappliquées sur chaque version reçue du serveur** jusqu'à la fin de leur transaction : l'ancien chiffre ne réapparaît pas, même un instant. | Sûr grâce à Q10. |
| Q17 | Tests du service (constats 10, 11) | Une suite de contrat commune tourne contre le faux (dans `just check`) et contre l'émulateur (`npm run test:rules`) ; la branche de production du garde-fou (toast, rien d'écrit) est testée. | `AGENTS.md`, « Ports and adapters ». |
| Q18 | Une fonction confirmée et le repli (re-inspection, constat 1, bloquant) | À sa confirmation, l'effet d'une fonction est intégré à la copie de base ; un repli ultérieur ne peut donc plus l'effacer. | Mesuré : une dépense confirmée disparaissait du serveur au repli suivant. |
| Q19 | Fermer l'app pendant l'attente (constat 2, bloquant) | Quand l'app passe en arrière-plan ou se ferme (`visibilitychange` → caché, `pagehide`), chaque fonction encore en attente part **immédiatement** par le repli (cache Firestore). | Une saisie ne doit jamais se perdre à la fermeture ; c'était garanti avant cette branche. |
| Q20 | Retirer une fonction confirmée de l'écran (constat 3) | Seulement quand une version reçue du serveur contient déjà son effet (la réappliquer ne change rien), ou au bout de 30 s. | Pas de retour à l'ancien chiffre, même un instant. |
| Q21 | Messages d'erreur (constat 4) | En français, selon le type d'erreur (refus des règles, conflit, erreur interne), jamais le message brut du SDK ; espace insécable avant « : ». | Tout texte visible est en français. |
| Q22 | Trace des virements (constat 5) | Le champ `virements` (20 derniers identifiants) est **accepté** sur les comptes ; c'est un ajout, aucune clé renommée ni supprimée. Modifier un compte par le formulaire **conserve** le `virements` du serveur. | Un virement n'a pas d'élément qui le porte ; sans trace, pas de rejeu sûr. |
| Q23 | Transaction qui aboutit après le repli (constat 7) | Le faux sait répondre après N ms ; un test vérifie une seule dépense et un seul débit dans ce cas. | Le cas existe en vrai et n'était pas testé. |
| Q24 | Quand oublier une fonction confirmée (dernière inspection, constats 1 à 3, bloquant ; remplace Q20) | Une fonction confirmée n'est réappliquée que sur les versions **locales** (venues du cache, `fromCache` / écritures en attente). La **première version venue du serveur** après sa confirmation fait foi : la fonction est oubliée, même si cette version a défait son effet depuis. Si la version reçue contient déjà son effet au moment de la confirmation, elle n'est pas gardée du tout. Plafond de 30 s conservé. Une remise à zéro ou un import (`save`) oublie toutes les fonctions confirmées. | Le serveur est la vérité : une suppression faite ailleurs, ou hors ligne ici, ne doit jamais être annulée par une ancienne fonction. |
| Q25 | Le formulaire d'un compte (constat 4) | Il n'envoie que les champs **modifiés** (comme Q14) ; un solde inchangé n'est jamais réécrit. | Sinon renommer un compte remettait son ancien solde et « créait » l'argent d'un virement fait ailleurs. |
| Q26 | Messages de `save` et `patch` (constat 5) | Même règle que Q21 : en français, jamais le message brut, espace insécable. | Cohérence. |
| Q27 | Savoir si une version contient une écriture (vérification finale, constat 2, bloquant ; **remplace Q20 et Q24**) | Le document porte un compteur `rev` (ajout, aucune clé renommée ni supprimée). Chaque transaction écrit `rev = d.rev + 1` et retient ce numéro ; chaque repli écrit `rev` par incrément atomique (`increment(1)`, valable hors ligne). Une fonction confirmée au numéro R est réappliquée sur toute version de `rev` < R (antérieure à son écriture), et oubliée dès qu'une version de `rev` ≥ R arrive (elle contient son écriture et tout ce qui a suivi, suppressions comprises). Plafond de 30 s conservé ; `save` oublie tout. | Une version du serveur peut être lue avant le commit et livrée après : seul un numéro dit de quel côté elle est. |
| Q28 | Une écriture plus récente sur les mêmes clés (constats 1, 3, bloquant) | Quand une écriture (transaction confirmée ou repli) touche une clé, les fonctions confirmées **avant elle** sur cette clé sont oubliées : la nouvelle écriture a été calculée sur une base qui contenait déjà leur effet (Q18). | Une suppression faite ici, hors ligne, ne doit pas être défaite par la dépense qu'elle supprime. |
| Q29 | Le formulaire d'un compte (constat 4 ; précise Q25) | Un champ **touché** par l'utilisateur est envoyé, même si sa valeur finale égale celle de l'ouverture ; un champ non touché n'est jamais envoyé. | « Ma banque dit 1 240 » doit être enregistré même si l'écran affichait déjà 1 240 et qu'un autre appareil l'a changé entre-temps. |
| Q9 | Faux pour les tests | Le service Firestore a un **faux** déterministe en mémoire, qui sait simuler une modification faite « par un autre appareil » entre la lecture et l'écriture, et le mode hors ligne. `DataProvider` reçoit le service par injection (le vrai par défaut). | `AGENTS.md`, « Ports and adapters » : tout service externe a un faux. |

### Définitions pour le développeur

- Service (`src/services/firestore.js`) : `modifierUserData(uid, fonction)` — transaction :
  lit le document, calcule `partiel = fonction(withDefaults(document))`, écrit
  `{ ...partiel, lastSync }` en fusion. Seule l'erreur « client hors ligne » est rendue
  `hors-ligne` ; `unavailable` et `deadline-exceeded` en ligne sont rendues `reseau` (Q13).
- `DataContext` expose `modifier(fonction)` à côté de `patch`, `save`, `updateSection`.
  `updateSection(cle, valeur)` disparaît ou devient `modifier` (une valeur calculée depuis la
  copie locale est précisément le défaut).
- La fonction est **pure** : elle ne lit que son argument, pas la copie du rendu ; elle peut
  être appelée plusieurs fois (rejeu de la transaction).
- Les 53 écritures existantes passent toutes par `modifier` dès qu'elles touchent une liste.

## Scénarios

# language: fr
Fonctionnalité: Plusieurs appareils sur le même compte

  Scénario: Deux appareils modifient deux comptes différents
    Soit un appareil qui n'a pas encore vu le solde du Livret A modifié par un autre appareil
    Quand il modifie le solde du compte courant
    Alors le document garde les deux nouveaux soldes

  Scénario: Deux appareils ajoutent chacun une dépense
    Soit un appareil qui n'a pas encore vu une dépense ajoutée par un autre appareil
    Quand il ajoute une dépense
    Alors le document contient les deux dépenses

  Scénario: Un appareil supprime un projet pendant que l'autre en modifie un autre
    Soit un appareil qui n'a pas encore vu la modification d'un projet faite par un autre appareil
    Quand il supprime un autre projet
    Alors le projet supprimé n'est plus là et la modification de l'autre est gardée

  Scénario: Un achat ajouté sur un appareil survit à un achat ajouté sur l'autre
    Soit un appareil qui n'a pas encore vu un achat d'ETF ajouté par un autre appareil
    Quand il ajoute un achat d'ETF
    Alors le journal de l'ETF contient les deux achats

  Scénario: Une échéance récurrente n'est débitée qu'une fois
    Soit deux appareils ouverts le jour d'une échéance de 31,96 €, avant que l'un ait vu l'écriture de l'autre
    Quand chacun applique les échéances dues
    Alors le compte n'est débité qu'une fois de 31,96 €
    Et l'échéance n'est journalisée qu'une fois

  Scénario: La photo du mois n'est écrite que si elle change
    Soit la photo du mois déjà enregistrée par un autre appareil avec les mêmes valeurs
    Quand un appareil veut photographier le mois
    Alors rien n'est écrit

  Scénario: La modification s'affiche tout de suite
    Soit un appareil en ligne
    Quand il modifie le solde d'un compte
    Alors le nouveau solde est affiché avant la réponse du serveur

  Scénario: Hors ligne, la modification est gardée sur l'appareil
    Soit un appareil hors ligne
    Quand il ajoute une dépense
    Alors la dépense est affichée, gardée dans la file de l'appareil, et envoyée au retour du réseau

  Scénario: Écrire une liste sans passer par une fonction est refusé
    Quand une écriture passe une liste à « patch »
    Alors elle est refusée

  Scénario: Un champ simple s'écrit toujours directement
    Quand une écriture passe le cours de l'ETF à « patch »
    Alors il est écrit, fusionné avec le reste de la section

  Scénario: Le remplacement total ne change pas
    Quand une sauvegarde complète est importée
    Alors le document est remplacé comme aujourd'hui

  Scénario: Un ajout rejoué n'est pas ajouté deux fois
    Soit une dépense de 12,50 € déjà enregistrée sur le serveur par une première tentative dont la réponse s'est perdue
    Quand la même modification est rejouée
    Alors la dépense n'apparaît qu'une fois et le compte n'est débité qu'une fois

  Scénario: Un paiement marqué sur deux appareils ne débite qu'une fois
    Soit un projet marqué payé sur un appareil, avec débit du compte
    Quand l'autre appareil, qui ne l'a pas encore vu, le marque payé aussi
    Alors le compte n'est débité qu'une fois

  Scénario: Une provision migrée deux fois ne crée qu'un projet
    Soit une provision héritée déjà migrée en projet par un autre appareil
    Quand cet appareil la modifie à son tour
    Alors il n'existe qu'un projet avec cet identifiant

  Scénario: Une modification refusée par le serveur est retirée de l'écran
    Soit une modification affichée tout de suite puis refusée par le serveur
    Alors l'écran revient à la dernière version du serveur et un message le dit

  Scénario: Une modification qui ne passe pas reste en file et part plus tard
    Soit un réseau présent mais qui ne répond pas
    Quand l'appareil ajoute une dépense
    Alors la dépense reste affichée et dans la file, et part dès que le réseau répond

  Scénario: Une erreur réseau en ligne n'efface pas l'écriture d'un autre appareil
    Soit un appareil en ligne dont la transaction échoue une fois pour une erreur réseau, pendant qu'un autre appareil ajoute une dépense
    Quand la transaction est retentée
    Alors les deux dépenses sont gardées

  Scénario: Changer un réglage ne remet pas les autres à leur ancienne valeur
    Soit un appareil qui n'a pas vu le livret des projets choisi sur un autre appareil
    Quand il change le rythme des projets
    Alors le livret des projets choisi ailleurs est gardé

  Scénario: Un aller-retour du serveur ne fait pas réapparaître l'ancien chiffre
    Soit une modification de solde dont la transaction est en cours
    Quand une version du serveur sans cette modification arrive
    Alors l'écran affiche toujours le nouveau solde

  Scénario: Une dépense confirmée n'est pas effacée par une modification suivante
    Soit une dépense confirmée par le serveur alors que sa version n'est pas encore revenue sur l'appareil
    Quand l'appareil, hors ligne, ajoute une autre dépense puis renomme un compte, et que la file est rejouée
    Alors le serveur garde les deux dépenses et leurs deux débits

  Scénario: Fermer l'app pendant l'attente garde la saisie
    Soit une dépense ajoutée sur un réseau qui ne répond pas
    Quand l'app est fermée puis rouverte en ligne
    Alors la dépense est rejouée et enregistrée sur le serveur, une seule fois

  Scénario: Une modification rejouée de la file ne double rien
    Soit une dépense dont la transaction a abouti mais dont la réponse s'est perdue, restée dans la file
    Quand la file est rejouée
    Alors la dépense n'apparaît qu'une fois et le compte n'est débité qu'une fois

  Scénario: Modifier un compte garde la trace de ses virements
    Soit un compte dont le serveur porte la trace d'un virement que l'appareil n'a pas encore vue
    Quand l'appareil modifie le nom du compte
    Alors la trace du virement est gardée

  Scénario: Une dépense confirmée puis supprimée ne revient pas
    Soit une dépense confirmée par le serveur
    Quand elle est supprimée dans les 30 secondes, hors ligne sur cet appareil ou sur un autre appareil
    Alors elle n'apparaît plus à l'écran et une écriture suivante ne la recrée pas

  Scénario: Une remise à zéro oublie les modifications confirmées
    Soit une dépense confirmée dans les 30 dernières secondes
    Quand les données sont remises à zéro ou importées
    Alors la dépense n'est pas greffée sur le nouveau document

  Scénario: Renommer un compte ne remet pas son ancien solde
    Soit un virement de 100 € du compte courant vers le Livret A fait sur un autre appareil
    Quand cet appareil renomme le compte courant
    Alors le solde du compte courant reste celui du serveur, sans les 100 €

  Scénario: Une version du serveur antérieure à une écriture ne l'efface pas
    Soit deux dépenses confirmées
    Quand une version du serveur antérieure aux deux arrive, puis qu'une troisième dépense est ajoutée
    Alors le serveur garde les trois dépenses et leurs trois débits

  Scénario: Une suppression hors ligne n'est pas défaite par la dépense supprimée
    Soit une dépense confirmée dont la version du serveur n'est pas encore revenue
    Quand l'appareil passe hors ligne et la supprime
    Alors elle n'est plus affichée et, au retour du réseau, le serveur ne l'a plus

  Scénario: Une correction de solde égale à l'ancienne valeur est enregistrée
    Soit le formulaire d'un compte ouvert à 1 240 €, solde changé à 1 300 € par un autre appareil depuis
    Quand l'utilisateur retape 1 240 € et enregistre
    Alors le serveur enregistre 1 240 €

  Scénario: Les modifications en file sont rejouées dans l'ordre
    Soit, hors ligne, une dépense ajoutée puis supprimée
    Quand la file est rejouée
    Alors le serveur n'a pas la dépense et le compte n'est pas débité

  Scénario: Se déconnecter vide la file
    Soit une dépense en file, hors ligne
    Quand l'utilisateur se déconnecte
    Alors la file est vide et rien n'est rejoué

  Scénario: La transaction partie avant la déconnexion n'écrit rien
    Soit une dépense dont la transaction est partie
    Quand l'utilisateur se déconnecte avant qu'elle soit écrite
    Alors le serveur n'a pas la dépense

  Scénario: Une remise à zéro vide la file
    Soit une dépense en file, hors ligne
    Quand les données sont remises à zéro ou importées
    Alors la file est vide et la dépense n'est pas rejouée sur le nouveau document

  Scénario: Une opération rejouée après une suppression ne revient pas
    Soit une dépense enregistrée sur le serveur dont la réponse s'est perdue, restée en file
    Quand un autre appareil la supprime, puis que la file est rejouée
    Alors le serveur n'a pas la dépense et le compte n'est pas redébité

  Scénario: Une transaction abandonnée qui aboutit plus tard ne double rien
    Soit une transaction abandonnée au bout de 10 secondes puis relancée
    Quand la première aboutit après la seconde
    Alors la dépense n'apparaît qu'une fois et le compte n'est débité qu'une fois

  Scénario: Une remise à zéro arrête une transaction en vol
    Soit une dépense dont la transaction est en vol
    Quand les données sont remises à zéro puis que la transaction aboutit
    Alors le nouveau document n'a pas la dépense

  Scénario: Un prélèvement rejoué le mois suivant ne redébite rien
    Soit un prélèvement d'octobre resté en file, et novembre déjà prélevé par un autre appareil
    Quand la file est rejouée en novembre
    Alors le compte n'est pas redébité et l'échéance reste marquée novembre

  Scénario: Une photo du mois rejouée après la fin du mois n'écrit rien
    Soit une photo d'octobre restée en file
    Quand la file est rejouée en novembre
    Alors la photo de fin octobre n'est pas modifiée

  Scénario: Une contention laisse l'opération en file
    Soit une opération refusée pour contention
    Alors elle reste en file et repart plus tard

  Scénario: Un réveil n'ouvre pas une seconde transaction
    Soit une dépense dont la transaction est en vol
    Quand le réseau revient
    Alors aucune seconde transaction ne part pour elle

  Scénario: Une transaction qui ne répond jamais est relancée sans rien doubler
    Soit une dépense dont la transaction ne répond plus
    Quand trois délais passent sans réponse
    Alors une nouvelle transaction part, et si les deux aboutissent la dépense n'apparaît qu'une fois

  Scénario: Deux onglets ne s'effacent pas leur file
    Soit une opération en file dans un onglet
    Quand un autre onglet ajoute la sienne
    Alors la file enregistrée garde les deux

  Scénario: Les cours d'un autre appareil n'effacent pas le registre
    Soit une facture marquée payée dont la réponse s'est perdue, restée en file
    Et que l'autre appareil annule ce paiement
    Quand un autre appareil met à jour les cours et la photo du mois 600 fois
    Et que la file est rejouée
    Alors la facture n'est payée qu'une fois

  Scénario: Une opération sans effet n'agit pas plus tard
    Soit « payer la facture » appliquée alors qu'un autre appareil l'avait déjà payée, réponse perdue
    Quand l'autre appareil annule son paiement, puis que la file est rejouée
    Alors la facture reste non payée

  Scénario: Une remise à zéro ne laisse pas revenir ce qui était déjà appliqué
    Soit une dépense enregistrée sur le serveur par un autre appareil dont la réponse s'est perdue
    Quand les données sont remises à zéro ici, puis que l'autre appareil rejoue sa file
    Alors le nouveau document n'a pas la dépense

  Scénario: Une remise à zéro arrête aussi les opérations d'un autre onglet
    Soit une dépense en file dans un autre onglet
    Quand les données sont remises à zéro dans celui-ci, puis que l'autre onglet rejoue sa file
    Alors le nouveau document n'a pas la dépense

  Scénario: Un import refusé ne fait rien perdre
    Soit une dépense en file
    Quand un import est refusé par le serveur
    Alors la dépense reste en file et repart, et l'écran montre la version du serveur

  Scénario: Une entrée d'historique datée plus tard n'empêche pas la photo du mois
    Soit une entrée d'historique saisie à la main pour décembre
    Quand la photo d'octobre est prise en octobre
    Alors l'historique a la photo d'octobre

## Hors périmètre

- Un changement de schéma (listes en dictionnaires par identifiant), une résolution de conflits
  champ par champ à l'intérieur d'un même élément (deux appareils modifient **le même** compte :
  le dernier gagne, pour cet élément seulement).
- Les scripts serveur (`scripts/`), qui n'écrivent pas ces listes.

## Concepts travaillés

| Concept | Avant | Après |
| ------- | ----- | ----- |
| Écriture concurrente : « le dernier qui écrit gagne » vs transaction lire-modifier-écrire | | applied |
