// 💡 Tour des fonctions cachées — le deuxième guide.
//
// Le guide de démarrage (SetupWizard) rend l'app fonctionnelle ; celui-ci
// montre ce qu'on ne découvre qu'en fouillant : relevés bancaires, import CSV,
// reconstitution de l'historique, provisions, débit auto… Chaque carte dit ce
// que ça fait, quand s'en servir, et un bouton EMMÈNE au bon endroit — dire
// « c'est dans Comptes » ne suffit pas, on ouvre l'écran lui-même.
//
// Le « M'y emmener » traverse un chargement de page (les onglets sont en lazy
// loading) : un événement se perdrait. On pose donc une INTENTION en
// sessionStorage, que la page cible consomme à son montage — voir consumeIntent.
import { ArrowRight, Check } from 'lucide-react'
import Modal from './ui/Modal'
import { Button } from './ui/Form'
import { useData } from '../contexts/DataContext'
import { FEATURES, progressionTour } from '../utils/tourFeatures'

export const FEATURE_TOUR_EVENT = 'pt:open-tour'
export const openFeatureTour = () => window.dispatchEvent(new Event(FEATURE_TOUR_EVENT))

// Intention de navigation : « ouvre tel écran en arrivant »
const INTENT_KEY = 'pt:intent'
export const setIntent = (name) => sessionStorage.setItem(INTENT_KEY, name)
export function consumeIntent(name) {
  if (sessionStorage.getItem(INTENT_KEY) !== name) return false
  sessionStorage.removeItem(INTENT_KEY)
  return true
}


export default function FeatureTour({ onNavigate, onClose }) {
  const { data, patch } = useData()
  const etapes = data?.tourEtapes || {}
  const prog = progressionTour(data)

  // ⚠️ Chaque carte se marque UNE PAR UNE, en cliquant « M'y emmener » :
  // en essayer une n'apprend pas les sept autres. Le rappel de l'accueil ne
  // s'éteint que quand toutes ont été essayées — ouvrir puis refermer sans
  // rien faire ne marque rien du tout.
  const aller = (f) => {
    // eslint-disable-next-line react-hooks/purity -- faux positif : `aller` est un gestionnaire de clic, pas un rendu
    if (!etapes[f.id]) patch({ tourEtapes: { ...etapes, [f.id]: Date.now() } })
    if (f.intent) setIntent(f.intent)
    onClose()
    onNavigate?.(f.tab)
  }

  return (
    <Modal
      open
      title="💡 Les fonctions à connaître"
      onClose={onClose}
      footer={<Button variant="ghost" onClick={onClose}>Plus tard</Button>}
    >
      <p className="text-sm text-gray-600 dark:text-zinc-300">
        Essaie chaque carte : le bouton t'emmène au bon endroit. <b>{prog.faits}/{prog.total}</b>{' '}
        essayée{prog.faits > 1 ? 's' : ''}.
      </p>
      <div className="space-y-2.5">
        {FEATURES.map((f) => (
          <div
            key={f.id}
            className={`rounded-xl border p-3 ${etapes[f.id] ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-gray-100 dark:border-white/5'}`}
          >
            <p className="font-semibold text-sm">
              {f.emoji} {f.titre} {etapes[f.id] && <Check size={14} className="inline text-emerald-500" />}
            </p>
            <p className="mt-1 text-[13px] text-gray-600 dark:text-zinc-300 leading-relaxed">{f.texte}</p>
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-[11px] text-gray-500 dark:text-zinc-400">{f.ou}</span>
              <Button variant="soft" onClick={() => aller(f)} className="!px-3 !py-1.5 text-[13px]">
                M'y emmener <ArrowRight size={13} />
              </Button>
            </div>
          </div>
        ))}
      </div>
    </Modal>
  )
}
