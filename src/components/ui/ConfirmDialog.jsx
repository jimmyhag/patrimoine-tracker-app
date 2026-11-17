// Confirmation simple, ou renforcée par saisie d'un mot (suppressions dangereuses)
import { useState } from 'react'
import Modal from './Modal'
import { Button } from './Form'

export default function ConfirmDialog({
  open,
  title = 'Confirmer',
  message,
  confirmLabel = 'Confirmer',
  confirmWord = null,
  danger = true,
  onConfirm,
  onClose,
}) {
  const [word, setWord] = useState('')
  const blocked = confirmWord && word.trim().toUpperCase() !== confirmWord.toUpperCase()

  const close = () => {
    setWord('')
    onClose()
  }

  return (
    <Modal
      open={open}
      title={title}
      onClose={close}
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Annuler
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            disabled={blocked}
            onClick={() => {
              onConfirm()
              close()
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-sm text-gray-600 dark:text-zinc-300">{message}</p>
      {confirmWord && (
        <div>
          <p className="text-xs text-gray-500 dark:text-zinc-400 mb-2">
            Tape <span className="font-bold">{confirmWord}</span> pour confirmer :
          </p>
          <input
            value={word}
            onChange={(e) => setWord(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-gray-300 dark:border-white/10 bg-transparent text-sm"
            placeholder={confirmWord}
            autoFocus
          />
        </div>
      )}
    </Modal>
  )
}
