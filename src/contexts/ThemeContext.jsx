// Thème clair/sombre — sombre par défaut, persisté dans le document utilisateur.
import { createContext, useContext, useEffect } from 'react'
import { useData } from './DataContext'

const ThemeContext = createContext(null)

function applyTheme(theme) {
  document.documentElement.classList.toggle('dark', theme === 'dark')
  const meta = document.querySelector('meta[name="theme-color"]')
  meta?.setAttribute('content', theme === 'dark' ? '#0a0a0a' : '#14234d')
}

export function ThemeProvider({ children }) {
  const { data, patch } = useData()
  const theme = data?.theme || 'dark'

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  const toggleTheme = () => {
    if (data) patch({ theme: theme === 'dark' ? 'light' : 'dark' })
  }

  return <ThemeContext.Provider value={{ theme, toggleTheme }}>{children}</ThemeContext.Provider>
}

export const useTheme = () => useContext(ThemeContext)
