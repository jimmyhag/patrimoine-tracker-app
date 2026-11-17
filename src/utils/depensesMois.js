// 💸 Les dépenses du mois EN COURS — fonctions PURES, testées.
//
// Le reste de l'app raisonne sur des mois clos : moyennes sur trois mois,
// relevés importés après coup. Utile pour régler ses budgets, inutile pour la
// seule question qu'on se pose le 17 du mois : « il me reste combien ? »
//
// DEUX NATURES DE DÉPENSE, et la distinction n'est pas une catégorie à choisir
// mais une conséquence de ce qu'on fait :
//
//   • OBLIGATOIRE = ce qui revient TOUS LES MOIS (loyer, forfait, assurance).
//     Déclaré une fois, prélevé tout seul ensuite, à date connue.
//   • LOISIR = tout le reste, c'est-à-dire l'instant : un resto, une paire de
//     chaussures, un plein imprévu.
//
// Personne n'a donc à se demander « dans quelle case ranger ça ? » : une
// dépense qu'on saisit sur le moment est un loisir par construction, une
// dépense qu'on déclare pour tous les mois est obligatoire par construction.
//
// TOUTE dépense DÉBITE un compte, exactement comme un achat d'investissement.
// C'est ce qui permet au solde de rester juste sans connexion bancaire : que
// l'utilisateur note une dépense ou corrige son solde à la main, les deux
// chemins mènent au même chiffre.
import { monthKey, toNum } from './format'

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Dépenses ponctuelles (= loisir) du mois `moisCle`. */
export function depensesDuMois(depenses = [], moisCle) {
  return (depenses || [])
    .filter((d) => monthKey(d.date) === moisCle)
    .map((d) => ({ ...d, montant: Math.max(0, toNum(d.montant)) }))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
}

/**
 * Dépenses fixes du mois, séparées en « déjà prélevées » et « encore à venir ».
 *
 * La distinction n'est pas cosmétique : une échéance déjà passée est de
 * l'argent DÉPENSÉ, une échéance à venir est de l'argent ENGAGÉ qu'il ne faut
 * pas croire disponible. Les confondre fait dire à l'app qu'il reste 400 € le
 * 20 du mois alors que le loyer part le 25.
 */
export function recurrentesDuMois(recurrentes = [], today = new Date()) {
  const jourAuj = today.getDate()
  const dernierJour = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate()
  const passees = []
  const aVenir = []
  for (const r of recurrentes || []) {
    if (r?.actif === false) continue
    const montant = Math.max(0, toNum(r.montant))
    if (!montant) continue
    // Une échéance au 31 dans un mois de 30 jours tombe le dernier jour
    const jour = Math.min(dernierJour, Math.max(1, Math.round(toNum(r.jour)) || 1))
    ;(jour <= jourAuj ? passees : aVenir).push({ ...r, montant, jour })
  }
  const somme = (l) => l.reduce((s, x) => s + x.montant, 0)
  return {
    passees: passees.sort((a, b) => a.jour - b.jour),
    aVenir: aVenir.sort((a, b) => a.jour - b.jour),
    totalPassees: somme(passees),
    totalAVenir: somme(aVenir),
    total: somme(passees) + somme(aVenir),
  }
}

/**
 * Échéances à prélever MAINTENANT : jour atteint et pas encore appliquées ce
 * mois-ci. Chacune porte `dernierApplique` ('YYYY-MM'), ce qui rend l'opération
 * idempotente — l'app peut être ouverte dix fois par jour sans débiter dix fois.
 * Une échéance déjà appliquée pour un mois PLUS RÉCENT (un prélèvement
 * d'octobre rejoué en novembre) n'est pas due non plus : `dernierApplique` ne
 * recule jamais (M11).
 */
export function echeancesAAppliquer(recurrentes = [], today = new Date()) {
  const moisCle = monthKey(iso(today))
  return recurrentesDuMois(recurrentes, today).passees.filter((r) => !(r.dernierApplique >= moisCle))
}

/** Le plus récent de deux mois 'YYYY-MM' (l'un ou l'autre peut manquer). */
export const moisLePlusRecent = (a, b) => (!a ? b : !b ? a : a >= b ? a : b)

