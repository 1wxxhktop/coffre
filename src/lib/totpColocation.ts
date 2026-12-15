import type { VaultItem } from './types'

/**
 * P21 : une connexion porte-t-elle à la fois un mot de passe et un secret
 * TOTP ? Détection pure, sans état : l’option qui l’expose est gérée par
 * l’appelant (réglage `passwordTotpColocationAlert`, désactivé par
 * défaut). Un mot de passe ou un secret réduit à des espaces ne compte pas.
 */
export function loginPasswordAndTotpTogether(item: VaultItem): boolean {
  return (
    item.type === 'login' &&
    item.password.trim() !== '' &&
    item.totp.trim() !== ''
  )
}
