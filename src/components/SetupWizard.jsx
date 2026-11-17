// Assistant de démarrage : fait faire, dans l'ordre, ce qui rend l'app
// réellement fonctionnelle — puis explique la logique de chaque réglage.
//
// Trois règles :
//   • les étapes INDISPENSABLES (un compte, le revenu, le coût de la vie)
//     verrouillent le bouton Suivant tant qu'elles sont vides : sans elles,
//     tout affiche zéro et le Conseiller se tait ;
//   • chaque « Suivant » ENREGISTRE l'étape franchie — fermer le guide en cours
//     de route ne perd rien, et la checklist de l'accueil sait exactement où on
//     en est (l'avancement est déduit des données, voir utils/onboarding.js) ;
//   • on peut toujours fermer (« Plus tard ») : on n'emprisonne personne, c'est
//     la checklist qui insiste tant que l'indispensable manque.
//
// S'ouvre seul tant que l'indispensable manque (une fois par session), ou via
// le bouton Guide (Objectifs / Paramètres) qui émet WIZARD_EVENT.
import { useEffect, useState, useMemo } from 'react'
import { ArrowLeft, ArrowRight, Check, Plus, Sparkles, Trash2 } from 'lucide-react'
import Modal from './ui/Modal'
import { Button, Field, Input, NumberInput, Select } from './ui/Form'
import { openFeatureTour } from './FeatureTour'
import { useData } from '../contexts/DataContext'
import { useToast } from '../contexts/ToastContext'
import SupportSearch from './invest/SupportSearch'
import { useInvestments } from '../hooks/useInvestments'
import { computeBudget, computeGlobal, monthsToTarget } from '../utils/calculations'
import { ACCOUNT_TYPES, SAVINGS_PRODUCTS } from '../utils/constants'
import { formatEUR, formatPct, monthLabelIn, todayISO, toNum, uuid } from '../utils/format'
import { nomCourt } from '../utils/nomSupport'


export const WIZARD_EVENT = 'pt:open-guide'
// 'pt:wizardSeen' : ancienne clé localStorage, encore posée sur d'anciens appareils — ne pas réutiliser ce nom.
export const openWizard = () => window.dispatchEvent(new Event(WIZARD_EVENT))

const STEPS = ['Bienvenue', 'Tes comptes', 'Tes placements', 'Revenu', 'Budgets', 'Secours', 'Épargne', 'Objectif']

