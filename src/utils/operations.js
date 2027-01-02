// Les opérations nommées sur le document utilisateur (M1,
// docs/specs/synchro-multi-appareils.md).
//
// Toute modification d'une liste est une opération : un NOM et des ARGUMENTS
// sérialisables, qui fixent tout ce qui doit l'être (identifiants, dates).
// Elle entre dans la file de l'appareil (enregistrée, rejouée au besoin), et
// ne s'écrit que par transaction, sur la version à jour du serveur (M2, M3).
//
// Chaque opération est une fonction pure `(document, arguments) → partiel`,
// ou null quand il n'y a rien à écrire. Elle est REJOUABLE sans effet double
// (Q10) : un ajout est gardé par son identifiant, et un débit ou un crédit de
// compte ne se fait que si l'élément qui le porte est ajouté ou retiré à cet
// instant. Une date passée en argument (`today`, chaîne ISO) remplace
// l'horloge : rejouée à minuit, l'opération calcule la même chose (Q15).
import { cashImpact, computeGlobal } from './calculations'
import {
  moisLePlusRecent,
  ajouterDepense as ajouterLigneDepense,
  appliquerLienLivret,
  compteParDefaut,
  debiterCompte,
  echeancesAAppliquer,
  journaliserApplication,
  purgerAnciennesDepenses,
  regularisation,
  sansRattrapage,
  supprimerDepense as retirerLigneDepense,
  virement as virementEntreComptes,
} from './depensesMois'
import { contientId } from './documentUtilisateur'
import { monthKey, todayISO, toNum } from './format'
import { fusionnerHistorique } from './historyRebuild'
import { listerMisesDeCote } from './misesDeCote'

const date = (iso) => (iso ? new Date(iso) : new Date())
const remplacer = (liste, id, champs) => (liste || []).map((x) => (x.id === id ? { ...x, ...champs } : x))
const sortAsc = (list) => [...list].sort((a, b) => String(a.date).localeCompare(String(b.date)))

// ---------------------------------------------------------------------------
// Comptes

// Les nouveaux soldes et, si le total a baissé, la différence notée en
// dépense. Rejouée sur une version qui porte déjà ces soldes, elle ne voit
// plus de baisse : pas de seconde dépense.
function ecritureComptes(d, suivants, depense, today) {
  const reg = contientId(d.depenses, depense.id) ? null : regularisation(d.comptes, suivants)
  if (!reg) return { comptes: suivants }
  const depenses = ajouterLigneDepense(d.depenses || [], {
    ...depense,
    montant: reg.montant,
    libelle: 'Dépenses non détaillées',
    // Le compte qui a le plus baissé : la supprimer doit lui rendre l'argent,
    // sinon « supprimer » ne voudrait pas dire « annuler ».
    compteId: reg.compteId,
    auto: true,
  })
  return {
    comptes: suivants,
    ...(depenses ? { depenses: purgerAnciennesDepenses(depenses, { today: date(today) }) || depenses } : {}),
  }
}

// Assez pour reconnaître un rejeu, qui suit toujours de près le virement.
const VIREMENTS_GARDES = 20

/**
 * Les champs d'un compte, posés sur le compte du serveur. La trace des
 * virements reste toujours celle du serveur (Q22). Un livret lié tire son
 * argent du compte désigné : appliquerLienLivret ajoute le mouvement miroir.
 */
export const comptesApresModification = (comptes, champs) => {
  const surServeur = (comptes || []).find((c) => c.id === champs.id)
  const { virements: _jamais, ...sansTrace } = champs
  return appliquerLienLivret(comptes, surServeur ? { ...surServeur, ...sansTrace } : sansTrace)
}

/** Nouveaux soldes par id (Màj rapide), avec la même règle. */
export const comptesApresSoldes = (comptes, soldesById) =>
  (comptes || []).map((c) => (soldesById[c.id] != null ? { ...c, solde: toNum(soldesById[c.id]) } : c))

