// Limits how much of the Claude budget one visitor, and everyone together, can use.
//
// The counts live in this server's memory. They restart when Vercel starts a new
// copy of the function, and each copy counts for itself. So this stops one script
// from hammering the endpoint, but it is not an exact cap. The exact stops are set
// outside the code: the Vercel Firewall rule and the Anthropic spend limit, both in
// the README.
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

export const LIMITS = {
  visitor: [
    { max: 60, windowMs: 10 * MINUTE }, // translating the longest article takes about 5
    { max: 300, windowMs: DAY },
  ],
  everyone: [{ max: 3_000, windowMs: DAY }],
}

const MAX_VISITORS = 10_000
const visitors = new Map() // visitor -> one { start, used } per limit
let everyone = []

export function resetLimits() {
  visitors.clear()
  everyone = []
}

// Vercel sets these headers itself and drops whatever the caller sent
export function visitorOf(request) {
  const ip = request.headers.get('x-real-ip')
    ?? request.headers.get('x-forwarded-for')?.split(',')[0].trim()
  if (!ip) return 'unknown'
  if (!ip.includes(':') || ip.includes('.')) return ip
  // One home or phone gets a whole /64 of IPv6 addresses, so count that as one
  const [head, tail] = ip.split('::')
  const start = head ? head.split(':') : []
  const end = tail ? tail.split(':') : []
  const groups = ip.includes('::')
    ? [...start, ...Array(Math.max(0, 8 - start.length - end.length)).fill('0'), ...end]
    : start
  return groups.slice(0, 4).map(g => parseInt(g, 16).toString(16)).join(':')
}

const current = (windows, limits, now) => limits.map(({ windowMs }, i) => {
  const w = windows[i]
  return w && now - w.start < windowMs ? w : { start: now, used: 0 }
})

// Big requests cost more, so they use up more of the limit
export const costOf = bytes => 1 + Math.floor(bytes / 50_000)

// Returns 0 when the request may go ahead, or the seconds to wait
export function takeFromLimit(visitor, cost, now = Date.now()) {
  const mine = current(visitors.get(visitor) ?? [], LIMITS.visitor, now)
  const all = current(everyone, LIMITS.everyone, now)

  const wait = [
    ...mine.map((w, i) => [w, LIMITS.visitor[i]]),
    ...all.map((w, i) => [w, LIMITS.everyone[i]]),
  ].reduce((longest, [w, { max, windowMs }]) => (
    w.used + cost > max ? Math.max(longest, w.start + windowMs - now) : longest
  ), 0)
  if (wait) return Math.ceil(wait / 1000)

  for (const w of [...mine, ...all]) w.used += cost
  everyone = all
  visitors.delete(visitor) // back in at the end, so the oldest visitor is always first
  visitors.set(visitor, mine)
  if (visitors.size > MAX_VISITORS) visitors.delete(visitors.keys().next().value)
  return 0
}
