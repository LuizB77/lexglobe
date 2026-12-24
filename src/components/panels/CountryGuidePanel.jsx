import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { X } from 'lucide-react'
import Flag from '../ui/Flag'
import CountryOptions from '../ui/CountryOptions'
import GuideCosts from './GuideCosts'
import { GUIDE_COUNTRIES, LIBRARY_CODES, getCountry, loadGuide, passportsFor } from '../../utils/guides'

const STAGES = ['Before you leave', 'On arrival', 'First 90 days', 'Ongoing']
const TABS = ['Visas', 'Steps', 'Rules', 'Costs']

const formatDate = iso =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

function readTicks(key) {
  try {
    return JSON.parse(localStorage.getItem(key)) || {}
  } catch {
    return {}
  }
}

export function Source({ url, label }) {
  const { protocol, hostname } = new URL(url)
  if (protocol !== 'https:') return null
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-block py-1 text-xs text-[#9DB8D2] underline underline-offset-2 break-words hover:text-white"
    >
      {label || hostname.replace(/^www\./, '')}
    </a>
  )
}

function Item({ title, who, text, url }) {
  return (
    <li className="py-3 border-b border-white/10 last:border-0">
      <h4 className="text-sm font-semibold text-white">{title}</h4>
      {who && <p className="text-xs text-white/60 mt-0.5">For: {who}</p>}
      <p className="text-sm text-white/80 leading-relaxed mt-1">{text}</p>
      <Source url={url} />
    </li>
  )
}

function Steps({ steps, storageKey }) {
  const [ticks, setTicks] = useState(() => readTicks(storageKey))

  function toggle(title) {
    const next = { ...ticks, [title]: !ticks[title] }
    setTicks(next)
    localStorage.setItem(storageKey, JSON.stringify(next))
  }

  return STAGES.map(stage => {
    const list = steps.filter(s => s.stage === stage)
    if (list.length === 0) return null
    return (
      <section key={stage} className="mt-4">
        <h3 className="text-xs font-semibold text-[#9DB8D2]">{stage}</h3>
        <ul>
          {list.map(step => (
            <li key={step.title} className="py-3 border-b border-white/10 last:border-0">
              <label className="flex gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(ticks[step.title])}
                  onChange={() => toggle(step.title)}
                  className="mt-0.5 h-5 w-5 flex-shrink-0 accent-[#6B8CAE]"
                />
                <span className="text-sm font-semibold text-white">{step.title}</span>
              </label>
              <div className="pl-8">
                <p className="text-sm text-white/80 leading-relaxed mt-1">{step.text}</p>
                <Source url={step.url} />
              </div>
            </li>
          ))}
        </ul>
      </section>
    )
  })
}

function CountryButton({ country, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-2 min-h-[44px] px-3 rounded-xl text-sm text-white
        bg-white/[0.07] border border-white/15 hover:bg-white/15 transition-colors"
    >
      <Flag code={country.code} width={22} />
      {country.name}
    </button>
  )
}

// Shown when a tab has nothing for this pair, with a way on to what does exist
function NotWritten({ country, routeOnly, onFromChange, onCountryChange }) {
  const passports = routeOnly ? passportsFor(country.code) : []
  const ready = GUIDE_COUNTRIES.filter(c => c.code !== country.code)
  return (
    <div className="py-5">
      <p className="text-sm text-white/80 leading-relaxed">
        {routeOnly
          ? `Visas and steps depend on your passport, and they are not written yet for this one.`
          : `The ${country.name} guide is not written yet.`}
      </p>
      {passports.length > 0 && (
        <>
          <p className="text-xs text-white/60 mt-4 mb-2">Ready for {country.name} with a passport from</p>
          <div className="flex flex-wrap gap-2">
            {passports.map(c => <CountryButton key={c.code} country={c} onClick={() => onFromChange(c.code)} />)}
          </div>
        </>
      )}
      {!routeOnly && ready.length > 0 && (
        <>
          <p className="text-xs text-white/60 mt-4 mb-2">Guides you can read now</p>
          <div className="flex flex-wrap gap-2">
            {ready.map(c => <CountryButton key={c.code} country={c} onClick={() => onCountryChange(c.code)} />)}
          </div>
        </>
      )}
    </div>
  )
}

