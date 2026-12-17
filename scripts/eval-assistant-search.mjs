// Scores which articles the AI assistant gets for everyday Brazil questions.
// No AI or API calls: it runs the same findInCodes() the assistant page uses.
//   node scripts/eval-assistant-search.mjs            tuning set
//   node scripts/eval-assistant-search.mjs holdout    questions not used while tuning
import fs from 'node:fs'
import { findInCodes, assistantCodes } from '../src/utils/articleFinder.js'

const FILES = {
  constituicao: 'brazil/constituicao', codigoPenal: 'brazil/codigoPenal', codigoCivil: 'brazil/codigoCivil',
  clt: 'brazil/clt', eca: 'brazil/eca', cdc: 'brazil/cdc',
  constituicaoSP: 'brazil-states/sao-paulo/constituicaoSP', constituicaoRJ: 'brazil-states/rio-de-janeiro/constituicaoRJ',
}
const codes = Object.fromEntries(Object.entries(FILES).map(([key, file]) =>
  [key, JSON.parse(fs.readFileSync(new URL(`../src/data/${file}.json`, import.meta.url)))]))

// expect: ids of articles that answer the question (any one counts). Each was
// read in src/data/brazil before being listed.
const TUNING = [
  // work
  { q: 'Quantos dias de férias eu tenho direito depois de um ano de trabalho?', expect: ['clt_130', 'clt_129'] },
  { q: 'How many days of paid vacation does an employee get in Brazil?', expect: ['clt_130', 'clt_129'] },
  { q: 'Fui demitido sem justa causa, preciso receber aviso prévio?', expect: ['clt_487'] },
  { q: 'My boss makes me work overtime. How much extra must he pay per hour?', expect: ['clt_59'] },
  { q: 'Quanto tempo dura a licença maternidade?', expect: ['clt_392'] },
  { q: 'Fui demitido sem justa causa. Tenho direito a alguma multa ou indenização?', expect: ['cf_t_10'] },
  { q: 'Em quanto tempo a empresa tem que pagar a rescisão quando saio do emprego?', expect: ['clt_477'] },
  { q: 'Quais motivos permitem demissão por justa causa?', expect: ['clt_482'] },
  // renting
  { q: 'Meu inquilino não paga o aluguel, o que a lei diz?', expect: ['cc_569', 'cc_566'] },
  { q: 'The landlord sold the apartment I rent. Do I have to leave?', expect: ['cc_576'] },
  { q: 'Posso sair do apartamento alugado antes do fim do contrato? Tem multa?', expect: ['cc_571'] },
  { q: 'My lease ended but I kept living in the house. What happens now?', expect: ['cc_574', 'cc_573'] },
  // consumer
  { q: 'Comprei um produto pela internet e quero devolver. Tenho quantos dias para desistir?', expect: ['cdc_49'] },
  { q: 'The phone I bought has a defect. Who is responsible and how long do I have to complain?', expect: ['cdc_18', 'cdc_26'] },
  { q: 'A empresa de cobrança me ameaça e me constrange. Isso é permitido?', expect: ['cdc_42'] },
  { q: 'Fui cobrado a mais no cartão. Tenho direito a receber em dobro?', expect: ['cdc_42'] },
  { q: 'A loja anunciou um preço mas se recusa a vender por esse valor', expect: ['cdc_35'] },
  // police
  { q: 'A polícia pode entrar na minha casa sem mandado?', expect: ['cf_5'] },
  { q: 'Can I stay silent if the police arrest me?', expect: ['cf_5'] },
  { q: 'Fui preso em flagrante, quais são meus direitos?', expect: ['cf_5'] },
  { q: 'What happens if I insult a police officer?', expect: ['cp_331'] },
  { q: 'Posso ser preso por desacatar um policial?', expect: ['cp_331'] },
  // immigration
  { q: 'Estrangeiros que moram no Brasil têm os mesmos direitos que os brasileiros?', expect: ['cf_5'] },
  { q: 'How can a foreigner become a Brazilian citizen?', expect: ['cf_12'] },
  { q: 'Meu filho nasceu no Brasil e sou estrangeiro. Ele é brasileiro?', expect: ['cf_12'] },
]

// Written after tuning ended; never used to change the search
const HOLDOUT = [
  { q: 'Meu patrão pode me obrigar a trabalhar à noite sem pagar adicional?', expect: ['clt_73'] },
  { q: 'Can I cancel a purchase I made over the phone?', expect: ['cdc_49'] },
  { q: 'O locador pode retomar o imóvel antes do fim do contrato?', expect: ['cc_571'] },
  { q: 'Will I be arrested if I threaten someone?', expect: ['cp_147'] },
  { q: 'Um estrangeiro expulso do país pode voltar?', expect: ['cp_338'] },
  { q: 'I work nights on a weekly rotating shift in Brazil. Do I get the night premium?', expect: ['clt_73'] },
]

const set = process.argv[2] === 'holdout' ? HOLDOUT : TUNING
const all = assistantCodes(codes)
let top1 = 0
let top8 = 0
for (const { q, expect } of set) {
  const found = findInCodes(q, 'BR', all)
  const rank = found.findIndex(a => expect.includes(a.id)) + 1
  if (rank === 1) top1++
  if (rank > 0) top8++
  console.log(`${rank ? (rank === 1 ? 'TOP ' : `#${rank}  `) : 'MISS'}  ${q}\n      want ${expect.join('/')}  got ${found.slice(0, 8).map(a => a.id).join(' ') || '(nothing)'}`)
}
console.log(`\n${set === HOLDOUT ? 'holdout' : 'tuning'}: ${top8}/${set.length} within the 8 sent to the AI, ${top1}/${set.length} ranked first`)
