import { useNavigate, useLocation } from 'react-router-dom'
import PageBackground from '../components/ui/PageBackground'
import ProfileSetup from '../components/ui/ProfileSetup'

const cardStyle = {
  background: 'rgba(255,255,255,0.08)',
  backdropFilter: 'blur(24px)',
  border: '1px solid rgba(255,255,255,0.15)',
  borderRadius: '24px',
  boxShadow: '0 25px 60px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.10)',
}

export default function AuthPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const from = location.state?.from || '/'

  return (
    <PageBackground>
      <div className="min-h-screen flex items-center justify-center px-4 pt-14 pb-8">
        <div className="w-full max-w-md p-8" style={cardStyle}>
          <ProfileSetup
            onDone={() => navigate(from, { replace: true })}
            onSkip={() => navigate('/')}
          />
        </div>
      </div>
    </PageBackground>
  )
}
