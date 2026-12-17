// Editorial notes shown next to an article and sent with it to the AI assistant.
// They sit beside the law text and never change it. Keyed by article id.
export const ARTICLE_NOTES = {
  clt_73: 'The rotating shift exception in the caput does not apply: STF Súmula 213 says the night premium is owed even in rotating shifts (https://portal.stf.jus.br/jurisprudencia/sumariosumulas.asp?base=30&sumula=4142).',
}

// The text the assistant receives: the article followed by its note, if any
export function textWithNote(article) {
  const note = ARTICLE_NOTES[article.id]
  return note ? `${article.text}\n\nNote: ${note}` : article.text
}
