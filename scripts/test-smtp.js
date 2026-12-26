import { smtpTransport } from '../server/mysql/verification.js'
import { email } from '../server/mysql/auth.js'

async function testSmtp() {
  const env = process.env
  const recipient = process.argv[2] ? email(process.argv[2]) : null
  const missing = ['SMTP_USER', 'SMTP_PASS'].filter((key) => !env[key]?.trim())
  if (missing.length) {
    console.error('Cần điền ' + missing.join(' và ') + ' trong .env của Lovia. Chưa gửi thư.')
    process.exitCode = 1
    return
  }
  const sender = email(env.SMTP_USER)
  const transport = smtpTransport(env)
  if (!transport) throw Error('Kiểm tra SMTP_PORT và thông tin máy chủ SMTP.')
  try {
    if (!recipient) {
      await transport.verify()
      console.log('Đã kết nối và đăng nhập SMTP thành công. Chưa gửi thư.')
      return
    }
    const result = await transport.sendMail({
      from: { name: 'Lovia', address: sender },
      to: { address: recipient },
      subject: 'Thư kiểm tra kết nối Lovia',
      text: 'Lovia gửi thư này để kiểm tra tính năng nhận email. Để nhận mã xác minh, hãy mở Lovia và chọn Tạo tài khoản.',
    })
    if (!result.accepted?.length) throw Error('SMTP từ chối thư thử.')
    console.log('Máy chủ SMTP đã nhận thư thử gửi tới ' + recipient + '. Hãy kiểm tra hộp thư và thư rác.')
  } finally {
    transport.close()
  }
}

testSmtp().catch((error) => {
  if (error.code === 'EAUTH')
    console.error('Đăng nhập SMTP bị từ chối. Kiểm tra Gmail gửi và mật khẩu ứng dụng Google.')
  else if (error.code) console.error('Không hoàn tất kiểm tra SMTP.', error.code)
  else console.error(error.message)
  process.exitCode = 1
})
