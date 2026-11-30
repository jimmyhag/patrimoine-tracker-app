// Ce que le robot des cours garde d'une réponse Yahoo, et la forme du fichier
// publié /cours.json. Pur, sans réseau : testé à part (cotation.test.mjs), le
// script fetch-cours.mjs ne fait qu'aller chercher les réponses.

// Cours, devise et heure de cotation d'une réponse « chart » de Yahoo. Un cours
// à 0, absent ou illisible est une réponse cassée : on lève. L'heure vaut null
// quand Yahoo ne la donne pas : ce qui ne fait que VÉRIFIER qu'un titre cote
// (annuaire) ou lire un taux de change n'en a pas besoin.
export function lireCotation(json) {
  const meta = json?.chart?.result?.[0]?.meta
  const price = Number(meta?.regularMarketPrice)
  if (!Number.isFinite(price) || price <= 0) throw new Error('cours introuvable')
  // regularMarketTime : secondes epoch de la dernière cotation
  const t = Number(meta?.regularMarketTime) * 1000
  const at = Number.isFinite(t) && t > 0 ? new Date(t).toISOString() : null
  return { price, currency: meta?.currency || 'EUR', at }
}

// Un cours PUBLIÉ porte l'heure de sa cotation : l'app l'affiche (« cours du
// 27/11 à 17h35 ») et s'en sert pour ne jamais remplacer un cours plus récent.
// Sans elle, le titre n'est pas publié, comme un titre sans cours : on ne
// devine pas une heure, l'app garde alors le dernier cours connu. Une heure
// postérieure à l'instant de la publication est tout aussi fausse, et pire :
// l'app refuserait ensuite tout cours de ce titre coté avant elle.
function cotationPubliable(json, maintenant) {
  const cotation = lireCotation(json)
  if (!cotation.at) throw new Error('heure de cotation introuvable')
  if (Date.parse(cotation.at) > maintenant.getTime()) throw new Error('heure de cotation dans le futur')
  return cotation
}

// Cote chaque ticker pour le publier, par paquets de `parallele` (à la file,
// sept cents cours prendraient des minutes ; tous d'un coup, Yahoo nous
// jetterait). Un ticker dont la réponse ou la cotation échoue est écarté, avec
// sa raison : on ne publie jamais un cours qu'on n'a pas vu, ni une heure
// devinée. `lireJson(ticker)` rend la réponse « chart » de Yahoo ; `maintenant`
// est l'horloge, injectée.
export async function coterPourPublier(tickers, { lireJson, maintenant = () => new Date(), parallele = 8 }) {
  const cours = {}
  const ecartes = {}
  const restant = [...tickers]
  const ouvriers = Array.from({ length: parallele }, async () => {
    while (restant.length) {
      const ticker = restant.shift()
      try {
        cours[ticker] = cotationPubliable(await lireJson(ticker), maintenant())
      } catch (e) {
        ecartes[ticker] = e.message
      }
    }
  })
  await Promise.all(ouvriers)
  return { cours, ecartes }
}

// Le fichier publié : son `at` est l'heure de la PUBLICATION, celle du taux
// USD → EUR relevé au même moment ; chaque cours porte la sienne.
export function fichierCours({ cours, usdEur, publieLe }) {
  return { at: publieLe.toISOString(), usdEur, cours }
}
