import { useState, useRef, useEffect, useCallback } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import GlobeView from '../components/globe/GlobeView'
import { COUNTRY_ACCENTS, withAlpha } from '../components/globe/countryAccents'
import CountryGuidePanel from '../components/panels/CountryGuidePanel'
import AuthModal from '../components/ui/AuthModal'
import HeroOverlay from '../components/ui/HeroOverlay'
import RoutePicker from '../components/globe/RoutePicker'
import { useAuth } from '../context/AuthContext'
import { travelPackets } from '../data/travelPackets'
import { LIBRARY_CODES, getCountry } from '../utils/guides'

const COUNTRY_PANEL_DATA = {
  BR: { flag: '🇧🇷', name: 'Brasil', subtitle: '6 legal codes · 4,281 articles', img: '/illustrations/brazil-hover.png', cta: 'Enter Law Library →' },
  PT: { flag: '🇵🇹', name: 'Portugal', subtitle: '8 legal codes · 5,993 articles', img: '/illustrations/portugal-hover.png', cta: 'Enter Law Library →' },
  ES: { flag: '🇪🇸', name: 'España', subtitle: '4 legal codes · Constitution, Penal, Civil, Labor', img: '/illustrations/spain-hover.png', cta: 'Explorar Biblioteca →' },
  US: { flag: '🇺🇸', name: 'United States', subtitle: '10 legal codes · Constitution, Criminal, Civil Rights +', img: '/illustrations/usa-hover.png', cta: 'Explore US Law →' },
}

function CountryHoverPanel({ visible, countryCode, onEnter, onOpenGuide }) {
  const data = COUNTRY_PANEL_DATA[countryCode]
  if (!data) return null
  const accent = COUNTRY_ACCENTS[countryCode]
  return (
    <div
      className="absolute bottom-[68px] lg:bottom-6 left-4 z-20 transition-all duration-300"
      style={{
        opacity: visible ? 1 : 0,
        transform: visible ? 'translateY(0)' : 'translateY(12px)',
        pointerEvents: visible ? 'auto' : 'none',
        width: 'min(260px, calc(100vw - 72px))', // leaves room for the zoom slider
      }}
    >
      <div
        className="rounded-2xl overflow-hidden shadow-2xl"
        style={{
          background: 'rgba(5,10,20,0.70)',
          backdropFilter: 'blur(20px)',
          border: '1px solid rgba(255,255,255,0.15)',
        }}
      >
        {/* Illustration with gradient overlay */}
        <div className="relative">
          <img
            src={data.img}
            alt={data.name}
            className="w-full object-cover"
            style={{ height: '110px', objectPosition: 'center' }}
            onError={e => { e.target.style.display = 'none' }}
          />
          <div className="absolute inset-0" style={{
            background: 'linear-gradient(to bottom, transparent, rgba(0,0,0,0.20), rgba(5,10,20,0.60))',
          }} />
        </div>

        <div className="px-4 py-3">
          <div className="flex items-center gap-2 mb-1.5">
            <span className="text-xl">{data.flag}</span>
            <span className="font-bold text-white text-sm">{data.name}</span>
            <span
              className="ml-auto text-xs px-2.5 py-0.5 rounded-full font-medium"
              style={{
                background: withAlpha(accent, 0.2),
                border: `1px solid ${accent}`,
                color: '#fff',
              }}
            >
              Available
            </span>
          </div>
          <p className="text-xs text-white/50 mb-3">{data.subtitle}</p>
          <button
            onClick={onEnter}
            className="w-full py-2.5 rounded-xl text-sm font-semibold transition-all min-h-[44px]"
            style={{
              border: `1px solid ${accent}`,
              background: withAlpha(accent, 0.15),
              color: '#fff',
            }}
            onMouseEnter={e => e.currentTarget.style.background = withAlpha(accent, 0.3)}
            onMouseLeave={e => e.currentTarget.style.background = withAlpha(accent, 0.15)}
          >
            {data.cta}
          </button>
          <button
            onClick={onOpenGuide}
            className="w-full mt-1 rounded-xl text-sm font-medium min-h-[44px] text-white/70 hover:text-white transition-colors"
          >
            Moving guide
          </button>
        </div>
      </div>
    </div>
  )
}

function TapHint() {
  const [opacity, setOpacity] = useState(1)
  const [show, setShow] = useState(() => !localStorage.getItem('lexglobe_hint_shown'))

  useEffect(() => {
    if (!show) return
    localStorage.setItem('lexglobe_hint_shown', '1')
    const fadeTimer = setTimeout(() => setOpacity(0), 3000)
    const hideTimer = setTimeout(() => setShow(false), 3800)
    return () => { clearTimeout(fadeTimer); clearTimeout(hideTimer) }
  }, [show])

  if (!show) return null
  return (
    <div
      className="fixed bottom-24 left-0 right-0 flex justify-center pointer-events-none z-10"
      style={{ transition: 'opacity 0.8s ease', opacity }}
    >
      <div
        className="flex items-center gap-2 px-4 py-2 rounded-full"
        style={{
          background: 'rgba(255,255,255,0.10)',
          backdropFilter: 'blur(8px)',
          border: '1px solid rgba(255,255,255,0.15)',
        }}
      >
        <span className="text-white/60 text-xs">✦ Tap a country to explore</span>
      </div>
    </div>
  )
}

