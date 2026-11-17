// 🩺 L'app est-elle vraiment prête à s'ouvrir sans réseau ?
//
// POURQUOI CE PANNEAU. Sur iPhone, la même app se comporte différemment selon
// qu'on l'ouvre dans Safari ou depuis l'icône de l'écran d'accueil : iOS donne
// à l'app installée son PROPRE stockage. Le service worker enregistré dans
// Safari n'y est donc pas forcément — et sans lui, une ouverture hors réseau
// n'a rien à afficher.
//
// C'est invisible de l'extérieur : en ligne tout marche pareil, puisque le
// réseau répond. La différence n'apparaît qu'en avion, sous la forme d'une
// page blanche — sans barre d'adresse pour dire pourquoi.
//
// Ce panneau montre donc, DEPUIS l'endroit où on l'ouvre, si l'app y est
// installée pour de bon : service worker actif, fichiers en cache, version.
// Ouvert depuis l'icône, il répond à la question ; ouvert dans Safari, il
// permet de comparer.
import { useEffect, useState } from 'react'
import { Copy, HardDriveDownload, RefreshCw } from 'lucide-react'
import Card from './ui/Card'
import { Button } from './ui/Form'
import { APP_VERSION } from '../utils/version'
import { tauxUtilisable } from '../utils/tauxChange'

// 💱 Ce qui sert à valoriser : le fichier de cours publié avec le site.
//
// Une action américaine s'affichait 7,5 % au-dessus du courtier. Deux causes
// possibles — un taux de change périmé, ou un prix publié faux — et rien à
// l'écran pour trancher. J'ai raisonné au lieu de regarder, et j'ai eu tort
// une fois. Ces deux chiffres se lisent donc directement.
async function releverCours() {
  try {
    const res = await fetch('/cours.json', { cache: 'no-cache' })
    if (!res.ok) throw new Error('HTTP ' + res.status)
    const json = await res.json()
    return {
      at: json.at,
      usdEur: json.usdEur,
      tickers: Object.keys(json.cours || {}).length,
      utilisable: !!tauxUtilisable({ publie: { taux: json.usdEur, at: json.at }, maintenant: Date.now() }),
    }
  } catch (e) {
    return { erreur: e.message }
  }
}

async function releverEtat() {
  const sw = 'serviceWorker' in navigator
  const controle = sw ? !!navigator.serviceWorker.controller : false
  let enregistrements = 0
  try {
    enregistrements = sw ? (await navigator.serviceWorker.getRegistrations()).length : 0
  } catch {
    enregistrements = 0
  }
  let caches_ = []
  let fichiers = 0
  try {
    if (window.caches) {
      caches_ = await caches.keys()
      for (const nom of caches_) fichiers += (await (await caches.open(nom)).keys()).length
    }
  } catch {
    /* stockage indisponible */
  }
  return {
    version: APP_VERSION,
    installee: window.matchMedia?.('(display-mode: standalone)')?.matches || navigator.standalone === true,
    sw,
    controle,
    enregistrements,
    caches: caches_,
    fichiers,
  }
}

export default function DiagnosticHorsLigne() {
  const [etat, setEtat] = useState(null)
  const [cours, setCours] = useState(null)
  const [copie, setCopie] = useState(false)
  const relever = () => {
    releverEtat().then(setEtat)
    releverCours().then(setCours)
  }
  useEffect(() => {
    relever()
  }, [])

  if (!etat) return null

  // Prêt = un service worker aux commandes ET des fichiers en cache. L'un sans
  // l'autre ne suffit pas : un worker sans cache n'a rien à servir.
  const pret = etat.controle && etat.fichiers > 0
  const lignes = [
    { ok: true, t: `Version : ${etat.version}` },
    { ok: true, t: etat.installee ? 'Ouverte depuis l’icône (app installée)' : 'Ouverte dans le navigateur' },
    {
      ok: etat.controle,
      t: etat.controle
        ? 'Service worker aux commandes'
        : etat.enregistrements > 0
          ? 'Service worker enregistré mais PAS aux commandes'
          : 'Aucun service worker ici',
    },
    { ok: etat.fichiers > 0, t: `${etat.fichiers} fichier${etat.fichiers > 1 ? 's' : ''} en cache` },
    ...(cours
      ? cours.erreur
        ? [{ ok: false, t: `Cours publiés : illisibles (${cours.erreur})` }]
        : [
            { ok: cours.tickers > 0, t: `${cours.tickers} cours publiés, du ${new Date(cours.at).toLocaleString('fr-FR')}` },
            {
              ok: cours.utilisable,
              t: cours.usdEur
                ? `Taux dollar→euro : ${Number(cours.usdEur).toFixed(4)}${cours.utilisable ? '' : ' (PÉRIMÉ, non utilisé)'}`
                : 'Aucun taux dollar→euro publié — les cours en dollars ne sont pas convertis',
            },
          ]
      : []),
  ]

  const copier = async () => {
    try {
      await navigator.clipboard.writeText(lignes.map((l) => `${l.ok ? '[ok]' : '[!!]'} ${l.t}`).join('\n'))
      setCopie(true)
      setTimeout(() => setCopie(false), 2000)
    } catch {
      setCopie(false)
    }
  }

  return (
    <Card className="p-4 space-y-3">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <HardDriveDownload size={16} /> Ouverture sans réseau
      </div>
      <p className="text-sm text-gray-500 dark:text-zinc-400">
        {pret
          ? 'Cette app est prête à s’ouvrir sans connexion, ici.'
          : 'Cette app n’est PAS prête à s’ouvrir sans connexion ici. Ouvre-la une fois connectée, puis reviens voir.'}
      </p>
      <ul className="space-y-1">
        {lignes.map((l, i) => (
          <li key={i} className={`text-[13px] ${l.ok ? 'text-gray-500 dark:text-zinc-400' : 'text-amber-500 font-semibold'}`}>
            {l.ok ? '✅' : '❌'} {l.t}
          </li>
        ))}
      </ul>
      {/* ⚠️ iOS donne un stockage SÉPARÉ à l'app installée : le résultat peut
          différer entre Safari et l'icône, et c'est précisément l'information
          qu'on cherche. */}
      <p className="text-[11px] text-gray-500 dark:text-zinc-400">
        Sur iPhone, l’app installée a son propre stockage : ce diagnostic peut différer entre Safari
        et l’icône de l’écran d’accueil.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="soft" onClick={relever}>
          <RefreshCw size={15} /> Actualiser
        </Button>
        <Button variant="soft" onClick={copier}>
          <Copy size={15} /> {copie ? 'Copié' : 'Copier'}
        </Button>
      </div>
    </Card>
  )
}
