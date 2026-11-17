// ✂️ Le nom d'un support, raccourci POUR L'AFFICHAGE — fonction PURE, testée.
//
// Les annuaires (Yahoo, Coinbase, le nôtre) donnent le nom légal complet :
// « BNP Paribas Easy S&P 500 hedgé (ESEH) », « Fidelity National Information
// Services », « Coinbase Wrapped Staked ETH ». C'est ce qu'il faut pour
// CHOISIR le bon support dans la recherche — deux fonds MSCI World ne se
// distinguent que par leur émetteur.
//
// Mais une fois le support ajouté, ce pavé se répète partout : la pastille de
// sélection, le titre de section, le libellé du cours. Sur un téléphone, un
// seul nom de 38 caractères pousse tous les autres hors de l'écran.
//
// D'où cette règle : on enlève ce qui n'apprend rien (forme juridique,
// jargon de fonds, parenthèses qui répètent le ticker), et on ne coupe dans
// la matière qu'en dernier recours. Le nom complet n'est jamais perdu : il
// reste stocké, affiché sous la pastille et dans la fiche du support.

// Parenthèses : soit le ticker déjà affiché à côté (« (WPEA) »), soit la part
// de distribution (« (Acc) », « (C) »), soit un article (« (The) »). Jamais
// ce qui permet de reconnaître son placement.
const PARENTHESES = /\s*\([^)]*\)/g

// Jargon de fonds : présent sur tous les ETF, donc distinctif d'aucun. Réservé
// aux ETF lui aussi — « Core Laboratories » est une action, pas un fonds.
const JARGON = /\b(ucits|etf|etc|etn|opcvm|sicav|fcp|fonds|fund|index|core|acc|dist|capitalisant|distribuant)\b/gi

// Formes juridiques, en fin de nom : « Flex Ltd. » est Flex, « RTX Corporation »
// est RTX. Répété tant qu'il en reste (« ... Co. Ltd »).
const FORME_JURIDIQUE =
  /[\s,]+(inc|incorporated|corp|corporation|company|companies|co|ltd|limited|llc|plc|sa|se|nv|ag|spa|sas|kgaa|société européenne)\.?$/i

// Émetteurs : leur nom occupe le début de la ligne sans dire dans QUOI on a
// investi. On ne le retire que si la place manque vraiment (voir plus bas) :
// c'est lui qui sépare deux fonds suivant le même indice.
//
// ⚠️ Uniquement sur les ETF. Ces mots sont aussi des noms d'entreprises cotées :
// « Fidelity National Information Services » devenait « National Information… ».
const EMETTEURS =
  /^(ishares|amundi|lyxor|vanguard|xtrackers|spdr|invesco|wisdomtree|vaneck|hsbc|ubs|franklin|fidelity|jpmorgan|jpm|schwab|state street|global x|first trust|ossiam|l&g|legal & general|bnp paribas easy|bnp paribas|bnpp)\s+/i

// Devise de cotation, en fin de nom (« ... UCITS ETF USD », « ... - EUR »).
// Elle ne dit rien de plus : l'app compte en euros et convertit toute seule.
const DEVISE = /[\s,\-–]+(eur|usd|gbp|chf|jpy|cad|aud)$/i

// Ponctuation orpheline laissée par les retraits (« LVMH Moët Hennessy - »)
const nettoyer = (s) =>
  s
    .replace(/\s+/g, ' ')
    .replace(/[\s,&\-–·]+$/, '')
    .trim()

/**
 * Nom d'affichage d'un support déjà ajouté.
 *
 * @param {string} nom      le nom complet, tel qu'enregistré
 * @param {object} [o]
 * @param {string} [o.type] 'etf' | 'action' | 'crypto' — seuls les ETF subissent
 *                          le nettoyage du jargon de fonds et de l'émetteur
 * @param {number} [o.max]  longueur au-delà de laquelle on coupe (défaut 24,
 *                          la largeur d'une pastille sur un écran de téléphone)
 * @returns {string} le nom court, jamais vide : à défaut de mieux, l'original
 */
export function nomCourt(nom, { type = '', max = 24 } = {}) {
  const complet = nettoyer(String(nom || ''))
  if (!complet) return ''
  const fonds = type === 'etf'

  let court = nettoyer(fonds ? complet.replace(PARENTHESES, '').replace(JARGON, ' ') : complet.replace(PARENTHESES, ''))
  // Formes juridiques et devise peuvent s'empiler (« ... Co. Ltd », « ETF USD ») :
  // on repasse tant que quelque chose tombe, la boucle s'arrête d'elle-même.
  let avant
  do {
    avant = court
    court = nettoyer(nettoyer(court.replace(FORME_JURIDIQUE, '')).replace(DEVISE, ''))
  } while (court !== avant && court)

  // Tout le nom était du jargon (« UCITS ETF ») : on rend l'original plutôt
  // qu'une chaîne vide. Un nom bizarre reste plus utile que pas de nom.
  if (!court) return complet
  if (court.length <= max) return court

  // Encore trop long : l'émetteur part avant l'indice. « BNP Paribas Easy S&P
  // 500 hedgé » devient « S&P 500 hedgé » — c'est l'indice qu'on cherche des
  // yeux, pas la société de gestion. Et mieux vaut perdre l'émetteur en entier
  // qu'une moitié d'indice : « Amundi… » ne désigne rien, « Nasdaq-100 » si.
  if (fonds) {
    const sansEmetteur = nettoyer(court.replace(EMETTEURS, ''))
    if (sansEmetteur) court = sansEmetteur
    if (court.length <= max) return court
  }

  // Dernier recours : on coupe, sur une frontière de mot tant qu'il en reste
  // une. « Fidelity National Information Services » → « Fidelity National… »
  const mots = court.split(' ')
  let coupe = ''
  for (const mot of mots) {
    const essai = coupe ? `${coupe} ${mot}` : mot
    if (essai.length > max) break
    coupe = essai
  }
  return `${nettoyer(coupe) || court.slice(0, max)}…`
}
