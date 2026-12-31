import React, { useState, useEffect, useRef } from 'react'
import Account from './Account'
import Admin from './Admin'
import { UserRound } from 'lucide-react'
import { createRoot } from 'react-dom/client'
import {
  Clapperboard,
  MapPin,
  FolderHeart,
  Plus,
  Heart,
  Plane,
  CalendarHeart,
  CakeSlice,
  TreePine,
  Camera,
  Flower2,
  ChevronDown,
  Download,
  Trash2,
  Film,
  X,
  LoaderCircle,
  SlidersHorizontal,
} from 'lucide-react'
import { api, active, duration, Empty, Modal, SearchBox, Sort, Tabs } from './ui'
import { Link2, UsersRound } from 'lucide-react'
import { TemplateResults, SaveLink, Community } from './TemplateSearch'
import { CapCards, filterWeek } from './CapCut'
import SongPicker from './SongPicker'
import { decodeMusic } from './audio'
import { Music2 } from 'lucide-react'
import { useTikTokClips } from './TikTok'
import { Flame, AudioLines, CloudRain, Smile, Headphones } from 'lucide-react'
import Editor from './Editor'
import Places from './Places'
import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/500.css'
import '@fontsource/be-vietnam-pro/600.css'
import '@fontsource/be-vietnam-pro/700.css'
import '@fontsource/be-vietnam-pro/800.css'
import '@fontsource/dancing-script/600.css'
import '@fontsource/playfair-display/500.css'
import '@fontsource/caveat/600.css'
import './style.css'
import './trends.css'

const topics = {
  fresh: Flame,
  christmas: TreePine,
  beat: AudioLines,
  sad: CloudRain,
  happy: Smile,
  chill: Headphones,
  romantic: Heart,
  anniversary: CalendarHeart,
  trip: Plane,
  everyday: Camera,
  wedding: Flower2,
  birthday: CakeSlice,
}
const pages = {
  home: ['Mẫu video', Clapperboard],
  places: ['Địa điểm hẹn hò', MapPin],
  library: ['Thư viện', FolderHeart],
}
const go = (name) => {
  location.hash = name
}
const getPage = () => {
  const name = location.hash.slice(1)
  return name === 'admin' || name === 'community' || Object.hasOwn(pages, name) ? name : 'home'
}

function Header({ page, create, showInfo, me, account }) {
  return (
    <header>
      <div className="container topbar">
        <a className="brand" href="#home">
          <img width="39" height="39" src="/heart.svg" alt="" />
          Lovia
        </a>
        <nav>
          {Object.entries(pages).map(([k, [title, Icon]]) => (
            <a
              href={'#' + k}
              key={k}
              className={page === k ? 'current' : ''}
              aria-current={page === k ? 'page' : undefined}
            >
              <Icon size={19} />
              {title}
            </a>
          ))}
        </nav>
        <div className="actions">
          <button className="primary create" onClick={create}>
            <Plus size={20} />
            Tạo video
          </button>
          {me.accountsEnabled ? (
            <button
              className="user-btn"
              onClick={account}
              aria-label={me.user ? 'Tài khoản của bạn' : 'Đăng nhập'}
            >
              {me.user?.avatar_url ? (
                <img src={me.user.avatar_url} referrerPolicy="no-referrer" alt="" />
              ) : (
                <UserRound size={17} />
              )}
              <span>{me.user?.name || 'Đăng nhập'}</span>
            </button>
          ) : (
            <button
              className="profile"
              aria-label="Thông tin thư viện và quyền riêng tư"
              onClick={showInfo}
            >
              <span className="avatar" />
              <ChevronDown size={16} />
            </button>
          )}
        </div>
      </div>
    </header>
  )
}

function Hero(props) {
  return (
    <section className="hero">
      <div>
        <h1>
          Chuyện{' '}
          <em>
            đôi mình
            <svg className="stroke" viewBox="0 0 210 15" fill="none">
              <path
                d="M3 12Q101-6 206 9Q125 5 78 14"
                stroke="#a881f7"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </em>
        </h1>
        <p>Ghép ảnh, thêm nhạc, lưu giữ từng khoảnh khắc bên nhau.</p>
        <SearchBox {...props} placeholder="Tìm mẫu, bài hát hoặc clip TikTok..." />
      </div>
      <svg
        className="doodle"
        viewBox="0 0 120 90"
        stroke="white"
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M63 75C42 69 8 59 12 40 15 26 36 34 42 43 35 18 51 8 61 17 76 30 60 64 63 75ZM85 34C78 22 73 9 80 7 85 5 89 12 89 17 96 7 104 8 105 14 106 22 93 28 85 34Z" />
      </svg>
    </section>
  )
}

