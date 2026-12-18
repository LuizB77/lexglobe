import { useState, useEffect, useRef } from 'react'
import { useParams, useSearchParams, useNavigate } from 'react-router-dom'
import { loadCode, findArticle } from '../utils/searchEngine'
import { findArticles, hasSearchTerms, EXCLUDED_CODES } from '../utils/articleFinder'
import FormattedText from '../components/ui/FormattedText'
import { askClaude } from '../utils/claude'
import countries from '../data/countries.json'

const CODE_META = {
  constituicao:    { label: 'Constituição Federal',      spine: '#FFD700', color: '#6B8CAE' },
  codigoPenal:     { label: 'Código Penal',              spine: '#E53E3E', color: '#9B1C1C' },
  codigoCivil:     { label: 'Código Civil',              spine: '#6B8CAE', color: '#6B8CAE' },
  clt:             { label: 'CLT',                       spine: '#1D9E75', color: '#145A3A' },
  eca:             { label: 'ECA',                       spine: '#F6AD55', color: '#923B05' },
  cdc:             { label: 'CDC',                       spine: '#63B3ED', color: '#1a4a7a' },
  leiInquilinato:  { label: 'Lei do Inquilinato',        spine: '#D69E2E', color: '#744210' },
  constituicaoPT:      { label: 'Constituição da República',   spine: '#FFD700', color: '#6B8CAE' },
  codigoPenalPT:       { label: 'Código Penal (PT)',           spine: '#E53E3E', color: '#9B1C1C' },
  codigoCivilPT:       { label: 'Código Civil (PT)',           spine: '#6B8CAE', color: '#6B8CAE' },
  codigoTrabalho:      { label: 'Código do Trabalho',          spine: '#1D9E75', color: '#145A3A' },
  codigoProcessoPenal: { label: 'Código de Processo Penal',    spine: '#C53030', color: '#9B1C1C' },
  codigoProcessoCivil: { label: 'Código de Processo Civil',    spine: '#2B6CB0', color: '#1a365d' },
  codigoComercial:     { label: 'Código Comercial',            spine: '#D69E2E', color: '#744210' },
  codigoEstrada:       { label: 'Código da Estrada',           spine: '#C05621', color: '#7B341E' },
  constitucionES:      { label: 'Constitución Española',       spine: '#C8A000', color: '#8B6914' },
  codigoPenalES:       { label: 'Código Penal (ES)',           spine: '#C53030', color: '#9B1C1C' },
  codigoCivilES:       { label: 'Código Civil (ES)',           spine: '#6B8CAE', color: '#6B8CAE' },
  estatutoTrabajadores:{ label: 'Estatuto de los Trabajadores',spine: '#276749', color: '#1C4532' },
  usConstitution:      { label: 'U.S. Constitution',           spine: '#B7791F', color: '#8B6914' },
  title18Criminal:     { label: 'Title 18 — Crimes',          spine: '#C53030', color: '#9B1C1C' },
  title42CivilRights:  { label: 'Title 42 — Civil Rights',    spine: '#2B6CB0', color: '#1a365d' },
  title29Labor:        { label: 'Title 29 — Labor',           spine: '#276749', color: '#1C4532' },
  title26Tax:          { label: 'Title 26 — Internal Revenue',spine: '#D69E2E', color: '#744210' },
  title15Commerce:     { label: 'Title 15 — Commerce',        spine: '#6B8CAE', color: '#6B8CAE' },
  title8Immigration:   { label: 'Title 8 — Immigration',      spine: '#2C7A7B', color: '#1D4044' },
  title20Education:    { label: 'Title 20 — Education',       spine: '#C05621', color: '#7B341E' },
  title31Finance:      { label: 'Title 31 — Finance',         spine: '#2B6CB0', color: '#1A365D' },
  title49Transportation:{ label: 'Title 49 — Transportation', spine: '#4A5568', color: '#2D3748' },
}

const PREFIX_TO_CODE = {
  cf:   'constituicao',
  cp:   'codigoPenal',
  cc:   'codigoCivil',
  clt:  'clt',
  eca:  'eca',
  cdc:  'cdc',
  li:   'leiInquilinato',
  cfpt:  'constituicaoPT',
  cppt:  'codigoPenalPT',
  ccpt:  'codigoCivilPT',
  ctpt:  'codigoTrabalho',
  cpppt: 'codigoProcessoPenal',
  cpcpt: 'codigoProcessoCivil',
  ccmpt: 'codigoComercial',
  cept:  'codigoEstrada',
  ces:  'constitucionES',
  cpes: 'codigoPenalES',
  cces: 'codigoCivilES',
  etes: 'estatutoTrabajadores',
  usc: 'usConstitution',
  t18: 'title18Criminal',
  t42: 'title42CivilRights',
  t29: 'title29Labor',
  t26: 'title26Tax',
  t15: 'title15Commerce',
  t8:  'title8Immigration',
  t20: 'title20Education',
  t31: 'title31Finance',
  t49: 'title49Transportation',
}

