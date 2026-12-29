# REST API Lovia

Máy chủ mặc định là `http://127.0.0.1:3000/api`. Giao diện và API cùng nguồn. Cookie `lovia` do máy chủ cấp. Trong Postman, giữ cookie giữa các yêu cầu. Máy chủ trả lỗi dạng JSON `{"error":"Thông báo"}`.

## Tài khoản và quản trị MySQL

Các đường dẫn dưới đây có tiền tố `/api`. Xem [MySQL](MYSQL.md) để tạo quản trị viên đầu tiên.

| HTTP | Đường dẫn | Chức năng |
| --- | --- | --- |
| POST | `/auth/register` | Gửi `name`, `email`, `password` (10–128 ký tự). Trả HTTP 202 và gửi OTP qua SMTP. Chưa tạo phiên. |
| POST | `/auth/verify-otp` | Gửi `email`, `verificationId` và `code` là chuỗi 6 chữ số. Mã đúng sẽ kích hoạt tài khoản và cấp cookie HttpOnly. |
| POST | `/auth/resend-otp` | Gửi `email`, `verificationId` để xin mã mới sau ít nhất 60 giây. Trả HTTP 202. |
| GET | `/auth/google/config` | Khi đã cấu hình, trả `enabled`, `clientId`, `nonce` và đặt cookie HttpOnly dùng trong 10 phút. Nếu chưa có Client ID, trả `enabled: false`. |
| POST | `/auth/google` | Gửi `credential` do Google Identity Services cấp từ cùng trình duyệt. Thành công trả HTTP 200 và cookie phiên. Nếu cần liên kết, trả HTTP 202 cùng `linkRequired`, `email`, `linkId`. |
| POST | `/auth/google/link` | Gửi `linkId` và `password` hiện tại của Lovia để xác nhận liên kết. Không gửi mật khẩu Google. |
| POST | `/auth/login` | Gửi `email`, `password`. Tài khoản đã kích hoạt nhận cookie HttpOnly. Nếu còn chờ xác minh, trả HTTP 202 để tiếp tục nhập mã. |
| POST | `/auth/logout` | Hủy phiên hiện tại. |
| PUT | `/account` | Cập nhật name, avatar_url, default_lat và default_lng. Để cả hai tọa độ null để xóa. |
| PUT | `/account/password` | Nhận current và password, hủy phiên cũ. |
| POST | `/pair/invite`, `/pair` | Tạo mã mời hoặc nhập code để ghép đôi. |
| DELETE | `/pair` | Hủy ghép đôi hai chiều. |
| GET | `/admin/templates`, `/admin/places`, `/admin/users` | Danh sách quản trị. Yêu cầu role admin. |
| POST, PUT, PATCH | `/admin/templates`, `/admin/templates/:id` | Thêm mẫu, sửa mẫu theo id hoặc đổi is_active. |
| POST, PATCH, DELETE | `/admin/places`, `/admin/places/:id` | Thêm, duyệt hoặc xóa địa điểm. |
| PATCH | `/admin/users/:id` | Đổi role và is_active, không cho phép tự đổi. |

## Điểm cuối