function Discover({ categories, cardProps, weekly, showMusic, track, clearMusic, create }) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('fresh')
  const [adding, setAdding] = useState(false)
  const [receipt, setReceipt] = useState(null)
  const term = query.trim()
  const [order, setOrder] = useState('top')
  const anchor = useRef()
  const picks = filterWeek(weekly.items, category, order)
  const { clips, loading, error, retry } = useTikTokClips(
    term ? null : categories[category] || '',
    weekly.revision
  )
  const filters = Object.fromEntries(
    Object.entries(categories).filter(([key]) => weekly.items.some((t) => t.topics.includes(key)))
  )
  function reset() {
    setQuery('')
    setCategory('fresh')
  }
  return (
    <>
      <Hero
        value={query}
        change={(text) => {
          setReceipt(null)
          setQuery(text)
          setCategory('fresh')
        }}
        submit={() => anchor.current.scrollIntoView({ behavior: 'smooth', block: 'start' })}
      />
      <section className="catalog" ref={anchor}>
        <div className="line">
          <h2>Mẫu CapCut và TikTok tiêu biểu</h2>
          <div className="template-tools">
            <a className="contribution-link" href="#community">
              <UsersRound size={17} />
              Góc đóng góp
            </a>
            <button className="save-template" onClick={() => setAdding(true)}>
              <Link2 size={17} />
              Lưu link mẫu
            </button>
            <button className="cc-music" onClick={showMusic}>
              <Music2 size={17} />
              Bài hát thịnh hành
            </button>
          </div>
        </div>
        {track && (
          <div className="chosen-track">
            <button onClick={showMusic}>
              <AudioLines size={16} />
              {track.name}
            </button>
            <button onClick={create}>Tạo video với bài này</button>
            <button aria-label="Bỏ nhạc đã chọn" onClick={clearMusic}>
              <X size={16} />
            </button>
          </div>
        )}
        <div className="filters">
          <div className="pills">
            {Object.entries({ fresh: 'Xu hướng', ...filters }).map(([key, name]) => {
              const Icon = topics[key]
              return (
                <button
                  key={key}
                  className={category === key ? 'selected' : ''}
                  aria-pressed={category === key}
                  onClick={() => {
                    setReceipt(null)
                    setQuery('')
                    setCategory(key)
                  }}
                >
                  <Icon size={17} />
                  {name}
                </button>
              )
            })}
          </div>
          <button
            className="more-topics"
            aria-label="Cuộn chủ đề"
            onClick={(e) => {
              const pills = e.currentTarget.previousElementSibling
              pills.scrollTo({
                left:
                  pills.scrollLeft + pills.clientWidth + 5 >= pills.scrollWidth
                    ? 0
                    : pills.scrollLeft + pills.clientWidth * 0.8,
                behavior: 'smooth',
              })
            }}
          >
            <ChevronDown size={19} />
          </button>
          <div className="sortbox">
            <SlidersHorizontal size={17} />
            <Sort
              value={order}
              label="Sắp xếp mẫu"
              change={setOrder}
              options={{
                top: 'Đề xuất',
                uses: 'Dùng nhiều nhất',
                short: 'Ngắn nhất',
                few: 'Ít ảnh nhất',
              }}
            />
          </div>
        </div>
        {adding && (
          <SaveLink
            query={term}
            close={() => setAdding(false)}
            saved={(label, created) => {
              setQuery(label)
              setCategory('fresh')
              setReceipt({
                message: created ? 'Đã lưu link vào Góc đóng góp.' : 'Link đã được lưu với từ khóa này.',
                at: Date.now(),
              })
              setAdding(false)
            }}
          />
        )}
        {term ? (
          <TemplateResults
            key={term + '-' + (receipt?.at || 0) + '-' + (weekly.revision || 0)}
            query={term}
            notice={receipt?.message}
            add={() => setAdding(true)}
            renderCards={(rows, videos) => (
              <CapCards {...cardProps} items={filterWeek(rows, 'all', order)} clips={videos} />
            )}
          />
        ) : (
          <>
            <CapCards items={picks} clips={clips} {...cardProps} />
            {error && (
              <button className="soft" onClick={retry}>
                Tải lại clip TikTok
              </button>
            )}
            {!picks.length && !clips.length && !loading && !error && (
              <Empty action={reset} label="Xem tất cả mẫu">
                Chưa có mẫu phù hợp với chủ đề này.
              </Empty>
            )}
            {picks.length > 0 && (
              <p className="cc-foot">
                Chọn lọc ngày {weekly.date.split('-').reverse().join('/')} · Chạm vào video để bật hoặc tắt
                tiếng nếu có bản nghe thử. Nhạc nghe thử có thể khác bản gốc.
              </p>
            )}
          </>
        )}
      </section>
    </>
  )
}

