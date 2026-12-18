// Scores which articles the AI assistant gets for everyday Brazil questions.
// No AI or API calls: it runs the same findInCodes() the assistant page uses.
//   node scripts/eval-assistant-search.mjs            tuning set
//   node scripts/eval-assistant-search.mjs holdout    questions not used while tuning
//   node scripts/eval-assistant-search.mjs us         US immigration set (Title 8), in English, Portuguese, Spanish
//   node scripts/eval-assistant-search.mjs us holdout
import fs from 'node:fs'
import { findInCodes, assistantCodes } from '../src/utils/articleFinder.js'

const FILES = {
  constituicao: 'brazil/constituicao', codigoPenal: 'brazil/codigoPenal', codigoCivil: 'brazil/codigoCivil',
  clt: 'brazil/clt', eca: 'brazil/eca', cdc: 'brazil/cdc', leiInquilinato: 'brazil/leiInquilinato',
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
  // Lei do Inquilinato (Lei 8.245/1991). Each expected article was read in src/data/brazil/leiInquilinato.json:
  // 46 (30-month leases end without notice), 38 (cash deposit up to three months), 27 (tenant's right of
  // first refusal), 4 (returning the property early, proportional penalty)
  { q: 'Meu contrato de aluguel residencial tem 30 meses. Quando o prazo acaba, o locador precisa me avisar para eu sair?', expect: ['li_46'] },
  { q: 'Quanto o locador pode exigir de caução em dinheiro no aluguel?', expect: ['li_38'] },
  { q: 'My landlord wants to sell the apartment I rent. Do I have the right to buy it first?', expect: ['li_27'] },
  { q: 'O locatário paga multa se devolver o imóvel antes de acabar o contrato de locação?', expect: ['li_4'] },
  // Were the first holdout pair; now tuned on (article 13: lending or subletting needs the landlord's prior
  // written consent; article 63: 30 days to leave after an eviction judgment)
  { q: 'Posso emprestar para um amigo o apartamento que eu alugo?', expect: ['li_13'] },
  { q: 'The judge ruled in favor of my landlord. How many days do I have to move out?', expect: ['li_63', 'li_62'] },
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
  // Lei do Inquilinato: 20 (the landlord may not demand rent paid in advance), 6 (a tenant ends an open-ended
  // lease with 30 days' written notice). Written after the last rent wording change; never used to change the search.
  { q: 'Can a landlord in Brazil demand that I pay several months of rent in advance?', expect: ['li_20'] },
  { q: 'Quanto tempo de aviso preciso dar para encerrar um aluguel sem prazo determinado?', expect: ['li_6'] },
]

// US immigration questions. Each expected section was read in
// src/data/usa/title8Immigration.json before being listed: 1227 (deportable
// aliens, incl. (C) failure to maintain nonimmigrant status), 1427
// (requirements of naturalization), 1158 (asylum), 1101 (definitions; (F) is
// the student visa), 1324a (unauthorized alien = not authorized to be
// employed), 1151 (immediate relatives incl. spouses of citizens), 1186a
// (conditional residence for spouses), 1182 part 2 ((B) unlawfully present).
const US_FILES = ['usConstitution', 'title18Criminal', 'title42CivilRights', 'title29Labor', 'title26Tax', 'title15Commerce',
  'title8Immigration', 'title20Education', 'title31Finance', 'title49Transportation']
const US_TUNING = [
  { q: 'Which immigrants can be deported from the United States?', expect: ['t8_1227'] },
  { q: 'Quais estrangeiros podem ser deportados dos Estados Unidos?', expect: ['t8_1227'] },
  { q: '¿Qué hace que un inmigrante sea deportable en Estados Unidos?', expect: ['t8_1227'] },
  { q: 'What are the requirements to become a naturalized US citizen?', expect: ['t8_1427'] },
  { q: 'Quais os requisitos para me naturalizar cidadão americano?', expect: ['t8_1427'] },
  { q: '¿Qué requisitos necesito para naturalizarme como ciudadano estadounidense?', expect: ['t8_1427'] },
  { q: 'Who is eligible to apply for asylum in the US?', expect: ['t8_1158'] },
  { q: 'Como pedir asilo nos Estados Unidos?', expect: ['t8_1158'] },
  { q: 'What happens if I overstay my visa in the US?', expect: ['t8_1227', 't8_1182_p2'] },
  { q: '¿Qué es una visa de estudiante y quién puede obtenerla en Estados Unidos?', expect: ['t8_1101'] },
  { q: 'Preciso de permissão de trabalho para um estrangeiro trabalhar nos EUA?', expect: ['t8_1324a_p2', 't8_1324a'] },
  { q: 'Can I get a green card if I marry a US citizen?', expect: ['t8_1151', 't8_1186a'] },
]
// Written before tuning started and run only to report; never used to change the search
const US_HOLDOUT = [
  { q: 'Fiquei além do prazo do meu visto, posso ser impedido de voltar aos EUA?', expect: ['t8_1182_p2', 't8_1227'] },
  { q: '¿Cómo consigo la green card si me caso con un ciudadano americano?', expect: ['t8_1151', 't8_1186a'] },
  { q: 'How long must I have lived in the country before I can apply for citizenship?', expect: ['t8_1427'] },
  { q: 'Um imigrante pode ser deportado por cometer um crime?', expect: ['t8_1227'] },
]

const isUS = process.argv.slice(2).includes('us')
const isHoldout = process.argv.slice(2).includes('holdout')
const country = isUS ? 'US' : 'BR'
const HOLD = isUS ? US_HOLDOUT : HOLDOUT
const set = isHoldout ? HOLD : isUS ? US_TUNING : TUNING
if (isUS) {
  for (const key of Object.keys(codes)) delete codes[key]
  for (const f of US_FILES) codes[f] = JSON.parse(fs.readFileSync(new URL(`../src/data/usa/${f}.json`, import.meta.url)))
}
const all = assistantCodes(codes)
let top1 = 0
let top8 = 0
for (const { q, expect } of set) {
  const found = findInCodes(q, country, all)
  const rank = found.findIndex(a => expect.includes(a.id)) + 1
  if (rank === 1) top1++
  if (rank > 0) top8++
  console.log(`${rank ? (rank === 1 ? 'TOP ' : `#${rank}  `) : 'MISS'}  ${q}\n      want ${expect.join('/')}  got ${found.slice(0, 8).map(a => a.id).join(' ') || '(nothing)'}`)
}
console.log(`\n${isUS ? 'US ' : ''}${isHoldout ? 'holdout' : 'tuning'}: ${top8}/${set.length} within the 8 sent to the AI, ${top1}/${set.length} ranked first`)
