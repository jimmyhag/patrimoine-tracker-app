// 🧭 Plan de démarrage — fonctions PURES, testées.
//
// À qui ça s'adresse : quelqu'un qui n'a rien investi, parfois même pas de
// livret, et qui ne sait pas par où commencer. Le reste de l'app MESURE et
// SUIT ; ce module répond à la seule question qui bloque au départ :
// « avec mon salaire, je fais quoi, dans quel ordre, et sur quoi ? »
//
// Trois principes structurent le plan, dans cet ordre — l'ordre compte plus
// que les pourcentages :
//
//   1. LE MATELAS D'ABORD. Investir sans argent de secours, c'est être forcé
//      de vendre au pire moment au premier imprévu. Tant qu'il n'est pas
//      plein, l'épargne mensuelle y va — et le plan dit en combien de mois.
//   2. L'ENVELOPPE AVANT LE SUPPORT. En France, le PEA transforme 30 % d'impôt
//      sur les gains en 17,2 %, mais seulement après 5 ans — et le compte à
//      rebours démarre à l'OUVERTURE, pas au premier versement. L'ouvrir tout
//      de suite, même avec 10 €, est le geste le plus rentable du plan.
//   3. L'HORIZON COMMANDE LE RISQUE, pas l'envie. De l'argent nécessaire dans
//      3 ans n'a rien à faire en bourse, quel que soit le profil choisi.
//
// Ce module applique des principes publics aux chiffres de l'utilisateur. Ce
// n'est pas un conseil en investissement personnalisé et réglementé, et le
// texte affiché le dit.

import { ETFS_PEA, etfsPeaDe } from './etfsPea'

// ---------------------------------------------------------------------------
// Profils de risque — répartition du patrimoine à terme (somme = 1)
// ---------------------------------------------------------------------------
//
// « bourse » = actions mondiales (voir SUPPORTS). « épargne » = livrets, la
// part 100 % sûre au-delà du matelas de sécurité.
//
// Ni le COMPTE COURANT ni l'ARGENT DE SECOURS n'apparaissent : leurs tailles se
// CALCULENT (de quoi vivre jusqu'à la paie ; N mois de dépenses), elles ne se
// choisissent pas en pourcentage. Ces répartitions portent donc sur le
// patrimoine une fois ces deux besoins réservés — c'est déjà l'ordre du plan,
// dont le principe n°1 est « le matelas d'abord » et dont la cascade mensuelle
// remplit le matelas AVANT de partager quoi que ce soit.
//
// « épargne » ici, ce sont donc les livrets qu'on veut EN PLUS du secours :
// une décision sur le risque, pas sur les dépenses.
export const PROFILS = {
  prudent: {
    key: 'prudent',
    label: 'Prudent',
    emoji: '🛡',
    resume: 'Le moins de secousses possible',
    detail:
      "Tu veux que ça monte doucement sans jamais avoir peur en ouvrant l'app. Une grosse part reste garantie sur des livrets, le reste suit l'économie mondiale. Pas de crypto.",
    // ⚠️ `actions` = actions EN DIRECT, une société à la fois. Zéro dans les
    // trois préréglages, et ce n'est pas un oubli : proposer un pourcentage
    // d'actions individuelles à quelqu'un qui suit un plan de démarrage n'est
    // pas un conseil qu'on se sent de donner. La poche existe pour que
    // l'utilisateur puisse l'ouvrir lui-même, en connaissance de cause.
    alloc: { epargne: 0.4, bourse: 0.6, actions: 0, crypto: 0 },
    // Baisse maximale déjà observée sur un portefeuille de ce type (2008)
    perteHistorique: 0.25,
  },
  equilibre: {
    key: 'equilibre',
    label: 'Équilibré',
    emoji: '⚖️',
    resume: 'Le rapport rendement/sommeil classique',
    detail:
      "La répartition la plus courante pour se constituer un patrimoine sur 10-20 ans : les actions mondiales font le travail, une pincée de crypto, et de quoi encaisser un coup dur sans y toucher.",
    alloc: { epargne: 0.2, bourse: 0.75, actions: 0, crypto: 0.05 },
    perteHistorique: 0.35,
  },
  dynamique: {
    key: 'dynamique',
    label: 'Dynamique',
    emoji: '🚀',
    resume: 'Tu acceptes de voir −40 % sans vendre',
    detail:
      "Le maximum d'exposition aux marchés et une vraie poche crypto. À ne choisir que si tu n'auras pas besoin de cet argent avant longtemps ET que voir ton capital fondre de moitié une année ne te ferait pas tout vendre.",
    alloc: { epargne: 0.1, bourse: 0.75, actions: 0, crypto: 0.15 },
    perteHistorique: 0.5,
    avertissement:
      "Ce profil peut perdre la moitié de sa valeur en un an — c'est déjà arrivé, et ça se reproduira. Ce n'est un bon choix que si tu laisses l'argent tranquille 10 ans et plus. Vendre en panique au creux transforme une secousse en perte définitive.",
  },
  perso: {
    key: 'perso',
    label: 'Sur mesure',
    emoji: '🎛',
    resume: 'Je fixe mes propres pourcentages',
    detail:
      "Tu sais déjà ce que tu veux. L'app garde l'ordre des étapes (argent de secours, enveloppes, versements réguliers) et applique TA répartition, sans la corriger. Elle te signale quand même ce qui lui paraît risqué — signaler n'est pas imposer.",
    // Point de départ du formulaire, aussitôt remplacé par la saisie
    alloc: { epargne: 0.2, bourse: 0.75, actions: 0, crypto: 0.05 },
    perteHistorique: null,
    libre: true,
  },
}

