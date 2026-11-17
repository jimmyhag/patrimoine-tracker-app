import { describe, expect, it } from 'vitest'
import {
  allocationCible,
  construirePlan,
  enveloppes,
  etfsPeaConnus,
  plafondRisque,
  PROFILS,
  projeter,
  reglagesDuPlan,
  resumePlan,
  supportsRecommandes,
  avancementEnveloppes,
  normaliserAlloc,
  PART_DIRECTE_MAX,
  ecartsAvecLePlan,
} from './investmentPlan'

// Le compte courant ne fait plus partie du plan : sa taille est calculée par
// l'app d'après les dépenses, pas choisie en pourcentage.
const somme = (a) => a.epargne + a.bourse + a.crypto

// Débutant type : 2 500 € de revenu, 1 200 € d'obligatoire, 400 € de plaisir,
// aucun livret, matelas visé 7 200 € (6 mois).
const debutant = {
  profil: 'equilibre',
  horizon: 20,
  revenu: 2500,
  coutVie: 1200,
  loisirs: 400,
  fondsCibleMontant: 7200,
  epargneSecurisee: 0,
  mensualiteImposee: 0,
  aDejaLivret: false,
}

describe('allocationCible', () => {
  it('donne toujours une répartition qui fait exactement 100 %', () => {
    for (const profil of Object.keys(PROFILS))
      for (const horizon of [1, 2, 3, 4, 5, 7, 8, 12, 15, 20, 40])
        expect(somme(allocationCible(profil, horizon))).toBeCloseTo(1, 10)
  })

  it("n'expose rien aux marchés sur un horizon de moins de 3 ans", () => {
    const a = allocationCible('dynamique', 2)
    expect(a.bourse).toBe(0)
    expect(a.crypto).toBe(0)
    expect(a.epargne).toBeGreaterThan(0.9)
  })

  it("l'horizon borne le profil, jamais l'inverse", () => {
    const court = allocationCible('dynamique', 4) // plafond 30 %
    expect(court.bourse + court.crypto).toBeCloseTo(0.3, 2)
    const long = allocationCible('dynamique', 20)
    expect(long.bourse + long.crypto).toBeCloseTo(0.9, 2)
  })

  it('ne met jamais de crypto dans le profil prudent', () => {
    for (const horizon of [2, 5, 10, 30]) expect(allocationCible('prudent', horizon).crypto).toBe(0)
  })

  it('exclut la crypto sous 5 ans, même en dynamique, sans réduire l’enveloppe de risque', () => {
    const court = allocationCible('dynamique', 4)
    expect(court.crypto).toBe(0)
    // La part libérée revient aux actions : le total risqué reste au plafond
    expect(court.bourse).toBeCloseTo(0.3, 2)
    expect(allocationCible('dynamique', 5).crypto).toBeGreaterThan(0)
  })

  it('classe bien les profils : plus dynamique = plus exposé', () => {
    const risque = (p) => {
      const a = allocationCible(p, 20)
      return a.bourse + a.crypto
    }
    expect(risque('prudent')).toBeLessThan(risque('equilibre'))
    expect(risque('equilibre')).toBeLessThan(risque('dynamique'))
    expect(allocationCible('equilibre', 20).crypto).toBeLessThan(allocationCible('dynamique', 20).crypto)
  })

  it('retombe sur le profil équilibré si la clé est inconnue', () => {
    expect(allocationCible('nimporte-quoi', 20)).toEqual(allocationCible('equilibre', 20))
  })
})

describe('plafondRisque', () => {
  it('croît avec l’horizon, sans jamais dépasser 100 %', () => {
    const suite = [1, 3, 5, 8, 15, 30].map(plafondRisque)
    for (let i = 1; i < suite.length; i++) expect(suite[i]).toBeGreaterThanOrEqual(suite[i - 1])
    expect(Math.max(...suite)).toBe(1)
    expect(plafondRisque(1)).toBe(0)
  })
})

