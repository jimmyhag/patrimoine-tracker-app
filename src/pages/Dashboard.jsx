// 💎 Accueil — vue d'ensemble : héro, conseiller, KPI, évolution, répartition,
// allocation, projets perso, alertes
import { useState, useMemo } from 'react'
import { Camera, ChevronRight, Coins, Compass, Lightbulb, PiggyBank, Scale, ShieldCheck } from 'lucide-react'
import AdvisorModal from '../components/AdvisorModal'
import PlanModal from '../components/PlanModal'
import OnboardingChecklist from '../components/OnboardingChecklist'
import PlanCard from '../components/PlanCard'
import DepensesCard from '../components/depenses/DepensesCard'
import PageHelp from '../components/help/PageHelp'
import AllocationDonut from '../components/ui/AllocationDonut'
import { supportsDeLaPoche } from '../utils/detailSupports'
import Card from '../components/ui/Card'
import EmptyState from '../components/ui/EmptyState'
import HeroPatrimoine from '../components/ui/HeroPatrimoine'
import PatrimoineChart from '../components/ui/PatrimoineChart'
import ProgressBar from '../components/ui/ProgressBar'
import SegmentedToggle from '../components/ui/SegmentedToggle'
import { Button } from '../components/ui/Form'
import { useData } from '../contexts/DataContext'
import { useGoals } from '../hooks/useGoals'
import { useHistory } from '../hooks/useHistory'
import { useToast } from '../contexts/ToastContext'
import { buildAdvice } from '../utils/advisor'
import { computeGlobal } from '../utils/calculations'
import { POCKET_COLORS } from '../utils/constants'
import { formatEUR, formatMois, formatPct, monthLabel, monthLabelIn } from '../utils/format'

// Mêmes teintes que POCKET_COLORS (donut/pastilles) pour un vert unique partout
const BAR_COLORS = {
  liquidites: 'bg-blue-500',
  epargne: 'bg-teal-500',
  bourse: 'bg-green-500',
  crypto: 'bg-violet-500',
}

