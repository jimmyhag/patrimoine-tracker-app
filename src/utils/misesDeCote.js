// 🎯 Mises de côté — UNE seule notion pour l'utilisateur : de l'argent déjà
// promis à quelque chose, donc pas investissable. Fonctions PURES, testées.
//
// Une seule question distingue les deux comportements, et elle ne parle pas
// de date — c'est la date qui faisait passer un projet devant les placements :
//
//   • « Cet argent sortira de toute façon » → une facture (impôts, assurance,
//            vacances réservées). La date commande : la mensualité est imposée
//            (reste ÷ mois restants) et la totalité du montant est réservée
//            hors investissement, même si rien n'a encore été mis de côté.
//   • « C'est un projet, c'est moi qui décide » → un projet (voyage, matériel).
//            Il avance au rythme choisi : une part FIXE de la capacité
//            d'épargne, distribuée en cascade — les projets datés d'abord, par
//            échéance, puis les autres dans l'ordre de la liste. Seul ce qui
//            est déjà mis de côté est réservé, parce que le reste n'est pas
//            encore à toi. Sa date est une CIBLE, jamais une priorité : l'app
//            mesure le retard (`retardMois`) et nomme le plus petit rythme qui
//            l'annulerait (`rythmePourEtreALHeure`), sans rien changer elle-même.
//
// Stockage (schéma v1 : aucune clé renommée ni supprimée) : tout ce qui est
// créé va dans `projets[]`, avec `imposee` + `dateCible`. Les `provisions[]`
// des comptes existants sont LUES ici et présentées dans la même liste ; elles
// migrent d'elles-mêmes vers `projets[]` dès qu'on les modifie.
import { toNum, todayISO } from './format'

// Rythmes de financement des projets souples (la part de capacité qui leur va)
export const PROFILS = {
  tranquille: {
    key: 'tranquille',
    label: 'Tranquille',
    emoji: '🐢',
    part: 0.2,
    partSansMatelas: 0, // matelas d'abord : les projets attendent
    description: '20 % de ta capacité d’épargne. Le reste renforce ton argent de secours et tes placements.',
    regleMatelas: 'Avec le profil Tranquille, tes projets attendent qu’il soit plein.',
  },
  equilibre: {
    key: 'equilibre',
    label: 'Équilibré',
    emoji: '⚖️',
    part: 0.4,
    partSansMatelas: 0.2,
    description: '40 % de ta capacité d’épargne. Un bon compromis entre plaisir et patrimoine.',
    regleMatelas: 'Avec le profil Équilibré, le budget projets est réduit de moitié en attendant.',
  },
  agressif: {
    key: 'agressif',
    label: 'Agressif',
    emoji: '🔥',
    part: 0.6,
    partSansMatelas: 0.6,
    description: '60 % de ta capacité d’épargne. Tes projets avancent vite, ton patrimoine plus lentement.',
    regleMatelas: 'Avec le profil Agressif, le budget est maintenu — ton argent de secours se remplit plus lentement.',
  },
}

const getProfil = (key) => PROFILS[key] || PROFILS.equilibre

// « 2026-10 » ou « 2026-10-15 » → nombre de mois (entier, mois cible inclus)
export function moisRestants(echeance, today = todayISO()) {
  const [y, m] = String(today).slice(0, 7).split('-').map(Number)
  const [ey, em] = String(echeance || '').slice(0, 7).split('-').map(Number)
  if (!y || !m || !ey || !em) return null
  return (ey - y) * 12 + (em - m) + 1
}

/**
 * Liste unifiée, à partir du document brut : les projets d'abord (ordre choisi
 * par l'utilisateur), puis les dépenses prévues héritées.
 * `source` dit d'où vient la ligne — c'est ce qui permet de la modifier ou de
 * la supprimer au bon endroit.
 */
