// 🧭 « Par où je commence ? » — le plan de démarrage, en trois écrans.
//
// Le reste de l'app suppose qu'on sait déjà quoi faire : elle mesure, suit,
// alerte. Cet écran-ci s'adresse à celui qui n'a rien investi et parfois même
// pas de livret. Il pose deux questions (dans combien de temps ? quel niveau
// de secousses ?), applique des principes connus à SES chiffres, et rend un
// plan exécutable — avec le bouton qui règle l'app en conséquence.
//
// Toute la logique vit dans utils/investmentPlan (pur, testé) : ce fichier ne
// fait que la mettre en scène.
import { useMemo, useState } from 'react'
import { AlertTriangle, ArrowRight, Check, ShieldCheck, Sparkles, TrendingUp } from 'lucide-react'
import Modal from './ui/Modal'
import { Button, Field, NumberInput } from './ui/Form'
import { useData } from '../contexts/DataContext'
import { useToast } from '../contexts/ToastContext'
import { computeGlobal } from '../utils/calculations'
import {
  avancementEnveloppes,
  COEURS,
  construirePlan,
  HORIZONS,
  PARTS_DIRECTES,
  PROFILS,
  reglagesDuPlan,
} from '../utils/investmentPlan'
import { formatEUR, formatPct, toNum } from '../utils/format'
import { setIntent } from './FeatureTour'

// Rendu identique à avant, mais via l'unique formateur de l'app
const pct = (x) => formatPct(x, { court: true })

