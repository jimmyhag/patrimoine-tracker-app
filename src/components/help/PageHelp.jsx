// 💡 Aide contextuelle : ligne repliable « Comprendre cette page », EN HAUT de
// chaque page (voir le commentaire du composant, tout en bas du fichier).
//
// RÈGLE D'ÉCRITURE — une aide qu'on ne lit pas ne sert à rien :
//   • une section = UNE idée, deux ou trois phrases maximum ;
//   • un exemple chiffré seulement quand il fait comprendre en deux secondes ;
//   • toujours traduire le jargon (PRU, PnL, DCA) juste après l'avoir écrit ;
//   • on dit QUOI FAIRE, pas pourquoi l'app est bien faite.
// Si une explication demande un paragraphe, c'est l'écran qu'il faut corriger.
import { useState } from 'react'
import { ChevronDown, ChevronUp, Lightbulb } from 'lucide-react'
import Card from '../ui/Card'
import { openFeatureTour } from '../FeatureTour'

const B = ({ children }) => <span className="font-semibold text-gray-900 dark:text-white">{children}</span>
// Exemple chiffré : mis en avant, c'est ce qui fait comprendre en 2 secondes
const Ex = ({ children }) => (
  <span className="block mt-1 text-[13px] text-gray-500 dark:text-zinc-400">
    <span className="font-semibold">Exemple :</span> {children}
  </span>
)