/** La régularisation que montrerait cette modification sur `comptes` (pour le dire à l'écran). */
export const montantRegularise = (comptes, suivants) => regularisation(comptes, suivants)?.montant || 0

// ---------------------------------------------------------------------------
// Historique : la photo du mois

const SNAPSHOT_KEYS = ['liquidites', 'bourse', 'crypto', 'trading', 'actions']

/**
 * Ce qu'un snapshot retient d'un mois. Les quatre clés du schéma v1 ne
 * bougent pas ; s'y ajoutent `actions` (les actions en direct) et `details`
 * (chaque ligne détenue et son montant, pour que la courbe montre la même
 * chose que le donut).
 * La paie du mois suivant déjà reçue est retirée des liquidités et notée dans
 * `paieMiseAPart` : un chiffre différent des soldes doit dire pourquoi.
 */
export const valeursDuMois = (g) => ({
  liquidites: Math.round(g.liquidites - toNum(g.paieMoisSuivant?.montant)),
  ...(g.paieMoisSuivant?.montant > 0 ? { paieMiseAPart: Math.round(g.paieMoisSuivant.montant) } : {}),
  bourse: Math.round(g.valBourse),
  crypto: Math.round(g.valCrypto),
  // La clé v1 reprend du service : c'est la balance du carnet de trading.
  trading: Math.round(toNum(g.trading?.balance)),
  actions: Math.round(g.valActions),
  details: (g.details || []).map((d) => ({ id: d.id, nom: d.nom, poche: d.poche, symbole: d.symbole || '', montant: Math.round(d.montant) })),
})

/** La photo `entry` du mois correspond-elle aux valeurs `values` ? */
export const memePhoto = (entry, values) =>
  !!entry &&
  JSON.stringify(entry.details || []) === JSON.stringify(values.details) &&
  toNum(entry.paieMiseAPart) === toNum(values.paieMiseAPart) &&
  SNAPSHOT_KEYS.every((k) => Math.round(toNum(entry[k])) === values[k])

/**
 * Ce qu'une correction à la main garde de la photo d'origine : le détail des
 * placements et la part d'actions, que le formulaire ne renvoie pas. Seulement
 * si la bourse et la crypto n'ont pas bougé : sinon leur somme contredirait le
 * total saisi, et l'estimation sur ce nouveau total est plus juste.
 */
const detailEncoreJuste = (h, entree) => {
  if (['bourse', 'crypto'].some((k) => toNum(h[k]) !== toNum(entree[k]))) return {}
  return Object.fromEntries(['actions', 'details'].filter((k) => h[k] !== undefined).map((k) => [k, h[k]]))
}

/** Une entrée corrigée à la main, avec ce que la photo d'origine dit encore de juste. */
const corrigerPhoto = (h, entree) => {
  // Liquidités saisies à la main : la paie mise à part n'explique plus l'écart
  // avec les soldes, la mention part avec l'ancien montant.
  const { paieMiseAPart: _mention, ...saisie } = entree
  const mention = h.paieMiseAPart !== undefined && toNum(h.liquidites) === toNum(entree.liquidites)
  return { ...detailEncoreJuste(h, entree), ...saisie, ...(mention ? { paieMiseAPart: h.paieMiseAPart } : {}) }
}

// ---------------------------------------------------------------------------
// Cours

const change = (avant, apres) => apres != null && Math.abs(toNum(avant) - apres) > 0.000001

/**
 * Ce qu'un cours reçu ({ price, at }) doit écrire dans sa section ou son
 * support, ou null s'il n'y a rien à écrire.
 * ⚠️ On n'écrit QUE ce qui a vraiment changé. Un cours identique réécrit chaque
 * minute, c'est une écriture Firestore par minute et par onglet ouvert — pour
 * rien. `suivreHeure` : une cotation plus récente au même cours s'écrit
 * (bourse) ; pas pour la crypto, dont l'heure est celle de la réponse. Un
 * cours coté AVANT le cours connu ne s'écrit jamais : le chiffre affiché
 * reculerait dans le temps.
 */
