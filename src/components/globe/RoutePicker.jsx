import CountryOptions from '../ui/CountryOptions'
import Flag from '../ui/Flag'
import { WORLD, getCountry, inSentence, levelOf } from '../../utils/guides'

const MOST_DETAIL = WORLD.filter(c => levelOf(c.code) !== 'basic').slice(0, 6)

function CountrySelect({ label, value, taken, byLevel, onChange }) {
  return (
    <label className="block flex-1 min-w-0">
      <span className="block text-[10px] uppercase tracking-widest text-white/50 mb-1">
        {label}
      </span>
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        className="w-full min-h-[44px] rounded-xl px-1 sm:px-2 text-base sm:text-sm text-white
          bg-white/[0.07] border border-white/15 outline-none cursor-pointer
          focus:border-[#6B8CAE]"
      >
        <option value="" className="bg-[#0d1117]">Choose…</option>
        <CountryOptions taken={taken} byLevel={byLevel} />
      </select>
    </label>
  )
}

export default function RoutePicker({ from, to, onChange, showAction = false, onOpenRoute, onOpenGuide }) {
  const fromName = getCountry(from)?.name
  const toName = getCountry(to)?.name
  const canOpenRoute = Boolean(showAction && fromName && toName && from !== to)
  // With only a destination there is no flight to wait for
  const canOpenGuide = Boolean(toName && !fromName)

  return (
    // Wrapper ignores pointer events so the globe stays draggable around the card
    <div className="absolute top-16 left-0 right-0 z-10 flex flex-col items-center gap-2 px-2 sm:px-3 pointer-events-none">
      <div
        role="group"
        aria-label="Plan a route"
        className="pointer-events-auto flex items-end gap-1 sm:gap-2 w-full max-w-md
          rounded-2xl p-2 sm:p-3 shadow-2xl"
        style={{
          background: 'rgba(5,10,20,0.60)',
          backdropFilter: 'blur(20px)',
          border: '1px solid rgba(255,255,255,0.15)',
        }}
      >
        <CountrySelect label="From" value={from} taken={to} onChange={code => onChange({ from: code, to })} />
        <span aria-hidden="true" className="hidden min-[360px]:inline pb-3 text-[#6B8CAE]">→</span>
        <CountrySelect label="To" value={to} taken={from} byLevel onChange={code => onChange({ from, to: code })} />
        {(from || to) && (
          <button
            type="button"
            aria-label="Clear route"
            onClick={() => onChange({ from: '', to: '' })}
            className="shrink-0 w-11 h-11 rounded-xl text-sm text-[#6B8CAE]
              border border-[#6B8CAE]/40 bg-[#6B8CAE]/10 hover:bg-[#6B8CAE]/25"
          >
            ✕
          </button>
        )}
      </div>

      {!from && !to && (
        <div
          className="flex flex-col items-center px-3 py-2 rounded-2xl text-xs text-white/90"
          style={{ background: 'rgba(5,10,20,0.75)', backdropFilter: 'blur(20px)' }}
        >
          <p>Every country has a guide. Tap one, or pick a route.</p>
          <div className="flex items-center text-white/70">
            <span className="mr-1">Most detail:</span>
            {MOST_DETAIL.map(c => (
              <button
                key={c.code}
                type="button"
                title={c.name}
                aria-label={`Open the guide to ${inSentence(c)}`}
                onClick={() => onOpenGuide(c.code)}
                className="pointer-events-auto flex items-center justify-center w-10 h-10 rounded-lg hover:bg-white/15"
              >
                <Flag code={c.code} width={24} />
              </button>
            ))}
          </div>
        </div>
      )}

      {(canOpenRoute || canOpenGuide) && (
        <button
          type="button"
          onClick={onOpenRoute}
          className="pointer-events-auto px-4 py-2 rounded-full text-xs sm:text-sm font-semibold
            text-[#6B8CAE] border border-[#6B8CAE] transition-colors"
          style={{
            background: 'rgba(5,10,20,0.82)',
            backdropFilter: 'blur(20px)',
          }}
          onMouseEnter={e => (e.currentTarget.style.background = 'rgba(107,140,174,0.22)')}
          onMouseLeave={e => (e.currentTarget.style.background = 'rgba(5,10,20,0.82)')}
        >
          {canOpenRoute ? `See what you need: ${fromName} → ${toName}` : `Open the guide to ${inSentence(getCountry(to))}`}
        </button>
      )}
    </div>
  )
}
