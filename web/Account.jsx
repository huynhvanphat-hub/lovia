import React, { useState, useEffect } from 'react'
import { LogOut, MapPin, ShieldCheck, HeartHandshake, MailCheck } from 'lucide-react'
import { api, Modal, duration } from './ui'
import GoogleLogin from './GoogleLogin'
import './account.css'

export const send = (url, method, body) =>
  api(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
function Password({ label = 'Mật khẩu', name = 'password', newPassword }) {
  return (
    <label>
      {label}
      <input
        type="password"
        required
        name={name}
        minLength={10}
        maxLength={128}
        autoComplete={newPassword ? 'new-password' : 'current-password'}
        placeholder="Từ 10 ký tự"
      />
    </label>
  )
}
function VerifyEmail({ pending, act, busy, back }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const seconds = Math.max(0, Math.ceil((pending.expiresAt - now) / 1000))
  const cooldown = Math.max(0, Math.ceil((pending.resendAt - now) / 1000))
  const payload = { email: pending.email, verificationId: pending.verificationId }
  return (
    <form
      className="account-form verify-email"
      onSubmit={(event) => {
        event.preventDefault()
        const code = new FormData(event.currentTarget).get('code')
        act('/auth/verify-otp', 'POST', { ...payload, code })
      }}
    >
      <div className="verify-recipient">
        <MailCheck aria-hidden="true" size={26} />
        <div>
          <small>{seconds ? 'Nhập mã gửi tới' : 'Địa chỉ cần xác minh'}</small>
          <strong>{pending.email}</strong>
        </div>
      </div>
      <label>
        Mã xác minh gồm 6 số
        <input
          key={pending.expiresAt}
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          required
          minLength={6}
          maxLength={6}
          pattern="[0-9]{6}"
          placeholder="000000"
          aria-describedby="otp-time"
          disabled={!seconds || busy}
        />
      </label>
      <small id="otp-time">
        {seconds
          ? 'Mã còn hiệu lực trong ' + duration(seconds) + '. Kiểm tra cả thư rác nếu chưa nhận được mã.'
          : 'Mã đã hết hạn hoặc chưa được gửi. Hãy yêu cầu mã mới.'}
      </small>
      <button className="primary" disabled={!seconds || busy}>
        {busy ? 'Đang xử lý…' : 'Xác minh và đăng nhập'}
      </button>
      <div className="account-row">
        <button type="button" disabled={busy} onClick={back}>
          Đổi email
        </button>
        <button
          type="button"
          className="textbtn"
          disabled={busy || cooldown > 0}
          onClick={() => act('/auth/resend-otp', 'POST', payload)}
        >
          {cooldown ? 'Gửi lại sau ' + cooldown + ' giây' : 'Gửi lại mã'}
        </button>
      </div>
    </form>
  )
}

export default function Account({ user, close, info, emailSignupEnabled = true }) {
  const [link, setLink] = useState(null)
  const [pending, setPending] = useState(null)
  const [register, setRegister] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [code, setCode] = useState('')
  const [lat, setLat] = useState(user?.default_lat ?? '')
  const [lng, setLng] = useState(user?.default_lng ?? '')
  const title = user
    ? 'Tài khoản của bạn'
    : link
      ? 'Liên kết với Google'
      : pending
        ? 'Xác minh email'
        : register
          ? 'Tạo tài khoản'
          : 'Đăng nhập'
  async function act(url, method = 'POST', body) {
    setBusy(true)
    setError('')
    try {
      const result = await send(url, method, body)
      if (result?.linkRequired) setLink(result)
      else if (result?.verificationRequired) {
        const now = Date.now()
        setPending({
          ...result,
          expiresAt: now + result.expiresIn * 1000,
          resendAt: now + result.resendIn * 1000,
        })
      } else if (result?.code) setCode(result.code)
      else {
        if (url === '/auth/logout' && location.hash === '#admin') location.hash = 'home'
        location.reload()
      }
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  function submit(url, method) {
    return (e) => {
      e.preventDefault()
      const body = Object.fromEntries(new FormData(e.currentTarget))
      if (url === '/account') {
        body.default_lat = lat === '' ? null : Number(lat)
        body.default_lng = lng === '' ? null : Number(lng)
      }
      act(url, method, body)
    }
  }
  function locate() {
    if (!navigator.geolocation) {
      setError('Trình duyệt chưa hỗ trợ vị trí.')
      return
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLat(coords.latitude.toFixed(7))
        setLng(coords.longitude.toFixed(7))
        setError('')
      },
      () => setError('Không lấy được vị trí. Bạn có thể nhập tọa độ.'),
      { timeout: 10000 }
    )
  }
  return (
    <Modal title={title} close={close}>
      <div className="account-box">
        {!user && link ? (
          <form className="account-form" method="post" onSubmit={submit('/auth/google/link', 'POST')}>
            <small>
              Đã có tài khoản Lovia cho <strong>{link.email}</strong>. Nhập mật khẩu Lovia một lần để liên
              kết và giữ nguyên thư viện của bạn.
            </small>
            <input type="hidden" name="linkId" value={link.linkId} />
            <input type="email" name="email" value={link.email} autoComplete="username" readOnly hidden />
            <Password label="Mật khẩu Lovia" />
            <button className="primary" disabled={busy}>
              {busy ? 'Đang liên kết…' : 'Liên kết và đăng nhập'}
            </button>
            <button
              type="button"
              className="textbtn"
              disabled={busy}
              onClick={() => {
                setLink(null)
                setError('')
              }}
            >
              Quay lại
            </button>
          </form>
        ) : !user && pending ? (
          <VerifyEmail
            pending={pending}
            busy={busy}
            act={act}
            back={() => {
              setPending(null)
              setRegister(true)
              setError('')
            }}
          />
        ) : !user ? (
          <>
            <GoogleLogin busy={busy} submit={act} />
            <form
              key={register ? 'register' : 'login'}
              id={register ? 'registration-form' : 'login-form'}
              autoComplete="on"
              method="post"
              className="account-form"
              onSubmit={submit(register ? '/auth/register' : '/auth/login', 'POST')}
            >
              {register && (
                <label>
                  Tên hiển thị
                  <input name="name" required maxLength={100} autoComplete="name" />
                </label>
              )}
              <label>
                Email
                <input
                  type="email"
                  name="email"
                  required
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={254}
                />
              </label>
              <Password newPassword={register} />
              {register && (
                <small>Lovia sẽ gửi mã xác minh 6 số đến email này. Mã có hiệu lực trong 5 phút.</small>
              )}
              <button className="primary" disabled={busy}>
                {busy ? (register ? 'Đang gửi mã…' : 'Đang đăng nhập…') : title}
              </button>
            </form>
            {emailSignupEnabled ? (
              <button
                className="textbtn"
                disabled={busy}
                onClick={() => {
                  setError('')
                  setRegister(!register)
                }}
              >
                {register ? 'Đã có tài khoản? Đăng nhập' : 'Chưa có tài khoản? Đăng ký'}
              </button>
            ) : (
              <small>Đăng ký qua email đang tạm ngưng. Bạn có thể tạo tài khoản bằng Google.</small>
            )}
          </>
        ) : (
          <>
            <div className="account-row">
              <strong>{user.email}</strong>
              <button onClick={() => act('/auth/logout')} disabled={busy}>
                <LogOut size={15} />
                Đăng xuất
              </button>
            </div>
            {['google', 'both'].includes(user.auth_provider) && (
              <small>
                Đã liên kết với Google
                {user.auth_provider === 'both' ? ' · Bạn vẫn có thể đăng nhập bằng mật khẩu Lovia.' : ''}
              </small>
            )}
            {user.role === 'admin' && (
              <a className="soft" href="#admin" onClick={close}>
                <ShieldCheck size={17} />
                Trang quản trị
              </a>
            )}
            <form className="account-form" onSubmit={submit('/account', 'PUT')}>
              <label>
                Tên hiển thị
                <input name="name" required maxLength={100} defaultValue={user.name} />
              </label>
              <label>
                Ảnh đại diện
                <input
                  type="url"
                  name="avatar_url"
                  defaultValue={user.avatar_url || ''}
                  placeholder="https://…"
                />
              </label>
              <strong>Điểm xuất phát mặc định</strong>
              <small>
                Tọa độ được chia sẻ với người đã ghép đôi để tính đường đi. Để trống cả hai ô nếu bạn muốn
                giữ riêng vị trí.
              </small>
              <div className="account-row">
                <label>
                  Vĩ độ
                  <input
                    type="number"
                    step="any"
                    min="-90"
                    max="90"
                    value={lat}
                    onChange={(e) => setLat(e.target.value)}
                  />
                </label>
                <label>
                  Kinh độ
                  <input
                    type="number"
                    step="any"
                    min="-180"
                    max="180"
                    value={lng}
                    onChange={(e) => setLng(e.target.value)}
                  />
                </label>
              </div>
              <div className="account-row">
                <button type="button" className="textbtn" onClick={locate}>
                  <MapPin size={16} />
                  Vị trí hiện tại
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLat('')
                    setLng('')
                  }}
                >
                  Xóa tọa độ
                </button>
              </div>
              <button disabled={busy} className="primary">
                Lưu hồ sơ
              </button>
            </form>
            <details>
              <summary>
                <HeartHandshake size={17} />
                {user.partner ? 'Đã ghép với ' + user.partner.name : 'Ghép đôi'}
              </summary>
              {user.partner_id ? (
                <button
                  className="soft"
                  onClick={() => {
                    if (confirm('Ngừng ghép đôi và chia sẻ tọa độ?')) act('/pair', 'DELETE')
                  }}
                >
                  Hủy ghép đôi
                </button>
              ) : (
                <>
                  <small>
                    Chỉ gửi mã cho người bạn muốn ghép đôi. Hai người sẽ thấy tên và tọa độ mặc định của
                    nhau khi ghép thành công.
                  </small>
                  <button className="soft" disabled={busy} onClick={() => act('/pair/invite')}>
                    Tạo mã mời
                  </button>
                  {code && (
                    <div>
                      <strong>{code}</strong> · Hiệu lực 10 phút{' '}
                      <button className="textbtn" onClick={() => location.reload()}>
                        Kiểm tra ghép đôi
                      </button>
                    </div>
                  )}
                  <form className="account-form" onSubmit={submit('/pair', 'POST')}>
                    <label>
                      Mã của người ấy
                      <input name="code" maxLength={24} required />
                    </label>
                    <button className="primary" disabled={busy}>
                      Xác nhận ghép đôi
                    </button>
                  </form>
                </>
              )}
            </details>
            {user.auth_provider !== 'google' && (
              <details>
                <summary>Đổi mật khẩu</summary>
                <form className="account-form" onSubmit={submit('/account/password', 'PUT')}>
                  <Password name="current" label="Mật khẩu hiện tại" />
                  <Password newPassword label="Mật khẩu mới" />
                  <button className="primary" disabled={busy}>
                    Cập nhật mật khẩu
                  </button>
                </form>
              </details>
            )}
          </>
        )}
        {error && (
          <div className="account-error" role="alert">
            {error}
          </div>
        )}
        <button className="textbtn" onClick={info}>
          Thông tin và quyền riêng tư
        </button>
      </div>
    </Modal>
  )
}
