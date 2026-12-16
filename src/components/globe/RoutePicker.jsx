const COUNTRIES = [
  { code: 'BR', label: '🇧🇷 Brazil' },
  { code: 'PT', label: '🇵🇹 Portugal' },
  { code: 'ES', label: '🇪🇸 Spain' },
  { code: 'US', label: '🇺🇸 US' },
]

function CountrySelect({ label, value, taken, onChange }) {
  return (
    <label className="block min-w-0">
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
        {COUNTRIES.map(c => (
          <option key={c.code} value={c.code} disabled={c.code === taken} className="bg-[#0d1117]">
            {c.label}
          </option>
        ))}
      </select>
    </label>
  )
}

export default function RoutePicker({ from, to, onChange }) {
  return (
    // Wrapper ignores pointer events so the globe stays draggable around the card
    <div className="absolute top-16 left-0 right-0 z-10 flex justify-center px-3 pointer-events-none">
      <div
        role="group"
        aria-label="Plan a route"
        className="pointer-events-auto grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]
          items-end gap-2 w-full max-w-md rounded-2xl p-3 shadow-2xl"
        style={{
          background: 'rgba(5,10,20,0.60)',
          backdropFilter: 'blur(20px)',
          border: '1px solid rgba(255,255,255,0.15)',
        }}
      >
        <CountrySelect label="From" value={from} taken={to} onChange={code => onChange({ from: code, to })} />
        <span aria-hidden="true" className="pb-3 text-[#6B8CAE]">→</span>
        <CountrySelect label="To" value={to} taken={from} onChange={code => onChange({ from, to: code })} />
        {(from || to) && (
          <button
            type="button"
            onClick={() => onChange({ from: '', to: '' })}
            className="col-span-3 min-h-[44px] rounded-xl text-xs font-semibold text-[#6B8CAE]
              border border-[#6B8CAE]/40 bg-[#6B8CAE]/10 hover:bg-[#6B8CAE]/25"
          >
            Clear route ✕
          </button>
        )}
      </div>
    </div>
  )
}
