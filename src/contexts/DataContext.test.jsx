// @vitest-environment jsdom
//
// Plusieurs appareils sur le même compte (docs/specs/synchro-multi-appareils.md).
//
// Le vrai DataProvider et les vrais hooks, branchés sur le faux service
// Firestore (services/firestoreFaux.js) : il garde la version du SERVEUR à
// part de ce que l'appareil a reçu, et sait faire écrire « un autre appareil »
// sans que celui-ci l'ait vu. Ce qui compte, c'est le document du serveur à
// la fin : rien de ce que l'autre appareil a écrit ne doit y manquer.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, renderHook, waitFor } from '@testing-library/react'
import { DataProvider, useData } from './DataContext'
import { creerFirestoreFaux } from '../services/firestoreFaux'
import { appliquerOperationUnique } from '../utils/operations'
import { useAccounts } from '../hooks/useAccounts'
import { useDepenses, useRecurrentesAuto } from '../hooks/useDepenses'
import { useHistory } from '../hooks/useHistory'
import { useInvestSection } from '../hooks/useInvestSection'
import { useMisesDeCote } from '../hooks/useMisesDeCote'
import { effacerMiroir, lireFile, lireMiroir } from '../utils/miroirLocal'

// Des références stables : un nouvel utilisateur à chaque rendu rouvrirait
// l'écouteur sans fin. `etat.user` passe à null pour une déconnexion.
const { etat, toast } = vi.hoisted(() => ({ etat: { user: { uid: 'moi' } }, toast: vi.fn() }))
vi.mock('./AuthContext', () => ({ useAuth: () => ({ user: etat.user }) }))
vi.mock('./ToastContext', () => ({ useToast: () => toast }))
// Le vrai service est le défaut du DataProvider : il ne doit pas ouvrir de
// connexion Firebase pendant les tests, qui injectent tous le faux.
vi.mock('../firebase', () => ({ db: null, auth: null }))

const DOCUMENT = {
  comptes: [
    { id: 'courant', nom: 'Compte courant', type: 'Courant', solde: 1240 },
    { id: 'livretA', nom: 'Livret A', type: 'Épargne', produit: 'livretA', solde: 8500 },
  ],
  depenses: [],
  projets: [
    { id: 'vacances', libelle: 'Vacances', montantCible: 1200, montantActuel: 300 },
    { id: 'velo', libelle: 'Vélo', montantCible: 600, montantActuel: 100 },
  ],
  bourse: { ticker: 'ESE.PA', cours: 30.2, items: [] },
  recurrentes: [
    { id: 'box', libelle: 'Box internet', montant: 31.96, jour: 5, actif: true, compteId: 'courant', dernierApplique: '2026-09' },
  ],
  recurrentesAppliquees: [],
  historique: [],
}

const achat = (date) => ({ date, type: 'achat', plateforme: 'Autre', montantBrut: 302, prixAchat: 30.2, fraisPct: 0, qte: 10 })
const solde = (doc, id) => doc.comptes.find((c) => c.id === id).solde
const appelsA = (faux, operation) => faux.appels.filter((a) => a.operation === operation).length
const libelles = (doc) => doc.depenses.map((d) => d.libelle)
// La file de l'appareil (M3) : les noms des opérations en attente
const enFile = () => lireFile('moi').map((o) => o.nom)
// Le réseau revient : le navigateur le dit (`online`), la file repart
const revenirEnLigne = (faux) =>
  act(() => {
    faux.remettreEnLigne()
    window.dispatchEvent(new Event('online'))
  })

// Un appareil : le DataProvider sur le faux service, et le hook de l'écran.
// `rendu` : pour démonter l'app ou la rendre à nouveau.
async function appareil(faux, hook = () => ({}), sortie = {}) {
  const wrapper = ({ children }) => <DataProvider service={faux.service}>{children}</DataProvider>
  const rendu = renderHook(() => ({ ...hook(), donnees: useData() }), { wrapper })
  await waitFor(() => expect(rendu.result.current.donnees.data).not.toBeNull())
  sortie.rendu = rendu
  return rendu.result
}

beforeEach(() => {
  localStorage.clear()
  toast.mockClear()
  // Le 5 octobre 2026 : jour de l'échéance de la box. Seule la date est
  // simulée, les minuteries restent réelles (waitFor).
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 9, 5, 9, 0))
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  etat.user = { uid: 'moi' }
})

