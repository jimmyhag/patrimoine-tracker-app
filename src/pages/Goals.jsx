// 🎯 Objectifs patrimoniaux — cibles, progression, projections, fonds de sécurité
import { useEffect, useRef, useState, useMemo } from 'react'
import { GraduationCap, Save } from 'lucide-react'
import PageHelp from '../components/help/PageHelp'
import Card from '../components/ui/Card'
import { openWizard } from '../components/SetupWizard'
import ProgressBar from '../components/ui/ProgressBar'
import { Button, Field, Input, NumberInput } from '../components/ui/Form'
import { useData } from '../contexts/DataContext'
import { useGoals } from '../hooks/useGoals'
import { useToast } from '../contexts/ToastContext'
import {
  computeBudget,
  computeGlobal,
  monthlyInvestRate,
  monthsToTarget,
  objectifCrypto,
  planPourEcheance,
} from '../utils/calculations'
import { formatEUR, formatEURSigned, formatMois, formatPct, monthLabel, monthLabelIn, toNum } from '../utils/format'

// Tous les achats d'une poche, sections historiques ET supports ajoutés à la
// main : le rythme d'une poche compte l'argent qui y entre, quel que soit le
// support par lequel il passe.
const achatsDe = (data, poche) => [
  ...(poche === 'bourse' ? data.bourse?.items || [] : [...(data.cryptoEth?.items || []), ...(data.cryptoBtc?.items || [])]),
  ...(data.investissements || [])
    .filter((inv) => (poche === 'crypto') === (inv.type === 'crypto'))
    .flatMap((inv) => inv.items || []),
]

// Cartes de cible : clé objectifs → valeur actuelle + rythme mensuel pour la projection.
// Deux poches d'investissement, pas quatre. On se fixe un but sur SA bourse et
// SA crypto — « cible ETH » et « cible BTC » ne parlaient qu'à qui détenait
// exactement ces deux jetons-là, et ne disaient rien à tous les autres. Les
// deux cartes restent affichées même sans le moindre euro investi : un objectif
// sert justement à viser ce qu'on n'a pas encore.
const TARGETS = [
  { key: 'patrimoineNet', label: 'Patrimoine net', current: (g) => g.patrimoineNet, rate: (g) => g.epargneMoy6m },
  {
    key: 'bourse',
    // Cet objectif porte sur TOUTE la poche marché — fonds ET actions en
    // direct. La clé ne change pas (les objectifs déjà fixés continueraient
    // sinon de compter autre chose du jour au lendemain) ; le libellé, si,
    // pour qu'il dise exactement ce qu'il mesure.
    label: 'Bourse (ETF + actions)',
    current: (g) => g.valBourse,
    rate: (g, data) => monthlyInvestRate(achatsDe(data, 'bourse')),
    // Ce que TU as versé dans la poche : le reste de la valeur vient des cours.
    verse: (g) => g.investiBourse,
  },
  {
    key: 'crypto',
    label: 'Crypto',
    current: (g) => g.valCrypto,
    rate: (g, data) => monthlyInvestRate(achatsDe(data, 'crypto')),
    verse: (g) => g.investiCrypto,
  },
]

// Suffixe de clé pour la date d'échéance : « bourse » → « bourseEcheance ».
// Ces champs-là sont des textes 'AAAA-MM', pas des nombres.
const cleEcheance = (key) => `${key}Echeance`
const CLES_ECHEANCE = new Set(TARGETS.map((t) => cleEcheance(t.key)))

// Une cible en VALEUR est à moitié hors de ton contrôle : elle peut être
// atteinte par une hausse des cours, et reperdue la semaine suivante. On montre
// donc les deux moitiés séparément — ce que tu as versé (ton effort) et ce que
// le marché a ajouté ou retiré.
function Decomposition({ actuel, verse }) {
  if (verse == null || actuel <= 0) return null
  const marche = actuel - verse
  return (
    <p className="text-xs text-gray-500 dark:text-zinc-400 mt-1.5 tabular">
      dont <span className="font-semibold text-gray-700 dark:text-zinc-200">{formatEUR(verse)}</span>{' '}
      versés par toi ·{' '}
      <span className={`font-semibold ${marche > 0 ? 'text-emerald-500' : marche < 0 ? 'text-red-500' : ''}`}>
        {formatEURSigned(marche)}
      </span>{' '}
      de marché
    </p>
  )
}