export function coursAEcrire(avant, recu, { suivreHeure = true } = {}) {
  if (!recu) return null
  if (recu.at && avant?.coursAt && Date.parse(recu.at) < Date.parse(avant.coursAt)) return null
  if (change(avant?.cours, recu.price)) return { cours: recu.price, coursAt: recu.at ?? null }
  if (suivreHeure && recu.at && recu.at !== avant?.coursAt) return { coursAt: recu.at }
  return null
}

// ---------------------------------------------------------------------------
// Journaux d'achats (sections v1 et supports personnalisés « inv:<id> »)

const CUSTOM = 'inv:'
const journalDe = (d, sectionKey) =>
  (String(sectionKey).startsWith(CUSTOM)
    ? d.investissements.find((i) => i.id === sectionKey.slice(CUSTOM.length))?.items
    : d[sectionKey]?.items) || []
const ecritureJournal = (d, sectionKey, items) =>
  String(sectionKey).startsWith(CUSTOM)
    ? { investissements: remplacer(d.investissements, sectionKey.slice(CUSTOM.length), { items }) }
    : { [sectionKey]: { items } }

// ---------------------------------------------------------------------------
// Trading

const carnet = (d) => d.trading || { mouvements: [], resultats: [] }

// ---------------------------------------------------------------------------
// Le registre