// ---------------------------------------------------------------------------
// Cœur actions : quel indice au centre du portefeuille
// ---------------------------------------------------------------------------
//
// Les deux se défendent, et l'app n'a pas à trancher à la place de son
// utilisateur. Ce qu'elle doit, c'est nommer le compromis exact — parce que
// « le S&P 500 a mieux performé » est vrai ET insuffisant pour décider.
export const COEURS = {
  world: {
    cle: 'world',
    label: 'MSCI World — le monde entier',
    recherche: 'MSCI World',
    nom: 'ETF actions mondiales (MSCI World)',
    resume: '~1 500 entreprises, 23 pays développés',
    pourquoi:
      "Si un pays décroche, les autres continuent : tu n'as aucun pari à gagner pour que ça marche. C'est le choix par défaut de qui ne veut pas suivre les marchés.",
    nuance:
      "Il est déjà américain à ~70 % : tu n'échappes pas aux États-Unis, tu ajoutes juste le reste du monde autour.",
    exemples: etfsPeaDe('world'),
  },
  sp500: {
    cle: 'sp500',
    label: 'S&P 500 — les 500 américaines',
    recherche: 'S&P 500',
    nom: 'ETF S&P 500',
    resume: 'Les 500 plus grandes entreprises américaines',
    pourquoi:
      "Sur les quinze dernières années, il a fait nettement mieux que le World — porté par les géants de la tech. Frais souvent un peu plus bas, et il existe en version éligible PEA.",
    nuance:
      "C'est un pari assumé sur la poursuite de la domination américaine, pas une diversification supplémentaire. Entre 2000 et 2012, il a fait du surplace pendant que d'autres régions montaient, et ses dix premières lignes pèsent aujourd'hui une part historiquement élevée de l'indice.",
    exemples: etfsPeaDe('sp500'),
  },
}

// Réexport pour la recherche de support : le plan et l'onglet Investissements
// lisent la MÊME liste (utils/etfsPea). Deux listes séparées finiraient par
// diverger, et l'app nommerait un fonds qu'elle ne sait pas faire ajouter —
// c'est exactement ce qui est arrivé une fois.
export const etfsPeaConnus = () => ETFS_PEA

// Horizons proposés — formulés en usage, pas en années abstraites
export const HORIZONS = [
  { valeur: 2, label: 'Moins de 3 ans', detail: "J'en aurai besoin bientôt" },
  { valeur: 4, label: '3 à 5 ans', detail: 'Un projet à moyen terme' },
  { valeur: 7, label: '5 à 10 ans', detail: 'Je peux laisser dormir' },
  { valeur: 12, label: '10 à 15 ans', detail: 'Je construis un patrimoine' },
  { valeur: 20, label: 'Plus de 15 ans', detail: 'Retraite, très long terme' },
]

/**
 * Part maximale du patrimoine exposée aux marchés, selon l'horizon.
 *
 * Ce plafond passe AVANT le profil choisi : les actions mondiales ont déjà mis
 * cinq ans à retrouver leur niveau après 2008. Sur un horizon court, ce n'est
 * pas une question de tempérament mais de calendrier — l'argent doit être là
 * le jour où on en a besoin.
 */
export function plafondRisque(horizon) {
  const h = Number(horizon) || 0
  if (h < 3) return 0
  if (h < 5) return 0.3
  if (h < 8) return 0.6
  if (h < 15) return 0.85
  return 1
}

/**
 * Part de la poche actions confiée à des sociétés choisies une par une.
 *
 * Exprimée en fraction de la POCHE ACTIONS, jamais du patrimoine : le profil
 * décide de COMBIEN on s'expose aux marchés, ce réglage décide seulement de
 * COMMENT cette exposition se répartit entre fonds diversifiés et sociétés en
 * direct. Ajouter les actions par-dessus le profil aurait changé en douce le
 * niveau de risque que l'utilisateur venait de choisir.
 *
 * Plafond à 30 % : au-delà, le socle diversifié n'est plus le socle, et l'app
 * accompagnerait un portefeuille dont elle ne sait rien dire d'honnête.
 */
export const PART_DIRECTE_MAX = 0.3

