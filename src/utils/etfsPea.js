// 🧺 Les ETF éligibles PEA que l'app nomme — SOURCE UNIQUE.
//
// Ce fichier existe pour empêcher une divergence qui a déjà eu lieu : le plan
// de démarrage recommandait un fonds absent de l'annuaire de recherche. Résultat,
// l'app disait « achète celui-ci » et ne savait ni le trouver ni le coter.
//
// Quatre endroits lisent cette liste, et un seul l'écrit :
//   • le plan de démarrage (utils/investmentPlan → « Quoi acheter »)
//   • la recherche de support (components/invest/SupportSearch)
//   • l'annuaire publié avec le site (scripts/fetch-cours → recherche.json)
//   • les cours publiés chaque jour  (scripts/fetch-cours → cours.json)
//
// ⚠️ Règle d'ajout : n'inscrire ici QUE des fonds dont on connaît le symbole
// Yahoo exact. Un fonds sans cotation vérifiable produit une ligne morte —
// l'utilisateur la choisit, rien ne s'affiche, et il perd confiance dans le
// reste. Mieux vaut trois entrées qui marchent que dix dont deux mentent.
//
// `ticker`  : ce qu'on montre à l'humain (celui de sa banque)
// `yahoo`   : le symbole de cotation, avec sa place (.PA = Euronext Paris)
// `isin`    : le seul identifiant stable — un fonds change de nom
//             (Lyxor → Amundi), jamais d'ISIN. C'est lui qu'on tape chez son
//             courtier, et c'est lui qu'on affiche pour vérification.
export const ETFS_PEA = [
  {
    indice: 'world',
    nom: 'iShares MSCI World Swap PEA',
    ticker: 'WPEA',
    yahoo: 'WPEA.PA',
    isin: 'IE0002XZSHO1',
    note: "Part à quelques euros seulement : 50 € par mois s'investissent presque en entier, sans miettes qui dorment sur le compte-espèces.",
  },
  {
    indice: 'world',
    nom: 'Amundi PEA Monde MSCI World',
    ticker: 'DCAM',
    yahoo: 'DCAM.PA',
    isin: 'FR0011869353',
    note: "L'équivalent Amundi, sur la même liste à frais réduits chez plusieurs courtiers français.",
  },
  {
    indice: 'sp500',
    nom: 'Amundi PEA S&P 500',
    ticker: 'PE500',
    yahoo: 'PE500.PA',
    isin: 'FR0013412285',
  },
]

/** Les ETF proposés pour un cœur de portefeuille donné ('world' | 'sp500'). */
export const etfsPeaDe = (indice) => ETFS_PEA.filter((e) => e.indice === indice)
