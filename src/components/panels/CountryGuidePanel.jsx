import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { X } from 'lucide-react'
import Flag from '../ui/Flag'
import CountryOptions from '../ui/CountryOptions'
import GuideCosts from './GuideCosts'
import BasicCosts from './BasicCosts'
import { LEVELS, LIBRARY_CODES, getCountry, levelOf, loadGuide } from '../../utils/guides'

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

function Item({ title, who, text, note, url, source, apply, checked }) {
  return (
    <li className="py-3 border-b border-white/10 last:border-0">
      <h4 className="text-sm font-semibold text-white">{title}</h4>
      {who && <p className="text-xs text-white/60 mt-0.5">For: {who}</p>}
      <p className="text-sm text-white/80 leading-relaxed mt-1">{text}</p>
      {note && <p className="text-xs text-white/60 leading-relaxed mt-1">{note}</p>}
      <div className="flex flex-wrap items-center gap-x-4">
        {url && <Source url={url} label={source} />}
        {apply && apply !== url && <Source url={apply} label="Apply on the official site" />}
        {checked && <span className="text-xs text-white/60">Checked {formatDate(checked)}</span>}
      </div>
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
                {step.url && <Source url={step.url} />}
              </div>
            </li>
          ))}
        </ul>
      </section>
    )
  })
}

const BADGES = {
  library: 'border-white/40 text-white',
  full: 'border-[#7FD4FF]/60 text-[#7FD4FF]',
  basic: 'border-white/20 text-white/70',
}

// Says what a tab is based on
function TabNotice({ researched, borrowed }) {
  if (researched) {
    return (
      <p className="mt-4 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
        <strong>AI draft, not legal advice.</strong> No lawyer has checked it. Open the source before you act.
      </p>
    )
  }
  return (
    <p className="mt-4 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-xs text-white/80">
      <strong>Not legal advice.</strong>{' '}
      {borrowed
        ? 'The ways to stay were researched by AI, mostly for Brazilians. Prices and papers can be different for your passport.'
        : 'Built from public data.'}{' '}
      Open the source before you act.
    </p>
  )
}

export default function CountryGuidePanel({ code, from, onFromChange, onClose }) {
  const navigate = useNavigate()
  const country = getCountry(code)
  const pair = `${from}-${code}`
  const [loaded, setLoaded] = useState({ pair: null })
  const [tab, setTab] = useState('Visas')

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
  const { country: guide, route, basic, failed } = loading ? {} : loaded
  const level = levelOf(code)
  const facts = [
    ['Capital', country.capital],
    ['Money', `${country.currencyName} (${country.currency})`],
    ['Languages', country.languages.join(', ')],
  ].filter(([, value]) => value)

  const perPassport = tab === 'Visas' || tab === 'Steps'
  const file = perPassport ? route : guide
  // A researched file can leave a section out; public data fills it
  const researched = file?.[{ Visas: 'visa', Steps: 'steps', Rules: 'rules', Costs: 'costs' }[tab]]
  // Researched routes already list the agreements among the ways to stay
  const visa = basic && (route ? { ...basic.visa, agreements: [], ...route.visa } : basic.visa)

  return (
    <aside
      aria-label={`${country.name} guide`}
      className="absolute right-0 bottom-0 top-[54px] w-full sm:w-[26rem] z-30 flex flex-col
        bg-[#070d18]/95 backdrop-blur-md border-l border-white/10 shadow-2xl"
    >
      <header className="p-5 border-b border-white/10">
        <div className="flex items-start gap-4">
          <Flag code={code} width={64} className="ring-1 ring-white/15" />
          <div className="flex-1 min-w-0 self-center">
            <h2 className="text-xl font-bold text-white leading-tight">{country.name}</h2>
            <span className={`inline-block mt-1.5 px-2 py-0.5 rounded-full border text-xs ${BADGES[level]}`}>
              {LEVELS[level]}
            </span>
          </div>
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
        {basic && (
          <>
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
              <TabNotice researched={Boolean(researched)} borrowed={perPassport && basic.visa.borrowed} />
              {tab === 'Visas' && (
                <>
                  <h3 className="mt-5 text-xs font-semibold text-[#9DB8D2]">Visiting</h3>
                  <ul>
                    <Item title="Do you need a visa?" {...visa.entry} />
                    {visa.border.map(b => <Item key={b.title} {...b} />)}
                  </ul>
                  <h3 className="mt-5 text-xs font-semibold text-[#9DB8D2]">Staying to live</h3>
                  <ul>
                    {visa.agreements.map(a => <Item key={a.name + a.url} title={a.name} {...a} />)}
                    {visa.paths.map(p => <Item key={p.name} title={p.name} {...p} />)}
                  </ul>
                </>
              )}
              {tab === 'Steps' && (
                <Steps key={pair} steps={route?.steps ?? basic.steps} storageKey={`lexglobe_steps_${pair}`} />
              )}
              {tab === 'Rules' && (
                <ul>{(guide?.rules ?? basic.rules).map(r => <Item key={r.topic} title={r.topic} {...r} />)}</ul>
              )}
              {tab === 'Costs' && (guide?.costs
                ? <GuideCosts key={code} costs={guide.costs} country={country} />
                : <BasicCosts key={pair} costs={basic.costs} country={country} />)}
            </div>
            {researched && file.updated && <p className="mt-4 text-xs text-white/60">Written {formatDate(file.updated)}</p>}
          </>
        )}
        <p className="mt-6 text-xs text-white/50 leading-relaxed">
          Country facts from{' '}
          <Source url="https://github.com/mledoze/countries" label="mledoze/countries" /> (ODbL). Visit rules adapted from the{' '}
          <Source url="https://travelrequirements.info/data/" label="TravelRequirements.info Entry Requirements Dataset" />, AXG Sp. z o.o.{' '}
          (<Source url="https://creativecommons.org/licenses/by/4.0/" label="CC BY 4.0" />).
        </p>
      </div>
    </aside>
  )
}
