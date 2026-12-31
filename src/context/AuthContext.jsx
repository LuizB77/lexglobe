import { createContext, useContext, useState } from 'react'

const AuthContext = createContext(null)

// There are no accounts. A "user" is a name kept in this browser.
function loadProfile() {
  try {
    const stored = JSON.parse(localStorage.getItem('lexglobe_user'))
    if (!stored?.name) return null
    // Older versions had a pretend login that saved an email here, or a "Demo User"
    if (stored.provider || stored.email) {
      if (stored.name === 'Demo User') {
        localStorage.removeItem('lexglobe_user')
        return null
      }
      const profile = { name: stored.name, createdAt: stored.createdAt }
      localStorage.setItem('lexglobe_user', JSON.stringify(profile))
      return profile
    }
    return stored
  } catch {
    return null
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(loadProfile)

  function saveProfile(name) {
    const profile = { name, createdAt: new Date().toISOString() }
    localStorage.setItem('lexglobe_user', JSON.stringify(profile))
    setUser(profile)
  }

  function removeProfile() {
    localStorage.removeItem('lexglobe_user')
    localStorage.removeItem('lexglobe_preferences')
    setUser(null)
  }

  function updateStreak() {
    if (!user) return
    const today = new Date().toISOString().split('T')[0]
    const streakKey = 'lexglobe_streak'
    const streak = JSON.parse(localStorage.getItem(streakKey) || '{"count":0,"lastDate":null}')

    const yesterday = new Date()
    yesterday.setDate(yesterday.getDate() - 1)
    const yesterdayStr = yesterday.toISOString().split('T')[0]

    let newCount = streak.count
    if (streak.lastDate === today) {
      return streak
    } else if (streak.lastDate === yesterdayStr) {
      newCount = streak.count + 1
    } else {
      newCount = 1
    }

    const newStreak = { count: newCount, lastDate: today }
    localStorage.setItem(streakKey, JSON.stringify(newStreak))

    // Track individual checkin dates for calendar
    const checkins = JSON.parse(localStorage.getItem('lexglobe_checkins') || '[]')
    if (!checkins.includes(today)) {
      checkins.push(today)
      const cutoff = new Date()
      cutoff.setDate(cutoff.getDate() - 365)
      const filtered = checkins.filter(d => new Date(d) > cutoff)
      localStorage.setItem('lexglobe_checkins', JSON.stringify(filtered))
    }

    return newStreak
  }

  function getStreak() {
    const streak = JSON.parse(localStorage.getItem('lexglobe_streak') || '{"count":0,"lastDate":null}')
    return streak
  }

  return (
    <AuthContext.Provider value={{
      user, saveProfile, removeProfile, updateStreak, getStreak,
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