// Contenu par page : liste de { t: titre, b: explication (JSX) }
const CONTENT = {
  trading: [
    {
      t: 'Comment ça compte',
      b: (
        <>
          Tu poses ta balance de départ, puis tu ajoutes ton <B>résultat réalisé</B> de chaque
          jour. La balance suit : déposé − retiré + résultats.
          <Ex>1 000 € posés, +50 € lundi, −30 € mardi → balance 1 020 €.</Ex>
        </>
      ),
    },
    {
      t: 'Les deux pourcentages',
      b: (
        <>
          Le <B>% du jour</B> se mesure sur la balance du matin. Le <B>% total</B> se mesure sur
          tout l'argent déposé depuis le début — retirer tes gains ne gonfle donc pas ta
          performance.
        </>
      ),
    },
    {
      t: 'Comptée, mais pilotée par toi seul',
      b: (
        <>
          La balance <B>compte dans ton patrimoine net</B> — c'est de l'argent réel, avec sa
          propre ligne sur l'accueil. Mais ni tes cibles ni le Conseiller n'y touchent : cette
          poche n'a pas de pourcentage à respecter, ses règles sont les tiennes.
        </>
      ),
    },
  ],
  dashboard: [
    {
      t: 'Patrimoine net',
      b: (
        <>
          Tout ce que tu possèdes : l'argent sur tes comptes + ce que valent aujourd'hui tes
          placements.
          <Ex>3 000 € de comptes + 5 000 € de bourse + 2 000 € de crypto = 10 000 €.</Ex>
        </>
      ),
    },
    {
      t: 'Disponible / Investi',
      b: (
        <>
          <B>Disponible</B> : utilisable demain matin (comptes + livrets). <B>Investi</B> : ce qui
          travaille, et qui peut baisser. Le « <B>dont promis 🎯</B> » est déjà réservé à une facture
          ou à un projet — ne le compte pas deux fois.
        </>
      ),
    },
    {
      t: 'Par où je commence ? 🧭',
      b: (
        <>
          Si tu n'as <B>jamais rien investi</B>, commence ici. Deux questions, et l'app écrit ton
          plan : quoi ouvrir, dans quel ordre, à quel rythme. Coche « <B>je l'ai déjà</B> » sur ce
          que tu possèdes : l'app passe à l'étape suivante au lieu d'insister.
          <Ex>
            L'ordre compte plus que les pourcentages : l'argent de secours d'abord, sinon le premier
            imprévu t'oblige à vendre au pire moment.
          </Ex>
        </>
      ),
    },
    {
      t: 'Le Conseiller 💡',
      b: (
        <>
          Il répond à « j'ai de l'argent qui dort, j'en fais quoi ? ». Il met de côté ce dont tu as
          besoin, puis te dit où placer le reste — en suivant <B>tes</B> règles, celles d'Objectifs
          et de Réglages.
        </>
      ),
    },
    {
      t: 'Gains / pertes (PnL)',
      b: (
        <>
          Ce que tes placements ont rapporté ou coûté, ventes comprises. Vert = gain, rouge = perte.
        </>
      ),
    },
    {
      t: 'Ta répartition',
      b: (
        <>
          Où est ton argent, et où tu voudrais qu'il soit. L'app compare les deux et te dit quoi
          renforcer — elle ne te dira <B>jamais</B> de vendre : un rééquilibrage se fait avec les
          versements à venir.
          <Ex>
            Tu vises 50 % de bourse et tu es à 35 % → les prochains versements iront vers la bourse.
          </Ex>
        </>
      ),
    },
    {
      t: 'Dépenses du mois 💸',
      b: <>Ce que tu as dépensé depuis le 1er, et ce qu'il te reste jusqu'à la paie.</>,
    },
    {
      t: 'Ton rythme d’épargne',
      b: (
        <>
          De l'argent <B>réellement mis de côté</B>, jamais une hausse des marchés. Il faut deux mois
          enregistrés pour qu'il apparaisse.
          <Ex>
            Ta crypto prend 500 € sans que tu verses rien → tu as épargné <B>0 €</B>.
          </Ex>
        </>
      ),
    },
    {
      t: 'Ton argent de secours',
      b: (
        <>
          De quoi tenir plusieurs mois sans revenu. Il vit sur tes <B>livrets</B> : un compte courant
          se vide en payant les courses, il ne protège de rien.
        </>
      ),
    },
    {
      t: 'Part crypto',
      b: <>Un rappel si la crypto dépasse la limite que tu t'es fixée dans Réglages.</>,
    },
  ],

  comptes: [
    {
      t: 'À quoi sert cette page',
      b: <>Tes comptes et leurs soldes. C'est la base de tout le reste.</>,
    },
    {
      t: 'Courant ou Épargne ?',
      b: (
        <>
          <B>Épargne</B> = un livret. Seuls les livrets comptent comme argent de secours, et leur
          taux officiel s'applique tout seul.
        </>
      ),
    },
    {
      t: 'Le geste du mois : Màj rapide ⚡',
      b: (
        <>
          Recopie tes soldes réels, tout en un écran. Si le total a baissé sans que tu aies noté de
          dépense, l'app en crée une : ton budget reste juste sans rien saisir au quotidien.
        </>
      ),
    },
    {
      t: 'Virement ↔️',
      b: (
        <>
          Déplacer de l'argent entre deux de tes comptes. Ce n'est ni un gain ni une dépense : ton
          patrimoine ne bouge pas.
        </>
      ),
    },
    {
      t: 'Livret « alimenté depuis » 🔗',
      b: (
        <>
          Dis d'où vient l'argent de ton livret. Quand tu changeras son solde, la différence sera
          prise (ou rendue) sur ce compte, automatiquement.
          <Ex>Livret 2 000 € → 2 500 € : 500 € partent de ton compte courant.</Ex>
        </>
      ),
    },
    {
      t: 'Tes relevés 🏦',
      b: (
        <>
          Dépose tes relevés PDF : l'app y lit ce que tu gagnes et ce que tu dépenses vraiment, et
          remplit tes objectifs. <B>Elle ne touche ni tes soldes, ni tes placements.</B> Tout est lu
          sur ton téléphone, rien n'est envoyé — sauf, si tu l'acceptes, la mise en page anonymisée d'un
          relevé <B>refusé</B>, pour que l'app apprenne à le lire.
          <Ex>
            Mets-en 3 ou 4 d'un coup : un relevé va du 21 au 21, il ne couvre aucun mois entier.
          </Ex>
        </>
      ),
    },
    {
      t: 'Si un relevé est refusé',
      b: (
        <>
          L'app ne garde une lecture que si les opérations retombent <B>au centime</B> sur le solde
          imprimé. Sinon elle refuse plutôt que d'avancer un chiffre faux.
        </>
      ),
    },
    {
      t: 'Reconstituer ton historique 🕰',
      b: (
        <>
          Depuis l'analyse des relevés, l'app peut réécrire tes mois passés avec les vrais chiffres,
          en retrouvant le cours de l'époque. Le mois en cours n'est jamais touché.
          <Ex>Fin mai tu avais 12 parts à 28 € → 336 €, pas leur valeur d'aujourd'hui.</Ex>
        </>
      ),
    },
    {
      t: 'Le taux',
      b: (
        <>
          Livret A, LDDS, LEP : le taux officiel est appliqué et mis à jour tout seul. Pour les
          autres comptes, saisis-le.
        </>
      ),
    },
  ],

  invest: [
    {
      t: 'Ajouter un placement',
      b: (
        <>
          Tape son nom — « Solana », « Apple », « MSCI World ». L'app retrouve le symbole et suit le
          cours toute seule.
        </>
      ),
    },
    {
      t: 'Enregistrer un achat',
      b: (
        <>
          Le montant suffit : le prix est déjà rempli au cours du jour. Le compte choisi est débité
          automatiquement.
        </>
      ),
    },
    {
      t: 'Acheter petit à petit (le « DCA »)',
      b: (
        <>
          Acheter la même somme chaque mois plutôt que tout d'un coup. Tu achètes plus de parts quand
          c'est bas, moins quand c'est haut — sans avoir à deviner le bon moment.
        </>
      ),
    },
    {
      t: 'Ton prix moyen (le « PRU »)',
      b: (
        <>
          Ce que t'a coûté en moyenne une unité de ce que tu détiens, frais compris. Au-dessus du
          PRU tu es en gain, en dessous en perte.
        </>
      ),
    },
    {
      t: 'Vendre',
      b: (
        <>
          Choisis « Vente » et indique la quantité. Le gain réalisé se calcule par rapport à ton PRU,
          et l'argent revient sur le compte choisi.
        </>
      ),
    },
    {
      t: 'Les frais',
      b: <>En % ou en euros, comme sur ton relevé de courtier. Ils sont comptés dans le PRU.</>,
    },
    {
      t: 'Les cadeaux 🎁',
      b: (
        <>
          Une quantité reçue sans l'avoir payée (parrainage, récompense). Elle fait baisser ton prix
          moyen — c'est normal, elle ne t'a rien coûté.
        </>
      ),
    },
    {
      t: 'Le cours',
      b: (
        <>
          Mis à jour tout seul. Si aucune source ne répond, l'app garde le dernier prix connu et te
          le dit — elle ne valorise jamais à 0 €.
        </>
      ),
    },
  ],

  misesDeCote: [
    {
      t: 'À quoi sert cette page',
      b: (
        <>
          Noter l'argent <B>déjà promis</B> : une facture qui tombe, un projet en cours. Le
          Conseiller arrête alors de te proposer de l'investir.
        </>
      ),
    },
    {
      t: 'La seule question',
      b: (
        <>
          <B>Cet argent sortira de toute façon</B> (impôts, assurance, voyage réservé) → c'est une
          facture, la date impose la mensualité. <B>C'est un projet, c'est moi qui décide</B> → il
          avance avec une part de ce qui te reste, jamais devant tes placements.
        </>
      ),
    },
    {
      t: 'La date d’un projet',
      b: (
        <>
          Une cible, pas une contrainte : l'app te dit si ton rythme suffit, de combien de mois tu la
          manques, et quel rythme te mettrait à l'heure. Toi seul changes le rythme.
        </>
      ),
    },
    {
      t: 'Combien est réservé',
      b: (
        <>
          Une <B>facture</B> compte pour tout son montant : elle sortira en entier. Un <B>projet</B>{' '}
          ne compte que ce que tu y as déjà mis.
        </>
      ),
    },
    {
      t: 'Un projet à la fois',
      b: (
        <>
          L'argent va au premier projet jusqu'à ce qu'il soit payé, puis au suivant. Les projets datés
          passent d'abord, par date ; les autres suivent dans l'ordre de la liste, que les flèches ↑↓
          changent.
        </>
      ),
    },
    {
      t: '« Déjà mis de côté »',
      b: (
        <>
          Une étiquette, pas un compte à part : l'argent reste sur tes comptes. Le bouton 🐷 note ce
          que tu viens de réserver. Avec un livret des projets, c'est lui qui fait foi : ce qu'il
          porte au-delà du secours et des factures remplit tes projets tout seul. Une facture que
          l'argent libre de tes comptes couvre déjà ne te demande plus rien chaque mois : l'app la
          compte comme mise de côté.
        </>
      ),
    },
    {
      t: '« C’est payé ? » ✅',
      b: (
        <>
          L'app le demande quand le mois d'une facture arrive, ou quand un projet est financé. Tu
          réponds oui, tu choisis le compte : le solde baisse et l'argent cesse d'être réservé.
        </>
      ),
    },
  ],

  depenses: [
    {
      t: 'À quoi sert cette page',
      b: <>Ce que tu as dépensé ce mois-ci, et ce qu'il te reste jusqu'à la paie.</>,
    },
    {
      t: 'Obligatoire ou Loisir ?',
      b: (
        <>
          <B>Obligatoire</B> : ce qui revient tous les mois (loyer, forfait). Tu le déclares une
          fois, il est compté ensuite tout seul. <B>Loisir</B> : tout le reste, noté sur le moment.
        </>
      ),
    },
    {
      t: 'Ton solde reste juste',
      b: (
        <>
          Chaque dépense débite le compte choisi. Et si tu préfères ne rien noter, corrige simplement
          ton solde : l'app en déduit la dépense. Les deux façons donnent le même résultat.
        </>
      ),
    },
    {
      t: 'Ce qui va encore tomber',
      b: (
        <>
          Une échéance à venir est de l'argent <B>engagé</B> : elle est déduite de ce qu'il te reste,
          pas seulement une fois prélevée.
        </>
      ),
    },
  ],

  historique: [
    {
      t: 'La photo du mois 📸',
      b: (
        <>
          Rien à faire : l'app enregistre où tu en es, et remet à jour tant que le mois n'est pas
          fini. Les mois passés sont figés, modifiables à la main. Ta paie arrive avant le 1er ?
          Touche <B>Ma paie est arrivée</B> dans le Conseiller : elle comptera dans le bon mois.
        </>
      ),
    },
    {
      t: 'Δ mois',
      b: <>Ce que tu as gagné ou perdu par rapport au mois précédent.</>,
    },
    {
      t: 'D’où vient ce Δ ?',
      b: (
        <>
          L'app sépare ton <B>effort</B> (l'argent que tu as versé) de l'<B>effet marché</B> (les
          cours qui bougent). Seul le premier dépend de toi.
        </>
      ),
    },
  ],

  objectifs: [
    {
      t: 'Pourquoi remplir cette page',
      b: (
        <>
          Sans ton revenu et ton coût de la vie, l'app ne peut rien calculer : ni ce que tu peux
          placer, ni ton argent de secours.
        </>
      ),
    },
    {
      t: 'Obligatoire / Loisirs',
      b: (
        <>
          <B>Obligatoire</B> : ce que tu paierais même en galère. <B>Loisirs</B> : ce que tu pourrais
          couper. Seul l'obligatoire sert à calculer ton argent de secours.
        </>
      ),
    },
    {
      t: 'Salaire et primes',
      b: (
        <>
          Les primes se saisissent <B>à l'année</B> : l'app les lisse sur douze mois. Une prime
          trimestrielle ne doit pas faire croire à un mois exceptionnel.
        </>
      ),
    },
    {
      t: 'Jour de paie',
      b: (
        <>
          Il sert à calculer ce qu'il te reste à vivre. Ce montant <B>fond au fil du mois</B> : le
          28, il ne reste que quelques jours à tenir.
        </>
      ),
    },
    {
      t: 'Combien de mois de secours ?',
      b: (
        <>
          3 mois si ton emploi est stable, 6 sinon. C'est ton coût de vie obligatoire × ce nombre.
        </>
      ),
    },
    {
      t: 'Mettre une date',
      b: (
        <>
          Une cible datée se traduit en euros par mois — donc en décision. L'app compte le mois en
          cours comme un versement possible.
          <Ex>3 000 € pour mars, avec 8 versements devant toi → 375 €/mois.</Ex>
        </>
      ),
    },
    {
      t: 'Versé par toi / de marché',
      b: (
        <>
          Une cible en valeur peut être atteinte par une hausse des cours, et reperdue la semaine
          suivante. L'app montre donc les deux moitiés séparément.
        </>
      ),
    },
    {
      t: 'Le lien avec Réglages',
      b: (
        <>
          Ici tu vises des <B>euros</B>, dans Réglages des <B>pourcentages</B>. L'app traduit l'un
          dans l'autre et te prévient si les deux se contredisent.
        </>
      ),
    },
  ],

  parametres: [
    {
      t: 'Ta répartition souhaitée',
      b: (
        <>
          Comment tu veux répartir ton argent placé. Le bouton « partir de ma répartition actuelle »
          remplit les cases avec ce que tu as déjà.
        </>
      ),
    },
    {
      t: 'Les alertes',
      b: (
        <>
          Deux seuils : la part de crypto à ne pas dépasser, et l'écart à ta cible qui déclenche une
          suggestion de rééquilibrage.
        </>
      ),
    },
    {
      t: 'Sauvegarder tes données',
      b: (
        <>
          Exporte un fichier à tout moment, et réimporte-le pour tout restaurer. Une remise à zéro
          exporte automatiquement avant d'effacer.
        </>
      ),
    },
  ],
}