export default function PlanModal({ onClose, onNavigate = null }) {
  const { data, patch, modifier } = useData()
  const toast = useToast()
  const g = useMemo(() => computeGlobal(data), [data])

  const dejaFait = data?.plan?.profil || null
  const [etape, setEtape] = useState(dejaFait ? 'plan' : 'horizon')
  const [horizon, setHorizon] = useState(data?.plan?.horizon || 12)
  const [profil, setProfil] = useState(dejaFait || 'equilibre')
  const [coeur, setCoeur] = useState(data?.plan?.coeur || 'world')
  // Part de la poche actions confiée à des sociétés en direct. Réglage des
  // profils types : « sur mesure » a son propre champ Actions, en % du
  // patrimoine. null = jamais réglé, on garde ce que dit le profil.
  const [partDirecte, setPartDirecte] = useState(
    data?.plan?.partDirecte == null ? 0 : data.plan.partDirecte
  )
  // Répartition sur mesure, saisie en % (chaînes : le champ doit pouvoir être
  // vidé pendant la frappe sans repasser à zéro sous les doigts)
  const [perso, setPerso] = useState(() => {
    const a = data?.plan?.alloc || PROFILS.perso.alloc
    return {
      epargne: String(Math.round(a.epargne * 100)),
      bourse: String(Math.round(a.bourse * 100)),
      actions: String(Math.round((a.actions || 0) * 100)),
      crypto: String(Math.round(a.crypto * 100)),
    }
  })
  const totalPerso = ['epargne', 'bourse', 'actions', 'crypto'].reduce((s, k) => s + toNum(perso[k]), 0)
  const persoValide = Math.abs(totalPerso - 100) < 0.05
  // Capacité d'épargne : proposée d'après les chiffres de l'app, modifiable —
  // beaucoup savent ce qu'ils peuvent mettre de côté sans avoir rempli Objectifs.
  const resteCalcule = Math.max(
    0,
    toNum(g.revenuMensuel) - toNum(g.coutVie) - toNum(g.budgetLoisirs)
  )
  const [capacite, setCapacite] = useState(
    String(Math.round(toNum(data?.objectifs?.epargneMensuelle) || resteCalcule))
  )

  const aDejaLivret = (g.comptes?.rows || []).some((c) => c.type === 'Épargne')
  // Ce que l'app SAIT déjà, plus ce que l'utilisateur a déclaré. Détenir de la
  // crypto prouve qu'on a une plateforme : le redemander serait lui faire
  // répéter ce qui est sous ses yeux.
  const enveloppesFaites = useMemo(
    () => ({ ...(g.valCrypto > 0 ? { 'crypto-plateforme': true } : {}), ...(data?.enveloppesOuvertes || {}) }),
    [g.valCrypto, data?.enveloppesOuvertes]
  )

  // Déclarer une enveloppe ouverte : écrit tout de suite, même si le plan n'a
  // pas encore été appliqué — c'est une information sur TA situation, pas un
  // réglage du plan.
  // ⚠️ Stocké À PART de `plan`, pas dedans : la présence de `data.plan` est ce
  // qui fait dire à l'accueil « ton plan est fait ». Y écrire une enveloppe
  // cochée faisait disparaître la carte « Par où je commence ? » à quelqu'un
  // qui n'avait encore aucun plan.
  const basculerFaite = (id) => {
    const faites = { ...(data?.enveloppesOuvertes || {}) }
    if (faites[id]) delete faites[id]
    else faites[id] = new Date().toISOString().slice(0, 10)
    patch({ enveloppesOuvertes: faites })
  }

  const plan = useMemo(
    () =>
      construirePlan({
        profil,
        horizon,
        coeur,
        partDirecte,
        allocPerso: {
          epargne: toNum(perso.epargne),
          bourse: toNum(perso.bourse),
          actions: toNum(perso.actions),
          crypto: toNum(perso.crypto),
        },
        revenu: g.revenuMensuel,
        coutVie: g.coutVie,
        loisirs: g.budgetLoisirs,
        capaciteSaisie: capacite === '' ? null : toNum(capacite),
        fondsCibleMontant: g.fondsCibleMontant,
        epargneSecurisee: g.epargneSecurisee,
        faites: enveloppesFaites,
        // Factures ET projets : la ligne s'appelle « déjà promis », et le
        // Conseiller déduit les deux. N'en passer qu'une faisait promettre ici
        // un montant investi que l'autre écran contredisait.
        mensualiteImposee:
          (g.misesDeCote?.mensualiteImposee || 0) + (g.misesDeCote?.budgetAlloue || 0),
        aDejaLivret,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- enveloppesFaites dérive de data, dont g (déjà dans les dépendances) est recalculé
    [profil, horizon, coeur, partDirecte, perso, capacite, g, aDejaLivret]
  )

  const appliquer = () => {
    // La répartition retenue est mémorisée telle quelle : sans elle, rouvrir
    // un plan sur mesure repartirait des pourcentages d'un profil type.
    const planRetenu = {
      profil,
      horizon,
      coeur,
      partDirecte,
      alloc: plan.alloc,
      dateISO: new Date().toISOString().slice(0, 10),
    }
    // Les paramètres portent une liste (sectionsMasquees) : une opération,
    // appliquée aux paramètres du serveur.
    modifier('appliquerPlan', {
      reglages: reglagesDuPlan(plan),
      epargneMensuelle: plan.capacite,
      plan: planRetenu,
    })
    toast('Plan appliqué — ta répartition cible et ton épargne mensuelle sont réglées', 'success')
    onClose()
  }

  const titres = { horizon: 'Ton plan — 1/2', profil: 'Ton plan — 2/2', plan: 'Ton plan de démarrage' }

  return (
    <Modal
      open
      title={titres[etape]}
      onClose={onClose}
      footer={
        etape === 'horizon' ? (
          <>
            <Button variant="ghost" onClick={onClose}>Annuler</Button>
            <Button onClick={() => setEtape('profil')}>Continuer</Button>
          </>
        ) : etape === 'profil' ? (
          <>
            <Button variant="ghost" onClick={() => setEtape('horizon')}>Retour</Button>
            <Button onClick={() => setEtape('plan')} disabled={profil === 'perso' && !persoValide}>
              Voir mon plan
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={() => setEtape('profil')}>Modifier</Button>
            <Button onClick={appliquer} disabled={plan.capacite <= 0}>
              Appliquer ce plan
            </Button>
          </>
        )
      }
    >
      {etape === 'horizon' && <EcranHorizon horizon={horizon} setHorizon={setHorizon} capacite={capacite} setCapacite={setCapacite} reste={resteCalcule} />}
      {etape === 'profil' && (
        <EcranProfil
          profil={profil}
          setProfil={setProfil}
          horizon={horizon}
          coeur={coeur}
          setCoeur={setCoeur}
          partDirecte={partDirecte}
          setPartDirecte={setPartDirecte}
          perso={perso}
          setPerso={setPerso}
          totalPerso={totalPerso}
          persoValide={persoValide}
          alloc={plan.alloc}
        />
      )}
      {etape === 'plan' && (
        <EcranPlan plan={plan} onNavigate={onNavigate} onClose={onClose} onBasculer={basculerFaite} />
      )}
    </Modal>
  )
}

// ---------------------------------------------------------------------------

function EcranHorizon({ horizon, setHorizon, capacite, setCapacite, reste }) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600 dark:text-zinc-300">
        Deux questions suffisent. La première est la plus importante :{' '}
        <b>dans combien de temps auras-tu besoin de cet argent ?</b> C'est elle qui décide de ce
        qu'on peut investir — avant même ton goût du risque.
      </p>
      <div className="space-y-2">
        {HORIZONS.map((h) => (
          <button
            key={h.valeur}
            onClick={() => setHorizon(h.valeur)}
            aria-pressed={horizon === h.valeur}
            className={`w-full text-left px-3 py-2.5 rounded-xl border transition ${
              horizon === h.valeur
                ? 'border-blue-500 bg-blue-500/10'
                : 'border-gray-200 dark:border-white/10 hover:border-blue-500/50'
            }`}
          >
            <span className="block text-sm font-semibold">{h.label}</span>
            <span className="block text-xs text-gray-500 dark:text-zinc-400">{h.detail}</span>
          </button>
        ))}
      </div>
      <Field
        label="Combien peux-tu mettre de côté par mois ?"
        hint={
          reste > 0
            ? `D'après tes chiffres, il te reste ~${Math.round(reste)} € une fois tes dépenses payées. Mets un montant que tu tiendras même un mois moyen.`
            : "Renseigne tes revenus et budgets dans Objectifs pour que l'app le calcule à ta place."
        }
      >
        <NumberInput value={capacite} onChange={(e) => setCapacite(e.target.value)} placeholder="200" />
      </Field>
    </div>
  )
}