/**
 * 🛑 Pas de rattrapage sur le mois en cours.
 *
 * On déclare ses dépenses fixes le jour où on installe l'app — pas le 1er du
 * mois. Déclarer le 15 un loyer prélevé le 5, c'est décrire un prélèvement
 * DÉJÀ PARTI : le solde recopié de la banque en tient déjà compte. Sans ce
 * garde-fou, l'app le débitait une seconde fois et le compte perdait 900 €
 * qui n'existaient plus.
 *
 * On marque donc le mois en cours comme déjà appliqué : le prélèvement
 * automatique commencera au mois suivant. Une échéance encore à venir (le 25
 * quand on est le 15) n'est pas marquée — elle sera bien prélevée le jour dit.
 *
 * Même raisonnement à la réactivation ou au changement de jour : l'app ne peut
 * pas savoir si le prélèvement a eu lieu, et se tromper en débitant coûte plus
 * cher que se tromper en s'abstenant — l'utilisateur voit une dépense
 * manquante, il ne voit pas un solde silencieusement amputé.
 */
export function sansRattrapage(r = {}, today = new Date()) {
  const dernierJour = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate()
  const jour = Math.min(dernierJour, Math.max(1, Math.round(toNum(r.jour)) || 1))
  // Jamais en arrière : rejouée tard, une modification ne rouvre pas un mois
  // déjà prélevé (M11).
  return jour <= today.getDate()
    ? { ...r, dernierApplique: moisLePlusRecent(r.dernierApplique, monthKey(iso(today))) }
    : r
}

/**
 * Le tableau de bord du mois.
 *
 * ⚠️ Ce bloc décrivait `e.depenses` sans jamais déclarer `e` : JSDoc invalide,
 * donc ignoré en silence par les éditeurs (audit : révélé par checkJs).
 *
 * @param {object} [e]
 * @param {Array}  [e.depenses]          dépenses ponctuelles (loisir)
 * @param {Array}  [e.recurrentes]       dépenses fixes (obligatoire)
 * @param {number} [e.budgetObligatoire] objectifs.coutVieMensuel
 * @param {number} [e.budgetPlaisir]     objectifs.budgetLoisirs
 * @param {number} [e.joursAvantPaie]    jours avant la prochaine paie
 * @param {Date}   [e.today]             injectable pour les tests
 */
export function bilanDuMois({
  depenses = [],
  recurrentes = [],
  budgetObligatoire = 0,
  budgetPlaisir = 0,
  joursAvantPaie = 0,
  today = new Date(),
} = {}) {
  const moisCle = monthKey(iso(today))
  const saisies = depensesDuMois(depenses, moisCle)
  const rec = recurrentesDuMois(recurrentes, today)

  const obligatoire = {
    cle: 'obligatoire',
    label: 'Obligatoire',
    emoji: '🏠',
    aide: 'Ce qui tombe tous les mois',
    budget: Math.max(0, toNum(budgetObligatoire)),
    depense: rec.totalPassees,
    aVenir: rec.totalAVenir,
  }
  const plaisir = {
    cle: 'plaisir',
    label: 'Loisir',
    emoji: '🍿',
    aide: 'Tout le reste, au fil du mois',
    budget: Math.max(0, toNum(budgetPlaisir)),
    depense: saisies.reduce((s, d) => s + d.montant, 0),
    aVenir: 0,
  }
  const postes = [obligatoire, plaisir].map((p) => ({
    ...p,
    // Reste APRÈS avoir honoré les échéances encore à venir : le seul « reste »
    // sur lequel on peut décider quelque chose aujourd'hui.
    reste: p.budget - p.depense - p.aVenir,
    part: p.budget > 0 ? p.depense / p.budget : null,
    depasse: p.budget > 0 && p.depense + p.aVenir > p.budget,
  }))

  // Le chiffre qui change un comportement : combien par jour d'ici la paie.
  const pl = postes.find((p) => p.cle === 'plaisir')
  const parJour = joursAvantPaie > 0 && pl.budget > 0 ? Math.max(0, pl.reste) / joursAvantPaie : null

  return {
    moisCle,
    saisies,
    recurrentes: rec,
    postes,
    noteTotal: postes.reduce((s, p) => s + p.depense, 0),
    budgetTotal: postes.reduce((s, p) => s + p.budget, 0),
    parJour,
    joursAvantPaie,
    vide: postes.every((p) => p.budget === 0) && saisies.length === 0 && rec.total === 0,
  }
}

// ---------------------------------------------------------------------------
// Écritures (partiels prêts à patcher)
// ---------------------------------------------------------------------------

export function ajouterDepense(depenses = [], { montant, libelle = '', date, compteId = null, auto = false, id }) {
  const m = Math.max(0, toNum(montant))
  if (!m) return null
  return [
    ...(depenses || []),
    {
      id: id || `d${Date.now()}${Math.round(Math.random() * 1000)}`,
      date: date || iso(new Date()),
      montant: m,
      libelle: String(libelle || '').trim().slice(0, 60),
      compteId,
      // auto : née d'un solde corrigé à la main, pas d'un achat noté. Sert à
      // la distinguer à l'écran — pas à décider si la supprimer recrédite.
      ...(auto ? { auto: true } : {}),
    },
  ]
}

