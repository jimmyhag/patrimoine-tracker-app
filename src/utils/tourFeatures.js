// Les fonctions présentées par le tour (components/FeatureTour) — module PUR,
// partagé avec utils/onboarding : c'est cette liste qui définit quand le tour
// est « fait » (toutes les cartes essayées), et elle doit rester importable
// dans les tests sans tirer de composant React.
//
// tab: onglet cible · intent: écran à ouvrir en arrivant (consommé par la page)

export const FEATURES = [
  {
    id: 'plan',
    emoji: '🧭',
    titre: 'Par où commencer quand on n’a rien investi',
    texte:
      "Deux questions, et l'app écrit ton plan : quoi ouvrir, dans quel ordre, quoi acheter et à quel rythme. Coche ce que tu as déjà, elle passe à la suite.",
    ou: 'Accueil → « Par où je commence ? »',
    tab: 'dashboard',
  },
  {
    id: 'releves',
    emoji: '🏦',
    titre: 'Tes relevés bancaires, lus pour toi',
    texte:
      "Dépose les PDF de ta banque : l'app y lit tes vrais revenus et tes vraies dépenses, et remplit tes objectifs. Tout est lu sur ton téléphone, rien n'est envoyé — sauf, si tu l'acceptes, la mise en page anonymisée d'un relevé refusé.",
    ou: 'Comptes → bouton Relevé',
    tab: 'comptes',
    intent: 'releve',
  },
  {
    id: 'historique',
    emoji: '🕰',
    titre: "Remonter le temps : ton historique reconstitué",
    texte:
      "Un bouton réécrit tes mois passés avec les vrais chiffres : le solde imprimé sur le relevé, et tes placements au cours de l'époque. Ta courbe raconte enfin le vrai passé.",
    ou: 'Comptes → Relevé → « Reconstituer ton historique »',
    tab: 'comptes',
    intent: 'releve',
  },
  {
    id: 'importCsv',
    emoji: '📥',
    titre: 'Importer tous tes achats en une fois (CSV ou PDF)',
    texte:
      "Dépose le CSV de ton courtier (ou son PDF d'ordres, ou colle le tableau) : toutes tes lignes rentrent d'un coup, avec leurs dates. Un modèle est téléchargeable.",
    ou: 'Invest → ton support → bouton Import',
    tab: 'bourse',
    intent: 'import-achats',
  },
  {
    id: 'depensesMois',
    emoji: '💸',
    titre: 'Savoir où tu en es avant la fin du mois',
    texte:
      "Ce qu'il te reste, et combien par jour d'ici ta paie. Ce qui revient chaque mois se déclare une fois ; le reste se note en un montant.",
    ou: 'Plus → Dépenses',
    tab: 'depenses',
  },
  {
    id: 'majRapide',
    emoji: '⚡',
    titre: 'Màj rapide — et rattraper un mois oublié',
    texte:
      "Le rituel du mois en 30 secondes : tous tes soldes d'un coup. Un mois oublié se rattrape avec la case prévue.",
    ou: 'Comptes → bouton Màj rapide',
    tab: 'comptes',
  },
  {
    id: 'debitAuto',
    emoji: '🛒',
    titre: 'Tes achats débitent tes liquidités tout seuls',
    texte:
      "À chaque achat, le compte choisi est débité du montant. Pas de double saisie.",
    ou: "À l'enregistrement d'un achat (Bourse / Crypto)",
    tab: 'bourse',
  },
    {
    id: 'misesDeCote',
    emoji: '🎯',
    titre: 'Mettre de côté : factures à venir et projets',
    texte:
      "Impôts, vacances, un projet : note ce à quoi ton argent est déjà promis. L'app calcule combien mettre de côté chaque mois, et le Conseiller arrête de te proposer de l'investir.",
    ou: 'Onglet De côté',
    tab: 'projets',
  },
  {
    id: 'sauvegarde',
    emoji: '💾',
    titre: 'Sauvegarde complète en un fichier',
    texte:
      "Exporte tout dans un fichier, restaure quand tu veux. À faire avant un gros changement.",
    ou: 'Paramètres → Données',
    tab: 'parametres',
  },
]

/** Toutes les fonctions ont-elles été essayées ? */
export function tourComplet(data) {
  return FEATURES.every((f) => !!data?.tourEtapes?.[f.id])
}

/** Avancement : { faits, total } — pour le compteur du bandeau et du tour. */
export function progressionTour(data) {
  return { faits: FEATURES.filter((f) => !!data?.tourEtapes?.[f.id]).length, total: FEATURES.length }
}
