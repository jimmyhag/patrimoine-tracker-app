// Quelle version de l'app tourne ? Le CI passe le SHA du commit au build
// (VITE_APP_VERSION). Sans ça, un rapport d'échec reçu la semaine prochaine ne
// dirait pas s'il concerne du code déjà corrigé — et on chercherait un bogue
// qui n'existe plus.
const env = import.meta.env || {}

export const APP_VERSION = env.VITE_APP_VERSION || 'dev'
