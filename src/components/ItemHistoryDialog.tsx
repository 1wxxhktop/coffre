/**
 * Dialogue d’historique des versions d’un élément (O12, tranche 4) :
 * extraction mécanique du branchement correspondant d’ItemDialog, sans
 * changement visible. Même garde conditionnelle qu’avant (showHistory et
 * current) ; le contenu (liste des versions, restauration, confirmation) est
 * délégué à HistoryDialog, inchangé. Ce composant est rendu par ItemDialog
 * hors du panneau « Plus d’actions » : le Menu se ferme au clic extérieur et
 * au clic sur un menuitem, un dialogue monté dans son sous-arbre serait
 * démonté dès l’ouverture.
 */
import { HistoryDialog } from './HistoryDialog'
import type { VaultItem } from '../lib/types'

interface ItemHistoryDialogProps {
  item: VaultItem | undefined
  open: boolean
  onClose: () => void
  onRestored?: (item: VaultItem) => void
}

export function ItemHistoryDialog({
  item,
  open,
  onClose,
  onRestored,
}: ItemHistoryDialogProps) {
  if (!open || !item) return null
  return <HistoryDialog item={item} onClose={onClose} onRestored={onRestored} />
}
