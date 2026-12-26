import { writeFileSync, mkdirSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { connect, one, schema } from '../server/mysql/connect.js'
import { createUser } from '../server/mysql/auth.js'

const pool = await connect()
try {
  await schema(pool)
  if (await one(pool, "SELECT id FROM users WHERE role='admin' LIMIT 1"))
    throw Error('Đã có quản trị viên. Hãy đăng nhập để phân quyền tài khoản khác.')
  const email = process.argv[2] || 'admin@lovia.local'
  const password = randomBytes(18).toString('base64url')
  mkdirSync('.data', { recursive: true })
  writeFileSync(
    '.data/quan-tri.txt',
    [email, password, 'Đăng nhập tại http://127.0.0.1:3000 rồi đổi mật khẩu và xóa tệp này.'].join('\n'),
    { mode: 0o600, flag: 'wx' }
  )
  await createUser(pool, { email, password, name: 'Quản trị Lovia' }, 'admin')
  console.log('Đã tạo quản trị viên. Thông tin đăng nhập ban đầu ở .data/quan-tri.txt.')
} finally {
  await pool.end()
}
