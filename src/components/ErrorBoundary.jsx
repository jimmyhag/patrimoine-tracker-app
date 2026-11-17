// Garde-fou global : message d'erreur en français au lieu d'un écran blanc
import { Component } from 'react'

export default class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('ErrorBoundary', error, info)
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center px-6 text-center">
          <div className="text-4xl mb-3">😵</div>
          <h1 className="text-lg font-bold">Une erreur est survenue</h1>
          <p className="text-sm text-gray-500 dark:text-zinc-400 mt-1 max-w-sm">
            Tes données sont en sécurité dans Firebase. Recharge la page pour reprendre.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="mt-5 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold"
          >
            Recharger l'application
          </button>
        </div>
      )
    }
    return this.props.children
  }
}