describe('construirePlan — le matelas passe avant tout', () => {
  it('envoie toute la capacité au matelas tant qu’il est vide', () => {
    const plan = construirePlan(debutant)
    expect(plan.capacite).toBe(900) // 2500 − 1200 − 400
    expect(plan.mensuel.matelas).toBe(900)
    expect(plan.mensuel.bourse).toBe(0)
    expect(plan.mensuel.crypto).toBe(0)
    expect(plan.matelas.mois).toBe(8) // 7200 / 900
  })

  it('bascule sur l’investissement une fois le matelas plein', () => {
    const plan = construirePlan({ ...debutant, epargneSecurisee: 7200 })
    expect(plan.mensuel.matelas).toBe(0)
    expect(plan.matelas.mois).toBe(0)
    expect(plan.mensuel.bourse).toBeGreaterThan(0)
    expect(plan.mensuel.crypto).toBeGreaterThan(0)
    // Tout le disponible est réparti, rien ne se perd en route
    expect(plan.mensuel.bourse + plan.mensuel.crypto + plan.mensuel.epargne).toBeCloseTo(900, 0)
    // La bourse pèse bien plus que la crypto en profil équilibré
    expect(plan.mensuel.bourse).toBeGreaterThan(plan.mensuel.crypto * 5)
  })

  it('paie les mises de côté à date avant le reste', () => {
    const plan = construirePlan({ ...debutant, epargneSecurisee: 7200, mensualiteImposee: 300 })
    expect(plan.mensuel.misesDeCote).toBe(300)
    expect(plan.mensuel.bourse + plan.mensuel.crypto + plan.mensuel.epargne).toBeCloseTo(600, 0)
  })

  it('les lignes du mois retombent TOUJOURS sur le total affiché', () => {
    for (const profil of Object.keys(PROFILS))
      for (const horizon of [2, 4, 7, 12, 20])
        for (const revenu of [1234, 2500, 3333, 5000])
          for (const epargneSecurisee of [0, 3000, 7200]) {
            const p = construirePlan({ ...debutant, profil, horizon, revenu, epargneSecurisee, mensualiteImposee: 137 })
            const { misesDeCote, matelas, bourse, crypto, epargne, total } = p.mensuel
            // Au CENTIME : additionner des montants à deux décimales en flottant
            // produit 1733.0000000000002 — l'égalité stricte testerait IEEE754,
            // pas la répartition.
            const somme = Math.round((misesDeCote + matelas + bourse + crypto + epargne) * 100) / 100
            expect(somme).toBe(total)
          }
  })

  it('ne promet pas un capital en supposant qu’on investit avant d’avoir le matelas', () => {
    const plan = construirePlan(debutant)
    expect(plan.anneesInvest).toBeCloseTo(20 - 8 / 12, 5)
  })
})