// Ligne de projection sous la barre : « À ce rythme … »
function Projection({ actuel, cible, rate }) {
  const months = monthsToTarget(actuel, cible, rate)
  if (cible <= 0) return null
  if (months === 0)
    return <p className="text-xs font-semibold text-emerald-500 mt-1.5">🎉 Objectif atteint</p>
  if (months == null || rate <= 0) return null
  if (months > 240)
    return (
      <p className="text-xs text-gray-500 dark:text-zinc-400 mt-1.5">
        À ce rythme (~{formatEUR(rate)}/mois) : plus de 20 ans — augmente la cadence 😉
      </p>
    )
  return (
    <p className="text-xs text-gray-500 dark:text-zinc-400 mt-1.5 tabular">
      À ce rythme (~{formatEUR(rate)}/mois) : atteint dans{' '}
      <span className="font-semibold text-gray-700 dark:text-zinc-200">
        ~{Math.ceil(months)} mois
      </span>{' '}
      · vers {monthLabelIn(months)}
    </p>
  )
}

// Avec une date, la question change : plus « quand j'y serai ? » mais « combien
// par mois pour y être ? ». Elle remplace la projection, qui répondrait à
// l'envers et brouillerait le message.
function Echeance({ plan }) {
  if (!plan) return null
  if (plan.atteint)
    return <p className="text-xs font-semibold text-emerald-500 mt-1.5">🎉 Objectif atteint, avant l'échéance</p>
  if (plan.enRetard)
    return (
      <p className="text-xs text-amber-500 font-semibold mt-1.5 tabular">
        Échéance dépassée depuis {-plan.moisRestants} mois — il manque {formatEUR(plan.manque)}.
      </p>
    )
  return (
    <p className={`text-xs mt-1.5 tabular ${plan.tenable ? 'text-emerald-500' : 'text-amber-500'}`}>
      {/* On annonce le nombre de VERSEMENTS, pas l'écart de mois : c'est lui qui
          divise le montant. Afficher « (7 mois) » à côté d'une mensualité
          calculée sur 8 versements invitait à refaire le calcul et à trouver
          autre chose. « Ce mois-ci compris » lève le doute d'un coup. */}
      Pour {monthLabel(plan.echeance)} :{' '}
      {plan.versements === 1 ? (
        <>tout est dû ce mois-ci — </>
      ) : (
        <>{plan.versements} versements, ce mois-ci compris — </>
      )}
      il faut <b>{formatEUR(plan.requis)}</b>/mois
      {plan.tenable ? (
        <span className="text-gray-500 dark:text-zinc-400">
          {' '}— tu en mets {formatEUR(plan.rythme)}, c'est tenable ✓
        </span>
      ) : (
        <span className="text-gray-500 dark:text-zinc-400">
          {' '}— tu en mets {formatEUR(plan.rythme)}, il manque{' '}
          <b className="text-amber-500">{formatEUR(plan.ecart)}</b>/mois
        </span>
      )}
    </p>
  )
}

// Les deux réglages du même sujet peuvent se contredire sans que rien ne le
// dise : viser 3 000 € de crypto ici et 30 % d'allocation dans Réglages, c'est
// 12 000 € à 40 000 € de patrimoine. On traduit donc le pourcentage en euros
// d'aujourd'hui, pour que les deux pages parlent la même langue.
function Rapprochement({ g, cle, cible }) {
  const alloc = g.allocation.find((a) => a.key === cle)
  if (!alloc || !(alloc.cible > 0) || !(g.totalAllocable > 0)) return null
  const equivalent = alloc.cible * g.totalAllocable
  const divergent = cible > 0 && (cible / equivalent > 2 || cible / equivalent < 0.5)
  return (
    <p className="text-xs text-gray-500 dark:text-zinc-400 mt-1 tabular">
      Ta répartition cible ({formatPct(alloc.cible, { dec: 0 })} dans Réglages) représente{' '}
      <span className="font-semibold text-gray-700 dark:text-zinc-200">~{formatEUR(equivalent)}</span>{' '}
      aujourd'hui
      {divergent && (
        <span className="text-amber-500"> — tes deux réglages ne racontent pas la même histoire</span>
      )}
      .
    </p>
  )
}

