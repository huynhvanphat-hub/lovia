import { templateLinks } from './template-links.js'
import { capcut } from './capcut.js'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID, createHash } from 'node:crypto'
import { mkdirSync, readdirSync, rmSync, rmdirSync } from 'node:fs'
import path from 'node:path'
import { HttpError } from './places.js'
import { filmFor } from '../shared/films.js'
import { render } from './render.js'

const day = 86400000
const columns = 'id, title, created, duration, ratio, status, progress, error'

export function library(root) {
  const uploads = path.join(root, 'uploads')
  const videos = path.join(root, 'videos')
  mkdirSync(uploads, { recursive: true })
  mkdirSync(videos, { recursive: true })
  // Hold a separate SQLite writer lock while this process owns the upload directory.
  // A second instance must never clean files from an active render.
  const lock = new DatabaseSync(path.join(root, 'worker.lock.sqlite'))
  try {
    lock.exec('BEGIN IMMEDIATE')
  } catch (error) {
    lock.close()
    if (error.errcode !== 5) throw error
    throw Object.assign(new Error('Lovia đang chạy với cùng thư mục dữ liệu. Chỉ khởi động một tiến trình.'), {
      code: 'LOVIA_ALREADY_RUNNING',
    })
  }
  const db = new DatabaseSync(path.join(root, 'lovia.sqlite'))
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, seen INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS favorites (
      owner TEXT REFERENCES sessions(id) ON DELETE CASCADE, template TEXT NOT NULL,
      PRIMARY KEY (owner,template)
    );
    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES sessions(id),
      title TEXT NOT NULL, created INTEGER NOT NULL, duration INTEGER NOT NULL, ratio TEXT NOT NULL,
      status TEXT CHECK(status IN ('queued','rendering','ready','failed')),
      progress INTEGER DEFAULT 0, error TEXT
    );
    CREATE TABLE IF NOT EXISTS saved_places (
      owner TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
      id TEXT NOT NULL, name TEXT NOT NULL, address TEXT NOT NULL, alias TEXT NOT NULL,
      latitude REAL NOT NULL, longitude REAL NOT NULL, updated INTEGER NOT NULL,
      PRIMARY KEY(owner,id)
    );
    CREATE TABLE IF NOT EXISTS place_reviews (
      place TEXT NOT NULL, owner TEXT REFERENCES sessions(id) ON DELETE SET NULL,
      rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5), comment TEXT NOT NULL, updated INTEGER NOT NULL,
      PRIMARY KEY(place,owner)
    );
    CREATE INDEX IF NOT EXISTS recent ON jobs(owner,created DESC);
  `)
  function folder(id) {
    return path.join(uploads, id)
  }
  function output(id) {
    return path.join(videos, id + '.mp4')
  }
  function clean(id) {
    if (!/^[a-f0-9-]{36}$/.test(id)) return
    try {
      for (const f of readdirSync(folder(id), { withFileTypes: true })) {
        if (f.isFile()) rmSync(path.join(folder(id), f.name), { force: true })
      }
      rmdirSync(folder(id))
    } catch (e) {
      if (e.code !== 'ENOENT') console.warn('Không thể dọn tệp tạm', id, e.code)
    }
  }

  // The queue has one encoder. A restarted process cannot resume a partially written MP4.
  db.prepare("UPDATE jobs SET status='failed', error=? WHERE status IN ('queued','rendering')").run(
    'Máy chủ đã khởi động lại. Vui lòng xuất lại video.'
  )
  for (const id of readdirSync(uploads)) clean(id)
  for (const { id } of db.prepare("SELECT id FROM jobs WHERE status='failed'").all())
    rmSync(output(id), { force: true })
  function prune() {
    for (const { id } of db
      .prepare("SELECT id FROM jobs WHERE created < ? AND status IN ('ready','failed')")
      .all(Date.now() - day)) {
      try {
        rmSync(output(id), { force: true })
        db.prepare('DELETE FROM jobs WHERE id=?').run(id)
      } catch (e) {
        console.warn('Không thể xóa video đã hết hạn', id, e.code)
      }
    }
    db.prepare('DELETE FROM sessions WHERE seen < ? AND id NOT IN (SELECT owner FROM jobs)').run(
      Date.now() - 30 * day
    )
  }
  prune()
  const timer = setInterval(prune, 15 * 60000).unref()
  const queue = []
  let running = false
  async function start() {
    if (running) return
    running = true
    while (queue.length) {
      const job = queue.shift()
      const { id } = job
      const progress = db.prepare('UPDATE jobs SET progress=? WHERE id=?')
      db.prepare("UPDATE jobs SET status='rendering' WHERE id=?").run(id)
      try {
        await render(job, (value) => progress.run(value, id))
        db.prepare("UPDATE jobs SET status='ready', progress=100 WHERE id=?").run(id)
      } catch (error) {
        try {
          rmSync(job.output, { force: true })
        } catch {
          /* Retry on startup. */
        }
        db.prepare("UPDATE jobs SET status='failed', error=? WHERE id=?").run(error.message, id)
      } finally {
        clean(id)
      }
    }
    running = false
  }

  function getJob(owner, id) {
    const job = db.prepare('SELECT ' + columns + ' FROM jobs WHERE id=? AND owner=?').get(id, owner)
    if (!job) throw new HttpError(404, 'Video không tồn tại hoặc đã hết hạn.')
    return job
  }
  return {
    legacy() {
      return Object.fromEntries(
        ['capcut_templates', 'saved_places', 'template_links', 'place_reviews', 'favorites'].map(
          (table) => [table, db.prepare('SELECT * FROM ' + table).all()]
        )
      )
    },
    capcut: capcut(db),
    templateLinks: templateLinks(db),
    output,
    clean,
    getJob,
    close() {
      clearInterval(timer)
      db.close()
      lock.close()
    },
    session(req, res, next) {
      if (req.account) {
        req.owner = req.account.owner_key
        db.prepare(
          'INSERT INTO sessions(id,seen) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET seen=excluded.seen'
        ).run(req.owner, Date.now())
        return next()
      }
      const token = req.headers.cookie?.match(/(?:^|;\s*)lovia=([a-f0-9-]{36})(?:;|$)/)?.[1]
      const hash = (s) => createHash('sha256').update(s).digest('hex')
      let owner = token && hash(token)
      if (!owner || !db.prepare('SELECT id FROM sessions WHERE id=?').get(owner)) {
        const secret = randomUUID()
        owner = hash(secret)
        db.prepare('INSERT INTO sessions VALUES (?,?)').run(owner, Date.now())
        res.cookie('lovia', secret, {
          httpOnly: true,
          sameSite: 'lax',
          secure: req.secure,
          maxAge: 30 * day,
        })
      } else db.prepare('UPDATE sessions SET seen=? WHERE id=?').run(Date.now(), owner)
      req.owner = owner
      next()
    },
    savedPlaces(owner) {
      return db
        .prepare(
          'SELECT id,name,address,alias,latitude,longitude FROM saved_places WHERE owner=? ORDER BY updated DESC'
        )
        .all(owner)
        .map(({ id, name, address, alias, latitude, longitude }) => ({
          id,
          name,
          address,
          alias,
          location: { latitude, longitude },
          source: 'lovia',
        }))
    },
    savePlace(owner, place, alias) {
      db.prepare(
        `INSERT INTO saved_places(owner,id,name,address,alias,latitude,longitude,updated)
        VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(owner,id) DO UPDATE SET
        name=excluded.name,address=excluded.address,alias=excluded.alias,updated=excluded.updated`
      ).run(
        owner,
        place.id,
        place.name,
        place.address,
        alias,
        place.location.latitude,
        place.location.longitude,
        Date.now()
      )
    },
    scores(rows) {
      const score = db.prepare(
        'SELECT ROUND(AVG(rating),1) rating, COUNT(*) count FROM place_reviews WHERE place=?'
      )
      return rows.map((row) => ({ ...row, ...score.get(row.id) }))
    },
    reviews(id, owner) {
      const summary = db
        .prepare('SELECT ROUND(AVG(rating),1) rating, COUNT(*) count FROM place_reviews WHERE place=?')
        .get(id)
      const reviews = db
        .prepare(
          'SELECT rating,comment AS text,updated,owner IS ? AS mine FROM place_reviews WHERE place=? ORDER BY mine DESC,updated DESC LIMIT 30'
        )
        .all(owner, id)
      return {
        id,
        ...summary,
        reviews: reviews.map((r) => ({
          ...r,
          mine: !!r.mine,
          author: r.mine ? 'Bạn' : 'Thành viên Lovia',
        })),
      }
    },
    review(id, owner, body) {
      if (body === null) {
        db.prepare('DELETE FROM place_reviews WHERE place=? AND owner=?').run(id, owner)
        return
      }
      const { rating, text } = body ?? {}
      if (
        !Number.isInteger(rating) ||
        rating < 1 ||
        rating > 5 ||
        typeof text !== 'string' ||
        text.length > 600
      )
        throw new HttpError(400, 'Chọn từ 1 đến 5 sao và viết tối đa 600 ký tự.')
      db.prepare(
        'INSERT INTO place_reviews VALUES(?,?,?,?,?) ON CONFLICT(place,owner) DO UPDATE SET rating=excluded.rating,comment=excluded.comment,updated=excluded.updated'
      ).run(id, owner, rating, text.trim(), Date.now())
    },
    favorites(owner) {
      return db
        .prepare('SELECT template FROM favorites WHERE owner=?')
        .all(owner)
        .map((row) => row.template)
    },
    save(owner, template, enabled) {
      db.prepare(
        enabled
          ? 'INSERT OR IGNORE INTO favorites VALUES (?,?)'
          : 'DELETE FROM favorites WHERE owner=? AND template=?'
      ).run(owner, template)
    },
    allocate() {
      const id = randomUUID()
      mkdirSync(folder(id))
      return { id, folder: folder(id) }
    },
    enqueue(owner, upload, files, options) {
      if (!files?.photos?.length || Boolean(files.audio) !== (options.music === 'custom'))
        throw new HttpError(400, 'Cần có ảnh và tệp nhạc phù hợp.')
      const active = db.prepare("SELECT owner FROM jobs WHERE status IN ('queued','rendering')").all()
      if (active.length >= 8 || active.filter((r) => r.owner === owner).length >= 2)
        throw new HttpError(429, 'Hàng đợi đang bận. Bạn vui lòng thử lại sau.')
      const { id } = upload
      const film = filmFor(options.film)
      if (film && files.photos.length > film.slots.length)
        throw new HttpError(400, 'Mẫu này dùng tối đa ' + film.slots.length + ' ảnh.')
      const duration = film?.duration ?? options.seconds * files.photos.length
      db.prepare(
        "INSERT INTO jobs (id,owner,title,created,duration,ratio,status) VALUES (?,?,?,?,?,?,'queued')"
      ).run(id, owner, options.title, Date.now(), duration, options.ratio)
      queue.push({ ...upload, output: output(id), files, options })
      void start()
      return getJob(owner, id)
    },
    list(owner) {
      return db.prepare('SELECT ' + columns + ' FROM jobs WHERE owner=? ORDER BY created DESC').all(owner)
    },
    remove(owner, id) {
      if (['queued', 'rendering'].includes(getJob(owner, id).status))
        throw new HttpError(409, 'Video đang được xuất.')
      rmSync(output(id), { force: true })
      db.prepare('DELETE FROM jobs WHERE id=? AND owner=?').run(id, owner)
    },
  }
}
