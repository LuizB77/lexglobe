// Picks the articles the AI assistant answers from. A question is not a search
// box query, so this is separate from search() in searchEngine.js.
import { loadAllCodes } from './searchEngine.js'

const LIMIT = 8 // the server accepts a few more, for the previous answer's articles

function normalize(value) {
  return (value || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

// "Lei 8.245/91", "lei nº 8245" and "law 8.245" name the Lei do Inquilinato.
// Written out, so the number isn't mistaken for an article number.
const INQUILINATO_NUMBER = /(?<![\p{L}\p{N}])(?:lei|law)\s*(?:n[º°o.]*\s*)?8\.?245(?:\s*\/\s*(?:19)?91)?(?![\p{N}])/gu
const canonical = text => text.replace(INQUILINATO_NUMBER, ' lei do inquilinato ')

// Names people use for each code. Matched against the normalized question.
const ALIASES = {
  BR: {
    constituicao: ['constituicao federal', 'constituicao', 'cf', 'cf/88', 'brazilian constitution', 'constitution'],
    constituicaoSP: ['constituicao de sao paulo', 'constituicao do estado de sao paulo', 'constituicao paulista'],
    constituicaoRJ: ['constituicao do rio de janeiro', 'constituicao do estado do rio de janeiro', 'constituicao do rio', 'constituicao fluminense'],
    codigoPenal: ['codigo penal', 'penal code', 'cp'],
    codigoCivil: ['codigo civil', 'civil code', 'cc'],
    clt: ['clt', 'consolidacao das leis do trabalho'],
    eca: ['eca', 'estatuto da crianca'],
    cdc: ['cdc', 'codigo de defesa do consumidor', 'codigo do consumidor', 'consumer code'],
    // "lei 8.245" and "lei 8245" are rewritten to the first name by canonical()
    leiInquilinato: ['lei do inquilinato', 'lei de locacao', 'lei de locacoes', 'lei do inquilino', 'lei 8.245', 'lei 8245', 'law 8.245', 'tenant law', 'tenancy law', 'rent law', 'brazilian tenancy law'],
  },
  PT: {
    constituicaoPT: ['constituicao', 'crp', 'constitution'],
    codigoPenalPT: ['codigo penal', 'penal code', 'cp'],
    codigoCivilPT: ['codigo civil', 'civil code', 'cc'],
    codigoTrabalho: ['codigo do trabalho', 'codigo de trabalho', 'labour code', 'labor code'],
    codigoProcessoPenal: ['codigo de processo penal', 'codigo do processo penal', 'cpp'],
    codigoProcessoCivil: ['codigo de processo civil', 'codigo do processo civil', 'cpc'],
    codigoComercial: ['codigo comercial', 'commercial code'],
    codigoEstrada: ['codigo da estrada', 'highway code', 'road code'],
  },
  ES: {
    constitucionES: ['constitucion', 'constitution', 'ce'],
    codigoPenalES: ['codigo penal', 'penal code', 'cp'],
    codigoCivilES: ['codigo civil', 'civil code', 'cc'],
    estatutoTrabajadores: ['estatuto de los trabajadores', 'estatuto trabajadores', 'workers statute'],
  },
  US: {
    usConstitution: ['constitution'],
    title18Criminal: ['title 18', '18 usc', '18 u.s.c.', '18 u.s. code'],
    title42CivilRights: ['title 42', '42 usc', '42 u.s.c.', '42 u.s. code'],
    title29Labor: ['title 29', '29 usc', '29 u.s.c.', '29 u.s. code'],
    title26Tax: ['title 26', '26 usc', '26 u.s.c.', '26 u.s. code'],
    title15Commerce: ['title 15', '15 usc', '15 u.s.c.', '15 u.s. code'],
    title8Immigration: ['title 8', '8 usc', '8 u.s.c.', '8 u.s. code'],
    title20Education: ['title 20', '20 usc', '20 u.s.c.', '20 u.s. code'],
    title31Finance: ['title 31', '31 usc', '31 u.s.c.', '31 u.s. code'],
    title49Transportation: ['title 49', '49 usc', '49 u.s.c.', '49 u.s. code'],
  },
}

const STATE_CODES = ['constituicaoSP', 'constituicaoRJ']

// The codes named in the question. A longer name wins over a shorter one inside
// it, so "código de processo civil" doesn't also count as something else.
function namedCodes(question, country) {
  const names = Object.entries(ALIASES[country] || {})
    .flatMap(([key, list]) => list.map(name => ({ key, name })))
    .sort((a, b) => b.name.length - a.name.length)
  let rest = ` ${question.replace(/[?!,;:()"']/g, ' ')} `
  const found = new Set()
  for (const { key, name } of names) {
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/\./g, '\\.')}(?![\\p{L}\\p{N}])`, 'u')
    if (pattern.test(rest)) {
      found.add(key)
      rest = rest.replace(pattern, ' ')
    }
  }
  return { keys: [...found], rest }
}

// "121-A", "31 bis" and "5º" are compared as "121a", "31bis" and "5"
const numberKey = value => String(value).toLowerCase().replace(/[º°\s-]/g, '')

const NUMBER = String.raw`\d+(?:\.\d{3})*(?:[º°]|o(?![\p{L}]))?(?:-?[a-z](?![\p{L}])|\s?(?:bis|ter|quater|quinquies)(?![\p{L}]))?`
const ARTICLE_WORD = String.raw`(?:artigos?|articulos?|articles?|arts?\.?|sections?|sec\.?|§|u\.?s\.?c\.?|u\.s\. code)`
const LAW_WORD = String.raw`(?:lei|ley|law)`
const REFERENCE = new RegExp(
  String.raw`(?<![\p{L}])(${ARTICLE_WORD}|${LAW_WORD})\s*(?:n[º°.]\s*)?(${NUMBER}(?:\s*(?:,|e|y|and|&)\s*${NUMBER})*)(\s*\/\s*\d+)?`,
  'gu',
)

// Article numbers the question asks for. "Lei 15.397" or "Lei 8.078/90" name a
// law, not an article, so those are left alone.
function articleNumbers(question) {
  const numbers = []
  for (const [, word, list, year] of question.matchAll(REFERENCE)) {
    const isLaw = new RegExp(`^${LAW_WORD}$`, 'u').test(word)
    if (isLaw && (year || /\d\.\d/.test(list))) continue
    for (const [match] of list.matchAll(new RegExp(NUMBER, 'gu'))) {
      numbers.push(numberKey(match.replace(/\./g, '').replace(/(\d)o$/, '$1')))
    }
  }
  return [...new Set(numbers)]
}

// Question words and filler in Portuguese, Spanish and English
const STOPWORDS = new Set(`
a o as os um uma uns umas de do da dos das em no na nos nas por para pra com sem sobre entre ate e ou mas que se
qual quais quanto quanta quantos quantas quando onde como porque quem
eu tu voce ele ela nos eles elas meu minha meus minhas seu sua seus suas me te lhe isso isto esse essa este esta aquele
ser sao era foi estar esta estou estao ter tenho tem temos teve haver ha posso pode podem poderia devo deve devem
fazer faz faco quero preciso acontece dura durar tempo caso alguem pessoa pessoas
lei leis artigo artigos art codigo direito brasil brasileiro brasileira portugal portugues portuguesa
diz dizem fala explica explique existe funciona sim nao nem mais muito
el la los las un una unos unas del al en por para con sin sobre entre hasta y o pero que si
cual cuales cuanto cuanta cuantos cuantas cuando donde como porque quien
yo tu usted ella nosotros mi mis su sus le lo les esto eso este esta ese esa
ser son es fue estar estoy tener tengo tiene tienen puedo puede pueden debo debe deben hacer hago quiero necesito
pasa dura tiempo caso alguien persona personas ley leyes articulo articulos codigo derecho espana espanol espanola
dice explica existe funciona no ni mas muy
the an and or but of in on at to for from with without about between until if
what which how much many long when where who whom why
i you he she it we they my your his her its our their them
am is are was were be been being do does did have has had can could may might must should will would shall
get got make need want happens happen take takes time case someone person people
law laws article section code right country brazil brazilian spain spanish portuguese usa united states america american
tell explain say says there any some not no yes more very better example detail details
melhor detalhe detalhes exemplo pode explicar mejor detalle ejemplo puedes explicame
`.split(/\s+/).filter(Boolean))

// Treat plurals and singulars alike
function stem(word) {
  let w = word
  if (w.length > 3 && w.endsWith('s')) w = w.slice(0, -1)
  if (w.length > 3 && w.endsWith('e')) w = w.slice(0, -1)
  return w
}

// Everyday wording rarely matches a statute's wording ("demitido" vs
// "rescisão", "landlord" vs "locador"), and the library is in Portuguese, so
// a question in English finds nothing. Each topic lists what people say (in
// Portuguese or English, accents removed) and the words the law uses instead.
// TOPICS is written for Brazil and US_TOPICS for US immigration; other
// countries' questions are left as they are.
const TOPICS = [
  [['ferias', 'vacation', 'holiday', 'paid leave'], ['ferias', 'direito', 'duracao', 'proporcao', 'empregado']],
  [['demitid', 'demissao', 'demitir', 'despedid', 'mandado embora', 'mandou embora', 'fired', 'dismiss', 'laid off', 'layoff', 'terminat', 'quit', 'resign', 'pedir demissao', 'rescisao'],
    ['rescisao', 'contrato', 'trabalho', 'aviso', 'previo', 'empregado']],
  [['aviso previo', 'notice period', 'notice', 'sem justa causa', 'without just cause', 'without cause'], ['aviso', 'previo', 'justo', 'motivo', 'antecedencia', 'rescindir']],
  // The 40% FGTS penalty for dismissal without cause is set by the transitional
  // provisions of the Constitution (ADCT art. 10), which never say "multa"
  [['demitid', 'demissao', 'despedid', 'dispensa', 'mandado embora', 'mandou embora', 'fired', 'laid off', 'sem justa causa', 'without just cause', 'without cause', 'sem motivo'],
    ['dispensa', 'arbitraria', 'complementar']],
  [['pagar a rescisao', 'pagamento da rescisao', 'receber a rescisao', 'verbas rescisorias', 'acerto', 'final pay', 'severance', 'pay out'], ['verbas', 'rescisorias', 'pagamento', 'prazo', 'extincao', 'contrato']],
  [['justa causa', 'just cause', 'for cause'], ['justa', 'causa', 'rescisao', 'empregado']],
  [['hora extra', 'horas extras', 'overtime', 'extra hour'], ['hora', 'extra', 'remuneracao', 'jornada', 'trabalho']],
  [['salario', 'wage', 'salary', 'pay slip', 'paycheck'], ['salario', 'remuneracao', 'empregado']],
  [['maternidade', 'maternity', 'gestante', 'pregnan', 'gravida'], ['maternidade', 'gestante', 'licenca', 'empregada']],
  [['patrao', 'chefe', 'empregador', 'boss', 'employer', 'employee', 'empregado', 'trabalho', 'trabalhar', 'work', 'job', 'emprego', 'worker'], ['empregado', 'empregador', 'trabalho']],
  [['noite', 'noturno', 'night', 'nights', 'turno', 'revezamento', 'night shift', 'at night'], ['noturno', 'adicional', 'acrescimo', 'remuneracao', 'diurno', 'hora', 'trabalho']],
  [['aluguel', 'alugad', 'alugar', 'alugo', 'alugamos', 'alugou', 'inquilin', 'locador', 'locatario', 'landlord', 'tenant', 'lease', 'rent', 'renting', 'locacao', 'senhorio'],
    ['locacao', 'locador', 'locatario', 'aluguel', 'coisa', 'alugada']],
  [['vendeu', 'vendido', 'sold', 'sale of'], ['alienada', 'adquirente', 'locacao']],
  // Lei do Inquilinato (Lei 8.245/1991) wording
  [['fiador', 'fianca', 'guarantor', 'co signer', 'cosigner', 'garantia do aluguel', 'seguro fianca', 'garantia locaticia'],
    ['garantia', 'fianca', 'fiador', 'locaticia', 'modalidades', 'locacao']],
  [['security deposit', 'deposito', 'caucao'],
    ['caucao', 'dinheiro', 'exceder', 'equivalente', 'meses', 'aluguel', 'poupanca']],
  [['despejo', 'despejar', 'despejado', 'evict', 'eviction', 'evicted', 'kicked out', 'tirar o inquilino', 'desocupar', 'desocupacao', 'leave the property', 'leave the apartment', 'leave the house'],
    ['despejo', 'desocupacao', 'locatario', 'prazo', 'mandado', 'locacao']],
  [['landlord', 'tenant'], ['despejo']],
  [['judge ruled', 'court ordered', 'court ordering', 'ruled in favor', 'ordered to leave', 'move out', 'moving out', 'days to leave', 'juiz decidiu', 'juiz determinou', 'sentenca', 'decisao judicial'],
    ['despejo', 'desocupacao', 'voluntaria', 'mandado', 'prazo', 'trinta', 'dias', 'procedente']],
  [['sublocar', 'sublocacao', 'sublet', 'subletting', 'sublease', 'emprestar o imovel', 'ceder o aluguel', 'passar o contrato', 'emprestar'],
    ['sublocacao', 'cessao', 'locacao', 'consentimento', 'previo', 'escrito', 'locador']],
  [['direito de preferencia', 'right of first refusal', 'first refusal', 'buy it first', 'comprar o imovel', 'preferencia para comprar', 'preferencia na compra', 'right to buy'],
    ['preferencia', 'locatario', 'adquirir', 'imovel', 'locado', 'venda']],
  [['reajuste', 'rent increase', 'raise the rent', 'raising the rent', 'aumento do aluguel', 'aumentar o aluguel', 'valor do aluguel', 'revisao do aluguel', 'rent review', 'readjust', 'reajustar'],
    ['aluguel', 'reajuste', 'revisao', 'valor', 'clausula', 'mercado', 'convencao', 'acordo', 'judicial', 'vigencia']],
  [['benfeitoria', 'reforma', 'improvement', 'renovation', 'repairs', 'conserto', 'obras no imovel', 'pintura'],
    ['benfeitorias', 'indenizaveis', 'necessarias', 'locatario', 'retencao', 'locador']],
  [['renovar', 'renovacao', 'renew', 'renewal', 'ponto comercial', 'shop lease', 'commercial lease', 'locacao comercial', 'non residential', 'nao residencial'],
    ['renovatoria', 'nao', 'residencial', 'locacao', 'prazo', 'contrato']],
  [['trinta meses', '30 meses', '30 months', 'thirty months', 'contrato de 30', 'prazo de 30'],
    ['trinta', 'meses', 'locacao', 'residencial', 'prorrogada', 'prazo', 'denunciar']],
  [['multa proporcional', 'rescisao do aluguel', 'break the lease', 'sair antes', 'devolver o imovel', 'devolver o apartamento', 'devolver a casa', 'return the property', 'move out early', 'leave early', 'terminate the lease', 'end the lease early'],
    ['devolve', 'multa', 'proporcional', 'periodo', 'prazo', 'locatario', 'locacao']],
  [['antes do fim do contrato', 'antes do vencimento', 'before the lease', 'break the lease', 'multa'], ['prazo', 'vencimento', 'multa', 'locacao']],
  [['fim do contrato', 'lease ended', 'lease expire', 'kept living', 'continuar morando', 'continua morando'], ['prazo', 'prorrogada', 'locatario', 'posse', 'locacao']],
  [['nao paga', 'nao pagou', 'unpaid', 'not paying', 'does not pay', 'doesn t pay', 'inadimpl', 'atrasa'], ['pagar', 'pontualmente', 'obrigado', 'inadimplente']],
  [['consumidor', 'consumer', 'comprei', 'comprar', 'compra', 'bought', 'buy', 'purchase', 'loja', 'store', 'shop', 'customer', 'cliente'], ['consumidor', 'fornecedor', 'produto', 'servico']],
  [['internet', 'online', 'telefone', 'phone order', 'over the phone', 'a distancia', 'delivery', 'entrega'], ['fora', 'estabelecimento', 'comercial', 'telefone', 'domicilio']],
  [['desistir', 'devolver', 'devolucao', 'arrepend', 'cancel', 'return', 'refund', 'reembolso', 'withdraw'], ['desistir', 'prazo', 'contrato', 'devolvidos', 'valores']],
  [['defeito', 'defeituoso', 'quebrou', 'defect', 'broken', 'faulty', 'vicio', 'garantia', 'warranty'], ['vicio', 'produto', 'responde', 'reclamar', 'prazo', 'fornecedor']],
  [['cobranca', 'cobrado', 'cobrada', 'cobrar', 'debt collect', 'collector', 'charged twice', 'overcharg', 'charged more'], ['cobranca', 'debitos', 'consumidor', 'indebito', 'dobro', 'constrangimento']],
  [['anunciou', 'anuncio', 'oferta', 'propaganda', 'advertis', 'advertised', 'publicidade', 'promocao', 'promotion'], ['oferta', 'publicidade', 'cumprimento', 'fornecedor']],
  [['abusiv', 'unfair clause', 'abusive'], ['abusivas', 'clausulas', 'nulas', 'consumidor']],
  [['policia', 'policial', 'police', 'cop', 'officer', 'delegacia', 'agente'], ['policia', 'funcionario', 'publico', 'prisao', 'autoridade']],
  [['mandado', 'warrant', 'sem mandado'], ['mandado', 'judicial', 'casa', 'domicilio', 'inviolavel', 'flagrante', 'determinacao']],
  [['minha casa', 'my home', 'my house', 'entrar na', 'enter my', 'invade', 'busca'], ['casa', 'asilo', 'inviolavel', 'domicilio', 'consentimento', 'morador']],
  [['preso', 'prisao', 'prender', 'arrest', 'detain', 'detido', 'flagrante', 'custody'], ['preso', 'prisao', 'flagrante', 'delito', 'silencio', 'advogado', 'familia', 'identificacao']],
  [['silencio', 'silent', 'remain silent', 'calado'], ['silencio', 'preso', 'assistencia', 'familia', 'advogado']],
  [['desacat', 'insult', 'offend', 'disrespect', 'ofender', 'xingar', 'contempt'], ['desacatar', 'funcionario', 'publico', 'funcao']],
  [['resistir', 'resist', 'resisting'], ['opor', 'execucao', 'ato', 'legal', 'violencia', 'funcionario']],
  [['ameaca', 'ameacar', 'ameacou', 'threat', 'threaten'], ['ameacar', 'alguem', 'mal', 'injusto', 'grave']],
  [['estrangeir', 'foreign', 'imigrante', 'immigra', 'expat', 'gringo', 'visa', 'visto'], ['estrangeiros', 'residentes', 'pais', 'brasileiros']],
  [['cidadania', 'citizen', 'nacionalidade', 'naturaliz', 'brasileiro nato', 'become brazilian', 'nasceu no brasil', 'born in brazil', 'nascido no brasil'], ['brasileiros', 'natos', 'naturalizados', 'nascidos', 'nacionalidade', 'naturalizacao']],
  [['expuls', 'deport', 'banish', 'deportado'], ['estrangeiro', 'expulso', 'reingresso']],
  [['extradi'], ['extradicao', 'estrangeiro', 'brasileiro']],
]

// The same for questions about US immigration (Title 8), asked in English,
// Portuguese or Spanish. Title 8 says "alien", "removed", "deportable",
// "naturalized", "unlawfully present" and "nonimmigrant", which people don't.
const US_TOPICS = [
  [['deport', 'expuls', 'expulsion', 'removal', 'be removed', 'removed from', 'removido', 'removidos'],
    ['deportable', 'removed', 'alien', 'classes']],
  [['naturaliz', 'naturalis', 'citizenship', 'cidadania', 'ciudadania', 'become a citizen', 'become a us citizen', 'become american',
    'tornar cidadao', 'tornar me cidadao', 'ser cidadao', 'hacerme ciudadano', 'hacerse ciudadano', 'cidadao americano', 'ciudadano americano', 'ciudadano estadounidense'],
    ['naturalization', 'naturalized', 'residence', 'applicant', 'physically', 'requirements']],
  [['asylum', 'asilo', 'refugee', 'refugiad', 'persecution', 'persegui', 'persecucion'],
    ['asylum', 'refugee', 'persecution', 'alien']],
  [['student visa', 'visa de estudiante', 'visa estudiantil', 'visto de estudante', 'visto estudantil', 'estudante', 'estudiante', 'student', 'f 1 visa'],
    ['bona', 'fide', 'student', 'course', 'study', 'nonimmigrant', 'academic']],
  [['work permit', 'work authorization', 'employment authorization', 'permissao de trabalho', 'autorizacao de trabalho', 'permiso de trabajo', 'autorizacion de trabajo',
    'trabalhar nos', 'trabalhar nos eua', 'trabajar en estados', 'work in the us', 'work in the united states', 'allowed to work', 'work legally'],
    ['employment', 'authorized', 'unauthorized', 'alien', 'employed']],
  [['green card', 'greencard', 'residencia permanente', 'residente permanente', 'permanent resident', 'permanent residence'],
    ['permanent', 'residence', 'lawfully', 'admitted', 'alien']],
  [['overstay', 'overstayed', 'alem do prazo', 'passou do prazo', 'vencido', 'vencida', 'expired visa', 'visa expired', 'visa expirada', 'visto expirado',
    'mas tiempo del permitido', 'mas tiempo que', 'quedarme mas', 'ficar mais tempo', 'stay longer', 'stayed longer'],
    ['unlawfully', 'present', 'nonimmigrant', 'status', 'maintain', 'deportable', 'alien']],
  [['marry', 'married', 'marriage', 'spouse', 'wife', 'husband', 'casar', 'casad', 'casamento', 'conjuge', 'esposa', 'esposo', 'matrimonio', 'cony'],
    ['spouse', 'spouses', 'citizen', 'immediate', 'relatives', 'conditional']],
  [['estrangeir', 'foreigner', 'imigrante', 'inmigrante', 'immigrant', 'extranjero', 'visa ', 'visto '],
    ['alien', 'aliens']],
]

const TOPICS_BY_COUNTRY = { BR: TOPICS, US: US_TOPICS }

// A trigger matches the start of a word, so "demitid" covers "demitido"
function expandTerms(text, topics) {
  const padded = ` ${text.replace(/[^\p{L}\p{N}]+/gu, ' ')} `
  const extra = []
  for (const [triggers, legal] of topics) {
    if (triggers.some(t => padded.includes(` ${t}`))) extra.push(...legal)
  }
  return extra.map(stem)
}

const words = value => normalize(value).split(/[^\p{L}\p{N}]+/u).filter(Boolean)

function queryTerms(question) {
  return [...new Set(words(question)
    .filter(w => w.length > 2 && !/^\d+$/.test(w) && !STOPWORDS.has(w))
    .map(stem))]
}

// Splitting thousands of articles is slow, so do it once each
const indexCache = new WeakMap()
function indexed(article) {
  let entry = indexCache.get(article)
  if (!entry) {
    const counts = new Map()
    const body = words(article.text).map(stem)
    for (const w of body) counts.set(w, (counts.get(w) || 0) + 1)
    entry = {
      title: new Set(words(article.title).map(stem)),
      // The chapter and section say what an article is about, even when its own
      // words don't
      heading: new Set(words(`${article.chapter || ''} ${article.section || ''}`).map(stem)),
      text: normalize(article.text),
      counts,
      length: body.length,
    }
    indexCache.set(article, entry)
  }
  return entry
}

const ASKS_AMOUNT = /\b(quant[oa]s?|cuant[oa]s?|how (many|much|long))\b/

// A figure followed by the word, as in "30 (trinta) dias"
const amountsOf = (text, term) =>
  text.match(new RegExp(`\\d[\\d.,]*\\s*(\\([^)]{0,40}\\)\\s*)?${term}`, 'gu'))?.length ?? 0

// BM25: every matched word adds to the score, rare words and titles count for
// more, and very long articles don't win just by being long
function rankByWords(terms, entries, asksAmount, own = new Set(terms)) {
  if (!terms.length) return []
  const docs = entries.map(entry => ({ ...entry, ...indexed(entry.source) }))
  const average = docs.reduce((sum, d) => sum + d.length, 0) / docs.length
  const weight = new Map(terms.map(term => {
    const n = docs.filter(d => d.counts.has(term) || d.title.has(term) || d.heading.has(term)).length
    return [term, Math.log(1 + (docs.length - n + 0.5) / (n + 0.5)) * (own.has(term) ? 1 : 0.5)]
  }))

  return docs
    .map(d => {
      let score = 0
      let matched = 0
      for (const term of terms) {
        const count = d.counts.get(term) || 0
        const inTitle = d.title.has(term)
        const inHeading = d.heading.has(term)
        if (!count && !inTitle && !inHeading) continue
        matched++
        const frequency = count * 2.2 / (count + 1.2 * (0.25 + 0.75 * d.length / average))
        score += weight.get(term) * (frequency + (inTitle ? 1.5 : 0) + (inHeading ? 2 : 0))
        // "How many days?" is answered by articles that state numbers of days,
        // and more so by one that sets out several
        if (asksAmount) {
          const stated = amountsOf(d.text, term)
          score += weight.get(term) * 4 * stated / (stated + 2)
        }
      }
      // A state constitution is rarely what a general question is about
      if (STATE_CODES.includes(d.article.codeKey)) score *= 0.6
      return { article: d.article, score, matched }
    })
    .filter(d => d.matched > 0)
    .sort((a, b) => b.matched - a.matched || b.score - a.score)
}

// False for something like "pode explicar melhor?", which only makes sense as a
// follow-up to the previous answer
export function hasSearchTerms(question, country) {
  const text = canonical(normalize(question))
  return articleNumbers(text).length > 0 || queryTerms(namedCodes(text, country).rest).length > 0
}

// codes: { codeKey: { displayName, color, articles } }, federal codes first
export function findInCodes(question, country, codes) {
  const text = canonical(normalize(question))
  const { keys, rest } = namedCodes(text, country)
  const entries = Object.entries(codes).flatMap(([key, data]) => (data.articles || []).map(source => ({
    source,
    article: { ...source, codeKey: key, codeName: data.displayName, codeColor: data.color },
  })))
  const inNamed = entries.filter(e => keys.includes(e.article.codeKey))

  const numbers = articleNumbers(text)
  if (numbers.length) {
    const pool = keys.length ? inNamed : entries.filter(e => !STATE_CODES.includes(e.article.codeKey))
    const states = keys.length ? [] : entries.filter(e => STATE_CODES.includes(e.article.codeKey))
    return numbers
      .flatMap(n => [...pool, ...states].filter(e => numberKey(e.source.number) === n))
      .slice(0, LIMIT)
      .map(e => e.article)
  }

  const asked = queryTerms(rest)
  const terms = [...new Set([...asked, ...expandTerms(` ${normalize(rest)} `, TOPICS_BY_COUNTRY[country] || [])])]
  const own = new Set(asked)
  const inForce = list => list.filter(e => !e.source.revoked && !e.source.vetoed)
  const asksAmount = ASKS_AMOUNT.test(text)
  const federal = entries.filter(e => !STATE_CODES.includes(e.article.codeKey))
  let ranked = rankByWords(terms, inForce(keys.length ? inNamed : federal), asksAmount, own)
  if (!ranked.length && keys.length) ranked = rankByWords(terms, inForce(federal), asksAmount, own)
  if (!ranked.length) ranked = rankByWords(terms, inForce(entries), asksAmount, own)
  if (!ranked.length) return []
  // With several words, an article sharing only one of them is noise once
  // others share more
  const most = ranked[0].matched
  return ranked.filter(r => r.matched >= Math.min(most, 2)).slice(0, LIMIT).map(r => r.article)
}

// These US files hold table of contents fragments, not law, until re-imported
// (title8Immigration was re-imported with scripts/import-usa-title8.mjs)
export const EXCLUDED_CODES = ['title15Commerce', 'title20Education', 'title29Labor', 'title42CivilRights', 'title26Tax', 'title31Finance', 'title49Transportation']

export const assistantCodes = codes =>
  Object.fromEntries(Object.entries(codes).filter(([key]) => !EXCLUDED_CODES.includes(key)))

export async function findArticles(question, country) {
  return findInCodes(question, country, assistantCodes(await loadAllCodes(country)))
}