| HTTP | Đường dẫn | Kết quả |
| --- | --- | --- |
| GET | `/health` | `{"ok":true}` |
| GET | `/templates` | Danh mục Lovia cùng `weekly.date` và `weekly.items`. Trình duyệt lọc danh sách tuần theo chủ đề, tên mẫu, nhạc và tác giả. |
| GET | `/capcut/:id/play` | Video MP4 có âm thanh cho mẫu đã công bố, hỗ trợ Range để tua. Trong `weekly.items` và `archived`, `playback.url` dẫn tới video, `playback.track` là tên bài nghe thử hoặc null nếu dùng tiếng trong video gốc. Thiếu `playback` thì mở liên kết CapCut. |
| GET | `/template-search?q=hoang%20hon` | Chỉ tìm trong Lovia. Trả `capcut` (gồm các tuần trước), `templates` và `shared`. Tối đa 100 ký tự. |
| POST | `/template-links` | Gửi JSON `{"query":"tên mẫu","url":"https://www.capcut.com/t/abcd1234/"}`. Từ khóa và URL được chia sẻ trên máy chủ này. Trả 201 khi thêm, 200 khi đã có cùng link và từ khóa. |
| GET | `/capcut-search?q=tinh%20yeu` | Sau khi bấm nút, kiểm tra trang chủ đề bằng HEAD rồi chuyển hướng 302 sang CapCut hoặc Google giới hạn trên capcut.com. |
| GET | `/templates?q=hoang%20hon&category=romantic` | `categories` và `templates`. Hai bộ lọc đều tùy chọn. |
| GET | `/tiktok?q=giut%20giut` | Tối đa 12 kết quả. Clip cục bộ có `reference`, clip TikTok có `author`, `url`, `player`. Mã mẫu gợi ý nằm ở `style` nếu có. Bỏ q để lấy gợi ý trang chủ. |
| GET | `/references/rush` | Phát MP4 mẫu 3, hỗ trợ Range. Thêm `/poster` để tải ảnh bìa JPEG. Chỉ cho phép bảy mã mẫu khi có tệp tương ứng trong CAPCUT_DIR. |
| GET | `/templates/rush/download` | Tải tệp .lovia JSON phiên bản 1 sau khi xác nhận. Trình chỉnh sửa kiểm tra mã mẫu và phiên bản với danh mục nội bộ. |
| GET | `/music` | 28 bài, gồm ID hai chữ số, tiêu đề, nghệ sĩ và trạng thái `ready`. Khi đã nhập bằng script còn có `start`, `seconds`. |
| GET | `/music/01` | Nghe đoạn MP3 tối đa 50 giây. Hỗ trợ `Range: bytes=0-1` (206), trả 404 nếu chưa có bản thu. |
| GET | `/music/01?download=1` | Tải cùng đoạn MP3 với tên `01 - Thành Đô.mp3` qua `Content-Disposition: attachment`. Chỉ bật hai nút nếu `ready=true`. |
| GET | `/me` | Mảng ID yêu thích, `archived` chứa mẫu CapCut đã lưu từ tuần trước không còn trong danh sách hiện tại, video của phiên và cấu hình bản đồ phía trình duyệt |
| PUT | `/favorites/sunset` | Lưu mẫu. Với CapCut dùng mã chuỗi `cc_<id>` trong weekly.items. Gửi lặp vẫn chỉ có một bản ghi. Trả 204. |
| DELETE | `/favorites/sunset` | Bỏ lưu, trả 204 |
| POST | `/videos` | Nhận multipart, trả 202 cùng đối tượng tác vụ |
| GET | `/videos` | Danh sách của phiên theo thứ tự mới nhất |
| GET | `/videos/{id}` | Trạng thái, tiến độ 0–100, thời lượng, lỗi nếu có |
| GET | `/videos/{id}/file` | MP4, hỗ trợ Range. Thêm `?download=1` để tải về. |
| DELETE | `/videos/{id}` | Xóa video đã hoàn thành hoặc thất bại, trả 204 |
| POST | `/places/suggest` | Gửi JSON `{"input":"Quận 5","kind":"area"}` để nhận danh sách gợi ý `{id,text}`. Dùng `origin` khi tìm điểm xuất phát. |
| GET | `/places?q=cafe&area=Quan%205` | Tối đa 12 kết quả. Có thể thêm `areaId` từ gợi ý để xác định khung tìm kiếm. Vẫn nhận tham số `q` riêng. |
| GET | `/places/{placeId}` | Chi tiết, số sao, lượt đánh giá, thông tin người viết và bình luận |
| POST | `/routes` | Tính quãng đường và thời gian từ một hoặc hai địa chỉ đến cùng một địa điểm. |

