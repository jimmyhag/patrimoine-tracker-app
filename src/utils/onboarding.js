// Démarrage guidé : qu'est-ce qui manque pour que l'app fonctionne VRAIMENT ?
// Fonctions PURES, testées.
//
// ⚠️ L'état d'avancement est déduit des DONNÉES, jamais d'un drapeau posé dans
// le navigateur. Un drapeau ment deux fois : sur un autre appareil il a disparu
// (le guide harcèle quelqu'un de déjà configuré), et sur le même appareil il
// survit à un guide fermé sans rien remplir (l'app reste vide et muette).
// Les données, elles, disent la vérité partout.
//
// Deux niveaux :
//   • requis    → sans ça, l'app affiche des zéros et le Conseiller se tait.
//                 La checklist de l'accueil insiste tant que ce n'est pas fait.
//   • conseillé → l'app marche sans, mais mieux avec. Proposé, jamais imposé.

import { toNum } from './format'
import { tourComplet } from './tourFeatures'

/**
 * Les tâches, dans l'ordre où le guide les fait faire.
 * @returns {Array<{id: string, requis: boolean, fait: boolean, titre: string, detail: string}>}
 */
export function tachesOnboarding(data) {
  const comptes = data?.comptes || []
  const o = data?.objectifs || {}
  const aDesPlacements =
    (data?.bourse?.items?.length || 0) +
      (data?.cryptoEth?.items?.length || 0) +
      (data?.cryptoBtc?.items?.length || 0) >
    0

  return [
    {
      id: 'compte',
      requis: true,
      fait: comptes.length > 0,
      titre: 'Ajouter au moins un compte',
      detail: "Ton compte courant, avec son solde d'aujourd'hui. Sans lui, tout affiche zéro.",
    },
    {
      id: 'revenu',
      requis: true,
      fait: toNum(o.revenuMensuel) > 0,
      titre: 'Renseigner ton revenu mensuel',
      detail: 'Ce que tu reçois chaque mois, net. Une moyenne suffit.',
    },
    {
      id: 'coutVie',
      requis: true,
      fait: toNum(o.coutVieMensuel) > 0,
      titre: 'Renseigner ton coût de la vie',
      detail: 'Loyer, charges, courses, transport — ce que tu paies même en galère.',
    },
    {
      id: 'epargne',
      requis: false,
      fait: toNum(o.epargneMensuelle) > 0,
      titre: "Fixer un objectif d'épargne mensuelle",
      detail: 'Combien tu veux mettre de côté chaque mois.',
    },
    {
      id: 'placements',
      requis: false,
      fait: aDesPlacements,
      titre: 'Déclarer tes placements (si tu en as)',
      detail: 'Bourse et crypto, avec leurs dates : tes gains réels seront calculés.',
    },
    {
      id: 'decouverte',
      requis: false,
      fait: tourComplet(data),
      titre: "Faire le tour des fonctions de l'app",
      detail: 'Relevés bancaires, import CSV ou PDF, historique reconstitué… essaie chaque carte.',
    },
    {
      id: 'objectif',
      requis: false,
      fait: toNum(o.patrimoineNet) > 0,
      titre: 'Te donner un cap de patrimoine',
      detail: 'Le montant total que tu vises — ce qui donne du sens aux efforts.',
    },
  ]
}

/** Il reste des tâches indispensables ⇒ l'app n'est pas encore fonctionnelle. */
export function onboardingRequis(data) {
  return tachesOnboarding(data).some((t) => t.requis && !t.fait)
}

/** Résumé pour la checklist : « 2/3 indispensables, 1/3 conseillées ». */
export function progressionOnboarding(data) {
  const taches = tachesOnboarding(data)
  const requis = taches.filter((t) => t.requis)
  const conseils = taches.filter((t) => !t.requis)
  return {
    taches,
    requisFaits: requis.filter((t) => t.fait).length,
    requisTotal: requis.length,
    conseilsFaits: conseils.filter((t) => t.fait).length,
    conseilsTotal: conseils.length,
    complet: requis.every((t) => t.fait),
  }
}
