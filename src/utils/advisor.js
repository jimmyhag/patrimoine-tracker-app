// 💡 Conseiller — moteur de règles PUR qui croise toutes les données de l'app
// (matelas de sécurité, cibles d'allocation, seuil crypto, cible d'épargne)
// pour produire un plan d'action concret : « garde X, verse Y en bourse, Z en BTC ».
// Aucune magie : uniquement LES règles que l'utilisateur a définies dans Objectifs
// et Paramètres. Ce n'est pas un conseil en investissement.
import { SAVINGS_PRODUCTS } from './constants'
import { toNum } from './format'

// Poches de destination, dans l'ordre d'affichage du plan : l'épargne (livrets)
// d'abord — 100 % sûre —, puis les poches d'investissement, de la plus
// diversifiée à la plus concentrée.
//
// ⚠️ Cette liste doit couvrir TOUTES les poches allouables de computeGlobal.
// Une poche oubliée ici n'est pas « ignorée poliment » : sa cible disparaît du
// conseil sans un mot, et l'argent qui devait y aller est réparti sur les
// autres. C'est exactement ce qui est arrivé aux actions en direct — le plan
// affichait 5 %, le Conseiller n'en parlait pas.
const INVEST_KEYS = ['epargne', 'bourse', 'actions', 'crypto']

// Au centime, jamais à l'euro : le plan porte sur de l'argent réel, et
// arrondir 463,58 € en 463 € fait perdre 58 centimes qui existent vraiment.
const cts = (n) => Math.round(toNum(n) * 100) / 100

// Répartit un montant au prorata de poids (somme des parts = min(montant, Σ poids))
function proRata(montant, poids) {
  const total = poids.reduce((s, p) => s + p.valeur, 0)
  if (total <= 0 || montant <= 0) return poids.map((p) => ({ ...p, part: 0 }))
  const ratio = Math.min(1, montant / total)
  return poids.map((p) => ({ ...p, part: p.valeur * ratio }))
}