## Chế độ Geoapify

Leaflet tải nền từ OpenStreetMap. Nếu gặp lỗi hoặc chờ quá 10 giây, ứng dụng chuyển sang `GET /map-tiles/{z}/{x}/{y}.png` qua cùng tên miền. Backend dùng `GEOAPIFY_API_KEY` trên Render để lấy ảnh PNG Geoapify. Vercel chuyển tiếp `/api/*` và không cần chứa khóa. Mức thu phóng từ 0 đến 19, chỉ số x và y từ 0 đến 2ᶻ − 1. Giới hạn 60 yêu cầu/phút cho mỗi IP, trình duyệt có thể lưu ảnh một giờ.

Khi `GET /me` trả `mapProvider: "geoapify"`, dùng danh sách `GET /places` cho tên và vị trí của điểm hẹn. Dùng `GET /places/{id}` để lấy điểm trung bình, tổng lượt và tối đa 30 bình luận gần đây, ưu tiên đánh giá của phiên hiện tại. Gửi `PUT /places/{id}/review` với JSON `{"rating":5,"text":"Không gian yên tĩnh"}` để ghi hoặc cập nhật. Điểm nguyên từ 1 đến 5. Bình luận tối đa 600 ký tự, có thể để trống. Gửi `DELETE /places/{id}/review` để xóa đánh giá của mình.

Khi gọi `POST /routes`, gửi thêm `destination` lấy từ trường `location` của điểm hẹn. Mỗi người có `location` từ gợi ý hoặc trường `address` nhập tay. Tọa độ có dạng `{"latitude":10.75,"longitude":106.67}`. Kết quả Geoapify có `path` là danh sách cặp [vĩ độ, kinh độ] dùng với Leaflet. Kết quả Google có `encodedPolyline`.

## So sánh đường đi

`GET /me` công bố `mapProvider`, `placesEnabled`, `routesEnabled`, `mapsKey` và `mapId`. Khóa dịch vụ phía máy chủ chỉ được gửi tới nhà cung cấp tương ứng. Dùng `Content-Type: application/json` khi POST và gửi địa chỉ trong phần thân yêu cầu.

Ví dụ yêu cầu tới `POST /api/routes`. Thay các mã minh họa bằng Place ID Google trả về.

```json
{
  "destinationId": "PLACE_ID_DIEM_HEN",
  "origins": [
    {"id": "a", "placeId": "PLACE_ID_A", "mode": "TWO_WHEELER"},
    {"id": "b", "address": "Chợ Bến Thành, TP.HCM", "mode": "DRIVE"}
  ]
}
```

Mỗi người dùng mã riêng `a` hoặc `b`, chọn `TWO_WHEELER`, `DRIVE` hoặc `WALK`. Mỗi điểm xuất phát có `placeId` hoặc `address` tối đa 200 ký tự. Phản hồi là mảng theo thứ tự đầu vào. Mỗi phần tử gồm `id`, `distanceMeters`, `durationSeconds`, `encodedPolyline` hoặc `id` và `error` nếu một tuyến gặp lỗi. Dữ liệu sai trả 400. Thiếu khóa trả 503. Nếu chưa xác định được vùng tìm kiếm, `GET /places` trả 422.

## Xuất clip bằng PowerShell

Chạy từ thư mục gốc sau khi bật máy chủ. Hai yêu cầu theo dõi và tải xuống dùng lại phiên của yêu cầu tạo.

```powershell
$base = 'http://127.0.0.1:3000/api'
$job = rtk proxy curl.exe -fsS -c .tmp-session.txt -F 'title=Demo' -F 'ratio=9:16' -F 'seconds=3' -F 'transition=fade' -F 'tone=natural' -F 'motion=fit' -F 'music=piano' -F 'photos=@public/covers/sunset.webp' -F 'photos=@public/covers/escape.webp' "$base/videos" | ConvertFrom-Json
rtk proxy curl.exe -fsS -b .tmp-session.txt "$base/videos/$($job.id)"
# Khi status là ready
rtk proxy curl.exe -fsS -b .tmp-session.txt -o lovia-demo.mp4 "$base/videos/$($job.id)/file"
```

