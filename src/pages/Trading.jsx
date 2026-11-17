// 📒 Trading — le carnet de résultats, tel qu'il a été demandé : une balance
// de départ, les gains/pertes RÉALISÉS ajoutés jour par jour, la balance et
// le % qui suivent. Rien de plus.
//
// ⚠️ Cette poche est COMPTÉE, HORS PILOTAGE : sa balance entre dans le
// patrimoine net (héro, donut, historique) — c'est de l'argent réel — mais
// ni les cibles ni le Conseiller n'y touchent. Ses règles sont les tiennes.
import { useMemo, useState } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Plus, Trash2 } from 'lucide-react'
import Card from '../components/ui/Card'
import EmptyState from '../components/ui/EmptyState'
import IconButton from '../components/ui/IconButton'
import ConfirmDialog from '../components/ui/ConfirmDialog'
import SegmentedToggle from '../components/ui/SegmentedToggle'
import PageHelp from '../components/help/PageHelp'
import { Button, Field, Input, NumberInput } from '../components/ui/Form'
import { useData } from '../contexts/DataContext'
import { etatTrading } from '../utils/tradingTracker'
import { formatEUR, formatEURSigned, formatPct, todayISO, toNum, uuid } from '../utils/format'

const ton = (v) => (v > 0 ? 'text-emerald-500' : v < 0 ? 'text-red-500' : 'text-gray-500 dark:text-zinc-400')

const tooltipStyle = {
  background: '#16181d',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: 12,
  color: '#fff',
  fontSize: 13,
}
const axisProps = { tick: { fontSize: 11 }, stroke: 'currentColor', opacity: 0.5, tickLine: false, axisLine: false }

