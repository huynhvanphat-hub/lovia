import { HttpError } from './places.js'

export function apiAccess(env) {
  const allowed = new Set()
  for (const value of (env.FRONTEND_ORIGINS || '').split(',')) {
    if (!value.trim()) continue
    const url = new URL(value.trim())
    if (url.protocol !== 'https:' || url.href !== url.origin + '/' || url.hostname.includes('*'))
      throw Error('FRONTEND_ORIGINS chỉ nhận tên miền HTTPS cụ thể, không kèm đường dẫn.')
    allowed.add(url.origin)
  }
  if (env.API_ONLY === 'true' && !allowed.size) throw Error('Thiếu FRONTEND_ORIGINS cho API.')
  return (req, res, next) => {
    res.set('Cache-Control', 'private, no-store')
    res.vary('Origin')
    const origin = req.get('origin')
    if (allowed.has(origin)) {
      res.set('Access-Control-Allow-Origin', origin)
      res.set('Access-Control-Allow-Credentials', 'true')
      if (req.method === 'OPTIONS') {
        res.set('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS')
        res.set('Access-Control-Allow-Headers', 'Content-Type')
        return res.sendStatus(204)
      }
    } else if (
      req.get('sec-fetch-site') === 'cross-site' ||
      (origin && (allowed.size || origin !== req.protocol + '://' + req.get('host')))
    ) {
      throw new HttpError(403, 'Nguồn yêu cầu không hợp lệ.')
    }
    next()
  }
}