const EXCLUDED_MESSAGE = "The assistant can't use this code yet: the library's copy of it is incomplete. You can ask about other laws."

const NOT_FOUND = {
  pt: 'Não encontrei nenhum artigo sobre isso na biblioteca. Tente reformular a pergunta ou usar o número do artigo (ex: artigo 157).',
  es: 'No encontré ningún artículo sobre esto en la biblioteca. Intenta reformular la pregunta o usar el número del artículo (ej.: artículo 38).',
  en: "I couldn't find an article about this in the library. Try rephrasing the question or using an article number (e.g. section 1111).",
}
const notFoundMessage = country =>
  [...({ BR: ['pt'], PT: ['pt'], ES: ['es'] }[country] || []), 'en'].map(l => NOT_FOUND[l]).join('\n\n')

// The articles to send: the ones found for this question, plus some from the
// last answer so a follow-up keeps its context. Sized to the server's limits.
function pickArticles(found, previous) {
  const unique = new Map()
  for (const a of [...found, ...previous.slice(0, found.length ? 4 : 12)]) {
    unique.set(`${a.codeName}:${a.number}:${a.text}`, a)
  }
  let total = 0
  return [...unique.values()].slice(0, 12).filter(a => {
    if (total + a.text.length > 150000) return false
    total += a.text.length
    return true
  })
}

// The server limits how much conversation it accepts, so send the latest part
function recentHistory(messages) {
  const recent = []
  let length = 0
  for (const m of [...messages].reverse()) {
    if (m.skip || (m.role !== 'user' && m.role !== 'assistant')) continue
    const content = m.content.slice(0, 8000)
    length += content.length
    if (recent.length === 20 || length > 30000) break
    recent.unshift({ role: m.role, content })
  }
  return recent
}

function getCodeKeyFromId(id) {
  return PREFIX_TO_CODE[id?.split('_')[0]] || null
}

function citedArticles(text) {
  // Highlight "Art. X do/da CODE" patterns in slate blue
  const parts = text.split(/(Art\.\s*\d+[^\s,;.]*(?:\s+d[ao]\s+[\wÀ-ú\s]+?)?(?=\s|,|;|\.|$))/gi)
  return parts.map((part, i) =>
    /^Art\.\s*\d+/i.test(part)
      ? <span key={i} className="font-semibold" style={{ color: '#6B8CAE' }}>{part}</span>
      : part
  )
}

// What the assistant page shows for each country it supports
const ASSISTANT_COUNTRIES = {
  BR: {
    title: 'Brazilian Law Assistant',
    intro: 'Ask any question about Brazilian law in Portuguese or English.',
    suggestions: [
      'Qual a pena por roubo?',
      'Quais são meus direitos como trabalhador?',
      'O que é devido processo legal?',
      'Quais são os direitos do consumidor?',
      'What are the fundamental rights in Brazil?',
    ],
  },
  PT: {
    title: 'Portuguese Law Assistant',
    intro: 'Ask any question about Portuguese law in Portuguese or English.',
    suggestions: [
      'Qual a pena por furto?',
      'Quantos dias de férias tem um trabalhador?',
      'O que diz a Constituição sobre a liberdade de expressão?',
      'Como funciona o arrendamento de uma casa?',
    ],
  },
  ES: {
    title: 'Spanish Law Assistant',
    intro: 'Ask any question about Spanish law in Spanish or English.',
    suggestions: [
      '¿Cuántos días de vacaciones tiene un trabajador?',
      '¿Qué pena tiene el robo?',
      '¿Qué dice la Constitución sobre la libertad de expresión?',
      'What are the fundamental rights in Spain?',
    ],
  },
  US: {
    title: 'U.S. Law Assistant',
    intro: 'Ask any question about U.S. federal law in English.',
    suggestions: [
      'What does the First Amendment protect?',
      'What is the punishment for robbery under federal law?',
      'What rights does the Fourth Amendment give me?',
      'What does the Constitution say about voting?',
    ],
  },
}
const COUNTRY_OPTIONS = ['BR', 'PT', 'ES', 'US']