/** @type {Record<string, (d: any, args: any) => any>} */
const OPERATIONS = {
  // — Comptes —
  ajouterCompte: (d, { compte }) => (contientId(d.comptes, compte.id) ? null : { comptes: [...d.comptes, compte] }),
  supprimerCompte: (d, { id }) => ({ comptes: d.comptes.filter((c) => c.id !== id) }),
  // Champs d'un compte (formulaire) : seuls ceux qui sont donnés (Q25, Q29)
  modifierCompte: (d, { champs, depense, today }) =>
    ecritureComptes(d, comptesApresModification(d.comptes, champs), depense, today),
  modifierSoldes: (d, { soldesById, depense, today }) =>
    ecritureComptes(d, comptesApresSoldes(d.comptes, soldesById), depense, today),
  // Un virement n'a pas de ligne à lui : son identifiant est noté sur le
  // compte débité (`virements`, les derniers seulement), c'est cette trace
  // qui empêche un rejeu de le faire deux fois.
  virement: (d, { id, deId, versId, montant }) => {
    const de = d.comptes.find((c) => c.id === deId)
    if ((de?.virements || []).includes(id)) return null
    const suivants = virementEntreComptes(d.comptes, { deId, versId, montant })
    if (!suivants) return null
    return {
      comptes: suivants.map((c) =>
        c.id === deId ? { ...c, virements: [...(c.virements || []), id].slice(-VIREMENTS_GARDES) } : c
      ),
    }
  },

  // — Dépenses —
  // Toute dépense DÉBITE un compte : déjà enregistrée, ni seconde ligne ni second débit.
  ajouterDepense: (d, { id, date: jour, montant, libelle, compteId, today }) => {
    if (contientId(d.depenses, id)) return null
    const cible = compteId || compteParDefaut(d.comptes)
    const liste = ajouterLigneDepense(d.depenses, { id, date: jour, montant, libelle, compteId: cible })
    if (!liste) return null
    const majComptes = debiterCompte(d.comptes, cible, montant)
    return {
      // Purge opportuniste : le détail des vieux mois ne sert plus (l'historique
      // porte le total) et ferait grossir le document indéfiniment.
      depenses: purgerAnciennesDepenses(liste, { today: date(today) }) || liste,
      ...(majComptes ? { comptes: majComptes } : {}),
    }
  },
  // Supprimer REND l'argent, sauf une régularisation qu'on annule sans
  // recréditer. Déjà supprimée ailleurs : rien, et rien à recréditer.
  supprimerDepense: (d, { id, recrediter }) => {
    const dep = d.depenses.find((x) => x.id === id)
    if (!dep) return null
    const majComptes = recrediter ? debiterCompte(d.comptes, dep.compteId, -dep.montant) : null
    return { depenses: retirerLigneDepense(d.depenses, id), ...(majComptes ? { comptes: majComptes } : {}) }
  },
  // sansRattrapage : une échéance dont le jour est déjà passé ne se rattrape
  // pas sur le mois en cours — elle a été payée avant qu'on en parle à l'app.
  ajouterRecurrente: (d, { recurrente, today }) =>
    contientId(d.recurrentes, recurrente.id)
      ? null
      : {
          recurrentes: [
            ...d.recurrentes,
            sansRattrapage({ actif: true, compteId: compteParDefaut(d.comptes), ...recurrente }, date(today)),
          ],
        },
  modifierRecurrente: (d, { id, partial, today }) => ({
    recurrentes: d.recurrentes.map((r) => {
      if (r.id !== id) return r
      const suivant = { ...r, ...partial }
      // Changer le jour ou réactiver une ligne rouvre la même question qu'à
      // la création : rien ne dit que le prélèvement de ce mois a eu lieu.
      return partial.jour != null || partial.actif === true ? sansRattrapage(suivant, date(today)) : suivant
    }),
  }),
  supprimerRecurrente: (d, { id }) => ({ recurrentes: d.recurrentes.filter((r) => r.id !== id) }),
  // Les échéances dues, prélevées sur la version du SERVEUR : deux appareils
  // ouverts le même jour relisent le même `dernierApplique`, le second ne
  // trouve plus rien à débiter (Q5).
  prelevement: (d, { today }) => {
    const maintenant = date(today)
    const dues = echeancesAAppliquer(d.recurrentes, maintenant)
    if (!dues.length) return null
    const aujourdhui = todayISO(maintenant)
    const mois = monthKey(aujourdhui)
    let majComptes = d.comptes
    let journal = d.recurrentesAppliquees || []
    for (const r of dues) {
      const apres = debiterCompte(majComptes, r.compteId, r.montant)
      if (apres) majComptes = apres
      // La preuve du prélèvement ; son id ne dépend que de l'échéance et du mois.
      journal = journaliserApplication(journal, {
        id: `j${r.id}-${mois}`,
        recurrenteId: r.id,
        libelle: r.libelle,
        montant: r.montant,
        compteId: r.compteId,
        date: aujourdhui,
      })
    }
    const aAppliquer = new Set(dues.map((r) => r.id))
    return {
      // Jamais en arrière (M11)
      recurrentes: d.recurrentes.map((r) =>
        aAppliquer.has(r.id) ? { ...r, dernierApplique: moisLePlusRecent(r.dernierApplique, mois) } : r
      ),
      recurrentesAppliquees: purgerAnciennesDepenses(journal, { today: maintenant }) || journal,
      ...(majComptes !== d.comptes ? { comptes: majComptes } : {}),
    }
  },

  // — Historique —
  ajouterEntree: (d, { entree }) =>
    contientId(d.historique, entree.id) ? null : { historique: sortAsc([...d.historique, entree]) },
  modifierEntree: (d, { entree }) => ({
    historique: sortAsc(d.historique.map((h) => (h.id === entree.id ? corrigerPhoto(h, entree) : h))),
  }),
  supprimerEntree: (d, { id }) => ({ historique: d.historique.filter((h) => h.id !== id) }),
  // La photo du mois se compare à celle du SERVEUR : identique, rien n'est
  // écrit — sans quoi deux appareils se la renverraient sans fin (Q6).
  // Rejouée après la fin de son mois, elle n'écrit rien : la photo de fin de
  // mois est déjà prise, et les valeurs d'aujourd'hui ne sont plus les siennes
  // (M11). `moisCourant` vient du contexte de la transaction ; c'est la seule
  // garde — une entrée saisie à la main pour un mois futur n'empêche pas la
  // photo du mois en cours.
  photoDuMois: (d, { mois, entree }, { moisCourant } = {}) => {
    if (moisCourant && moisCourant > mois) return null
    const values = valeursDuMois(computeGlobal(d))
    if (memePhoto(d.historique.find((h) => monthKey(h.date) === mois), values)) return null
    return {
      historique: sortAsc([...d.historique.filter((h) => monthKey(h.date) !== mois), { ...entree, ...values }]),
    }
  },
  // La paie déclarée reçue (ou annulée : tout à null) ET la photo du mois qui
  // en tient compte, d'un seul geste : déclarer est souvent le dernier geste
  // du 31 au soir, et l'app fermée aussitôt laisserait sinon une photo fausse
  // figée par le changement de mois.
  declarerPaie: (d, { recueLe, montant, mois, entree }, contexte) => {
    const objectifs = { ...d.objectifs, paieRecueLe: recueLe, paieRecueMontant: montant }
    return { objectifs, ...OPERATIONS.photoDuMois({ ...d, objectifs }, { mois, entree }, contexte) }
  },
  // Mois passés reconstitués depuis un relevé, fusionnés dans l'historique du serveur
  reconstituerHistorique: (d, { entrees }) => ({ historique: fusionnerHistorique(d.historique, entrees) }),

  // — Investissements —
  // `compteId` : compte débité (achat) ou crédité (vente) dans la MÊME écriture
  // que l'opération, et seulement si elle y entre à cet instant.
  ajouterAchat: (d, { sectionKey, item, compteId }) => {
    const items = journalDe(d, sectionKey)
    if (contientId(items, item.id)) return null
    const delta = Math.round(cashImpact(item) * 100) / 100
    const compte = compteId && d.comptes.find((c) => c.id === compteId)
    return {
      ...ecritureJournal(d, sectionKey, [...items, item]),
      ...(compte
        ? {
            comptes: d.comptes.map((c) =>
              c.id === compteId ? { ...c, solde: Math.round((toNum(c.solde) + delta) * 100) / 100 } : c
            ),
          }
        : {}),
    }
  },
  ajouterAchats: (d, { sectionKey, items: lot }) => {
    const items = journalDe(d, sectionKey)
    const absents = lot.filter((n) => !contientId(items, n.id))
    return absents.length ? ecritureJournal(d, sectionKey, [...items, ...absents]) : null
  },
  modifierAchat: (d, { sectionKey, item }) =>
    ecritureJournal(d, sectionKey, journalDe(d, sectionKey).map((i) => (i.id === item.id ? item : i))),
  supprimerAchat: (d, { sectionKey, id }) =>
    ecritureJournal(d, sectionKey, journalDe(d, sectionKey).filter((i) => i.id !== id)),
  viderAchats: (d, { sectionKey }) => ecritureJournal(d, sectionKey, []),
  coursSupport: (d, { id, cours, coursAt }) => ({ investissements: remplacer(d.investissements, id, { cours, coursAt }) }),
  // Les cours reçus, confrontés au support le plus récent : un autre appareil
  // a pu y écrire un cours plus récent entre-temps.
  coursSupports: (d, { recus }) => {
    let ecrit = false
    const liste = d.investissements.map((inv) => {
      const e = coursAEcrire(inv, recus[inv.id], { suivreHeure: inv.type !== 'crypto' })
      if (!e) return inv
      ecrit = true
      return { ...inv, ...e }
    })
    return ecrit ? { investissements: liste } : null
  },
  ajouterSupport: (d, { support }) =>
    contientId(d.investissements, support.id) ? null : { investissements: [...d.investissements, support] },
  modifierSupport: (d, { id, partial }) => ({ investissements: remplacer(d.investissements, id, partial) }),
  supprimerSupport: (d, { id }) => ({ investissements: d.investissements.filter((i) => i.id !== id) }),

  // — Réglages et plan (la section porte une liste : sectionsMasquees) —
  // Les seuls champs changés, fusionnés avec les réglages les plus récents (Q14)
  modifierParametres: (d, { changes }) => ({ parametres: { ...d.parametres, ...changes } }),
  appliquerPlan: (d, { reglages, epargneMensuelle, plan }) => ({
    parametres: { ...d.parametres, ...reglages },
    objectifs: { ...d.objectifs, epargneMensuelle },
    plan,
  }),

  // — Mises de côté : la ligne est cherchée là où elle vit SUR LE SERVEUR —
  ajouterProjet: (d, { projet }) => (contientId(d.projets, projet.id) ? null : { projets: [...d.projets, projet] }),
  // Modifier une provision héritée la fait passer dans projets[] — une seule
  // fois : déjà migrée, c'est le projet existant qu'on modifie (Q11).
  modifierMiseDeCote: (d, { id, valeurs }) => {
    const restantes = d.provisions.filter((p) => p.id !== id)
    const sansProvision = restantes.length !== d.provisions.length ? { provisions: restantes } : {}
    if (contientId(d.projets, id)) return { projets: remplacer(d.projets, id, valeurs), ...sansProvision }
    const provision = listerMisesDeCote(d).find((l) => l.id === id && l.source === 'provisions')
    if (!provision) return null // supprimée ailleurs
    return { ...sansProvision, projets: [...d.projets, { id, montantActuel: provision.montantActuel, ...valeurs }] }
  },
  supprimerMiseDeCote: (d, { id }) => {
    const cle = ouVit(d, id)
    return cle ? { [cle]: d[cle].filter((p) => p.id !== id) } : null
  },
  deposerMiseDeCote: (d, { id, montant }) => {
    const cle = ouVit(d, id)
    return cle ? { [cle]: remplacer(d[cle], id, { montantActuel: montant }) } : null
  },
  // « C'est payé » : déjà payée (ici ou ailleurs) → rien, surtout pas un second débit.
  marquerPaye: (d, { id, montant, compteId, payeLe }) => {
    const actuelle = listerMisesDeCote(d).find((l) => l.id === id)
    if (!actuelle || actuelle.payeLe) return null
    const paye = montant != null ? Math.max(0, toNum(montant)) : actuelle.montantCible
    return {
      [actuelle.source]: remplacer(d[actuelle.source], id, { payeLe, montantPaye: paye }),
      ...(compteId
        ? { comptes: d.comptes.map((c) => (c.id === compteId ? { ...c, solde: toNum(c.solde) - paye } : c)) }
        : {}),
    }
  },
  annulerPaiement: (d, { id }) => {
    const cle = ouVit(d, id)
    return cle ? { [cle]: remplacer(d[cle], id, { payeLe: '', montantPaye: 0 }) } : null
  },
  // Permute deux projets sans date ; ne permute que si l'ordre n'est pas déjà
  // le bon — rejouée, elle ne défait rien.
  deplacerProjet: (d, { id, voisinId, direction }) => {
    const i = d.projets.findIndex((p) => p.id === id)
    const j = d.projets.findIndex((p) => p.id === voisinId)
    if (i < 0 || j < 0) return null
    if (direction < 0 ? i < j : i > j) return null
    const next = [...d.projets]
    ;[next[i], next[j]] = [next[j], next[i]]
    return { projets: next }
  },

  // — Trading —
  ajouterResultat: (d, { resultat }) =>
    contientId(carnet(d).resultats, resultat.id)
      ? null
      : { trading: { ...carnet(d), resultats: [...(carnet(d).resultats || []), resultat] } },
  // Dépôt : le compte perd le montant ; retrait : il le récupère — même écriture.
  ajouterMouvement: (d, { mouvement }) => {
    if (contientId(carnet(d).mouvements, mouvement.id)) return null
    const { compteId, type, montant } = mouvement
    const comptesApres = compteId ? debiterCompte(d.comptes, compteId, type === 'retrait' ? -montant : montant) : null
    return {
      trading: { ...carnet(d), mouvements: [...(carnet(d).mouvements || []), mouvement] },
      ...(comptesApres ? { comptes: comptesApres } : {}),
    }
  },
  // Un mouvement lié à un compte se DÉFAIT des deux côtés.
  supprimerLigneTrading: (d, { cle, id }) => {
    const t = carnet(d)
    const ligne = (t[cle] || []).find((x) => x.id === id)
    if (!ligne) return null
    const mvt = cle === 'mouvements' ? ligne : null
    const comptesApres = mvt?.compteId
      ? debiterCompte(d.comptes, mvt.compteId, mvt.type === 'retrait' ? toNum(mvt.montant) : -toNum(mvt.montant))
      : null
    return {
      trading: { ...t, [cle]: (t[cle] || []).filter((x) => x.id !== id) },
      ...(comptesApres ? { comptes: comptesApres } : {}),
    }
  },
}

