function escapeHtml(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
  return String(value).replace(/[&<>"']/g, character => entities[character])
}

function layout(title, content) {
  return [
    '<!doctype html>',
    '<html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<title>' + escapeHtml(title) + ' · Sentien Pi Home</title>',
    '<link rel="stylesheet" href="/style.css"></head>',
    '<body><header class="top"><div class="frame brand">Sentien Pi Home</div></header>',
    '<main class="frame">' + content + '</main></body></html>'
  ].join('\n')
}

function feedback(error, notice) {
  if (error) return '<p class="feedback error" role="alert">' + escapeHtml(error) + '</p>'
  if (notice) return '<p class="feedback" role="status">' + escapeHtml(notice) + '</p>'
  return ''
}

function homePage({ error = '', notice = '' } = {}) {
  return layout('Test accounts', [
    '<h1>Test accounts</h1>',
    '<p class="intro">Register or sign in to verify the account flow on this computer.</p>',
    feedback(error, notice),
    '<div class="grid">',
    '<section class="card"><h2>Register</h2>',
    '<form method="post" action="/register">',
    '<label for="register-email">Email</label><input id="register-email" name="email" type="email" autocomplete="email" required maxlength="254">',
    '<label for="register-phone">WhatsApp phone number</label>',
    '<input id="register-phone" name="phone" type="tel" autocomplete="tel" aria-describedby="phone-format" placeholder="+1 202 555 0123" required maxlength="32">',
    '<p id="phone-format" class="hint">Include the country code.</p>',
    '<label for="register-password">Password</label>',
    '<input id="register-password" name="password" type="password" autocomplete="new-password" aria-describedby="password-format" required minlength="12" maxlength="128">',
    '<p id="password-format" class="hint">Use at least 12 characters.</p>',
    '<button type="submit">Create test account</button>',
    '</form></section>',
    '<section class="card"><h2>Sign in</h2>',
    '<form method="post" action="/login">',
    '<label for="login-email">Email</label><input id="login-email" name="email" type="email" autocomplete="username" required maxlength="254">',
    '<label for="login-password">Password</label><input id="login-password" name="password" type="password" autocomplete="current-password" required maxlength="128">',
    '<button type="submit">Sign in</button>',
    '</form></section></div>'
  ].join('\n'))
}

function accountPage(account, error = '') {
  return layout('Your test account', [
    '<h1>Your test account</h1>',
    '<div class="grid">',
    '<section class="card"><h2>Account details</h2><dl>',
    '<dt>Email</dt><dd>' + escapeHtml(account.email) + '</dd>',
    '<dt>WhatsApp phone number</dt><dd>' + escapeHtml(account.whatsapp_phone) + '</dd></dl>',
    '<form method="post" action="/logout"><button type="submit" class="secondary">Sign out</button></form></section>',
    '<section class="card reset"><h2>Erase test account</h2>',
    '<p>This deletes your account, saved phone number, and active sessions. You can then register again with the same email and phone number.</p>',
    feedback(error, ''),
    '<form method="post" action="/account/reset">',
    '<label for="confirm-email">Confirm email</label><input id="confirm-email" name="confirmEmail" type="email" autocomplete="username" required maxlength="254">',
    '<label for="confirm-password">Current password</label><input id="confirm-password" name="password" type="password" autocomplete="current-password" required maxlength="128">',
    '<button type="submit" class="danger">Delete test account</button>',
    '</form></section></div>'
  ].join('\n'))
}

module.exports = { homePage, accountPage }