// The passport a guide is written for: the one last chosen, but never the country itself
function passportFor(code, preferred) {
  const choices = [preferred, localStorage.getItem('lexglobe_passport'), 'BR', 'US']
  return choices.find(c => c && c !== code && getCountry(c))
}

export default function HomePage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const globeRef = useRef()
  // An open guide lives in the address (/?guide=JP&from=BR), so it can be shared
  const [params, setParams] = useSearchParams()
  const guideCode = getCountry(params.get('guide'))?.code || null
  const guideFrom = guideCode && passportFor(guideCode, params.get('from'))
  const [transitioning, setTransitioning] = useState(false)
  const [isZooming, setIsZooming] = useState(false)
  const [brazilHovered, setBrazilHovered] = useState(false)
  const [portugalHovered, setPortugalHovered] = useState(false)
  const [spainHovered, setSpainHovered] = useState(false)
  const [usaHovered, setUsaHovered] = useState(false)
  const [authModal, setAuthModal] = useState(null) // { country, globeInstance }
  const [enteringCode, setEnteringCode] = useState(null)
  const [route, setRoute] = useState({ from: '', to: '' })
  const [routeLanded, setRouteLanded] = useState(false)
  const [showHero, setShowHero] = useState(() => {
    if (params.get('guide')) return false
    const lastVisit = localStorage.getItem('lexglobe_last_visit')
    if (!lastVisit) return true
    const hoursSince = (Date.now() - parseInt(lastVisit)) / (1000 * 60 * 60)
    return hoursSince > 24
  })

  function handleHeroDismiss() {
    localStorage.setItem('lexglobe_last_visit', Date.now().toString())
    setShowHero(false)
  }
  const isMobile = window.innerWidth < 768

  function clearHover() {
    setBrazilHovered(false)
    setPortugalHovered(false)
    setSpainHovered(false)
    setUsaHovered(false)
  }

  function openGuide(code, from) {
    clearHover()
    setParams({ guide: code, from: passportFor(code, from) }, { replace: Boolean(guideCode) })
  }

  const closeGuide = useCallback(() => setParams({}), [setParams])

  function handlePassportChange(from) {
    localStorage.setItem('lexglobe_passport', from)
    openGuide(guideCode, from)
  }

  // The four library routes have their own travel packet; every other pair opens the guide
  function openRoute({ from, to }) {
    if (from && travelPackets[`${from}-${to}`]) navigate(`/travel/${from}/${to}`)
    else openGuide(to, from)
  }

  function enterCountry(country, globeInstance) {
    const latMap = {
      BR: -14.2, PT: 39.5, US: 38, MX: 23.6, AR: -38,
      DE: 51, FR: 46, JP: 36, IN: 20, CN: 35,
      GB: 54, CA: 56, AU: -25, IT: 42, ES: 40
    }
    const lngMap = {
      BR: -51.9, PT: -8, US: -97, MX: -102, AR: -63,
      DE: 10, FR: 2, JP: 138, IN: 78, CN: 105,
      GB: -2, CA: -96, AU: 133, IT: 12, ES: -3
    }
    if (globeInstance) {
      globeInstance.pointOfView({
        lat: latMap[country.code] || 0,
        lng: lngMap[country.code] || 0,
        altitude: 0.5,
      }, 1800)
    }
    setIsZooming(true)
    setEnteringCode(country.code)
    // Fade-to-black begins at 1400ms so camera move is fully visible first
    setTimeout(() => setTransitioning(true), 1400)
    setTimeout(() => navigate(`/library/${country.code}`), 1800)
  }

  function handleCountryClick(country, globeInstance) {
    if (!LIBRARY_CODES.includes(country.code)) {
      openGuide(country.code)
      return
    }
    if (!user) {
      clearHover()
      setAuthModal({ country, globeInstance })
      return
    }
    enterCountry(country, globeInstance)
  }


  function handleAuthSuccess(country, globeInstance) {
    setAuthModal(null)
    enterCountry(country, globeInstance)
  }

  const brazilCountry = {
    code: 'BR', name: 'Brazil', nameLocal: 'Brasil', flag: '🇧🇷', active: true,
    codes: ['constituicao', 'codigoPenal', 'codigoCivil', 'clt', 'eca', 'cdc', 'leiInquilinato']
  }
  const portugalCountry = {
    code: 'PT', name: 'Portugal', nameLocal: 'Portugal', flag: '🇵🇹', active: true,
    codes: ['constituicaoPT', 'codigoPenalPT', 'codigoCivilPT', 'codigoTrabalho',
      'codigoProcessoPenal', 'codigoProcessoCivil', 'codigoComercial', 'codigoEstrada']
  }

  // Countries that stay highlighted without a hover: tapped, being signed in to
  // or entered, picked as a route end, or open as a guide
  const selectedCodes = [
    isMobile && brazilHovered && 'BR',
    isMobile && portugalHovered && 'PT',
    isMobile && spainHovered && 'ES',
    isMobile && usaHovered && 'US',
    authModal?.country?.code,
    enteringCode,
    route.from,
    route.to,
    guideCode,
  ].filter(Boolean).join(',')

  return (
    <div className="relative w-screen h-screen overflow-hidden"
      style={{ background: '#f5f5f0' }}>

      <GlobeView
        onCountryClick={handleCountryClick}
        onCountryHover={(country) => {
          if (isMobile || guideCode) return
          setBrazilHovered(country?.code === 'BR')
          setPortugalHovered(country?.code === 'PT')
          setSpainHovered(country?.code === 'ES')
          setUsaHovered(country?.code === 'US')
        }}
        globeRef={globeRef}
        selectedCodes={selectedCodes}
        showControls={!showHero && !authModal && !guideCode}
        focusCode={guideCode}
        route={route}
        zooming={isZooming}
        onRouteLandedChange={setRouteLanded}
        onMobileCountryTap={(country) => {
          if (country?.code === 'BR') {
            setBrazilHovered(true)
            setPortugalHovered(false)
            setSpainHovered(false)
            setUsaHovered(false)
          } else if (country?.code === 'PT') {
            setPortugalHovered(true)
            setBrazilHovered(false)
            setSpainHovered(false)
            setUsaHovered(false)
          } else if (country?.code === 'ES') {
            setSpainHovered(true)
            setBrazilHovered(false)
            setPortugalHovered(false)
            setUsaHovered(false)
          } else if (country?.code === 'US') {
            setUsaHovered(true)
            setBrazilHovered(false)
            setPortugalHovered(false)
            setSpainHovered(false)
          } else {
            handleCountryClick(country, globeRef.current)
          }
        }}
      />

      {/* Fade-to-black transition overlay — mounts at 1400ms into the fly-to, gone when unused */}
      <AnimatePresence>
        {transitioning && (
          <motion.div
            className="absolute inset-0 z-40 pointer-events-none"
            style={{ backgroundColor: 'black' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.4, ease: 'easeIn' }}
          />
        )}
      </AnimatePresence>

      {showHero && (
        <HeroOverlay onDismiss={handleHeroDismiss} />
      )}

      {/* Hidden under the hero, auth modal and country guide */}
      {!showHero && !authModal && !guideCode && (
        <RoutePicker
          from={route.from}
          to={route.to}
          showAction={routeLanded}
          onChange={nextRoute => {
            setRouteLanded(false)
            setRoute(nextRoute)
          }}
          onOpenRoute={() => openRoute(route)}
          onOpenGuide={code => openGuide(code)}
        />
      )}

      <CountryHoverPanel
        visible={brazilHovered && !authModal}
        countryCode="BR"
        onOpenGuide={() => openGuide('BR')}
        onEnter={() => handleCountryClick(brazilCountry, globeRef.current)}
      />
      <CountryHoverPanel
        visible={portugalHovered && !authModal}
        countryCode="PT"
        onOpenGuide={() => openGuide('PT')}
        onEnter={() => handleCountryClick(portugalCountry, globeRef.current)}
      />
      <CountryHoverPanel
        visible={spainHovered && !authModal}
        countryCode="ES"
        onOpenGuide={() => openGuide('ES')}
        onEnter={() => handleCountryClick(
          { code: 'ES', name: 'Spain', nameLocal: 'España', flag: '🇪🇸', active: true,
            codes: ['constitucionES', 'codigoPenalES', 'codigoCivilES', 'estatutoTrabajadores'] },
          globeRef.current
        )}
      />
      <CountryHoverPanel
        visible={usaHovered && !authModal}
        countryCode="US"
        onOpenGuide={() => openGuide('US')}
        onEnter={() => handleCountryClick(
          { code: 'US', name: 'United States', nameLocal: 'United States',
            flag: '🇺🇸', active: true,
            codes: ['usConstitution', 'title18Criminal', 'title42CivilRights',
              'title29Labor', 'title26Tax', 'title15Commerce',
              'title8Immigration', 'title20Education', 'title31Finance',
              'title49Transportation'] },
          globeRef.current
        )}
      />

      <TapHint />

      {/* Auth modal — globe stays visible behind */}
      {authModal && (
        <AuthModal
          countryName={authModal.country?.nameLocal || authModal.country?.name}
          countryCode={authModal.country?.code}
          onSuccess={() => handleAuthSuccess(authModal.country, authModal.globeInstance)}
          onClose={() => {
            // Guest mode — close modal and enter country anyway
            const country = authModal.country
            const globeInstance = authModal.globeInstance
            setAuthModal(null)
            enterCountry(country, globeInstance)
          }}
        />
      )}

      {guideCode && (
        <CountryGuidePanel
          code={guideCode}
          from={guideFrom}
          onFromChange={handlePassportChange}
          onClose={closeGuide}
        />
      )}
    </div>
  )
}
