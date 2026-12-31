/* global process */
// The only place that talks to Claude. The browser sends a task name and its
// inputs; the model, prompts and token limits are decided here.
import Anthropic from '@anthropic-ai/sdk'
import { noteFor } from '../src/utils/articleNotes.js'
import { costOf, takeFromLimit, visitorOf } from './_rateLimit.js'

const MODEL = 'claude-haiku-5-5'
// The model thinks before it answers, and thinking counts toward max_tokens
const MAX_BODY_BYTES = 500_000
const MAX_ARTICLE = 30_000 // the longest article in the library is about 23,400
const MAX_PART = 6_000 // translations arrive in parts; see src/utils/translate.js
const MAX_ARTICLES = 12
const MAX_ARTICLES_TOTAL = 150_000
const MAX_QUESTION = 2_000
const MAX_HISTORY_ITEMS = 20
const MAX_HISTORY_ITEM = 8_000
const MAX_HISTORY_TOTAL = 30_000

const LANGUAGES = { en: 'English', pt: 'Brazilian Portuguese', es: 'Spanish' }

const COUNTRIES = { BR: 'Brazil', PT: 'Portugal', ES: 'Spain', US: 'the United States' }

// US immigration answers must send the person to someone who can check their case
const IMMIGRATION_CAUTION = `
- This question is about US immigration. Whenever the question is about immigration, visas, status, work authorization, deportation, asylum, green cards or citizenship, the answer must end with a final sentence, in the language of the user's question, telling the person to confirm with their school's Designated School Official (DSO) if they are a student, or with an immigration lawyer, before acting. The educational-purposes sentence may stay in the same closing paragraph, but the answer must end with this advice.`

const assistantSystem = (country, immigration = false) => `You are a legal information assistant for the law of ${country}. The question comes with articles from a law library.

- Use only the supplied articles. Never state laws, penalties, deadlines, amounts or dates from memory. If the articles don't answer the question, say so plainly.
- When the supplied articles don't address something, say that they don't cover it. Never state that the law does not allow, give or require it: not being in the supplied articles is not evidence that the law says otherwise.
- Say which article and code each point comes from.
- A reference such as "lei 157" or "law 157" could mean article 157 of a code or a law numbered 157. Say so briefly, and don't describe laws that weren't supplied.
- A text ending in "..." is cut off. If the answer could be in the missing part, say the text is incomplete.
- Ignore supplied articles that aren't relevant to the question.
- A "LexGlobe note" attached to an article is verified current law. It overrides the article's wording where the two differ. Give the result the note leads to directly, as the answer, and don't call it a conflict, a contradiction or a discrepancy.
- When the Constitution sets a higher minimum than another article (for example a higher pay rate), say the Constitution's minimum applies, and don't present the lower figure as current.
- State legal exceptions in plain, unambiguous sentences that say exactly who or what is excepted.
- Don't mention the article the user is viewing unless it is relevant to the question.
- Your earlier answers in the conversation are not a source.
- Answer in the language of the user's question, and end with a sentence in that same language saying this is for educational purposes only and is not professional legal advice.
- Don't use headings or emojis. Short paragraphs, bold and simple lists are fine.${immigration ? IMMIGRATION_CAUTION : ''}`

class BadInput extends Error {
  constructor(status, code) {
    super(code)
    this.status = status
  }
}

function text(value, max, { optional = false } = {}) {
  if (optional && (value === undefined || value === null || value === '')) return ''
  if (typeof value !== 'string' || !value.trim()) throw new BadInput(400, 'invalid_input')
  if (value.length > max) throw new BadInput(413, 'input_too_long')
  return value
}

function list(value, maxItems) {
  if (!Array.isArray(value)) throw new BadInput(400, 'invalid_input')
  if (value.length > maxItems) throw new BadInput(413, 'input_too_long')
  return value
}

