const { createServer } = require('node:http')
const { randomBytes, randomUUID, createHash, scryptSync, timingSafeEqual } = require('node:crypto')
const { mkdirSync, readFileSync } = require('node:fs')
const path = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const { homePage, accountPage } = require('./views.cjs')

const cookieName = 'sentien_home'
const sessionSeconds = 8 * 60 * 60
const stylesheet = readFileSync(path.join(__dirname, 'style.css'))

function emailAddress(input = '') {
  return input.trim().toLowerCase()
}

function phoneNumber(input = '') {
  return input.trim().replace(/[\s().-]/g, '')
}

function passwordHash(password, salt) {
  return scryptSync(password, salt, 64)
}

function verifyPassword(account, password) {
  return account && password.length <= 128
    && timingSafeEqual(Buffer.from(account.password_hash, 'hex'), passwordHash(password, account.password_salt))
}

function sessionHash(token) {
  return createHash('sha256').update(token).digest('hex')
}

function sessionToken(request) {
  const cookies = (request.headers.cookie ?? '').split(';').map(cookie => cookie.trim())
  const cookie = cookies.find(value => value.startsWith(cookieName + '='))
  const token = cookie?.slice(cookieName.length + 1)
  return /^[a-f0-9]{64}$/.test(token ?? '') ? token : ''
}

function sessionCookie(token, age) {
  return cookieName + '=' + token + '; Path=/; Max-Age=' + age + '; HttpOnly; SameSite=Strict'
}

function redirect(response, location, cookie) {
  if (cookie) response.setHeader('Set-Cookie', cookie)
  response.writeHead(303, { Location: location }).end()
}

function render(response, status, html) {
  response.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' }).end(html)
}

async function readForm(request) {
  const type = request.headers['content-type']?.split(';')[0].trim()
  if (type !== 'application/x-www-form-urlencoded') return null

  const chunks = []
  let length = 0
  for await (const chunk of request) {
    length += chunk.length
    if (length <= 8192) chunks.push(chunk)
  }

  if (length > 8192) return null
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'))
}