export function listerMisesDeCote(data) {
  const projets = (data?.projets || []).map((p) => ({
    id: p.id,
    source: 'projets',
    nom: p.nom || '',
    emoji: p.emoji || '🎯',
    montantCible: toNum(p.montantCible),
    montantActuel: toNum(p.montantActuel),
    echeance: p.dateCible || '',
    imposee: !!p.imposee,
    // Projet que le livret des projets ne remplit pas : sa saisie fait foi
    financeAilleurs: !!p.financeAilleurs,
    payeLe: p.payeLe || '', // date du règlement : la ligne sort du plan (v2)
    montantPaye: toNum(p.montantPaye),
  }))
  const heritees = (data?.provisions || []).map((p) => ({
    id: p.id,
    source: 'provisions',
    nom: p.libelle || '',
    emoji: '🗓️',
    montantCible: toNum(p.montant),
    montantActuel: toNum(p.montantActuel), // absent des anciennes provisions ⇒ 0
    echeance: p.mois || '',
    imposee: true, // une dépense prévue a toujours une date qui commande
    financeAilleurs: false,
    payeLe: p.payeLe || '',
    montantPaye: toNum(p.montantPaye),
  }))
  return [...projets, ...heritees]
}

// Q4 de la spec « projets à date cible » : les projets datés d'abord, par
// échéance croissante — une date, même souple, dit lequel presse — puis les
// autres dans l'ordre choisi par l'utilisateur (le tri est stable).
function trierSouples(souples) {
  const dates = souples
    .filter((m) => m.echeance)
    .sort((a, b) => String(a.echeance).localeCompare(String(b.echeance)))
  return [...dates, ...souples.filter((m) => !m.echeance)]
}

// La cascade : le budget du mois va au premier projet jusqu'à ce qu'il soit
// bouclé, puis au suivant. Isolée pour pouvoir être REJOUÉE avec un autre
// budget, tout le reste égal — c'est ainsi qu'on trouve le rythme qui
// mettrait un projet à l'heure.
function repartirSouples(souples, budgetMensuel, today) {
  let restant = budgetMensuel
  let cumulReste = 0
  return souples.map((m) => {
    const partMensuelle = m.finance ? 0 : Math.min(restant, m.reste)
    restant = Math.max(0, restant - partMensuelle)
    cumulReste += m.reste
    // Mois avant financement complet, file d'attente comprise
    const moisRest = m.finance ? 0 : budgetMensuel > 0 ? cumulReste / budgetMensuel : null
    const dispo = m.echeance ? moisRestants(m.echeance, today) : null
    return {
      ...m,
      partMensuelle,
      moisRestants: moisRest,
      moisAvantEcheance: dispo,
      // Sans aucun budget (🐢 et matelas incomplet), un projet daté n'arrivera
      // jamais à sa date : il est en retard lui aussi, pas seulement « en pause ».
      enRetard: !m.finance && dispo != null && (moisRest == null || moisRest > dispo),
    }
  })
}

/**
 * Plan complet des mises de côté.
 *
 * ⚠️ `data` et `profil` manquaient à cette documentation, alors que la fonction
 * ne peut rien faire sans eux (audit : révélé par checkJs).
 *
 * @param {object} [o]
 * @param {object} [o.data]             le document de l'utilisateur (projets[] + provisions[])
 * @param {number} [o.capacite]         ce qui reste chaque mois (revenu − obligatoire − loisirs)
 * @param {number} [o.liquidites]       total des comptes
 * @param {number|null} [o.epargneSecurisee] livrets seuls — ils portent l'argent de secours
 * @param {number} [o.matelasCible]     argent de secours visé, en euros
 * @param {string} [o.profil]           clé de PROFILS (tranquille | equilibre | agressif)
 * @param {{id: string, nom: string, solde: number}|null} [o.livretProjets] le livret des projets, s'il y en a un
 * @param {number} [o.excedentCourant]  ce que le compte courant a au-delà de sa réserve
 * @param {string} [o.today]            date ISO, injectable pour les tests
 */
