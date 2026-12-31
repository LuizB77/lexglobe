import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import claude from '../api/claude.js'
import { LIMITS, costOf, resetLimits, takeFromLimit, visitorOf } from '../api/_rateLimit.js'

const [short, day] = LIMITS.visitor
const from = headers => visitorOf(new Request('https://x.test', { headers }))

// No API key here, so a request that gets past the limit stops at 503 and never reaches Claude
delete process.env.CLAUDE_API_KEY
const ask = (ip, extra = {}, body = { task: 'translate', inputs: { lang: 'en', text: 'Art. 1' } }) =>
  claude.fetch(new Request('https://lex.test/api/claude', {
    method: 'POST',
    headers: { origin: 'https://lex.test', host: 'lex.test', 'x-real-ip': ip, ...extra },
    body: JSON.stringify(body),
  }))

beforeEach(resetLimits)

test('stops one visitor and says when to come back, but not the next visitor', async () => {
  for (let i = 0; i < short.max; i++) assert.equal((await ask('1.1.1.1')).status, 503)
  const blocked = await ask('1.1.1.1')
  assert.equal(blocked.status, 429)
  assert.ok(Number(blocked.headers.get('retry-after')) > 0)
  assert.equal((await ask('2.2.2.2')).status, 503)
})

test('a faked x-forwarded-for does not get around it', async () => {
  for (let i = 0; i < short.max; i++) await ask('1.1.1.1', { 'x-forwarded-for': `9.9.9.${i}` })
  assert.equal((await ask('1.1.1.1', { 'x-forwarded-for': '8.8.8.8' })).status, 429)
})

test('requests that are refused anyway do not use up the limit', async () => {
  for (let i = 0; i < short.max + 5; i++) assert.equal((await ask('1.1.1.1', {}, { task: 'nope' })).status, 400)
  assert.equal((await ask('1.1.1.1')).status, 503)
})

test('the short window opens again, the daily limit still holds', () => {
  let now = 1_000_000
  let used = 0
  while (used < day.max) {
    for (let i = 0; i < short.max; i++, used++) assert.equal(takeFromLimit('a', 1, now), 0)
    assert.ok(takeFromLimit('a', 1, now) > 0)
    now += short.windowMs
  }
  assert.ok(takeFromLimit('a', 1, now) > 0)
  assert.equal(takeFromLimit('a', 1, 1_000_000 + day.windowMs), 0)
})

test('everyone together has a daily limit', () => {
  const { max } = LIMITS.everyone[0]
  for (let i = 0; i < max; i++) assert.equal(takeFromLimit(`v${i}`, 1, 5), 0)
  assert.ok(takeFromLimit('someone new', 1, 5) > 0)
})

test('big requests count for more', () => {
  assert.equal(costOf(2_000), 1)
  assert.equal(costOf(500_000), 11)
})

test('one IPv6 home is one visitor', () => {
  assert.equal(from({ 'x-real-ip': '2001:db8:1:2::1' }), from({ 'x-real-ip': '2001:0db8:1:2:aaaa:bbbb:cccc:dddd' }))
  assert.notEqual(from({ 'x-real-ip': '2001:db8:1:2::1' }), from({ 'x-real-ip': '2001:db8:1:3::1' }))
  assert.equal(from({ 'x-real-ip': '::ffff:1.2.3.4' }), '::ffff:1.2.3.4')
})
