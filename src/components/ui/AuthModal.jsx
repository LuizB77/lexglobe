import ProfileSetup from './ProfileSetup'

const glassCard = {
  background: 'rgba(255,255,255,0.08)',
  backdropFilter: 'blur(24px)',
  border: '1px solid rgba(255,255,255,0.15)',
  borderRadius: '24px',
  boxShadow: '0 25px 60px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.10)',
}

export default function AuthModal({ onSuccess, onClose, countryName, countryCode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">

      {/* Backdrop — thin blur only, keeps globe visible */}
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div
        className="relative w-full sm:max-w-md p-8"
        style={{ ...glassCard, animation: 'authSlideUp 0.3s ease-out' }}
      >
        <style>{`
          @keyframes authSlideUp {
            from { transform: translateY(24px) scale(0.97); opacity: 0; }
            to { transform: translateY(0) scale(1); opacity: 1; }
          }
        `}</style>

        <button
          onClick={onClose}
          aria-label="Close"
          className="absolute top-5 right-5 w-8 h-8 flex items-center justify-center
            rounded-full text-white/40 hover:text-white/80 hover:bg-white/10 transition-all text-lg"
        >
          ✕
        </button>

        <ProfileSetup
          countryName={countryName}
          countryCode={countryCode}
          onDone={onSuccess}
          onSkip={onClose}
        />
      </div>
    </div>
  )
}
