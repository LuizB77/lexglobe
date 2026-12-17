// Editorial notes shown next to an article and attached to it for the AI
// assistant. They sit beside the law text and never change it. Keyed by article
// id. The browser sends only ids: api/claude.js attaches the text from here, so
// a user can't supply a note of their own.
export const ARTICLE_NOTES = {
  clt_73: 'The rotating shift exception in the caput does not apply: STF Súmula 213 says the night premium is owed even in rotating shifts (https://portal.stf.jus.br/jurisprudencia/sumariosumulas.asp?base=30&sumula=4142).',
}

export const noteFor = id => (typeof id === 'string' && Object.hasOwn(ARTICLE_NOTES, id) ? ARTICLE_NOTES[id] : '')
