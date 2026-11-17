// Racine : providers, AuthGate, routing par onglet, code splitting par page
import { Suspense, lazy, useEffect, useState } from 'react'
import ErrorBoundary from './components/ErrorBoundary'
import Login from './components/Login'
import Header from './components/layout/Header'
import BottomNav from './components/layout/BottomNav'
import SetupWizard, { WIZARD_EVENT } from './components/SetupWizard'
import FeatureTour, { FEATURE_TOUR_EVENT } from './components/FeatureTour'
import { onboardingRequis } from './utils/onboarding'
import { PageSkeleton } from './components/ui/Skeleton'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { DataProvider, useData } from './contexts/DataContext'
import { ThemeProvider } from './contexts/ThemeContext'
import { ToastProvider } from './contexts/ToastContext'
import { useAutoSnapshot, useHistory } from './hooks/useHistory'
import { useRecurrentesAuto } from './hooks/useDepenses'
import { usePrices } from './hooks/usePrices'

const Dashboard = lazy(() => import('./pages/Dashboard'))
const Accounts = lazy(() => import('./pages/Accounts'))
const Invest = lazy(() => import('./pages/Invest'))
const History = lazy(() => import('./pages/History'))
const Goals = lazy(() => import('./pages/Goals'))
const Savings = lazy(() => import('./pages/Savings'))
const Depenses = lazy(() => import('./pages/Depenses'))
const Settings = lazy(() => import('./pages/Settings'))
const Trading = lazy(() => import('./pages/Trading'))

const PAGES = {
  dashboard: Dashboard,
  comptes: Accounts,
  invest: Invest,
  depenses: Depenses,
  projets: Savings, // clé d'URL conservée (#projets) — vieux liens et tour des fonctions
  historique: History,
  objectifs: Goals,
  trading: Trading,
  parametres: Settings,
}

// #bourse et #crypto restent des alias de l'onglet Invest (vieux liens,
// tour des fonctions, habitudes) — la page choisit la bonne section
const TAB_ALIASES = { bourse: 'invest', crypto: 'invest' }

// Onglet actif ↔ hash de l'URL (#invest…) : le refresh garde la page
// et le bouton retour (Android/navigateur) navigue au lieu de fermer la PWA.
const tabFromHash = () => {
  const h = window.location.hash.replace('#', '')
  const key = TAB_ALIASES[h] || h
  return PAGES[key] ? key : 'dashboard'
}

function Shell() {
  const [tab, setTab] = useState(tabFromHash)
  const [showGuide, setShowGuide] = useState(false)
  const [showTour, setShowTour] = useState(false)
  const { data, loading } = useData()
  const { hasCurrentMonthSnapshot } = useHistory()
  const prices = usePrices({ auto: true }) // seule instance avec refresh périodique
  useAutoSnapshot() // snapshot auto à la première ouverture d'un nouveau mois
  useRecurrentesAuto() // prélève les dépenses fixes échues (une seule fois par mois)
  const Page = PAGES[tab] || Dashboard

  // Navigation : l'URL est la source de vérité, le state suit le hash
  useEffect(() => {
    const onHash = () => setTab(tabFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  const navigate = (t) => {
    if (!PAGES[TAB_ALIASES[t] || t]) return
    // Le hash garde l'alias (#bourse/#crypto) : la page Invest s'en sert pour
    // présélectionner la bonne section
    window.location.hash = t === 'dashboard' ? '' : t
  }

  // Guide de configuration : ouvrable depuis Objectifs/Paramètres (événement)…
  useEffect(() => {
    const open = () => setShowGuide(true)
    const openTour = () => setShowTour(true)
    window.addEventListener(WIZARD_EVENT, open)
    window.addEventListener(FEATURE_TOUR_EVENT, openTour)
    return () => {
      window.removeEventListener(WIZARD_EVENT, open)
      window.removeEventListener(FEATURE_TOUR_EVENT, openTour)
    }
  }, [])

  // …et ouvert automatiquement tant que l'INDISPENSABLE manque (un compte, le
  // revenu, le coût de la vie) — décidé d'après les données, pas un drapeau
  // local : juste sur tous les appareils, et jamais pour un compte déjà
  // configuré. Une seule fois par session : si on ferme, la checklist de
  // l'accueil prend le relais au lieu de rouvrir la fenêtre en boucle.
  useEffect(() => {
    if (loading || !data || sessionStorage.getItem('pt:guideProposed')) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- proposer le guide est une décision prise d'après les données, une fois par session
    if (onboardingRequis(data)) setShowGuide(true)
    sessionStorage.setItem('pt:guideProposed', '1')
  }, [loading, data])

  return (
    <div className="min-h-screen">
      <Header prices={prices} />
      <main className="max-w-3xl mx-auto px-4 pt-[calc(4.5rem+env(safe-area-inset-top))] pb-24">
        {loading || !data ? ( // !data : erreur de chargement — ne pas rendre les pages sans données
          <PageSkeleton />
        ) : (
          <Suspense fallback={<PageSkeleton />}>
            <Page onNavigate={navigate} />
          </Suspense>
        )}
      </main>
      <BottomNav tab={tab} onChange={navigate} histoBadge={!loading && !hasCurrentMonthSnapshot} />
      {showGuide && !loading && <SetupWizard onClose={() => setShowGuide(false)} />}
      {showTour && <FeatureTour onNavigate={navigate} onClose={() => setShowTour(false)} />}
    </div>
  )
}

function AuthGate() {
  const { user, loading } = useAuth()
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-3xl animate-pulse">💎</div>
      </div>
    )
  }
  if (!user) return <Login />
  return (
    <DataProvider>
      <ThemeProvider>
        <Shell />
      </ThemeProvider>
    </DataProvider>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <AuthGate />
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  )
}