export default function PageHelp({ page }) {
  const [open, setOpen] = useState(false)
  const items = CONTENT[page]
  if (!items) return null
  return (
    <div>
      {/* 📍 EN HAUT de la page, pas en bas.
          En pied de page, cette aide n'était trouvée que par qui la cherchait
          déjà — c'est-à-dire par personne : on ne fait pas défiler un écran
          entier pour découvrir qu'il existe une explication. Il fallait donc
          qu'elle se voie à l'arrivée.
          Mais une aide dépliée d'office repousserait le contenu vers le bas à
          chaque visite, et une aide qui ressemble à une alerte inquiéterait.
          D'où cette ligne : une teinte ambrée qui accroche l'œil une seconde,
          la hauteur d'un simple libellé, et rien de plus tant qu'on ne
          l'ouvre pas. */}
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-amber-600 dark:text-amber-400 bg-amber-500/[0.07] border border-amber-500/25 hover:bg-amber-500/[0.12] transition"
        aria-expanded={open}
      >
        <Lightbulb size={14} className="shrink-0" />
        <span className="flex-1 text-left">Comprendre cette page</span>
        {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>

      {open && (
        <Card className="mt-2 p-4 space-y-3.5">
          {items.map(({ t, b }) => (
            <div key={t}>
              <h4 className="text-sm font-semibold mb-0.5">{t}</h4>
              <p className="text-sm text-gray-500 dark:text-zinc-400 leading-relaxed">{b}</p>
            </div>
          ))}
          {/* Le tour des fonctions cachées, joignable depuis chaque page :
              c'est ici qu'on cherche quand on ne trouve pas une fonction. */}
          <button onClick={openFeatureTour} className="text-[13px] font-medium text-blue-500">
            💡 Voir toutes les fonctions à connaître →
          </button>
        </Card>
      )}
    </div>
  )
}