export default function Dashboard({ onNavigate }) {
  const { data } = useData()
  const { hasCurrentMonthSnapshot, takeSnapshot } = useHistory()
  const { saveGoals } = useGoals()
  const toast = useToast()
  const [advisorOpen, setAdvisorOpen] = useState(false)
  const [planOpen, setPlanOpen] = useState(false)
  // 🔀 Deux lectures de la même allocation, jamais mélangées :
  //   • Investi (défaut) : ce que tu as PAYÉ pour ce que tu détiens, sans ce
  //     que le marché en a fait. C'est CETTE base qui pilote tout — cibles,
  //     rééquilibrage, Conseiller : « 25 % de crypto » = 25 % de ce qu'on y
  //     met, jamais de ce que les cours en ont fait.
  //   • Valeur : où en est l'argent aujourd'hui, gains latents compris.
  //     Une information, pas un pilotage.
  const [baseAlloc, setBaseAlloc] = useState('investi')
  const g = useMemo(() => computeGlobal(data), [data])
  // Aperçu du conseiller pour la carte d'accès (calcul pur, peu coûteux)
  const advicePreview = buildAdvice(g)

  const onSnapshot = () => {
    const month = takeSnapshot()
    if (month) toast(`Snapshot ${monthLabel(month)} enregistré`, 'success')
  }

  return (
    <div className="space-y-4">
      {/* Tant que l'indispensable manque, la checklist passe devant tout :
          inutile de montrer des zéros à quelqu'un qui n'a rien configuré. */}
      <OnboardingChecklist />
      <div>
        <h2 className="text-xl font-extrabold">💎 Patrimoine net</h2>
        <p className="text-sm text-gray-500 dark:text-zinc-400">Tout ton argent, en un coup d'œil</p>
      </div>

      <PageHelp page="dashboard" />

      {/* Carte héro : le total, puis sa structure — dispo / investi. AVANT
          tout bandeau : le premier écran doit montrer le chiffre qu'on vient
          chercher, pas une pile de rappels. */}
      <HeroPatrimoine g={g} onNavigate={onNavigate} />

      {/* §8.2 — rappel de snapshot du mois courant, sous le héro */}
      {!hasCurrentMonthSnapshot && (
        <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-sm">
          <Camera size={17} className="text-amber-500 shrink-0" />
          <span className="flex-1">Enregistre où tu en es ce mois-ci 📸</span>
          <Button variant="soft" onClick={onSnapshot} className="!py-1.5">Snapshot</Button>
        </div>
      )}

      {/* 🧭 Plan de démarrage : la question d'AVANT le Conseiller. Celui-ci dit
          « place 300 € » à qui sait déjà où ; celui qui n'a jamais rien investi
          a d'abord besoin qu'on lui dise dans quel ordre et sur quoi. La carte
          reste en avant tant que le plan n'a pas été fait, puis cède la place
          au plan lui-même : une décision prise se relit, elle ne se cache pas
          derrière une ligne grise. */}
      {!data?.plan ? (
        <button
          onClick={() => setPlanOpen(true)}
          className="w-full flex items-center gap-3 px-4 py-3 rounded-2xl border border-blue-500/40 bg-blue-500/10 shadow-sm hover:border-blue-500 transition text-left"
        >
          <div className="w-9 h-9 rounded-xl bg-blue-500/15 text-blue-500 flex items-center justify-center shrink-0">
            <Compass size={18} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold">Par où je commence ?</p>
            <p className="text-xs text-gray-500 dark:text-zinc-400">
              {g.valeurInvestie > 0
                ? 'Un plan clair : ordre des étapes, répartition, comptes à ouvrir'
                : "Rien d'investi pour l'instant — deux questions et tu as ton plan"}
            </p>
          </div>
          <ChevronRight size={16} className="text-gray-400 shrink-0" />
        </button>
      ) : (
        <PlanCard plan={data.plan} onOuvrir={() => setPlanOpen(true)} />
      )}

      {/* 💡 Conseiller : que faire avec les liquidités, selon TES règles */}
      {/* Quand il y a de quoi placer, la carte passe en accentué : c'est LE
          moment où le Conseiller a quelque chose à dire — le reste du temps
          elle reste discrète. */}
      {advicePreview.disponible > 0 || advicePreview.manqueMatelas > 0 ? (
        <button
          onClick={() => setAdvisorOpen(true)}
          className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl border shadow-sm transition text-left ${
            advicePreview.disponible > 0
              ? 'bg-blue-500/10 border-blue-500/40 hover:border-blue-500'
              : 'bg-white dark:bg-white/[0.04] border-gray-200 dark:border-white/10 hover:border-blue-500/50'
          }`}
        >
          <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-500 flex items-center justify-center shrink-0">
            <Lightbulb size={18} />
          </div>
          <div className="flex-1 min-w-0">
            {advicePreview.disponible > 0 ? (
              <>
                <p className="text-sm font-bold tabular">
                  Tu peux placer <span className="text-blue-500">{formatEUR(advicePreview.disponible)}</span>
                </p>
                <p className="text-xs text-gray-500 dark:text-zinc-400">Le Conseiller te dit où — selon tes règles</p>
              </>
            ) : (
              <>
                <p className="text-sm font-semibold">Conseiller — j'ai de l'argent, j'en fais quoi ?</p>
                <p className="text-xs text-gray-500 dark:text-zinc-400 tabular">
                  Priorité argent de secours : il manque {formatEUR(advicePreview.manqueMatelas)}
                </p>
              </>
            )}
          </div>
          <ChevronRight size={16} className="text-gray-400 shrink-0" />
        </button>
      ) : (
        /* Rien à placer, matelas plein : le Conseiller n'a rien d'actionnable
           à dire — une ligne fine suffit, il reste à un tap. Lui garder sa
           grande carte, c'était deux étages d'écran pour « rien à signaler ». */
        <button
          onClick={() => setAdvisorOpen(true)}
          className="w-full flex items-center gap-2 px-4 py-2 rounded-2xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/[0.04] hover:border-blue-500/50 transition text-left text-sm"
        >
          <Lightbulb size={15} className="text-blue-500 shrink-0" />
          <span className="flex-1 min-w-0 truncate text-gray-600 dark:text-zinc-300">
            Conseiller — rien à placer pour l'instant, tout est en ordre
          </span>
          <ChevronRight size={15} className="text-gray-400 shrink-0" />
        </button>
      )}

      {/* 💸 Le mois en cours, juste après le Conseiller : « où j'en suis » vient
          avant « qu'est-ce que j'en fais ». */}
      <DepensesCard bilan={g.bilanMois} onNavigate={onNavigate} />

      {/* 🐢 Ton rythme : le SEUL chiffre de vitesse de la page. Un montant seul
          ne sert à rien — « 300 € par mois » n'est ni bon ni mauvais tant qu'on
          ne sait pas 300 sur combien. On le met donc face à ce que le budget
          permet, et on dit à quoi il sert : c'est lui qui date les objectifs. */}
      <Card className="p-4">
        <div className="flex items-center gap-2 mb-2">
          <Coins size={17} className="text-blue-500" />
          <h3 className="text-sm font-semibold">Ton rythme d'épargne</h3>
        </div>
        {g.moisMesures === 0 ? (
          <p className="text-sm text-gray-500 dark:text-zinc-400">
            Pas encore mesurable : il faut <b>deux mois enregistrés</b> pour voir un écart. Fais un
            snapshot chaque fin de mois et le rythme apparaîtra tout seul.
          </p>
        ) : (
          <>
            <p className="text-sm mb-2 tabular">
              <span className="font-bold">{formatEUR(g.epargneMoy6m)}</span> mis de côté par mois
              {g.capaciteEpargne > 0 ? (
                <span className="text-gray-500 dark:text-zinc-400">
                  {' '}· ton budget en permet {formatEUR(g.capaciteEpargne)}
                </span>
              ) : g.revenuMensuel > 0 ? (
                <span className="text-gray-500 dark:text-zinc-400">
                  {' '}· {formatPct(g.tauxEpargne, { dec: 0 })} de ton revenu
                </span>
              ) : null}
            </p>
            {g.capaciteEpargne > 0 && (
              <ProgressBar
                value={Math.min(1, Math.max(0, g.epargneMoy6m / g.capaciteEpargne))}
                color="bg-blue-500"
              />
            )}
            {/* L'ALERTE reste toujours visible (un écart qui fuit en dépenses
                est une information, pas une explication) ; la pédagogie du
                calcul, elle, se replie — on la lit une fois, pas à chaque
                passage sur la page. */}
            {g.capaciteEpargne > 0 && g.epargneMoy6m < g.capaciteEpargne * 0.75 && (
              <p className="text-xs text-gray-500 dark:text-zinc-400 mt-2">
                L'écart de{' '}
                <b className="tabular">{formatEUR(g.capaciteEpargne - g.epargneMoy6m)}</b> part en
                dépenses non budgétées — la page Dépenses te dira lesquelles.
              </p>
            )}
            <details className="mt-2">
              <summary className="text-xs text-gray-500 dark:text-zinc-400 cursor-pointer select-none">
                Comment ce chiffre est compté
              </summary>
              <p className="text-xs text-gray-500 dark:text-zinc-400 mt-1">
                C'est ce rythme qui date tes objectifs dans{' '}
                <button
                  onClick={() => onNavigate('objectifs')}
                  className="text-blue-500 font-semibold underline underline-offset-2"
                >
                  Objectifs
                </button>
                . Il compte l'argent <b>vraiment</b> mis de côté — versements en bourse compris,
                hausse des cours exclue.
              </p>
            </details>
          </>
        )}
      </Card>

      {/* Évolution */}
      <Card className="p-4">
        <h3 className="text-sm font-semibold mb-2">Évolution du patrimoine</h3>
        {g.histo.length >= 2 ? (
          <PatrimoineChart entries={g.histo} supports={g.supports} />
        ) : (
          <EmptyState
            emoji="📈"
            title="Pas encore d'évolution"
            message="La courbe apparaîtra dès que tu auras deux mois enregistrés."
          />
        )}
      </Card>

      {/* 🥧 UNE carte pour la répartition — donut ET barres vs cibles. C'était
          deux cartes qui montraient les mêmes poches avec chacune son toggle
          Investi/Valeur, et des défauts DIFFÉRENTS : deux réglages pour une
          seule question. Un seul interrupteur commande désormais les deux
          moitiés, et la page gagne presque un écran. */}
      <Card className="p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Ta répartition</h3>
          <SegmentedToggle
            taille="compact"
            value={baseAlloc}
            onChange={setBaseAlloc}
            options={[
              { value: 'investi', label: 'Investi' },
              { value: 'valeur', label: 'Valeur' },
            ]}
          />
        </div>
        {g.totalClasses > 0 && (
          <div className="mt-2">
            <AllocationDonut allocation={g.repartition} details={g.details} base={baseAlloc} />
            {/* Deux bases, deux libellés : le donut montre TOUT — réserves et
                argent de secours compris —, les barres en dessous comparent aux
                cibles HORS réserves. D'où « Livrets (sécurité) » en haut et
                « Livrets (au-delà du secours) » en bas : deux questions, pas
                une incohérence. On le dit. */}
            <p className="text-[11px] text-gray-500 dark:text-zinc-400 mt-2">
              Ci-dessus, tout ton argent — réserves et secours compris. Ci-dessous, la comparaison
              à tes cibles, qui portent sur le reste.
            </p>
          </div>
        )}
        <div className="mt-3 pt-3 border-t border-gray-100 dark:border-white/5">
          <h4 className="text-sm font-semibold">
            {g.sommeCibles > 0 ? 'Face à tes cibles' : 'Où en est ton argent'}
          </h4>
          {/* Pas de cible réglée : on n'affiche pas « / cible 0 % » partout —
              une règle que personne n'a posée n'a pas à servir de repère. On
              invite, une fois, au bon endroit. */}
          {g.sommeCibles <= 0 && (
            <p className="text-xs text-gray-500 dark:text-zinc-400 mt-1 mb-2">
              Tu n'as pas encore fixé de répartition cible : règle-la dans <b>Réglages</b> (ou
              applique ton plan) et cette carte comparera chaque poche à ce que tu vises.
            </p>
          )}
        {/* La réserve de trésorerie est EXCLUE de cette comparaison : ce n'est
            pas un choix d'allocation. L'inclure obligerait à rogner les
            pourcentages saisis pour tenir dans 100 %, et l'écran afficherait
            « cible 44 % » à qui a tapé 50 — incompréhensible à juste titre. */}
        <p className="text-xs text-gray-500 dark:text-zinc-400 mb-3 mt-1">
          {baseAlloc === 'investi' ? (
            <>
              Sur {formatEUR(g.totalAllocableInvesti)} <b>que tu as mis</b> — le prix payé pour ce
              que tu détiens, sans les gains ou pertes latents ; hors{' '}
              {formatEUR(g.reserveCourant)} pour vivre jusqu'à ta paie
              {g.matelasReserve > 0 && <> et {formatEUR(g.matelasReserve)} d'argent de secours 🛟</>}
              {g.promis > 0 && <> et {formatEUR(g.promis)} déjà promis 🎯</>}. C'est sur cette base
              que tes cibles et le Conseiller raisonnent.
            </>
          ) : (
            <>
              Sur {formatEUR(g.totalAllocable)}, <b>ce que ça vaut aujourd'hui</b> — gains et pertes
              latents compris. Pour information : les cibles et le Conseiller, eux, raisonnent sur
              l'argent que tu as mis.
            </>
          )}
        </p>
        <ul className="space-y-3.5">
          {g.allocationVisible.map((a) => (
            <li key={a.key}>
              <div className="flex justify-between text-sm mb-1">
                <span className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: POCKET_COLORS[a.key] }} />
                  {a.label}
                </span>
                <span className="text-gray-500 dark:text-zinc-400 tabular">
                  {baseAlloc === 'investi' ? (
                    <>
                      {formatEUR(a.investi)} · {formatPct(a.poidsInvesti)}
                    </>
                  ) : (
                    <>
                      {formatEUR(a.montant)} · {formatPct(a.poids)}
                    </>
                  )}
                  {!a.aPlacer && g.sommeCibles > 0 && <> / cible {formatPct(a.cible, { dec: 0 })}</>}
                </span>
              </div>
              <ProgressBar
                value={baseAlloc === 'investi' ? a.poidsInvesti : a.poids}
                target={g.sommeCibles > 0 ? a.cible : null}
                color={BAR_COLORS[a.key]}
              />
              {/* Ce qu'il y a DEDANS. Une poche à 45 % ne dit pas si c'est une
                  ligne ou dix ; l'app ne juge pas cette composition, mais elle
                  doit la montrer — c'est ce qui permet de juger soi-même. */}
              {supportsDeLaPoche(g.details, a.key).length > 0 && (
                <ul className="mt-1.5 pl-4 space-y-0.5">
                  {supportsDeLaPoche(g.details, a.key).map((d) => (
                    <li
                      key={d.id}
                      className="flex justify-between gap-2 text-[11px] text-gray-500 dark:text-zinc-400 tabular"
                    >
                      <span className="truncate">{d.nom}</span>
                      <span className="shrink-0">
                        {baseAlloc === 'investi' ? (
                          <>
                            {formatEUR(d.investi)} · {formatPct(d.poidsPocheInvesti)} de la poche
                          </>
                        ) : (
                          <>
                            {formatEUR(d.montant)} · {formatPct(d.poidsPoche)} de la poche
                          </>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
        </div>
      </Card>

      {/* Alerte de rééquilibrage : poches trop éloignées de la cible */}
      {g.rebalancement.length > 0 && (
        <Card className="p-4 border-amber-500/50 bg-amber-500/5">
          <div className="flex items-center gap-2 mb-2">
            <Scale size={17} className="text-amber-500" />
            <h3 className="text-sm font-semibold">Rééquilibrage suggéré</h3>
            <span className="text-xs text-gray-500 dark:text-zinc-400">
              (déviation &gt; {formatPct(g.seuilRebalancement, { dec: 0 })} de la cible)
            </span>
          </div>
          <ul className="space-y-1.5">
            {g.rebalancement.map((a) => (
              <li key={a.key} className="flex items-center justify-between gap-3 text-sm">
                <span className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: POCKET_COLORS[a.key] }} />
                  {a.label}
                  <span className="text-xs text-gray-500 dark:text-zinc-400 tabular">
                    {formatPct(a.poids)} / cible {formatPct(a.cible, { dec: 0 })}
                  </span>
                </span>
                {/* Jamais « alléger de X € » sur une poche investie : on ne
                    défait pas un investissement pour un pourcentage. */}
                <span
                  className={`font-semibold tabular shrink-0 ${
                    a.action === 'renforcer'
                      ? 'text-emerald-500'
                      : a.action === 'pause'
                        ? 'text-gray-500 dark:text-zinc-400'
                        : 'text-amber-500'
                  }`}
                >
                  {a.action === 'renforcer' && <>renforcer de {formatEUR(a.ajustement)}</>}
                  {a.action === 'pause' && <>ne plus renforcer</>}
                  {a.action === 'redeployer' && <>à placer : {formatEUR(Math.abs(a.ajustement))}</>}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-gray-500 dark:text-zinc-400 mt-2">
            Rien à vendre : <b>un investissement fait est fait.</b> Le rééquilibrage se fait avec
            l'argent à venir — tu diriges tes prochains versements vers les poches en retard, et les
            poids reviennent tout seuls.
            {(() => {
              const enAvance = g.rebalancement.find((a) => a.action === 'pause' && a.apportAilleurs > 0)
              return enAvance ? (
                <>
                  {' '}
                  Pour {enAvance.label}, il faudrait verser environ{' '}
                  <b>{formatEUR(enAvance.apportAilleurs)}</b> dans les autres poches pour revenir à
                  ta cible sans y toucher.
                </>
              ) : null
            })()}
          </p>
        </Card>
      )}

      {/* Fonds de sécurité (§8.5 : état vide si coût de vie non renseigné) */}
      <Card className="p-4">
        <div className="flex items-center gap-2 mb-2">
          <ShieldCheck size={17} className="text-emerald-500" />
          <h3 className="text-sm font-semibold">Argent de secours</h3>
        </div>
        {g.coutVie > 0 ? (
          <>
            <p className="text-sm mb-2 tabular">
              <span className="font-bold">{formatMois(g.moisCouverts)}</span> couverts sur{' '}
              {g.fondsCibleMois} (≈ {formatEUR(g.fondsCibleMontant)})
              <span className="text-teal-500"> · {formatEUR(g.epargneSecurisee)} sur tes livrets 🔒</span>
            </p>
            <ProgressBar
              value={g.fondsCibleMois > 0 ? Math.min(1, g.moisCouverts / g.fondsCibleMois) : 0}
              color="bg-emerald-500"
            />
            {g.fondsCibleMois > 0 && (
              <p className="text-xs mt-2 tabular">
                {g.surplusSecurite >= 0 ? (
                  <>
                    <span className="font-semibold text-emerald-500">✓ Tu es couvert</span>
                    <span className="text-gray-500 dark:text-zinc-400">
                      {' '}— tu peux investir{' '}
                      <span className="font-semibold text-gray-700 dark:text-zinc-200">
                        {formatEUR(g.surplusSecurite)}
                      </span>{' '}
                      sans toucher à ta sécurité
                    </span>
                  </>
                ) : (
                  <span className="text-gray-500 dark:text-zinc-400">
                    Il te manque <span className="font-semibold">{formatEUR(-g.surplusSecurite)}</span> pour
                    tenir {g.fondsCibleMois} mois. Complète ça avant d'investir.
                  </span>
                )}
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-gray-500 dark:text-zinc-400">
            Indique combien tu dépenses par mois dans{' '}
            <button onClick={() => onNavigate('objectifs')} className="text-blue-500 font-semibold underline underline-offset-2">
              Objectifs
            </button>{' '}
            pour activer le suivi.
          </p>
        )}
      </Card>

      {/* Mises de côté — synthèse (masquée tant qu'il n'y a rien) */}
      {g.misesDeCote.lignes.length > 0 && <MisesDeCoteCard plan={g.misesDeCote} onNavigate={onNavigate} />}

      {advisorOpen && (
        <AdvisorModal
          g={g}
          onNavigate={onNavigate}
          onClose={() => setAdvisorOpen(false)}
          // Un champ simple des objectifs : patch le fusionne sans toucher au reste
          onPaieRecue={(date) => saveGoals({ paieRecueLe: date })}
        />
      )}
      {planOpen && <PlanModal onNavigate={onNavigate} onClose={() => setPlanOpen(false)} />}
    </div>
  )
}

// Carte « Mises de côté » de l'accueil : ce qui presse, en une ligne. Exportée
// pour être testée seule, comme les modales d'Accounts ; elle affiche le plan
// (utils/misesDeCote) et ne calcule rien.
export function MisesDeCoteCard({ plan, onNavigate }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <PiggyBank size={17} className="text-blue-500" />
          <h3 className="text-sm font-semibold">Mises de côté</h3>
        </div>
        <button
          onClick={() => onNavigate('projets')}
          className="text-xs text-blue-500 font-semibold underline underline-offset-2"
        >
          Voir tout
        </button>
      </div>
      <p className="text-sm mb-2 tabular">
        <span className="font-bold">
          {formatEUR(plan.mensualiteImposee + plan.budgetMensuel)}/mois
        </span>
        <span className="text-gray-500 dark:text-zinc-400">
          {' '}· {formatEUR(plan.totalActuel)} sur {formatEUR(plan.totalCible)}
        </span>
      </p>
      <ProgressBar value={plan.progression} color="bg-blue-500" />
      {(() => {
        // Ce qui presse : une facture échue, sinon la prochaine échéance, sinon le projet en cours
        const echue = plan.imposees.find((m) => m.echue)
        if (echue)
          return (
            <p className="text-xs mt-2 text-red-500 font-semibold">
              {echue.emoji} {echue.nom} — échéance passée, à régler
            </p>
          )
        // Un projet daté en retard : rien n'est dû, c'est une cible manquée —
        // orange, pas rouge. Les souples sont déjà triés datés d'abord, par
        // échéance : le premier en retard est celui qui presse.
        const enRetard = plan.souples.find((m) => m.enRetard)
        if (enRetard)
          return (
            <p className="text-xs mt-2 text-amber-500 font-semibold">
              {enRetard.emoji} {enRetard.nom} —{' '}
              {enRetard.retardMois != null ? `en retard de ${enRetard.retardMois} mois sur ta date` : 'en retard sur ta date'}
            </p>
          )
        // Une facture couverte en entier par les comptes arrive quand même :
        // l'annoncer reste utile, même sans rien à mettre de côté.
        const prochaine = plan.imposees.find((m) => !m.finance || m.couvertEntier)
        if (prochaine)
          return (
            <p className="text-xs mt-2 text-gray-500 dark:text-zinc-400">
              Prochaine échéance :{' '}
              <span className="font-semibold text-gray-700 dark:text-zinc-200">
                {prochaine.emoji} {prochaine.nom}
              </span>{' '}
              {prochaine.couvertEntier ? (
                <>— déjà couverte par tes comptes</>
              ) : (
                <>— {formatEUR(prochaine.mensualite)}/mois pendant {prochaine.moisAvantEcheance} mois</>
              )}
            </p>
          )
        const projet = plan.souples.find((m) => !m.finance)
        if (!projet) return <p className="text-xs mt-2 text-emerald-500 font-semibold">Tout est au complet 🎉</p>
        return (
          <p className="text-xs mt-2 text-gray-500 dark:text-zinc-400">
            Prochain : <span className="font-semibold text-gray-700 dark:text-zinc-200">{projet.emoji} {projet.nom}</span>
            {projet.moisRestants != null ? (
              <> — vers {monthLabelIn(projet.moisRestants)}</>
            ) : (
              <> — en attente d'un budget mensuel</>
            )}
          </p>
        )
      })()}
    </Card>
  )
}