function ouVit(d, id) {
  if (contientId(d.projets, id)) return 'projets'
  return contientId(d.provisions, id) ? 'provisions' : null
}

/** Vrai si une opération de ce nom existe. */
export const estOperation = (nom) => Object.hasOwn(OPERATIONS, nom)

/**
 * L'écriture partielle de l'opération `{ nom, args }` sur le document `d`,
 * ou null s'il n'y a rien à écrire.
 * @param {any} d le document (withDefaults)
 * @param {{ nom: string, args: any }} operation
 * @param {{ moisCourant?: string }} [contexte] ce que la transaction sait du
 *        moment où elle s'exécute (le mois en cours, 'YYYY-MM')
 */
export function appliquerOperation(d, { nom, args }, contexte = {}) {
  const fonction = OPERATIONS[nom]
  if (!fonction) throw new Error(`Opération inconnue : ${nom}`)
  return fonction(d, args, contexte) || null
}

// M8 : assez d'identifiants pour reconnaître une opération de l'utilisateur rejouée
const OPERATIONS_GARDEES = 500

// M14 : les opérations que l'app lance seule. Elles se protègent elles-mêmes
// (un cours plus ancien n'écrase jamais un plus récent, la photo remplace
// celle de son mois, `dernierApplique` ne recule pas) et ne s'inscrivent pas
// au registre : sinon les cours d'un appareil resté ouvert le rempliraient
// en une heure et en chasseraient les opérations de l'utilisateur.
const AUTOMATIQUES = new Set(['coursSupports', 'photoDuMois', 'prelevement'])