export const supprimerDepense = (depenses = [], id) => (depenses || []).filter((d) => d.id !== id)

/**
 * 🧾 Trace d'un prélèvement fixe effectivement appliqué — la preuve, pas la
 * promesse. `dernierApplique` (sur la récurrente) ne garde que le DERNIER
 * mois : impossible d'y relire « est-ce que le loyer est bien parti en
 * mars ? ». Une ligne est écrite ici à chaque application, par
 * useRecurrentesAuto — c'est ce que la page Dépenses liste comme historique.
 */
export function journaliserApplication(journal = [], { recurrenteId, libelle = '', montant, compteId = null, date, id }) {
  const m = Math.max(0, toNum(montant))
  if (!m) return journal || []
  return [
    ...(journal || []),
    {
      id: id || `j${Date.now()}${Math.round(Math.random() * 1000)}`,
      recurrenteId,
      libelle: String(libelle || '').trim().slice(0, 60),
      montant: m,
      compteId,
      date: date || iso(new Date()),
    },
  ]
}

/**
 * Le journal des prélèvements fixes, groupé par mois — le plus récent
 * d'abord, et dans chaque mois la ligne la plus récente en tête. C'est ce
 * que la page Dépenses affiche : la preuve, mois par mois, que chaque
 * échéance est bien partie — pas seulement celle du mois en cours.
 */
export function recurrentesParMois(journal = []) {
  const parMois = {}
  for (const l of journal || []) {
    const cle = monthKey(l.date)
    ;(parMois[cle] = parMois[cle] || []).push(l)
  }
  return Object.entries(parMois)
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([mois, lignes]) => ({
      mois,
      lignes: [...lignes].sort((a, b) => String(b.date).localeCompare(String(a.date))),
      total: lignes.reduce((s, l) => s + l.montant, 0),
    }))
}

/**
 * Applique un débit à un compte. Renvoie la liste des comptes modifiée, ou null
 * si le compte n'existe pas (compte supprimé depuis, ou aucun choisi) : dans ce
 * cas la dépense est quand même notée, elle ne bouge simplement aucun solde —
 * mieux vaut une dépense sans compte qu'un solde faussé au hasard.
 */
export function debiterCompte(comptes = [], compteId, montant) {
  if (!compteId) return null
  const cible = (comptes || []).find((c) => c.id === compteId)
  if (!cible) return null
  const delta = toNum(montant)
  if (!delta) return null
  return comptes.map((c) =>
    c.id === compteId ? { ...c, solde: Math.round((toNum(c.solde) - delta) * 100) / 100 } : c
  )
}

/**
 * ↔️ VIREMENT entre deux comptes : l'argent change de poche, rien de plus.
 *
 * Poser 500 € sur son livret n'est ni une dépense ni un gain — c'est le même
 * argent, ailleurs. Sans geste dédié, il fallait corriger les deux soldes à la
 * main en espérant que l'app comprenne, ou pire, n'en corriger qu'un : le
 * patrimoine gonflait ou fondait d'un montant qui n'avait jamais bougé.
 *
 * La somme des comptes est donc rigoureusement identique avant et après : c'est
 * l'invariant du virement, et il vaut aussi bien du courant vers le livret que
 * l'inverse. Aucune dépense n'est écrite — l'appelant contourne volontairement
 * la régularisation (voir useAccounts).
 *
 * Le découvert n'est pas interdit : virer plus que son solde est une erreur de
 * saisie que l'utilisateur verra à l'écran, pas quelque chose à lui refuser.
 *
 * @param {Array}  [comptes]
 * @param {object} [o]
 * @param {string} [o.deId]    compte débité
 * @param {string} [o.versId]  compte crédité
 * @param {number} [o.montant] somme déplacée, en euros
 * @returns {Array|null} les comptes modifiés, ou null si le virement n'a pas de
 *          sens (même compte des deux côtés, compte inconnu, montant nul).
 */
export function virement(comptes = [], { deId, versId, montant } = {}) {
  const somme = Math.round(toNum(montant) * 100) / 100
  if (!(somme > 0) || !deId || !versId || deId === versId) return null
  const liste = comptes || []
  if (!liste.some((c) => c.id === deId) || !liste.some((c) => c.id === versId)) return null
  const bouger = (solde, signe) => Math.round((toNum(solde) + signe * somme) * 100) / 100
  return liste.map((c) =>
    c.id === deId
      ? { ...c, solde: bouger(c.solde, -1) }
      : c.id === versId
        ? { ...c, solde: bouger(c.solde, +1) }
        : c
  )
}

