// Analyse de PLUSIEURS relevés à la fois — fonctions PURES, testées.
//
// Pourquoi plusieurs relevés ? Parce qu'un seul mois ment. Une prime, des
// vacances, un mois à deux salaires : n'importe quel mois isolé donne une image
// fausse de ce qu'on gagne et de ce qu'on dépense vraiment.
//
// Deux idées ici :
//
// 1. Un relevé va du 21 au 21. Il ne dit donc rien d'un mois de calendrier —
//    mais DEUX relevés qui se suivent couvrent juin en entier. On recolle les
//    opérations bout à bout, puis on ne calcule que sur les mois COMPLÈTEMENT
//    couverts. Faute de mois complet (un seul relevé), on retombe sur la
//    période du relevé ramenée à un mois de 30,44 jours.
//
// 2. On ne se contente pas d'une moyenne : on montre le mois le plus bas et le
//    plus haut. C'est ce qui permet de choisir entre « compter sur la moyenne »
//    et « compter sur le pire mois » quand les revenus bougent.

import { summarize, toMonthly, daysBetween } from './statementCategories'

const jourApres = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

// « 2026-06 » → « 2026-06-01 » / « 2026-06-30 »
const debutDeMois = (mois) => `${mois}-01`
export const finDeMois = (mois) => {
  const [y, m] = String(mois).split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)
}

// Recolle les périodes qui se touchent (fin d'un relevé = début du suivant, ou
// à un jour près) en intervalles continus.
export function fusionnerPeriodes(periodes) {
  const tries = [...periodes].sort((a, b) => a.du.localeCompare(b.du))
  const out = []
  for (const p of tries) {
    const dernier = out[out.length - 1]
    if (dernier && p.du <= jourApres(dernier.au)) {
      if (p.au > dernier.au) dernier.au = p.au
    } else out.push({ ...p })
  }
  return out
}

// Mois de calendrier entièrement contenus dans un même intervalle continu
export function moisComplets(intervalles) {
  const mois = new Set()
  for (const iv of intervalles) {
    const [y0, m0] = iv.du.slice(0, 7).split('-').map(Number)
    const [y1, m1] = iv.au.slice(0, 7).split('-').map(Number)
    for (let n = y0 * 12 + m0 - 1; n <= y1 * 12 + m1 - 1; n++) {
      const key = `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`
      if (iv.du <= debutDeMois(key) && iv.au >= finDeMois(key)) mois.add(key)
    }
  }
  return [...mois].sort()
}

// À quel compte appartient ce relevé ? (identifiant lu dans le document)
const cle = (r) => r.compte || '?'
// Deux relevés identiques (même compte, même période, même solde final) = le
// même document déposé deux fois
const signature = (r) => `${cle(r)}|${r.periode?.du}|${r.periode?.au}|${r.soldeFinal?.montant}`

/**
 * Trie les relevés déposés : garde ceux qui s'enchaînent, écarte les doublons
 * et ceux dont la période chevauche un relevé DU MÊME COMPTE (sinon les
 * opérations de la zone commune seraient comptées deux fois).
 *
 * ⚠️ Deux relevés de comptes DIFFÉRENTS sur la même période ne se chevauchent
 * pas : c'est même exactement ce qu'on veut quand on a plusieurs banques. Les
 * confondre revenait à jeter la moitié de ses relevés sans le dire.
 */
export function trierReleves(releves) {
  const gardes = []
  const rejets = []
  const vus = new Set()
  for (const r of [...releves].sort((a, b) => a.periode.du.localeCompare(b.periode.du))) {
    const sig = signature(r)
    if (vus.has(sig)) {
      rejets.push({ releve: r, raison: 'doublon' })
      continue
    }
    const chevauche = gardes.some(
      (g) => cle(g) === cle(r) && r.periode.du < g.periode.au && g.periode.du < r.periode.au
    )
    if (chevauche) {
      rejets.push({ releve: r, raison: 'chevauchement' })
      continue
    }
    vus.add(sig)
    gardes.push(r)
  }
  return { gardes, rejets }
}

/**
 * Mois entièrement couverts par TOUS les comptes déposés.
 * Si un compte s'arrête au 21 avril et l'autre couvre tout avril, avril n'est
 * pas un mois complet : il manquerait dix jours de dépenses sur le premier, et
 * la moyenne serait tirée vers le bas sans que rien ne le signale.
 */
