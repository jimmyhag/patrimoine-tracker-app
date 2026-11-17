// Suite de contrat de `modifierUserData`, commune à tous les adaptateurs du
// service Firestore (AGENTS.md, « Ports and adapters ») : le faux la passe
// dans `just check` (firestoreFaux.test.js), le vrai contre l'émulateur dans
// `npm run test:rules` (firestore.emulateur.test.js).
import { describe, expect, it } from 'vitest'
import { appliquerOperationUnique } from '../utils/operations'

/**
 * @param {string} nom l'adaptateur testé
 * @param {() => Promise<{
 *   service: any,
 *   uid: string,
 *   uidInterdit: string,
 *   ecrire: (doc: any) => Promise<void>,
 *   lire: () => Promise<any>,
 * }>} preparer un document vierge et de quoi l'écrire « depuis un autre appareil »
 */
export function contratModifierUserData(nom, preparer) {
  describe(`modifierUserData (${nom}) — le contrat du service`, () => {
    it('calcule l’écriture sur la version du serveur, fusionnée avec le reste', async () => {
      const { service, uid, ecrire, lire } = await preparer()
      // Écrite par un autre appareil : celui-ci ne l'a jamais vue
      await ecrire({ depenses: [{ id: 'autre', montant: 8.4 }], objectifs: { revenuMensuel: 2400 } })
      const r = await service.modifierUserData(uid, (d) => ({
        depenses: [...d.depenses, { id: 'moi', montant: 12.5 }],
      }))
      expect(r).toEqual({ ok: true })
      const lu = await lire()
      expect(lu.depenses.map((x) => x.id)).toEqual(['autre', 'moi'])
      expect(lu.objectifs.revenuMensuel).toBe(2400) // intact
      expect(lu.lastSync).toBeTruthy()
    })

    it('n’écrit rien quand la fonction rend null', async () => {
      const { service, uid, ecrire, lire } = await preparer()
      await ecrire({ theme: 'dark' })
      const avant = await lire()
      expect(await service.modifierUserData(uid, () => null)).toEqual({ ok: true })
      expect(await lire()).toEqual(avant)
    })

    // M8 : le registre des opérations appliquées s'écrit dans la même transaction
    it('une opération rejouée après d’autres modifications n’écrit rien', async () => {
      const { service, uid, ecrire, lire } = await preparer()
      await ecrire({ comptes: [{ id: 'courant', nom: 'Courant', type: 'Courant', solde: 100 }], depenses: [] })
      const operation = {
        id: 'op-1',
        nom: 'ajouterDepense',
        args: { id: 'd1', date: '2026-10-30', montant: 12.5, libelle: 'P', compteId: 'courant', today: '2026-10-30T09:00:00.000Z' },
      }
      const appliquer = (d) => appliquerOperationUnique(d, operation)
      expect(await service.modifierUserData(uid, appliquer)).toEqual({ ok: true })
      // Un autre appareil supprime la dépense et rend l'argent
      await service.modifierUserData(uid, (d) => ({
        depenses: [],
        comptes: d.comptes.map((c) => ({ ...c, solde: 100 })),
      }))
      expect(await service.modifierUserData(uid, appliquer)).toEqual({ ok: true }) // rejouée
      const lu = await lire()
      expect(lu.depenses).toEqual([])
      expect(lu.comptes[0].solde).toBe(100)
      expect(lu.operationsAppliquees).toEqual(['op-1'])
    })

    // M15 : sans effet, une opération de l'utilisateur s'inscrit quand même
    it('une opération de l’utilisateur sans effet n’écrit que le registre', async () => {
      const { service, uid, ecrire, lire } = await preparer()
      await ecrire({ depenses: [], theme: 'dark' })
      const operation = { id: 'op-vide', nom: 'supprimerDepense', args: { id: 'absente', recrediter: true } }
      expect(await service.modifierUserData(uid, (d) => appliquerOperationUnique(d, operation))).toEqual({ ok: true })
      const lu = await lire()
      expect(lu.operationsAppliquees).toEqual(['op-vide'])
      expect(lu.depenses).toEqual([])
      expect(lu.theme).toBe('dark')
    })

    it('rend un refus des règles comme un échec typé, sans lever', async () => {
      const { service, uidInterdit } = await preparer()
      const r = await service.modifierUserData(uidInterdit, () => ({ theme: 'light' }))
      expect(r).toMatchObject({ ok: false, erreur: 'echec', cause: 'refus' })
    })

    it('saveUserData refusé par les règles rejette avec son type d’échec', async () => {
      const { service, uidInterdit } = await preparer()
      await expect(service.saveUserData(uidInterdit, { theme: 'light' })).rejects.toMatchObject({ typeEchec: 'refus' })
    })

    it('rend une erreur de la fonction comme un échec typé, sans rien écrire', async () => {
      const { service, uid, ecrire, lire } = await preparer()
      await ecrire({ theme: 'dark' })
      const avant = await lire()
      const r = await service.modifierUserData(uid, () => {
        throw new Error('fonction cassée')
      })
      expect(r).toMatchObject({ ok: false, erreur: 'echec', cause: 'interne' })
      expect(await lire()).toEqual(avant)
    })
  })
}