## Các trường multipart

| Tên | Giá trị |
| --- | --- |
| `photos` | Lặp 1–12 lần theo thứ tự ảnh. JPG, PNG, WebP tĩnh. |
| `title` | Tên video 1–80 ký tự |
| `ratio` | `9:16` (720×1280), `16:9` (1280×720), `1:1` (960×960) |
| `seconds` | Số nguyên 1–6, áp dụng cho từng ảnh trong chế độ tự do |
| `film` | Tùy chọn. Các mã crush, rain, rush, pop, afterglow, spring, booth lần lượt ứng với mẫu 1–7. Chỉ dùng tỉ lệ 9:16. Chế độ này giữ thời lượng và hiệu ứng cố định, bỏ qua giá trị seconds, motion, transition, tone sau khi kiểm tra đầu vào. |
| `transition` | `fade`, `slideleft`, `wipeleft`, `cut` |
| `tone` | `natural`, `warm`, `mono`, `cool` |
| `motion` | `in`, `out`, `shake`, `bounce`, `still` hoặc `fit` để giữ trọn ảnh trên nền mờ |
| `music` | `silent`, `piano`, `pulse`, `sunshine`, `midnight`, `custom`, `reference` (nhạc trong MP4 ứng với `film` nếu có) |
| `audio` | Đúng một MP3 hoặc WAV khi chọn `custom`. Bỏ trường này với các lựa chọn khác. |
| `overlay` | Tùy chọn. Ảnh PNG trong suốt có chữ do trình duyệt tạo. |

Mỗi tệp gửi tới API tối đa 12 MiB. Khi chọn bài trong thư viện, trình duyệt lấy đoạn nhạc từ `/music/{id}`, cắt phần khớp với thời lượng clip và gửi WAV qua trường `audio` với `music=custom`. Phần nhạc trong video không vượt quá 50 giây.

`GET /tiktok` trả trường `source` là `references` cho clip có bản dựng cục bộ, `selection` cho bộ sưu tập, `link` cho liên kết trực tiếp, `brave` cho kết quả tìm kiếm trực tuyến hoặc `fallback` khi nguồn tìm kiếm gặp lỗi. `GET /templates?category=fresh` trả bảy mẫu mới.

Ví dụ phản hồi khi đã xuất xong.

```json
{
  "id": "66eac571-086f-4e73-bfee-fc4420ea967a",
  "title": "Demo",
  "created": 1797926400000,
  "duration": 6,
  "ratio": "9:16",
  "status": "ready",
  "progress": 100,
  "error": null
}
```

Gọi `GET /videos/{id}` mỗi 1–2 giây và dừng khi nhận `ready` hoặc `failed`. Trường `created` tính theo mili giây Unix, `duration` tính theo giây. Ảnh hỏng có thể được phát hiện sau khi API đã trả 202. Khi đó tác vụ chuyển sang `failed`, kèm mô tả trong `error`.

## Xử lý lỗi

| Mã HTTP | Cách xử lý |
| --- | --- |
| 400 / 415 | Kiểm tra tham số và kiểu multipart |
| 403 | Gửi từ đúng nguồn của ứng dụng |
| 404 | Kiểm tra ID, phiên sở hữu hoặc hạn lưu |
| 409 | Chờ tác vụ hoàn thành trước khi tải hoặc xóa |
| 413 | Giảm số lượng hoặc dung lượng tệp |
| 429 | Chờ bớt tác vụ, kiểm tra giới hạn tốc độ và hạn mức Places |
| 502 / 503 | Kiểm tra cấu hình Google Cloud hoặc mở Google Maps trực tiếp |
