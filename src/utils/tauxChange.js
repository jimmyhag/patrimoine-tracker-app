// 💱 Quel taux dollar→euro a-t-on le droit d'utiliser ? — fonctions PURES, testées.
//
// LE BOGUE. Une action américaine s'affichait à 303,15 € quand le courtier
// disait 282,10 €. Ni un décalage de cotation ni un arrondi : 7,5 % d'écart,
// exactement le rapport entre le taux réel (0,856) et un 0,92 ÉCRIT EN DUR
// dans le code des mois plus tôt. La récupération du taux avait échoué, et
// l'app se rabattait sur cette valeur périmée — sans rien dire.
//
// C'est la faute la plus grave possible ici : un chiffre faux qui a l'air
// juste. Il contamine la valorisation, le PnL, le patrimoine total, et
// personne ne peut le repérer puisque rien ne le signale.
//
// LA RÈGLE, la même que pour les relevés : on ne devine pas. Un taux vient
// d'une source datée ; s'il n'y en a aucune de fraîche, on REFUSE de convertir
// plutôt que d'inventer. L'app affiche alors « cours indisponible » — ce qui
// se voit, se corrige, et n'abîme rien.

// Un taux de change bouge de quelques pourcents par mois : au-delà d'une
// semaine, il n'est plus une mesure mais un souvenir.
export const AGE_MAX_MS = 7 * 24 * 60 * 60 * 1000

// Bornes de bon sens. L'euro et le dollar n'ont jamais été à plus de 50 % l'un
// de l'autre ; hors de là, ce n'est pas un taux, c'est une réponse cassée.
const PLAUSIBLE = (t) => Number.isFinite(t) && t > 0.5 && t < 1.5

const age = (at, maintenant) => {
  const t = typeof at === 'number' ? at : Date.parse(at)
  return Number.isFinite(t) ? maintenant - t : Infinity
}

/**
 * @param {{taux, at}|null} publie  taux publié avec le site (cours.json)
 * @param {{taux, at}|null} cache   dernier taux connu sur l'appareil
 * @returns {{taux: number, source: 'publie'|'cache', ageMs: number}|null}
 *          null = aucune source utilisable, il faut REFUSER de convertir
 */
export function tauxUtilisable({ publie, cache, maintenant, ageMax = AGE_MAX_MS } = {}) {
  const now = maintenant ?? 0
  const candidats = [
    { ...(publie || {}), source: 'publie' },
    { ...(cache || {}), source: 'cache' },
  ]
  for (const c of candidats) {
    if (!PLAUSIBLE(c.taux)) continue
    const ageMs = age(c.at, now)
    if (ageMs > ageMax || ageMs < 0) continue
    return { taux: c.taux, source: c.source, ageMs }
  }
  return null
}