// Keyed by country so that switching starts a fresh conversation: the chat, the
// input, the preloaded article and any reply still loading are all dropped
export default function AIAssistantPage() {
  const { countryCode } = useParams()
  return <Assistant key={countryCode} countryCode={countryCode} />
}

function Assistant({ countryCode }) {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const preloadArticleId = searchParams.get('article')

  // "Ask follow-up" on a title the assistant can't use says so from the start
  const [messages, setMessages] = useState(() =>
    EXCLUDED_CODES.includes(getCodeKeyFromId(preloadArticleId))
      ? [{ role: 'assistant', content: EXCLUDED_MESSAGE, skip: true }]
      : [])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [preloadedArticle, setPreloadedArticle] = useState(null)
  const bottomRef = useRef(null)
  const inputRef = useRef(null)

  // Load preloaded article if coming from article page
  useEffect(() => {
    if (!preloadArticleId) return
    const codeKey = getCodeKeyFromId(preloadArticleId)
    if (!codeKey) return
    if (EXCLUDED_CODES.includes(codeKey)) return
    loadCode(codeKey).then(data => {
      const found = findArticle(data, preloadArticleId)
      if (found) {
        setPreloadedArticle(found)
        const meta = CODE_META[codeKey]
        setMessages([{
          role: 'assistant',
          content: `Olá! Estou pronto para explicar o **Art. ${found.number} — ${found.title}** (${meta?.label || codeKey}). O que você gostaria de saber? Pode perguntar em português ou inglês.`,
          articleRef: found,
        }])
      }
    })
  }, [preloadArticleId])

  // Scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  async function sendMessage() {
    const q = input.trim()
    if (!q || loading) return
    setInput('')
    setLoading(true)

    const userMsg = { role: 'user', content: q }
    setMessages(prev => [...prev, userMsg])

    try {
      // 1. Find the articles that answer this question
      const country = ['PT', 'ES', 'US'].includes(countryCode) ? countryCode : 'BR'
      const forServer = a => ({ id: a.id, codeName: a.codeName, number: a.number, title: a.title, text: a.text })
      const found = (await findArticles(q, country)).map(forServer)

      // A follow-up with nothing to look up reuses the last answer's articles
      const previous = messages.findLast(m => m.articles)?.articles || []
      const followUp = previous.length > 0 && !hasSearchTerms(q, country)

      // With no article to answer from, don't ask the AI
      if (!found.length && !followUp && !preloadedArticle) {
        setMessages(prev => [
          ...prev.map(m => m === userMsg ? { ...m, skip: true } : m),
          { role: 'assistant', content: notFoundMessage(country), skip: true },
        ])
        setLoading(false)
        inputRef.current?.focus()
        return
      }

      // 2. Send the question with those articles as context
      let viewing
      if (preloadedArticle) {
        const ck = getCodeKeyFromId(preloadedArticle.id)
        viewing = { ...forServer(preloadedArticle), codeName: CODE_META[ck]?.label || ck }
      }
      const articles = pickArticles(found, previous)

      const reply = await askClaude('assistant', {
        country,
        question: q,
        history: recentHistory(messages),
        articles,
        viewing,
      })

      setMessages(prev => [...prev, { role: 'assistant', content: reply, articles }])
    } catch (err) {
      console.error('AI error:', err)
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: '⚠️ O assistente de IA está indisponível no momento. Tente novamente mais tarde.\n\nThe AI assistant is unavailable right now. Please try again later.',
        skip: true,
      }])
    }

    setLoading(false)
    inputRef.current?.focus()
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage()
    }
  }

  const shown = ASSISTANT_COUNTRIES[countryCode] ? countryCode : 'BR'
  const { title, intro, suggestions } = ASSISTANT_COUNTRIES[shown]

  return (
    <div className="flex flex-col pt-14 min-h-screen" style={{ background: '#0f0f1a' }}>
      {/* Header */}
      <div className="bg-black/40 border-b border-white/10 backdrop-blur px-4 py-3
        flex items-center gap-3 flex-shrink-0">
        <button
          onClick={() => navigate(-1)}
          className="text-white/50 hover:text-white transition-colors text-sm"
        >
          ←
        </button>
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-lg flex-shrink-0">{countries.find(c => c.code === shown)?.flag}</span>
          <span className="text-white font-semibold text-sm truncate">AI Legal Assistant</span>
        </div>
        <select
          value={shown}
          onChange={e => navigate(`/assistant/${e.target.value}`)}
          aria-label="Country"
          className="ml-auto flex-shrink-0 rounded-lg border border-white/20 bg-white/10
            text-white text-xs font-semibold px-2 py-1.5 cursor-pointer"
        >
          {COUNTRY_OPTIONS.map(code => (
            <option key={code} value={code} style={{ color: '#000' }}>
              {countries.find(c => c.code === code)?.name}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-xs text-white/40 hidden sm:inline">AI</span>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-6 flex flex-col gap-4">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center flex-1 gap-6 py-12">
            <div className="text-5xl">⚖️</div>
            <div className="text-center">
              <h2 className="text-white font-bold text-lg mb-1">{title}</h2>
              <p className="text-white/40 text-sm max-w-xs">
                {intro}{' '}
                I'll find the relevant articles and explain them clearly.
              </p>
            </div>
            <div className="flex flex-col gap-2 w-full max-w-sm">
              {suggestions.map(s => (
                <button
                  key={s}
                  onClick={() => { setInput(s); inputRef.current?.focus() }}
                  className="text-left px-4 py-2.5 rounded-xl border border-white/10
                    text-white/60 text-sm hover:border-white/30 hover:text-white/80
                    transition-all bg-white/5"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            {msg.role === 'assistant' && (
              <div className="w-7 h-7 rounded-full bg-brand/20 border border-brand/30
                flex items-center justify-center text-xs mr-2 mt-1 flex-shrink-0"
                style={{ color: '#6B8CAE' }}>
                ✦
              </div>
            )}
            <div
              className={`max-w-[85%] px-4 py-3 rounded-2xl text-sm leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-brand/20 text-white border border-brand/20 rounded-tr-sm'
                  : 'bg-white/8 text-white/90 border border-white/10 rounded-tl-sm'
              }`}
              style={msg.role === 'user' ? { backgroundColor: 'rgba(107,140,174,0.2)' } : { backgroundColor: 'rgba(255,255,255,0.06)' }}
            >
              {msg.role === 'user'
                ? <span>{citedArticles(msg.content)}</span>
                : <FormattedText text={msg.content} highlight={citedArticles} />}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="w-7 h-7 rounded-full bg-brand/20 border border-brand/30
              flex items-center justify-center text-xs mr-2 mt-1 flex-shrink-0"
              style={{ color: '#6B8CAE' }}>
              ✦
            </div>
            <div className="px-4 py-3 rounded-2xl bg-white/6 border border-white/10"
              style={{ backgroundColor: 'rgba(255,255,255,0.06)' }}>
              <div className="flex gap-1 items-center h-4">
                <div className="w-1.5 h-1.5 rounded-full bg-white/40 animate-bounce" style={{ animationDelay: '0ms' }} />
                <div className="w-1.5 h-1.5 rounded-full bg-white/40 animate-bounce" style={{ animationDelay: '150ms' }} />
                <div className="w-1.5 h-1.5 rounded-full bg-white/40 animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="flex-shrink-0 px-4 pt-2 border-t border-white/10"
        style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}>
        <div className="flex gap-2 items-end max-w-3xl mx-auto">
          <textarea
            ref={inputRef}
            value={input}
            maxLength={2000}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about any law... (Enter to send)"
            rows={1}
            className="flex-1 px-4 py-3 rounded-2xl resize-none
              bg-white/8 border border-white/10 text-white text-sm
              placeholder-white/30 focus:outline-none focus:border-white/30
              transition-colors leading-relaxed"
            style={{ backgroundColor: 'rgba(255,255,255,0.07)', maxHeight: '120px' }}
            onInput={e => {
              e.target.style.height = 'auto'
              e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px'
            }}
          />
          <button
            onClick={sendMessage}
            disabled={!input.trim() || loading}
            className="w-11 h-11 rounded-2xl flex items-center justify-center
              transition-all duration-200 flex-shrink-0"
            style={{
              backgroundColor: input.trim() && !loading ? '#6B8CAE' : 'rgba(255,255,255,0.08)',
              color: input.trim() && !loading ? 'white' : 'rgba(255,255,255,0.3)',
            }}
          >
            ↑
          </button>
        </div>
        <p className="text-center text-xs text-white/20 mt-2">
          For educational purposes only · Not legal advice
        </p>
      </div>
    </div>
  )
}