export function moisCouvertsParTous(gardes) {
  const parCompte = new Map()
  for (const r of gardes) {
    if (!parCompte.has(cle(r))) parCompte.set(cle(r), [])
    parCompte.get(cle(r)).push(r.periode)
  }
  let commun = null
  for (const periodes of parCompte.values()) {
    const mois = new Set(moisComplets(fusionnerPeriodes(periodes)))
    commun = commun == null ? mois : new Set([...commun].filter((m) => mois.has(m)))
  }
  return [...(commun || [])].sort()
}

const stat = (valeurs) => {
  if (!valeurs.length) return { moy: 0, min: 0, max: 0 }
  const somme = valeurs.reduce((s, v) => s + v, 0)
  return { moy: somme / valeurs.length, min: Math.min(...valeurs), max: Math.max(...valeurs) }
}

const POSTES = ['revenus', 'obligatoire', 'loisirs', 'versInvest', 'aVerifier', 'reste']

/**
 * Analyse l'ensemble des relevés déposés.
 *
 * @returns {{
 *   gardes: Array, rejets: Array,
 *   couverture: Array<{du: string, au: string}>,
 *   mois: Array<{mois: string, complet: boolean, revenus, obligatoire, loisirs, versInvest, reste}>,
 *   moisComplets: string[],
 *   base: 'mois'|'periode',   // sur quoi les moyennes sont calculées
 *   stats: Record<string, {moy: number, min: number, max: number}>,
 *   lignes: Array,            // toutes les opérations classées (écran de relecture)
 * }}
 */
export function agreger(releves, regles = {}, mesComptes = []) {
  const { gardes, rejets } = trierReleves(releves || [])
  const vide = {
    gardes, rejets, couverture: [], mois: [], moisComplets: [], comptes: [], base: 'periode',
    stats: Object.fromEntries(POSTES.map((k) => [k, { moy: 0, min: 0, max: 0 }])), lignes: [],
  }
  if (!gardes.length) return vide

  const couverture = fusionnerPeriodes(gardes.map((r) => r.periode))
  const complets = moisCouvertsParTous(gardes)
  // Ce qui est propre à la personne : son nom vient des relevés eux-mêmes, ses
  // comptes de l'app. Rien n'est écrit en dur pour un utilisateur donné.
  const ctx = { titulaire: gardes.map((r) => r.titulaire).find(Boolean) || null, mesComptes }
  const lignes = summarize(gardes.flatMap((r) => r.operations), regles, ctx).lignes

  // Découpage par mois de calendrier
  const parMois = new Map()
  for (const l of lignes) {
    const key = String(l.date).slice(0, 7)
    if (!parMois.has(key)) parMois.set(key, [])
    parMois.get(key).push(l)
  }
  const mois = [...parMois.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, ops]) => {
      const s = summarize(ops, regles, ctx)
      return { mois: key, complet: complets.includes(key), ...Object.fromEntries(POSTES.map((k) => [k, s[k]])) }
    })

  // Base de calcul : les mois complets si on en a, sinon la période couverte
  // ramenée à un mois standard (cas d'un relevé unique 21 → 21).
  if (complets.length) {
    const retenus = mois.filter((m) => m.complet)
    return {
      ...vide, couverture, mois, moisComplets: complets, lignes, base: 'mois',
      comptes: [...new Set(gardes.map(cle))],
      stats: Object.fromEntries(POSTES.map((k) => [k, stat(retenus.map((m) => m[k]))])),
    }
  }

  const jours = couverture.reduce((s, iv) => s + daysBetween(iv.du, iv.au), 0)
  const global = summarize(lignes, regles, ctx)
  return {
    ...vide, couverture, mois, moisComplets: [], lignes, base: 'periode',
    comptes: [...new Set(gardes.map(cle))],
    stats: Object.fromEntries(
      POSTES.map((k) => {
        const v = toMonthly(global[k], jours)
        return [k, { moy: v, min: v, max: v }]
      })
    ),
  }
}

/**
 * Chiffres à retenir selon la posture choisie.
 * « prudent » = on compte sur le mois où on a le moins gagné et le plus dépensé.
 * C'est la bonne posture quand les revenus bougent : mieux vaut se tromper en
 * plaçant trop peu qu'en se retrouvant à découvert.
 */
export function retenir(stats, prudent = false) {
  return {
    revenus: Math.round(prudent ? stats.revenus.min : stats.revenus.moy),
    obligatoire: Math.round(prudent ? stats.obligatoire.max : stats.obligatoire.moy),
    loisirs: Math.round(prudent ? stats.loisirs.max : stats.loisirs.moy),
  }
}