export const PARTS_DIRECTES = [
  { valeur: 0, label: 'Aucune', detail: 'Uniquement des fonds diversifiés' },
  { valeur: 0.1, label: '10 %', detail: 'Une ou deux convictions, sans que ça pèse' },
  { valeur: 0.2, label: '20 %', detail: 'Une poche assumée, que tu suis vraiment' },
  { valeur: 0.3, label: '30 %', detail: "Le maximum que l'app accepte d'accompagner" },
]

/**
 * Ramène une saisie libre (en %) à une répartition qui fait exactement 1.
 * Le résidu d'arrondi va à l'épargne : c'est la poche sans risque, donc la
 * seule où un demi-point de trop ne change rien au fond du plan.
 */
export function normaliserAlloc(saisie) {
  const brut = {
    epargne: Math.max(0, num(saisie?.epargne)),
    bourse: Math.max(0, num(saisie?.bourse)),
    actions: Math.max(0, num(saisie?.actions)),
    crypto: Math.max(0, num(saisie?.crypto)),
  }
  const total = brut.epargne + brut.bourse + brut.actions + brut.crypto
  if (total <= 0) return { epargne: 1, bourse: 0, actions: 0, crypto: 0 }
  const bourse = arrondiPct(brut.bourse / total)
  const actions = arrondiPct(brut.actions / total)
  const crypto = arrondiPct(brut.crypto / total)
  // L'épargne absorbe le reste : la somme vaut exactement 1, quoi qu'il arrive
  return { epargne: arrondiPct(1 - bourse - actions - crypto), bourse, actions, crypto }
}

/**
 * Répartition cible = profil, borné par l'horizon. Ce que l'horizon retire aux
 * marchés revient aux livrets (garantis).
 * `partDirecte` (0 → PART_DIRECTE_MAX) découpe la poche actions du profil entre
 * fonds et sociétés en direct, sans toucher au total exposé aux marchés.
 * @returns {{epargne, bourse, actions, crypto}} somme = 1 — portant sur le
 *          patrimoine hors trésorerie du compte courant, calculée par l'app.
 */
export function allocationCible(profilKey, horizon, allocPerso = null, partDirecte = null) {
  // Sur mesure : la répartition de l'utilisateur passe telle quelle. Le plafond
  // lié à l'horizon devient un AVERTISSEMENT (voir construirePlan) au lieu
  // d'une correction — quelqu'un qui fixe ses pourcentages a le droit d'être
  // en désaccord avec le barème, à condition de savoir sur quoi.
  if (profilKey === 'perso') return normaliserAlloc(allocPerso || PROFILS.perso.alloc)

  const p = PROFILS[profilKey] || PROFILS.equilibre
  const actionsVoulu = num(p.alloc.actions)
  const risqueVoulu = p.alloc.bourse + actionsVoulu + p.alloc.crypto
  const risque = Math.min(risqueVoulu, plafondRisque(horizon))
  const ratio = risqueVoulu > 0 ? risque / risqueVoulu : 0
  // En dessous de 5 ans, ni crypto ni actions en direct — même en dynamique.
  // Ce qui perd 70 % et met trois ans à revenir n'a rien à faire dans de
  // l'argent qu'on doit retrouver bientôt ; et une société seule peut ne
  // JAMAIS revenir, ce qu'un indice n'a jamais fait. Leur part revient aux
  // fonds : l'enveloppe de risque est inchangée, mais nettement moins volatile.
  const concentreAdmis = Number(horizon) >= 5
  const reporte = concentreAdmis ? 0 : actionsVoulu + p.alloc.crypto
  const crypto = concentreAdmis ? arrondiPct(p.alloc.crypto * ratio) : 0

  // Poche actions du profil, avant de dire ce qu'il y a dedans.
  const poche = (p.alloc.bourse + reporte + (concentreAdmis ? actionsVoulu : 0)) * ratio
  // Le réglage « en direct » découpe cette poche ; sans réglage, on garde la
  // répartition du profil (aujourd'hui : tout en fonds).
  const part = concentreAdmis
    ? partDirecte == null
      ? poche > 0
        ? (actionsVoulu * ratio) / poche
        : 0
      : Math.min(Math.max(num(partDirecte), 0), PART_DIRECTE_MAX)
    : 0
  const actions = arrondiPct(poche * part)
  const bourse = arrondiPct(poche - actions)
  // L'épargne absorbe le reste : garantit une somme exactement égale à 1
  return { epargne: arrondiPct(1 - bourse - actions - crypto), bourse, actions, crypto }
}

// Pourcentages au demi-point : des cibles à 7,3 % n'ont aucun sens et
// empêcheraient la somme de retomber juste à l'affichage.
const arrondiPct = (x) => Math.round(x * 200) / 200

// ---------------------------------------------------------------------------
// Supports : QUOI acheter, et pourquoi celui-là
// ---------------------------------------------------------------------------