// Construit le plan à partir de la vue globale `g` (computeGlobal).
// montant : montant à placer imposé par l'utilisateur (sinon = disponible calculé).
export function buildAdvice(g, { montant = null } = {}) {
  // Base des cibles : le patrimoine ALLOCABLE (hors réserve de trésorerie),
  // compté en ARGENT MIS — le prix payé pour ce qu'on détient, sans les gains
  // ni les pertes latents. Décision de l'utilisateur : « 25 % de crypto »
  // signifie 25 % de ce qu'il Y MET, pas de ce que le marché en a fait. Une
  // poche qui monte ne devient donc jamais « en avance » toute seule, et une
  // poche qui baisse ne réclame pas d'être renflouée : seuls les versements
  // comptent. (Repli sur la valeur pour les vues d'avant cette distinction.)
  const T =
    g.totalAllocableInvesti != null
      ? g.totalAllocableInvesti
      : g.totalAllocable != null
        ? g.totalAllocable
        : g.totalClasses
  const alloc = Object.fromEntries(g.allocation.map((a) => [a.key, a]))
  // L'argent mis dans une poche ; le cash n'a pas de gains latents.
  const mise = (a) => toNum(a?.investi ?? a?.montant)
  const poidsMise = (a) => toNum(a?.poidsInvesti ?? a?.poids)

  // 1) Plancher de cash à conserver. Deux piles distinctes, donc une somme et
  //    non un maximum :
  //
  //    • sur les LIVRETS, le matelas de sécurité (mois × coût de vie) ;
  //    • sur le COMPTE COURANT, de quoi vivre jusqu'à la prochaine paie,
  //      plus la marge éventuellement choisie (en mois de dépenses).
  //
  //    Ce budget est indispensable : sans lui, le compte courant qui gonfle le
  //    jour de la paie était compté comme « disponible », et l'app proposait
  //    d'investir le loyer le lendemain du virement, puis se taisait en fin de
  //    mois. Le conseil suivait le calendrier au lieu de la situation.
  //
  //    Il FOND au fil du mois (calculations.budgetJusquaPaie) : le 28, il ne
  //    reste que quelques jours à tenir, pas trente. Réserver un mois plein la
  //    veille de la paie bloquerait de l'argent pour des dépenses déjà passées.
  //
  //    S'y ajoutent les MISES DE CÔTÉ : une facture à date sortira en entier,
  //    un projet n'engage que ce qui est déjà fléché (voir utils/misesDeCote).
  //    Dans les deux cas, cet argent dort dans les liquidités mais il est promis.
  const budgetDuMois = toNum(g.coutVie) + toNum(g.budgetLoisirs)
  // Repli sur le mois plein pour les vues qui n'ont pas encore le prorata
  const budgetRestant = g.budgetJusquaPaie != null ? toNum(g.budgetJusquaPaie) : budgetDuMois
  // Le besoin de trésorerie est calculé par computeGlobal (besoin jusqu'à la
  // paie + marge choisie en mois de dépenses). Il n'y a plus de pourcentage à
  // arbitrer ici : une cible en % du patrimoine ne pouvait que geler PLUS de
  // cash que nécessaire, et devenait absurde à mesure que le patrimoine grossit.
  const plancherCourant = g.reserveCourant != null ? toNum(g.reserveCourant) : budgetRestant
  const plancher = g.fondsCibleMontant + plancherCourant
  const reserveMisesDeCote = g.misesDeCote?.reserve || 0
  const disponible = Math.max(0, g.liquidites - plancher - reserveMisesDeCote)
  // L'argent de secours doit être sur un LIVRET : ce qui traîne sur le compte
  // courant ne compte pas comme matelas (il se vide en vivant).
  const manqueMatelas = Math.max(0, g.fondsCibleMontant - g.epargneSecurisee)
  const aDeployer = montant != null ? Math.max(0, toNum(montant)) : disponible

  // 2) Le matelas passe AVANT tout : c'est la première chose à combler, et il
  //    va sur un livret. Calculé ici car il réduit le déficit de la poche
  //    épargne — sans ça le plan disait deux fois « mets X sur ton livret ».
  const versMatelas = Math.min(aDeployer, manqueMatelas)

  // 2 bis) Puis les PROJETS, avec une CIBLE SUR UN STOCK, comme les poches de
  //    placement : les projets doivent DÉTENIR `part` (le rythme choisi) de
  //    l'argent libre — ce qu'ils ont déjà mis de côté plus ce qui reste à
  //    placer après le matelas —, et la ligne ne propose que ce qui manque
  //    pour y arriver. Suivre le conseil le fait donc taire. Un pourcentage du
  //    seul reste à placer tournait en boucle : on versait les 40 % conseillés,
  //    le Conseiller redonnait 40 % de ce qui restait, puis encore 40 %…
  //    Sans cette ligne, « Voici où mettre » ne proposait que des placements
  //    pendant que le plan mensuel, juste en dessous, servait les projets.
  //    • Le matelas passe AVANT tout, quel que soit le rythme : tant que la
  //      somme ne le comble pas, les projets attendent. Le « rythme sans
  //      matelas » (`partSansMatelas`) est une règle du budget MENSUEL : il
  //      étale un manque sur des mois, une somme ponctuelle le comble d'abord.
  //    • « Déjà mis de côté » : les projets souples non réglés, suivis par le
  //      livret des projets ou financés ailleurs. Ni les factures, réservées à
  //      part et en entier, ni un projet AU COMPLET qui attend son achat : son
  //      argent va sortir comme celui d'une facture, et le compter faisait
  //      taire la ligne pour tous les autres projets.
  //    • Jamais plus que ce qui manque encore aux projets non réglés.
  const mdc = g.misesDeCote
  const souples = mdc?.souples || []
  const resteProjets = souples.reduce((s, m) => s + toNum(m.reste), 0)
  const dejaProjets = souples.filter((m) => !m.finance).reduce((s, m) => s + toNum(m.montantActuel), 0)
  const partProjets = mdc?.profil && versMatelas >= manqueMatelas ? mdc.profil.part : 0
  const cibleProjets = partProjets * (dejaProjets + aDeployer - versMatelas)
  // Au centime, pour que les lignes totalisent exactement la somme annoncée ;
  // en dessous de 0,50 € (le bruit, comme pour les poches), rien ne part aux
  // projets plutôt que des centimes retenus sans ligne pour les montrer.
  const partBruteProjets = cts(Math.min(resteProjets, Math.max(0, cibleProjets - dejaProjets)))
  const versProjets = partBruteProjets > 0.5 ? partBruteProjets : 0

  // 3) Déficits par poche vs cible (le déploiement liquidités → invest ne change
  //    pas le total T, donc les cibles en € sont stables pendant l'opération).
  //
  //    Sauf ce qui part au MATELAS : cet argent quitte la base des pourcentages
  //    — l'argent de secours n'en fait pas partie, c'est un besoin calculé sur
  //    les dépenses. Les cibles portent donc sur ce qui restera après l'avoir
  //    rempli, sinon le plan répartirait un total qu'il vient lui-même de
  //    réduire et proposerait un peu plus que ce qui existe.
  //
  //    Et si l'utilisateur saisit un montant supérieur à ce qu'il a (de l'argent
  //    qui arrive de l'extérieur : prime, vente, héritage), ce montant-là n'est
  //    pas encore dans T : il agrandit la base au lieu de la réduire.
  //
  //    L'argent qui part aux PROJETS quitte la base lui aussi : il est déjà
  //    promis. Le compter pousserait les placements au-delà de leur cible.
  //    ⚠️ Pour la somme à placer SEULEMENT : le plan mensuel garde la base
  //    d'avant (`baseMensuelle`). Il donne déjà sa part aux projets, et lui
  //    retirer aussi celle de la somme ponctuelle bloquait chaque mois de
  //    l'argent « à garder sur tes comptes » au lieu de le placer.
  const argentNeuf = Math.max(0, aDeployer - disponible)
  const baseMensuelle = Math.max(0, T + argentNeuf - versMatelas)
  const base = Math.max(0, baseMensuelle - versProjets)
  const deficitsSur = (b) =>
    INVEST_KEYS.filter((k) => alloc[k] && (alloc[k].cible > 0 || alloc[k].montant > 0)).map((k) => ({
      key: k,
      label: alloc[k].label,
      montantActuel: mise(alloc[k]),
      cible: alloc[k].cible,
      poidsActuel: poidsMise(alloc[k]),
      valeur: Math.max(0, alloc[k].cible * b - mise(alloc[k])),
    }))
  const deficits = deficitsSur(base)

  // 4) LA CIBLE FAIT FOI, il n'y a pas de second avis.
  //
  //    Il y avait ici un garde-fou qui rabotait la crypto au-delà d'un seuil
  //    séparé : l'utilisateur demandait 30 %, l'app en proposait 20 et
  //    expliquait qu'elle « limitait ». Deux réglages pour la même question, et
  //    c'est celui qu'il n'avait pas choisi qui gagnait. Une cible de poche EST
  //    déjà la limite qu'il s'est donnée ; en ajouter une seconde revenait à
  //    décider à sa place. Le plan suit donc les pourcentages, sans exception.

  // 5) Cascade : d'abord COMBLER LE MATELAS (livret 100 % sûr, jamais investi),
  //    puis la part des PROJETS (2 bis), puis répartir le reste au prorata des
  //    déficits d'investissement.
  //
  //    ⚠️ Le matelas et la poche « Livrets » vont au MÊME endroit : une seule
  //    ligne dans le plan, avec le détail « dont X d'argent de secours ». Deux
  //    lignes qui disent toutes les deux « mets ça sur ton livret » donnaient
  //    l'impression de deux versements différents à faire.
  const investissable = aDeployer - versMatelas - versProjets
  const reparti = proRata(investissable, deficits)
  const partLivret = reparti.find((d) => d.key === 'epargne')?.part || 0
  const totalLivret = versMatelas + partLivret
  const epargne = alloc.epargne
  const actions = [
    ...(totalLivret > 0.5
      ? [
          {
            key: 'epargne',
            // Une seule ligne pour les deux destinations (matelas + livret
            // au-delà) : c'est le même virement, vers le même compte.
            label: 'Livrets (sécurité)',
            montant: cts(totalLivret),
            dontMatelas: cts(versMatelas),
            poidsActuel: epargne ? poidsMise(epargne) : null,
            // Sur la MÊME base que les cibles : une poche qui atteint sa cible
            // affiche exactement sa cible. Rapporté à T, le « après » ignorait
            // l'argent neuf, le matelas et les projets, et affichait « 70,1 % à
            // 99,0 % (tu vises 70 %) ». L'argent de secours n'est pas dans la
            // base : seule la part « livret au-delà » compte. Borné à 100 %.
            poidsApres: base > 0 ? Math.min(1, (mise(epargne) + partLivret) / base) : null,
            cible: epargne?.cible ?? null,
          },
        ]
      : []),
    // Juste après les livrets : le lecteur voit où verser (le livret des
    // projets s'il y en a un, qui les remplit tout seul) et pourquoi ce montant.
    ...(versProjets > 0
      ? [
          {
            key: 'projets',
            label: 'Projets',
            montant: versProjets,
            dontMatelas: 0,
            versLivret: mdc.livretProjets ? { nom: mdc.livretProjets.nom } : null,
            rythme: { emoji: mdc.profil.emoji, label: mdc.profil.label, part: partProjets },
            // Pour le sous-titre : la cible porte aussi sur ce qu'ils ont déjà
            dejaProjets: cts(dejaProjets),
          },
        ]
      : []),
    ...reparti
      .filter((d) => d.key !== 'epargne' && d.part > 0.5) // en dessous de 0,50 € : bruit
      .map((d) => ({
        key: d.key,
        label: d.label,
        montant: cts(d.part),
        dontMatelas: 0,
        poidsActuel: d.poidsActuel,
        poidsApres: base > 0 ? Math.min(1, (d.montantActuel + d.part) / base) : 0,
        cible: d.cible,
      })),
  ]
  const totalActions = actions.reduce((s, a) => s + a.montant, 0)
  const resteLiquidites = Math.max(0, cts(aDeployer - totalActions))

  // 6) Poches déjà AU-DESSUS de leur cible (au-delà du seuil de rééquilibrage) :
  //    on ne recommande jamais de vendre, on signale de ne pas renforcer.
  //
  //    ⚠️ Jamais une poche que le plan vient de recommander : dire « mets
  //    9 300 € sur ton livret » puis « inutile d'en rajouter sur ton livret »
  //    dans la même fenêtre, c'est se contredire. Le matelas prime : tant qu'il
  //    manque, la poche épargne peut dépasser sa cible sans que ce soit un
  //    défaut à corriger.
  const surponderees = (g.rebalancement || [])
    .filter((r) => r.ecart > 0 && r.key !== 'liquidites' && !actions.some((a) => a.key === r.key))
    .map((r) => ({ key: r.key, label: r.label, ecart: r.ecart }))

  // 7) Plan DCA mensuel : répartir la cible d'épargne selon les mêmes déficits ;
  //    si tout est à la cible, selon les cibles relatives des poches d'invest.
  const epargneCible = toNum(g.epargneMensuelleCible ?? 0)
  let dca = null
  if (epargneCible > 0) {
    // Cascade mensuelle : les factures à date d'abord (leur mensualité n'est pas
    // négociable), puis les projets au rythme choisi, puis le matelas, puis l'invest
    const provisionDca = Math.min(epargneCible, g.misesDeCote?.mensualiteImposee || 0)
    const apresProvision = epargneCible - provisionDca
    const projetsDca = Math.min(apresProvision, g.misesDeCote?.budgetAlloue || 0)
    const apresProjets = apresProvision - projetsDca
    const versMatelasDca = Math.min(apresProjets, manqueMatelas)
    const resteDca = apresProjets - versMatelasDca
    // Base d'avant la part ponctuelle des projets (voir 3) : le mois a la sienne
    const deficitsMensuels = deficitsSur(baseMensuelle)
    const sommeDeficits = deficitsMensuels.reduce((s, d) => s + d.valeur, 0)
    let reparties
    if (sommeDeficits > 0.5) {
      // Des poches sont sous leur cible : le versement mensuel comble en priorité
      reparties = proRata(resteDca, deficitsMensuels)
    } else {
      // Régime de croisière (tout à la cible) : répartition selon les cibles relatives
      const totalCibles = deficitsMensuels.reduce((s, d) => s + d.cible, 0)
      reparties = deficitsMensuels.map((d) => ({
        ...d,
        part: totalCibles > 0 ? (resteDca * d.cible) / totalCibles : 0,
      }))
    }
    // Matelas et poche « Livrets » : une seule ligne ici aussi (même destination)
    const livretDca = versMatelasDca + (reparties.find((d) => d.key === 'epargne')?.part || 0)
    const lignes = [
      ...(provisionDca > 0.5
        ? [{ key: 'provisions', label: 'Factures à venir (à garder en cash/livret)', montant: cts(provisionDca) }]
        : []),
      ...(projetsDca > 0.5
        ? [{ key: 'projets', label: 'Projets (à garder en cash/livret)', montant: cts(projetsDca) }]
        : []),
      ...(livretDca > 0.5
        ? [
            {
              key: 'epargne',
              label: 'Livrets (sécurité)',
              montant: cts(livretDca),
              dontMatelas: cts(versMatelasDca),
            },
          ]
        : []),
      ...reparties
        .filter((d) => d.key !== 'epargne' && d.part > 0.5)
        .map((d) => ({ key: d.key, label: d.label, montant: cts(d.part), dontMatelas: 0 })),
    ]
    const totalDca = lignes.reduce((s, l) => s + l.montant, 0)
    dca = { montant: epargneCible, lignes, resteMatelas: Math.max(0, cts(epargneCible - totalDca)) }
  }

  // 8) 💤 Cash dormant : même matelas couvert, l'argent au-delà du budget du mois
  //    n'a rien à faire en compte courant à 0 % — un livret offre la même
  //    disponibilité (24 h) en étant rémunéré. C'est un TRANSFERT, pas un
  //    investissement : le matelas reste du cash, il change juste de compte.
  let cashDormant = null
  if (g.coutVie > 0) {
    const budgetCourant = budgetRestant // de quoi vivre jusqu'à la paie, pas plus
    // Après exécution du plan : le courant baisse des versements recommandés.
    // L'argent déjà promis (facture qui tombe, projet en cours) n'est pas non
    // plus « dormant » : le déplacer, c'est le compter deux fois.
    const dormantBrut = Math.max(
      0,
      cts(g.liquiditesCourantes - totalActions - budgetCourant - reserveMisesDeCote)
    )
    if (dormantBrut > 50) {
      const livrets = (g.comptes?.rows || []).filter((c) => c.type === 'Épargne')
      const sansLivret = livrets.length === 0
      // Capacité restante des livrets à plafond (∞ si un livret sans plafond existe)
      const capacite = livrets.reduce((s, c) => {
        if (s === Infinity) return s
        const plafond = c.produit && SAVINGS_PRODUCTS[c.produit]?.plafond
        return plafond == null ? Infinity : s + Math.max(0, plafond - c.solde)
      }, 0)
      const montant = sansLivret ? dormantBrut : Math.min(dormantBrut, cts(capacite))
      // Meilleur taux à disposition (sinon Livret A par défaut, pour l'estimation)
      const taux = livrets.length ? Math.max(...livrets.map((c) => c.taux), 0) : SAVINGS_PRODUCTS.livretA.taux
      if (montant > 50)
        cashDormant = {
          montant,
          budgetCourant,
          taux,
          gainAnnuel: Math.round(montant * taux),
          ouvrirLivret: sansLivret,
          plafonne: !sansLivret && capacite !== Infinity && dormantBrut > capacite,
        }
    }
  }

  // 9) Avertissements
  const warnings = []
  // Sans dépenses déclarées, l'app n'a AUCUNE base pour savoir ce qu'il faut te
  // laisser sur ton compte courant (ni quel matelas viser) : le plancher tombe
  // à zéro et tout le cash paraît plaçable. Le dire vaut mieux que de proposer
  // en silence d'investir le loyer.
  if (!(toNum(g.coutVie) > 0) && g.liquidites > 0)
    warnings.push(
      "Tu n'as pas encore dit ce que tu dépenses chaque mois : sans ça, je ne peux pas savoir combien te laisser pour vivre ni quel argent de secours viser. Le montant ci-dessus est donc trop optimiste — renseigne ton coût de la vie dans Objectifs."
    )
  const sommeCibles = g.allocation.reduce((s, a) => s + a.cible, 0)
  // Rien n'est imposé au départ : tant que l'utilisateur n'a pas dit où il veut
  // aller, on le DIT au lieu de ne rien proposer en silence. Exposé aussi :
  // sans cibles, ce qui reste n'est pas « à l'équilibre », il attend un choix.
  const sansCibles = sommeCibles <= 0
  if (sansCibles)
    warnings.push(
      "Tu n'as pas encore dit comment tu veux répartir ton argent : va dans Réglages (« Partir de ma répartition actuelle » suffit pour démarrer). D'ici là, je me contente de remplir ton argent de secours et tes projets."
    )
  else if (Math.abs(sommeCibles - 1) > 0.005)
    warnings.push('Tes pourcentages de répartition ne font pas 100 % au total — à corriger dans Réglages.')
  if (g.ecartBudgets != null)
    warnings.push(
      `Tu dépenses en réalité ~${Math.round(g.depensesReellesMoy)} € par mois, soit ~${Math.round(g.ecartBudgets)} € de plus que ce que tu as indiqué. Le montant à placer est donc sûrement trop optimiste : ajuste tes budgets dans Objectifs.`
    )

  return {
    plancher,
    // Détaillés pour l'affichage : un seul total « à garder » laisse croire que
    // l'app immobilise l'argent au hasard. Nommer les deux piles rend le
    // chiffre vérifiable par l'utilisateur.
    plancherMatelas: g.fondsCibleMontant,
    plancherCourant,
    budgetDuMois,
    budgetRestant,
    joursAvantPaie: g.joursAvantPaie ?? null,
    reserveMisesDeCote,
    manqueMatelas,
    disponible,
    aDeployer,
    actions,
    resteLiquidites,
    surponderees,
    cashDormant,
    dca,
    sansCibles,
    warnings,
  }
}
