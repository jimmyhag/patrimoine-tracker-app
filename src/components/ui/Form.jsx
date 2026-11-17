// Primitives de formulaire : Field (label + aide), Input, Select, Button
export function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-gray-500 dark:text-zinc-400 mb-1.5">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-gray-500 dark:text-zinc-400 mt-1">{hint}</span>}
    </label>
  )
}

// text-base sur mobile : sous 16 px, iOS zoome la page au focus d'un champ
const inputClass =
  'w-full px-3 py-2 rounded-xl border border-gray-300 dark:border-white/10 bg-white dark:bg-white/5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50'

export function Input({ type = 'text', ...props }) {
  return <input type={type} inputMode={type === 'number' ? 'decimal' : undefined} className={inputClass} {...props} />
}

// allowNegative : affiche un bouton « ± » pour inverser le signe — indispensable
// sur mobile, où le clavier numérique n'a pas de touche moins (découvert, etc.)
export function NumberInput({ allowNegative = false, ...props }) {
  if (!allowNegative) {
    return <input type="number" inputMode="decimal" step="any" className={inputClass} {...props} />
  }
  const toggleSign = () => {
    const s = String(props.value ?? '')
    if (!s) return
    props.onChange?.({ target: { value: s.startsWith('-') ? s.slice(1) : '-' + s } })
  }
  return (
    <div className="relative">
      <input type="number" inputMode="decimal" step="any" className={`${inputClass} pr-9`} {...props} />
      <button
        type="button"
        onClick={toggleSign}
        tabIndex={-1}
        aria-label="Inverser le signe"
        title="Inverser le signe (solde négatif = découvert)"
        className="absolute right-1.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded-lg text-sm font-bold text-gray-500 dark:text-zinc-400 hover:text-blue-500 hover:bg-blue-500/10"
      >
        ±
      </button>
    </div>
  )
}

export function Select({ children, ...props }) {
  return (
    <select className={inputClass} {...props}>
      {children}
    </select>
  )
}

const variants = {
  primary: 'bg-blue-600 hover:bg-blue-500 text-white',
  danger: 'bg-red-600 hover:bg-red-500 text-white',
  ghost: 'bg-transparent hover:bg-gray-100 dark:hover:bg-white/10 text-gray-600 dark:text-zinc-300',
  soft: 'bg-gray-100 dark:bg-white/10 hover:bg-gray-200 dark:hover:bg-white/15 text-gray-800 dark:text-zinc-100',
}

export function Button({ variant = 'primary', className = '', ...props }) {
  return (
    <button
      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold transition active:scale-[0.97] disabled:opacity-40 disabled:cursor-not-allowed ${variants[variant]} ${className}`}
      {...props}
    />
  )
}