/**
 * 🔗 LIVRET LIÉ : l'argent d'un livret vient toujours de quelque part.
 *
 * Un livret n'est pas alimenté par magie — il l'est depuis un compte courant,
 * presque toujours le même. Quand l'utilisateur écrit « mon Livret A est passé
 * de 2 000 à 2 500 », il ne dit pas « 500 € sont apparus » mais « j'ai viré
 * 500 € depuis mon courant ». Cette fonction fait ce virement à sa place, dans
 * les deux sens : un livret qui baisse rend l'argent au compte lié.
 *
 * Elle ne s'applique QU'À la modification d'un compte isolé. Dans la Màj
 * rapide, l'utilisateur recopie les soldes réels de sa banque : les deux
 * chiffres sont déjà justes, et déplacer quoi que ce soit en plus contredirait
 * ce qu'il vient de taper.
 *
 * @param comptes  liste AVANT modification
 * @param modifie  le compte tel qu'il vient d'être saisi (id, solde, lieId…)
 * @returns {Array} la liste à écrire — le compte modifié, et le compte lié
 *          ajusté du même montant en sens inverse. Somme totale inchangée.
 */
export function appliquerLienLivret(comptes = [], modifie = null) {
  const liste = comptes || []
  if (!modifie?.id) return liste
  const remplace = liste.map((c) => (c.id === modifie.id ? modifie : c))
  const avant = liste.find((c) => c.id === modifie.id)
  if (!avant || !modifie.lieId || modifie.lieId === modifie.id) return remplace
  const delta = Math.round((toNum(modifie.solde) - toNum(avant.solde)) * 100) / 100
  if (!delta) return remplace
  if (!liste.some((c) => c.id === modifie.lieId)) return remplace // compte lié supprimé depuis
  return remplace.map((c) =>
    c.id === modifie.lieId
      ? { ...c, solde: Math.round((toNum(c.solde) - delta) * 100) / 100 }
      : c
  )
}

/**
 * ❓ Un livret qui monte sans que son compte lié baisse.
 *
 * La Màj rapide attrape l'argent qui DISPARAÎT (baisse du courant → dépense)
 * mais pas celui qui APPARAÎT. Sur un compte courant c'est normal — c'est un
 * salaire. Sur un livret, non : un livret ne reçoit pas de salaire, il reçoit
 * un virement. Une hausse inexpliquée y est donc presque toujours l'oubli de
 * baisser le compte d'où l'argent est venu, et 500 € se créeraient à partir de
 * rien.
 *
 * ⚠️ On SIGNALE, on ne corrige pas. Dans cet écran l'utilisateur recopie les
 * soldes réels de sa banque : appliquer le lien automatiquement écraserait un
 * chiffre vrai par un chiffre inventé. Et rien n'est dit tant que rien ne
 * cloche — un avertissement qui s'affiche quand tout va bien, on apprend à le
 * fermer sans le lire.
 *
 * @param comptes      liste actuelle (avec type, lieId, solde)
 * @param soldesById   soldes saisis à l'écran, par id
 * @returns [{ livretId, livretNom, lieId, lieNom, montant, soldeLiePropose }]
 */
export function versementsInexpliques(comptes = [], soldesById = {}) {
  const liste = comptes || []
  const saisi = (c) => (soldesById[c.id] != null ? toNum(soldesById[c.id]) : toNum(c.solde))
  const alertes = []
  for (const livret of liste) {
    if (livret.type !== 'Épargne' || !livret.lieId) continue
    const lie = liste.find((c) => c.id === livret.lieId)
    if (!lie) continue
    const hausse = saisi(livret) - toNum(livret.solde)
    if (hausse <= 0) continue
    // La baisse du compte lié explique d'autant la hausse : celui qui a saisi
    // ses deux vrais soldes après un virement ne doit RIEN voir.
    const baisseLie = Math.max(0, toNum(lie.solde) - saisi(lie))
    const montant = Math.round((hausse - baisseLie) * 100) / 100
    if (montant < 1) continue // sous 1 €, c'est de l'arrondi
    alertes.push({
      livretId: livret.id,
      livretNom: livret.nom,
      lieId: lie.id,
      lieNom: lie.nom,
      montant,
      // Ce que deviendrait le compte lié si l'argent en venait bien : proposé
      // dans le champ, jamais écrit d'office — l'utilisateur reste maître.
      soldeLiePropose: Math.round((saisi(lie) - montant) * 100) / 100,
    })
  }
  return alertes
}