export function computeMisesDeCote({
  data,
  capacite = 0,
  liquidites = 0,
  epargneSecurisee = null, // livrets : c'est eux qui portent l'argent de secours
  matelasCible = 0,
  profil,
  livretProjets = null,
  excedentCourant = 0,
  today = todayISO(),
} = {}) {
  const p = getProfil(profil)
  const capaciteNette = Math.max(0, toNum(capacite))
  // L'argent de secours vit sur les livrets ; à défaut d'information, on
  // retombe sur les liquidités totales (appels historiques et tests unitaires).
  const couverture = epargneSecurisee == null ? toNum(liquidites) : toNum(epargneSecurisee)
  const matelasManquant = Math.max(0, toNum(matelasCible) - couverture)
  const matelasOk = matelasManquant <= 0

  // Une ligne RÉGLÉE quitte le plan : son argent est sorti pour de bon, il n'a
  // plus à être mis de côté ni retenu par le Conseiller. Elle reste dans le
  // document (historique, annulation possible), simplement à part.
  const toutes = listerMisesDeCote(data)
  const payees = toutes
    .filter((m) => m.payeLe)
    .map((m) => ({ ...m, montantPaye: m.montantPaye || m.montantCible }))
    .sort((a, b) => String(b.payeLe).localeCompare(String(a.payeLe)))
  const enCours = toutes.filter((m) => !m.payeLe)
  // Une facture non réglée sortira en ENTIER : tout son montant est promis
  // (voir plus bas, « Deux régimes »). Calculé tôt : le livret des projets ne
  // reçoit que ce que les factures lui laissent.
  const reserveImposees = enCours.filter((m) => m.imposee).reduce((s, m) => s + m.montantCible, 0)

  // 🏦 Livret des projets : sur le livret désigné, un euro au-delà du secours
  // est soit promis à une facture, soit à un projet, soit libre — dans cet
  // ordre (le secours est un besoin, une facture sortira, un projet est un
  // choix). Le « déjà mis de côté » d'un projet suivi n'est donc plus une
  // étiquette saisie : c'est ce que le livret porte réellement pour lui, et
  // il bouge avec le solde. Additionner la saisie compterait deux fois le
  // même argent ; elle reste dans le document, intacte, et revient si le
  // livret disparaît.
  //   • Les factures se servent d'abord sur l'excédent du compte courant,
  //     puis sur les livrets (même règle que `promisSurLivrets`).
  //   • Les projets « financés ailleurs » passent ensuite, comme les factures :
  //     ce que le courant ne couvre plus se prend sur les livrets. Sans ça le
  //     même euro était promis deux fois — à eux et à un projet suivi.
  //   • Le secours, les factures et ces projets se prennent d'abord sur les
  //     AUTRES livrets : désigner un livret pour les projets, c'est dire que
  //     les autres portent le reste. D'où le `min` avec le solde du livret.
  const excedent = Math.max(0, toNum(excedentCourant))
  const facturesSurLivrets = Math.max(0, reserveImposees - excedent)
  const reserveAilleurs = livretProjets
    ? enCours.filter((m) => !m.imposee && m.financeAilleurs).reduce((s, m) => s + Math.min(m.montantActuel, m.montantCible), 0)
    : 0
  const ailleursSurLivrets = Math.max(0, reserveAilleurs - Math.max(0, excedent - reserveImposees))
  const livrets = toNum(epargneSecurisee ?? 0)

  // 🧾 Facture déjà couverte par les comptes : l'argent libre (excédent du
  // courant, puis livrets au-delà du secours) est déjà là pour elle. Le
  // réclamer en plus à l'épargne du mois comptait deux fois le même argent —
  // bloqué sur les comptes ET demandé en mensualité. La trésorerie jusqu'à la
  // paie et le secours n'en font jamais partie : ce sont des besoins. Les
  // factures se servent par échéance, la plus proche d'abord (ce qui sort en
  // premier est servi en premier), chacune jusqu'à son montant. La réserve,
  // elle, ne change pas : la facture entière reste bloquée jusqu'au règlement.
  //   • L'argent déjà NOTÉ (saisies des factures et des projets que le livret
  //     des projets ne suit pas) est lui aussi sur les comptes : il sort de
  //     l'argent libre avant la couverture, sinon deux lignes se partageaient
  //     les mêmes euros. Chaque facture ne se fait couvrir que ce qui lui
  //     manque au-delà de sa saisie.
  const suiviParLivret = (m) => !!livretProjets && !m.imposee && !m.financeAilleurs
  const note = (m) => Math.max(0, Math.min(m.montantActuel, m.montantCible))
  const noteSurComptes = enCours.filter((m) => !suiviParLivret(m)).reduce((s, m) => s + note(m), 0)
  const dispoFactures = excedent + Math.max(0, livrets - Math.min(livrets, toNum(matelasCible)))
  const couvert = new Map()
  let libre = Math.max(0, dispoFactures - noteSurComptes)
  for (const m of trierSouples(enCours.filter((x) => x.imposee))) {
    // `libre` avant de servir la facture : l'aperçu d'un versement en a besoin
    const part = Math.min(libre, Math.max(0, m.montantCible - note(m)))
    couvert.set(m, { part, libreAvant: libre })
    libre -= part
  }
  const dispoProjets = livretProjets
    ? Math.max(
        0,
        Math.min(
          toNum(livretProjets.solde),
          livrets - Math.min(livrets, toNum(matelasCible)) - facturesSurLivrets - ailleursSurLivrets
        )
      )
    : 0
  // Répartition dans l'ordre de la cascade (datés d'abord, puis la liste),
  // chacun jusqu'à sa cible ; ce qui dépasse tous les projets reste libre.
  const attribue = new Map()
  let surLivret = dispoProjets
  for (const m of trierSouples(enCours.filter(suiviParLivret))) {
    const part = Math.min(surLivret, Math.max(0, m.montantCible))
    attribue.set(m, part)
    surLivret -= part
  }
  const suiviPar = livretProjets ? { id: livretProjets.id, nom: livretProjets.nom } : null

  const lignes = enCours
    .map((m) => {
      // Une facture : sa saisie, plus ce que les comptes couvrent au-delà —
      // la couverture ne porte que sur ce qui manque, jamais deux fois.
      const { part: couvertParComptes = 0, libreAvant = 0 } = couvert.get(m) || {}
      const saisie = Math.min(m.montantActuel, m.montantCible)
      const montantActuel = attribue.has(m) ? Math.min(attribue.get(m), m.montantCible) : saisie + couvertParComptes
      const reste = Math.max(0, m.montantCible - montantActuel)
      const restants = m.imposee && m.echeance ? moisRestants(m.echeance, today) : null
      return {
        ...m,
        montantActuel,
        // La saisie à la main, gardée telle quelle : c'est elle que le
        // formulaire propose (projet « financé ailleurs », facture couverte),
        // jamais le montant calculé.
        montantSaisi: m.montantActuel,
        couvertParComptes,
        couvertEntier: couvertParComptes > 0 && montantActuel >= m.montantCible,
        // L'argent libre des comptes qui restait quand la facture a été servie
        // (pour l'aperçu d'un versement, `apercuVersement`)
        libreComptes: libreAvant,
        suiviPar: attribue.has(m) ? suiviPar : null,
        reste,
        progression: m.montantCible > 0 ? montantActuel / m.montantCible : 0,
        finance: reste <= 0,
        moisAvantEcheance: restants,
        // Échéance dépassée alors qu'il reste à payer : à régler, plus à
        // provisionner. Jugée sur la SAISIE, jamais sur la couverture : de
        // l'argent libre sur les comptes ne règle pas une facture, et
        // l'échéance ne doit pas disparaître parce que les comptes sont pleins.
        echue: !!m.imposee && restants != null && restants <= 0 && m.montantCible - saisie > 0,
        // Le moment où la question « c'est payé ? » se pose vraiment. Il n'est
        // pas le même selon la ligne :
        //   • une FACTURE : quand son mois arrive (ou est passé) ;
        //   • un PROJET, qui n'a pas de date : quand la somme est réunie —
        //     c'est là qu'on l'achète. Sans ça un projet financé restait
        //     éternellement dans la liste, son argent réservé pour rien.
        // Un achat plus tôt reste possible : le bouton ✅ existe sur chaque ligne.
        aRegler: m.imposee
          ? restants != null && restants <= 1
          : m.montantCible > 0 && reste <= 0,
      }
    })

  // 1) Les imposées d'abord : la date commande, la mensualité n'est pas négociable
  const imposees = lignes
    .filter((m) => m.imposee)
    .map((m) => ({
      ...m,
      mensualite: m.finance || m.echue || !m.moisAvantEcheance ? 0 : m.reste / m.moisAvantEcheance,
    }))
    .sort((a, b) => String(a.echeance).localeCompare(String(b.echeance)))
  const mensualiteImposee = imposees.reduce((s, m) => s + m.mensualite, 0)

  // 2) Ce qui reste alimente les projets souples, selon le rythme choisi : une
  //    part FIXE. Un projet daté n'en reçoit pas plus pour autant (Q1, Q2).
  const capaciteSouples = Math.max(0, capaciteNette - mensualiteImposee)
  const budgetDuRythme = (r) => capaciteSouples * (matelasOk ? r.part : r.partSansMatelas)
  const budgetMensuel = budgetDuRythme(p)
  const budgetSiMatelasPlein = capaciteSouples * p.part

  const candidats = trierSouples(lignes.filter((m) => !m.imposee))
  const souples = repartirSouples(candidats, budgetMensuel, today).map((m) => {
    if (!m.enRetard) return { ...m, retardMois: 0 }
    // Le plus petit rythme (🐢 → ⚖️ → 🔥) avec lequel CE projet serait à
    // l'heure, tout le reste égal : mêmes factures, même matelas, même cascade.
    // `null` quand même 🔥 ne suffit pas : il faut repousser la date ou verser.
    const rythme = Object.values(PROFILS).find(
      (r) => !repartirSouples(candidats, budgetDuRythme(r), today).find((x) => x.id === m.id && x.source === m.source).enRetard
    )
    return {
      ...m,
      // Mois de retard sur la date cible ; `null` quand aucun budget n'arrive :
      // le retard n'a alors pas de mesure, seul le rythme à adopter en a une.
      retardMois: m.moisRestants == null ? null : Math.ceil(m.moisRestants - m.moisAvantEcheance),
      rythmePourEtreALHeure: rythme ? rythme.key : null,
    }
  })

  const budgetAlloue = souples.reduce((s, m) => s + m.partMensuelle, 0)
  const totalCible = lignes.reduce((s, m) => s + m.montantCible, 0)
  const totalActuel = lignes.reduce((s, m) => s + m.montantActuel, 0)
  const totalReste = totalCible - totalActuel
  const resteSouples = souples.reduce((s, m) => s + m.reste, 0)

  // Ce qui, DANS les liquidités, est déjà promis (donc ni à investir, ni à
  // dépenser). Deux régimes, parce que la promesse n'a pas la même force :
  //
  //   • une FACTURE non réglée sortira en ENTIER du compte : on réserve tout
  //     son montant. ⚠️ Réserver seulement le « reste à provisionner » était
  //     faux : le « déjà mis de côté » est une étiquette, pas un autre compte —
  //     ces euros sont toujours sur le compte et vont partir avec le reste.
  //     Une facture de 900 € provisionnée à 300 € promettait 600 €, et l'app
  //     laissait croire que 300 € étaient investissables.
  //
  //   • un PROJET n'engage rien : seul ce qui est déjà fléché est réservé,
  //     parce que le reste n'est pas encore à toi et qu'un projet se reporte.
  //
  // Une facture ÉCHUE reste réservée : elle n'est pas payée, donc cet argent va
  // sortir. C'est le règlement (« c'est payé ? ») qui libère la somme, jamais
  // la date qui passe — et une ligne réglée a déjà quitté ce calcul.
  // (`reserveImposees` est calculée plus haut, avant le livret des projets.)
  const reserveSouples = souples.reduce((s, m) => s + m.montantActuel, 0)
  // La part des projets que le livret des projets porte lui-même : elle est
  // SUR le livret, elle ne se déduit donc jamais du compte courant.
  const reserveSuivis = souples.filter((m) => m.suiviPar).reduce((s, m) => s + m.montantActuel, 0)

  return {
    profil: p,
    lignes: [...imposees, ...souples],
    imposees,
    souples,
    // Réglées : hors plan, mais gardées pour l'historique et l'annulation
    payees,
    totalPaye: payees.reduce((s, m) => s + m.montantPaye, 0),
    // « C'est payé ? » attend une réponse : facture à échéance, projet financé
    aRegler: [...imposees, ...souples].filter((m) => m.aRegler),
    mensualiteImposee,
    budgetMensuel,
    budgetAlloue,
    budgetSiMatelasPlein,
    matelasManquant,
    matelasOk,
    enPause: budgetMensuel <= 0 && resteSouples > 0,
    totalCible,
    totalActuel,
    // Ce que l'utilisateur a NOTÉ à la main (saisies des factures et des
    // projets non suivis) : le chiffre de l'alerte de dépassement, le même
    // qui la déclenche — jamais la couverture calculée.
    totalNote: noteSurComptes,
    totalReste,
    progression: totalCible > 0 ? totalActuel / totalCible : 0,
    moisTousProjets: resteSouples > 0 ? (budgetMensuel > 0 ? resteSouples / budgetMensuel : null) : 0,
    reserve: reserveImposees + reserveSouples,
    reserveImposees,
    reserveSouples,
    reserveSuivis,
    livretProjets: suiviPar,
    facturesSurLivrets,
    ailleursSurLivrets,
    dispoProjets,
    // Argent NOTÉ à la main supérieur aux liquidités disponibles au-delà du
    // matelas. Seules les saisies comptent : un montant dérivé des comptes
    // (couverture d'une facture, livret des projets) est plafonné par
    // construction à l'argent réel, il ne peut pas être une erreur de saisie.
    depasseLiquidites: noteSurComptes > Math.max(0, toNum(liquidites) - toNum(matelasCible)) + 0.005,
  }
}

/**
 * Ce que deviendra une ligne après un versement noté à la main (bouton 🐷) :
 * le versement s'ajoute à la SAISIE, jamais au montant effectif — sinon la
 * couverture par les comptes, recalculée à chaque fois, serait figée dans les
 * données. L'aperçu rejoue la règle du plan : l'argent noté sort de l'argent
 * libre, la facture ne se fait couvrir que ce qui manque au-delà.
 *
 * @param {object} ligne une ligne de `computeMisesDeCote` (lignes[])
 * @param {number|string} ajout le versement
 * @returns {{saisie: number, montantActuel: number}} la saisie à enregistrer et le montant que le plan affichera
 */
export function apercuVersement(ligne, ajout) {
  const cible = toNum(ligne.montantCible)
  const avant = toNum(ligne.montantSaisi)
  const saisie = Math.min(avant + Math.max(0, toNum(ajout)), cible)
  const note = Math.min(saisie, cible)
  if (!ligne.imposee) return { saisie, montantActuel: note }
  const libre = Math.max(0, toNum(ligne.libreComptes) - (Math.max(0, note) - Math.max(0, Math.min(avant, cible))))
  return { saisie, montantActuel: note + Math.min(libre, Math.max(0, cible - note)) }
}
