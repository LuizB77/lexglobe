// Long articles are translated in parts, so no part runs into the length limit
// of a single answer
import { askClaude } from './claude.js'

export const PART_LENGTH = 5000
const AT_ONCE = 3

// Cuts at paragraph breaks. A paragraph too long on its own is cut between
// sentences, or between words if it must be. `join` puts the pieces back.
export function splitText(text, max = PART_LENGTH) {
  const pieces = text.split('\n').flatMap(paragraph => {
    const cut = []
    let rest = paragraph
    while (rest.length > max) {
      const window = rest.slice(0, max + 1)
      const sentence = Math.max(window.lastIndexOf('. '), window.lastIndexOf('; '), window.lastIndexOf(': ')) + 1
      const at = sentence > max / 2 ? sentence : window.lastIndexOf(' ') > 0 ? window.lastIndexOf(' ') : max
      cut.push(rest.slice(0, at))
      rest = rest.slice(at).trimStart()
    }
    cut.push(rest)
    return cut.map((piece, i) => ({ piece, join: i ? ' ' : '\n' }))
  })

  const parts = []
  for (const { piece, join } of pieces) {
    const last = parts.at(-1)
    if (last && last.text.length + 1 + piece.length <= max) last.text += join + piece
    else parts.push({ text: piece, join })
  }
  return parts.filter(part => part.text.trim())
}

// Resolves to the whole translation, or rejects if any part fails
export async function translateArticle(text, lang) {
  const parts = splitText(text)
  const translated = []
  for (let i = 0; i < parts.length; i += AT_ONCE) {
    translated.push(...await Promise.all(
      parts.slice(i, i + AT_ONCE).map(part => askClaude('translate', { lang, text: part.text })),
    ))
  }
  return translated.map((t, i) => (i ? parts[i].join : '') + t).join('')
}
