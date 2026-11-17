// Mode démo LOCAL — développement uniquement : http://localhost:5173/?demo
// Faux utilisateur + données d'exemple servies en mémoire, AUCUN appel Firebase
// (ni Auth ni Firestore). Les modifications restent locales à l'onglet.
// import.meta.env.DEV est remplacé par false au build : inactif en production.
export const isDemoMode = () =>
  import.meta.env.DEV && new URLSearchParams(window.location.search).has('demo')

// ?demo=vide : compte neuf (données par défaut) pour tester le parcours nouvel utilisateur
export const isDemoEmpty = () =>
  isDemoMode() && new URLSearchParams(window.location.search).get('demo') === 'vide'

export const DEMO_USER = { uid: 'demo-local', displayName: 'Démo', email: 'demo@localhost' }

export const DEMO_DATA = {
  comptes: [
    { id: 'c1', nom: 'Compte courant', banque: 'BoursoBank', type: 'Courant', solde: 1240, taux: 0 },
    { id: 'c2', nom: 'Livret A', banque: 'BoursoBank', type: 'Épargne', solde: 8500, taux: 0.024 },
    { id: 'c3', nom: 'LDDS', banque: 'Crédit Agricole', type: 'Épargne', solde: 3200, taux: 0.024 },
  ],
  bourse: {
    ticker: 'ESE.PA',
    cours: 620,
    items: [
      { id: 'b1', date: '2026-01-06', plateforme: 'Trade Republic', montantBrut: 300, prixAchat: 571, fraisPct: 0.001 },
      { id: 'b2', date: '2026-02-05', plateforme: 'Trade Republic', montantBrut: 300, prixAchat: 566, fraisPct: 0.001 },
      { id: 'b3', date: '2026-03-05', plateforme: 'Trade Republic', montantBrut: 300, prixAchat: 588, fraisPct: 0.001 },
      { id: 'b4', date: '2026-04-07', plateforme: 'Trade Republic', montantBrut: 300, prixAchat: 552, fraisPct: 0.001 },
      { id: 'b5', date: '2026-05-05', plateforme: 'Trade Republic', montantBrut: 300, prixAchat: 597, fraisPct: 0.001 },
      { id: 'b6', date: '2026-06-04', plateforme: 'Trade Republic', montantBrut: 300, prixAchat: 604, fraisPct: 0.001 },
      { id: 'b7', date: '2026-07-06', plateforme: 'Trade Republic', montantBrut: 300, prixAchat: 611, fraisPct: 0.001 },
      { id: 'b8', date: '2026-07-20', type: 'vente', plateforme: 'Trade Republic', qte: 0.5, prixVente: 615, fraisPct: 0.001 },
      { id: 'b9', date: '2026-08-05', plateforme: 'Trade Republic', montantBrut: 300, prixAchat: 618, fraisPct: 0.001 },
    ],
  },
  cryptoEth: {
    cours: 3150,
    items: [
      { id: 'e1', date: '2026-02-12', plateforme: 'Coinbase', montantBrut: 100, prixAchat: 2640, fraisPct: 0.0149 },
      { id: 'e2', date: '2026-04-14', plateforme: 'Coinbase', montantBrut: 100, prixAchat: 2890, fraisPct: 0.0149 },
      { id: 'e3', date: '2026-06-10', plateforme: 'Coinbase', montantBrut: 100, prixAchat: 3010, fraisPct: 0.0149 },
      { id: 'e4', date: '2026-07-15', type: 'don', plateforme: 'Coinbase', qte: 0.01 },
    ],
  },
  cryptoBtc: {
    cours: 92500,
    items: [
      { id: 'k1', date: '2026-03-18', plateforme: 'Bitstack', montantBrut: 150, prixAchat: 79400, fraisPct: 0.012 },
      { id: 'k2', date: '2026-05-20', plateforme: 'Bitstack', montantBrut: 150, prixAchat: 86200, fraisPct: 0.012 },
      { id: 'k3', date: '2026-07-08', plateforme: 'Bitstack', montantBrut: 150, prixAchat: 90100, fraisPct: 0.012 },
    ],
  },
  trading: {
    mouvements: [
      { id: 'tm1', date: '2026-06-01', montant: 500, type: 'depot' },
      { id: 'tm2', date: '2026-07-01', montant: 250, type: 'depot' },
    ],
    resultats: [
      { id: 'tr1', date: '2026-06-03', montant: 22 },
      { id: 'tr2', date: '2026-06-05', montant: -14 },
      { id: 'tr3', date: '2026-06-10', montant: 31 },
      { id: 'tr4', date: '2026-06-17', montant: -8 },
      { id: 'tr5', date: '2026-06-24', montant: 45 },
      { id: 'tr6', date: '2026-07-02', montant: -19 },
      { id: 'tr7', date: '2026-07-07', montant: 27 },
    ],
  },
  historique: [
    { id: 'h1', date: '2026-01-31', liquidites: 11000, bourse: 310, crypto: 0, trading: 0 },
    { id: 'h2', date: '2026-02-28', liquidites: 11200, bourse: 640, crypto: 105, trading: 0 },
    { id: 'h3', date: '2026-03-31', liquidites: 11450, bourse: 980, crypto: 275, trading: 0 },
    { id: 'h4', date: '2026-04-30', liquidites: 11750, bourse: 1310, crypto: 395, trading: 0 },
    { id: 'h5', date: '2026-05-31', liquidites: 12050, bourse: 1640, crypto: 585, trading: 0 },
    { id: 'h6', date: '2026-06-30', liquidites: 12350, bourse: 1980, crypto: 720, trading: 0 },
    { id: 'h7', date: '2026-07-31', liquidites: 12650, bourse: 2010, crypto: 905, trading: 0 },
  ],
  investissements: [
    {
      id: 'inv1',
      nom: 'Solana',
      type: 'crypto',
      symbole: 'SOL',
      cours: 160,
      items: [
        { id: 's1', date: '2026-05-22', plateforme: 'Coinbase', montantBrut: 80, prixAchat: 145, fraisPct: 0.0149 },
        { id: 's2', date: '2026-07-18', plateforme: 'Coinbase', montantBrut: 80, prixAchat: 152, fraisPct: 0.0149 },
      ],
    },
  ],
  recurrentes: [
    { id: 'rec1', libelle: 'Loyer', montant: 750, jour: 5, compteId: 'c1', actif: true, dernierApplique: '2026-08' },
    { id: 'rec2', libelle: 'Forfait mobile', montant: 20, jour: 15, compteId: 'c1', actif: true, dernierApplique: '2026-08' },
  ],
  recurrentesAppliquees: [
    { id: 'ra1', recurrenteId: 'rec1', libelle: 'Loyer', montant: 750, compteId: 'c1', date: '2026-06-05' },
    { id: 'ra2', recurrenteId: 'rec2', libelle: 'Forfait mobile', montant: 20, compteId: 'c1', date: '2026-06-15' },
    { id: 'ra3', recurrenteId: 'rec1', libelle: 'Loyer', montant: 750, compteId: 'c1', date: '2026-07-05' },
    { id: 'ra4', recurrenteId: 'rec2', libelle: 'Forfait mobile', montant: 20, compteId: 'c1', date: '2026-07-15' },
    { id: 'ra5', recurrenteId: 'rec1', libelle: 'Loyer', montant: 750, compteId: 'c1', date: '2026-08-05' },
    { id: 'ra6', recurrenteId: 'rec2', libelle: 'Forfait mobile', montant: 20, compteId: 'c1', date: '2026-08-15' },
  ],
  projets: [
    { id: 'pr0', emoji: '🗓️', nom: 'Impôts', montantCible: 900, montantActuel: 300, imposee: true, dateCible: '2026-11' },
    { id: 'pr1', emoji: '✈️', nom: 'Voyage au Japon', montantCible: 3500, montantActuel: 1200, dateCible: '2027-04-01' },
    { id: 'pr2', emoji: '💻', nom: 'MacBook Pro', montantCible: 2200, montantActuel: 0, dateCible: '' },
    { id: 'pr3', emoji: '🚲', nom: 'Vélo électrique', montantCible: 1800, montantActuel: 1800, dateCible: '' },
  ],
  objectifs: {
    patrimoineNet: 30000,
    epargneMensuelle: 500,
    fondsSecuriteMois: 6,
    coutVieMensuel: 1500,
    revenuMensuel: 2400,
    budgetLoisirs: 250,
  },
  // Le Livret A de démo est le livret des projets : la page « De côté » montre
  // des projets remplis par le livret.
  parametres: { livretProjetsId: 'c2' },
  theme: 'dark',
}
