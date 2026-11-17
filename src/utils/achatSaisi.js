// 🧮 Ce qu'on déduit d'un achat saisi à la main — fonction PURE, testée.
//
// LE BOGUE QUI A MOTIVÉ CE FICHIER. Un achat Trade Republic : 499,87 € payés,
// 38,11 € l'action, 1,00 € de frais, 13,090241 titres reçus. Saisi dans l'app,
// il devenait 12,9853 titres — 0,1 titre de moins, et personne pour le voir.
//
// Cause : le champ « frais » était en POURCENTS, et « 1 » y avait été tapé pour
// « 1 euro ». 1 % de 499,87 fait 5,00 € au lieu de 1,00 €, donc 494,87 € nets
// au lieu de 498,87 €, donc 12,9853 titres au lieu de 13,090241. L'app avait
// fait exactement ce qu'on lui demandait. C'est la saisie qui était piégeuse.
//
// LA RÉPONSE. La quantité est le chiffre que le courtier IMPRIME : il est exact,
// il est sous les yeux de celui qui saisit, et il ne dépend d'aucune convention.
// Quand il est fourni, il fait foi et ce sont les FRAIS qu'on en déduit :
//
//        frais = montant brut − quantité × prix
//
// La même égalité comptable que partout ailleurs dans l'app. Elle rend la
// question « % ou € ? » sans objet : 499,87 − 13,090241 × 38,11 = 1,00 €, et
// le doute est levé par l'arithmétique plutôt que par l'utilisateur.
//
// Quand la quantité n'est pas fournie, on garde l'ancien sens de lecture
// (la quantité se déduit des frais) : tout le monde n'a pas le chiffre exact
// sous la main.
import { toNum } from './format'

const round2 = (n) => Math.round(n * 100) / 100

/**
 * @param {object} p
 * @param {number|string} p.brut   montant débité, frais compris
 * @param {number|string} p.prix   prix unitaire payé
 * @param {number|string} p.qte    quantité reçue — vide si inconnue
 * @param {number|string} p.frais  valeur saisie dans le champ « frais »
 * @param {'pct'|'eur'} p.unite    unité de ce champ
 * @returns {{qte, fraisEur, fraisRatio, net, source: 'qte'|'frais', alerte: string|null}}
 */
export function resoudreAchat({ brut, prix, qte, frais, unite = 'pct' } = {}) {
  const b = toNum(brut)
  const p = toNum(prix)
  const q = qte === '' || qte == null ? null : toNum(qte)

  // 1. La quantité est connue : elle fait foi, les frais s'en déduisent.
  if (q != null && q > 0 && p > 0 && b > 0) {
    const fraisEur = round2(b - q * p)
    // Payer MOINS que la valeur des titres reçus n'existe pas : c'est une
    // faute de frappe (prix ou quantité). On refuse de l'interpréter en frais
    // négatifs, qui gonfleraient le patrimoine sans rien signaler.
    if (fraisEur < -0.005) {
      return {
        qte: q,
        fraisEur: 0,
        fraisRatio: 0,
        net: b,
        source: 'qte',
        alerte: `${q} × ${p} € = ${round2(q * p)} €, soit plus que les ${round2(b)} € débités. Vérifie le prix ou la quantité.`,
      }
    }
    const net = round2(q * p)
    return {
      qte: q,
      fraisEur: Math.max(0, fraisEur),
      fraisRatio: b > 0 ? Math.max(0, fraisEur) / b : 0,
      net,
      source: 'qte',
      // Des frais énormes trahissent presque toujours un prix saisi dans la
      // mauvaise devise, ou une quantité recopiée de travers.
      alerte:
        fraisEur > b * 0.15
          ? `Ça ferait ${round2(fraisEur)} € de frais sur ${round2(b)} €. Vérifie le prix unitaire.`
          : null,
    }
  }

  // 2. Sans quantité : l'ancien calcul, la quantité se déduit des frais.
  const saisi = toNum(frais)
  const fraisRatio = unite === 'eur' ? (b > 0 ? Math.min(1, saisi / b) : 0) : saisi / 100
  const fraisEur = b * fraisRatio
  const net = b - fraisEur
  return {
    qte: p > 0 ? net / p : 0,
    fraisEur,
    fraisRatio,
    net,
    source: 'frais',
    alerte: null,
  }
}
