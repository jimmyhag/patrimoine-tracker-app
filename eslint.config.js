// Configuration ESLint — volontairement resserrée sur ce qui attrape de VRAIS
// défauts, pas sur le style (Prettier s'en charge, et un désaccord de style ne
// casse jamais une app).
import js from '@eslint/js'
import react from 'eslint-plugin-react'
import hooks from 'eslint-plugin-react-hooks'
import globals from 'globals'

export default [
  { ignores: ['dist/**', 'node_modules/**', 'functions/**', 'scripts/**', 'public/sw.js'] },
  js.configs.recommended,
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.node },
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    plugins: { react, 'react-hooks': hooks },
    settings: { react: { version: '18.3' } },
    rules: {
      ...react.configs.flat.recommended.rules,
      ...hooks.configs.recommended.rules,
      // ⚖️ Les règles issues du React Compiler (v6) signalent ici des patterns
      // DÉLIBÉRÉS et documentés : refs mises à jour au rendu pour que les
      // timers pointent la dernière closure (usePrices, useHistory), et
      // synchronisation d'un formulaire depuis les props (Settings, Goals).
      // Les passer en erreur imposerait une refonte des hooks sans bénéfice
      // démontré — ou pire, inviterait à les désactiver en bloc. En
      // avertissement, et `just lint` tourne en `--max-warnings 0` : chaque cas
      // délibéré porte sa dérogation commentée sur place, et tout NOUVEAU cas
      // fait échouer la porte.
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/refs': 'warn',
      'react-hooks/purity': 'warn',
      // Celle-ci mérite un vrai suivi : un composant défini pendant le rendu
      // perd son état à chaque frappe (StatementImportModal).
      'react-hooks/static-components': 'warn',
      // JSX moderne : pas d'import React nécessaire
      'react/react-in-jsx-scope': 'off',
      'react/prop-types': 'off',
      // Apostrophes et accents français dans le JSX : illisible autrement
      'react/no-unescaped-entities': 'off',
      // Le vrai filet : une variable inutilisée est presque toujours un oubli
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-console': ['warn', { allow: ['warn', 'error'] }],
      // Les espaces insécables sont VOULUS dans les chaînes et les regex :
      // c'est le format français (« 1 234,56 € ») et ce que produisent les PDF
      // de banque. Les interdire là reviendrait à casser la lecture des relevés.
      'no-irregular-whitespace': ['error', { skipStrings: true, skipRegExps: true, skipTemplates: true }],
    },
  },
  // 🧱 Frontières entre couches (harness, AGENTS.md « Architecture ») :
  // utils (pur) → services (adaptateurs) → hooks/contexts (état) → components/pages (UI).
  // Une couche n'importe jamais celle du dessus. Mesuré vrai sur tout le code
  // avant d'être exigé ; la règle empêche la régression, elle n'invente rien.
  {
    files: ['src/utils/**/*.{js,jsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{
        group: ['react', 'react-dom', 'react/*', 'firebase', 'firebase/*', '../firebase',
          '../services/*', '../hooks/*', '../contexts/*', '../components/*', '../pages/*'],
        message: 'src/utils est pur : ni React, ni Firebase, ni les autres couches.',
      }] }],
    },
  },
  {
    files: ['src/services/**/*.{js,jsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{
        group: ['react', 'react-dom', 'react/*', '../hooks/*', '../contexts/*', '../components/*', '../pages/*'],
        message: 'src/services : des adaptateurs sans React ni UI.',
      }] }],
    },
  },
  {
    files: ['src/hooks/**/*.{js,jsx}', 'src/contexts/**/*.{js,jsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [{
        group: ['../components/*', '../pages/*'],
        message: 'hooks et contexts ne connaissent pas l’UI.',
      }] }],
    },
  },
  {
    files: ['**/*.test.js'],
    languageOptions: { globals: { ...globals.node } },
    rules: { 'no-console': 'off' },
  },
]
