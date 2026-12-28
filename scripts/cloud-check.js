import assert from 'node:assert/strict'

const url = process.argv[2]
if (!/^https:\/\/[a-z0-9.-]+\/?$/i.test(url || '')) {
  console.error('Cần URL Vercel, ví dụ npm run cloud:check -- https://lovia-vn.vercel.app')
  process.exit(1)
}

async function get(path) {
  const res = await fetch(new URL(path, url), {
    headers: { Origin: new URL(url).origin },
    redirect: 'error',
    signal: AbortSignal.timeout(90000),
  })
  if (!res.ok) throw Error(path + ' HTTP ' + res.status)
  return res
}

try {
  const home = await get('/')
  assert.match(home.headers.get('content-type') || '', /text\/html/, 'Thiếu trang chủ React.')
  assert.equal((await (await get('/api/health')).json()).ok, true, 'API chưa sẵn sàng.')
  const profile = await get('/api/me')
  assert.match(profile.headers.get('cache-control') || '', /no-store/, 'API thiếu no-store.')
  assert.ok(
    profile.headers
      .getSetCookie()
      .some((c) => /^lovia=/.test(c) && /; Secure/i.test(c) && /; HttpOnly/i.test(c)),
    'Kiểm tra cookie HTTPS qua Vercel.'
  )
  const me = await profile.json()
  assert.ok(me.accountsEnabled, 'Chưa có kết nối SQL.')
  const { weekly } = await (await get('/api/templates')).json()
  assert.ok(weekly.items.length, 'Thiếu mẫu.')
  const google = await (await get('/api/auth/google/config')).json()
  console.log('Trang chủ, API, SQL và cookie HTTPS hoạt động. Số mẫu', weekly.items.length)
  console.log(
    'Google',
    google.enabled,
    '• Địa điểm',
    me.placesEnabled,
    '• Đăng ký email',
    me.emailSignupEnabled
  )
  if (!google.enabled || !me.placesEnabled) process.exitCode = 1
} catch (e) {
  console.error('Kiểm tra chưa đạt.', e.message)
  process.exitCode = 1
}
