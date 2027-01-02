// 💡 Conseiller — présente le plan d'action calculé par buildAdvice :
// combien garder, combien placer et où, plan DCA du mois, garde-fous.
// Le montant à placer est modifiable : tout se recalcule en direct.
import { useState } from 'react'
import { Lightbulb, PiggyBank, ShieldCheck, TrendingUp } from 'lucide-react'
import Modal from './ui/Modal'
import { setIntent } from './FeatureTour'
import ProgressBar from './ui/ProgressBar'
import { Button, Field, NumberInput } from './ui/Form'
import { buildAdvice } from '../utils/advisor'
import { POCKET_COLORS } from '../utils/constants'
import { formatDate, formatEUR, formatPct, monthLabel, todayISO, toNum } from '../utils/format'

// Couleur de la ligne « matelas » (absente des poches d'investissement)
const MATELAS_COLOR = '#10b981'
const pocketColor = (key) => POCKET_COLORS[key] || MATELAS_COLOR

// onPaieRecue(date ISO | null, montant) : déclare la paie arrivée ce jour-là, ou
// annule la déclaration. Sans lui, le Conseiller ne propose pas le bouton.
// salaire : le revenu mensuel réglé, hors primes, qui préremplit le montant.
export default function AdvisorModal({ g, onClose, onNavigate = null, onPaieRecue = null, salaire = 0 }) {
  // null = montant auto (disponible calculé) ; string = saisie utilisateur
  const [montantSaisi, setMontantSaisi] = useState(null)
  // Saisie du montant de la paie : null = fermée
  const [montantPaie, setMontantPaie] = useState(null)
  const advice = buildAdvice(g, { montant: montantSaisi === null ? null : toNum(montantSaisi) })
  const { plancherMatelas, plancherCourant, budgetDuMois, budgetRestant, joursAvantPaie, reserveMisesDeCote, manqueMatelas, disponible, aDeployer, actions, resteLiquidites, surponderees, cashDormant, dca, sansCibles, warnings } = advice

  const matelasIncomplet = manqueMatelas > 0

  return (
    <Modal
      open
      title="💡 Conseiller"
      onClose={onClose}
      footer={
        <p className="text-[11px] text-gray-500 dark:text-zinc-400 text-left flex-1">
          Ce plan applique simplement les règles que TU as fixées (argent de secours, répartition souhaitée,
          limites). Ce n'est pas un conseil financier.
        </p>
      }
    >
      <div className="space-y-4">
        {/* Le calcul, ligne par ligne : d'où vient le « disponible » */}
        <div className="rounded-xl bg-gray-50 dark:bg-white/5 px-3 py-2.5 text-sm space-y-1 tabular">
          <p className="text-xs font-semibold text-gray-500 dark:text-zinc-400 mb-1.5 normal-case">
            D'où vient le montant à placer
          </p>
          <div className="flex justify-between">
            <span className="text-gray-500 dark:text-zinc-400">Argent sur tes comptes</span>
            <span className="font-bold">{formatEUR(g.liquidites)}</span>
          </div>
          {/* Deux piles distinctes, affichées comme telles : le total seul
              laissait croire que l'app immobilise l'argent au hasard. */}
          <div className="flex justify-between">
            <span className="text-gray-500 dark:text-zinc-400">
              − pour vivre jusqu'à la prochaine paie
              {/* Le chiffre fond au fil du mois : on dit pourquoi, sinon il a
                  l'air de bouger tout seul d'un jour à l'autre. */}
              {joursAvantPaie != null && (budgetDuMois > 0 || g.paieRecueLe) && (
                <span className="block text-[11px]">
                  {g.paieRecueLe && (
                    <>
                      paie reçue le {formatDate(g.paieRecueLe).slice(0, 5)}
                      {g.paieMoisSuivant?.montant > 0 && (
                        <>
                          , comptée en {monthLabel(g.paieMoisSuivant.mois).toLowerCase()} (
                          {formatEUR(g.paieMoisSuivant.montant)})
                        </>
                      )}
                      {/* Dans la ligne, pas à la place du bouton : un double
                          appui déclarerait la paie puis l'annulerait aussitôt. */}
                      {onPaieRecue && (
                        <button
                          type="button"
                          onClick={() => onPaieRecue(null)}
                          aria-label="Annuler la paie reçue"
                          className="px-1.5 py-1 underline text-blue-500"
                        >
                          Annuler
                        </button>
                      )}{' '}
                      ·{' '}
                    </>
                  )}
                  {joursAvantPaie <= 1 ? 'la paie tombe demain' : `encore ${joursAvantPaie} jours`}
                  {budgetDuMois > 0 && <> · {formatEUR(budgetDuMois)} pour un mois complet</>}
                </span>
              )}
              {/* L'app ne voit pas les virements : seul l'utilisateur sait que
                  son salaire est déjà là. Le déclarer garde ce salaire pour
                  tenir jusqu'à la paie d'après, au lieu de le proposer au
                  placement. Un geste d'un doigt, qui se défait de même. */}
              {onPaieRecue && (budgetDuMois > 0 || g.paieMoisSuivant) && g.paieDeclarable && montantPaie === null && (
                <button
                  type="button"
                  // Paie du mois suivant : il faut son montant, pour ne pas la
                  // compter dans la photo de ce mois-ci.
                  onClick={() =>
                    g.paieMoisSuivant ? setMontantPaie(salaire > 0 ? String(salaire) : '') : onPaieRecue(todayISO())
                  }
                  className="mt-1 block rounded-lg border border-blue-500/40 px-2 py-0.5 text-[11px] font-semibold text-blue-500 hover:bg-blue-500/10 transition"
                >
                  Ma paie est arrivée
                </button>
              )}
              {plancherCourant > budgetRestant + 0.5 && (
                <span className="block text-[11px]">
                  (ta cible de compte courant dépasse ce budget)
                </span>
              )}
            </span>
            <span className="font-semibold">{formatEUR(plancherCourant)}</span>
          </div>
          {onPaieRecue && g.paieDeclarable && g.paieMoisSuivant && montantPaie !== null && (
            <form
              className="my-2 space-y-2 rounded-lg border border-blue-500/40 p-2.5"
              onSubmit={(e) => {
                e.preventDefault()
                onPaieRecue(todayISO(), toNum(montantPaie) || null)
                setMontantPaie(null)
              }}
            >
              <Field label="Montant de ta paie (€)">
                <NumberInput autoFocus min="0" value={montantPaie} onChange={(e) => setMontantPaie(e.target.value)} />
              </Field>
              <p className="text-[11px] text-gray-500 dark:text-zinc-400">
                Elle comptera en {monthLabel(g.paieMoisSuivant.mois).toLowerCase()}, pas ce mois-ci. L'app ne
                l'ajoute pas à ton compte : mets aussi ton solde à jour avant la fin du mois.
              </p>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setMontantPaie(null)}>Retour</Button>
                <Button type="submit">Valider</Button>
              </div>
            </form>
          )}
          <div className="flex justify-between">
            <span className="text-gray-500 dark:text-zinc-400">− en cas de coup dur (livret)</span>
            <span className="font-semibold">{formatEUR(plancherMatelas)}</span>
          </div>
          {reserveMisesDeCote > 0 && (
            <div className="flex justify-between">
              <span className="text-gray-500 dark:text-zinc-400">− promis, pas encore payé 🎯</span>
              <span className="font-semibold text-amber-500">{formatEUR(reserveMisesDeCote)}</span>
            </div>
          )}
          <div className="flex justify-between border-t border-gray-200 dark:border-white/10 pt-1 mt-1">
            <span className="font-semibold">= tu peux placer</span>
            <span className={`font-bold ${disponible > 0 ? 'text-emerald-500' : ''}`}>
              {formatEUR(disponible)}
            </span>
          </div>
        </div>

        {/* Le bon moment pour y penser : c'est quand l'app dit « tu peux placer X »
            qu'on se souvient des vacances à payer. Le lien amène directement au
            formulaire (page Objectifs, carte ciblée, champ prêt à taper). */}
        {onNavigate && (
          <button
            onClick={() => {
              setIntent('achat-prevu')
              onClose()
              onNavigate('projets')
            }}
            className="w-full rounded-xl border border-dashed border-amber-500/40 px-3 py-2 text-left text-[13px] text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 transition"
          >
            🗓 Une grosse dépense arrive (vacances, impôts…) ? <b>Note-la</b> — elle sera mise de
            côté au lieu d'être investie.
          </button>
        )}

        {/* Matelas incomplet : la priorité, à placer en livret 100 % sûr */}
        {matelasIncomplet && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 space-y-2">
            <p className="text-sm font-semibold flex items-center gap-2">
              <ShieldCheck size={16} className="text-amber-500" /> D'abord : ton argent de secours
            </p>
            <p className="text-sm text-gray-600 dark:text-zinc-300">
              Il te manque <b className="tabular">{formatEUR(manqueMatelas)}</b> pour tenir{' '}
              {g.fondsCibleMois} mois en cas de coup dur. Mets cette somme sur un{' '}
              <b>Livret A ou un LDDS</b> : tu peux la récupérer en 24 h, tu ne peux rien perdre, et
              elle rapporte quand même un peu.
              {g.epargneMensuelleCible > 0 && (
                <>
                  {' '}
                  En épargnant {formatEUR(g.epargneMensuelleCible)}/mois, ce sera bouclé dans ~
                  {Math.ceil(manqueMatelas / g.epargneMensuelleCible)} mois.
                </>
              )}
            </p>
            <ProgressBar
              value={g.fondsCibleMontant > 0 ? Math.min(1, g.liquidites / g.fondsCibleMontant) : 0}
              color="bg-amber-500"
            />
          </div>
        )}

        {/* Montant à placer (modifiable — même quand le matelas est incomplet,
            pour simuler « j'ai X € ce mois-ci » : le livret passera en premier) */}
        <Field
          label="Combien veux-tu placer ? (€)"
          hint="On a pré-rempli avec ce que tu peux placer — change le montant, tout se recalcule"
        >
          <NumberInput
            value={montantSaisi === null ? String(Math.round(disponible)) : montantSaisi}
            onChange={(e) => setMontantSaisi(e.target.value)}
          />
        </Field>

        {/* Plan d'action */}
        {actions.length > 0 ? (
          <div className="space-y-2.5">
            <p className="text-sm font-semibold flex items-center gap-2">
              <TrendingUp size={16} className="text-emerald-500" /> Voici où mettre tes{' '}
              {formatEUR(aDeployer)}
            </p>
            {actions.map((a) => (
              <div key={a.key} className="flex items-center gap-3">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ background: pocketColor(a.key) }}
                />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate">{a.label}</p>
                  {/* Un seul versement sur le livret, avec sa part d'argent de
                      secours : deux lignes « livret » laissaient croire qu'il
                      fallait faire deux virements différents. */}
                  {a.dontMatelas > 0 && (
                    <p className="text-xs font-semibold text-amber-500 tabular">
                      dont {formatEUR(a.dontMatelas)} d'argent de secours — Livret A / LDDS,
                      récupérable en 24 h
                    </p>
                  )}
                  {/* Où verser, et ce que vise ce montant : une cible sur un
                      stock, comme les poches de placement — que les projets
                      DÉTIENNENT la part du rythme de l'argent libre, ce qu'ils
                      ont déjà compris. Le Conseiller ne propose que ce qui
                      manque : « (40 %) » seul, sous 620 € sur 2 000 €, se
                      lisait comme une erreur de calcul. Sans livret des projets,
                      l'app ne voit pas cet argent mis de côté : il faut le
                      noter, sinon elle le reproposerait. */}
                  {a.rythme && (
                    <p className="text-xs text-gray-500 dark:text-zinc-400 tabular">
                      {a.versLivret ? `sur ton ${a.versLivret.nom}` : 'à garder en cash ou sur un livret'} · pour
                      que tes projets aient {formatPct(a.rythme.part, { dec: 0 })} de ton argent libre
                      {a.dejaProjets > 0 && ` · ils ont déjà ${formatEUR(a.dejaProjets)}`}
                      {!a.versLivret && ' — note-le ensuite dans De côté'}
                    </p>
                  )}
                  {a.cible > 0 && (
                    <p className="text-xs text-gray-500 dark:text-zinc-400 tabular">
                      passerait de {formatPct(a.poidsActuel)} à {formatPct(a.poidsApres)} de ton
                      patrimoine (tu vises {formatPct(a.cible, { dec: 0 })})
                    </p>
                  )}
                </div>
                <span className="font-bold tabular text-emerald-500">{formatEUR(a.montant)}</span>
              </div>
            ))}
            {/* Sans cibles, ce reste n'est pas « à l'équilibre » : il attend
                que l'utilisateur dise où il veut aller. */}
            {resteLiquidites > 0 &&
              (sansCibles ? (
                <p className="text-xs text-gray-500 dark:text-zinc-400">
                  Il resterait <b className="tabular">{formatEUR(resteLiquidites)}</b> : fixe ta
                  répartition dans Réglages pour savoir où le placer.
                </p>
              ) : (
                <p className="text-xs text-gray-500 dark:text-zinc-400">
                  Il resterait <b className="tabular">{formatEUR(resteLiquidites)}</b> : tu as déjà
                  atteint la répartition que tu visais. Tu peux le garder de côté, ou revoir tes
                  pourcentages dans Réglages si tu veux investir davantage.
                </p>
              ))}
          </div>
        ) : aDeployer > 0 && sansCibles ? (
          <p className="text-sm text-gray-500 dark:text-zinc-400">
            Il resterait <b className="tabular">{formatEUR(resteLiquidites)}</b> : fixe ta répartition
            dans Réglages pour savoir où le placer.
          </p>
        ) : (
          <p className="text-sm text-gray-500 dark:text-zinc-400">
            {aDeployer > 0
              ? 'Tout est déjà à l’équilibre que tu voulais : rien à renforcer pour l’instant. Ce montant peut rester sur tes comptes (ou revois tes pourcentages dans Réglages).'
              : matelasIncomplet
                ? 'Écris un montant ci-dessus pour voir où le placer (l’argent de secours d’abord, puis tes projets et tes placements).'
                : 'Rien à placer pour le moment.'}
          </p>
        )}

        {/* Poches surpondérées */}
        {surponderees.length > 0 && (
          <p className="text-xs text-gray-500 dark:text-zinc-400">
            Inutile d'en rajouter ici :{' '}
            {surponderees.map((s) => `${s.label} (${Math.round(s.ecart * 100)} points de trop)`).join(' · ')}{' '}
            — pas besoin de vendre pour autant, tes prochains versements rééquilibreront tout seuls.
          </p>
        )}

        {/* 💤 Cash dormant : à basculer en livret même quand le matelas est couvert */}
        {cashDormant && (
          <div className="rounded-xl bg-teal-500/10 border border-teal-500/25 p-3 space-y-1.5">
            <p className="text-sm font-semibold flex items-center gap-2">
              <PiggyBank size={16} className="text-teal-500" /> De l'argent dort pour rien
            </p>
            <p className="text-sm text-gray-600 dark:text-zinc-300 tabular">
              Ton compte courant ne rapporte <b>rien</b>. Même en gardant de quoi vivre jusqu'à ta
              paie (~{formatEUR(cashDormant.budgetCourant)}), il te reste{' '}
              <b>{formatEUR(cashDormant.montant)}</b> qui pourraient travailler.
              {cashDormant.ouvrirLivret ? (
                <>
                  {' '}Tu n'as pas encore de livret : <b>ouvrir un Livret A</b> prend 10 minutes. Tu
                  gardes ton argent disponible (retrait en 24 h), tu ne risques rien, et il rapporte{' '}
                  {formatPct(cashDormant.taux, { dec: 1 })} par an.
                </>
              ) : (
                <>
                  {' '}Vire-les sur ton livret : tu y as accès aussi vite, sans aucun risque, mais à{' '}
                  {formatPct(cashDormant.taux, { dec: 1 })} par an.
                </>
              )}{' '}
              Soit <b className="text-teal-500">+{formatEUR(cashDormant.gainAnnuel)} par an</b>, juste
              en déplaçant l'argent.
            </p>
            {cashDormant.plafonne && (
              <p className="text-xs text-amber-500 font-semibold">
                ⚠ Tes livrets sont presque pleins (ils ont un montant maximum) : pour le reste,
                ouvre un autre livret ou investis-le.
              </p>
            )}
          </div>
        )}

        {/* Plan DCA mensuel */}
        {dca && dca.lignes.length > 0 && (
          <div className="rounded-xl bg-blue-500/5 border border-blue-500/15 p-3 space-y-1.5">
            <p className="text-sm font-semibold flex items-center gap-2">
              <Lightbulb size={15} className="text-blue-500" /> Et chaque mois, tes{' '}
              {formatEUR(dca.montant)} d'épargne
            </p>
            {dca.lignes.map((l) => (
              <div key={l.key} className="flex justify-between gap-2 text-sm tabular">
                <span className="flex gap-2 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full shrink-0 mt-1.5"
                    style={{ background: pocketColor(l.key) }}
                  />
                  <span className="min-w-0">
                    <span className="block truncate">{l.label}</span>
                    {l.dontMatelas > 0 && (
                      <span className="block text-xs text-amber-500">
                        dont {formatEUR(l.dontMatelas)} d'argent de secours
                      </span>
                    )}
                  </span>
                </span>
                <span className="font-semibold shrink-0">{formatEUR(l.montant)}</span>
              </div>
            ))}
            {dca.resteMatelas > 0 && (
              <div className="flex justify-between text-sm tabular text-gray-500 dark:text-zinc-400">
                <span>→ à garder sur tes comptes</span>
                <span className="font-semibold">{formatEUR(dca.resteMatelas)}</span>
              </div>
            )}
          </div>
        )}

        {/* Garde-fous */}
        {warnings.map((w, i) => (
          <p key={i} className="text-xs font-semibold text-amber-500">
            ⚠ {w}
          </p>
        ))}
      </div>
    </Modal>
  )
}