export default function CountryGuidePanel({ code, from, onFromChange, onCountryChange, onClose }) {
  const navigate = useNavigate()
  const country = getCountry(code)
  const pair = `${from}-${code}`
  const [loaded, setLoaded] = useState({ pair: null })
  const [chosenTab, setTab] = useState(null)

  useEffect(() => {
    let cancelled = false
    loadGuide(from, code)
      .then(guide => { if (!cancelled) setLoaded({ pair, ...guide }) })
      .catch(() => { if (!cancelled) setLoaded({ pair, failed: true }) })
    return () => { cancelled = true }
  }, [from, code, pair])

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const loading = loaded.pair !== pair
  const { country: guide, route, failed } = loading ? {} : loaded
  const written = Boolean(guide || route)
  const tab = chosenTab ?? (route ? 'Visas' : 'Rules')
  const facts = [
    ['Capital', country.capital],
    ['Money', `${country.currencyName} (${country.currency})`],
    ['Languages', country.languages.join(', ')],
  ].filter(([, value]) => value)

  const updated = tab === 'Visas' || tab === 'Steps' ? route?.updated : guide?.updated
  const missing = routeOnly => (
    <NotWritten
      country={country}
      routeOnly={routeOnly}
      onFromChange={onFromChange}
      onCountryChange={onCountryChange}
    />
  )

  return (
    <aside
      aria-label={`${country.name} guide`}
      className="absolute right-0 bottom-0 top-[54px] w-full sm:w-[26rem] z-30 flex flex-col
        bg-[#070d18]/95 backdrop-blur-md border-l border-white/10 shadow-2xl"
    >
      <header className="p-5 border-b border-white/10">
        <div className="flex items-start gap-4">
          <Flag code={code} width={64} className="ring-1 ring-white/15" />
          <h2 className="flex-1 min-w-0 text-xl font-bold text-white leading-tight self-center">{country.name}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-11 h-11 -mt-1 -mr-2 flex items-center justify-center rounded-full
              text-white/60 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          {facts.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-white/60">{label}</dt>
              <dd className="text-white/90">{value}</dd>
            </div>
          ))}
        </dl>
        <label className="block mt-4">
          <span className="block text-xs text-white/60 mb-1">Your passport</span>
          <select
            value={from}
            onChange={e => onFromChange(e.target.value)}
            className="w-full min-h-[44px] rounded-xl px-2 text-base sm:text-sm text-white
              bg-white/[0.07] border border-white/15 cursor-pointer focus:outline-none focus:border-[#6B8CAE]"
          >
            <CountryOptions taken={code} />
          </select>
        </label>
        {LIBRARY_CODES.includes(code) && (
          <button
            type="button"
            onClick={() => navigate(`/library/${code}`)}
            className="w-full min-h-[44px] mt-3 rounded-xl text-sm font-semibold text-white
              border border-[#6B8CAE]/60 bg-[#6B8CAE]/15 hover:bg-[#6B8CAE]/30 transition-colors"
          >
            Open the {country.name} law library
          </button>
        )}
      </header>

      <div className="flex-1 overflow-y-auto px-5 pb-8">
        {loading && <p className="py-5 text-sm text-white/60">Loading the guide…</p>}
        {failed && <p className="py-5 text-sm text-white/80">The guide did not load. Close it and try again.</p>}
        {!loading && !failed && !written && missing(false)}
        {written && (
          <>
            <p className="mt-4 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
              <strong>AI draft, not legal advice.</strong> No lawyer has checked it. Open the source before you act.
            </p>
            <div role="tablist" aria-label="Guide sections" className="flex mt-3 border-b border-white/10">
              {TABS.map(name => (
                <button
                  key={name}
                  type="button"
                  role="tab"
                  aria-selected={name === tab}
                  onClick={() => setTab(name)}
                  className={`flex-1 min-h-[44px] text-sm font-semibold border-b-2 transition-colors ${
                    name === tab ? 'text-white border-[#6B8CAE]' : 'text-white/60 border-transparent hover:text-white'
                  }`}
                >
                  {name}
                </button>
              ))}
            </div>

            <div role="tabpanel" aria-label={tab}>
              {tab === 'Visas' && (route?.visa ? (
                <ul>
                  <Item title="Visiting first" {...route.visa.entry} />
                  {route.visa.paths.map(p => <Item key={p.name} title={p.name} {...p} />)}
                </ul>
              ) : missing(true))}
              {tab === 'Steps' && (route?.steps
                ? <Steps key={pair} steps={route.steps} storageKey={`lexglobe_steps_${pair}`} />
                : missing(true))}
              {tab === 'Rules' && (guide?.rules ? (
                <ul>{guide.rules.map(r => <Item key={r.topic} title={r.topic} {...r} />)}</ul>
              ) : missing(false))}
              {tab === 'Costs' && (guide?.costs
                ? <GuideCosts key={code} costs={guide.costs} country={country} />
                : missing(false))}
            </div>
            {updated && <p className="mt-4 text-xs text-white/60">Written {formatDate(updated)}</p>}
          </>
        )}
        <p className="mt-6 text-xs text-white/50 leading-relaxed">
          Country facts from{' '}
          <Source url="https://github.com/mledoze/countries" label="mledoze/countries" /> (ODbL).
        </p>
      </div>
    </aside>
  )
}
