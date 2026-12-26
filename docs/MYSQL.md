# MySQL và quản trị Lovia

## Trên máy phát triển

Mở [Lovia](http://127.0.0.1:3000) và chọn **Đăng nhập**. Tài khoản quản trị ban đầu nằm trong `.data/quan-tri.txt`. Vào hồ sơ để đổi mật khẩu ngay sau lần đăng nhập đầu tiên. Sau khi đổi, xóa tệp mật khẩu ban đầu. Mở **Trang quản trị** trong hồ sơ hoặc truy cập [trang quản trị](http://127.0.0.1:3000/#admin).

Máy đang dùng MySQL Community 8.4 trên `127.0.0.1`, cổng `3317`, database `lovia`. Dùng thông tin `MYSQL_USER`, `MYSQL_PASSWORD` và chứng chỉ `MYSQL_CA` trong `.env` khi cần kết nối từ MySQL Workbench. Dịch vụ chạy riêng với XAMPP. Khi khởi động ứng dụng bằng `npm start`, Lovia có thể khởi động tiến trình MySQL riêng nếu cổng chưa mở và có `LOVIA_MYSQL_BIN` cùng `.data/mysql.ini`.

Trên Windows, MySQL của Lovia chạy ẩn. Nếu bạn tự chạy `npm start`, giữ mở terminal đang chạy Node.js. Khi MySQL cục bộ dừng, tải lại trang để Lovia tự khởi động lại MySQL. Nếu một phiên Lovia đã chạy, lệnh `npm start` sẽ hiện địa chỉ để bạn mở trong Chrome. Bạn có thể đóng terminal vừa chạy lệnh lần hai.

Giữ riêng thư mục `.data`, `.env` và thư mục nhạc. Thư mục `.data` có dữ liệu MySQL, chứng chỉ riêng, thông tin khởi tạo và dữ liệu xử lý video. Sao lưu bằng công cụ sao lưu MySQL trước khi di chuyển máy. Không xóa thư mục này khi cập nhật ứng dụng.

## Đăng nhập bằng Google

Chủ ứng dụng cấu hình một lần trong [Google Auth Platform](https://console.cloud.google.com/auth/clients). Xem [hướng dẫn của Google](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid).

1. Chọn dự án Lovia. Hoàn thành phần thông tin ứng dụng và đối tượng sử dụng nếu Google yêu cầu.
2. Vào **Clients**, chọn **Create client** rồi chọn **Web application**.
3. Trong **Authorized JavaScript origins**, thêm từng địa chỉ dùng để chạy Lovia. Khi phát triển, dùng `http://localhost`, `http://localhost:3000` và `http://127.0.0.1:3000`. Khi triển khai, thêm địa chỉ HTTPS thật. Chỉ nhập giao thức, tên máy và cổng, bỏ phần đường dẫn và dấu gạch chéo cuối.
4. Lưu Client ID dạng `123456-abc.apps.googleusercontent.com` vào `GOOGLE_CLIENT_ID` trong `.env`. Lovia dùng nút Google Identity Services và nhận ID token qua cửa sổ bật lên. Không cần Client Secret, URI chuyển hướng hay SMTP cho luồng Google.
5. Trên máy Windows chạy MySQL riêng của Lovia, mở lại hộp thoại đăng nhập để đọc cấu hình mới. Trên máy chủ khác, khởi động lại Node. Kiểm tra `/api/auth/google/config` có `enabled` bằng `true`. Nếu Google báo lỗi origin, kiểm tra địa chỉ trong Chrome khớp địa chỉ đã đăng ký.

Lovia chấp nhận Gmail và Google Workspace có email được xác minh. Backend [xác minh ID token](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token) và dùng trường `sub` làm mã liên kết duy nhất. Tài khoản Google mới nhận quyền user. Nếu email đã có tài khoản Lovia kích hoạt, người dùng xác nhận bằng mật khẩu Lovia một lần. Tài khoản chờ OTP chuyển sang Google sẽ xóa thông tin đăng nhập chưa xác minh. Mã đăng nhập tạm thời gắn với trình duyệt và lưu trong bộ nhớ tiến trình trong 10 phút.

Với database cũ chưa có `google_id`, nếu ứng dụng thiếu quyền ALTER, quản trị viên MySQL chạy một lần trước khi cập nhật.

```sql
ALTER TABLE users MODIFY password_hash VARCHAR(255) NULL,
      ADD google_id VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin UNIQUE,
      ADD auth_provider VARCHAR(8) GENERATED ALWAYS AS
        (CASE WHEN google_id IS NULL THEN 'password' WHEN password_hash IS NULL THEN 'google' ELSE 'both' END) STORED;
```

Kiểm thử riêng bằng `node --env-file=.env.test tests/google-browser.js` trên database `lovia_qa`. Bài kiểm thử dùng Google giả lập và tạo tài khoản thử.

## Xác minh email khi đăng ký

Lovia chấp nhận địa chỉ email hợp lệ, bao gồm Gmail. Để dùng Gmail làm địa chỉ gửi thư, hãy bật xác minh hai bước rồi tạo [mật khẩu ứng dụng Google](https://myaccount.google.com/apppasswords) theo [hướng dẫn của Google](https://support.google.com/accounts/answer/185833?hl=vi). Đặt các biến sau trong `.env` trên máy chủ.

```dotenv
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=
SMTP_PASS=
OTP_SECRET=
```

Điền địa chỉ gửi vào `SMTP_USER` và mật khẩu ứng dụng vào `SMTP_PASS`. Giữ nguyên `OTP_SECRET` nếu đã có. Trên máy mới, có thể tạo khóa bằng `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Không đưa các giá trị riêng tư vào mã nguồn. Trên máy Windows dùng MySQL riêng của Lovia, ứng dụng đọc địa chỉ gửi và mật khẩu trong `.env` khi gửi thư. Nếu thay `OTP_SECRET` hoặc triển khai trên máy khác, khởi động lại Node. Nếu thiếu cấu hình, đăng ký trả HTTP 503. Các tài khoản đã kích hoạt vẫn có thể đăng nhập.

Trong PowerShell tại thư mục dự án, chạy `npm run smtp:test` để kiểm tra đăng nhập SMTP. Chạy `npm run smtp:test -- nguoinhan@example.com` với địa chỉ của bạn để gửi một thư thử. Lệnh này không tạo tài khoản hay mã OTP. Để nhận mã có thể dùng, thực hiện đăng ký trong Lovia.

Tài khoản mới có `is_verified=0` và `is_active=0`. `otp_code` lưu HMAC của mã 6 số, `otp_expires_at` lưu thời hạn UTC sau 5 phút. Mỗi mã cho phép thử tối đa 5 lần trên tiến trình hiện tại. Sau 60 giây có thể yêu cầu mã mới. Khi xác minh thành công, hai cờ chuyển thành 1 và hai trường OTP được xóa. Nếu đóng biểu mẫu, đăng nhập bằng email và mật khẩu đã đăng ký để tiếp tục. HTTP 202 trả về `verificationRequired`, `email`, `verificationId`, `expiresIn` và `resendIn`. Hai giá trị thời gian tính bằng giây.

Khi nâng cấp từ bản cũ, tài khoản đang có được giữ quyền truy cập và tài khoản bị khóa vẫn bị khóa. Nếu tài khoản MySQL của ứng dụng thiếu quyền ALTER, quản trị viên cơ sở dữ liệu cần chạy hai câu lệnh sau một lần, trước khi khởi động bản mới trên bảng chưa có ba cột này.

```sql
ALTER TABLE users ADD is_verified BOOLEAN NOT NULL DEFAULT TRUE,
  ADD otp_code CHAR(64) CHARACTER SET ascii COLLATE ascii_bin,
  ADD otp_expires_at DATETIME;
ALTER TABLE users ALTER COLUMN is_verified SET DEFAULT FALSE;
```

## Trên máy khác

1. Tạo database MySQL 8.4 dùng `utf8mb4` và tài khoản riêng, có quyền SELECT, INSERT, UPDATE, DELETE, CREATE, INDEX và REFERENCES trên database đó.
2. Cấu hình biến MySQL theo [.env.example](../.env.example). Cài thư viện và build theo [README](../README.md). Máy chủ sẽ tạo bảng theo [schema.sql](../server/mysql/schema.sql) khi chạy lần đầu.
3. Chạy `npm run admin -- admin@example.com` một lần để tạo quản trị viên đầu tiên. Tệp thông tin đăng nhập chỉ được ghi mới. Các quản trị viên tiếp theo phải do quản trị viên hiện tại cấp quyền.
4. Dùng `npm start`. Không có `MYSQL_HOST` thì ứng dụng chạy chế độ tương thích SQLite dành cho khách, không có tính năng tài khoản. Nếu đã cấu hình MySQL nhưng kết nối lỗi, máy chủ dừng để tránh ghi sai kho.

## Cấu trúc và dữ liệu

- `users` lưu hồ sơ, mật khẩu băm scrypt với salt riêng, quyền, trạng thái, tọa độ và mã đối tác. API không trả mật khẩu băm. Tài khoản mới luôn là user. Khóa hoặc đổi quyền tài khoản sẽ hủy phiên đăng nhập hiện có.
- `places` lưu ghim, địa chỉ, tên tìm kiếm, loại địa điểm, URL Maps, link review và trạng thái duyệt. Ghim chờ duyệt chỉ được hiển thị cho người gửi và quản trị viên. Hệ thống tìm dữ liệu đã lưu trước khi gọi Geoapify và Goong. Không tự sao chép toàn bộ kết quả tìm kiếm ngoài vào database.
- `video_templates` lưu mẫu theo tuần, mẫu do quản trị viên thêm và link cộng đồng. Mã nguồn được giữ dạng chuỗi. Mẫu tắt sẽ bị ẩn khỏi danh sách và tìm kiếm. Mẫu có ảnh bìa dùng HTTPS hoặc đường dẫn tài nguyên cục bộ. MP4 xem trước dùng tệp cục bộ trong `public/capcut` hoặc `public/previews`.
- `template_keywords`, `favorites`, `place_reviews`, `login_sessions`, `pair_invites`, `migrations` lưu dữ liệu liên quan. Lần đầu kết nối, Lovia nhập dữ liệu cũ bằng một giao dịch và đánh dấu đã nhập. SQLite vẫn giữ phiên khách, dữ liệu tác vụ video, khóa tiến trình và bản dữ liệu cũ.
- Mã ghép đôi có hiệu lực 10 phút và chỉ dùng được một lần. Mỗi tài khoản có thể tự xóa tọa độ hoặc hủy ghép đôi. Tọa độ đã lưu được dùng cho các ô xuất phát trên bản đồ Geoapify.

## Truy vấn kiểm tra

```sql
SELECT id, name, role, is_verified, is_active, partner_id FROM users;
SELECT id, name, category, status FROM places WHERE name_no_accent LIKE 'tuft%';
SELECT id, title, duration, photo_count, badge FROM video_templates
WHERE is_active = 1 AND title_no_accent LIKE 'dua nhau%';
```

Kiểm thử tích hợp chạy bằng `node --env-file=.env.test tests/mysql-integration.js` trên một database thử riêng có tên bắt đầu bằng `lovia_qa`. Tập lệnh tạo dữ liệu kiểm thử. Không chỉ định database thật.