describe('Plusieurs appareils sur le même compte', () => {
  it('Deux appareils modifient deux comptes différents', async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useAccounts)
    faux.ecrireDepuisUnAutreAppareil((d) => ({
      comptes: d.comptes.map((c) => (c.id === 'livretA' ? { ...c, solde: 9000 } : c)),
    }))
    expect(solde(ecran.current.donnees.data, 'livretA')).toBe(8500) // pas encore vu

    act(() => {
      ecran.current.updateBalances({ courant: 1300 })
    })

    await waitFor(() => expect(faux.ecritures).toHaveLength(1))
    expect(solde(faux.document(), 'courant')).toBe(1300)
    expect(solde(faux.document(), 'livretA')).toBe(9000)
  })

  it('Deux appareils ajoutent chacun une dépense', async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useDepenses)
    // L'autre appareil écrit entre la lecture et l'écriture de la transaction :
    // Firestore rejoue la fonction sur la version qui contient sa dépense.
    faux.entreLectureEtEcriture((d) => ({
      depenses: [...d.depenses, { id: 'autre', date: '2026-10-05', montant: 8.4, libelle: 'Boulangerie', compteId: 'courant' }],
      comptes: d.comptes.map((c) => (c.id === 'courant' ? { ...c, solde: 1231.6 } : c)),
    }))

    act(() => {
      ecran.current.addDepense({ montant: 12.5, libelle: 'Pharmacie', compteId: 'courant' })
    })

    await waitFor(() => expect(faux.ecritures).toHaveLength(1))
    expect(faux.document().depenses.map((d) => d.libelle)).toEqual(['Boulangerie', 'Pharmacie'])
    // Et les deux débits : le second part du solde déjà débité par l'autre
    expect(solde(faux.document(), 'courant')).toBe(1219.1)
  })

  it("Un appareil supprime un projet pendant que l'autre en modifie un autre", async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useMisesDeCote)
    faux.ecrireDepuisUnAutreAppareil((d) => ({
      projets: d.projets.map((p) => (p.id === 'vacances' ? { ...p, montantActuel: 450 } : p)),
    }))

    act(() => {
      ecran.current.supprimer({ id: 'velo', source: 'projets' })
    })

    await waitFor(() => expect(faux.ecritures).toHaveLength(1))
    expect(faux.document().projets).toEqual([
      { id: 'vacances', libelle: 'Vacances', montantCible: 1200, montantActuel: 450 },
    ])
  })

  it("Un achat ajouté sur un appareil survit à un achat ajouté sur l'autre", async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, () => useInvestSection('bourse'))
    faux.ecrireDepuisUnAutreAppareil((d) => ({ bourse: { items: [...d.bourse.items, { id: 'autre', ...achat('2026-10-02') }] } }))

    act(() => {
      ecran.current.addPurchase(achat('2026-10-05'))
    })

    await waitFor(() => expect(faux.ecritures).toHaveLength(1))
    const journal = faux.document().bourse.items
    expect(journal.map((i) => i.date)).toEqual(['2026-10-02', '2026-10-05'])
    expect(faux.document().bourse.cours).toBe(30.2) // le reste de la section intact
  })

  it("Une échéance récurrente n'est débitée qu'une fois", async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    // Aucun des deux n'a encore vu l'écriture de l'autre
    faux.retenirLaSynchro()
    const Appareil = () => {
      useRecurrentesAuto()
      return null
    }
    render(
      <>
        <DataProvider service={faux.service}>
          <Appareil />
        </DataProvider>
        <DataProvider service={faux.service}>
          <Appareil />
        </DataProvider>
      </>
    )

    // Chacun applique les échéances dues…
    await waitFor(() => expect(appelsA(faux, 'modifierUserData')).toBe(2))
    await waitFor(() => expect(faux.ecritures).toHaveLength(1))
    // … et le serveur n'en garde qu'un prélèvement
    expect(solde(faux.document(), 'courant')).toBe(1208.04)
    expect(faux.document().recurrentesAppliquees).toEqual([
      expect.objectContaining({ recurrenteId: 'box', montant: 31.96, date: '2026-10-05' }),
    ])
  })

  it("La photo du mois n'est écrite que si elle change", async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    faux.retenirLaSynchro()
    const autre = await appareil(faux, useHistory)
    const ecran = await appareil(faux, useHistory)
    // L'autre appareil enregistre la photo du mois, avec les mêmes valeurs
    act(() => {
      autre.current.takeSnapshot()
    })
    await waitFor(() => expect(faux.ecritures).toHaveLength(1))
    expect(ecran.current.historique).toEqual([]) // pas encore vue ici

    act(() => {
      ecran.current.takeSnapshot()
    })

    await waitFor(() => expect(appelsA(faux, 'modifierUserData')).toBe(2))
    expect(faux.ecritures).toHaveLength(1) // rien de plus n'est écrit
    expect(faux.document().historique).toHaveLength(1)
  })

  it("La modification s'affiche tout de suite", async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useAccounts)
    faux.retenirLesReponses()

    act(() => {
      ecran.current.updateBalances({ courant: 1300 })
    })

    // Le serveur n'a pas encore répondu…
    expect(faux.ecritures).toHaveLength(0)
    expect(solde(faux.document(), 'courant')).toBe(1240)
    // … le nouveau solde est déjà à l'écran
    expect(ecran.current.comptes.find((c) => c.id === 'courant').solde).toBe(1300)

    faux.repondre()
    await waitFor(() => expect(solde(faux.document(), 'courant')).toBe(1300))
  })

  it("Hors ligne, la modification est gardée sur l'appareil", async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useDepenses)
    faux.mettreHorsLigne()

    act(() => {
      ecran.current.addDepense({ montant: 12.5, libelle: 'Pharmacie', compteId: 'courant' })
    })

    // Affichée, gardée dans la file de l'appareil, pas encore sur le serveur…
    expect(libelles(ecran.current.donnees.data)).toEqual(['Pharmacie'])
    await waitFor(() => expect(appelsA(faux, 'modifierUserData')).toBe(1)) // essayée, hors ligne
    expect(enFile()).toEqual(['ajouterDepense'])
    expect(faux.document().depenses).toEqual([])

    // … et envoyée au retour du réseau
    revenirEnLigne(faux)
    await waitFor(() => expect(libelles(faux.document())).toEqual(['Pharmacie']))
    expect(solde(faux.document(), 'courant')).toBe(1227.5)
    expect(faux.ecritures.map((e) => e.type)).toEqual(['transaction'])
    await waitFor(() => expect(enFile()).toEqual([]))
  })
  it('Écrire une liste sans passer par une fonction est refusé', async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux)
    const { patch } = ecran.current.donnees

    expect(() => patch({ comptes: [] })).toThrow(/modifier/)
    // À toute profondeur : le journal d'une section l'est aussi
    expect(() => patch({ bourse: { items: [] } })).toThrow(/modifier/)

    expect(appelsA(faux, 'saveUserData')).toBe(0)
    expect(ecran.current.donnees.data.comptes).toHaveLength(2)
    expect(faux.document()).toEqual(DOCUMENT)
  })

  it("Un champ simple s'écrit toujours directement", async () => {
    const faux = creerFirestoreFaux({ ...DOCUMENT, bourse: { ticker: 'ESE.PA', cours: 30.2, items: [{ id: 'a1', ...achat('2026-09-02') }] } })
    const ecran = await appareil(faux)

    act(() => {
      ecran.current.donnees.patch({ bourse: { cours: 31.5 } })
    })

    await waitFor(() => expect(faux.ecritures).toEqual([{ type: 'fusion', partiel: { bourse: { cours: 31.5 } } }]))
    expect(faux.document().bourse).toEqual({ ticker: 'ESE.PA', cours: 31.5, items: [{ id: 'a1', ...achat('2026-09-02') }] })
    expect(ecran.current.donnees.data.bourse.items).toHaveLength(1)
  })

  it('Le remplacement total ne change pas', async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux)
    const importe = {
      ...DOCUMENT,
      comptes: [{ id: 'importe', nom: 'Compte importé', type: 'Courant', solde: 500 }],
      projets: [],
    }

    await act(() => ecran.current.donnees.save(importe))

    // Le même appel qu'avant : le document entier, en une écriture
    expect(faux.ecritures).toEqual([{ type: 'fusion', partiel: importe }])
    expect(faux.document().comptes).toEqual(importe.comptes)
    expect(faux.document().projets).toEqual([])
    expect(ecran.current.donnees.data.comptes).toEqual(importe.comptes)
  })

  it("Un ajout rejoué n'est pas ajouté deux fois", async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useDepenses)
    // La première tentative arrive au serveur, sa réponse se perd : la même
    // fonction est rejouée sur la version qui contient déjà la dépense.
    faux.perdreLaProchaineReponse()

    act(() => {
      ecran.current.addDepense({ montant: 12.5, libelle: 'Pharmacie', compteId: 'courant' })
    })

    await waitFor(() => expect(faux.ecritures.length).toBeGreaterThan(0))
    await waitFor(() => expect(ecran.current.depenses).toHaveLength(1))
    expect(faux.document().depenses.map((d) => d.libelle)).toEqual(['Pharmacie'])
    expect(solde(faux.document(), 'courant')).toBe(1227.5)
  })

  it("Un paiement marqué sur deux appareils ne débite qu'une fois", async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    faux.retenirLaSynchro()
    const premier = await appareil(faux, useMisesDeCote)
    const second = await appareil(faux, useMisesDeCote)
    const velo = { id: 'velo', source: 'projets', montantCible: 600 }

    act(() => {
      premier.current.marquerPaye(velo, { compteId: 'courant' })
    })
    await waitFor(() => expect(faux.ecritures).toHaveLength(1))
    // Le second ne l'a pas encore vu : pour lui, le vélo n'est pas payé
    expect(second.current.donnees.data.projets.find((p) => p.id === 'velo').payeLe).toBeUndefined()

    act(() => {
      second.current.marquerPaye(velo, { compteId: 'courant' })
    })

    await waitFor(() => expect(appelsA(faux, 'modifierUserData')).toBe(2))
    expect(solde(faux.document(), 'courant')).toBe(640)
  })

  it("Une provision migrée deux fois ne crée qu'un projet", async () => {
    const assurance = { id: 'assurance', libelle: 'Assurance auto', montantCible: 480, montantActuel: 120 }
    const faux = creerFirestoreFaux({ ...DOCUMENT, provisions: [assurance] })
    const ecran = await appareil(faux, useMisesDeCote)
    // Un autre appareil l'a déjà fait passer dans projets[]
    faux.ecrireDepuisUnAutreAppareil((d) => ({ provisions: [], projets: [...d.projets, { ...assurance, montantCible: 450 }] }))

    act(() => {
      ecran.current.modifier({ ...assurance, source: 'provisions' }, { montantCible: 500 })
    })

    await waitFor(() => expect(faux.ecritures).toHaveLength(1))
    const memes = faux.document().projets.filter((p) => p.id === 'assurance')
    expect(memes).toHaveLength(1)
    expect(memes[0].montantCible).toBe(500)
    expect(faux.document().provisions).toEqual([])
  })

  it("Une modification refusée par le serveur est retirée de l'écran", async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useAccounts)
    faux.retenirLesReponses()
    faux.echouerProchaineTransaction({ erreur: 'echec', cause: 'refus', message: 'Missing or insufficient permissions.' })

    act(() => {
      ecran.current.updateBalances({ courant: 1300 })
    })
    expect(solde(ecran.current.donnees.data, 'courant')).toBe(1300) // affichée tout de suite…

    act(() => faux.repondre())

    // … puis retirée : l'écran et le miroir reviennent à la version du serveur
    await waitFor(() => expect(solde(ecran.current.donnees.data, 'courant')).toBe(1240))
    expect(solde(lireMiroir('moi'), 'courant')).toBe(1240)
    // En français, selon le type d'erreur, jamais le message brut du SDK (Q21)
    expect(toast).toHaveBeenCalledWith(
      "Ta modification n'a pas été enregistrée : le serveur l'a refusée (reconnecte-toi, puis réessaie)",
      'error'
    )
  })

  it('Une modification qui ne passe pas reste en file et part plus tard', async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useDepenses)
    faux.rendreLeReseauMuet()

    act(() => {
      ecran.current.addDepense({ montant: 12.5, libelle: 'Pharmacie', compteId: 'courant' })
    })
    await waitFor(() => expect(appelsA(faux, 'modifierUserData')).toBe(1)) // sans réponse

    expect(libelles(ecran.current.donnees.data)).toEqual(['Pharmacie'])
    expect(enFile()).toEqual(['ajouterDepense'])
    expect(faux.document().depenses).toEqual([])

    // Le réseau répond de nouveau : elle part
    revenirEnLigne(faux)
    await waitFor(() => expect(libelles(faux.document())).toEqual(['Pharmacie']))
    expect(solde(faux.document(), 'courant')).toBe(1227.5)
    await waitFor(() => expect(enFile()).toEqual([]))
  })
  it("Une erreur réseau en ligne n'efface pas l'écriture d'un autre appareil", async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useDepenses)
    faux.ecrireDepuisUnAutreAppareil((d) => ({
      depenses: [...d.depenses, { id: 'autre', date: '2026-10-05', montant: 8.4, libelle: 'Boulangerie', compteId: 'courant' }],
    }))
    faux.echouerProchaineTransaction({ erreur: 'reseau', message: 'unavailable' })

    act(() => {
      ecran.current.addDepense({ montant: 12.5, libelle: 'Pharmacie', compteId: 'courant' })
    })

    await waitFor(() => expect(faux.document().depenses.map((d) => d.libelle)).toEqual(['Boulangerie', 'Pharmacie']), {
      timeout: 3000,
    })
    // Retentée en transaction, pas écrite en fusion par-dessus l'autre
    expect(faux.ecritures.map((e) => e.type)).toEqual(['transaction'])
  })

  it("Un aller-retour du serveur ne fait pas réapparaître l'ancien chiffre", async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useAccounts)
    faux.retenirLesReponses()

    act(() => {
      ecran.current.updateBalances({ courant: 1300 })
    })
    // Une version du serveur arrive, sans cette modification (mais avec celle
    // d'un autre appareil)
    faux.ecrireDepuisUnAutreAppareil((d) => ({
      comptes: d.comptes.map((c) => (c.id === 'livretA' ? { ...c, solde: 9000 } : c)),
    }))
    act(() => faux.diffuser())

    expect(solde(ecran.current.donnees.data, 'courant')).toBe(1300)
    expect(solde(ecran.current.donnees.data, 'livretA')).toBe(9000)

    act(() => faux.repondre())
    await waitFor(() => expect(solde(faux.document(), 'courant')).toBe(1300))
    expect(solde(ecran.current.donnees.data, 'courant')).toBe(1300)
  })

  it("Une dépense confirmée n'est pas effacée par une modification suivante", async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, () => ({ ...useDepenses(), ...useAccounts() }))
    // Le serveur confirme la première dépense, mais sa version ne revient pas
    faux.retenirLaSynchro()
    act(() => {
      ecran.current.addDepense({ montant: 12.5, libelle: 'Pharmacie', compteId: 'courant' })
    })
    await waitFor(() => expect(faux.ecritures).toHaveLength(1))

    // Hors ligne : une autre dépense, puis un compte renommé
    faux.mettreHorsLigne()
    act(() => {
      ecran.current.addDepense({ montant: 8.4, libelle: 'Boulangerie', compteId: 'courant' })
    })
    act(() => {
      ecran.current.updateAccount({ id: 'courant', nom: 'Compte joint' }, { touches: ['nom'] })
    })
    expect(enFile()).toEqual(['ajouterDepense', 'modifierCompte'])

    // La file est rejouée
    revenirEnLigne(faux)
    await waitFor(() => expect(enFile()).toEqual([]))
    expect(libelles(faux.document())).toEqual(['Pharmacie', 'Boulangerie'])
    expect(solde(faux.document(), 'courant')).toBe(1219.1)
    expect(faux.document().comptes.find((c) => c.id === 'courant').nom).toBe('Compte joint')
  })
  it("Fermer l'app pendant l'attente garde la saisie", async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const sortie = {}
    const ecran = await appareil(faux, useDepenses, sortie)
    faux.rendreLeReseauMuet()
    act(() => {
      ecran.current.addDepense({ montant: 12.5, libelle: 'Pharmacie', compteId: 'courant' })
    })
    await waitFor(() => expect(appelsA(faux, 'modifierUserData')).toBe(1))

    // L'app est fermée avant toute réponse, puis rouverte en ligne
    sortie.rendu.unmount()
    expect(enFile()).toEqual(['ajouterDepense'])
    faux.remettreEnLigne()
    await appareil(faux, useDepenses)

    await waitFor(() => expect(libelles(faux.document())).toEqual(['Pharmacie']))
    expect(solde(faux.document(), 'courant')).toBe(1227.5) // une seule fois
    await waitFor(() => expect(enFile()).toEqual([]))
  })
  it('Une modification rejouée de la file ne double rien', async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useDepenses)
    // La transaction aboutit, mais l'appareil ne reçoit qu'une erreur réseau :
    // la dépense reste dans la file
    faux.perdreLaReponseApresCommit()

    act(() => {
      ecran.current.addDepense({ montant: 12.5, libelle: 'Pharmacie', compteId: 'courant' })
    })
    await waitFor(() => expect(faux.ecritures).toHaveLength(1))
    expect(enFile()).toEqual(['ajouterDepense'])

    // La file est rejouée
    await waitFor(() => expect(enFile()).toEqual([]), { timeout: 3000 })
    expect(appelsA(faux, 'modifierUserData')).toBe(2)
    expect(libelles(faux.document())).toEqual(['Pharmacie'])
    expect(solde(faux.document(), 'courant')).toBe(1227.5)
    expect(faux.ecritures).toHaveLength(1)
  })
  it('Modifier un compte garde la trace de ses virements', async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useAccounts)
    // Un virement fait ailleurs a laissé sa trace sur le compte courant
    faux.ecrireDepuisUnAutreAppareil((d) => ({
      comptes: d.comptes.map((c) => (c.id === 'courant' ? { ...c, virements: ['v-autre'] } : c)),
    }))
    const vuIci = ecran.current.comptes.find((c) => c.id === 'courant')
    expect(vuIci.virements).toBeUndefined() // pas encore vue

    act(() => {
      ecran.current.updateAccount({ ...vuIci, nom: 'Compte joint' })
    })

    await waitFor(() => expect(faux.ecritures).toHaveLength(1))
    const courant = faux.document().comptes.find((c) => c.id === 'courant')
    expect(courant.nom).toBe('Compte joint')
    expect(courant.virements).toEqual(['v-autre'])
  })

  it('Une dépense confirmée puis supprimée ne revient pas', async () => {
    // 1. Supprimée hors ligne sur cet appareil, dans les 30 secondes
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useDepenses)
    act(() => {
      ecran.current.addDepense({ montant: 12.5, libelle: 'Erreur', compteId: 'courant' })
    })
    await waitFor(() => expect(faux.ecritures).toHaveLength(1)) // confirmée
    await waitFor(() => expect(enFile()).toEqual([]))
    faux.mettreHorsLigne()
    act(() => {
      ecran.current.removeDepense(ecran.current.depenses[0].id)
    })
    expect(libelles(ecran.current.donnees.data)).toEqual([])
    act(() => {
      ecran.current.addDepense({ montant: 3, libelle: 'Café', compteId: 'courant' })
    })
    revenirEnLigne(faux)
    await waitFor(() => expect(enFile()).toEqual([]))
    expect(libelles(faux.document())).toEqual(['Café'])
    expect(solde(faux.document(), 'courant')).toBe(1237)
    expect(libelles(ecran.current.donnees.data)).toEqual(['Café'])
    cleanup()
    localStorage.clear()

    // 2. Supprimée sur un autre appareil, dans les 30 secondes
    const faux2 = creerFirestoreFaux(DOCUMENT)
    const ecran2 = await appareil(faux2, useDepenses)
    act(() => {
      ecran2.current.addDepense({ montant: 12.5, libelle: 'Erreur', compteId: 'courant' })
    })
    await waitFor(() => expect(faux2.ecritures).toHaveLength(1))
    faux2.ecrireDepuisUnAutreAppareil((d) => ({
      depenses: [],
      comptes: d.comptes.map((c) => (c.id === 'courant' ? { ...c, solde: 1240 } : c)),
    }))
    act(() => faux2.diffuser())
    expect(libelles(ecran2.current.donnees.data)).toEqual([])
    expect(solde(ecran2.current.donnees.data, 'courant')).toBe(1240)
    act(() => {
      ecran2.current.addDepense({ montant: 3, libelle: 'Café', compteId: 'courant' })
    })
    await waitFor(() => expect(libelles(faux2.document())).toEqual(['Café']))
    expect(solde(faux2.document(), 'courant')).toBe(1237)
  })
  it('Une remise à zéro oublie les modifications confirmées', async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useDepenses)
    // Confirmée, mais sa version du serveur n'est pas encore revenue
    faux.retenirLaSynchro()
    act(() => {
      ecran.current.addDepense({ montant: 12.5, libelle: 'Pharmacie', compteId: 'courant' })
    })
    await waitFor(() => expect(faux.ecritures).toHaveLength(1))

    const vierge = { ...DOCUMENT, comptes: [], depenses: [] }
    await act(() => ecran.current.donnees.save(vierge))
    // La version suivante vient du cache de l'appareil
    faux.mettreHorsLigne()
    act(() => faux.relacherLaSynchro())

    expect(ecran.current.donnees.data.depenses).toEqual([])
    expect(ecran.current.donnees.data.comptes).toEqual([])
    expect(faux.document().depenses).toEqual([])
  })

  it('Renommer un compte ne remet pas son ancien solde', async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useAccounts)
    const vuIci = ecran.current.comptes.find((c) => c.id === 'courant')
    // Virement de 100 € vers le Livret A, fait sur un autre appareil
    faux.ecrireDepuisUnAutreAppareil((d) => ({
      comptes: d.comptes.map((c) =>
        c.id === 'courant'
          ? { ...c, solde: 1140, virements: ['v1'] }
          : c.id === 'livretA'
            ? { ...c, solde: 8600 }
            : c
      ),
    }))

    act(() => {
      // Le formulaire, ouvert avant le virement, porte encore l'ancien solde
      ecran.current.updateAccount({ ...vuIci, nom: 'Compte joint' })
    })

    await waitFor(() => expect(faux.ecritures).toHaveLength(1))
    const courant = faux.document().comptes.find((c) => c.id === 'courant')
    expect(courant).toMatchObject({ nom: 'Compte joint', solde: 1140, virements: ['v1'] })
    expect(solde(faux.document(), 'livretA')).toBe(8600)
    expect(faux.document().depenses).toEqual([])
  })

  it("Une version du serveur antérieure à une écriture ne l'efface pas", async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useDepenses)
    faux.retenirLaSynchro()
    act(() => {
      ecran.current.addDepense({ montant: 12.5, libelle: 'Pharmacie', compteId: 'courant' })
    })
    act(() => {
      ecran.current.addDepense({ montant: 5, libelle: 'Boulangerie', compteId: 'courant' })
    })
    await waitFor(() => expect(faux.ecritures).toHaveLength(2)) // deux dépenses confirmées

    // Une version du serveur antérieure aux deux arrive, puis une troisième dépense
    act(() => faux.livrer({ ...DOCUMENT, theme: 'light' }, { local: false }))
    act(() => {
      ecran.current.addDepense({ montant: 3, libelle: 'Café', compteId: 'courant' })
    })

    await waitFor(() => expect(faux.ecritures).toHaveLength(3))
    expect(libelles(faux.document())).toEqual(['Pharmacie', 'Boulangerie', 'Café'])
    expect(solde(faux.document(), 'courant')).toBe(1219.5)
  })
  it("Une suppression hors ligne n'est pas défaite par la dépense supprimée", async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useDepenses)
    faux.retenirLaSynchro()
    act(() => {
      ecran.current.addDepense({ montant: 12.5, libelle: 'Erreur', compteId: 'courant' })
    })
    await waitFor(() => expect(faux.ecritures).toHaveLength(1)) // confirmée

    faux.mettreHorsLigne()
    act(() => {
      ecran.current.removeDepense(ecran.current.depenses[0].id)
    })
    // Le cache de l'appareil émet sa version, qui n'a jamais vu la dépense
    act(() => faux.livrer({ ...DOCUMENT }, { local: true }))

    expect(ecran.current.depenses).toEqual([])
    act(() => faux.relacherLaSynchro())
    revenirEnLigne(faux)
    await waitFor(() => expect(enFile()).toEqual([]))
    expect(faux.document().depenses).toEqual([])
    expect(solde(faux.document(), 'courant')).toBe(1240)
  })

  it("Les modifications en file sont rejouées dans l'ordre", async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useDepenses)
    faux.mettreHorsLigne()
    act(() => {
      ecran.current.addDepense({ montant: 12.5, libelle: 'Erreur', compteId: 'courant' })
    })
    act(() => {
      ecran.current.removeDepense(ecran.current.depenses[0].id)
    })
    expect(enFile()).toEqual(['ajouterDepense', 'supprimerDepense'])

    revenirEnLigne(faux)
    await waitFor(() => expect(enFile()).toEqual([]))
    expect(faux.document().depenses).toEqual([])
    expect(solde(faux.document(), 'courant')).toBe(1240)
  })

  it('Une remise à zéro vide la file', async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useDepenses)
    faux.mettreHorsLigne()
    act(() => {
      ecran.current.addDepense({ montant: 12.5, libelle: 'Pharmacie', compteId: 'courant' })
    })
    await act(() => new Promise((r) => setTimeout(r, 50))) // essayée, hors ligne : elle attend
    expect(enFile()).toEqual(['ajouterDepense'])

    // Hors ligne, save attend l'accusé du serveur (comme setDoc) : pas d'await
    const vierge = { ...DOCUMENT, depenses: [] }
    act(() => {
      ecran.current.donnees.save(vierge)
    })

    expect(enFile()).toEqual([])
    expect(ecran.current.depenses).toEqual([])
    const essais = appelsA(faux, 'modifierUserData')
    revenirEnLigne(faux)
    await act(() => new Promise((r) => setTimeout(r, 700)))
    expect(appelsA(faux, 'modifierUserData')).toBe(essais) // rien n'est rejoué
    expect(faux.document().depenses).toEqual([])
    expect(solde(faux.document(), 'courant')).toBe(1240)
  })

  it('Se déconnecter vide la file', async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const sortie = {}
    const ecran = await appareil(faux, useDepenses, sortie)
    faux.mettreHorsLigne()
    act(() => {
      ecran.current.addDepense({ montant: 12.5, libelle: 'Pharmacie', compteId: 'courant' })
    })
    await act(() => new Promise((r) => setTimeout(r, 50))) // essayée, hors ligne : elle attend
    expect(enFile()).toEqual(['ajouterDepense'])

    // Déconnexion : logout() efface le miroir, puis Firebase annonce « personne »
    effacerMiroir('moi')
    etat.user = null
    sortie.rendu.rerender()

    expect(enFile()).toEqual([])
    const essais = appelsA(faux, 'modifierUserData')
    revenirEnLigne(faux)
    await act(() => new Promise((r) => setTimeout(r, 700)))
    expect(appelsA(faux, 'modifierUserData')).toBe(essais) // rien n'est rejoué
    expect(faux.document().depenses).toEqual([])
    expect(lireMiroir('moi')).toBeNull() // rien ne réécrit le miroir
  })

  it('Une opération rejouée après une suppression ne revient pas', async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useDepenses)
    // Enregistrée sur le serveur, mais la réponse s'est perdue : elle reste en file
    faux.perdreLaReponseApresCommit()
    act(() => {
      ecran.current.addDepense({ montant: 12.5, libelle: 'Pharmacie', compteId: 'courant' })
    })
    await waitFor(() => expect(faux.ecritures).toHaveLength(1))
    faux.mettreHorsLigne()
    expect(enFile()).toEqual(['ajouterDepense'])

    // Un autre appareil la supprime (et rend l'argent), puis la file est rejouée
    faux.ecrireDepuisUnAutreAppareil((d) => ({
      depenses: [],
      comptes: d.comptes.map((c) => (c.id === 'courant' ? { ...c, solde: 1240 } : c)),
    }))
    revenirEnLigne(faux)

    await waitFor(() => expect(enFile()).toEqual([]))
    expect(faux.document().depenses).toEqual([])
    expect(solde(faux.document(), 'courant')).toBe(1240)
  })

  it('Une transaction abandonnée qui aboutit plus tard ne double rien', async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const sortie = {}
    const ecran = await appareil(faux, useDepenses, sortie)
    faux.retenirLaProchaineTransaction()
    act(() => {
      ecran.current.addDepense({ montant: 12.5, libelle: 'Pharmacie', compteId: 'courant' })
    })
    await waitFor(() => expect(faux.transactionsEnVol()).toBe(1))
    // Un réveil attend la transaction déjà lancée, sans en lancer une seconde (M9)
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await act(() => new Promise((r) => setTimeout(r, 50)))
    expect(appelsA(faux, 'modifierUserData')).toBe(1)

    // Abandonnée (l'app est fermée), relancée à la réouverture…
    sortie.rendu.unmount()
    await appareil(faux, useDepenses)
    await waitFor(() => expect(enFile()).toEqual([]))
    // … puis la première aboutit après la seconde
    await act(() => faux.relacherLesTransactions())

    expect(libelles(faux.document())).toEqual(['Pharmacie'])
    expect(solde(faux.document(), 'courant')).toBe(1227.5)
  })

  it('Une remise à zéro arrête une transaction en vol', async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useDepenses)
    faux.retenirLaProchaineTransaction()
    act(() => {
      ecran.current.addDepense({ montant: 12.5, libelle: 'Pharmacie', compteId: 'courant' })
    })
    await waitFor(() => expect(faux.transactionsEnVol()).toBe(1))

    const vierge = { ...DOCUMENT, comptes: [{ id: 'courant', nom: 'Compte courant', type: 'Courant', solde: 2000 }] }
    await act(() => ecran.current.donnees.save(vierge))
    await act(() => faux.relacherLesTransactions()) // la transaction d'avant aboutit

    expect(faux.document().depenses).toEqual([])
    expect(solde(faux.document(), 'courant')).toBe(2000)
    expect(ecran.current.depenses).toEqual([])
  })

  it('Un prélèvement rejoué le mois suivant ne redébite rien', async () => {
    // Le 31 octobre, hors ligne : le prélèvement d'octobre reste en file
    vi.setSystemTime(new Date(2026, 9, 31, 9, 0))
    const faux = creerFirestoreFaux(DOCUMENT)
    faux.mettreHorsLigne()
    await appareil(faux, () => {
      useRecurrentesAuto()
      return {}
    })
    await waitFor(() => expect(enFile()).toEqual(['prelevement']))

    // Un autre appareil a prélevé octobre et novembre
    faux.ecrireDepuisUnAutreAppareil((d) => ({
      recurrentes: d.recurrentes.map((r) => ({ ...r, dernierApplique: '2026-11' })),
      comptes: d.comptes.map((c) => (c.id === 'courant' ? { ...c, solde: 1176.08 } : c)),
    }))
    // La file est rejouée en novembre
    vi.setSystemTime(new Date(2026, 10, 6, 9, 0))
    revenirEnLigne(faux)

    await waitFor(() => expect(enFile()).toEqual([]))
    expect(solde(faux.document(), 'courant')).toBe(1176.08)
    expect(faux.document().recurrentes[0].dernierApplique).toBe('2026-11')
  })

  it("Une photo du mois rejouée après la fin du mois n'écrit rien", async () => {
    const photoOctobre = { id: 'oct', date: '2026-10-31', liquidites: 9999, bourse: 0, crypto: 0, trading: 0, actions: 0, details: [] }
    vi.setSystemTime(new Date(2026, 9, 31, 9, 0))
    const faux = creerFirestoreFaux({ ...DOCUMENT, historique: [photoOctobre] })
    const ecran = await appareil(faux, useHistory)
    faux.mettreHorsLigne()
    act(() => {
      ecran.current.takeSnapshot() // photo d'octobre, restée en file
    })
    await waitFor(() => expect(appelsA(faux, 'modifierUserData')).toBe(1))
    expect(enFile()).toEqual(['photoDuMois'])

    // La file est rejouée en novembre
    vi.setSystemTime(new Date(2026, 10, 6, 9, 0))
    revenirEnLigne(faux)

    await waitFor(() => expect(enFile()).toEqual([]))
    expect(faux.document().historique).toEqual([photoOctobre])
  })

  it("Une contention laisse l'opération en file", async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useDepenses)
    faux.echouerProchaineTransaction({ erreur: 'echec', cause: 'conflit', message: 'too much contention' })

    act(() => {
      ecran.current.addDepense({ montant: 12.5, libelle: 'Pharmacie', compteId: 'courant' })
    })
    await waitFor(() => expect(appelsA(faux, 'modifierUserData')).toBe(1))
    await act(() => new Promise((r) => setTimeout(r, 20)))

    // Elle reste en file, sans message de refus…
    expect(enFile()).toEqual(['ajouterDepense'])
    expect(toast).not.toHaveBeenCalled()
    expect(libelles(ecran.current.donnees.data)).toEqual(['Pharmacie'])
    // … et repart plus tard
    await waitFor(() => expect(libelles(faux.document())).toEqual(['Pharmacie']), { timeout: 3000 })
    await waitFor(() => expect(enFile()).toEqual([]))
  })

  it("Un réveil n'ouvre pas une seconde transaction", async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useDepenses)
    faux.retenirLaProchaineTransaction()
    act(() => {
      ecran.current.addDepense({ montant: 12.5, libelle: 'Pharmacie', compteId: 'courant' })
    })
    await waitFor(() => expect(faux.transactionsEnVol()).toBe(1))

    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await act(() => new Promise((r) => setTimeout(r, 50)))

    expect(appelsA(faux, 'modifierUserData')).toBe(1)
    await act(() => faux.relacherLesTransactions())
    expect(libelles(faux.document())).toEqual(['Pharmacie'])
  })

  it('Une transaction qui ne répond jamais est relancée sans rien doubler', async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux, useDepenses)
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date(2026, 9, 5, 9, 0))
    faux.retenirLaProchaineTransaction()
    act(() => {
      ecran.current.addDepense({ montant: 12.5, libelle: 'Pharmacie', compteId: 'courant' })
    })
    // Deux délais sans réponse : on attend toujours la même
    await act(() => vi.advanceTimersByTimeAsync(21_000))
    expect(appelsA(faux, 'modifierUserData')).toBe(1)
    // Le troisième : elle est oubliée, une nouvelle part et aboutit
    await act(() => vi.advanceTimersByTimeAsync(15_000))
    expect(appelsA(faux, 'modifierUserData')).toBe(2)
    expect(libelles(faux.document())).toEqual(['Pharmacie'])
    // La première aboutit aussi, plus tard : rien de doublé
    await act(() => faux.relacherLesTransactions())
    expect(libelles(faux.document())).toEqual(['Pharmacie'])
    expect(solde(faux.document(), 'courant')).toBe(1227.5)
  })

  it("Les cours d'un autre appareil n'effacent pas le registre", async () => {
    const faux = creerFirestoreFaux({
      ...DOCUMENT,
      investissements: [{ id: 'sol', nom: 'Solana', type: 'crypto', symbole: 'SOL', cours: 150, coursAt: '2026-10-05T08:00:00Z', items: [] }],
    })
    const ecran = await appareil(faux, useMisesDeCote)
    // Facture payée ici, commit arrivé, réponse perdue : restée en file
    faux.perdreLaReponseApresCommit()
    act(() => {
      ecran.current.marquerPaye({ id: 'velo', source: 'projets' }, { montant: 600, compteId: 'courant' })
    })
    await waitFor(() => expect(faux.ecritures).toHaveLength(1))
    faux.mettreHorsLigne()
    expect(enFile()).toEqual(['marquerPaye'])

    // Sur l'autre appareil : le paiement est annulé (sans recrédit, par
    // conception), puis 600 cours et 600 photos du mois
    faux.remettreEnLigne()
    const autre = (id, nom, args) =>
      faux.service.modifierUserData('moi', (d) => appliquerOperationUnique(d, { id, nom, args }, { moisCourant: '2026-10' }))
    await autre('B-annule', 'annulerPaiement', { id: 'velo' })
    for (let i = 0; i < 600; i++) {
      const at = new Date(Date.parse('2026-10-05T09:00:00Z') + i * 60_000).toISOString()
      await autre(`B-cours-${i}`, 'coursSupports', { recus: { sol: { price: 150 + (i + 1) * 0.37, at } } })
      await autre(`B-photo-${i}`, 'photoDuMois', { mois: '2026-10', entree: { id: `photo-${i}`, date: '2026-10-05' } })
    }

    // La file est rejouée
    revenirEnLigne(faux)
    await waitFor(() => expect(enFile()).toEqual([]))
    expect(solde(faux.document(), 'courant')).toBe(640) // payée une seule fois
    expect(faux.document().projets.find((p) => p.id === 'velo').payeLe).toBe('')
  })

  it("Une opération sans effet n'agit pas plus tard", async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const autre = (id, nom, args) => faux.service.modifierUserData('moi', (d) => appliquerOperationUnique(d, { id, nom, args }))
    const ecran = await appareil(faux, useMisesDeCote)
    faux.retenirLaSynchro() // cet appareil ne voit pas l'autre payer
    await autre('B-paye', 'marquerPaye', { id: 'velo', montant: 600, compteId: 'courant', payeLe: '2026-10-04' })

    // « Payer la facture » ici : sans effet (déjà payée), réponse perdue
    const avant = appelsA(faux, 'modifierUserData') // l'autre appareil passe par le même faux
    faux.perdreLaReponseApresCommit()
    act(() => {
      ecran.current.marquerPaye({ id: 'velo', source: 'projets' }, { montant: 600, compteId: 'courant' })
    })
    await waitFor(() => expect(appelsA(faux, 'modifierUserData')).toBe(avant + 1))
    await act(() => new Promise((r) => setTimeout(r, 20)))
    faux.mettreHorsLigne()
    expect(enFile()).toEqual(['marquerPaye'])

    // L'autre appareil annule son paiement, puis la file est rejouée
    faux.remettreEnLigne()
    await autre('B-annule', 'annulerPaiement', { id: 'velo' })
    revenirEnLigne(faux)
    await waitFor(() => expect(enFile()).toEqual([]))

    expect(faux.document().projets.find((p) => p.id === 'velo').payeLe).toBe('')
    expect(solde(faux.document(), 'courant')).toBe(640)
  })

  it('Une remise à zéro ne laisse pas revenir ce qui était déjà appliqué', async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    // L'autre appareil : dépense X enregistrée, réponse perdue, restée dans SA file
    const opX = {
      id: 'B-X',
      nom: 'ajouterDepense',
      args: { id: 'X', date: '2026-10-05', montant: 50, libelle: 'X', compteId: 'courant', today: '2026-10-05T09:00:00.000Z' },
    }
    const rejouerX = () => faux.service.modifierUserData('moi', (d) => appliquerOperationUnique(d, opX))
    await rejouerX()
    const ecran = await appareil(faux, useDepenses)
    // Ici, une dépense en file (hors ligne), puis la remise à zéro en ligne
    faux.mettreHorsLigne()
    act(() => {
      ecran.current.addDepense({ montant: 1, libelle: 'locale', compteId: 'courant' })
    })
    await act(() => new Promise((r) => setTimeout(r, 50)))
    faux.remettreEnLigne()
    const vierge = { ...DOCUMENT, comptes: [{ id: 'courant', nom: 'Compte courant', type: 'Courant', solde: 2000 }] }
    await act(() => ecran.current.donnees.save(vierge))

    await rejouerX() // la file de l'autre appareil repart

    expect(faux.document().depenses).toEqual([])
    expect(solde(faux.document(), 'courant')).toBe(2000)
  })

  it("Une remise à zéro arrête aussi les opérations d'un autre onglet", async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const ici = await appareil(faux, useDepenses)
    const autreOnglet = await appareil(faux, useDepenses)
    faux.retenirLaProchaineTransaction()
    act(() => {
      autreOnglet.current.addDepense({ montant: 12.5, libelle: 'Pharmacie', compteId: 'courant' })
    })
    await waitFor(() => expect(faux.transactionsEnVol()).toBe(1))

    const vierge = { ...DOCUMENT, comptes: [{ id: 'courant', nom: 'Compte courant', type: 'Courant', solde: 2000 }] }
    await act(() => ici.current.donnees.save(vierge))
    await act(() => faux.relacherLesTransactions()) // l'autre onglet rejoue sa file

    expect(faux.document().depenses).toEqual([])
    expect(solde(faux.document(), 'courant')).toBe(2000)
  })

  it('Un import refusé ne fait rien perdre', async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const service = {
      ...faux.service,
      saveUserData: async () => {
        throw Object.assign(new Error('Missing or insufficient permissions.'), { typeEchec: 'refus' })
      },
    }
    const wrapper = ({ children }) => <DataProvider service={service}>{children}</DataProvider>
    const rendu = renderHook(() => ({ ...useDepenses(), donnees: useData() }), { wrapper })
    await waitFor(() => expect(rendu.result.current.donnees.data).not.toBeNull())
    faux.mettreHorsLigne()
    act(() => {
      rendu.result.current.addDepense({ montant: 12.5, libelle: 'Pharmacie', compteId: 'courant' })
    })
    await act(() => new Promise((r) => setTimeout(r, 50)))

    const importe = { ...DOCUMENT, comptes: [{ id: 'courant', nom: 'Compte courant', type: 'Courant', solde: 2000 }] }
    await act(() => rendu.result.current.donnees.save(importe))

    // La dépense reste en file, l'écran montre la version du serveur (et la file)
    expect(enFile()).toEqual(['ajouterDepense'])
    expect(solde(rendu.result.current.donnees.data, 'courant')).toBe(1227.5)
    expect(libelles(rendu.result.current.donnees.data)).toEqual(['Pharmacie'])
    expect(toast).toHaveBeenCalledWith(
      "Ta modification n'a pas été enregistrée\u00a0: le serveur l'a refusée (reconnecte-toi, puis réessaie)",
      'error'
    )
    // … et elle repart
    revenirEnLigne(faux)
    await waitFor(() => expect(libelles(faux.document())).toEqual(['Pharmacie']))
    expect(solde(faux.document(), 'courant')).toBe(1227.5)
  })

  it("Une entrée d'historique datée plus tard n'empêche pas la photo du mois", async () => {
    const decembre = { id: 'dec', date: '2026-12-31', liquidites: 1, bourse: 0, crypto: 0, trading: 0, actions: 0, details: [] }
    const faux = creerFirestoreFaux({ ...DOCUMENT, historique: [decembre] })
    const ecran = await appareil(faux, useHistory)

    act(() => {
      ecran.current.takeSnapshot() // photo d'octobre, prise en octobre
    })

    await waitFor(() => expect(faux.ecritures).toHaveLength(1))
    expect(faux.document().historique.map((h) => h.date.slice(0, 7))).toEqual(['2026-10', '2026-12'])
  })
})

