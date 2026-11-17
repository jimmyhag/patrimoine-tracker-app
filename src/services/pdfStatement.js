// Extraction du texte d'un PDF **dans le navigateur** — le relevé ne quitte
// jamais le téléphone : aucun envoi vers un serveur, aucune donnée bancaire
// stockée. Seuls les chiffres que tu valides sont enregistrés. (Un document
// REFUSÉ peut, avec l'accord de l'utilisateur, donner lieu à l'envoi de sa
// géométrie anonymisée — services/rapports.js.)
//
// pdf.js est chargé à la demande (≈ 1 Mo) : il n'alourdit pas l'ouverture de
// l'app pour ceux qui n'importent jamais de relevé.
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

let pdfjsPromise = null
function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist/build/pdf.min.mjs').then((mod) => {
      mod.GlobalWorkerOptions.workerSrc = workerUrl
      return mod
    })
  }
  return pdfjsPromise
}

/**
 * Renvoie chaque morceau de texte du PDF avec sa position sur la page, et la
 * carte d'identité du document.
 *
 * Les positions sont indispensables : voir utils/statementParser.js.
 *
 * Le PRODUCTEUR (le logiciel qui a fabriqué le PDF) ne dit rien de
 * l'utilisateur mais tout du GABARIT : deux relevés refusés qui le partagent
 * sont la même panne, à corriger une seule fois. C'est ce qui évite de traiter
 * cinquante rapports comme cinquante bogues.
 *
 * @param {ArrayBuffer} buffer
 * @returns {Promise<{items: Array<{page,x,y,w,str}>, meta: {pages,producteur,createur,versionPdf}}>}
 */
export async function lirePdf(buffer) {
  const pdfjs = await loadPdfjs()
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false }).promise
  const items = []
  let meta = { pages: doc.numPages, producteur: null, createur: null, versionPdf: null }
  try {
    try {
      const { info } = await doc.getMetadata()
      meta = {
        pages: doc.numPages,
        producteur: info?.Producer || null,
        createur: info?.Creator || null,
        versionPdf: info?.PDFFormatVersion || null,
      }
    } catch {
      // Un PDF sans métadonnées se lit très bien : ce n'est pas une erreur.
    }
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p)
      const content = await page.getTextContent()
      for (const it of content.items) {
        if (!it.str || !it.str.trim()) continue
        items.push({ page: p, x: it.transform[4], y: it.transform[5], w: it.width, str: it.str })
      }
      page.cleanup()
    }
  } finally {
    doc.destroy()
  }
  return { items, meta }
}
