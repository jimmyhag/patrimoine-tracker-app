// Comptes & liquidités : lecture agrégée + CRUD sur data.comptes[]
//
// ⚠️ Toute modification MANUELLE d'un solde passe par ici, et déclenche la
// régularisation : la baisse constatée devient une dépense (voir
// utils/depensesMois.regularisation). Les débits automatiques — achat
// d'investissement, dépense saisie, prélèvement fixe — écrivent directement
// leurs comptes et ne passent donc pas par ces fonctions : sans cette
// séparation, chaque dépense notée créerait aussitôt une seconde dépense.
//
// Chaque écriture est une opération nommée (utils/operations.js) : les soldes
// se calculent sur la liste de comptes du serveur, pas sur celle que cet
// appareil avait sous les yeux — un autre appareil a pu en modifier un.
import { useMemo } from 'react'
import { useData } from '../contexts/DataContext'
import { aggregateAccounts } from '../utils/calculations'
import { virement } from '../utils/depensesMois'
import { todayISO, uuid } from '../utils/format'
import { comptesApresModification, comptesApresSoldes, montantRegularise } from '../utils/operations'

export function useAccounts() {
  const { data, modifier } = useData()
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `|| []` rend un tableau neuf quand la section est vide : un recalcul anodin sur un état vide
  const comptes = data?.comptes || []
  const agg = useMemo(() => aggregateAccounts(comptes), [comptes])

  // La dépense que noterait une baisse de solde : identifiant et date fixés
  // ici, identiques à chaque rejeu (Q15).
  const nouvelleDepense = () => {
    const maintenant = new Date()
    return { depense: { id: uuid(), date: todayISO(maintenant) }, today: maintenant.toISOString() }
  }

  const addAccount = (compte) => modifier('ajouterCompte', { compte: { id: uuid(), ...compte } })
  // Un livret lié tire son argent du compte désigné (mouvement miroir) : le
  // total ne bouge pas, la régularisation ne voit rien — remplir un livret
  // n'est pas une dépense.
  // Quels champs partent, posés sur le compte du serveur (dont la trace des
  // virements reste toujours celle du serveur, Q22) :
  //   • `touches` (le formulaire) : exactement ceux-là, même égaux à la
  //     valeur d'ouverture (Q29) ;
  //   • sinon, un objet partiel nomme lui-même ses champs : tous partent ;
  //   • un compte complet (copie de l'écran) : seuls ceux qui en diffèrent
  //     (Q25) — renommer un compte ne réécrit pas le solde qu'il affichait.
  // Renvoie le montant régularisé que montre l'écran (0 si rien) : une
  // dépense apparue toute seule doit s'expliquer.
  const updateAccount = (compte, { touches } = {}) => {
    const { virements: _copieEcran, ...saisi } = compte
    const vu = comptes.find((c) => c.id === compte.id)
    const complet = !!vu && Object.keys(vu).every((k) => k in compte)
    const part = ([k, v]) =>
      k === 'id' || (touches ? touches.includes(k) : !complet || JSON.stringify(v) !== JSON.stringify(vu[k]))
    const champs = Object.fromEntries(Object.entries(saisi).filter(part))
    if (vu && Object.keys(champs).length === 1) return 0 // rien à écrire
    modifier('modifierCompte', { champs, ...nouvelleDepense() })
    return montantRegularise(comptes, comptesApresModification(comptes, champs))
  }
  const removeAccount = (id) => modifier('supprimerCompte', { id })
  // ↔️ Virement : un mouvement déclaré, pas une correction de solde à
  // interpréter — aucune régularisation.
  const transferer = ({ deId, versId, montant }) => {
    if (!virement(comptes, { deId, versId, montant })) return false
    modifier('virement', { id: uuid(), deId, versId, montant })
    return true
  }
  // ⚡ Màj rapide : nouveaux soldes par id, une seule écriture pour tous les comptes
  const updateBalances = (soldesById) => {
    modifier('modifierSoldes', { soldesById, ...nouvelleDepense() })
    return montantRegularise(comptes, comptesApresSoldes(comptes, soldesById))
  }

  return { comptes, agg, addAccount, updateAccount, removeAccount, updateBalances, transferer }
}
