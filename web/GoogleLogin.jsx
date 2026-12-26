import React, { useEffect, useRef, useState } from 'react'
import { api } from './ui'

let loading
let initialized
let receive
function loadGoogle() {
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://accounts.google.com/gsi/client?hl=vi'
      script.async = true
      script.referrerPolicy = 'strict-origin-when-cross-origin'
      const timeout = setTimeout(() => reject(new Error()), 12000)
      script.onload = () => {
        clearTimeout(timeout)
        resolve(window.google?.accounts?.id)
      }
      script.onerror = () => {
        clearTimeout(timeout)
        reject(new Error())
      }
      document.head.append(script)
    })
  }
  return loading
}

export default function GoogleLogin({ busy, submit }) {
  const container = useRef(null)
  const onToken = useRef()
  onToken.current = (credential) => {
    if (!busy && credential) submit('/auth/google', 'POST', { credential })
  }
  const [state, setState] = useState('loading')
  useEffect(() => {
    let active = true
    const handler = ({ credential }) => onToken.current(credential)
    async function setup() {
      const config = await api('/auth/google/config')
      if (!active) return
      if (!config.enabled) return setState('disabled')
      const id = await loadGoogle()
      if (!active) return
      const key = config.clientId + ':' + config.nonce
      if (initialized && initialized !== key) return setState('expired')
      receive = handler
      if (!initialized) {
        id.initialize({
          client_id: config.clientId,
          nonce: config.nonce,
          callback: (response) => receive?.(response),
          auto_select: false,
          ux_mode: 'popup',
        })
        initialized = key
      }
      const mount = container.current
      mount.replaceChildren()
      id.renderButton(mount, {
        theme: 'outline',
        type: 'standard',
        size: 'large',
        text: 'continue_with',
        shape: 'pill',
        locale: 'vi',
        width: Math.min(mount.clientWidth || 300, 400),
      })
      setState('ready')
    }
    setup().catch(() => {
      if (active) setState('error')
    })
    return () => {
      active = false
      if (receive === handler) receive = null
    }
  }, [])
  if (state === 'disabled') {
    if (!['localhost', '127.0.0.1'].includes(location.hostname)) return null
    return (
      <details className="google-setup">
        <summary>Thiết lập đăng nhập Google</summary>
        <small>
          Chủ ứng dụng cần tạo{' '}
          <a target="_blank" rel="noreferrer" href="https://console.cloud.google.com/auth/clients">
            Client ID cho web
          </a>{' '}
          với địa chỉ <b>{location.origin}</b>. Lưu vào <code>GOOGLE_CLIENT_ID</code> trong{' '}
          <code>.env</code> rồi mở lại cửa sổ này.
        </small>
      </details>
    )
  }
  if (state === 'error' || state === 'expired')
    return (
      <small role="status">
        {state === 'expired' ? 'Phiên đăng nhập Google đã hết hạn.' : 'Chưa tải được đăng nhập Google.'}{' '}
        <button type="button" className="textbtn" onClick={() => location.reload()}>
          Tải lại trang
        </button>
      </small>
    )
  return (
    <div className="google-login">
      <div className="google-button" ref={container} inert={busy} />
      {state === 'ready' ? <span>hoặc dùng email</span> : <small>Đang tải đăng nhập Google…</small>}
    </div>
  )
}
