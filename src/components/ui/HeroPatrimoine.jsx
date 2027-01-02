// 💎 Carte héro de l'Accueil — le patrimoine net, puis SA STRUCTURE.
//
// Un total seul ne dit rien : 40 000 € tout en liquide et 40 000 € tout en
// crypto sont deux situations opposées. La carte répond donc dans l'ordre à
// trois questions, une par étage visuel :
//   1. combien j'ai         → le grand nombre
//   2. dispo ou placé       → la barre en deux segments
//   3. placé où, ça donne quoi → le détail chiffré, aligné à droite
//
// Trois règles de composition tenues ici :
//   • un seul chiffre dominant, tout le reste hiérarchisé sous lui ;
//   • les montants alignés sur une colonne à droite (tabular), donc comparables
//     d'un coup d'œil sans lire les libellés ;
//   • une pastille = un segment de barre = une ligne de détail, même teinte.
import { deMois, formatEUR, formatEURSigned, formatPct } from '../../utils/format'

// Teintes claires des POCKET_COLORS : mêmes couleurs que le donut et les
// pastilles d'allocation, éclaircies pour rester lisibles sur le bleu profond.
const TEINTES = {
  liquidites: '#93c5fd', // blue-300
  epargne: '#5eead4', // teal-300
  bourse: '#86efac', // green-300
  actions: '#fdba74', // orange-300 — actions en direct
  crypto: '#c4b5fd', // violet-300
  trading: '#fda4af', // rose-300 — le carnet de trading
}

// Teintes 200 : le compromis entre lisibilité et SENS. Monter jusqu'aux teintes
// 50 faisait bien passer le contraste, mais un vert quasi blanc ne dit plus
// « gain » — on gagnait la mesure en perdant l'information. C'est donc le FOND
// qui a été assombri (voir le dégradé ci-dessous), pas la couleur du texte.
const tonPnl = (v) => (v > 0 ? 'text-emerald-200' : v < 0 ? 'text-red-200' : 'text-blue-100')

// Une ligne de détail : pastille + libellé (+ performance) à gauche, montant à droite.
function LigneDetail({ color, label, extra, extraClass = 'text-blue-100', montant, montantClass = '', className = '' }) {
  return (
    <li className={`flex items-center justify-between gap-2 text-[11.5px] leading-5 ${className}`}>
      <span className="flex items-center gap-1.5 min-w-0 text-blue-100">
        {color ? (
          <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: color }} />
        ) : (
          <span className="w-1.5 shrink-0" />
        )}
        <span className="truncate">{label}</span>
        {extra != null && <span className={`tabular shrink-0 font-semibold ${extraClass}`}>{extra}</span>}
      </span>
      <span className={`tabular shrink-0 ${montantClass}`}>{montant}</span>
    </li>
  )
}