describe('construirePlan — avertissements honnêtes', () => {
  it('refuse de faire un plan quand il ne reste rien à la fin du mois', () => {
    const plan = construirePlan({ ...debutant, coutVie: 2100, loisirs: 400 })
    expect(plan.capacite).toBe(0)
    expect(plan.projections).toEqual([])
    expect(plan.avertissements.join(' ')).toMatch(/ne reste rien/)
  })

  it('signale une épargne prévue supérieure à ce qui reste vraiment', () => {
    const plan = construirePlan({ ...debutant, capaciteSaisie: 1500 })
    expect(plan.avertissements.join(' ')).toMatch(/intenable|alors qu'il ne reste/)
  })

  it('avertit sur le profil dynamique, toujours', () => {
    const plan = construirePlan({ ...debutant, profil: 'dynamique', epargneSecurisee: 7200 })
    expect(plan.avertissements.join(' ')).toMatch(/moitié de sa valeur/)
  })

  it('explique pourquoi un horizon court reste sur des livrets', () => {
    const plan = construirePlan({ ...debutant, horizon: 2, epargneSecurisee: 7200 })
    expect(plan.mensuel.bourse).toBe(0)
    expect(plan.mensuel.epargne).toBeGreaterThan(0)
    expect(plan.avertissements.join(' ')).toMatch(/moins de 3 ans/)
  })
})

describe('plan sur mesure', () => {
  const perso = { epargne: 10, bourse: 60, crypto: 30 }

  it('applique la répartition saisie sans la corriger', () => {
    const a = allocationCible('perso', 20, perso)
    expect(a).toMatchObject({ epargne: 0.1, bourse: 0.6, crypto: 0.3 })
  })

  it('normalise une saisie qui ne fait pas 100 %, en gardant les proportions', () => {
    const a = allocationCible('perso', 20, { epargne: 20, bourse: 120, crypto: 60 })
    expect(somme(a)).toBeCloseTo(1, 10)
    expect(a.bourse).toBeCloseTo(0.6, 2)
    expect(a.crypto).toBeCloseTo(0.3, 2)
  })

  // 🤐 AUCUN commentaire sur la répartition choisie. L'app a « nommé les
  // écarts » un temps (« tu exposes X % », « ta poche crypto pèse Y % ») ;
  // l'utilisateur a tranché : choisir ses pourcentages, c'est ne pas vouloir
  // qu'on les commente. Seule la FAISABILITÉ reste avertie — des faits.
  it('ignore le plafond d’horizon sans le commenter', () => {
    const plan = construirePlan({ ...debutant, profil: 'perso', horizon: 4, allocPerso: perso, epargneSecurisee: 7200 })
    expect(plan.alloc.bourse).toBe(0.6) // non rogné
    expect(plan.alloc.crypto).toBe(0.3) // la crypto survit, contrairement aux profils types
    expect(plan.avertissements).toEqual([])
  })

  it('ne commente ni une grosse poche crypto, ni un tout-livrets', () => {
    const crypto = construirePlan({ ...debutant, profil: 'perso', allocPerso: perso, epargneSecurisee: 7200 })
    expect(crypto.avertissements).toEqual([])
    const livrets = construirePlan({
      ...debutant,
      profil: 'perso',
      horizon: 20,
      allocPerso: { liquidites: 10, epargne: 90, bourse: 0, crypto: 0 },
      epargneSecurisee: 7200,
    })
    expect(livrets.avertissements).toEqual([])
  })

  it('les avertissements de faisabilité, eux, restent', () => {
    // Rien à épargner : ce n'est pas un avis sur la répartition, c'est un fait.
    const plan = construirePlan({
      ...debutant, profil: 'perso', allocPerso: perso, epargneSecurisee: 7200,
      revenu: 1000, coutVie: 900, loisirs: 100,
    })
    expect(plan.avertissements.join(' ')).toMatch(/rien à la fin du mois/)
  })

  it('reste convertible en réglages valides', () => {
    const plan = construirePlan({ ...debutant, profil: 'perso', allocPerso: perso, epargneSecurisee: 7200 })
    const r = reglagesDuPlan(plan)
    expect(r.cibleEpargne + r.cibleBourse + r.cibleCrypto).toBeCloseTo(1, 10)
  })
})

describe('cœur actions', () => {
  it('suit le choix de l’utilisateur, World par défaut', () => {
    const alloc = allocationCible('equilibre', 20)
    expect(supportsRecommandes(alloc)[0].recherche).toBe('MSCI World')
    expect(supportsRecommandes(alloc, 'sp500')[0].recherche).toBe('S&P 500')
  })

  it('ne propose jamais les deux indices à la fois', () => {
    const s = supportsRecommandes(allocationCible('equilibre', 20), 'sp500')
    const etfs = s.filter((x) => x.type === 'etf')
    expect(etfs).toHaveLength(1)
  })

  it('énonce la contrepartie de chaque cœur, pas seulement ses avantages', () => {
    for (const cle of ['world', 'sp500']) {
      const etf = supportsRecommandes(allocationCible('equilibre', 20), cle)[0]
      expect(etf.pourquoi.length).toBeGreaterThan(20)
      expect(etf.nuance.length).toBeGreaterThan(20)
    }
  })

  // « Prends un ETF MSCI World éligible PEA » laisse le débutant bloqué à
  // l'étape exacte où il bloque : trouver la ligne à acheter chez son courtier.
  it('donne des fonds nommés avec leur ISIN, pas seulement un indice', () => {
    for (const cle of ['world', 'sp500']) {
      const etf = supportsRecommandes(allocationCible('equilibre', 20), cle)[0]
      expect(etf.exemples.length).toBeGreaterThan(0)
      for (const e of etf.exemples) {
        expect(e.nom).toBeTruthy()
        // L'ISIN est le seul identifiant stable : un fonds change de nom
        // (Lyxor → Amundi), jamais d'ISIN.
        expect(e.isin).toMatch(/^[A-Z]{2}[A-Z0-9]{9}\d$/)
      }
    }
  })

  it('présente les exemples comme des exemples, à vérifier', () => {
    const etf = supportsRecommandes(allocationCible('equilibre', 20), 'world')[0]
    expect(etf.critere).toMatch(/exemples/i)
    expect(etf.critere).toMatch(/vérifie/i)
    expect(etf.critere).toMatch(/PEA/)
  })

  it('retombe sur le World si la clé est inconnue', () => {
    expect(construirePlan({ ...debutant, coeur: 'nasdaq-hyper-levier' }).coeur).toBe('world')
  })
})

describe('supports recommandés', () => {
  it('propose un seul ETF monde quand il n’y a pas de crypto', () => {
    const s = supportsRecommandes(allocationCible('prudent', 20))
    expect(s).toHaveLength(1)
    expect(s[0].recherche).toBe('MSCI World')
  })

  it('la poche crypto tient sur une ligne : Bitcoin, et la liberté du reste', () => {
    // Plus de 70/30 imposé : ETH n'a pas plus de légitimité à être nommé que
    // les autres. Le plan pose le socle, la mention dit que le reste est libre.
    const alloc = allocationCible('dynamique', 20)
    const crypto = supportsRecommandes(alloc).filter((x) => x.type === 'crypto')
    expect(crypto.map((c) => c.recherche)).toEqual(['Bitcoin'])
    expect(crypto[0].part).toBeCloseTo(alloc.crypto, 6)
    expect(crypto[0].critere).toMatch(/petite part/)
  })

  it('en sur mesure, la crypto affiche son pourcentage sans nommer un coin', () => {
    // Le plan doit dire où va l'argent — la poche figure donc avec sa part —
    // mais lesquelles et comment les répartir, c'est le sens même du sur
    // mesure. Les ETF restent : un indice large est le même bon geste quel
    // que soit le profil.
    const plan = construirePlan({
      profil: 'perso', horizon: 20, revenu: 2500, coutVie: 1200, loisirs: 300,
      fondsCibleMontant: 0, epargneSecurisee: 0,
      allocPerso: { epargne: 20, bourse: 50, actions: 0, crypto: 30 },
    })
    const crypto = plan.supports.find((x) => x.type === 'crypto')
    expect(crypto.part).toBeCloseTo(0.3, 6)
    expect(crypto.nom).toBe('Crypto')
    expect(crypto.recherche).toBeUndefined() // aucun coin à chercher : libre
    expect(plan.supports.some((x) => /bitcoin|ethereum/i.test(x.nom))).toBe(false)
    expect(plan.supports.some((x) => x.type === 'etf')).toBe(true)
  })

  it('ne propose aucun support quand rien n’est investi', () => {
    expect(supportsRecommandes(allocationCible('prudent', 1))).toEqual([])
  })
})

describe('enveloppes fiscales', () => {
  const base = { alloc: allocationCible('equilibre', 20), aDejaLivret: false, revenuMensuel: 2500, horizon: 20 }

  it('ouvre le livret et le PEA en priorité', () => {
    const ids = enveloppes(base).filter((x) => x.urgence === 'now').map((x) => x.id)
    expect(ids).toContain('livretA')
    expect(ids).toContain('pea')
  })

  it('ne propose pas de livret à qui en a déjà un', () => {
    expect(enveloppes({ ...base, aDejaLivret: true }).map((x) => x.id)).not.toContain('livretA')
  })

  it('ne parle du PER qu’aux revenus où la déduction rapporte vraiment', () => {
    expect(enveloppes(base).map((x) => x.id)).not.toContain('per')
    expect(enveloppes({ ...base, revenuMensuel: 4000 }).map((x) => x.id)).toContain('per')
  })

  it('ne propose pas de plateforme crypto à un plan sans crypto', () => {
    const ids = enveloppes({ ...base, alloc: allocationCible('prudent', 20) }).map((x) => x.id)
    expect(ids).not.toContain('crypto-plateforme')
    expect(ids).toContain('pea')
  })
})

describe('projection', () => {
  it('capitalise les versements mensuels', () => {
    const p = projeter(100, 10, 0.06)
    expect(p.verse).toBe(12000)
    expect(p.valeur).toBeGreaterThan(16000)
    expect(p.valeur).toBeLessThan(17000)
    expect(p.gain).toBe(p.valeur - p.verse)
  })

  it('sans rendement, le capital vaut exactement la somme versée', () => {
    expect(projeter(100, 5, 0)).toMatchObject({ verse: 6000, valeur: 6000, gain: 0 })
  })

  it('ne renvoie rien pour un horizon nul', () => {
    expect(projeter(100, 0, 0.06)).toMatchObject({ verse: 0, valeur: 0 })
  })

  it('trois scénarios ordonnés, adaptés à la part investie en marchés', () => {
    const plan = construirePlan({ ...debutant, epargneSecurisee: 7200 })
    const [bas, median, haut] = plan.projections
    expect(bas.valeur).toBeLessThan(median.valeur)
    expect(median.valeur).toBeLessThan(haut.valeur)
    // Un plan prudent doit projeter moins qu'un plan dynamique, à versement égal
    const prudent = construirePlan({ ...debutant, profil: 'prudent', epargneSecurisee: 7200 })
    expect(prudent.projections[1].taux).toBeLessThan(median.taux)
  })
})

describe('reglagesDuPlan', () => {
  it('traduit le plan en cibles d’allocation qui font 100 %', () => {
    const plan = construirePlan({ ...debutant, epargneSecurisee: 7200 })
    const r = reglagesDuPlan(plan, {})
    expect(r.cibleEpargne + r.cibleBourse + r.cibleCrypto).toBeCloseTo(1, 10)
    expect(r.cibleCryptoEth).toBe(0)
    expect(r.cibleCryptoBtc).toBe(0)
  })

  // Le pourcentage de compte courant a disparu de l'app : le plan ne doit plus
  // en écrire un, sinon il ressusciterait un réglage retiré volontairement.
  it('n’écrit plus de cible pour le compte courant', () => {
    const r = reglagesDuPlan(construirePlan({ ...debutant, epargneSecurisee: 7200 }), {})
    expect(r.cibleLiquidites).toBeUndefined()
  })

  // Le plan n'écrit plus de « seuil d'alerte crypto » : la cible de la poche
  // EST la limite que l'utilisateur s'est donnée. Un second seuil revenait à
  // en fixer une qu'il n'avait pas choisie.
  it('n’écrit aucun seuil d’alerte : la cible de poche fait foi', () => {
    const plan = construirePlan({ ...debutant, profil: 'dynamique', epargneSecurisee: 7200 })
    expect(reglagesDuPlan(plan).seuilAlerteCrypto).toBeUndefined()
  })
})

describe('resumePlan — relire un plan déjà appliqué', () => {
  const today = new Date(2026, 7, 15) // 15 août 2026

  it('rend les choix mémorisés, pas ceux du profil type', () => {
    // Un plan sur mesure doit se relire avec SES pourcentages : les réafficher
    // depuis PROFILS montrerait à l'utilisateur une répartition qu'il n'a
    // jamais choisie.
    const r = resumePlan(
      { profil: 'perso', horizon: 8, coeur: 'sp500', alloc: { epargne: 0.3, bourse: 0.5, crypto: 0.2 }, dateISO: '2026-05-01' },
      { today }
    )
    expect(r.parts.map((p) => p.part)).toEqual([0.3, 0.5, 0.2])
    expect(r.partRisquee).toBeCloseTo(0.7)
    expect(r.horizon).toBe(8)
    expect(r.coeur.recherche).toBe('S&P 500')
    expect(r.moisDepuis).toBe(3)
    expect(r.aRevoir).toBe(false)
  })

  it('masque une poche à 0 % au lieu d’afficher une ligne vide', () => {
    const r = resumePlan({ profil: 'prudent', horizon: 5, alloc: PROFILS.prudent.alloc }, { today })
    expect(r.parts.map((p) => p.key)).toEqual(['epargne', 'bourse'])
  })

  it('signale un plan qui a passé un an', () => {
    const vieux = resumePlan({ profil: 'equilibre', horizon: 10, dateISO: '2025-08-01' }, { today })
    expect(vieux.moisDepuis).toBe(12)
    expect(vieux.aRevoir).toBe(true)
    const recent = resumePlan({ profil: 'equilibre', horizon: 10, dateISO: '2025-09-01' }, { today })
    expect(recent.aRevoir).toBe(false)
  })

  it('reste lisible sans date ni répartition mémorisées (plans d’avant)', () => {
    const r = resumePlan({ profil: 'dynamique', horizon: 15 }, { today })
    expect(r.moisDepuis).toBeNull()
    expect(r.aRevoir).toBe(false)
    expect(r.parts.length).toBe(3) // repli sur la répartition du profil
  })

  it('ne rend rien tant qu’aucun plan n’a été fait', () => {
    expect(resumePlan(null)).toBeNull()
    expect(resumePlan({})).toBeNull()
  })
})

describe('etfsPeaConnus — une seule liste pour le plan et la recherche', () => {
  it('couvre les deux cœurs proposés', () => {
    const l = etfsPeaConnus()
    expect(l.some((e) => e.indice === 'world')).toBe(true)
    expect(l.some((e) => e.indice === 'sp500')).toBe(true)
  })

  // La ligne morte est le pire cas : l'utilisateur choisit le fonds que l'app
  // lui a recommandé, aucun cours n'arrive, et il doute de tout le reste.
  it('n’expose aucun fonds sans symbole de cotation ni ISIN', () => {
    for (const e of etfsPeaConnus()) {
      expect(e.nom).toBeTruthy()
      expect(e.isin).toMatch(/^[A-Z]{2}[A-Z0-9]{9}\d$/)
      // Symbole Yahoo avec sa place de cotation : sans le suffixe, le cours
      // d'un ETF européen ne remonte pas.
      expect(e.yahoo).toMatch(/^[A-Z0-9]+\.[A-Z]{2}$/)
    }
  })

  // Si les deux écrans lisaient deux listes, l'un finirait par nommer un fonds
  // que l'autre ne sait pas retrouver.
  it('est bien la même liste que celle affichée par le plan', () => {
    const duPlan = supportsRecommandes(allocationCible('equilibre', 20), 'world')[0].exemples
    const isins = etfsPeaConnus().map((e) => e.isin)
    for (const e of duPlan) expect(isins).toContain(e.isin)
  })
})

describe('enveloppes déjà ouvertes', () => {
  const base = { alloc: { epargne: 0.3, bourse: 0.5, crypto: 0.2 }, aDejaLivret: true, revenuMensuel: 2500, horizon: 12 }

  it('marque comme faites celles que l’utilisateur a déclarées, sans les retirer', () => {
    const liste = enveloppes({ ...base, faites: { pea: true } })
    const pea = liste.find((e) => e.id === 'pea')
    // La ligne reste visible : un plan dont les étapes disparaissent donne
    // l'impression d'avoir changé.
    expect(pea).toBeTruthy()
    expect(pea.fait).toBe(true)
    expect(liste.find((e) => e.id === 'lep').fait).toBe(false)
  })

  it('ne demande pas d’ouvrir un livret quand il y en a déjà un', () => {
    expect(enveloppes({ ...base, aDejaLivret: true }).some((e) => e.id === 'livretA')).toBe(false)
    expect(enveloppes({ ...base, aDejaLivret: false }).some((e) => e.id === 'livretA')).toBe(true)
  })

  it('dit ce qui reste à faire, et quoi en premier', () => {
    const liste = enveloppes({ ...base, aDejaLivret: false, faites: {} })
    const a = avancementEnveloppes(liste)
    expect(a.faites).toBe(0)
    expect(a.prochaine.urgence).toBe('now') // jamais une étape « plus tard » en premier
    expect(a.toutFait).toBe(false)

    const apres = enveloppes({ ...base, aDejaLivret: false, faites: { livretA: true } })
    const b = avancementEnveloppes(apres)
    expect(b.faites).toBe(1)
    expect(b.prochaine.id).toBe('pea') // l'urgence suivante, pas le LEP
  })

  it('signale quand tout est ouvert', () => {
    const liste = enveloppes({ ...base, faites: {} })
    const tout = Object.fromEntries(liste.map((e) => [e.id, true]))
    expect(avancementEnveloppes(enveloppes({ ...base, faites: tout })).toutFait).toBe(true)
  })

  it('n’a pas d’avancement sur une liste vide', () => {
    expect(avancementEnveloppes([])).toMatchObject({ faites: 0, total: 0, prochaine: null, toutFait: false })
  })
})

// 🎯 Les actions en direct dans le plan. Elles restent à zéro dans les trois
// profils — proposer un pourcentage d'actions individuelles à quelqu'un qui
// démarre n'est pas un conseil qu'on se sent de donner — mais le « sur mesure »
// doit pouvoir les ouvrir, et tout le plan doit alors en tenir compte.
describe('poche « actions en direct » dans le plan', () => {
  it('les trois profils la laissent à zéro', () => {
    for (const profil of ['prudent', 'equilibre', 'dynamique'])
      expect(allocationCible(profil, 20).actions).toBe(0)
  })

  it('le sur mesure la respecte, et la somme reste à 100 %', () => {
    const a = allocationCible('perso', 20, { epargne: 20, bourse: 60, actions: 15, crypto: 5 })
    expect(a.actions).toBeCloseTo(0.15, 3)
    expect(a.epargne + a.bourse + a.actions + a.crypto).toBeCloseTo(1, 6)
  })

  it('sous 5 ans, elle repart vers les fonds — comme la crypto', () => {
    // Une société seule peut ne JAMAIS revenir : encore moins sa place dans de
    // l'argent qu'on doit retrouver bientôt.
    const a = allocationCible('perso', 3, { epargne: 20, bourse: 60, actions: 15, crypto: 5 })
    // Le sur mesure n'est pas bridé (c'est un avertissement, pas une correction)
    expect(a.actions).toBeCloseTo(0.15, 3)
    const preset = allocationCible('dynamique', 3)
    expect(preset.actions).toBe(0)
    expect(preset.crypto).toBe(0)
  })

  it('elle compte dans la part risquée du plan', () => {
    const sans = normaliserAlloc({ epargne: 40, bourse: 60, actions: 0, crypto: 0 })
    const avec = normaliserAlloc({ epargne: 40, bourse: 40, actions: 20, crypto: 0 })
    // Même enveloppe de risque : déplacer des fonds vers des actions ne réduit
    // pas l'exposition aux marchés
    expect(sans.bourse + sans.actions).toBeCloseTo(avec.bourse + avec.actions, 6)
  })

  it('le plan écrit la cible actions dans les réglages', () => {
    const reglages = reglagesDuPlan({ alloc: { epargne: 0.2, bourse: 0.6, actions: 0.15, crypto: 0.05 } })
    expect(reglages.cibleActions).toBeCloseTo(0.15, 3)
  })
})

// Un profil type dit COMBIEN on s'expose aux marchés. Il n'a jamais dit qu'on
// n'avait droit qu'à des fonds : le découpage de la poche actions entre fonds
// et sociétés choisies une par une appartient à l'utilisateur, en Équilibré
// comme en Dynamique — pas seulement en sur mesure.
describe('actions en direct sur les profils types', () => {
  it('la part demandée sort de la poche actions, pas du reste du patrimoine', () => {
    const sans = allocationCible('equilibre', 20)
    const avec = allocationCible('equilibre', 20, null, 0.2)
    // Même exposition aux marchés : seule sa composition change
    expect(avec.bourse + avec.actions).toBeCloseTo(sans.bourse + sans.actions, 6)
    expect(avec.epargne).toBeCloseTo(sans.epargne, 6)
    expect(avec.crypto).toBeCloseTo(sans.crypto, 6)
    expect(avec.actions).toBeCloseTo((sans.bourse + sans.actions) * 0.2, 2)
    expect(avec.actions).toBeGreaterThan(0)
  })

  it('elle marche aussi en dynamique et en prudent', () => {
    for (const profil of ['prudent', 'equilibre', 'dynamique']) {
      const a = allocationCible(profil, 20, null, 0.3)
      expect(a.actions).toBeGreaterThan(0)
      expect(a.epargne + a.bourse + a.actions + a.crypto).toBeCloseTo(1, 6)
    }
  })

  it('elle est plafonnée à 30 % de la poche — au-delà le socle n’en est plus un', () => {
    const a = allocationCible('equilibre', 20, null, 0.9)
    const max = allocationCible('equilibre', 20, null, PART_DIRECTE_MAX)
    expect(a.actions).toBeCloseTo(max.actions, 6)
    expect(a.bourse).toBeGreaterThan(a.actions)
  })

  it('sous 5 ans elle est refusée, même demandée explicitement', () => {
    const a = allocationCible('dynamique', 3, null, 0.3)
    expect(a.actions).toBe(0)
    expect(a.crypto).toBe(0)
  })

  it('sans réglage, rien ne change pour les plans déjà construits', () => {
    for (const profil of ['prudent', 'equilibre', 'dynamique'])
      expect(allocationCible(profil, 20, null, null)).toEqual(allocationCible(profil, 20))
  })

  it('le plan la mémorise, la répercute sur le versement mensuel et les réglages', () => {
    const base = {
      profil: 'equilibre',
      horizon: 20,
      revenu: 2500,
      coutVie: 1200,
      loisirs: 300,
      fondsCibleMontant: 0,
      epargneSecurisee: 0,
    }
    const plan = construirePlan({ ...base, partDirecte: 0.2 })
    expect(plan.partDirecte).toBeCloseTo(0.2, 6)
    expect(plan.alloc.actions).toBeGreaterThan(0)
    expect(plan.mensuel.actions).toBeGreaterThan(0)
    // Le versement se répartit toujours au centime près
    const somme6 =
      plan.mensuel.misesDeCote + plan.mensuel.matelas + plan.mensuel.bourse +
      plan.mensuel.actions + plan.mensuel.crypto + plan.mensuel.epargne
    expect(somme6).toBeCloseTo(plan.mensuel.total, 2)
    expect(reglagesDuPlan(plan).cibleActions).toBeCloseTo(plan.alloc.actions, 6)
    // La part risquée ne bouge pas : on a déplacé, pas ajouté
    expect(plan.partRisquee).toBeCloseTo(construirePlan(base).partRisquee, 6)
  })

  it('« quoi acheter » nomme la règle sans nommer aucune société', () => {
    const plan = construirePlan({
      profil: 'equilibre', horizon: 20, revenu: 2500, coutVie: 1200, loisirs: 300,
      fondsCibleMontant: 0, epargneSecurisee: 0, partDirecte: 0.2,
    })
    const ligne = plan.supports.find((s) => s.cle === 'actions-direct')
    expect(ligne).toBeTruthy()
    expect(ligne.part).toBeCloseTo(plan.alloc.actions, 6)
    expect(ligne.critere).toMatch(/lignes différentes/)
    // Aucune société n'est recommandée : l'app n'a pas d'avis là-dessus
    expect(ligne.exemples).toBeUndefined()
  })

  it('le sur mesure n’est ni corrigé ni commenté, même à 50 % d’actions', () => {
    const plan = construirePlan({
      profil: 'perso', horizon: 20, revenu: 2500, coutVie: 1200, loisirs: 300,
      fondsCibleMontant: 0, epargneSecurisee: 0,
      allocPerso: { epargne: 10, bourse: 30, actions: 50, crypto: 10 },
    })
    expect(plan.alloc.actions).toBeCloseTo(0.5, 3)
    expect(plan.avertissements).toEqual([])
  })
})

// Le plan écrit les réglages quand on l'applique, pas après : les modifier à la
// main est un droit. Mais un plan appliqué AVANT qu'une poche existe laisse un
// écart que rien ne signalait — le plan disait 5 % d'actions, les réglages 0,
// et l'app suivait les réglages en silence.
describe('ecartsAvecLePlan', () => {
  const plan = { alloc: { epargne: 0.2, bourse: 0.675, actions: 0.075, crypto: 0.05 } }

  it('ne signale rien quand le plan vient d’être appliqué', () => {
    const parametres = reglagesDuPlan(plan)
    expect(ecartsAvecLePlan(plan, parametres)).toEqual([])
  })

  it('repère la poche qui n’existait pas quand le plan a été appliqué', () => {
    // Le cas réel : plan d'avant la poche « actions en direct ». Sa part est
    // restée dans les fonds côté réglages.
    const avant = { cibleEpargne: 0.2, cibleBourse: 0.75, cibleActions: 0, cibleCrypto: 0.05 }
    const ecarts = ecartsAvecLePlan(plan, avant)
    expect(ecarts.map((e) => e.cle)).toEqual(['cibleBourse', 'cibleActions'])
    const actions = ecarts.find((e) => e.cle === 'cibleActions')
    expect(actions.duPlan).toBeCloseTo(0.075, 6)
    expect(actions.actuel).toBe(0)
  })

  it('ignore les écarts d’arrondi', () => {
    const parametres = { ...reglagesDuPlan(plan), cibleBourse: 0.6749 }
    expect(ecartsAvecLePlan(plan, parametres)).toEqual([])
  })

  it('sans plan enregistré, il n’y a rien à comparer', () => {
    expect(ecartsAvecLePlan(null, { cibleBourse: 0.9 })).toEqual([])
    expect(ecartsAvecLePlan({}, { cibleBourse: 0.9 })).toEqual([])
  })
})
