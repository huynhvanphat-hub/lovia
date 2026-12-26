// Driver messages may contain credentials, connection strings or SQL parameters.
const hints = {
  DB_URL_INVALID:
    'Sao chép lại Connection String từ TiDB (General), giữ <PASSWORD> và đặt mật khẩu riêng ở TIDB_PASSWORD.',
  DB_PASSWORD_PLACEHOLDER:
    'Nếu dùng TiDB Cloud, thêm TIDB_PASSWORD trên Render và giữ nguyên chuỗi từ General.',
  ER_ACCESS_DENIED_ERROR: 'Kiểm tra tên đăng nhập đầy đủ kèm tiền tố TiDB và mật khẩu.',
  ER_BAD_DB_ERROR: 'Kiểm tra database lovia đã được tạo đúng nhánh TiDB.',
  ER_DBACCESS_DENIED_ERROR: 'Kiểm tra quyền truy cập database của tài khoản TiDB.',
  ENOTFOUND: 'Kiểm tra tên máy chủ trong DATABASE_URL.',
  ETIMEDOUT: 'Kiểm tra host, cổng và danh sách IP cho phép của TiDB.',
  HANDSHAKE_SSL_ERROR: 'Kiểm tra tên máy chủ và chứng chỉ TLS của TiDB.',
}

export function startupError(error) {
  const code = /^[A-Z][A-Z0-9_]{1,64}$/.test(error.code || '') ? error.code : 'DB_UNKNOWN'
  const errno = Number.isInteger(error.errno) ? ' errno=' + error.errno : ''
  let hint = Object.hasOwn(hints, code) ? hints[code] : ''
  if (/ip (address )?.*(denied|not allowed|blocked)|allowlist|not allowed to connect/i.test(error.message))
    hint = 'Kiểm tra dải IP Outbound của Render trong IP Access List của TiDB.'
  return [error.loviaStage, code + errno, hint].filter(Boolean).join(' • ')
}
