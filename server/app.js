import { apiAccess } from './origins.js'
import { randomUUID } from 'node:crypto'
import { ensureDatabase } from './mysql/connect.js'
import { initialize } from './mysql/store.js'
import { authRoutes, profile } from './mysql/auth.js'
import { adminRoutes } from './mysql/admin.js'
import { visibilitySync } from './mysql/visibility.js'
import { fileURLToPath } from 'node:url'
import { keyword, capcutDestination } from './template-links.js'
import { communityCovers } from './community-covers.js'
import { assets } from './capcut.js'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import ffmpeg from 'ffmpeg-static'
import { statSync } from 'node:fs'
import { films, filmFor } from '../shared/films.js'
import express from 'express'
import { rateLimit } from 'express-rate-limit'
import multer from 'multer'
import path from 'node:path'
import { library } from './library.js'
import { categories } from './catalog.js'
import { geoapify, geoId } from './geoapify.js'
import { discovery } from './discovery.js'
import { resolveMapLink, savedPlace } from './map-links.js'
import { googleRoutes } from './routes.js'
import { googlePlaces, HttpError, input } from './places.js'
import { maxPhotos, maxBytes } from '../shared/options.js'
import { placeVideoSearch, tiktokSearch } from './tiktok.js'
import { previewSound } from './preview-sound.js'
import { musicLibrary } from './songs.js'
import { songs, clipName } from '../shared/music.js'
import { settings } from './render.js'

const limit = (max) =>
  rateLimit({
    windowMs: 60000,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Bạn thao tác quá nhanh. Vui lòng thử lại sau một phút.' },
  })