export default function HeroPatrimoine({ g, onNavigate = null }) {
  const { split } = g
  const aDuDetail = split.groupes.length > 0
  // Toucher un groupe ouvre l'onglet qui le détaille — la carte résume, les
  // onglets font le travail.
  const CIBLE_ONGLET = { liquidites: 'comptes', investi: 'invest', trading: 'trading' }

  return (
    <div className="rounded-2xl p-5 text-white bg-gradient-to-br from-[#14234d] via-[#1b3576] to-[#1d4ed8] shadow-lg">
      <p className="text-[11px] font-bold uppercase tracking-widest text-blue-100">Patrimoine net total</p>
      <p className="text-4xl font-extrabold tabular mt-1 leading-none">{formatEUR(Math.round(g.patrimoineNet))}</p>
      {/* 📈 LA question qu'on se pose en ouvrant l'app : « ça a bougé
          comment ? ». Face au dernier mois clos, avec la même décomposition
          que l'Historique — un mois de baisse s'affiche en rouge, pas maquillé. */}
      {g.variationMois != null && (
        <p className="text-[12px] text-blue-100 tabular mt-1.5">
          <span className={`font-bold ${tonPnl(g.variationMois)}`}>
            {formatEURSigned(Math.round(g.variationMois))}
          </span>{' '}
          ce mois-ci
          {g.paieMoisSuivant?.montant > 0 && <> (hors paie {deMois(g.paieMoisSuivant.mois)})</>}
          {g.marcheMoisCourant != null && Math.round(g.marcheMoisCourant) !== 0 && (
            <>
              {' '}· dont{' '}
              <span className={`font-semibold ${tonPnl(g.marcheMoisCourant)}`}>
                {formatEURSigned(Math.round(g.marcheMoisCourant))}
              </span>{' '}
              de marché
            </>
          )}
        </p>
      )}
      {/* 💶 L'argent MIS, en clair sous le total : le grand chiffre contient les
          gains latents (c'est ce que tout vaut), cette ligne dit ce qui vient
          de ta poche. L'écart entre les deux, ce sont les marchés. */}
      {split.groupes.some((gr) => gr.key === 'investi') && (
        <p className="text-[12px] text-blue-100 tabular mt-1.5">
          dont <span className="font-bold text-white">{formatEUR(split.groupes.find((gr) => gr.key === 'investi').montant)}</span> investis
          de ta poche
          {!!split.groupes.find((gr) => gr.key === 'investi').latent && (
            <>
              {' '}·{' '}
              <span className={`font-semibold ${tonPnl(split.groupes.find((gr) => gr.key === 'investi').latent)}`}>
                {formatEURSigned(split.groupes.find((gr) => gr.key === 'investi').latent)}
              </span>{' '}
              de latent
            </>
          )}
        </p>
      )}

      {aDuDetail && (
        <>
          {/* Barre en deux blocs : l'écart entre les deux pilules porte tout le
              message — à gauche ce qui dort, à droite ce qui travaille. Les
              nuances internes disent où, sans découper la lecture principale. */}
          <div className="flex gap-1.5 h-2 mt-4" aria-hidden="true">
            {split.groupes.map((gr) => (
              <div
                key={gr.key}
                className="flex h-full rounded-full overflow-hidden"
                // flex-grow proportionnel plutôt qu'une largeur en % : l'écart
                // entre les deux pilules ne déborde jamais, et une poche
                // minuscule reste visible (6 px) au lieu de disparaître.
                style={{ flexGrow: gr.poids, flexBasis: 0, minWidth: 6 }}
              >
                {gr.parts.map((p) => (
                  <div
                    key={p.key}
                    className="h-full"
                    style={{
                      // Largeur fournie par splitPatrimoine : bornée à [0, 100 %]
                      // même avec un compte à découvert dans le groupe.
                      width: p.largeur * 100 + '%',
                      background: TEINTES[p.key],
                    }}
                  />
                ))}
              </div>
            ))}
          </div>

          <div className="mt-3.5 divide-y divide-white/10">
            {split.groupes.map((gr) => (
              <div key={gr.key} className="py-2.5 first:pt-0 last:pb-0">
                <button
                  type="button"
                  onClick={onNavigate && CIBLE_ONGLET[gr.key] ? () => onNavigate(CIBLE_ONGLET[gr.key]) : undefined}
                  disabled={!onNavigate || !CIBLE_ONGLET[gr.key]}
                  className="w-full flex items-baseline justify-between gap-2 text-left disabled:cursor-default"
                >
                  <span className="flex items-baseline gap-2 text-sm font-semibold">
                    {gr.label}
                    <span className="text-[11px] font-bold text-blue-100 tabular">{formatPct(gr.poids)}</span>
                  </span>
                  <span className="text-sm font-bold tabular">{formatEUR(gr.montant)}</span>
                </button>
                <ul className="mt-1">
                  {gr.parts.filter(() => gr.key !== 'trading').map((p) => (
                    <LigneDetail
                      key={p.key}
                      color={TEINTES[p.key]}
                      label={p.label}
                      extra={p.pnlPct != null ? formatPct(p.pnlPct, { sign: true }) : null}
                      extraClass={tonPnl(p.pnl)}
                      montant={formatEUR(p.montant)}
                    />
                  ))}
                  {/* L'argent promis est bien sur les comptes, mais il est déjà
                      dépensé en pensée : le rappeler ici évite de le compter deux fois. */}
                  {gr.promis > 0 && (
                    <LigneDetail
                      label="dont promis 🎯"
                      montant={formatEUR(gr.promis)}
                      montantClass="text-amber-200"
                    />
                  )}
                  {/* Même statut que le promis : cet argent est là, mais il a
                      déjà un travail. Sans cette ligne, « Disponible » se
                      lisait comme de l'argent libre. */}
                  {gr.secours > 0 && (
                    <LigneDetail
                      label="dont argent de secours 🛟"
                      montant={formatEUR(gr.secours)}
                      montantClass="text-emerald-200"
                    />
                  )}
                  {/* La conclusion des trois réserves : ce qui reste, une fois
                      la trésorerie, le secours et le promis servis. */}
                  {gr.libre != null && (
                    <LigneDetail
                      label="Vraiment libre"
                      className="mt-1 pt-1 border-t border-white/10"
                      montant={formatEUR(Math.round(gr.libre))}
                      montantClass="font-semibold"
                    />
                  )}
                  {/* Les montants des poches sont l'argent MIS : les gains
                      latents et la valeur du jour se disent à part, pour que
                      chaque euro affiché ne le soit qu'une fois.
                      Sans cours renseignés, le latent vaut exactement 0 :
                      afficher « 0 € » ferait croire à une performance nulle.
                      On se tait. */}
                  {!!gr.latent && (
                    <LigneDetail
                      label="Gains / pertes latents"
                      // Un filet les détache des poches : c'est leur écart au
                      // marché, pas une poche de plus.
                      className="mt-1 pt-1 border-t border-white/10"
                      montant={`${formatEURSigned(gr.latent)}`}
                      montantClass={`font-semibold ${tonPnl(gr.latent)}`}
                    />
                  )}
                  {/* La somme des deux : investi + latent = ce que ça vaut. */}
                  {!!gr.latent && (
                    <LigneDetail
                      label="Vaut aujourd'hui"
                      montant={formatEUR(gr.valeur)}
                      montantClass="font-semibold"
                    />
                  )}
                  {/* 💹 Trading : le chiffre du groupe est la BALANCE (de
                      l'argent réel — les gains y sont réalisés, pas latents).
                      Dessous, l'origine en toutes lettres : déposé, retiré,
                      gagné. Balance = déposé − retiré + réalisé, vérifiable
                      sur la carte. */}
                  {gr.key === 'trading' && (
                    <>
                      <LigneDetail
                        label={gr.retire > 0 ? 'Déposé · retiré' : 'Déposé'}
                        montant={
                          gr.retire > 0
                            ? `${formatEUR(gr.depose)} · ${formatEUR(gr.retire)}`
                            : formatEUR(gr.depose)
                        }
                      />
                      {!!gr.realise && (
                        <LigneDetail
                          label="Gains / pertes réalisés"
                          className="mt-1 pt-1 border-t border-white/10"
                          montant={formatEURSigned(gr.realise)}
                          montantClass={`font-semibold ${tonPnl(gr.realise)}`}
                        />
                      )}
                    </>
                  )}
                </ul>
              </div>
            ))}
          </div>
        </>
      )}

      {g.objPatrimoine > 0 && (
        <div className="mt-4 pt-3.5 border-t border-white/10">
          <div className="flex justify-between text-xs text-blue-100 mb-1.5">
            <span>Objectif {formatEUR(g.objPatrimoine)}</span>
            <span className="tabular">{formatPct(g.pctObjectif)}</span>
          </div>
          <div className="h-2 rounded-full bg-white/20">
            <div
              className="h-full rounded-full bg-white"
              style={{ width: Math.min(100, g.pctObjectif * 100) + '%' }}
            />
          </div>
        </div>
      )}
    </div>
  )
}