/**
 * Un seul ETF actions au cœur : c'est un choix, pas un manque d'ambition.
 * Lequel — World ou S&P 500 — revient à l'utilisateur (voir COEURS).
 *
 * Ce que l'app refuse en revanche, c'est « World ET S&P 500 » présenté comme
 * une diversification : le S&P 500 pèse déjà ~70 % du World, donc en tenir les
 * deux revient à surpondérer les États-Unis. Un choix légitime, à condition
 * d'être nommé pour ce qu'il est.
 */
export function supportsRecommandes(alloc, coeurCle = 'world', profilKey = 'equilibre') {
  const out = []
  const coeur = COEURS[coeurCle] || COEURS.world
  // Sur mesure = « je fais comme je le sens ». L'app garde ses suggestions
  // d'ETF (un indice large reste le geste le plus sûr, quel que soit le
  // profil) mais ne détaille plus la poche crypto : dire « tant de BTC, tant
  // d'ETH » à quelqu'un qui a choisi ses propres pourcentages, c'est reprendre
  // d'une main la liberté donnée de l'autre.
  const perso = profilKey === 'perso'
  if (alloc.bourse > 0)
    out.push({
      cle: coeur.cle,
      type: 'etf',
      recherche: coeur.recherche,
      nom: coeur.nom,
      part: alloc.bourse,
      pourquoi: coeur.pourquoi,
      nuance: coeur.nuance,
      // Nommer des fonds concrets, pas seulement un indice. « Prends un ETF
      // MSCI World éligible PEA » laisse le débutant bloqué à l'étape exacte où
      // il bloque : trouver la ligne à acheter chez son courtier. On donne donc
      // des exemples courants AVEC leur ISIN — c'est ce qu'on tape dans la barre
      // de recherche, et c'est le seul identifiant qui ne change pas quand le
      // fonds est renommé.
      exemples: coeur.exemples || [],
      critere:
        "Ce sont des exemples, pas une recommandation : vérifie l'ISIN chez ton courtier avant d'acheter. Le critère, lui, ne bouge pas — éligible PEA, frais annuels (TER) sous 0,40 %, et « capitalisant » (les dividendes sont réinvestis tout seuls).",
    })
  // Actions en direct : l'app ne nomme AUCUNE société. Elle n'a pas d'avis sur
  // Nvidia ou LVMH, et prétendre le contraire serait un conseil déguisé. Ce
  // qu'elle sait dire, en revanche, c'est la règle qui évite que la poche
  // devienne un pari unique : plusieurs lignes, et aucune qui pèse trop.
  if (num(alloc.actions) > 0) {
    const lignesMini = Math.max(2, Math.ceil(num(alloc.actions) / 0.05))
    out.push({
      cle: 'actions-direct',
      type: 'action',
      nom: 'Tes actions en direct',
      part: num(alloc.actions),
      pourquoi:
        "Celles-là, c'est toi qui les choisis : l'app n'a pas d'avis sur une société en particulier et ne t'en proposera jamais. Ce qu'elle fait, c'est surveiller que la poche reste une poche.",
      nuance:
        "Une société seule peut ne jamais revenir — un indice, ça n'est jamais arrivé. C'est pour ça que cette part se prend SUR ta poche actions et pas en plus : ton exposition aux marchés ne bouge pas, sa concentration si.",
      critere: `Un repère courant : au moins ${lignesMini} lignes différentes, pour qu'aucune ne décide seule du sort de la poche. L'app te montrera le poids de chacune — c'est toi qui juges, elle ne t'alertera pas.`,
    })
  }
  // Une seule ligne crypto : le Bitcoin comme socle de la poche, et libre à
  // chacun d'en garder une petite part pour d'autres. Plus de découpage 70/30
  // imposé : ETH n'a pas plus de légitimité à être nommé que le reste.
  if (alloc.crypto > 0 && !perso) {
    out.push({
      cle: 'btc',
      type: 'crypto',
      recherche: 'Bitcoin',
      nom: 'Bitcoin',
      part: alloc.crypto,
      pourquoi:
        "La plus ancienne et la plus liquide : si tu ne prends qu'une crypto, c'est celle-là.",
      critere:
        "Si d'autres cryptos te tentent, garde-leur une petite part de la poche — le Bitcoin reste le socle. C'est ton choix, pas une consigne.",
    })
  }
  // Sur mesure : la poche crypto figure avec SON pourcentage — le plan doit
  // dire où va l'argent — mais sans nommer un seul coin : lesquels et comment
  // les répartir, c'est exactement ce que « sur mesure » veut dire.
  if (alloc.crypto > 0 && perso) {
    out.push({
      cle: 'crypto-libre',
      type: 'crypto',
      nom: 'Crypto',
      part: alloc.crypto,
      pourquoi:
        "Lesquelles, et comment les répartir : c'est toi qui vois — tu as pris le sur mesure pour ça. L'app suivra ta poche telle que tu la construis.",
    })
  }
  return out
}

// ---------------------------------------------------------------------------
// Enveloppes fiscales — l'étape que presque personne ne fait dans le bon ordre
// ---------------------------------------------------------------------------

