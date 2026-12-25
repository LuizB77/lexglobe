import { useState } from 'react'
import { Source } from './CountryGuidePanel'
import { inSentence } from '../../utils/guides'

const SOURCES = [
  ['Price levels', 'https://github.com/datasets/ppp', 'World Bank, through datasets/ppp'],
  ['Exchange rates, income, inflation, unemployment', 'https://github.com/factbook/factbook.json', 'The World Factbook'],
]

function compare(ratio, home) {
  const name = inSentence(home)
  if (Math.abs(ratio - 1) < 0.05) return `Prices are about the same as in ${name}`
  if (ratio >= 2) return `Prices are about ${ratio.toFixed(1)} times those in ${name}`
  return `Prices are about ${Math.round(Math.abs(ratio - 1) * 100)}% ${ratio < 1 ? 'lower' : 'higher'} than in ${name}`
}

export default function BasicCosts({ costs, country }) {
  const { ratio, home, homeIncome, income, food, inflation, unemployment } = costs
  const [spend, setSpend] = useState('')

  const format = (value, currency) =>
    new Intl.NumberFormat('en', { style: 'currency', currency, maximumFractionDigits: 0 }).format(value)
  const amount = Number(spend) > 0 ? Number(spend) : 1000

  const rows = [
    income && ['Yearly output per person', `${format(income[0], 'USD')} (${income[1]})`],
    income && homeIncome && home.code !== country.code && [`Same figure for ${inSentence(home)}`, `${format(homeIncome[0], 'USD')} (${homeIncome[1]})`],
    food && ['Share of spending on food', `${food}%`],
    inflation && ['Prices rose in a year', `${inflation[0]}% (${inflation[1]})`],
    unemployment && ['Unemployment', `${unemployment[0]}% (${unemployment[1]})`],
  ].filter(Boolean)

  return (
    <div className="pt-4">
      {ratio ? (
        <>
          <p className="text-base font-semibold text-white">{compare(ratio, home)}</p>
          <label className="block mt-4">
            <span className="block text-xs text-white/60 mb-1">
              What you spend each month in {inSentence(home)}, in {home.currency}
            </span>
            <input
              type="number"
              inputMode="numeric"
              min="0"
              value={spend}
              placeholder="1000"
              onChange={e => setSpend(e.target.value)}
              className="w-full min-h-[44px] rounded-xl px-3 text-base sm:text-sm text-white placeholder-white/50
                bg-white/[0.07] border border-white/15 focus:outline-none focus:border-[#6B8CAE]"
            />
          </label>
          <p className="mt-2 text-sm text-white/80" aria-live="polite">
            The same life would cost about{' '}
            <strong className="text-white">{format(amount * ratio, home.currency)}</strong> in {inSentence(country)}.
          </p>
          <p className="mt-2 text-xs text-white/60 leading-relaxed">
            A rough guide from national averages. Rent in big cities, and imported goods, can cost much more.
          </p>
        </>
      ) : (
        <p className="text-sm text-white/80 leading-relaxed">
          We found no dependable price comparison for {inSentence(country)}. Ask people who live there about rent and
          food before you set a budget.
        </p>
      )}

      {rows.length > 0 && (
        <dl className="mt-5 text-sm tabular-nums">
          {rows.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-4 py-2 border-b border-white/10">
              <dt className="text-white/80">{label}</dt>
              <dd className="text-white text-right">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {income && (
        <p className="mt-2 text-xs text-white/60 leading-relaxed">
          Output per person is adjusted for local prices. It shows how rich a country is, not what a job pays.
        </p>
      )}

      <h3 className="mt-5 text-xs font-semibold text-[#9DB8D2]">Sources</h3>
      <ul className="text-xs text-white/80">
        {SOURCES.map(([what, url, label]) => (
          <li key={url} className="py-1">{what}: <Source url={url} label={label} /></li>
        ))}
      </ul>
    </div>
  )
}