export function createApp({
  root = path.resolve('.data'),
  env = process.env,
  request,
  sendOtp,
  verifyGoogle,
} = {}) {
  const app = express()
  if (env.API_ONLY === 'true' && !env.DATABASE_URL) throw Error('Thiếu DATABASE_URL cho API.')
  const access = apiAccess(env)
  if (env.RENDER === 'true') app.set('trust proxy', 1)
  const storage = library(path.resolve(root))
  const enabled = Boolean(env.DATABASE_URL || env.MYSQL_HOST)
  const data = enabled ? {} : storage
  const ready = enabled
    ? initialize(env, storage.legacy).then((store) => {
        Object.assign(data, store)
      })
    : Promise.resolve()
  const geo = env.GEOAPIFY_API_KEY?.trim() ? geoapify(env.GEOAPIFY_API_KEY.trim(), request) : null
  const places = geo ?? googlePlaces(env.GOOGLE_PLACES_API_KEY, request)
  const routes = geo?.routes ?? googleRoutes(env.GOOGLE_ROUTES_API_KEY, request)
  const curatedClips = tiktokSearch()
  const clips = tiktokSearch(env.BRAVE_SEARCH_API_KEY, request)
  // Only the seven configured sources are available. Never resolve a user-supplied path.
  const references = new Map()
  if (env.CAPCUT_DIR) {
    for (const [id, film] of Object.entries(films)) {
      const file = path.resolve(env.CAPCUT_DIR, 'Mau ' + film.source + '.mp4')
      if (statSync(file, { throwIfNoEntry: false })?.isFile()) references.set(id, file)
    }
  }
  const music = musicLibrary(
    env.MUSIC_DIR ||
      (env.API_ONLY === 'true' ? fileURLToPath(new URL('./music-previews/', import.meta.url)) : undefined)
  )
  const playback = previewSound()
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff')
    res.set('Referrer-Policy', 'strict-origin-when-cross-origin')
    res.set('X-Frame-Options', 'DENY')
    next()
  })
  if (env.API_ONLY !== 'true') app.use('/capcut', express.static(fileURLToPath(assets)))
  const api = express.Router()
  app.use('/api', api)
  api.use(access)
  const smallJson = express.json({ limit: '6kb' })
  if (enabled) {
    api.use(async (req, res, next) => {
      await ready
      if (req.path === '/health' || (env.MYSQL_HOST === '127.0.0.1' && env.LOVIA_MYSQL_BIN)) {
        await ensureDatabase(data.pool, env)
      }
      next()
    })
    authRoutes(api, data, smallJson, limit, env, sendOtp, verifyGoogle)
    const waiting = new Set()
    data.templatesChanged = () => {
      data.templateRevision = randomUUID()
      for (const notify of waiting) notify()
    }
    data.templatesChanged()
    adminRoutes(api, data, smallJson, visibilitySync(api, data, env, root, smallJson, limit))
    api.get('/templates/revision', (req, res) => {
      res.set('Cache-Control', 'no-store')
      const notify = () => {
        waiting.delete(notify)
        if (!res.destroyed && !res.headersSent) res.json({ revision: data.templateRevision })
      }
      if (req.query.since !== data.templateRevision) return notify()
      // Wake open catalogues as soon as the SQL write has completed.
      const timeout = setTimeout(notify, 18000)
      const poll = data.checkOnline ? setInterval(data.checkOnline, 3000) : null
      waiting.add(notify)
      res.once('close', () => {
        waiting.delete(notify)
        clearTimeout(timeout)
        clearInterval(poll)
      })
    })
  }
  api.get('/health', (req, res) => res.json({ ok: true }))
  if (!enabled) api.get('/templates/revision', (req, res) => res.json({}))
  api.get('/templates', async (req, res) => {
    const q = req.query.q ? input(req.query.q) : ''
    const category = req.query.category || ''
    if (category && category !== 'fresh' && !Object.hasOwn(categories, category))
      throw new HttpError(400, 'Chủ đề không hợp lệ.')
    const revision = data.templateRevision
    const weekly = await data.capcut.current()
    weekly.items = playback.describe(weekly.items)
    if (!q && !category) return res.json({ categories, weekly, revision })
    const items = q ? playback.describe((await data.templateLinks.search(q)).capcut) : weekly.items
    const templates = items.filter((t) => !category || category === 'fresh' || t.topics.includes(category))
    res.json({ categories, templates })
  })
  api.get('/capcut/:id/play', async (req, res) => {
    const id = req.params.id
    const file = (await data.capcut.has(id)) && playback.file(id)
    if (!file) throw new HttpError(404, 'Mẫu này chưa có bản đầy đủ trên Lovia.')
    res.sendFile(file, { cacheControl: false })
  })
  const posters = new Map()
  api.get('/references/:id/poster', async (req, res) => {
    const id = req.params.id,
      file = references.get(id)
    if (!file) throw new HttpError(404, 'Không có video mẫu này.')
    // One thumbnail per reference. Loading the home page never starts seven MP4 streams.
    if (!posters.has(id)) {
      const pending = promisify(execFile)(
        process.env.FFMPEG_PATH || ffmpeg,
        [
          '-v',
          'error',
          '-ss',
          String(filmFor(id).poster),
          '-threads',
          '1',
          '-i',
          file,
          '-frames:v',
          '1',
          '-vf',
          'scale=360:640',
          '-c:v',
          'mjpeg',
          '-q:v',
          '3',
          '-f',
          'image2pipe',
          'pipe:1',
        ],
        { encoding: 'buffer', windowsHide: true, timeout: 15000 }
      )
      posters.set(id, pending)
    }
    try {
      const { stdout } = await posters.get(id)
      if (!stdout.length) throw new Error()
      res.type('image/jpeg').send(stdout)
    } catch {
      posters.delete(id)
      throw new HttpError(422, 'Không đọc được ảnh bìa.')
    }
  })
  api.get('/references/:id', (req, res) => {
    const file = references.get(req.params.id)
    if (!file) throw new HttpError(404, 'Không có video mẫu này.')
    res.sendFile(file, { cacheControl: false })
  })
  api.get('/tiktok', limit(30), async (req, res) => {
    const home = req.query.q === undefined
    const result = await clips(home ? 'mẫu capcut cặp đôi 2 ảnh' : req.query.q, home)
    if (enabled) result.clips = await data.visibleClips(result.clips)
    res.json(result)
  })
  api.get('/music', limit(60), async (req, res) => res.json(await music.list()))
  // Mobile players may probe a clip with several ranges before downloading it.
  api.get('/music/:id', limit(180), async (req, res) => {
    const song = songs.find((s) => s.id === req.params.id)
    if (!song) throw new HttpError(404, 'Không tìm thấy bài hát.')
    const file = await music.highlightPath(song.id)
    const bytes = file ? null : await music.clip(song.id)
    if (req.query.download === '1') res.attachment(clipName(song))
    res.type('audio/mpeg')
    if (file) return res.sendFile(file, { cacheControl: false })
    // A freshly clipped recording is in memory. Support the same byte-range probes as sendFile.
    res.set('Accept-Ranges', 'bytes')
    const ranges = req.range(bytes.length, { combine: true })
    if (ranges === -1)
      return res
        .status(416)
        .set('Content-Range', 'bytes */' + bytes.length)
        .end()
    if (ranges?.type === 'bytes' && ranges.length === 1) {
      const { start, end } = ranges[0]
      res.status(206).set('Content-Range', `bytes ${start}-${end}/${bytes.length}`)
      return res.send(bytes.subarray(start, end + 1))
    }
    res.send(bytes)
  })
  function mapsHandler(handle) {
    return async (req, res) => {
      const controller = new AbortController()
      res.once('close', () => {
        if (!res.writableFinished) controller.abort()
      })
      const data = await handle(req, controller.signal)
      if (!controller.signal.aborted) res.json(data)
    }
  }
  api.get('/capcut-search', limit(30), async (req, res) => {
    res.redirect(302, await capcutDestination(keyword(req.query.q), request))
  })
  api.get('/template-search', limit(120), async (req, res) => {
    const q = keyword(req.query.q)
    const { capcut, shared } = await data.templateLinks.search(q)
    const { clips } = await curatedClips(q)
    res.json({
      capcut: playback.describe(capcut),
      clips: enabled ? await data.visibleClips(clips) : clips,
      shared,
    })
  })
  const updateCovers = communityCovers(data, request)
  // Populate older contributions without holding up server startup.
  ready.then(
    () => updateCovers(),
    () => {}
  )
  api.get('/template-covers/:file', async (req, res) => {
    if (!/^[0-9a-f]{64}\.webp$/.test(req.params.file)) return res.sendStatus(404)
    const image = await data.templateLinks.cover('/api/template-covers/' + req.params.file)
    if (!image) return res.sendStatus(404)
    res.type('image/webp').set('Cache-Control', 'public, max-age=86400').send(Buffer.from(image))
  })
  api.get('/template-links', async (req, res) => {
    res.set('Cache-Control', 'no-store').json(await data.templateLinks.list())
  })
  api.post('/template-links', limit(12), smallJson, async (req, res) => {
    const created = await data.templateLinks.save(
      keyword(req.body?.query),
      req.body?.url,
      req.body?.media_url
    )
    await updateCovers(req.body.url)
    res.status(created ? 201 : 200).json({ created })
  })
  api.post(
    '/places/suggest',
    limit(90),
    smallJson,
    mapsHandler((req, signal) => places.suggest(req.body, signal))
  )
  api.post(
    '/routes',
    limit(30),
    smallJson,
    mapsHandler((req, signal) => routes(req.body, signal))
  )
  if (geo) {
    api.post(
      '/places/nearby',
      limit(30),
      smallJson,
      mapsHandler(async (req, signal) => {
        const place = await geo.nearby(req.body, signal)
        return place.pin ? place : (await data.scores([place]))[0]
      })
    )
  }
  const reviewVideos = placeVideoSearch(env.BRAVE_SEARCH_API_KEY, request)
  api.post(
    '/places/videos',
    limit(20),
    smallJson,
    mapsHandler((req, signal) => reviewVideos(req.body, signal))
  )
  if (geo) {
    api.get('/map-tiles/:z/:x/:y.png', limit(60), async (req, res) => {
      const tile = await geo.mapTile(req.params)
      res.set('Cache-Control', 'private, max-age=3600').type('png').send(tile)
    })
  }
  api.use('/places', limit(30))
  if (!geo)
    api.get(
      '/places',
      mapsHandler(({ query }, signal) => places.search(query.q, query.area, query.areaId, signal))
    )
  if (geo) {
    const search = discovery(geo, data, env.GOONG_API_KEY, request)
    api.get(
      '/places',
      storage.session,
      mapsHandler(async (req, signal) => {
        const result = await search(req.query, req.owner, signal)
        return req.query.view === 'map' ? result : result.places
      })
    )
    api.post(
      '/places/search',
      storage.session,
      smallJson,
      mapsHandler((req, signal) => search(req.body, req.owner, signal))
    )
    api.post(
      '/places/resolve-link',
      smallJson,
      mapsHandler(async (req, signal) => {
        const place = await resolveMapLink(req.body?.link, signal, request, true)
        if (place.text) {
          const found = await geo.lookupMapText(place.text, signal)
          if (!found)
            throw new HttpError(
              422,
              'Link chỉ chứa tên, chưa xác định được tọa độ. Hãy mở ghim và sao chép đường dẫn đầy đủ từ thanh địa chỉ Google Maps.'
            )
          return found
        }
        // The pin remains usable when reverse geocoding is unavailable.
        const info = await geo.reverse(place.location, signal).catch(() => ({}))
        return { ...place, name: place.name || info.name || '', address: info.address || '' }
      })
    )
    api.post('/places/save', storage.session, smallJson, async (req, res) => {
      const place = savedPlace(req.body)
      const alias = req.body.alias ? input(req.body.alias, 100) : ''
      await data.savePlace(req.owner, place, alias, req.body)
      res.json((await data.scores([place]))[0])
    })
    api.get('/places/:id', storage.session, async (req, res) =>
      res.json(await data.reviews(geoId(req.params.id), req.owner))
    )
    api
      .route('/places/:id/review')
      .all(limit(12), storage.session)
      .put(smallJson, async (req, res) => {
        const id = geoId(req.params.id)
        await data.review(id, req.owner, req.body ?? {})
        res.json(await data.reviews(id, req.owner))
      })
      .delete(async (req, res) => {
        const id = geoId(req.params.id)
        await data.review(id, req.owner, null)
        res.json(await data.reviews(id, req.owner))
      })
  } else
    api.get(
      '/places/:id',
      mapsHandler((req, signal) => places.details(req.params.id, signal))
    )

  api.use(limit(240), storage.session)
  api.get('/me', async (req, res) =>
    res.json({
      accountsEnabled: enabled,
      globalVisibility: env.API_ONLY === 'true' || env.LOVIA_SYNC_VISIBILITY === 'true',
      emailSignupEnabled:
        env.API_ONLY !== 'true' ||
        Boolean(sendOtp || (env.BREVO_API_KEY && env.OTP_FROM && env.OTP_SECRET?.length >= 32)),
      user: profile(req),
      favorites: await data.favorites(req.owner),
      archived: playback.describe(await data.capcut.archived(req.owner)),
      videos: storage.list(req.owner),
      mapProvider: geo ? 'geoapify' : 'google',
      placesEnabled: Boolean(geo || env.GOOGLE_PLACES_API_KEY),
      placeVideosEnabled: Boolean(env.BRAVE_SEARCH_API_KEY),
      routesEnabled: Boolean(geo || env.GOOGLE_ROUTES_API_KEY),
      mapsKey: geo ? '' : env.GOOGLE_MAPS_BROWSER_KEY || '',
      mapId: env.GOOGLE_MAP_ID || 'DEMO_MAP_ID',
    })
  )
  api
    .route('/favorites/:template')
    .all(async (req, res, next) => {
      if (!(await data.capcut.has(req.params.template))) throw new HttpError(404, 'Không có mẫu này.')
      next()
    })
    .put(async (req, res) => {
      await data.save(req.owner, req.params.template, true)
      res.sendStatus(204)
    })
    .delete(async (req, res) => {
      await data.save(req.owner, req.params.template, false)
      res.sendStatus(204)
    })

  const upload = multer({
    storage: multer.diskStorage({ destination: (req, file, cb) => cb(null, req.upload.folder) }),
    limits: { fileSize: maxBytes, files: maxPhotos + 2, fields: 10, fieldSize: 500, parts: maxPhotos + 14 },
  }).fields([
    { name: 'photos', maxCount: maxPhotos },
    { name: 'audio', maxCount: 1 },
    { name: 'overlay', maxCount: 1 },
  ])
  api.post('/videos', limit(10), (req, res, next) => {
    if (!req.is('multipart/form-data'))
      throw new HttpError(415, 'Yêu cầu gửi ảnh bằng multipart/form-data.')
    req.upload = storage.allocate()
    upload(req, res, (error) => {
      try {
        if (error) throw error
        const job = storage.enqueue(req.owner, req.upload, req.files, settings(req.body, references))
        res.status(202).json(job)
      } catch (e) {
        storage.clean(req.upload.id)
        next(e)
      }
    })
  })
  api.get('/videos', (req, res) => res.json(storage.list(req.owner)))
  api.get('/videos/:id', (req, res) => res.json(storage.getJob(req.owner, req.params.id)))
  api.delete('/videos/:id', (req, res) => {
    storage.remove(req.owner, req.params.id)
    res.sendStatus(204)
  })
  api.get('/videos/:id/file', (req, res) => {
    const job = storage.getJob(req.owner, req.params.id)
    if (job.status !== 'ready') throw new HttpError(409, 'Video chưa sẵn sàng.')
    if (req.query.download === '1') res.attachment('lovia-' + job.id.slice(0, 8) + '.mp4')
    res.sendFile(storage.output(job.id), { dotfiles: 'allow', cacheControl: false })
  })
  api.use((req, res) => res.status(404).json({ error: 'Không tìm thấy API.' }))
  api.use((error, req, res, next) => {
    if (res.headersSent) return next(error)
    if (error instanceof multer.MulterError)
      return res.status(413).json({ error: 'Chọn tối đa 12 ảnh, mỗi tệp tối đa 12 MB.' })
    if (error instanceof HttpError) return res.status(error.status).json({ error: error.message })
    // Body parser errors can include the user's input. Do not log it.
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Dữ liệu quá dài.' })
    if (error.type === 'entity.parse.failed')
      return res.status(400).json({ error: 'Nội dung JSON không hợp lệ.' })
    if (req.path === '/routes' || req.path.startsWith('/places/'))
      return res.status(500).json({ error: 'Không thể xử lý địa chỉ.' })
    console.error('Lovia API', error.code || error.name)
    res.status(500).json({ error: 'Máy chủ gặp lỗi. Vui lòng thử lại.' })
  })
  return {
    app,
    ready,
    close() {
      storage.close()
      return data.pool?.end()
    },
  }
}
