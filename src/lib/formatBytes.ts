/** Taille lisible en octets (o, Ko, Mo), utilisée par la fiche et les pièces jointes. */
export function formatBytes(value: number): string {
  if (value < 1024) return `${value} o`
  if (value < 1024 * 1024) return `${Math.round(value / 1024)} Ko`
  return `${(value / (1024 * 1024)).toFixed(1)} Mo`
}