export default function Goals() {
  const { data } = useData()
  const { objectifs, saveGoals } = useGoals()
  const toast = useToast()
  // Les anciennes cibles ETH + BTC remontent additionnées dans la cible crypto
  // unique : personne ne perd le chiffre qu'il avait saisi, il change juste de
  // ligne. (Le document, lui, n'est réécrit qu'au premier Enregistrer.)
  const fusionner = (o) => ({ ...o, crypto: objectifCrypto(o) || '' })
  const [form, setForm] = useState(() => fusionner(objectifs))
  // Ne resynchronise que si les objectifs ont vraiment changé : chaque snapshot
  // Firestore (refresh des cours…) recrée l'objet à contenu identique et
  // effacerait la saisie en cours toutes les 60 s.
  const syncedRef = useRef(JSON.stringify(objectifs))
  useEffect(() => {
    const s = JSON.stringify(objectifs)
    if (s === syncedRef.current) return
    syncedRef.current = s
    setForm(fusionner(objectifs))
  }, [objectifs])

  const g = useMemo(() => computeGlobal(data), [data])
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const save = () => {
    // Les échéances sont des mois ('AAAA-MM') : les passer à toNum les
    // réduirait à 0 et effacerait silencieusement la date saisie.
    // La paie déclarée reçue se règle dans le Conseiller, pas ici : l'envoyer
    // la réduirait à 0 (toNum), ou écraserait une déclaration faite entre-temps.
    const clean = Object.fromEntries(
      Object.entries(form)
        .filter(([k]) => k !== 'paieRecueLe' && k !== 'paieRecueMontant')
        .map(([k, v]) => [k, CLES_ECHEANCE.has(k) ? String(v ?? '') : toNum(v)])
    )
    // Les anciennes cibles par jeton sont soldées ici : leur montant vient
    // d'être repris dans `crypto`, les laisser vivre ferait ressurgir un vieux
    // total le jour où l'utilisateur remet volontairement sa cible à 0.
    saveGoals({ ...clean, cryptoEth: 0, cryptoBtc: 0 })
    toast('Objectifs enregistrés', 'success')
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold">🎯 Objectifs patrimoniaux</h2>
          <p className="text-sm text-gray-500 dark:text-zinc-400">
            Définis tes cibles et suis ta progression
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <Button variant="soft" onClick={openWizard} title="Guide de configuration pas à pas">
            <GraduationCap size={16} /> Guide
          </Button>
          <Button onClick={save}>
            <Save size={16} /> Enregistrer
          </Button>
        </div>
      </div>

      <PageHelp page="objectifs" />

      {TARGETS.map(({ key, label, current, rate, verse }) => {
        const cible = toNum(form[key])
        const actuel = current(g)
        const pct = cible > 0 ? actuel / cible : 0
        const rythme = rate(g, data)
        const echeance = form[cleEcheance(key)] || ''
        const plan = planPourEcheance({ actuel, cible, echeance, rythme })
        return (
          <Card key={key} className="p-4">
            <div className="flex items-baseline justify-between gap-3 mb-2.5">
              <h3 className="text-sm font-semibold">{label}</h3>
              <p className="text-sm font-bold tabular shrink-0">
                {formatEUR(actuel)}
                <span className="text-xs font-medium text-gray-500 dark:text-zinc-400">
                  {' '}· {cible > 0 ? formatPct(pct) : '—'}
                </span>
              </p>
            </div>
            {/* Deux champs empilés, pas côte à côte : un « input type=month »
                affiche un mois écrit en toutes lettres (« janvier 2029 ») et
                se fait tronquer dès qu'on le serre dans une demi-largeur. */}
            <div className="space-y-3">
              <Field label="Cible (€)">
                <NumberInput value={form[key] ?? ''} onChange={(e) => set(key, e.target.value)} />
              </Field>
              {/* Facultatif : sans date, l'app dit quand tu y seras ; avec une
                  date, elle dit combien il faut verser par mois pour y être. */}
              <Field label="Pour quand ?">
                <Input
                  type="month"
                  value={echeance}
                  onChange={(e) => set(cleEcheance(key), e.target.value)}
                />
              </Field>
            </div>
            <div className="mt-3">
              <ProgressBar value={Math.min(1, pct)} />
            </div>
            {verse && <Decomposition actuel={actuel} verse={verse(g)} />}
            {plan ? <Echeance plan={plan} /> : <Projection actuel={actuel} cible={cible} rate={rythme} />}
            <Rapprochement g={g} cle={key} cible={cible} />
          </Card>
        )
      })}

      <Card className="p-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Revenu net mensuel (€)" hint="Ton salaire fixe, impôts déduits">
            <NumberInput value={form.revenuMensuel ?? ''} onChange={(e) => set('revenuMensuel', e.target.value)} />
          </Field>
          {/* Une prime trimestrielle n'est pas un revenu du seul mois où elle
              tombe : saisie à l'année, elle se lisse sur douze mois. Sinon la
              capacité d'épargne sauterait un mois sur trois. Facultatif : un
              salaire fixe seul se laisse tel quel. */}
          <Field label="Primes par an (€)" hint="13e mois, variable, intéressement — laisse vide si tu n'en as pas">
            <NumberInput value={form.primesAnnuelles ?? ''} onChange={(e) => set('primesAnnuelles', e.target.value)} />
          </Field>
        </div>
        <div className="mt-3">
          <Field label="Épargne mensuelle cible (€)">
            <NumberInput value={form.epargneMensuelle ?? ''} onChange={(e) => set('epargneMensuelle', e.target.value)} />
          </Field>
        </div>
        {(() => {
          const { revenu, coutVie, loisirs, capacite } = computeBudget(form)
          const cible = toNum(form.epargneMensuelle)
          return (
            <div className="mt-2 space-y-1 text-xs text-gray-500 dark:text-zinc-400 tabular">
              {/* Le calcul montré en clair : personne ne doit se demander d'où
                  sort un revenu différent de celui qu'il a tapé. */}
              {toNum(form.primesAnnuelles) > 0 && (
                <p>
                  Revenu retenu :{' '}
                  <span className="font-semibold">{formatEUR(toNum(form.revenuMensuel))}</span> de
                  salaire + {formatEUR(toNum(form.primesAnnuelles))} de primes ÷ 12 ={' '}
                  <span className="font-semibold text-gray-700 dark:text-zinc-200">
                    {formatEUR(revenu)}/mois
                  </span>
                  . Le mois où la prime tombe, ton compte est simplement plus garni — le Conseiller
                  le voit tout seul.
                </p>
              )}
              <p>
                Mis de côté (moy. 6 m) :{' '}
                <span className="font-semibold">{formatEUR(g.epargneMoy6m)}</span>
                {revenu > 0 && (
                  <> · soit <span className="font-semibold">{formatPct(g.epargneMoy6m / revenu, { dec: 0 })}</span> de ton revenu</>
                )}
              </p>
              {capacite != null && (
                <p>
                  Capacité théorique (revenu − obligatoire − loisirs) :{' '}
                  <span className="font-semibold">{formatEUR(capacite)}</span>
                  {cible > 0 && capacite > 0 && (
                    <> · ta cible en utilise <span className="font-semibold">{formatPct(cible / capacite, { dec: 0 })}</span></>
                  )}
                </p>
              )}
              {revenu > 0 && coutVie > 0 && (
                <p>
                  Répartition du revenu :{' '}
                  <span className="font-semibold">{formatPct(coutVie / revenu, { dec: 0 })}</span> obligatoire
                  {loisirs > 0 && (
                    <> · <span className="font-semibold">{formatPct(loisirs / revenu, { dec: 0 })}</span> loisirs</>
                  )}
                  {' '}· <span className="font-semibold">{formatPct(Math.max(0, (revenu - coutVie - loisirs) / revenu), { dec: 0 })}</span> disponible
                  <span className="text-gray-500 dark:text-zinc-400"> (repère : 50/30/20)</span>
                </p>
              )}
              {capacite != null && cible > capacite && (
                <p className="text-amber-500 font-semibold">
                  ⚠ Cible au-dessus de ta capacité théorique — revois la cible, le revenu ou les budgets.
                </p>
              )}
              {g.depensesReellesMoy != null && (
                <p>
                  Tu dépenses en vrai <span className="font-semibold">{formatEUR(g.depensesReellesMoy)}</span>
                  /mois (calculé sur tes 3 derniers mois)
                  {g.loisirsReelsMoy != null && (
                    <>
                      {' '}: {formatEUR(coutVie)} d'obligatoire + <b>{formatEUR(g.loisirsReelsMoy)}</b> de
                      variable
                      {loisirs > 0 && (
                        <>
                          {' '}
                          {g.loisirsReelsMoy > loisirs * 1.1 ? (
                            <span className="text-amber-500 font-semibold">
                              (tu avais prévu {formatEUR(loisirs)} de loisirs)
                            </span>
                          ) : (
                            <span className="text-emerald-500">
                              (pour {formatEUR(loisirs)} prévus ✓)
                            </span>
                          )}
                        </>
                      )}
                    </>
                  )}
                  .
                </p>
              )}
            </div>
          )
        })()}
      </Card>

      <Card className="p-4">
        <Field label="Argent de secours (mois)">
          <NumberInput value={form.fondsSecuriteMois ?? ''} onChange={(e) => set('fondsSecuriteMois', e.target.value)} />
        </Field>
        <p className="text-xs text-gray-500 dark:text-zinc-400 mt-2 tabular">
          Couverts : <span className="font-semibold">{g.coutVie > 0 ? formatMois(g.moisCouverts) : '—'}</span>
        </p>
      </Card>

      <Card className="p-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Coût de vie obligatoire (€)" hint="Ce que tu paies même en galère : loyer, charges, courses">
            <NumberInput value={form.coutVieMensuel ?? ''} onChange={(e) => set('coutVieMensuel', e.target.value)} />
          </Field>
          <Field label="Budget loisirs (€)" hint="Ce que tu pourrais couper si besoin : restos, sorties">
            <NumberInput value={form.budgetLoisirs ?? ''} onChange={(e) => set('budgetLoisirs', e.target.value)} />
          </Field>
        </div>
        {/* Le jour de paie fait fondre, jour après jour, ce que le Conseiller
            laisse dormir sur le compte courant. */}
        <div className="grid grid-cols-2 gap-3 mt-3 items-end">
          <Field label="Jour de paie" hint="Le jour du mois où ton salaire tombe">
            <NumberInput
              value={form.jourPaie ?? ''}
              min="1"
              max="31"
              placeholder="1"
              onChange={(e) => set('jourPaie', e.target.value)}
            />
          </Field>
          <p className="text-xs text-gray-500 dark:text-zinc-400 pb-2 tabular">
            {g.joursAvantPaie != null && (
              <>
                Encore <span className="font-semibold">{g.joursAvantPaie} jours</span> à tenir :{' '}
                <span className="font-semibold">{formatEUR(g.budgetJusquaPaie)}</span> à garder sur le
                compte courant (au lieu de {formatEUR(g.budgetDuMois)}).
              </>
            )}
          </p>
        </div>
      </Card>


      <Button onClick={save} className="w-full justify-center">
        <Save size={16} /> Enregistrer les objectifs
      </Button>

    </div>
  )
}
