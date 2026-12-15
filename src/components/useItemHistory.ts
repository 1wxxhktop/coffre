/**
 * État d’ouverture de l’historique des versions d’un élément (O12, tranche 4) :
 * extraction mécanique du bloc correspondant d’ItemDialog, sans changement
 * visible. ItemDialog reste l’orchestrateur : il garde le déclencheur dans le
 * menu « Plus d’actions » et applique la restauration au brouillon via
 * onRestored. La liste des versions, la restauration (VaultProvider) et sa
 * confirmation restent dans HistoryDialog.tsx, inchangé.
 */
import { useState } from 'react'

export function useItemHistory() {
  const [showHistory, setShowHistory] = useState(false)

  const openHistory = () => setShowHistory(true)
  const closeHistory = () => setShowHistory(false)

  return { showHistory, openHistory, closeHistory }
}
