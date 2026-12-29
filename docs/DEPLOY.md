# Đưa Lovia lên mạng

Người dùng truy cập địa chỉ Vercel. React gọi `/api/…` trên cùng tên miền. Vercel chuyển tiếp yêu cầu tới Render, còn Render kết nối TiDB bằng TLS và kiểm tra chứng chỉ máy chủ. Sau khi triển khai thành công, bạn có thể tắt máy cá nhân.

## 1. Chuẩn bị kho mã riêng tư

Giải nén `Lovia-deploy.zip` vào một thư mục mới và dùng [GitHub Desktop](https://desktop.github.com/) để tạo repository tại đó. Chọn **Publish repository** và giữ **Keep this code private**. Kiểm tra ở thư mục gốc trên GitHub có `package.json`, `render.yaml`, `vercel.json` và `server/mysql/schema.sql`. Không đưa thư mục dự án gốc, tệp .env, bản sao SQL cá nhân hoặc thư mục .data lên GitHub.

Vercel đã cấp `https://lovia-vn.vercel.app` cho dự án `lovia`. Nếu dùng tên miền khác, sửa FRONTEND_ORIGINS trong `render.yaml` và đồng bộ Blueprint.

## 2. Tạo cơ sở dữ liệu

1. Vào [TiDB Cloud](https://tidbcloud.com/), chọn **Create instance → Starter → MySQL-compatible**, ưu tiên Singapore nếu có. Giữ hạn mức miễn phí, không bật trả phí vượt mức.
2. Trong SQL Editor, chạy `CREATE DATABASE IF NOT EXISTS lovia CHARACTER SET utf8mb4;` và tạo một người dùng riêng cho ứng dụng có quyền đọc, ghi, tạo bảng và thay đổi schema trong database lovia.
3. Mở **Connect → Public**, chọn cấu hình MySQL. Sao chép thông tin kết nối từ bảng điều khiển. Giữ cả tiền tố trước dấu chấm của tên người dùng. Đặt tên database là `lovia`. Chuỗi để nhập **trên Render** có dạng sau.

   ```text
   mysql://PREFIX.USER:PASSWORD@HOST:4000/lovia
   ```

   Dùng đúng cổng được TiDB cung cấp. Nếu tự ghép chuỗi, mã hóa các ký tự đặc biệt trong tên đăng nhập và mật khẩu theo URL, ví dụ @ thành %40 và # thành %23. Đừng gửi mật khẩu cho trang mã hóa bên ngoài.

4. Trong quy tắc firewall của TiDB, chỉ cho phép các dải IP **Outbound** của dịch vụ Render ở bước 3. Nếu lần triển khai đầu chưa kết nối được, cập nhật danh sách IP rồi chọn **Manual Deploy** trên Render. Đây là [kết nối công khai có TLS](https://docs.pingcap.com/tidbcloud/connect-via-standard-connection-serverless/). Các dải IP có thể dùng chung nên vẫn cần bảo mật thông tin đăng nhập.

## 3. Chạy API trên Render

Tại [Render](https://dashboard.render.com/) chọn **New → Blueprint**, kết nối kho GitHub vừa tạo, kiểm tra đúng một Web Service gói **Free** ở Singapore. Tệp `render.yaml` cấu hình Node, lệnh build, chế độ API và kiểm tra sức khỏe.

| Biến chỉ đặt trên Render | Giá trị |
| --- | --- |
| DATABASE_URL | Chuỗi MySQL ở bước 2. Với TiDB Cloud Starter, bạn có thể sao chép nguyên chuỗi từ General → Connection String dạng `mysql://PREFIX.USER:<PASSWORD>@HOST:4000/lovia` |
| TIDB_PASSWORD | Nếu giữ nguyên `<PASSWORD>`, vào Render → lovia-api → Environment và thêm mật khẩu TiDB gốc vào biến này. Giữ nguyên ký tự đặc biệt, kể cả dấu %. Chọn Save, rebuild, and deploy. Chỉ áp dụng với máy chủ thuộc tidbcloud.com trên cổng 4000. |
| FRONTEND_ORIGINS | Blueprint đặt sẵn `https://lovia-vn.vercel.app`. Không thêm /#places hay ký tự * |
| GOOGLE_CLIENT_ID | Client ID loại Web application cho đăng nhập Google |
| GEOAPIFY_API_KEY | Khóa Geoapify cho tìm kiếm địa điểm và chỉ đường |
| GOONG_API_KEY, BRAVE_SEARCH_API_KEY | Tùy chọn cho nguồn tìm kiếm bổ sung |
| BREVO_API_KEY, OTP_FROM | Tùy chọn để gửi OTP qua [Brevo HTTPS](https://developers.brevo.com/reference/send-transac-email). OTP_FROM là email gửi đã xác minh |

Blueprint tự tạo OTP_SECRET. Giữ nguyên giá trị qua các lần triển khai. Render Free chặn các cổng SMTP thông thường. Khi thiếu cấu hình Brevo, Lovia vẫn hỗ trợ đăng nhập bằng mật khẩu hiện có và đăng ký qua Google. Thay các khóa từng bị lộ trước khi sử dụng công khai.

Sau khi triển khai, sao chép URL Render thật. Truy cập `https://TEN-API.onrender.com/api/health` và kiểm tra kết quả `{"ok":true}`. Trang gốc Render có thể trả về 404 vì chỉ phục vụ API.

Khi TiDB trống, lần chạy đầu nạp kho địa điểm công khai và danh sách mẫu từ mã nguồn. Tài khoản cục bộ, thông tin quản trị, đánh giá riêng, tệp nhạc cá nhân và video cũ không nằm trong gói. Sau khi tạo tài khoản Google trên web mới, dùng SQL Editor của TiDB để cấp quyền cho chính bạn. Kiểm tra email và ID trước khi chạy câu UPDATE, thay số 123 và địa chỉ ví dụ bằng dữ liệu đúng.

```sql
SELECT id, email, role FROM lovia.users WHERE email = 'ban@example.com' AND is_verified = 1;
UPDATE lovia.users SET role = 'admin'
WHERE id = 123 AND email = 'ban@example.com' AND is_verified = 1 AND is_active = 1;
```

### Đồng bộ nút Ẩn mẫu và Bật mẫu

Tại máy quản trị đã ghép với Lovia, đặt `LOVIA_SYNC_VISIBILITY=true` trong `.env`. Máy phải có khóa Ed25519 riêng tại `.data/visibility-owner/device.pem`. Giữ khóa này ở máy quản trị và loại khỏi các gói triển khai. Chỉ đưa khóa công khai tương ứng `server/mysql/visibility-device.pub` lên GitHub.

Sau khi kiểm tra phiên admin, máy gửi lệnh có chữ ký đến dịch vụ Render của Lovia. Dịch vụ chỉ cho phép đọc danh sách mẫu và cập nhật `is_active` theo ID. Mỗi lệnh có hiệu lực 90 giây và chỉ được xử lý một lần. Khi mở danh sách quản trị, máy đối chiếu trạng thái với website. Thêm và sửa nội dung mẫu, tài khoản và địa điểm vẫn dùng cơ sở dữ liệu của từng môi trường.

Để ngắt quyền máy đã ghép, đặt `LOVIA_DISABLE_VISIBILITY_SYNC=true` trên Render và triển khai lại. Nếu thay máy hoặc mất khóa, thay khóa công khai trong kho bằng khóa của máy mới trước khi bật lại đồng bộ.

## 4. Xuất bản React

Tại [Vercel](https://vercel.com/dashboard), mở dự án đã kết nối với kho GitHub, giữ thư mục gốc, chọn Vite, Node 24 và gói Hobby cho dự án cá nhân. [Cấu hình chuyển tiếp](https://vercel.com/docs/rewrites) trong `vercel.json` dùng `https://lovia-api-j7fq.onrender.com`. Để đổi máy chủ, đổi tên miền trong `rewrites[0].destination`, giữ nguyên `/api/:path*` và triển khai lại Vercel. Biến LOVIA_API_ORIGIN chỉ dùng cho lệnh thiết lập lịch kiểm tra.

Đối chiếu tên miền Production với FRONTEND_ORIGINS trên Render. Tại [Google Auth Platform → Clients](https://console.cloud.google.com/auth/clients) thêm đúng địa chỉ Vercel vào **Authorized JavaScript origins**. Dùng địa chỉ Production khi đăng nhập.

Kiểm tra từ PowerShell trong thư mục dự án, thay URL ví dụ bằng tên miền thật.

```powershell
npm.cmd run cloud:check -- https://lovia-vn.vercel.app
```

Sau đó thử đăng nhập Google và tìm địa điểm ở Cao Lãnh trên Chrome. Chỉ gửi tên miền Vercel cho người dùng. API Render vẫn có địa chỉ công khai và kiểm tra quyền ở phía máy chủ.

## 5. Kiểm tra mỗi 10 phút

Tại [cron-job.org](https://console.cron-job.org/) tạo một lịch HTTP GET đến `https://TEN-API.onrender.com/api/health`, chọn **Every 10 minutes** và bật lịch. Xem lịch sử để kiểm tra hai lượt liên tiếp có HTTP 200.

Nếu muốn tạo lịch bằng lệnh, lấy API key ở Settings của cron-job.org, sao chép `.env.cloud.example` thành `.env.cloud` trên máy và điền hai biến. Chạy `npm.cmd run cloud:monitor` một lần. Lệnh kiểm tra API trước, rồi tạo hoặc cập nhật lịch Lovia của đúng URL đó. Chỉ chọn một cách tạo lịch.

## Hạn mức và tên miền riêng

- [Render Free](https://render.com/docs/free) ngủ sau 15 phút không nhận yêu cầu và chia sẻ 750 giờ mỗi tháng trong workspace. Một dịch vụ chạy cả tháng 31 ngày dùng 744 giờ. Lịch ping có thể gián đoạn. Tệp trên Render, video xuất tạm và phiên khách cục bộ có thể mất khi dịch vụ ngủ, khởi động lại hoặc triển khai lại. Tài khoản và dữ liệu SQL nằm trên TiDB.
- [TiDB Starter](https://docs.pingcap.com/tidbcloud/serverless-limitations/) có giới hạn lưu trữ và truy vấn. Theo dõi mức sử dụng của cả ba dịch vụ và các API bổ sung. Để giữ chi phí bằng 0, giữ gói miễn phí, tắt tùy chọn nâng cấp tự động và giới hạn chi tiêu nếu có.
- Khi có tên miền riêng, thêm tên miền chính vào Vercel, thêm `api.tenmien.vn` vào Render nếu cần và đặt DNS theo từng dashboard. Cập nhật FRONTEND_ORIGINS và Google với tên miền chính. Có thể cho phép đồng thời hai tên miền bằng dấu phẩy. Nếu chuyển sang tên miền API mới, sửa `vercel.json`, triển khai lại và cập nhật URL lịch kiểm tra.