/**
 * Budget plaisir tenable, compte tenu de ce qu'on veut placer chaque mois.
 *
 * Le relevé MESURE ce qu'on dépense ; un budget est une DÉCISION. Recopier le
 * constaté revient à graver ses habitudes dans le marbre : si les sorties
 * mangent tout le reste, l'app en conclut qu'il n'y a rien à placer et le
 * Conseiller se tait — alors que le problème n'est pas le manque d'argent,
 * c'est l'arbitrage.
 *
 *     revenu − obligatoire − ce qu'on veut placer = ce qui reste pour le plaisir
 *
 * Deux règles :
 *   • on ne propose JAMAIS un budget supérieur au constaté (dépenser moins que
 *     prévu n'est pas une raison de se donner la permission de dépenser plus) ;
 *   • le montant constaté reste affiché à côté, avec l'effort à fournir. Baisser
 *     le budget ne fait pas baisser les dépenses : c'est un objectif, pas un
 *     résultat — et le contrôle de réalité du tableau de bord le rappellera si
 *     les dépenses réelles s'en écartent.
 *
 * @returns {{constate, recommande, effort, epargneActuelle, suffisant}}
 */
export function ajusterLoisirs({ revenus = 0, obligatoire = 0, loisirs = 0, epargneVoulue = 0 }) {
  const pourLePlaisir = Math.max(0, revenus - obligatoire - Math.max(0, epargneVoulue))
  const recommande = Math.min(loisirs, pourLePlaisir)
  return {
    constate: Math.round(loisirs),
    recommande: Math.round(recommande),
    effort: Math.round(Math.max(0, loisirs - pourLePlaisir)),
    epargneActuelle: Math.round(revenus - obligatoire - loisirs),
    suffisant: loisirs <= pourLePlaisir,
  }
}

// Objectif d'épargne proposé par défaut : celui déjà fixé dans l'app s'il
// existe, sinon 20 % du revenu — le repère le plus courant, et un point de
// départ que l'utilisateur ajuste.
export function epargneParDefaut(objectifs, revenus) {
  const fixe = Number(objectifs?.epargneMensuelle)
  if (Number.isFinite(fixe) && fixe > 0) return Math.round(fixe)
  return Math.round(Math.max(0, revenus) * 0.2)
}

/**
 * Avertissements AVANT d'écrire dans les objectifs.
 *
 * Les relevés déposés ne vivent que le temps de la fenêtre : rien n'est
 * conservé entre deux imports (c'est le prix de la promesse « ton relevé n'est
 * pas enregistré »). Conséquence : déposer un seul compte remplace des chiffres
 * établis sur TOUS les comptes par des chiffres établis sur UN SEUL. Les
 * revenus s'effondrent, le Conseiller croit qu'il n'y a plus rien à placer, et
 * rien ne le signale.
 *
 * On ne bloque pas — l'utilisateur a le droit de vouloir exactement ça — mais
 * on le dit avant, pas après.
 *
 * @returns {Array<{titre: string, detail: string}>}
 */
export function alertesEnregistrement({ valeurs, objectifs = {}, nbComptesApp = 0, nbComptesReleves = 0 } = {}) {
  const out = []

  if (nbComptesApp > 1 && nbComptesReleves > 0 && nbComptesReleves < nbComptesApp) {
    out.push({
      titre: `Ces chiffres ne portent que sur ${nbComptesReleves} compte${nbComptesReleves > 1 ? 's' : ''} sur ${nbComptesApp}`,
      detail:
        "Les relevés déposés ne couvrent pas toutes tes banques : ce que tu gagnes et dépenses ailleurs n'est pas compté. Dépose aussi les autres relevés dans la même fenêtre — l'app ne garde rien d'un import à l'autre.",
    })
  }

  const chute = (nouveau, ancien) => Number(ancien) > 0 && nouveau < Number(ancien) * 0.6
  const postes = [
    ['revenus', 'revenuMensuel', 'Ton revenu'],
    ['obligatoire', 'coutVieMensuel', 'Ton coût de la vie'],
    ['loisirs', 'budgetLoisirs', 'Ton budget plaisir'],
  ]
  for (const [k, champ, label] of postes) {
    if (chute(valeurs?.[k] ?? 0, objectifs?.[champ])) {
      out.push({
        titre: `${label} passerait de ${Math.round(objectifs[champ])} € à ${Math.round(valeurs[k])} €`,
        detail:
          "Une baisse de cette ampleur vient presque toujours d'un import incomplet. Vérifie que tous tes relevés sont dans la liste avant d'enregistrer.",
      })
    }
  }
  return out
}
