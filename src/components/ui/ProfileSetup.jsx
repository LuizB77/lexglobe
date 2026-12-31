import { useState } from 'react'
import { useAuth } from '../../context/AuthContext'

const COUNTRIES = [
  { code: 'BR', label: 'Brazil', flag: '🇧🇷' },
  { code: 'PT', label: 'Portugal', flag: '🇵🇹' },
  { code: 'ES', label: 'Spain', flag: '🇪🇸' },
  { code: 'US', label: 'USA', flag: '🇺🇸' },
]

const REASONS = [
  { id: 'travel', emoji: '🧳', label: "I'm traveling" },
  { id: 'immigrant', emoji: '🌎', label: "I'm an immigrant" },
  { id: 'studying', emoji: '📚', label: "I'm studying law" },
  { id: 'business', emoji: '💼', label: 'Business & work' },
]

const primaryClass = `w-full py-3 rounded-xl border border-[#6B8CAE]/60 bg-[#6B8CAE]/15
  text-[#6B8CAE] font-semibold hover:bg-[#6B8CAE]/25 hover:border-[#6B8CAE]/80
  transition-all backdrop-blur-sm text-sm`

const quietClass = 'text-xs text-white/50 hover:text-white/70 transition-colors py-1'

// There are no accounts on LexGlobe. This keeps a name and interests in this
// browser only, so it must never ask for an email or a password.
export default function ProfileSetup({ countryName, countryCode, onDone, onSkip }) {
  const { user, saveProfile } = useAuth()
  const [step, setStep] = useState(user ? 'interests' : 'name')
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [selectedCountries, setSelectedCountries] = useState(countryCode ? [countryCode] : [])
  const [selectedReason, setSelectedReason] = useState('')

  function handleName() {
    if (!name.trim()) { setError('Please enter a name'); return }
    setStep('interests')
  }

  // Saved at the end: saving the name sooner would close this in the middle
  function handleFinish() {
    if (!user) saveProfile(name.trim())
    localStorage.setItem('lexglobe_preferences', JSON.stringify({
      countries: selectedCountries,
      reason: selectedReason,
    }))
    onDone()
  }

  function toggleCountry(code) {
    setSelectedCountries(prev =>
      prev.includes(code) ? prev.filter(c => c !== code) : [...prev, code]
    )
  }

  if (step === 'name') {
    return (
      <>
        <div className="text-center mb-7">
          <div className="text-3xl mb-3">🌐</div>
          <h2 className="text-2xl font-bold text-white">
            {countryName ? `Before you explore ${countryName}` : 'Make it yours'}
          </h2>
          <p className="text-sm text-white/60 mt-1">
            What should we call you? No account or password: your name stays in this browser.
          </p>
        </div>

        <div className="flex flex-col gap-2.5">
          <input
            type="text"
            value={name}
            onChange={e => { setName(e.target.value); setError('') }}
            onKeyDown={e => e.key === 'Enter' && handleName()}
            placeholder="Your name"
            aria-label="Your name"
            autoComplete="given-name"
            maxLength={60}
            className="w-full bg-white/10 border border-white/15 text-white placeholder-white/40
              rounded-xl px-4 py-3 focus:border-white/30 focus:outline-none text-sm transition-colors"
          />
          {error && <p className="text-xs text-red-400 px-1">{error}</p>}
          <button onClick={handleName} className={`${primaryClass} mt-1`}>Continue →</button>
        </div>

        <div className="text-center mt-4">
          <button onClick={onSkip} className={quietClass}>Continue without a name</button>
        </div>
      </>
    )
  }

  return (
    <>
      <div className="mb-7">
        <h2 className="text-2xl font-bold text-white">What interests you?</h2>
        <p className="text-sm text-white/50 mt-1">Personalize your LexGlobe experience</p>
      </div>

      <div className="mb-6">
        <p className="text-xs text-white/40 uppercase tracking-widest mb-3">Which countries?</p>
        <div className="flex flex-wrap gap-2">
          {COUNTRIES.map(c => {
            const sel = selectedCountries.includes(c.code)
            return (
              <button
                key={c.code}
                onClick={() => toggleCountry(c.code)}
                aria-pressed={sel}
                className="flex items-center gap-1.5 px-4 py-2 rounded-full text-sm
                  font-medium transition-all"
                style={{
                  background: sel ? 'rgba(107,140,174,0.20)' : 'rgba(255,255,255,0.10)',
                  border: `1px solid ${sel ? '#6B8CAE' : 'rgba(255,255,255,0.15)'}`,
                  color: sel ? '#6B8CAE' : 'rgba(255,255,255,0.70)',
                }}
              >
                <span>{c.flag}</span>
                <span>{c.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="mb-7">
        <p className="text-xs text-white/40 uppercase tracking-widest mb-3">What brings you here?</p>
        <div className="grid grid-cols-2 gap-2">
          {REASONS.map(r => {
            const sel = selectedReason === r.id
            return (
              <button
                key={r.id}
                onClick={() => setSelectedReason(sel ? '' : r.id)}
                aria-pressed={sel}
                className="flex flex-col items-center p-4 rounded-2xl transition-all"
                style={{
                  background: sel ? 'rgba(107,140,174,0.15)' : 'rgba(255,255,255,0.05)',
                  border: `1px solid ${sel ? 'rgba(107,140,174,0.60)' : 'rgba(255,255,255,0.10)'}`,
                }}
              >
                <span className="text-3xl">{r.emoji}</span>
                <span className="text-white/80 text-xs mt-2 font-medium text-center leading-tight">
                  {r.label}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <button onClick={handleFinish} className={`${primaryClass} mb-3`}>Finish →</button>
      <div className="text-center">
        <button onClick={handleFinish} className={quietClass}>Skip for now</button>
      </div>
    </>
  )
}