function Library({ tab, setTab, videos, cardProps, remove, weekly }) {
  const selected = weekly.filter((t) => cardProps.favorites.includes(t.id))
  const [deleting, setDeleting] = useState()
  return (
    <div className="page">
      <div className="library-top">
        <h1>Thư viện của bạn</h1>
      </div>
      <Tabs
        items={{
          saved: 'Mẫu đã lưu (' + selected.length + ')',
          videos: 'Video của bạn (' + videos.length + ')',
        }}
        selected={tab}
        select={setTab}
      />
      {tab === 'saved' ? (
        selected.length ? (
          <CapCards {...cardProps} items={selected} />
        ) : (
          <Empty action={() => go('home')} label="Khám phá mẫu">
            Chạm vào trái tim trên mẫu để lưu vào đây.
          </Empty>
        )
      ) : (
        <>
          <p>Video được giữ trong 24 giờ trên trình duyệt này. Hãy tải về trước khi hết hạn.</p>
          {!videos.length && (
            <Empty action={() => go('home')} label="Chọn mẫu">
              Bạn chưa xuất video nào.
            </Empty>
          )}
          <div className="videos">
            {videos.map((job) => {
              const file = '/api/videos/' + job.id + '/file'
              return (
                <article key={job.id} className="job">
                  {job.status === 'ready' ? (
                    <video controls playsInline preload="metadata" src={file} />
                  ) : (
                    <div className="placeholder">
                      {active(job) ? (
                        <>
                          <LoaderCircle className="spin" />
                          <p>
                            {job.status === 'queued' ? 'Đang xếp hàng' : 'Đang xuất ' + job.progress + '%'}
                          </p>
                          <progress max="100" value={job.progress} />
                        </>
                      ) : (
                        job.error
                      )}
                    </div>
                  )}
                  <div className="job-info">
                    <h3>{job.title}</h3>
                    <p>
                      {duration(job.duration)} · {job.ratio} ·{' '}
                      {new Date(job.created).toLocaleString('vi-VN')}
                    </p>
                    <div className="line">
                      {job.status === 'ready' && (
                        <a href={file + '?download=1'} download className="primary">
                          <Download size={17} />
                          Tải MP4
                        </a>
                      )}
                      {!active(job) && (
                        <button aria-label="Xóa video" className="round" onClick={() => setDeleting(job)}>
                          <Trash2 size={18} />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        </>
      )}
      {deleting && (
        <Modal title="Xóa video này?" close={() => setDeleting(null)}>
          <p>Bản lưu “{deleting.title}” sẽ bị xóa khỏi máy chủ.</p>
          <button
            className="primary"
            onClick={() => {
              remove(deleting.id)
              setDeleting(null)
            }}
          >
            Xóa video
          </button>
        </Modal>
      )}
    </div>
  )
}

function App() {
  const [page, setPage] = useState(getPage)
  const [me, setMe] = useState()
  const [catalog, setCatalog] = useState()
  const [videos, setVideos] = useState([])
  const [tab, setTab] = useState('saved')
  const [editor, setEditor] = useState(null)
  const [track, setTrack] = useState(null)
  const [modal, setModal] = useState('')
  const [error, setError] = useState('')
  const refreshRequest = useRef()
  const channel = useRef()
  async function refreshCatalog() {
    refreshRequest.current?.abort()
    const controller = new AbortController()
    refreshRequest.current = controller
    const options = { signal: controller.signal, cache: 'no-store' }
    try {
      const items = await api('/templates', options)
      if (controller.signal.aborted) return
      setCatalog((prev) => ({
        ...items,
        weekly: { ...items.weekly, revision: (prev?.weekly.revision || 0) + 1 },
      }))
      if (getPage() === 'library') {
        const updated = await api('/me', options)
        if (!controller.signal.aborted) setMe(updated)
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message)
    }
  }
  const loaded = !!catalog
  const revision = catalog?.revision
  useEffect(() => {
    if (!revision || !['home', 'library'].includes(page)) return
    const controller = new AbortController()
    let timer
    async function watch() {
      if (document.hidden) {
        timer = setTimeout(watch, 2000)
        return
      }
      let delay = 500
      try {
        const current = await api('/templates/revision?since=' + encodeURIComponent(revision), {
          signal: controller.signal,
          cache: 'no-store',
        })
        if (!controller.signal.aborted && current.revision !== revision) await refreshCatalog()
      } catch {
        delay = 3000
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(watch, delay)
      }
    }
    watch()
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [revision, page])
  useEffect(() => {
    if (!loaded) return
    const onFocus = () => {
      if (!document.hidden && ['home', 'library'].includes(getPage())) refreshCatalog()
    }
    window.addEventListener('focus', onFocus)
    if (typeof BroadcastChannel !== 'undefined') {
      channel.current = new BroadcastChannel('lovia-catalog')
      channel.current.onmessage = refreshCatalog
    }
    return () => {
      window.removeEventListener('focus', onFocus)
      channel.current?.close()
      refreshRequest.current?.abort()
    }
  }, [loaded])
  useEffect(() => {
    Promise.all([api('/me'), api('/templates')])
      .then(([user, items]) => {
        setMe(user)
        setVideos(user.videos)
        setCatalog(items)
      })
      .catch(() => setError('Không thể tải dữ liệu. Vui lòng kiểm tra máy chủ.'))
    const navigate = () => {
      setPage(getPage())
      if (['home', 'library'].includes(getPage())) refreshCatalog()
      setEditor(null)
      setModal('')
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const pending = videos.some(active)
  useEffect(() => {
    if (!pending) return
    let stopped = false
    const timer = setInterval(
      () =>
        api('/videos')
          .then((rows) => {
            if (!stopped) setVideos(rows)
          })
          .catch((e) => setError(e.message)),
      1300
    )
    return () => {
      clearInterval(timer)
      stopped = true
    }
  }, [pending, videos.length])
  async function toggle(id) {
    const saved = me.favorites.includes(id)
    try {
      await api('/favorites/' + id, { method: saved ? 'DELETE' : 'PUT' })
      setMe((old) => ({
        ...old,
        favorites: [...old.favorites.filter((x) => x !== id), ...(saved ? [] : [id])],
      }))
    } catch (e) {
      setError(e.message)
    }
  }
  async function remove(id) {
    try {
      await api('/videos/' + id, { method: 'DELETE' })
      setVideos((v) => v.filter((job) => job.id !== id))
    } catch (e) {
      setError(e.message)
    }
  }
  function finished(job) {
    setVideos((old) => [job, ...old])
    setEditor(null)
    setTab('videos')
    go('library')
  }
  if (!me || !catalog)
    return error ? (
      <Empty action={() => location.reload()} label="Thử lại">
        {error}
      </Empty>
    ) : (
      <div className="empty">
        <LoaderCircle className="spin" /> Đang tải Lovia…
      </div>
    )
  const visibleIds = new Set([...catalog.weekly.items, ...me.archived].map((t) => t.id))
  const cardProps = { favorites: me.favorites.filter((id) => visibleIds.has(id)), toggle }
  const create = () => setEditor({ track })
  const close = () => setModal('')
  return (
    <>
      <Header
        me={me}
        account={() => setModal('account')}
        page={page}
        create={create}
        showInfo={() => setModal('info')}
      />
      <main className="container">
        {page === 'home' && (
          <Discover
            create={create}
            categories={catalog.categories}
            cardProps={cardProps}
            weekly={catalog.weekly}
            showMusic={() => setModal('music')}
            track={track}
            clearMusic={() => setTrack(null)}
          />
        )}
        {page === 'places' && <Places config={me} />}
        {page === 'community' && <Community />}
        {page === 'admin' &&
          (me.user?.role === 'admin' ? (
            <Admin
              user={me.user}
              globalVisibility={me.globalVisibility}
              refresh={() => {
                channel.current?.postMessage('refresh')
                refreshCatalog()
              }}
            />
          ) : !me.user ? (
            <Empty action={() => setModal('account')} label="Đăng nhập">
              Hãy đăng nhập bằng tài khoản quản trị của {location.hostname}.
            </Empty>
          ) : (
            <Empty action={() => go('home')} label="Trang chủ">
              Bạn cần quyền quản trị để mở trang này.
            </Empty>
          ))}
        {page === 'library' && (
          <Library
            {...{ tab, setTab, videos, cardProps, remove }}
            weekly={[...catalog.weekly.items, ...me.archived]}
          />
        )}
      </main>
      <footer className="container">
        <span>© Lovia</span>
        <button onClick={() => setModal('info')}>Thông tin & quyền riêng tư</button>
      </footer>
      {modal === 'account' && (
        <Account
          emailSignupEnabled={me.emailSignupEnabled}
          user={me.user}
          info={() => setModal('info')}
          close={close}
        />
      )}
      {modal === 'music' && (
        <SongPicker
          close={close}
          choose={async (file, song) =>
            setTrack({ file, name: song.title, audio: await decodeMusic(file) })
          }
        />
      )}
      {modal === 'info' && (
        <Modal title="Góc riêng của bạn" close={close}>
          <div className="info">
            <p>
              Lovia dùng cookie để nhận diện phiên đăng nhập. Khi dùng với tư cách khách, thư viện gắn với
              trình duyệt này.
            </p>
            <button
              className="soft"
              onClick={() => {
                setTab('saved')
                close()
                go('library')
              }}
            >
              <Heart size={17} />
              {cardProps.favorites.length} mẫu đã lưu
            </button>
            <button
              className="soft"
              onClick={() => {
                setTab('videos')
                close()
                go('library')
              }}
            >
              <Film size={17} />
              {videos.length} video của bạn
            </button>
            <h3>Đăng nhập Google</h3>
            <p>
              Khi bạn đăng nhập Google, Lovia dùng mã định danh Google để nhận diện tài khoản và nhận email,
              tên cùng ảnh đại diện để tạo hồ sơ. Lovia không yêu cầu quyền đọc hộp thư.
            </p>
            <h3>Ảnh và video</h3>
            <p>
              Chỉ dùng nội dung mà bạn có quyền sử dụng. Khi xuất, Lovia gửi ảnh và nhạc đến máy chủ của ứng
              dụng. Tệp đầu vào được dọn sau khi xử lý. Video được lưu 24 giờ và có thể xóa sớm.
            </p>
            <h3>Dịch vụ bên ngoài</h3>
            <p>
              Lovia gửi khu vực, từ khóa và địa chỉ bạn nhập đến{' '}
              {me.mapProvider === 'geoapify' ? 'Geoapify' : 'Google Maps'} để gợi ý địa điểm và tính đường
              đi. Tọa độ mặc định bạn lưu trong hồ sơ sẽ được chia sẻ với người đã ghép đôi. Đánh giá Lovia
              được lưu và hiển thị công khai. Bạn có thể sửa hoặc xóa bằng trình duyệt đã đăng. Khi sử dụng
              bản đồ, bạn đồng ý với{' '}
              <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noreferrer">
                điều khoản Google Maps
              </a>{' '}
              và{' '}
              <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">
                chính sách quyền riêng tư của Google
              </a>
              . Mẫu CapCut mở trên dịch vụ của CapCut. Clip nhúng tải từ TikTok. Khi bật Brave Video Search,
              máy chủ gửi từ khóa tìm clip đến Brave.
            </p>
          </div>
        </Modal>
      )}
      {editor && <Editor template={editor} close={() => setEditor(null)} finished={finished} />}
      {error && (
        <button className="toast" onClick={() => setError('')}>
          {error}
          <X size={16} />
        </button>
      )}
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