/**
 * Les enveloppes à ouvrir, dans l'ordre, selon la situation réelle.
 *
 * Une enveloppe déjà ouverte n'est pas retirée de la liste : elle est marquée
 * `fait`. Le plan reste ainsi lisible comme un parcours — on voit d'où l'on
 * vient et ce qui reste —, alors qu'une étape qui disparaît donne l'impression
 * que le plan a changé.
 *
 * @param {object} e
 * @param {object} e.alloc          répartition cible
 * @param {boolean} e.aDejaLivret   déduit des comptes déclarés
 * @param {number} e.revenuMensuel
 * @param {number} e.horizon        en années
 * @param {object} [e.faites]       ce que l'utilisateur a déclaré ouvert : { pea: true, … }
 * @returns {Array<{id, titre, texte, urgence, fait}>} urgence: 'now' | 'bientot' | 'plus-tard'
 */
export function enveloppes({ alloc, aDejaLivret, revenuMensuel, horizon, faites = {} }) {
  const out = []

  if (!aDejaLivret)
    out.push({
      id: 'livretA',
      titre: 'Ouvrir un Livret A (ou un LDDS)',
      texte:
        "C'est là que vit ton argent de secours : disponible en 24 h, garanti par l'État, aucun impôt sur les intérêts. Cinq minutes en ligne dans ta banque.",
      urgence: 'now',
    })

  // Le LEP paie nettement mieux, mais il est soumis à un plafond de revenus :
  // on ne peut pas le déterminer depuis l'app (ça dépend du revenu fiscal du
  // foyer). On le signale comme une vérification, jamais comme un acquis.
  out.push({
    id: 'lep',
    titre: 'Vérifier si tu as droit au LEP',
    texte:
      "Le Livret d'épargne populaire rapporte davantage que le Livret A, à sécurité identique. Il dépend de ton revenu fiscal : ta banque te le dit en une question. Si tu y as droit, ton argent de secours va là en priorité.",
    urgence: 'bientot',
  })

  if (alloc.bourse > 0)
    out.push({
      id: 'pea',
      titre: 'Ouvrir un PEA — aujourd’hui, même vide',
      texte:
        "Après 5 ans, tes gains ne sont plus taxés à 30 % mais à 17,2 %. Et le compteur des 5 ans démarre à l'OUVERTURE, pas au premier versement : ouvrir maintenant avec 10 €, même si tu n'investis rien avant un an, c'est de l'argent gagné plus tard. Plafond de versements : 150 000 €.",
      urgence: 'now',
    })

  if (alloc.crypto > 0)
    out.push({
      id: 'crypto-plateforme',
      titre: 'Une plateforme crypto enregistrée PSAN',
      texte:
        "Vérifie que la plateforme est enregistrée auprès de l'AMF (liste publique). Les gains crypto sont taxés à 30 % et se déclarent chaque année — comptes à l'étranger inclus.",
      urgence: 'bientot',
    })

  if (horizon >= 8)
    out.push({
      id: 'assuranceVie',
      titre: 'Une assurance-vie, à ouvrir « pour prendre date »',
      texte:
        "Même logique que le PEA : l'avantage fiscal arrive à 8 ans et le compteur démarre à l'ouverture. Utile plus tard pour la part sûre (fonds euros) et pour transmettre. Aucune urgence à y verser, mais ouvrir tôt ne coûte rien.",
      urgence: 'plus-tard',
    })

  // Le PER n'a d'intérêt que si la déduction fiscale rapporte gros — donc à
  // partir d'une tranche d'imposition élevée. En dessous, l'argent est bloqué
  // jusqu'à la retraite pour presque rien : le taire serait plus honnête que
  // de le recommander à tout le monde.
  if (revenuMensuel >= 3200)
    out.push({
      id: 'per',
      titre: 'Regarder le PER (seulement si ton taux d’imposition est élevé)',
      texte:
        "Ce que tu y verses se déduit de ton revenu imposable : intéressant à partir de la tranche à 30 %, peu utile en dessous. Contrepartie sévère : l'argent est bloqué jusqu'à la retraite (sauf achat de résidence principale).",
      urgence: 'plus-tard',
    })

  // Le livret déduit des comptes déclarés compte comme fait, sans rien déclarer :
  // l'app le sait déjà, le redemander serait lui faire répéter ce qu'elle voit.
  return out.map((e) => ({ ...e, fait: !!faites[e.id] }))
}

/**
 * Où en est le parcours d'ouverture.
 * `prochaine` est la première enveloppe qui reste à ouvrir, dans l'ordre — c'est
 * la seule chose à faire maintenant, et l'écran n'a besoin de mettre en avant
 * que celle-là.
 */
export function avancementEnveloppes(liste = []) {
  const faites = liste.filter((e) => e.fait).length
  const prochaine = liste.find((e) => !e.fait && e.urgence === 'now') || liste.find((e) => !e.fait) || null
  return { faites, total: liste.length, prochaine, toutFait: liste.length > 0 && faites === liste.length }
}