const CHAMPS_PERSO = [
  { cle: 'bourse', label: 'ETF & fonds' },
  // 🎯 Actions en direct : une société à la fois, pas un indice. Les trois
  // profils la laissent à zéro ; ici, celui qui sait ce qu'il fait peut
  // l'ouvrir. C'est tout l'objet du « sur mesure ».
  { cle: 'actions', label: 'Actions en direct', aide: 'une société à la fois' },
  { cle: 'crypto', label: 'Crypto' },
  { cle: 'epargne', label: 'Livrets (sécurité)' },
]

function EcranProfil({ profil, setProfil, horizon, coeur, setCoeur, partDirecte, setPartDirecte, perso, setPerso, totalPerso, persoValide, alloc }) {
  const bride = horizon < 5 && profil !== 'perso'
  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600 dark:text-zinc-300">
        Une seule chose compte ici : <b>ce que tu ferais en voyant ton capital baisser.</b> Le
        meilleur profil n'est pas le plus rentable sur le papier, c'est celui qui ne te fera pas
        tout vendre au pire moment. Et si tu sais déjà ce que tu veux, prends{' '}
        <b>Sur mesure</b>.
      </p>
      <div className="space-y-2">
        {Object.values(PROFILS).map((p) => (
          <button
            key={p.key}
            onClick={() => setProfil(p.key)}
            aria-pressed={profil === p.key}
            className={`w-full text-left px-3 py-3 rounded-xl border transition ${
              profil === p.key
                ? 'border-blue-500 bg-blue-500/10'
                : 'border-gray-200 dark:border-white/10 hover:border-blue-500/50'
            }`}
          >
            <span className="block text-sm font-bold">
              {p.emoji} {p.label} — <span className="font-medium text-gray-500 dark:text-zinc-400">{p.resume}</span>
            </span>
            <span className="block text-xs text-gray-500 dark:text-zinc-400 mt-1">{p.detail}</span>
            {p.perteHistorique != null && (
              <span className="block text-xs mt-1.5 text-gray-500 dark:text-zinc-400">
                Pire année déjà vue sur ce type de répartition : <b>−{Math.round(p.perteHistorique * 100)} %</b>
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Répartition libre — visible seulement quand elle sert */}
      {profil === 'perso' && (
        <div className="rounded-xl border border-gray-200 dark:border-white/10 p-3 space-y-2">
          <p className="text-sm font-semibold">Ta répartition (en %)</p>
          <p className="text-xs text-gray-500 dark:text-zinc-400">
            Hors compte courant <b>et hors argent de secours</b> : l'app en calcule le besoin
            d'après tes dépenses, ce sont des montants en euros — il n'y a pas de pourcentage à
            leur donner. Ce que tu mets en « livrets » ici, c'est ce que tu veux garder garanti
            <b> en plus</b> de ton matelas.
          </p>
          {CHAMPS_PERSO.map(({ cle, label, aide }) => (
            <div key={cle} className="flex items-center gap-3">
              <span className="flex-1 text-sm">
                {label}
                {aide && (
                  <span className="block text-[11px] text-gray-500 dark:text-zinc-400">{aide}</span>
                )}
              </span>
              <div className="w-24">
                <NumberInput
                  value={perso[cle]}
                  onChange={(e) => setPerso((p) => ({ ...p, [cle]: e.target.value }))}
                />
              </div>
            </div>
          ))}
          <p
            className={`text-xs font-bold ${
              persoValide ? 'text-emerald-500' : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            Total : {Math.round(totalPerso * 10) / 10} %{' '}
            {persoValide ? '✓' : '— il faut arriver à 100 % pour continuer'}
          </p>
          <p className="text-xs text-gray-500 dark:text-zinc-400">
            L'app n'y touchera pas. Elle gardera l'ordre des étapes (argent de secours, enveloppes, versements
            réguliers) et te signalera ce qui lui paraît risqué — sans rien corriger.
          </p>
        </div>
      )}

      {/* Actions en direct — disponible sur TOUS les profils types, pas
          seulement en sur mesure. Un profil dit combien on expose aux marchés ;
          il ne dit pas qu'on n'a le droit qu'à des fonds. La part se prend SUR
          la poche actions du profil : le niveau de risque choisi juste au-dessus
          reste celui qu'on a choisi. En sur mesure, le champ « Actions en
          direct » joue déjà ce rôle, en % du patrimoine — inutile de doubler. */}
      {profil !== 'perso' && horizon >= 5 && alloc.bourse + (alloc.actions || 0) > 0 && (
        <div className="rounded-xl border border-gray-200 dark:border-white/10 p-3 space-y-2">
          <p className="text-sm font-semibold">Une part en actions en direct ?</p>
          <p className="text-xs text-gray-500 dark:text-zinc-400">
            Des sociétés que tu choisis toi-même, en plus des fonds. Cette part se prend{' '}
            <b>sur ta poche actions</b>, pas en plus : ton exposition aux marchés ne change pas,
            seule sa concentration change.
          </p>
          <div className="grid grid-cols-2 gap-2">
            {PARTS_DIRECTES.map((o) => (
              <button
                key={o.valeur}
                onClick={() => setPartDirecte(o.valeur)}
                aria-pressed={partDirecte === o.valeur}
                className={`text-left px-3 py-2 rounded-lg border transition ${
                  partDirecte === o.valeur
                    ? 'border-blue-500 bg-blue-500/10'
                    : 'border-gray-200 dark:border-white/10 hover:border-blue-500/50'
                }`}
              >
                <span className="block text-sm font-bold">{o.label}</span>
                <span className="block text-[11px] text-gray-500 dark:text-zinc-400">{o.detail}</span>
              </button>
            ))}
          </div>
          {/* Le chiffre qui compte vraiment : ce que ça pèse sur le patrimoine,
              pas sur la poche. C'est celui que l'app suivra ensuite. */}
          <p className="text-xs text-gray-500 dark:text-zinc-400">
            {alloc.actions > 0 ? (
              <>
                Soit <b className="text-blue-500">{pct(alloc.actions)}</b> de tes placements en
                actions choisies, et {pct(alloc.bourse)} en fonds diversifiés.
              </>
            ) : (
              <>Toute ta poche actions — {pct(alloc.bourse)} de tes placements — reste en fonds.</>
            )}
          </p>
        </div>
      )}
      {profil !== 'perso' && horizon < 5 && (
        <p className="text-xs text-gray-500 dark:text-zinc-400">
          ℹ️ Les actions en direct ne sont proposées qu'à partir de 5 ans d'horizon : une société
          seule peut mettre des années à revenir — ou ne jamais revenir.
        </p>
      )}

      {/* Cœur actions : le seul vrai arbitrage du plan, laissé à l'utilisateur */}
      {alloc.bourse > 0 && (
        <div className="rounded-xl border border-gray-200 dark:border-white/10 p-3 space-y-2">
          <p className="text-sm font-semibold">Au cœur de ta poche actions</p>
          {Object.values(COEURS).map((c) => (
            <button
              key={c.cle}
              onClick={() => setCoeur(c.cle)}
              aria-pressed={coeur === c.cle}
              className={`w-full text-left px-3 py-2 rounded-lg border transition ${
                coeur === c.cle
                  ? 'border-blue-500 bg-blue-500/10'
                  : 'border-gray-200 dark:border-white/10 hover:border-blue-500/50'
              }`}
            >
              <span className="block text-sm font-bold">{c.label}</span>
              <span className="block text-xs text-gray-500 dark:text-zinc-400">{c.resume}</span>
              <span className="block text-xs text-gray-500 dark:text-zinc-400 mt-1">{c.pourquoi}</span>
              <span className="block text-xs text-gray-500 dark:text-zinc-400 mt-1">⚖️ {c.nuance}</span>
            </button>
          ))}
          <p className="text-xs text-gray-500 dark:text-zinc-400">
            Les deux se tiennent — c'est un arbitrage, pas un bon et un mauvais choix. En revanche
            <b> tenir les deux à la fois</b> n'ajoute rien : le S&P 500 est déjà l'essentiel du
            World, tu ne ferais que surpondérer les États-Unis sans le décider vraiment.
          </p>
        </div>
      )}

      {profil === 'dynamique' && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/40 p-3 text-xs text-amber-600 dark:text-amber-400 flex gap-2">
          <AlertTriangle size={16} className="shrink-0 mt-0.5" />
          <span>{PROFILS.dynamique.avertissement}</span>
        </div>
      )}
      {bride && (
        <p className="text-xs text-gray-500 dark:text-zinc-400">
          ℹ️ Avec l'horizon que tu as choisi, ton plan restera prudent quoi qu'il arrive : l'argent
          dont tu auras besoin bientôt ne part pas en bourse.
        </p>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------

function EcranPlan({ plan, onNavigate, onClose, onBasculer }) {
  const avancement = avancementEnveloppes(plan.enveloppes)
  const p = PROFILS[plan.profil]
  return (
    <div className="space-y-4">
      {/* Ce qui a été retenu */}
      <div className="rounded-xl bg-gray-50 dark:bg-white/5 p-3 text-sm">
        <p className="font-semibold">
          {p.emoji} {p.label} · horizon {plan.horizon} ans · {formatEUR(plan.capacite)} par mois
        </p>
        <p className="text-xs text-gray-500 dark:text-zinc-400 mt-1">
          Répartition visée : {pct(plan.alloc.bourse)} fonds ·{' '}
          {plan.alloc.actions > 0 && <>{pct(plan.alloc.actions)} actions · </>}
          {pct(plan.alloc.crypto)} crypto ·{' '}
          {pct(plan.alloc.epargne)} livrets — hors la trésorerie que l'app garde sur ton compte
          courant, calculée d'après tes dépenses
        </p>
      </div>

      {plan.avertissements.length > 0 && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/40 p-3 text-xs text-amber-600 dark:text-amber-400 space-y-1.5">
          {plan.avertissements.map((a, i) => (
            <p key={i} className="flex gap-2">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <span>{a}</span>
            </p>
          ))}
        </div>
      )}

      {/* ÉTAPE 1 — le mois type */}
      <Bloc numero="1" titre="Chaque mois, où va ton argent" icone={<TrendingUp size={15} />}>
        <ul className="space-y-1.5">
          <Ligne label="Factures et projets déjà promis" montant={plan.mensuel.misesDeCote} note="tu l'as déjà engagé" />
          <Ligne
            label="Argent de secours (livret)"
            montant={plan.mensuel.matelas}
            note={
              plan.matelas.mois
                ? `pendant ~${plan.matelas.mois} mois, jusqu'à ${formatEUR(plan.matelas.cible)}`
                : 'complet ✓'
            }
            fort
          />
          <Ligne label="Bourse — ETF actions mondiales" montant={plan.mensuel.bourse} />
          {plan.mensuel.actions > 0 && <Ligne label="Actions en direct" montant={plan.mensuel.actions} />}
          <Ligne label="Crypto" montant={plan.mensuel.crypto} />
          <Ligne label="Livrets (au-delà de l'argent de secours)" montant={plan.mensuel.epargne} />
        </ul>
        {plan.matelas.mois > 0 && (
          <p className="text-xs text-gray-500 dark:text-zinc-400 mt-2">
            ⏳ Tu investiras vraiment <b>dans ~{plan.matelas.mois} mois</b>, quand ton argent de secours sera
            plein. Ce n'est pas du temps perdu : c'est ce qui t'évitera de revendre à perte au
            premier imprévu. En attendant, fais l'étape 2 — elle ne coûte rien.
          </p>
        )}
      </Bloc>

      {/* ÉTAPE 2 — enveloppes. Chaque ligne se coche : l'app sait alors où tu
          en es et n'insiste plus sur ce qui est déjà ouvert. */}
      <Bloc numero="2" titre="Les comptes à ouvrir (dans cet ordre)" icone={<ShieldCheck size={15} />}>
        {avancement.total > 0 && (
          <p className="text-xs text-gray-500 dark:text-zinc-400 mb-2">
            {avancement.toutFait ? (
              <span className="text-emerald-500 font-semibold">
                ✅ Tout est ouvert — il ne te reste qu'à verser.
              </span>
            ) : (
              <>
                {avancement.faites} sur {avancement.total} fait{avancement.faites > 1 ? 's' : ''}
                {avancement.prochaine && (
                  <>
                    {' '}· à faire maintenant : <b>{avancement.prochaine.titre}</b>
                  </>
                )}
              </>
            )}
          </p>
        )}
        <ul className="space-y-2">
          {plan.enveloppes.map((env) => (
            <li key={env.id} className={`flex gap-2 ${env.fait ? 'opacity-60' : ''}`}>
              <span
                className={`shrink-0 mt-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded ${
                  env.fait
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : env.urgence === 'now'
                      ? 'bg-blue-500/15 text-blue-500'
                      : 'bg-gray-500/15 text-gray-500 dark:text-zinc-400'
                }`}
              >
                {env.fait ? 'FAIT' : env.urgence === 'now' ? 'MAINTENANT' : env.urgence === 'bientot' ? 'BIENTÔT' : 'PLUS TARD'}
              </span>
              <span className="min-w-0">
                <span className={`block text-sm font-semibold ${env.fait ? 'line-through' : ''}`}>
                  {env.titre}
                </span>
                {!env.fait && (
                  <span className="block text-xs text-gray-500 dark:text-zinc-400">{env.texte}</span>
                )}
                <button
                  type="button"
                  onClick={() => onBasculer(env.id)}
                  className="mt-0.5 text-[11px] font-medium text-blue-500 hover:underline"
                >
                  {env.fait ? '↩︎ Finalement, pas encore' : '✓ Je l’ai déjà'}
                </button>
              </span>
            </li>
          ))}
        </ul>
      </Bloc>

      {/* ÉTAPE 3 — supports */}
      {plan.supports.length > 0 && (
        <Bloc numero="3" titre="Quoi acheter" icone={<Sparkles size={15} />}>
          <ul className="space-y-2">
            {plan.supports.map((s) => (
              <li key={s.cle}>
                <p className="text-sm font-semibold">
                  {s.nom} — <span className="text-blue-500">{pct(s.part)}</span> de tes placements
                </p>
                <p className="text-xs text-gray-500 dark:text-zinc-400">{s.pourquoi}</p>
                {s.nuance && <p className="text-xs text-gray-500 dark:text-zinc-400 mt-0.5">⚖️ {s.nuance}</p>}
                {/* La ligne à taper chez le courtier. L'ISIN plutôt que le nom :
                    les fonds changent de nom (Lyxor → Amundi), pas d'ISIN. */}
                {s.exemples?.length > 0 && (
                  <ul className="mt-1.5 space-y-1">
                    {s.exemples.map((e) => (
                      <li
                        key={e.isin}
                        className="text-xs rounded-lg bg-blue-500/5 border border-blue-500/15 px-2.5 py-1.5"
                      >
                        <span className="font-semibold text-gray-700 dark:text-zinc-200">{e.nom}</span>
                        {e.ticker && <span className="text-gray-500 dark:text-zinc-400"> · {e.ticker}</span>}
                        <span className="block text-gray-500 dark:text-zinc-400 tabular select-all">
                          {e.isin}
                        </span>
                        {e.note && (
                          <span className="block text-gray-500 dark:text-zinc-400 mt-0.5">{e.note}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {s.critere && <p className="text-xs text-gray-500 dark:text-zinc-400 mt-1">👉 {s.critere}</p>}
              </li>
            ))}
          </ul>
          <p className="text-xs text-gray-500 dark:text-zinc-400 mt-2">
            <b>Un seul ETF actions au cœur, pas deux.</b> Le S&P 500 pèse déjà ~70 % du MSCI
            World : tenir les deux ne diversifie rien, ça surpondère les États-Unis.
          </p>
          {onNavigate && (
            <button
              onClick={() => {
                setIntent('ajouter-support')
                onClose()
                onNavigate('invest')
              }}
              className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-blue-500"
            >
              Ajouter ces supports dans l'app <ArrowRight size={13} />
            </button>
          )}
        </Bloc>
      )}

      {/* ÉTAPE 4 — le rythme */}
      <Bloc numero="4" titre="Le rythme qui fait tout le travail" icone={<Check size={15} />}>
        <p className="text-sm">
          Achète <b>le même jour chaque mois</b>, quel que soit le prix. C'est le seul comportement
          qui protège du pire réflexe : acheter quand tout monte, vendre quand tout baisse.
        </p>
        <p className="text-xs text-gray-500 dark:text-zinc-400 mt-1">
          Mets un virement automatique le lendemain de ta paie, et n'ouvre pas l'app tous les jours.
          Un plan qu'on regarde trop est un plan qu'on finit par casser.
        </p>
      </Bloc>

      {/* Projection */}
      {plan.projections.length > 0 && (
        <Bloc numero="" titre={`Où ça peut mener en ${Math.round(plan.anneesInvest)} ans`} icone={null}>
          <ul className="space-y-1 tabular">
            {plan.projections.map((s) => (
              <li key={s.cle} className="flex justify-between text-sm">
                <span className="text-gray-500 dark:text-zinc-400">
                  {s.label} <span className="text-xs">({pct(s.taux)}/an)</span>
                </span>
                <span className="font-semibold">{formatEUR(s.valeur)}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-gray-500 dark:text-zinc-400 mt-2">
            Tu auras versé {formatEUR(plan.projections[0].verse)} de ta poche. Ce sont des{' '}
            <b>hypothèses, pas des promesses</b> : les actions mondiales ont perdu 40 % en 2008 et
            mis cinq ans à revenir. D'où l'argent de secours d'abord.
          </p>
        </Bloc>
      )}

      <p className="text-[11px] text-gray-500 dark:text-zinc-400">
        Ce plan applique des principes connus (argent de secours d'abord, enveloppes fiscales, diversification,
        versements réguliers) à <b>tes</b> chiffres. Ce n'est pas un conseil en investissement
        personnalisé ni une recommandation réglementée — les décisions restent les tiennes.
      </p>
    </div>
  )
}

function Bloc({ numero, titre, icone, children }) {
  return (
    <div className="rounded-xl border border-gray-200 dark:border-white/10 p-3">
      <p className="flex items-center gap-2 text-sm font-bold mb-2">
        {numero && (
          <span className="w-5 h-5 rounded-full bg-blue-500 text-white text-[11px] flex items-center justify-center shrink-0">
            {numero}
          </span>
        )}
        {icone}
        {titre}
      </p>
      {children}
    </div>
  )
}

function Ligne({ label, montant, note, fort = false }) {
  if (!montant) return null
  return (
    <li className="flex justify-between gap-3 text-sm tabular">
      <span className={fort ? 'font-semibold' : ''}>
        {label}
        {note && <span className="block text-xs font-normal text-gray-500 dark:text-zinc-400">{note}</span>}
      </span>
      <span className={`shrink-0 ${fort ? 'font-bold text-blue-500' : 'font-semibold'}`}>
        {formatEUR(montant)}
      </span>
    </li>
  )
}
