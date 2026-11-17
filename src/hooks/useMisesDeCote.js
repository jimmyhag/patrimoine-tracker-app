// CRUD des mises de côté, quelle que soit leur origine.
//
// Tout ce qui est CRÉÉ va dans `projets[]` : c'est la seule cible d'écriture.
// Les `provisions[]` des comptes existants restent lisibles et modifiables ;
// dès qu'on touche l'une d'elles, elle migre d'elle-même vers `projets[]`
// (migration douce : rien n'est réécrit en masse, rien ne peut être perdu).
import { useData } from '../contexts/DataContext'
import { todayISO, uuid } from '../utils/format'

// Chaque écriture est une opération nommée (utils/operations.js), appliquée
// aux listes du serveur — supprimer un projet ici n'efface pas la
// modification d'un autre faite ailleurs. Elle cherche la ligne là où elle vit
// SUR LE SERVEUR : une provision héritée a pu être migrée vers projets[] par
// un autre appareil entre-temps (Q11).
export function useMisesDeCote() {
  const { data, modifier: operation } = useData()

  const ajouter = (valeurs) => {
    const id = uuid()
    operation('ajouterProjet', { projet: { id, montantActuel: 0, ...valeurs } })
    return id
  }

  // Modifier une ligne héritée la fait passer dans projets[] au passage —
  // une seule fois : déjà migrée, c'est le projet existant qu'on modifie.
  const modifier = (ligne, valeurs) => operation('modifierMiseDeCote', { id: ligne.id, valeurs })

  const supprimer = (ligne) => operation('supprimerMiseDeCote', { id: ligne.id })

  // Versement : on note ce qui vient d'être mis de côté (l'argent reste sur les comptes)
  const deposer = (ligne, nouveauMontant) => operation('deposerMiseDeCote', { id: ligne.id, montant: nouveauMontant })

  // ✅ « C'est payé ? » — la dépense est réglée : la ligne quitte le plan et,
  // si un compte est indiqué, l'argent en sort VRAIMENT. C'est le seul moment
  // où une mise de côté touche un solde : avant le règlement, l'argent est
  // encore là, simplement promis. Déjà payée (ici, ou sur un autre appareil
  // pas encore vu) : rien, et surtout pas un second débit (Q10).
  const marquerPaye = (ligne, { montant = null, compteId = null } = {}) =>
    operation('marquerPaye', { id: ligne.id, montant, compteId, payeLe: todayISO() })

  // Erreur de manipulation : la ligne revient dans le plan. Le solde du compte,
  // lui, n'est PAS recrédité — on ne réécrit pas un mouvement bancaire réel
  // dans le dos de l'utilisateur ; l'écran le dit.
  const annulerPaiement = (ligne) => operation('annulerPaiement', { id: ligne.id })

  // Ordre de financement des projets SANS date : les factures passent avant,
  // par date, et un projet daté prend sa place par échéance (Q13). On permute
  // donc deux projets sans date, en sautant tout ce qui a une date entre eux.
  // Le voisin est celui que l'utilisateur voit ; l'opération ne permute que
  // si l'ordre n'est pas déjà le bon — rejouée, elle ne défait rien.
  const deplacer = (ligne, direction) => {
    if (ligne.source !== 'projets' || ligne.echeance) return
    const sansDate = (data?.projets || []).filter((p) => !p.imposee && !p.dateCible)
    const k = sansDate.findIndex((p) => p.id === ligne.id)
    const voisin = sansDate[k + direction]
    if (k < 0 || !voisin) return
    operation('deplacerProjet', { id: ligne.id, voisinId: voisin.id, direction })
  }

  return { ajouter, modifier, supprimer, deposer, deplacer, marquerPaye, annulerPaiement }
}
