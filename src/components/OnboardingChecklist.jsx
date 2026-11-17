// Checklist de démarrage, affichée en tête de l'accueil tant que les tâches
// INDISPENSABLES ne sont pas faites. C'est elle qui « oblige » : on peut fermer
// le guide, mais l'app dit clairement qu'elle n'est pas encore fonctionnelle,
// pourquoi, et ce qu'il reste à faire. L'avancement est déduit des données
// (utils/onboarding.js) : il est donc juste sur tous les appareils, et la carte
// disparaît d'elle-même dès que l'indispensable est là.
import { ArrowRight } from 'lucide-react'
import Card from './ui/Card'
import { Button } from './ui/Form'
import { openWizard } from './SetupWizard'
import { openFeatureTour } from './FeatureTour'
import { useData } from '../contexts/DataContext'
import { progressionOnboarding } from '../utils/onboarding'
import { progressionTour, tourComplet } from '../utils/tourFeatures'

export default function OnboardingChecklist() {
  const { data } = useData()
  const p = progressionOnboarding(data)

  // Indispensable fait, mais des fonctions jamais essayées : rappel court.
  // Il ne s'éteint que quand TOUTES les cartes du tour ont été essayées.
  if (p.complet && !tourComplet(data)) {
    const t = progressionTour(data)
    return (
      <Card className="p-4 border-amber-500/30 bg-amber-500/5">
        <div className="flex items-center justify-between gap-3">
          <p className="font-bold">💡 Fonctions à découvrir</p>
          <span className="shrink-0 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-600 dark:text-amber-400 tabular">
            {t.faits}/{t.total}
          </span>
        </div>
        <Button onClick={openFeatureTour} className="mt-2.5 w-full justify-center">
          {t.faits > 0 ? 'Continuer le tour' : 'Commencer le tour'} <ArrowRight size={15} />
        </Button>
      </Card>
    )
  }

  if (p.complet) return null // tout est fait ⇒ la carte s'efface

  return (
    <Card className="p-4 border-blue-500/30 bg-blue-500/5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-bold">👋 Encore {p.requisTotal - p.requisFaits} étape{p.requisTotal - p.requisFaits > 1 ? 's' : ''} pour démarrer</p>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-zinc-400">
            Sans elles, l'app affiche des zéros et le Conseiller ne peut rien te dire.
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-blue-500/15 px-2.5 py-1 text-xs font-bold text-blue-600 dark:text-blue-300 tabular">
          {p.requisFaits}/{p.requisTotal}
        </span>
      </div>

      <ul className="mt-3 space-y-1.5">
        {p.taches
          .filter((t) => t.requis)
          .map((t) => (
            <li key={t.id} className="flex items-start gap-2 text-sm">
              <span className={t.fait ? 'text-emerald-500' : 'text-gray-500 dark:text-zinc-400'}>
                {t.fait ? '✅' : '○'}
              </span>
              <span className={t.fait ? 'text-gray-500 dark:text-zinc-400 line-through' : ''}>
                <span className="font-medium">{t.titre}</span>
                {!t.fait && (
                  <span className="block text-xs text-gray-500 dark:text-zinc-400">{t.detail}</span>
                )}
              </span>
            </li>
          ))}
      </ul>

      <Button onClick={openWizard} className="mt-3 w-full justify-center">
        Reprendre le guide <ArrowRight size={15} />
      </Button>
    </Card>
  )
}