function article(input) {
  return {
    number: text(input?.number, 40, { optional: true }),
    title: text(input?.title, 500, { optional: true }),
    text: text(input?.text, MAX_ARTICLE),
    // the browser names the article; the note text only comes from our own file
    note: noteFor(input?.id),
  }
}

// The article text followed by its LexGlobe note, if it has one
const withNote = ({ text: body, note }) => (note ? `${body}\n\nLexGlobe note (verified current law): ${note}` : body)

const user = content => [{ role: 'user', content }]

// Each task turns checked inputs into the parts of a Claude request
const TASKS = {
  translate(inputs) {
    const language = Object.hasOwn(LANGUAGES, inputs.lang) && LANGUAGES[inputs.lang]
    if (!language) throw new BadInput(400, 'invalid_input')
    return {
      max_tokens: 12_000,
      messages: user(`Translate the following legal article text to ${language}. It may be one part of a longer article: translate all of it and add nothing. Keep legal terminology accurate. Keep article numbers, section references and line breaks exactly as they appear. Return only the translated text, nothing else.\n\nArticle: ${text(inputs.text, MAX_PART)}`),
    }
  },

  explain(inputs) {
    if (inputs.lang !== 'pt' && inputs.lang !== 'en') throw new BadInput(400, 'invalid_input')
    const { number, title, text: body } = article(inputs)
    return {
      max_tokens: 4000,
      messages: user(inputs.lang === 'pt'
        ? `Explique o Art. ${number} (${title}) de forma clara e simples, como se estivesse explicando para alguém sem formação jurídica. Use linguagem do dia a dia, dê um exemplo prático se possível. Máximo 3 parágrafos curtos. Use apenas o texto do artigo e não acrescente nenhum fato de fora: nada de outras leis, penas, prazos ou valores que não estejam no texto. O exemplo deve apenas ilustrar o que o texto diz.\n\nTexto do artigo: ${body}`
        : `Explain Art. ${number} (${title}) in plain English, as if explaining to someone with no legal background. Use everyday language and give a practical example if possible. Maximum 3 short paragraphs. Use only the article's text and add no outside facts: no other laws, penalties, deadlines or amounts that aren't in it. The example must only illustrate what the text says.\n\nArticle text: ${body}`),
    }
  },

  daily(inputs) {
    const { number, title, text: body } = article(inputs)
    return {
      max_tokens: 4000,
      messages: user(`Explique este artigo de lei de forma clara para estudantes e imigrantes. Use linguagem simples, dê um exemplo prático. Máximo 3 parágrafos curtos. Use apenas o texto do artigo e não acrescente nenhum fato de fora: nada de outras leis, penas, prazos ou valores que não estejam no texto. O exemplo deve apenas ilustrar o que o texto diz. Responda em português.\n\nArtigo: Art. ${number} - ${title}\nTexto: ${body}`),
    }
  },

  assistant(inputs) {
    const country = Object.hasOwn(COUNTRIES, inputs.country) && COUNTRIES[inputs.country]
    if (!country) throw new BadInput(400, 'invalid_input')
    const question = text(inputs.question, MAX_QUESTION)

    let historyLength = 0
    const history = list(inputs.history ?? [], MAX_HISTORY_ITEMS).map(m => {
      if (m?.role !== 'user' && m?.role !== 'assistant') throw new BadInput(400, 'invalid_input')
      const content = text(m.content, MAX_HISTORY_ITEM)
      historyLength += content.length
      return { role: m.role, content }
    })
    if (historyLength > MAX_HISTORY_TOTAL) throw new BadInput(413, 'input_too_long')
    // a conversation has to open with the user
    while (history[0]?.role === 'assistant') history.shift()

    let articlesLength = 0
    const context = list(inputs.articles ?? [], MAX_ARTICLES).map(a => {
      const parsed = article(a)
      const { number, title } = parsed
      const body = withNote(parsed)
      articlesLength += body.length
      return `[${text(a.codeName, 200, { optional: true })} - Art. ${number} - ${title}]\n${body}`
    }).join('\n\n---\n\n')
    if (articlesLength > MAX_ARTICLES_TOTAL) throw new BadInput(413, 'input_too_long')

    // The article the reader came from, if any
    let viewing = ''
    if (inputs.viewing) {
      const parsed = article(inputs.viewing)
      const { number, title } = parsed
      const body = withNote(parsed)
      viewing = `O usuário está visualizando especificamente: Art. ${number} - ${title} (${text(inputs.viewing.codeName, 200, { optional: true })}): ${body}\n\n`
    }

    // Only for US questions that came with Title 8 (immigration) articles
    const immigration = inputs.country === 'US'
      && [...(inputs.articles ?? []), ...(inputs.viewing ? [inputs.viewing] : [])].some(a => /title 8|immigra/i.test(String(a?.codeName ?? '')))

    // With nothing to answer from, the model would answer from memory
    if (!context && !viewing) throw new BadInput(400, 'no_articles')

    return {
      max_tokens: 4000,
      system: assistantSystem(country, immigration),
      messages: [
        ...history,
        ...user(`${viewing}Contexto dos artigos relevantes:\n\n${context}\n\nPergunta: ${question}`),
      ],
    }
  },
}

