// Écran de connexion Google
//
// ⚠️ HORS CONNEXION, CET ÉCRAN EST UNE IMPASSE — et il ne le disait pas. Une
// fois la web app installée, elle s'ouvre sans réseau : le cache sert les
// fichiers, l'écran de connexion apparaît… et le bouton Google ne peut rien
// faire, puisqu'une première connexion exige d'atteindre les serveurs Google.
// L'utilisateur voyait une app vide sans savoir pourquoi.
//
// On le dit donc franchement, plutôt que d'offrir un bouton mort. Et on précise
// ce qui compte vraiment : une fois connecté UNE fois sur cet appareil, l'app
// fonctionne ensuite hors ligne, données comprises.
import { useEffect, useState } from 'react'
import { Copy, Stethoscope, WifiOff } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useEnLigne } from '../hooks/useEnLigne'
import { diagnosticDemarrage, diagnosticTexte } from '../utils/diagnosticDemarrage'

export default function Login() {
  const { login } = useAuth()
  const enLigne = useEnLigne()
  const [error, setError] = useState(null)
  // 🩺 Se retrouver ici alors qu'on s'est déjà connecté sur cet appareil est
  // anormal. Plutôt que de laisser l'utilisateur devant un écran muet — et moi
  // devant des hypothèses — l'app dit ce qu'elle a trouvé au démarrage.
  const [diag, setDiag] = useState(null)
  const [copie, setCopie] = useState(false)
  useEffect(() => {
    const sw = typeof navigator !== 'undefined' && 'serviceWorker' in navigator
      ? !!navigator.serviceWorker.controller
      : false
    // eslint-disable-next-line react-hooks/set-state-in-effect -- le diagnostic lit navigator et localStorage, indisponibles au rendu initial
    setDiag(
      diagnosticDemarrage({
        stockage: typeof localStorage === 'undefined' ? null : localStorage,
        enLigne,
        swActif: sw,
      })
    )
  }, [enLigne])

  const copier = async () => {
    try {
      await navigator.clipboard.writeText(diagnosticTexte(diag || []))
      setCopie(true)
      setTimeout(() => setCopie(false), 2000)
    } catch {
      setCopie(false)
    }
  }

  const onLogin = async () => {
    setError(null)
    try {
      await login()
    } catch (e) {
      if (e.code !== 'auth/popup-closed-by-user') setError('Connexion impossible : ' + e.message)
    }
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 bg-[#0a0a0a] text-white">
      <div className="text-5xl mb-4">💎</div>
      <h1 className="text-2xl font-extrabold">Patrimoine Tracker</h1>
      <p className="text-sm text-zinc-400 mt-1 mb-8">Suivi de patrimoine personnel, privé et synchronisé.</p>
      {!enLigne && (
        <div className="mb-6 max-w-xs rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-center">
          <p className="flex items-center justify-center gap-2 text-sm font-semibold text-amber-500">
            <WifiOff size={16} /> Tu es hors connexion
          </p>
          <p className="mt-1 text-[13px] text-zinc-400">
            La <strong>première</strong> connexion a besoin d'internet — c'est Google qui vérifie ton
            identité, pas l'app. Reconnecte-toi au réseau une fois : ensuite, l'app s'ouvrira avec
            tes données même en avion.
          </p>
        </div>
      )}
      <button
        onClick={onLogin}
        disabled={!enLigne}
        className="flex items-center gap-3 px-6 py-3 rounded-2xl bg-white text-gray-900 font-semibold shadow-lg hover:bg-gray-100 transition disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white"
      >
        <svg width="18" height="18" viewBox="0 0 48 48">
          <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.4 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/>
          <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.4 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
          <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C41.4 34.9 44 30 44 24c0-1.3-.1-2.6-.4-3.9z"/>
        </svg>
        Se connecter avec Google
      </button>
      {error && <p className="text-sm text-red-400 mt-4 max-w-xs text-center">{error}</p>}

      {/* Toujours accessible, jamais encombrant : replié par défaut. */}
      <details className="mt-10 w-full max-w-xs">
        <summary className="cursor-pointer list-none text-center text-[12px] text-zinc-500 hover:text-zinc-300">
          <span className="inline-flex items-center gap-1.5">
            <Stethoscope size={13} /> Tu devrais déjà être connecté ?
          </span>
        </summary>
        <div className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <p className="text-[11px] text-zinc-500 mb-2">
            Ce que l'app a trouvé sur cet appareil au démarrage :
          </p>
          <ul className="space-y-1">
            {(diag || []).map((p, i) => (
              <li key={i} className={`text-[12px] ${p.ok ? 'text-zinc-400' : 'text-amber-400 font-semibold'}`}>
                {p.ok ? '✅' : '❌'} {p.libelle}
              </li>
            ))}
          </ul>
          <button
            onClick={copier}
            className="mt-3 inline-flex items-center gap-1.5 text-[12px] font-semibold text-blue-400 hover:text-blue-300"
          >
            <Copy size={13} /> {copie ? 'Copié' : 'Copier ce diagnostic'}
          </button>
        </div>
      </details>
    </div>
  )
}