// ---------------------------------------------------------------------------
// Projection — ce que devient un versement mensuel
// ---------------------------------------------------------------------------

/** Capital atteint en versant `mensuel` € pendant `annees`, à `taux` annuel. */
export function projeter(mensuel, annees, taux) {
  const n = Math.round(annees * 12)
  const verse = mensuel * n
  if (n <= 0) return { verse: 0, valeur: 0, gain: 0 }
  const r = Math.pow(1 + taux, 1 / 12) - 1
  const valeur = r === 0 ? verse : mensuel * ((Math.pow(1 + r, n) - 1) / r)
  return { verse: arrondi(verse), valeur: arrondi(valeur), gain: arrondi(valeur - verse) }
}

// Trois scénarios plutôt qu'un chiffre unique : un seul nombre se lit comme une
// promesse. Le rendement dépend de la part investie en marchés — un plan à
// 30 % d'actions ne peut pas viser le rendement d'un plan à 90 %.
function scenarios(mensuel, annees, partRisquee) {
  const base = [
    { cle: 'defavorable', label: 'Décennie difficile', tauxRisque: 0.02 },
    { cle: 'median', label: 'Scénario médian', tauxRisque: 0.06 },
    { cle: 'favorable', label: 'Décennie favorable', tauxRisque: 0.09 },
  ]
  const tauxSans = 0.017 // livrets : ordre de grandeur du Livret A
  return base.map((s) => {
    const taux = s.tauxRisque * partRisquee + tauxSans * (1 - partRisquee)
    return { ...s, taux, ...projeter(mensuel, annees, taux) }
  })
}

// ---------------------------------------------------------------------------
// Le plan complet
// ---------------------------------------------------------------------------

/**
 * @param {object} e entrées
 * @param {string} e.coeur         clé de COEURS (cœur actions : world | sp500)
 * @param {object} e.allocPerso    répartition sur mesure, en % ({epargne, bourse, crypto})
 * @param {string} e.profil        clé de PROFILS
 * @param {number} e.horizon       en années
 * @param {number} e.revenu        revenu mensuel net
 * @param {number} e.coutVie       dépenses obligatoires mensuelles
 * @param {number} e.loisirs       budget plaisir mensuel
 * @param {number} e.capaciteSaisie  montant mensuel imposé par l'utilisateur (optionnel)
 * @param {number} e.fondsCibleMontant  matelas visé (€)
 * @param {number} e.epargneSecurisee   ce qui est DÉJÀ sur des livrets (€)
 * @param {number} e.mensualiteImposee  mises de côté à date déjà engagées (€/mois)
 * @param {boolean} e.aDejaLivret
 * @param {object} [e.faites]      enveloppes déjà ouvertes, déclarées par l'utilisateur
 */