// Décision Q7, branche de production (Q17) : pas d'exception, mais un refus
// annoncé, et rien d'écrit.
describe('Le garde-fou de patch en production', () => {
  it('une liste passée à patch est refusée et annoncée, sans lever', async () => {
    vi.stubEnv('DEV', false)
    const faux = creerFirestoreFaux(DOCUMENT)
    const ecran = await appareil(faux)

    expect(() => ecran.current.donnees.patch({ comptes: [] })).not.toThrow()

    expect(toast).toHaveBeenCalledWith("Modification refusée par l'app : rien n'a été enregistré", 'error')
    expect(appelsA(faux, 'saveUserData')).toBe(0)
    expect(ecran.current.donnees.data.comptes).toHaveLength(2)
  })
})

// M6 : une transaction déjà partie au moment de la
// déconnexion, que Firestore exécute ensuite, n'écrit plus rien.
describe('La déconnexion pendant une transaction en vol', () => {
  it("La transaction partie avant la déconnexion n'écrit rien", async () => {
    const faux = creerFirestoreFaux(DOCUMENT)
    const sortie = {}
    const ecran = await appareil(faux, useDepenses, sortie)
    faux.retenirLaProchaineTransaction()
    act(() => {
      ecran.current.addDepense({ montant: 12.5, libelle: 'Pharmacie', compteId: 'courant' })
    })
    await waitFor(() => expect(faux.transactionsEnVol()).toBe(1))

    etat.user = null
    sortie.rendu.rerender()
    await act(() => faux.relacherLesTransactions())

    expect(faux.document().depenses).toEqual([])
    expect(solde(faux.document(), 'courant')).toBe(1240)
    expect(enFile()).toEqual([])
  })
})
