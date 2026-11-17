// 📈 Évolution du patrimoine — mêmes trois niveaux de lecture que le donut,
// avec le même interrupteur : Total, Poches, Détail.
//
// X = mois des snapshots, Y en k€. Les couleurs des lignes viennent du même
// endroit que celles du donut (couleurSupport) : une ligne ne peut pas changer
// de teinte d'un graphe à l'autre.
import { useState } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatEUR, monthKey, monthShort } from '../../utils/format'
import { seriesEvolution } from '../../utils/seriesEvolution'
import SegmentedToggle from './SegmentedToggle'

const tooltipStyle = {
  background: '#16181d',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: 12,
  color: '#fff',
  fontSize: 13,
}

const axisProps = { tick: { fontSize: 11 }, stroke: 'currentColor', opacity: 0.5, tickLine: false, axisLine: false }

export default function PatrimoineChart({ entries, supports = [] }) {
  const [mode, setMode] = useState('total')
  // Le détail est disponible dès qu'on possède quelque chose : le journal
  // d'achats permet de découper les mois passés, il n'y a rien à attendre.
  const aDuDetail = supports.length > 0 || entries.some((h) => (h.details || []).length > 0)
  const niveau = mode === 'detail' && aDuDetail ? 'detail' : 'poches'
  const { series, data: points } = seriesEvolution(entries, niveau, supports)
  const data = points.map(({ h, valeurs }) => ({
    mois: monthShort(monthKey(h.date)),
    net: h.net,
    ...valeurs,
  }))

  return (
    <div>
      <div className="flex justify-end mb-1">
        <SegmentedToggle
          taille="compact"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'total', label: 'Total' },
            { value: 'poches', label: 'Poches' },
            ...(aDuDetail ? [{ value: 'detail', label: 'Détail' }] : []),
          ]}
        />
      </div>
      {/* Deux ou trois mois d'historique ne remplissent pas 220 px : une
          courbe presque vide sur un grand cadre se lit comme une page blanche.
          La hauteur suit la matière. */}
      <ResponsiveContainer width="100%" height={data.length < 4 ? 150 : 220}>
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -8, bottom: 0 }}>
          <defs>
            <linearGradient id="netGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3b82f6" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#3b82f6" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="currentColor" opacity={0.08} />
          <XAxis dataKey="mois" {...axisProps} />
          <YAxis {...axisProps} tickFormatter={(v) => Math.round(v / 1000) + ' k€'} width={48} />
          <Tooltip formatter={(v, name) => [formatEUR(v), name]} contentStyle={tooltipStyle} />
          {mode === 'total' ? (
            <Area type="monotone" dataKey="net" name="Patrimoine net" stroke="#3b82f6" strokeWidth={2.5} fill="url(#netGradient)" />
          ) : (
            series.map((s) => (
              <Area
                key={s.key}
                type="monotone"
                dataKey={s.key}
                name={s.label}
                stackId="poches"
                stroke={s.color}
                strokeWidth={1.5}
                fill={s.color}
                fillOpacity={0.45}
              />
            ))
          )}
        </AreaChart>
      </ResponsiveContainer>
      {mode !== 'total' && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 justify-center">
          {series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-1.5 text-xs text-gray-500 dark:text-zinc-400">
              <span className="w-2.5 h-2.5 rounded-full" style={{ background: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