/**
 * 🔄 RÉGULARISATION : ce qui a disparu des comptes sans être noté.
 *
 * Tout le monde n'a pas la patience de saisir ses dépenses. Beaucoup
 * corrigeront simplement leur solde en recopiant celui de la banque — et ce
 * geste-là dit quelque chose : entre les deux relevés, de l'argent est parti.
 * On l'enregistre donc comme une dépense, ce qui fait converger les deux
 * façons de se servir de l'app :
 *
 *   • noter ses dépenses    → le solde baisse tout seul
 *   • corriger son solde    → la différence devient une dépense
 *
 * Dans les deux cas le budget du mois reste juste, et celui qui fait les deux
 * ne compte rien en double : s'il note ses 50 € puis recopie un solde déjà
 * baissé de 50 €, l'écart est nul et rien ne s'ajoute.
 *
 * Le calcul porte sur la SOMME de tous les comptes, jamais sur un seul : sans
 * ça, un virement du courant vers le livret passerait pour une dépense alors
 * que l'argent est toujours là. Les comptes ajoutés ou supprimés sont ignorés
 * — ouvrir un livret n'est pas gagner de l'argent, le fermer n'est pas en
 * perdre.
 *
 * ⚠️ Et seule la baisse des comptes COURANTS peut devenir une dépense. Un
 * livret ne se dépense pas : on le vide vers un autre compte, on ferme un
 * produit, on déplace son argent hors de l'app — aucun de ces gestes n'est de
 * la consommation. Compter la baisse d'un livret comme du loisir gonflait le
 * budget de sommes qui n'avaient jamais été dépensées. Le montant retenu est
 * donc le plus petit des deux : ce qui a disparu au total, et ce qui a
 * effectivement quitté les comptes courants.
 *
 * Conséquence assumée : quelqu'un qui paie une grosse facture en puisant à la
 * fois sur son courant et sur son livret ne verra que la part du courant. On
 * préfère sous-compter une dépense réelle qu'en inventer une qui n'a pas eu
 * lieu — une fausse dépense fausse le budget ET ne peut pas s'annuler
 * proprement, puisque la supprimer recréditerait un solde que l'utilisateur
 * venait de corriger à la main.
 *
 * Le compte RESPONSABLE est le compte courant qui a le plus baissé : c'est lui
 * qu'il faudra recréditer si l'utilisateur supprime la dépense. Sans cette
 * information, supprimer une régularisation laisserait le solde faux — et
 * supprimer doit toujours vouloir dire ANNULER.
 *
 * @returns {{montant: number, compteId: string|null}|null} null si rien n'a
 *          bougé, si le total a augmenté (une paie n'est pas une dépense), si
 *          la baisse ne vient que de l'épargne, ou si l'écart est négligeable.
 */
export function regularisation(avant = [], apres = []) {
  const soldesAvant = new Map((avant || []).map((c) => [c.id, toNum(c.solde)]))
  let delta = 0
  let deltaCourants = 0
  let pire = null
  for (const c of apres || []) {
    if (!soldesAvant.has(c.id)) continue // compte ajouté depuis : pas un mouvement
    const d = toNum(c.solde) - soldesAvant.get(c.id)
    delta += d
    if (c.type === 'Épargne') continue
    deltaCourants += d
    if (d < 0 && (!pire || d < pire.d)) pire = { id: c.id, d }
  }
  const disparu = Math.min(-delta, -deltaCourants)
  const montant = Math.round(disparu * 100) / 100
  // Sous 1 €, c'est de l'arrondi ou une correction de centimes : en faire une
  // ligne de dépense polluerait le journal pour rien.
  return montant >= 1 ? { montant, compteId: pire?.id || null } : null
}

/** Compte à débiter par défaut : le premier compte courant, sinon le premier. */
export function compteParDefaut(comptes = []) {
  const courant = (comptes || []).find((c) => c.type === 'Courant')
  return (courant || (comptes || [])[0])?.id || null
}

/**
 * Purge des mois anciens : passé un certain âge, le détail n'apporte plus rien
 * (l'historique porte déjà le total du mois) et ferait gonfler le document
 * Firestore sans fin. Renvoie null s'il n'y a rien à retirer.
 */
export function purgerAnciennesDepenses(depenses = [], { moisGardes = 13, today = new Date() } = {}) {
  const limite = new Date(today.getFullYear(), today.getMonth() - moisGardes, 1)
  const limiteCle = monthKey(iso(limite))
  const gardees = (depenses || []).filter((d) => monthKey(d.date) >= limiteCle)
  return gardees.length === (depenses || []).length ? null : gardees
}