export default function SetupWizard({ onClose }) {
  const { data, patch, modifier } = useData()
  const toast = useToast()
  const g = useMemo(() => computeGlobal(data), [data])
  const objectifs = data?.objectifs || {}
  const comptes = data?.comptes || []
  const [step, setStep] = useState(0)
  const [form, setForm] = useState({
    revenuMensuel: objectifs.revenuMensuel || '',
    coutVieMensuel: objectifs.coutVieMensuel || '',
    budgetLoisirs: objectifs.budgetLoisirs || '',
    fondsSecuriteMois: objectifs.fondsSecuriteMois || 3,
    epargneMensuelle: objectifs.epargneMensuelle || '',
    patrimoineNet: objectifs.patrimoineNet || '',
  })
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  // Mini-formulaire de compte (étape 1) — volontairement réduit à l'essentiel,
  // la page Comptes permet d'affiner (taux, notes…) plus tard.
  const [cpt, setCpt] = useState({ nom: '', type: 'Courant', produit: 'livretA', solde: '' })
  const setC = (k, v) => setCpt((f) => ({ ...f, [k]: v }))
  const ajouterCompte = () => {
    if (!cpt.nom.trim()) return
    const compte = {
      id: uuid(),
      nom: cpt.nom.trim(),
      banque: '',
      type: cpt.type,
      produit: cpt.type === 'Épargne' ? cpt.produit : null,
      taux: 0,
      solde: toNum(cpt.solde),
      notes: '',
    }
    // enregistré immédiatement ; un rejeu ne l'ajoute pas deux fois
    modifier('ajouterCompte', { compte })
    setCpt({ nom: '', type: 'Courant', produit: 'livretA', solde: '' })
  }
  const retirerCompte = (id) => modifier('supprimerCompte', { id })

  // ---- Étape « Tes placements » (facultative) ----
  // Aucun support n'est imposé : l'utilisateur CHERCHE le sien par son nom
  // (« Solana », « Apple », « MSCI World »), exactement comme dans l'onglet
  // Invest. Il ne fournit que deux chiffres lisibles dans son appli — ce qu'il
  // a versé, ce que ça vaut — et l'app reconstitue quantité et prix de revient
  // au cours du jour.
  const { investissements, addInvestment, removeInvestment } = useInvestments()
  const [aPlacements, setAPlacements] = useState(investissements.length > 0 ? true : null)
  const [support, setSupport] = useState(null) // support retenu dans la recherche
  const [plc, setPlc] = useState({ investi: '', valeur: '' })
  const setP = (k, v) => setPlc((f) => ({ ...f, [k]: v }))
  const [erreurAjout, setErreurAjout] = useState(false)
  const [ajoutes, setAjoutes] = useState([]) // ajoutés DANS ce guide (retirables)

  const ajouterPlacement = () => {
    const investi = toNum(plc.investi)
    const valeur = toNum(plc.valeur)
    if (!support || investi <= 0 || valeur <= 0) return
    // Sans cours, impossible de déduire une quantité juste : on préfère le dire
    if (!(support.cours > 0)) {
      setErreurAjout(true)
      return
    }
    const qte = valeur / support.cours
    const id = addInvestment({
      nom: support.nom,
      type: support.type,
      symbole: support.symbole,
      ticker: support.ticker,
      cours: support.cours,
      items: [
        {
          id: uuid(),
          date: todayISO(),
          plateforme: 'Autre',
          montantBrut: investi,
          prixAchat: investi / qte, // prix de revient moyen reconstitué
          fraisPct: 0,
          qte, // quantité exacte : la valeur colle à celle de ton appli
        },
      ],
    })
    // Nom raccourci comme partout ailleurs une fois le support retenu (voir nomSupport)
    setAjoutes((a) => [...a, { id, nom: nomCourt(support.nom, { type: support.type }), valeur }])
    setSupport(null)
    setPlc({ investi: '', valeur: '' })
    setErreurAjout(false)
  }

  const retirerPlacement = (entry) => {
    removeInvestment(entry.id)
    setAjoutes((a) => a.filter((x) => x.id !== entry.id))
  }

  const cible = toNum(form.epargneMensuelle)
  const objPatrimoine = toNum(form.patrimoineNet)

  // Formules partagées avec Objectifs et l'Accueil (calculations.js, testées)
  const { revenu, coutVie, loisirs, mois, capacite, matelasCible } = computeBudget(form)
  const suggestion = capacite > 0 ? Math.max(0, Math.round((capacite * 0.75) / 10) * 10) : null
  const manqueMatelas = matelasCible - g.epargneSecurisee // le matelas vit sur les livrets
  const moisObjectif = monthsToTarget(g.patrimoineNet, objPatrimoine, cible)

  // À l'arrivée sur l'étape Épargne, pré-remplit RÉELLEMENT la suggestion :
  // un placeholder ressemble à une valeur saisie et on repartait avec 0 €/mois
  // sans s'en rendre compte. L'utilisateur peut bien sûr corriger ou vider.
  useEffect(() => {
    if (step === 6 && form.epargneMensuelle === '' && suggestion > 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- pré-remplissage délibéré du formulaire depuis la suggestion (voir ci-dessus)
      set('epargneMensuelle', String(suggestion))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step])

  // ---- Verrouillage : ce qui empêche de passer à l'étape suivante ----
  // (null = rien, sinon le message affiché sous le bouton)
  const blocages = {
    1: comptes.length === 0 ? 'Ajoute au moins un compte — sans lui, tout affichera zéro.' : null,
    3: !(revenu > 0) ? 'Ton revenu est indispensable : c’est la base de tous les calculs.' : null,
    4: !(coutVie > 0) ? 'Le coût de la vie est indispensable : sans lui, pas d’argent de secours ni de budget.' : null,
  }
  const blocage = blocages[step] || null

  // Chaque « Suivant » enregistre l'étape franchie : rien n'est perdu si on
  // ferme, et la checklist de l'accueil reflète l'avancement réel.
  const enregistrerEtape = () => {
    const champs = {
      3: { revenuMensuel: revenu },
      4: { coutVieMensuel: coutVie, budgetLoisirs: loisirs },
      5: { fondsSecuriteMois: mois },
      6: { epargneMensuelle: cible },
    }[step]
    if (champs) patch({ objectifs: { ...objectifs, ...champs } })
  }
  const suivant = () => {
    enregistrerEtape()
    setStep(step + 1)
  }

  const save = () => {
    patch({
      objectifs: {
        ...objectifs,
        revenuMensuel: revenu,
        coutVieMensuel: coutVie,
        budgetLoisirs: loisirs,
        fondsSecuriteMois: mois,
        epargneMensuelle: cible,
        patrimoineNet: objPatrimoine,
      },
    })
    toast('Configuration enregistrée 🎉 — le Conseiller est prêt', 'success')
    onClose()
    // Enchaîner sur le tour des fonctions : c'est le moment où on est curieux
    openFeatureTour()
  }

  const info = 'text-sm text-gray-600 dark:text-zinc-300 leading-relaxed'
  const live = 'text-xs rounded-xl bg-blue-500/10 border border-blue-500/20 px-3 py-2 tabular text-gray-700 dark:text-zinc-200'

  const stepContent = [
    // 0 — Bienvenue
    <div key="s0" className="space-y-3">
      <p className={info}>
        Cette app répond à une question : <b>« que faire de mon argent ce mois-ci ? »</b> Voici
        comment elle raisonne :
      </p>
      <p className="text-sm rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 text-gray-700 dark:text-zinc-200">
        👋 <b>Tu n'y connais rien en placements ?</b> C'est fait pour toi : que des chiffres lus
        dans ton appli bancaire, et rien de décidé à ta place.
      </p>
      <ol className="text-sm space-y-1.5 text-gray-600 dark:text-zinc-300 list-decimal ml-5">
        <li>Ton <b>salaire</b> arrive sur tes <b>comptes</b>.</li>
        <li>Il paie ce qui est <b>obligatoire</b>, puis tes <b>loisirs</b>.</li>
        <li>Ce qui reste va d'abord dans ton <b>argent de secours</b>…</li>
        <li>…puis dans tes <b>placements</b> (bourse, crypto).</li>
        <li>Et petit à petit, tu avances vers ton <b>objectif</b>.</li>
      </ol>
      <p className={info}>
        3 minutes. Tout est enregistré au fur et à mesure : tu peux t'arrêter et reprendre.
      </p>
    </div>,

    // 1 — Comptes (indispensable)
    <div key="s1" className="space-y-3">
      <p className={info}>
        <b>Où est ton argent aujourd'hui ?</b> Ajoute ton compte courant et tes livrets, avec les
        soldes lus dans ton appli bancaire.
      </p>

      {comptes.length > 0 && (
        <div className="rounded-xl border border-gray-100 dark:border-white/5 divide-y divide-gray-100 dark:divide-white/5">
          {comptes.map((c) => (
            <div key={c.id} className="flex items-center gap-2 px-3 py-2">
              <span className="flex-1 min-w-0 truncate text-sm font-medium">
                {c.type === 'Épargne' ? '🔒 ' : '💳 '}
                {c.nom}
              </span>
              <span className="text-sm tabular font-semibold">{formatEUR(c.solde)}</span>
              <button
                onClick={() => retirerCompte(c.id)}
                aria-label={`Retirer ${c.nom}`}
                className="p-1 text-gray-400 hover:text-red-500"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-xl bg-gray-50 dark:bg-white/5 p-3 space-y-2.5">
        <Field label="Nom du compte">
          <Input
            value={cpt.nom}
            onChange={(e) => setC('nom', e.target.value)}
            placeholder={comptes.length ? 'Livret A' : 'Compte courant'}
            autoFocus
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type">
            <Select value={cpt.type} onChange={(e) => setC('type', e.target.value)}>
              {ACCOUNT_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </Select>
          </Field>
          <Field label="Solde aujourd'hui (€)">
            <NumberInput value={cpt.solde} onChange={(e) => setC('solde', e.target.value)} placeholder="0" allowNegative />
          </Field>
        </div>
        {cpt.type === 'Épargne' && (
          <Field label="Quel livret ?" hint="Son taux officiel se règle tout seul">
            <Select value={cpt.produit} onChange={(e) => setC('produit', e.target.value)}>
              {Object.entries(SAVINGS_PRODUCTS).map(([key, p]) => (
                <option key={key} value={key}>{p.label}</option>
              ))}
            </Select>
          </Field>
        )}
        <Button variant="soft" onClick={ajouterCompte} disabled={!cpt.nom.trim()} className="w-full justify-center">
          <Plus size={15} /> Ajouter ce compte
        </Button>
      </div>

      {comptes.length > 0 && (
        <p className={live}>
          {comptes.length} compte{comptes.length > 1 ? 's' : ''} · <b>{formatEUR(g.liquidites)}</b> de
          liquidités. Tu pourras en ajouter d'autres (et affiner les taux) dans l'onglet Comptes.
        </p>
      )}
    </div>,

    // 2 — Placements existants (facultatif)
    <div key="s2" className="space-y-3">
      <p className={info}>
        As-tu <b>déjà de l'argent placé</b> ? PEA, compte-titres, Trade Republic, Coinbase… bref,
        de l'argent dont la valeur <b>monte et descend</b>.
      </p>

      {aPlacements === null && (
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setAPlacements(false)}
            className="px-3 py-3 rounded-xl border border-gray-300 dark:border-white/15 text-sm font-semibold text-gray-600 dark:text-zinc-300 hover:border-blue-500 hover:text-blue-500 transition"
          >
            Non, pas encore
          </button>
          <button
            type="button"
            onClick={() => setAPlacements(true)}
            className="px-3 py-3 rounded-xl border border-gray-300 dark:border-white/15 text-sm font-semibold text-gray-600 dark:text-zinc-300 hover:border-blue-500 hover:text-blue-500 transition"
          >
            Oui, j'en ai déjà
          </button>
        </div>
      )}

      {aPlacements === false && (
        <>
          <p className={live}>
            👍 Parfait, et c'est le cas de la plupart des gens au début. On ne va rien te vendre :
            l'app va d'abord remplir ton <b>argent de secours</b>, et c'est seulement quand il sera
            complet qu'elle te proposera d'investir — avec des montants adaptés à ce que tu gagnes.
          </p>
          <button
            type="button"
            onClick={() => setAPlacements(null)}
            className="text-xs text-gray-500 dark:text-zinc-400 underline underline-offset-2 hover:text-blue-500"
          >
            En fait, j'en ai déjà
          </button>
        </>
      )}

      {aPlacements === true && (
        <>
          <p className="text-xs text-gray-500 dark:text-zinc-400">
            Ouvre ton appli et relève <b>deux chiffres</b> : ce que tu as versé en tout, et ce que
            ça vaut aujourd'hui. Pas besoin de connaître tes quantités ni tes prix d'achat — l'app
            reconstitue tout ça toute seule.
          </p>

          {ajoutes.length > 0 && (
            <div className="rounded-xl border border-gray-100 dark:border-white/5 divide-y divide-gray-100 dark:divide-white/5">
              {ajoutes.map((a) => (
                <div key={a.id} className="flex items-center gap-2 px-3 py-2">
                  <span className="flex-1 min-w-0 truncate text-sm font-medium">{a.nom}</span>
                  <span className="text-sm tabular font-semibold">{formatEUR(a.valeur)}</span>
                  <button
                    onClick={() => retirerPlacement(a)}
                    aria-label={`Retirer ${a.nom}`}
                    className="p-1 text-gray-400 hover:text-red-500"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="rounded-xl bg-gray-50 dark:bg-white/5 p-3 space-y-3">
            <SupportSearch choisi={support} onChoose={setSupport} />
            {support && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Tu as versé en tout (€)">
                    <NumberInput value={plc.investi} onChange={(e) => setP('investi', e.target.value)} placeholder="2000" />
                  </Field>
                  <Field label="Ça vaut aujourd'hui (€)">
                    <NumberInput value={plc.valeur} onChange={(e) => setP('valeur', e.target.value)} placeholder="2350" />
                  </Field>
                </div>
                <Button
                  variant="soft"
                  onClick={ajouterPlacement}
                  disabled={!(toNum(plc.investi) > 0 && toNum(plc.valeur) > 0)}
                  className="w-full justify-center"
                >
                  <Plus size={15} /> Ajouter ce placement
                </Button>
                {erreurAjout && (
                  <p className="text-xs text-amber-600 dark:text-amber-400">
                    ⚠ Sans le cours du jour, impossible de calculer ta quantité. Réessaie dans un
                    moment, ou ajoute ce placement plus tard depuis l'onglet Invest.
                  </p>
                )}
              </>
            )}
          </div>

          <p className="text-xs text-gray-500 dark:text-zinc-400">
            Tu peux en ajouter autant que tu veux, un par un. Et plus tard, l'onglet <b>Invest</b>{' '}
            permettra d'y saisir chaque achat au fur et à mesure (ou de tout importer d'un coup).
          </p>
        </>
      )}
    </div>,

    // 3 — Revenu (indispensable)
    <div key="s3" className="space-y-3">
      <p className={info}>
        Ce que tu reçois par mois, <b>une fois les impôts payés</b>. Si ça varie, mets une moyenne —
        pas besoin d'être exact au centime.
      </p>
      <Field label="Revenu net mensuel (€)">
        <NumberInput value={form.revenuMensuel} onChange={(e) => set('revenuMensuel', e.target.value)} autoFocus />
      </Field>
      <p className="text-xs text-gray-500 dark:text-zinc-400">
        💡 Le plus précis, plus tard : dépose tes <b>relevés bancaires PDF</b> (onglet Comptes,
        bouton Relevé) — l'app mesurera tes vrais chiffres à ta place.
      </p>
      {revenu > 0 && (
        <p className={live}>
          Pour info, mettre de côté 10 % = {formatEUR(revenu * 0.1)}/mois · 20 % ={' '}
          {formatEUR(revenu * 0.2)} · 30 % = {formatEUR(revenu * 0.3)}. On y revient dans 3 écrans.
        </p>
      )}
    </div>,

    // 4 — Budgets (coût de vie indispensable)
    <div key="s4" className="space-y-3">
      <p className={info}>
        <b>Obligatoire</b> : ce que tu paierais même en galère (loyer, charges, courses).{' '}
        <b>Loisirs</b> : ce que tu pourrais couper.
      </p>
      <p className="text-xs text-gray-500 dark:text-zinc-400">
        💡 Presque tout le monde sous-estime ses loisirs. Mieux vaut un chiffre honnête.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Obligatoire (€)">
          <NumberInput value={form.coutVieMensuel} onChange={(e) => set('coutVieMensuel', e.target.value)} autoFocus />
        </Field>
        <Field label="Loisirs (€) — facultatif">
          <NumberInput value={form.budgetLoisirs} onChange={(e) => set('budgetLoisirs', e.target.value)} />
        </Field>
      </div>
      {capacite != null && (
        <p className={live}>
          Il te reste <b>{formatEUR(Math.max(0, capacite))}</b> par mois pour épargner et investir —
          soit {formatPct(Math.max(0, capacite / revenu), { dec: 0 })} de ton revenu.
          <span className="block mt-1 text-gray-500 dark:text-zinc-400">
            ({formatPct(coutVie / revenu, { dec: 0 })} obligatoire
            {loisirs > 0 && <> · {formatPct(loisirs / revenu, { dec: 0 })} loisirs</>} · un repère
            souvent cité : 50 % obligatoire, 30 % loisirs, 20 % épargne)
          </span>
        </p>
      )}
    </div>,

    // 5 — Matelas
    <div key="s5" className="space-y-3">
      <p className={info}>
        De quoi vivre plusieurs mois sans revenu. Il dort sur un <b>livret</b>, jamais investi —
        sans lui, le premier imprévu t'oblige à vendre tes placements au pire moment.
      </p>
      <p className={info}>Combien de mois veux-tu couvrir ?</p>
      <div className="flex gap-2">
        {[
          { m: 3, sub: 'emploi stable' },
          { m: 4, sub: 'entre les deux' },
          { m: 6, sub: 'prudent' },
        ].map(({ m, sub }) => (
          <button
            key={m}
            type="button"
            onClick={() => set('fondsSecuriteMois', m)}
            className={`flex-1 py-2 rounded-xl border transition ${
              mois === m
                ? 'bg-blue-500 text-white border-blue-500'
                : 'border-gray-300 dark:border-white/15 text-gray-600 dark:text-zinc-300'
            }`}
          >
            <span className="block text-sm font-bold">{m} mois</span>
            <span className={`block text-[10px] ${mois === m ? 'text-blue-100' : 'text-gray-500 dark:text-zinc-400'}`}>
              {sub}
            </span>
          </button>
        ))}
      </div>
      {coutVie > 0 && (
        <p className={live}>
          {mois} × {formatEUR(coutVie)} de dépenses obligatoires = un objectif de{' '}
          <b>{formatEUR(matelasCible)}</b>. Tu as {formatEUR(g.epargneSecurisee)} sur tes livrets —{' '}
          {manqueMatelas <= 0 ? (
            <b className="text-emerald-500">c'est déjà couvert ✓</b>
          ) : (
            <>il manque <b>{formatEUR(manqueMatelas)}</b> à mettre sur un livret, avant d'investir.</>
          )}
        </p>
      )}
    </div>,

    // 6 — Épargne
    <div key="s6" className="space-y-3">
      <p className={info}>
        Combien mettre de côté <b>chaque mois</b>. Vise environ <b>75 % de ce qui te reste</b> :
        garder une marge évite de craquer les mois difficiles.
      </p>
      <Field label="Épargne mensuelle cible (€)" hint="Pré-rempli avec la suggestion — mets ton propre chiffre si tu préfères">
        <NumberInput
          value={form.epargneMensuelle}
          onChange={(e) => set('epargneMensuelle', e.target.value)}
          autoFocus
        />
      </Field>
      {suggestion != null && cible <= 0 && (
        <Button variant="soft" onClick={() => set('epargneMensuelle', String(suggestion))}>
          <Sparkles size={15} /> Utiliser la suggestion : {formatEUR(suggestion)}
        </Button>
      )}
      {cible > 0 && revenu > 0 && (
        <p className={live}>
          Tu mettrais de côté <b>{formatPct(cible / revenu, { dec: 0 })}</b> de ton revenu
          {capacite > 0 && <> (soit {formatPct(cible / capacite, { dec: 0 })} de ce qui te reste)</>}.
          {capacite != null && cible > capacite && (
            <b className="text-amber-500"> ⚠ C'est plus que ce que tu as devant toi — tu risques de ne pas tenir.</b>
          )}
        </p>
      )}
    </div>,

    // 7 — Objectif + récap
    <div key="s7" className="space-y-3">
      <p className={info}>
        <b>Quel montant aimerais-tu atteindre ?</b> Aujourd'hui tu as{' '}
        <b>{formatEUR(g.patrimoineNet)}</b>. Mets un chiffre qui te motive, changeable à tout moment.
      </p>
      <Field label="Objectif de patrimoine net (€)">
        <NumberInput value={form.patrimoineNet} onChange={(e) => set('patrimoineNet', e.target.value)} autoFocus />
      </Field>
      {moisObjectif != null && moisObjectif > 0 && (
        <p className={live}>
          En mettant {formatEUR(cible)} de côté chaque mois, tu y serais dans{' '}
          <b>~{Math.ceil(moisObjectif)} mois</b>, vers <b>{monthLabelIn(moisObjectif)}</b>.
          <span className="block mt-1 text-gray-500 dark:text-zinc-400">
            Sans compter les gains de tes placements, qui peuvent accélérer (ou ralentir) les choses.
          </span>
        </p>
      )}
      <div className="rounded-xl bg-gray-50 dark:bg-white/5 px-3 py-2.5 text-xs space-y-1 tabular">
        <p className="font-semibold mb-1">En résumé :</p>
        <p>{comptes.length} compte{comptes.length > 1 ? 's' : ''} · {formatEUR(g.liquidites)} de liquidités</p>
        {g.valeurInvestie > 0 && <p>Placements déclarés : {formatEUR(g.valeurInvestie)}</p>}
        <p>Tu gagnes {formatEUR(revenu)} · tu dépenses {formatEUR(coutVie + loisirs)} ({formatEUR(coutVie)} obligatoire + {formatEUR(loisirs)} loisirs)</p>
        <p>Argent de secours visé : {formatEUR(matelasCible)} ({mois} mois) · tu épargnes {formatEUR(cible)}/mois</p>
        <p>Objectif final : {objPatrimoine > 0 ? formatEUR(objPatrimoine) : '—'}</p>
      </div>
      <p className="text-xs text-gray-500 dark:text-zinc-400">
        C'est tout ! Le <b>Conseiller</b> (page d'accueil) peut maintenant te dire quoi faire de ton
        argent chaque mois — commence par lui. Quand tu voudras aller plus loin : tes{' '}
        <b>relevés bancaires</b> mesurent tes vrais chiffres à ta place, et l'
        <b>import CSV ou PDF</b> rentre tout l'historique de tes achats d'un coup. Le tour de ces fonctions t'attend juste
        après (et reste dans Paramètres).
      </p>
    </div>,
  ]

  return (
    <Modal
      open
      title={`${step + 1}/${STEPS.length} — ${STEPS[step]}`}
      onClose={onClose}
      footer={
        <>
          {step > 0 ? (
            <Button variant="ghost" onClick={() => setStep(step - 1)}>
              <ArrowLeft size={15} /> Retour
            </Button>
          ) : (
            <Button variant="ghost" onClick={onClose}>Plus tard</Button>
          )}
          {step < STEPS.length - 1 ? (
            <Button onClick={suivant} disabled={!!blocage} title={blocage || undefined}>
              Suivant <ArrowRight size={15} />
            </Button>
          ) : (
            <Button onClick={save}>
              <Check size={15} /> Enregistrer
            </Button>
          )}
        </>
      }
    >
      {/* Progression */}
      <div className="flex gap-1.5 mb-4">
        {STEPS.map((_, i) => (
          <span
            key={i}
            className={`h-1.5 flex-1 rounded-full transition ${
              i <= step ? 'bg-blue-500' : 'bg-gray-200 dark:bg-white/10'
            }`}
          />
        ))}
      </div>
      {stepContent[step]}
      {/* Pourquoi le bouton est gris : dit, pas deviné */}
      {blocage && (
        <p className="mt-3 text-[12px] font-medium text-amber-600 dark:text-amber-400">⚠ {blocage}</p>
      )}
    </Modal>
  )
}