/**
 * M8 — une seule fois, quoi qu'il arrive entre-temps. Le document tient le
 * registre `operationsAppliquees` (les 500 derniers identifiants des
 * opérations de l'utilisateur) : une opération qui y figure déjà n'écrit
 * rien ; sinon elle s'applique et s'y inscrit, dans la même écriture. Une
 * transaction relancée, abandonnée puis aboutie, ou rejouée après d'autres
 * modifications n'a jamais d'effet double.
 * M15 : une opération de l'utilisateur sans effet s'inscrit quand même
 * (l'écriture ne touche que le registre) — rejouée plus tard, après qu'un
 * autre appareil a changé les données, elle n'agit pas.
 * M14 : une opération automatique ne s'inscrit pas ; sans effet, elle
 * n'écrit rien du tout (Q6).
 * @param {any} d le document (withDefaults)
 * @param {{ id: string, nom: string, args: any }} operation
 * @param {{ moisCourant?: string }} [contexte]
 */
export function appliquerOperationUnique(d, operation, contexte = {}) {
  if (AUTOMATIQUES.has(operation.nom)) return appliquerOperation(d, operation, contexte)
  const registre = d.operationsAppliquees || []
  if (registre.includes(operation.id)) return null
  return {
    ...appliquerOperation(d, operation, contexte),
    operationsAppliquees: [...registre, operation.id].slice(-OPERATIONS_GARDEES),
  }
}

/** L'union des registres et des identifiants donnés, dans l'ordre, sans doublon (M10). */
export const inscrireOperations = (...listes) =>
  [...new Set(listes.flatMap((l) => l || []))].slice(-OPERATIONS_GARDEES)
