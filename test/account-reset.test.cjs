const assert = require('node:assert/strict')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { once } = require('node:events')
const { test } = require('node:test')
const { createHomeServer } = require('../server.cjs')

const first = { email: 'tester@example.test', phone: '+1 (202) 555-0123', password: 'First-test-password' }
const second = { email: 'other@example.test', phone: '+12025550124', password: 'Other-test-password' }

async function fixture(t) {
  const directory = mkdtempSync(path.join(tmpdir(), 'sentien-home-test-'))
  const server = createHomeServer(path.join(directory, 'accounts.sqlite'))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(async () => {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    rmSync(directory, { recursive: true, force: true })
  })
  const origin = 'http://127.0.0.1:' + server.address().port

  function get(route, cookie = '') {
    return fetch(origin + route, { redirect: 'manual', headers: { Cookie: cookie } })
  }

  function post(route, fields, { cookie = '', from = origin } = {}) {
    return fetch(origin + route, {
      method: 'POST',
      redirect: 'manual',
      headers: { Origin: from, Cookie: cookie },
      body: new URLSearchParams(fields)
    })
  }

  async function signIn(account) {
    const response = await post('/login', account)
    assert.equal(response.status, 303)
    assert.equal(response.headers.get('location'), '/account')
    const cookie = response.headers.get('set-cookie')
    assert.match(cookie, /HttpOnly; SameSite=Strict/)
    return cookie.split(';')[0]
  }

  return { get, post, signIn }
}

test('a reset erases the account and every session, then frees both identifiers', async t => {
  const { get, post, signIn } = await fixture(t)
  assert.equal((await post('/register', first)).headers.get('location'), '/?registered')

  const primary = await signIn(first)
  const secondSession = await signIn(first)
  const page = await get('/account', primary)
  assert.equal(page.status, 200)
  assert.match(await page.text(), /tester@example\.test[\s\S]*\+12025550123/)

  assert.equal((await post('/register', { ...first, email: 'TESTER@example.test', phone: second.phone })).status, 409)
  assert.equal((await post('/register', { ...first, email: second.email, phone: '+12025550123' })).status, 409)

  const reset = await post('/account/reset', { confirmEmail: first.email, password: first.password }, { cookie: primary })
  assert.equal(reset.headers.get('location'), '/?deleted')
  assert.match(reset.headers.get('set-cookie'), /Max-Age=0/)
  assert.match(await (await get('/?deleted')).text(), /same email and phone number/)

  for (const cookie of [primary, secondSession]) {
    const stale = await get('/account', cookie)
    assert.equal(stale.status, 303)
    assert.equal(stale.headers.get('location'), '/')
  }
  assert.equal((await post('/login', first)).status, 401)

  const recreated = { ...first, phone: '+12025550123', password: 'New-test-password' }
  assert.equal((await post('/register', recreated)).status, 303)
  const current = await signIn(recreated)
  assert.equal((await get('/account', current)).status, 200)
  assert.equal((await get('/account', primary)).status, 303)
  assert.equal((await post('/login', first)).status, 401)
})

test('reset requires a signed-in account, the right confirmation and a same-origin request', async t => {
  const { get, post, signIn } = await fixture(t)
  await post('/register', first)
  await post('/register', second)
  const cookie = await signIn(first)
  const otherSession = await signIn(second)
  const confirmation = { confirmEmail: first.email, password: first.password }

  assert.equal((await post('/account/reset', confirmation)).headers.get('location'), '/')
  assert.equal((await post('/account/reset', confirmation, { cookie, from: 'http://example.test' })).status, 403)
  assert.equal((await post('/account/reset', { ...confirmation, password: 'Wrong-password' }, { cookie })).status, 403)
  assert.equal((await post('/account/reset', { ...confirmation, confirmEmail: second.email }, { cookie })).status, 403)
  assert.equal((await get('/account', cookie)).status, 200)

  assert.equal((await post('/account/reset', confirmation, { cookie })).headers.get('location'), '/?deleted')
  const otherAccount = await get('/account', otherSession)
  assert.equal(otherAccount.status, 200)
  assert.match(await otherAccount.text(), /other@example\.test/)
})
