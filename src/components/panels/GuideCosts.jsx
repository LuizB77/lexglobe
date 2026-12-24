import { useState } from 'react'
import { Source } from './CountryGuidePanel'

const HOMES = [
  ['studio', 'Studio'],
  ['one', 'One bedroom'],
  ['three', 'Three bedrooms'],
]

function Choice({ pressed, onClick, children }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`min-h-[44px] px-3 rounded-xl text-sm border transition-colors ${
        pressed
          ? 'text-white bg-[#6B8CAE]/30 border-[#6B8CAE]'
          : 'text-white/80 bg-white/[0.07] border-white/15 hover:bg-white/15'
      }`}
    >
      {children}
    </button>
  )
}

export default function GuideCosts({ costs, country }) {
  const [cityIndex, setCityIndex] = useState(0)
  // Leave out home sizes that no city here has a price for
  const homes = HOMES.filter(([key]) => costs.cities.some(c => c[key]))
  const [home, setHome] = useState(homes.some(([key]) => key === 'one') ? 'one' : homes[0]?.[0])
  const [pay, setPay] = useState('')

  const city = costs.cities[cityIndex]
  const money = value =>
    new Intl.NumberFormat('en', { style: 'currency', currency: country.currency, maximumFractionDigits: 0 }).format(value)

  const rows = [
    ['Rent', city[home]],
    ['Food for one', costs.food],
    ['Utilities', costs.utilities],
    [costs.transport_label || 'Getting around', costs.transport],
  ]
  const total = rows.reduce((sum, [, value]) => sum + (value || 0), 0)
  // A cost of 0 means it is free, such as public transport in Luxembourg
  const known = value => value != null
  const complete = rows.every(([, value]) => known(value))
  const income = Number(pay) || city.pay
  const left = income ? income - total : null

  return (
    <div className="pt-4">
      <div className="flex flex-wrap gap-2">
        {costs.cities.map((c, i) => (
          <Choice key={c.name} pressed={i === cityIndex} onClick={() => setCityIndex(i)}>{c.name}</Choice>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 mt-2">
        {homes.map(([key, label]) => (
          <Choice key={key} pressed={key === home} onClick={() => setHome(key)}>{label}</Choice>
        ))}
      </div>

      <dl className="mt-4 text-sm tabular-nums">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-2 border-b border-white/10">
            <dt className="text-white/80">{label}</dt>
            <dd className={known(value) ? 'text-white' : 'text-white/60'}>
              {value === 0 ? 'Free' : known(value) ? money(value) : 'No reliable price found'}
            </dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 py-3 text-base font-bold text-white">
          <dt>{complete ? 'Each month' : 'Each month, known costs only'}</dt>
          <dd>{money(total)}</dd>
        </div>
      </dl>
      {costs.per_usd > 0 && country.currency !== 'USD' && (
        <p className="text-xs text-white/60">
          About {new Intl.NumberFormat('en', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(total / costs.per_usd)} at{' '}
          {costs.per_usd} {country.currency} to the dollar
        </p>
      )}

      <label className="block mt-5">
        <span className="block text-xs text-white/60 mb-1">Your monthly take-home pay, in {country.currency}</span>
        <input
          type="number"
          inputMode="numeric"
          min="0"
          value={pay}
          placeholder={city.pay ? `Typical here: ${city.pay}` : ''}
          onChange={e => setPay(e.target.value)}
          className="w-full min-h-[44px] rounded-xl px-3 text-base sm:text-sm text-white placeholder-white/50
            bg-white/[0.07] border border-white/15 focus:outline-none focus:border-[#6B8CAE]"
        />
      </label>
      {left !== null && (
        <p className="mt-2 text-sm font-semibold text-white">
          {money(Math.abs(left))} {left >= 0 ? 'left over' : 'short'} each month
          {pay ? '' : ' on typical pay'}
          {complete ? '' : ', not counting the prices we could not find'}
        </p>
      )}
      {[city.pay && costs.pay_note, costs.note].filter(Boolean).map(note => (
        <p key={note} className="mt-2 text-xs text-white/60 leading-relaxed">{note}</p>
      ))}

      <h3 className="mt-5 text-xs font-semibold text-[#9DB8D2]">Sources</h3>
      <ul className="text-xs text-white/80">
        {costs.sources.map(s => (
          <li key={s.what} className="py-1">{s.what}: <Source url={s.url} /></li>
        ))}
      </ul>
    </div>
  )
}
