export const COUNTRY_ACCENTS = {
  BR: '#009B3A',
  PT: '#C8102E',
  ES: '#F1BF00',
  US: '#3C6EB4',
}

// '#RRGGBB' + alpha -> 'rgba(r,g,b,a)'
export function withAlpha(hex, alpha) {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`
}