export function construirePlan(e) {
  const profil = PROFILS[e.profil] ? e.profil : 'equilibre'
  const horizon = Number(e.horizon) || 10
  const coeur = COEURS[e.coeur] ? e.coeur : 'world'
  const alloc = allocationCible(profil, horizon, e.allocPerso, e.partDirecte)
  // Les actions en direct sont de l'exposition marché au même titre que les
  // fonds : les oublier ici sous-estimerait le rendement ET le risque annoncés.
  const partRisquee = alloc.bourse + num(alloc.actions) + alloc.crypto

  const revenu = num(e.revenu)
  const coutVie = num(e.coutVie)
  const loisirs = num(e.loisirs)
  const resteTheorique = Math.max(0, revenu - coutVie - loisirs)
  const capacite = e.capaciteSaisie != null ? Math.max(0, num(e.capaciteSaisie)) : resteTheorique

  // Cascade mensuelle — le même ordre que le Conseiller, pour que les deux
  // écrans ne se contredisent jamais.
  const misesDeCote = Math.min(capacite, Math.max(0, num(e.mensualiteImposee)))
  const apresMisesDeCote = capacite - misesDeCote

  const matelasCible = Math.max(0, num(e.fondsCibleMontant))
  const matelasActuel = Math.max(0, num(e.epargneSecurisee))
  const matelasManque = Math.max(0, matelasCible - matelasActuel)
  const versMatelas = Math.min(apresMisesDeCote, matelasManque)
  const investissable = apresMisesDeCote - versMatelas
  const moisMatelas = versMatelas > 0 ? Math.ceil(matelasManque / versMatelas) : matelasManque > 0 ? null : 0

  // Le reste se répartit selon les poids RELATIFS des poches investies : les
  // cibles sont exprimées sur le patrimoine total, pas sur le versement.
  const poidsRisque = alloc.bourse + num(alloc.actions) + alloc.crypto + alloc.epargne
  const part = (p) => (poidsRisque > 0 ? (investissable * p) / poidsRisque : 0)
  // Arrondi qui conserve la somme : cinq lignes arrondies chacune de leur côté
  // afficheraient 901 € sous un total de 900 €, et l'utilisateur aurait raison
  // de ne plus faire confiance au reste de l'écran.
  const [vMises, vMatelas, vBourse, vActions, vCrypto, vEpargne] = repartirEntiers(capacite, [
    misesDeCote,
    versMatelas,
    part(alloc.bourse),
    part(num(alloc.actions)),
    part(alloc.crypto),
    part(alloc.epargne),
  ])
  const mensuel = {
    misesDeCote: vMises,
    matelas: vMatelas,
    bourse: vBourse,
    actions: vActions,
    crypto: vCrypto,
    epargne: vEpargne,
    total: arrondi(capacite),
  }
  const investMensuel = mensuel.bourse + mensuel.actions + mensuel.crypto + mensuel.epargne

  // Projection : sur ce qui part réellement à l'investissement chaque mois,
  // et seulement une fois le matelas rempli — annoncer un capital qui suppose
  // d'investir dès le premier mois alors que le plan dit l'inverse serait faux.
  const anneesInvest = Math.max(0, horizon - (moisMatelas || 0) / 12)
  const projections = investMensuel > 0 ? scenarios(investMensuel, anneesInvest, partRisquee) : []

  const avertissements = []
  if (capacite <= 0)
    avertissements.push(
      "Avec les chiffres saisis, il ne reste rien à la fin du mois. Aucun plan d'investissement ne tient sans ça : commence par la page Objectifs pour dégager ne serait-ce que 50 € par mois."
    )
  if (horizon < 3)
    avertissements.push(
      "Sur moins de 3 ans, la bourse n'est pas un placement mais un pari : il faut que l'argent soit là le jour J. Ton plan reste donc sur des livrets — c'est la bonne réponse, pas un lot de consolation."
    )
  if (PROFILS[profil].avertissement) avertissements.push(PROFILS[profil].avertissement)
  // Sur mesure : AUCUN commentaire sur la répartition choisie. L'app a nommé
  // les écarts un temps (« tu exposes X % », « ta poche crypto pèse Y % ») ;
  // l'utilisateur a tranché : choisir ses pourcentages, c'est ne pas vouloir
  // qu'on les commente. Les seuls avertissements qui restent portent sur la
  // FAISABILITÉ (rien à épargner, plan intenable) — des faits, pas des avis.

  if (matelasManque > 0 && moisMatelas === null)
    avertissements.push(
      "Ton argent de secours n'est pas constitué et rien ne peut l'alimenter ce mois-ci : c'est la première brique à poser, avant tout investissement."
    )
  if (e.capaciteSaisie != null && num(e.capaciteSaisie) > resteTheorique && resteTheorique > 0)
    avertissements.push(
      `Tu prévois d'épargner ${Math.round(num(e.capaciteSaisie))} € alors qu'il ne reste que ${Math.round(resteTheorique)} € une fois tes dépenses payées. Un plan intenable se solde par un retrait au premier imprévu.`
    )

  return {
    profil,
    horizon,
    coeur,
    alloc,
    // Relu tel quel à la réouverture du plan : sans lui, l'écran retomberait
    // sur « aucune action en direct » et effacerait le choix de l'utilisateur.
    partDirecte: e.partDirecte == null ? null : Math.min(Math.max(num(e.partDirecte), 0), PART_DIRECTE_MAX),
    partRisquee,
    capacite: arrondi(capacite),
    resteTheorique: arrondi(resteTheorique),
    mensuel,
    investMensuel,
    matelas: { cible: arrondi(matelasCible), actuel: arrondi(matelasActuel), manque: arrondi(matelasManque), mois: moisMatelas },
    supports: supportsRecommandes(alloc, coeur, profil),
    enveloppes: enveloppes({ alloc, aDejaLivret: !!e.aDejaLivret, revenuMensuel: revenu, horizon, faites: e.faites }),
    projections,
    anneesInvest,
    avertissements,
  }
}

/**
 * Traduction du plan en réglages de l'app : c'est ce qui rend le plan vivant.
 * Les cibles héritées (ETH/BTC/autres séparés) sont remises à zéro comme le
 * fait l'écran Réglages — une seule poche crypto fait foi.
 */
export function reglagesDuPlan(plan) {
  return {
    // Plus de cibleLiquidites : la trésorerie du compte courant est calculée
    // par l'app à partir des dépenses, elle ne se règle pas en pourcentage.
    cibleEpargne: plan.alloc.epargne,
    cibleBourse: plan.alloc.bourse,
    cibleActions: num(plan.alloc.actions),
    cibleCrypto: plan.alloc.crypto,
    cibleCryptoEth: 0,
    cibleCryptoBtc: 0,
    cibleCryptoAutres: 0,
  }
}

// Libellés des cibles, dans l'ordre où l'écran Réglages les présente.
const CIBLES = [
  { cle: 'cibleEpargne', label: 'Livrets au-delà du secours' },
  { cle: 'cibleBourse', label: 'ETF & fonds' },
  { cle: 'cibleActions', label: 'Actions en direct' },
  { cle: 'cibleCrypto', label: 'Crypto' },
]

