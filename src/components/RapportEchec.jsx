// 📮 Ce qui s'affiche quand un document est refusé — et ce qui part pour que
// ce refus serve à quelque chose.
//
// Trois écrans en un, selon l'accord donné une fois pour toutes :
//
//  • jamais demandé  → on pose la question, ici, au moment où elle a un sens :
//                      devant un échec, avec le détail de ce qui part ;
//  • accord donné    → le rapport part tout seul, et on le dit sans en faire
//                      un événement (une ligne grise, pas une alerte) ;
//  • accord refusé   → rien ne part. Le téléchargement manuel reste offert,
//                      pour qui préfère regarder le fichier avant.
//
// Le choix est enregistré dans les paramètres et révocable (Réglages).
import { useEffect, useRef, useState } from 'react'
import { Check, Download, Loader2, Send } from 'lucide-react'
import { useSettings } from '../hooks/useSettings'
import { envoyerRapportSansBruit } from '../services/rapports'
import { downloadFile } from '../utils/dataTransfer'

const EXPLICATION =
  "Il contient la disposition du document (position de chaque texte), les montants et les mots du vocabulaire bancaire. Ton nom, ton adresse, ton IBAN et les noms des commerçants sont remplacés par des X. C'est ce qu'il faut pour reproduire le problème, et ça ne dit ni qui tu es, ni chez qui tu achètes."

export default function RapportEchec({ rapport, fichier = 'rapport.json', explication = EXPLICATION }) {
  const { parametres, saveSettings } = useSettings()
  const accord = parametres?.rapportsAuto
  const [etat, setEtat] = useState(null) // null | 'envoi' | 'envoye' | 'echec'
  // Un envoi et un seul : sans ce garde, le double rendu de React en
  // développement déposerait deux fois le même rapport.
  const envoye = useRef(false)

  useEffect(() => {
    if (accord !== true || !rapport || envoye.current) return
    envoye.current = true
    setEtat('envoi')
    envoyerRapportSansBruit(rapport()).then((ok) => setEtat(ok ? 'envoye' : 'echec'))
  }, [accord, rapport])

  if (!rapport) return null

  const telecharger = () => downloadFile(fichier, JSON.stringify(rapport(), null, 1), 'application/json')

  // 1. La question, posée devant l'échec — le seul moment où elle se comprend.
  if (accord == null) {
    return (
      <div className="mt-2 rounded-lg bg-black/5 dark:bg-white/5 p-2.5 text-gray-700 dark:text-zinc-300">
        <p className="text-[12px] font-semibold">
          Ce refus peut devenir une mise en page de plus que l'app sait lire.
        </p>
        <p className="mt-1 text-[11px] text-gray-500 dark:text-zinc-400">{explication}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            onClick={() => saveSettings({ rapportsAuto: true })}
            className="rounded-lg bg-blue-600 px-2.5 py-1.5 text-[12px] font-semibold text-white hover:bg-blue-500"
          >
            Envoyer, et automatiquement ensuite
          </button>
          <button
            onClick={() => saveSettings({ rapportsAuto: false })}
            className="rounded-lg border border-gray-300 dark:border-white/15 px-2.5 py-1.5 text-[12px] font-semibold"
          >
            Non merci
          </button>
        </div>
      </div>
    )
  }

  // 2. Accord donné : discret. L'utilisateur a un import raté sur les bras,
  //    ce n'est pas le moment de lui parler de nous.
  if (accord === true) {
    return (
      <p className="mt-2 flex items-center gap-1.5 text-[11px] text-gray-500 dark:text-zinc-400">
        {etat === 'envoi' && <Loader2 size={12} className="animate-spin" />}
        {etat === 'envoye' && <Check size={12} className="text-emerald-500" />}
        {etat === 'envoye'
          ? 'Rapport anonyme envoyé — cette mise en page sera prise en charge.'
          : etat === 'echec'
            ? 'Rapport anonyme non envoyé (pas de réseau) — il repartira tout seul.'
            : 'Envoi du rapport anonyme…'}
        <button onClick={telecharger} className="underline">
          voir ce qui part
        </button>
      </p>
    )
  }

  // 3. Refusé : rien ne part, et on n'y revient pas. Le fichier reste
  //    téléchargeable pour qui veut l'envoyer lui-même après l'avoir lu.
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-gray-500 dark:text-zinc-400">
      <button onClick={telecharger} className="inline-flex items-center gap-1.5 font-semibold underline">
        <Download size={13} /> Télécharger un rapport anonyme
      </button>
      <button
        onClick={() => {
          envoye.current = true
          setEtat('envoi')
          envoyerRapportSansBruit(rapport()).then((ok) => setEtat(ok ? 'envoye' : 'echec'))
        }}
        className="inline-flex items-center gap-1.5 font-semibold underline"
      >
        <Send size={13} /> {etat === 'envoye' ? 'Envoyé' : 'Envoyer celui-ci'}
      </button>
    </div>
  )
}