// Jour lisible : « 05/01 » suffit dans un journal dense
const jourCourt = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`

// D'où vient (ou où retourne) l'argent d'un mouvement. Le style est celui
// des Input de l'app, pour que le select ne détonne pas dans la grille.
function ChoixCompte({ comptes, value, onChange, retrait }) {
  return (
    <Field label={retrait ? 'Vers quel compte' : 'Depuis quel compte'}>
      <select
        value={value}
        onChange={(ev) => onChange(ev.target.value)}
        className="w-full rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/[0.06] px-3 py-2.5 text-sm"
      >
        {comptes.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nom} · {formatEUR(c.solde)}
          </option>
        ))}
        <option value="hors">Hors app (argent non suivi)</option>
      </select>
    </Field>
  )
}

export default function Trading() {
  const { data, modifier } = useData()
  // useMemo sur data?.trading (la référence stockée) : un objet par défaut
  // recréé à chaque rendu invaliderait le memo en permanence.
  const trading = useMemo(() => data?.trading || { mouvements: [], resultats: [] }, [data?.trading])
  const e = useMemo(() => etatTrading(trading), [trading])

  // Formulaire du jour : gain/perte + montant (toujours saisi positif, le
  // sens vient du toggle — personne ne tape un signe moins sur mobile)
  const [sens, setSens] = useState('gain')
  const [montant, setMontant] = useState('')
  const [date, setDate] = useState(todayISO())
  // Mouvement (dépôt/retrait) : replié derrière un bouton, c'est rare
  const [mvtOuvert, setMvtOuvert] = useState(false)
  const [mvtType, setMvtType] = useState('depot')
  const [mvtMontant, setMvtMontant] = useState('')
  const [mvtDate, setMvtDate] = useState(todayISO())
  // 🔁 Un dépôt n'invente pas d'argent : il VIENT d'un compte, qui est débité
  // dans la même écriture (et recrédité si on supprime). « Hors app » reste
  // possible pour de l'argent que l'app ne suivait pas encore.
  const comptes = data?.comptes || []
  const [mvtCompte, setMvtCompte] = useState(
    () => comptes.find((c) => c.type === 'Courant')?.id || comptes[0]?.id || 'hors'
  )
  const nomCompte = (id) => {
    const c = comptes.find((x) => x.id === id)
    return c ? c.nom : null
  }
  const [suppr, setSuppr] = useState(null) // { genre, id, texte }

  // Le carnet est fait de listes : chaque écriture est une opération nommée,
  // appliquée au carnet du serveur. Un résultat noté sur un autre appareil
  // n'est pas effacé par celui-ci, et un rejeu n'ajoute rien (Q10).
  const ajouterResultat = () => {
    const m = toNum(montant)
    if (m <= 0) return
    modifier('ajouterResultat', { resultat: { id: uuid(), date, montant: sens === 'perte' ? -m : m } })
    setMontant('')
    setDate(todayISO())
  }

  // ⚠️ Le type est un PARAMÈTRE, pas une lecture d'état : le bouton de départ
  // faisait setMvtType('depot') puis appelait cette fonction dans le même
  // rendu — setState est asynchrone, la fonction lisait l'ANCIEN type. Si le
  // toggle était resté sur « Retrait », la balance de départ s'enregistrait
  // en retrait : un capital négatif dès le premier jour.
  const ajouterMouvement = (type = mvtType) => {
    const m = toNum(mvtMontant)
    if (m <= 0) return
    const compteId = mvtCompte === 'hors' ? null : mvtCompte
    // Dépôt : le compte perd m ; retrait : il récupère m. Une seule écriture
    // pour les deux côtés — le patrimoine ne gonfle ni ne fond en route.
    modifier('ajouterMouvement', { mouvement: { id: uuid(), date: mvtDate, montant: m, type, compteId } })
    setMvtMontant('')
    setMvtDate(todayISO())
    setMvtOuvert(false)
  }

  const supprimer = () => {
    if (!suppr) return
    const cle = suppr.genre === 'mouvement' ? 'mouvements' : 'resultats'
    // Un mouvement lié à un compte se DÉFAIT des deux côtés : supprimer le
    // dépôt recrédite le compte, supprimer le retrait le re-débite.
    modifier('supprimerLigneTrading', { cle, id: suppr.id })
    setSuppr(null)
  }

  const demarre = (trading.mouvements || []).length > 0

  const courbe = e.courbe.map((p) => ({ ...p, mois: jourCourt(p.date) }))

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-extrabold">📒 Trading</h2>
        <p className="text-sm text-gray-500 dark:text-zinc-400">
          Tes résultats réalisés, jour par jour — compté dans ton patrimoine, piloté par toi seul
        </p>
      </div>
      <PageHelp page="trading" />

      {!demarre ? (
        <Card className="p-4">
          <EmptyState
            emoji="📒"
            title="Pose ta balance de départ"
            message="Le capital que tu mets au travail. Ensuite, tu ajoutes simplement ton résultat de chaque jour — la balance et le % suivront."
          />
          <div className="grid grid-cols-2 gap-3 mt-3">
            <Field label="Balance de départ (€)">
              <NumberInput value={mvtMontant} onChange={(ev) => setMvtMontant(ev.target.value)} />
            </Field>
            <Field label="Date">
              <Input type="date" value={mvtDate} onChange={(ev) => setMvtDate(ev.target.value)} />
            </Field>
          </div>
          <div className="mt-3">
            <ChoixCompte comptes={comptes} value={mvtCompte} onChange={setMvtCompte} retrait={false} />
            <p className="text-[11px] text-gray-500 dark:text-zinc-400 mt-1">
              Le compte choisi est débité : cet argent ne fait que changer de poche, ton patrimoine
              ne bouge pas.
            </p>
          </div>
          <Button
            onClick={() => ajouterMouvement('depot')}
            disabled={toNum(mvtMontant) <= 0}
            className="w-full justify-center mt-3"
          >
            C'est parti
          </Button>
        </Card>
      ) : (
        <>
          {/* La balance, et d'où elle vient : déposé + résultats = balance.
              L'addition est vérifiable sur la carte, comme partout dans l'app. */}
          <Card className="p-4">
            <p className="text-[11px] font-bold uppercase tracking-widest text-gray-500 dark:text-zinc-400">
              Balance
            </p>
            <p className={`text-3xl font-extrabold tabular mt-0.5 ${e.balance < 0 ? 'text-red-500' : ''}`}>
              {formatEUR(e.balance)}
            </p>
            <p className="text-sm tabular mt-1">
              <span className={`font-bold ${ton(e.pnlTotal)}`}>{formatEURSigned(e.pnlTotal)}</span>
              {e.pnlPct != null && (
                <span className={`font-semibold ${ton(e.pnlTotal)}`}> ({formatPct(e.pnlPct, { sign: true })})</span>
              )}{' '}
              <span className="text-gray-500 dark:text-zinc-400">
                sur {formatEUR(e.totalDepose)} déposés
                {e.totalRetire > 0 && <> · {formatEUR(e.totalRetire)} retirés</>}
              </span>
            </p>
            {(e.joursGagnants > 0 || e.joursPerdants > 0) && (
              <p className="text-xs text-gray-500 dark:text-zinc-400 mt-1.5 tabular">
                {e.joursGagnants} jour{e.joursGagnants > 1 ? 's' : ''} gagnant{e.joursGagnants > 1 ? 's' : ''} ·{' '}
                {e.joursPerdants} perdant{e.joursPerdants > 1 ? 's' : ''}
              </p>
            )}
          </Card>

          {/* Le geste quotidien : 10 secondes, deux champs */}
          <Card className="p-4">
            <h3 className="text-sm font-semibold mb-2.5">Résultat du jour</h3>
            <SegmentedToggle
              value={sens}
              onChange={setSens}
              options={[
                { value: 'gain', label: '📈 Gain' },
                { value: 'perte', label: '📉 Perte' },
              ]}
            />
            <div className="grid grid-cols-2 gap-3 mt-3">
              <Field label="Montant (€)">
                <NumberInput value={montant} onChange={(ev) => setMontant(ev.target.value)} />
              </Field>
              <Field label="Date">
                <Input type="date" value={date} onChange={(ev) => setDate(ev.target.value)} />
              </Field>
            </div>
            <Button onClick={ajouterResultat} disabled={toNum(montant) <= 0} className="w-full justify-center mt-3">
              <Plus size={15} /> Ajouter
            </Button>
            {/* Dépôt / retrait : rare, donc replié */}
            {!mvtOuvert ? (
              <button
                type="button"
                onClick={() => setMvtOuvert(true)}
                className="mt-2.5 text-xs font-semibold text-blue-500"
              >
                Dépôt ou retrait sur le compte…
              </button>
            ) : (
              <div className="mt-3 pt-3 border-t border-gray-100 dark:border-white/5">
                <SegmentedToggle
                  taille="compact"
                  value={mvtType}
                  onChange={setMvtType}
                  options={[
                    { value: 'depot', label: 'Dépôt' },
                    { value: 'retrait', label: 'Retrait' },
                  ]}
                />
                <div className="grid grid-cols-2 gap-3 mt-3">
                  <Field label="Montant (€)">
                    <NumberInput value={mvtMontant} onChange={(ev) => setMvtMontant(ev.target.value)} />
                  </Field>
                  <Field label="Date">
                    <Input type="date" value={mvtDate} onChange={(ev) => setMvtDate(ev.target.value)} />
                  </Field>
                </div>
                <div className="mt-3">
                  <ChoixCompte comptes={comptes} value={mvtCompte} onChange={setMvtCompte} retrait={mvtType === 'retrait'} />
                </div>
                <div className="flex gap-2 mt-3">
                  <Button variant="ghost" onClick={() => setMvtOuvert(false)} className="flex-1 justify-center">
                    Annuler
                  </Button>
                  <Button onClick={() => ajouterMouvement(mvtType)} disabled={toNum(mvtMontant) <= 0} className="flex-1 justify-center">
                    Enregistrer
                  </Button>
                </div>
              </div>
            )}
          </Card>

          {/* La courbe de la balance — jour après jour, dépôts compris */}
          {courbe.length >= 2 && (
            <Card className="p-4">
              <h3 className="text-sm font-semibold mb-2">Ta balance, jour après jour</h3>
              <ResponsiveContainer width="100%" height={courbe.length < 5 ? 150 : 200}>
                <AreaChart data={courbe} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
                  <defs>
                    <linearGradient id="tradingGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#3b82f6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="currentColor" opacity={0.08} />
                  <XAxis dataKey="mois" {...axisProps} minTickGap={24} />
                  <YAxis {...axisProps} tickFormatter={(v) => formatEUR(Math.round(v))} width={64} />
                  <Tooltip formatter={(v) => [formatEUR(v), 'Balance']} contentStyle={tooltipStyle} />
                  <Area type="monotone" dataKey="balance" name="Balance" stroke="#3b82f6" strokeWidth={2.5} fill="url(#tradingGradient)" />
                </AreaChart>
              </ResponsiveContainer>
            </Card>
          )}

          {/* Le journal : un jour par ligne, son ±, son %, la balance après */}
          {e.jours.length > 0 && (
            <Card className="p-4">
              <h3 className="text-sm font-semibold mb-2">Journal</h3>
              <ul className="divide-y divide-gray-50 dark:divide-white/5">
                {e.jours.map((j) => {
                  // Un jour simple (une seule écriture) tient sur UNE ligne,
                  // poubelle comprise ; un jour composite déplie ses écritures.
                  const ecritures = [
                    ...j.mouvements.map((m) => ({ ...m, genre: 'mouvement' })),
                    ...j.resultats.map((r) => ({ ...r, genre: 'resultat' })),
                  ]
                  const simple = ecritures.length === 1
                  const poubelle = (ec) => (
                    <IconButton
                      ton="danger"
                      label="Supprimer cette écriture"
                      onClick={() =>
                        setSuppr(
                          ec.genre === 'mouvement'
                            ? { genre: 'mouvement', id: ec.id, texte: `${ec.type} de ${formatEUR(ec.montant)} du ${jourCourt(j.date)}` }
                            : { genre: 'resultat', id: ec.id, texte: `résultat de ${formatEURSigned(ec.montant)} du ${jourCourt(j.date)}` }
                        )
                      }
                    >
                      <Trash2 size={13} />
                    </IconButton>
                  )
                  return (
                    <li key={j.date} className="py-1.5">
                      <div className="flex items-center gap-2 text-sm">
                        <span className="font-semibold tabular whitespace-nowrap">{jourCourt(j.date)}</span>
                        {simple && j.mouvements.length === 1 && (
                          <span className="text-xs text-gray-500 dark:text-zinc-400 truncate">
                            {j.mouvements[0].type === 'retrait' ? '↑ Retrait' : '↓ Dépôt'}{' '}
                            {formatEUR(j.mouvements[0].montant)}
                            {nomCompte(j.mouvements[0].compteId) && (
                              <> · {nomCompte(j.mouvements[0].compteId)}</>
                            )}
                          </span>
                        )}
                        <span className="flex-1" />
                        {j.resultats.length > 0 && (
                          <span className={`font-bold tabular ${ton(j.montant)}`}>
                            {formatEURSigned(j.montant)}
                            {j.pctDuJour != null && (
                              <span className="font-semibold text-xs"> ({formatPct(j.pctDuJour, { sign: true })})</span>
                            )}
                          </span>
                        )}
                        <span className="text-xs text-gray-500 dark:text-zinc-400 tabular whitespace-nowrap">
                          → {formatEUR(j.balanceApres)}
                        </span>
                        {simple && poubelle(ecritures[0])}
                      </div>
                      {!simple && (
                        <ul className="mt-0.5">
                          {ecritures.map((ec) => (
                            <li key={ec.id} className="flex items-center gap-2 text-xs text-gray-500 dark:text-zinc-400">
                              <span className="flex-1 tabular">
                                {ec.genre === 'mouvement'
                                  ? `${ec.type === 'retrait' ? '↑ Retrait' : '↓ Dépôt'} ${formatEUR(ec.montant)}`
                                  : formatEURSigned(ec.montant)}
                              </span>
                              {poubelle(ec)}
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  )
                })}
              </ul>
            </Card>
          )}
        </>
      )}

      <ConfirmDialog
        open={!!suppr}
        title="Supprimer cette écriture ?"
        message={
          suppr
            ? `Le ${suppr.texte} sera retiré et la balance recalculée.${
                suppr.genre === 'mouvement' &&
                nomCompte((trading.mouvements || []).find((x) => x.id === suppr.id)?.compteId)
                  ? ` Le compte « ${nomCompte((trading.mouvements || []).find((x) => x.id === suppr.id)?.compteId)} » sera remis comme avant.`
                  : ''
              }`
            : ''
        }
        onConfirm={supprimer}
        onClose={() => setSuppr(null)}
      />
    </div>
  )
}