/**
 * Ce qui a divergé entre le plan enregistré et les réglages effectifs.
 *
 * Le plan écrit les réglages au moment où on l'applique — et pas après : les
 * modifier à la main est un droit, pas une erreur. Mais un plan appliqué AVANT
 * qu'une poche existe (les actions en direct, par exemple) laisse un écart que
 * rien ne signale : le plan affiche 5 %, les réglages disent 0, et l'app suit
 * les réglages en silence. On nomme donc l'écart, et l'utilisateur tranche.
 *
 * Le demi-point de tolérance est celui de l'arrondi des cibles (arrondiPct) :
 * en dessous, il n'y a pas de désaccord, juste de la virgule.
 *
 * @returns {Array<{cle, label, duPlan, actuel}>} vide si tout concorde
 */
export function ecartsAvecLePlan(plan, parametres = {}) {
  if (!plan?.alloc) return []
  const voulu = reglagesDuPlan(plan, parametres)
  return CIBLES.filter(({ cle }) => Math.abs(num(voulu[cle]) - num(parametres[cle])) > 0.005).map(
    ({ cle, label }) => ({ cle, label, duPlan: num(voulu[cle]), actuel: num(parametres[cle]) })
  )
}

const num = (x) => {
  const n = Number(x)
  return Number.isFinite(n) ? n : 0
}
const arrondi = (n) => Math.round(num(n) * 100) / 100

/**
 * Arrondit des montants AU CENTIME en gardant leur somme égale à `total`
 * (méthode du plus fort reste : les fractions perdues vont aux lignes qui en
 * ont le plus perdu, jamais à la même par convention d'ordre).
 *
 * Au centime et non à l'euro : le plan porte sur de l'argent réel, et une
 * capacité de 912,40 € ne doit pas se répartir en lignes qui totalisent 912.
 */
function repartirEntiers(total, valeurs) {
  const cible = Math.round(num(total) * 100)
  const bas = valeurs.map((v) => Math.floor(Math.max(0, num(v)) * 100))
  let reste = cible - bas.reduce((s, v) => s + v, 0)
  const ordre = valeurs
    .map((v, i) => {
      const c = Math.max(0, num(v)) * 100
      return { i, frac: c - Math.floor(c) }
    })
    .sort((a, b) => b.frac - a.frac)
  // reste > 0 : on distribue les euros manquants ; reste < 0 (total arrondi
  // vers le bas) : on retire aux lignes qui ont le moins de décimales à perdre.
  for (let k = 0; reste > 0 && k < ordre.length; k++, reste--) bas[ordre[k].i]++
  for (let k = ordre.length - 1; reste < 0 && k >= 0; k--) {
    if (bas[ordre[k].i] > 0) {
      bas[ordre[k].i]--
      reste++
    }
  }
  return bas.map((c) => c / 100)
}

// ---- Relire un plan déjà fait ----
//
// Un plan appliqué disparaissait derrière une ligne de texte : on ne pouvait
// plus le RELIRE, seulement le refaire. Or c'est un document de référence — la
// répartition qu'on s'est fixée, la durée sur laquelle on s'est engagé — et un
// document se consulte. Cette fonction en tire le résumé affichable, sans rien
// recalculer : ce sont les choix mémorisés le jour où le plan a été appliqué.
//
// Elle signale aussi l'âge du plan. Un plan se refait quand la vie change
// (salaire, horizon, tolérance au risque) ; sans rappel, il vieillit en silence
// et l'app finit par conseiller selon des règles vieilles de trois ans.
const PLAN_PERIME_MOIS = 12

export function resumePlan(plan, { today = new Date() } = {}) {
  if (!plan?.profil) return null
  const profil = PROFILS[plan.profil] || PROFILS.perso
  const coeur = COEURS[plan.coeur] || COEURS.world
  // La répartition mémorisée fait foi : un plan sur mesure ne doit pas se
  // relire avec les pourcentages du profil type le plus proche.
  const alloc = plan.alloc || profil.alloc
  const parts = [
    { key: 'epargne', label: 'Sécurisé', part: num(alloc.epargne) },
    { key: 'bourse', label: 'ETF & fonds', part: num(alloc.bourse) },
    { key: 'actions', label: 'Actions', part: num(alloc.actions) },
    { key: 'crypto', label: 'Crypto', part: num(alloc.crypto) },
  ].filter((p) => p.part > 0)

  let moisDepuis = null
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(plan.dateISO))) {
    const [an, mois] = String(plan.dateISO).split('-').map(Number)
    moisDepuis = Math.max(0, (today.getFullYear() - an) * 12 + (today.getMonth() - (mois - 1)))
  }
  return {
    profil,
    coeur,
    horizon: Number(plan.horizon) || 0,
    parts,
    partRisquee: num(alloc.bourse) + num(alloc.actions) + num(alloc.crypto),
    dateISO: plan.dateISO || null,
    moisDepuis,
    aRevoir: moisDepuis != null && moisDepuis >= PLAN_PERIME_MOIS,
  }
}
