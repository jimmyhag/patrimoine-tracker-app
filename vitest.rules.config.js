// Config dédiée aux tests de règles Firestore : ils exigent l'émulateur, donc
// ils ne font PAS partie de `npm test` (qui doit rester instantané et hors ligne).
import { defineConfig } from 'vite'

export default defineConfig({
  test: { include: ['firestore.rules.test.js', 'src/services/firestore.emulateur.test.js'], testTimeout: 20000, hookTimeout: 30000 },
})