function createHomeServer(databasePath) {
  const db = new DatabaseSync(databasePath)
  db.exec([
    'PRAGMA foreign_keys = ON;',
    'PRAGMA secure_delete = ON;',
    'CREATE TABLE IF NOT EXISTS accounts (',
    '  id TEXT PRIMARY KEY,',
    '  email TEXT NOT NULL UNIQUE,',
    '  whatsapp_phone TEXT NOT NULL UNIQUE,',
    '  password_salt TEXT NOT NULL,',
    '  password_hash TEXT NOT NULL',
    ');',
    'CREATE TABLE IF NOT EXISTS sessions (',
    '  token_hash TEXT PRIMARY KEY,',
    '  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,',
    '  expires_at INTEGER NOT NULL',
    ');',
    'CREATE INDEX IF NOT EXISTS sessions_account ON sessions(account_id);'
  ].join('\n'))

  const accountByEmail = db.prepare('SELECT * FROM accounts WHERE email = ?')
  const accountBySession = db.prepare(
    'SELECT accounts.* FROM accounts JOIN sessions ON sessions.account_id = accounts.id'
    + ' WHERE sessions.token_hash = ? AND sessions.expires_at > ?'
  )
  const createAccount = db.prepare(
    'INSERT INTO accounts (id, email, whatsapp_phone, password_salt, password_hash)'
    + ' VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING'
  )
  const createSession = db.prepare('INSERT INTO sessions VALUES (?, ?, ?)')
  const removeSession = db.prepare('DELETE FROM sessions WHERE token_hash = ?')
  const eraseAccount = db.prepare('DELETE FROM accounts WHERE id = ?')

  async function handle(request, response) {
    response.setHeader('Cache-Control', 'no-store')
    response.setHeader('X-Content-Type-Options', 'nosniff')
    response.setHeader('Content-Security-Policy',
      "default-src 'none'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'")

    const host = '127.0.0.1:' + server.address().port
    const origin = 'http://' + host
    if (request.headers.host !== host) {
      response.writeHead(421).end('Open this site on ' + host)
      return
    }

    const url = new URL(request.url, origin)
    const token = sessionToken(request)
    const account = token ? accountBySession.get(sessionHash(token), Date.now()) : undefined

    if (request.method === 'GET') {
      switch (url.pathname) {
        case '/style.css':
          response.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' }).end(stylesheet)
          return
        case '/':
          if (account) redirect(response, '/account')
          else {
            const notice = url.searchParams.has('registered')
              ? 'Test account created. Sign in to continue.'
              : url.searchParams.has('deleted')
                ? 'Test account erased. You can register with the same email and phone number.'
                : ''
            render(response, 200, homePage({ notice }))
          }
          return
        case '/account':
          if (account) render(response, 200, accountPage(account))
          else redirect(response, '/')
          return
        default:
          response.writeHead(404).end('Page not found')
          return
      }
    }

    if (request.method !== 'POST') {
      response.writeHead(405, { Allow: 'GET, POST' }).end()
      return
    }
    if (request.headers.origin !== origin) {
      response.writeHead(403).end('The form must be submitted from Sentien Pi Home.')
      return
    }

    const form = await readForm(request)
    if (!form) {
      response.writeHead(400).end('Invalid form submission.')
      return
    }

    if (url.pathname === '/register') {
      if (account) return redirect(response, '/account')
      const email = emailAddress(form.get('email') ?? '')
      const phone = phoneNumber(form.get('phone') ?? '')
      const password = form.get('password') ?? ''
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254
        || !/^\+[1-9]\d{7,14}$/.test(phone) || password.length < 12 || password.length > 128) {
        return render(response, 400, homePage({
          error: 'Enter an email address, an international phone number, and a password of 12–128 characters.'
        }))
      }

      const salt = randomBytes(16).toString('hex')
      const result = createAccount.run(randomUUID(), email, phone, salt, passwordHash(password, salt).toString('hex'))
      if (!result.changes) {
        return render(response, 409, homePage({ error: 'That email or WhatsApp phone number is already registered.' }))
      }
      return redirect(response, '/?registered')
    }

    if (url.pathname === '/login') {
      if (account) return redirect(response, '/account')
      const candidate = accountByEmail.get(emailAddress(form.get('email') ?? ''))
      if (!verifyPassword(candidate, form.get('password') ?? '')) {
        return render(response, 401, homePage({ error: 'Check your email and password and try again.' }))
      }
      const nextToken = randomBytes(32).toString('hex')
      createSession.run(sessionHash(nextToken), candidate.id, Date.now() + sessionSeconds * 1000)
      return redirect(response, '/account', sessionCookie(nextToken, sessionSeconds))
    }

    if (url.pathname === '/logout') {
      if (token) removeSession.run(sessionHash(token))
      return redirect(response, '/', sessionCookie('', 0))
    }

    if (url.pathname === '/account/reset') {
      if (!account) return redirect(response, '/')
      const confirmation = emailAddress(form.get('confirmEmail') ?? '')
      if (confirmation !== account.email || !verifyPassword(account, form.get('password') ?? '')) {
        return render(response, 403, accountPage(account, 'Enter this account’s email and current password to confirm deletion.'))
      }

      eraseAccount.run(account.id)
      return redirect(response, '/?deleted', sessionCookie('', 0))
    }

    response.writeHead(404).end('Page not found')
  }

  const server = createServer((request, response) => {
    handle(request, response).catch(error => {
      console.error(error)
      if (!response.headersSent) response.writeHead(500)
      response.end('Sentien Pi Home could not complete the request.')
    })
  })
  server.once('close', () => db.close())
  return server
}

if (require.main === module) {
  const dataDirectory = path.join(__dirname, '.data')
  mkdirSync(dataDirectory, { recursive: true })
  const server = createHomeServer(path.join(dataDirectory, 'accounts.sqlite'))
  server.listen(Number(process.env.SENTIEN_HOME_PORT ?? 4173), '127.0.0.1', () => {
    console.log('Sentien Pi Home is ready at http://127.0.0.1:' + server.address().port)
  })
}

module.exports = { createHomeServer }