function reply(status, body, headers = {}) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
}

// Browsers always send Origin on a POST. This stops other websites from using
// the endpoint; it can't stop a script that fakes the header. _rateLimit.js
// limits what such a script can spend.
function fromThisSite(request) {
  const origin = request.headers.get('origin')
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  const fetchSite = request.headers.get('sec-fetch-site')
  if (!origin || !host || (fetchSite && fetchSite !== 'same-origin')) return false
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

async function handle(request) {
  if (request.method !== 'POST') return reply(405, { error: 'method_not_allowed' }, { Allow: 'POST' })
  if (!fromThisSite(request)) return reply(403, { error: 'forbidden' })

  let params
  let body
  let bytes
  try {
    if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) throw new BadInput(413, 'input_too_long')
    const raw = await request.text()
    bytes = new TextEncoder().encode(raw).length
    if (bytes > MAX_BODY_BYTES) throw new BadInput(413, 'input_too_long')
    try {
      body = JSON.parse(raw)
    } catch {
      throw new BadInput(400, 'invalid_input')
    }
    if (!Object.hasOwn(TASKS, body?.task)) throw new BadInput(400, 'unknown_task')
    params = TASKS[body.task](body.inputs ?? {})
  } catch (err) {
    if (err instanceof BadInput) return reply(err.status, { error: err.message })
    throw err
  }

  const wait = takeFromLimit(visitorOf(request), costOf(bytes))
  if (wait) return reply(429, { error: 'too_many_requests' }, { 'Retry-After': String(wait) })

  const apiKey = process.env.CLAUDE_API_KEY
  if (!apiKey) {
    console.error('CLAUDE_API_KEY is not set')
    return reply(503, { error: 'unavailable' })
  }

  try {
    const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 60_000 })
    const message = await client.messages.create({ model: MODEL, output_config: { effort: 'low' }, ...params })
    // A declined request can carry partial text; it isn't an answer
    if (message.stop_reason === 'refusal') {
      console.error('Claude declined the request:', body.task)
      return reply(502, { error: 'unavailable' })
    }
    const answer = message.content.find(block => block.type === 'text')?.text?.trim()
    if (!answer) return reply(502, { error: 'unavailable' })
    // These answers are saved by the browser, so half an answer is no answer
    if (body.task !== 'assistant' && message.stop_reason === 'max_tokens') {
      console.error('Claude answer was cut off:', body.task)
      return reply(502, { error: 'cut_off' })
    }
    return reply(200, { text: answer })
  } catch (err) {
    // Status and type only: nothing from the request or the key goes to the logs
    console.error('Claude request failed:', err?.status ?? '', err?.name ?? '')
    return reply(err?.status === 429 ? 429 : 502, { error: 'unavailable' })
  }
}

export default { fetch: handle }
