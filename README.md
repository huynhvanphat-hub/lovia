# Lovia · Chuyện đôi mình

[Đưa Lovia lên Vercel, Render và TiDB Cloud Starter](docs/DEPLOY.md)

Ứng dụng web tiếng Việt dành cho các cặp đôi. Trang chủ hiển thị các mẫu CapCut chọn lọc theo tuần. Trong **Sửa trong Lovia**, bạn có thể chọn một trong 22 mẫu Lovia, sắp xếp ảnh, thêm nhạc và chữ, xem trước rồi tải MP4. Tab **Địa điểm hẹn hò** tìm địa điểm trên Google Maps. Ứng dụng hỗ trợ cả màn hình điện thoại và máy tính.

![Trang chọn mẫu Lovia](docs/lovia.jpg)

[Xem clip mẫu](docs/lovia.mp4) · [Tài liệu REST API](docs/API.md) · [Nguồn ảnh](CREDITS.md)

## MySQL và quản trị

Xem [hướng dẫn MySQL](docs/MYSQL.md) và [cấu trúc SQL](server/mysql/schema.sql). Sau khi đăng nhập tài khoản admin, bấm tên tài khoản → **Trang quản trị** để quản lý mẫu, địa điểm và người dùng.

## Chạy tại máy

Dùng Node.js 24 và npm. Từ thư mục `C:\AppLove`, chạy các lệnh sau cho lần cài đầu tiên. Nếu đã có `node_modules` và `dist`, chỉ cần lệnh cuối.

```powershell
rtk proxy npm.cmd ci
rtk proxy npm.cmd run build
rtk proxy npm.cmd start
```

Mở [http://127.0.0.1:3000](http://127.0.0.1:3000). Để sửa giao diện với Vite, dừng máy chủ bằng Ctrl+C rồi chạy `rtk proxy npm.cmd run dev`. Khi sửa backend, khởi động lại Node. RTK là công cụ chạy lệnh của máy phát triển. Trên máy khác có thể dùng trực tiếp `npm ci`, `npm run build`, `npm start`.

FFmpeg được cài cùng gói `ffmpeg-static`. Nếu trình cài chặn tải tệp thực thi, đặt `FFMPEG_PATH` trong `.env` trỏ tới bản FFmpeg hỗ trợ libx264, AAC, zoompan và xfade. SQLite tích hợp trong Node.js. Mỗi thư mục dữ liệu được một tiến trình quản lý.

## Dùng thử trong 2 phút

1. Vào **Sửa trong Lovia**. Tìm `hoang hon`, nhấn trái tim để lưu **Hoàng hôn bên em**. Vào **Thư viện** và mở lại mẫu.
2. Chọn vài ảnh JPG, PNG hoặc WebP, tối đa 12 ảnh, mỗi ảnh tối đa 12 MiB và 50 megapixel. Có thể dùng ảnh ở `public/covers`. Ảnh minh họa chỉ dùng để xem thử đến khi bạn chọn ảnh.
3. Dùng mũi tên sắp xếp, đặt thời lượng từ 1 đến 6 giây mỗi ảnh và chỉnh chữ. Xóa nội dung ô **Chữ trên video** nếu chỉ muốn ảnh. Dùng **Cách hiển thị ảnh → Trọn ảnh · Nền mờ** để giữ đủ khung hình.
4. Nhấn **Bài hát thịnh hành** tại trang chủ hoặc trong trình chỉnh sửa để nghe thử và chọn nhạc. Bạn cũng có thể dùng nhạc nền có sẵn, thêm MP3/WAV của mình hoặc tắt nhạc. Bấm **Xuất MP4**. Theo dõi tiến độ và tải clip tại **Thư viện → Video của bạn**. Lovia không chèn logo vào video. Nội dung có sẵn trong ảnh đầu vào được giữ nguyên.
5. Vào **Địa điểm hẹn hò**, nhập khu vực như `Quận 5, TP. Hồ Chí Minh` hoặc `Thủ Dầu Một, Bình Dương`, rồi tìm **Cà phê sân vườn**. Khi đã kết nối Geoapify hoặc Google, bạn có thể chọn địa điểm dưới bản đồ để xem đánh giá và đường đi.
6. Vào **Mẫu CapCut**, chọn chủ đề hoặc tìm theo tên nhạc. Bấm **Dùng mẫu này** để mở đúng mẫu trên CapCut.

## Video và âm nhạc

Tab **Xu hướng** có bảy mẫu dựng từ các video tham khảo. Rê chuột lên ảnh bìa để xem trước hoặc mở mẫu và nhấn phát thử trên điện thoại. Danh sách do người dùng tuyển chọn, không phải bảng xếp hạng trực tuyến.

| Mẫu | Tên | Số ảnh tối đa | Thời lượng | Hiệu ứng chính |
| --- | --- | --- | --- | --- |
| 1 | Bốn ô thương nhớ | 2 | 32 giây | Thu về bốn ô, chuyển ảnh ở 18,3 giây |
| 2 | Bóng đôi đêm về | 2 | 25,3 giây | Ánh đèn trầm, đổi cảnh ở 10,4 giây |
| 3 | Nhịp yêu | 12 | 8,8 giây | Lưới ảnh, cắt nhanh, màn trập chéo |
| 4 | Ngày mình cười | 2 | 28,7 giây | Sắc phim ấm, vệt chuyển động |
| 5 | Theo em đến biển | 2 | 25,4 giây | Ánh hồng, hạt sáng và chữ phóng nhẹ khi có nội dung |
| 6 | Thước phim nghiêng | 2 | 32 giây | Bốn ô, xoay nhẹ, nhòe theo hướng chuyển động |
| 7 | Hai nửa khung hình | 4 | 41,3 giây | Đen trắng, chia đôi, chồng ảnh |

Đặt `CAPCUT_DIR=C:/Mau_CapCut` trong `.env` và khởi động lại để hiện clip từ `Mau 1.mp4` đến `Mau 7.mp4`. Chỉ bật khi bạn muốn cho người truy cập ứng dụng xem các tệp này. Khi thiếu tệp, mẫu tương ứng vẫn có bản minh họa và nhạc có sẵn. Lovia giữ nhịp chuyển cảnh khi đổi bài. Nếu chọn ít ảnh hơn số vị trí, ứng dụng lặp ảnh theo thứ tự.

- Nhập `giật beat`, `buồn`, `vui`, `chill` hoặc tên bài vào thanh tìm kiếm. Dán liên kết dạng `https://www.tiktok.com/@tacgia/video/123...` để mở một video cụ thể.
- Ở clip đã có bản dựng, chọn **Tải & chỉnh sửa**. Xác nhận để tải tệp `.lovia` và mở trình sửa ảnh. **Thư viện → Mở mẫu .lovia** khôi phục bản dựng. Tệp chứa thông số của mẫu theo phiên bản, không chứa ảnh cá nhân, nhạc hay MP4.
- Với clip ngoài, xem trước và chọn **Tải mẫu tương tự** hoặc theo liên kết đến TikTok để dùng mẫu gốc khi tác giả [gắn liên kết CapCut](https://www.capcut.com/help/tiktok-switching-to-capcut-templates). Clip đã xuất không chứa các lớp chỉnh sửa CapCut.
- Thư viện có 28 mục. Bài có tệp hiển thị nút nghe và **Dùng bài**. Với mục chưa có bản thu, dùng **Thêm tệp**. [Cách nhập hàng loạt](music/README.md) dành cho chủ máy chủ.
- Âm thanh tối đa 50 giây. Lovia đề xuất đoạn có nhịp và năng lượng nổi bật, sau đó bạn có thể kéo điểm bắt đầu. Nếu clip dài hơn nhạc, phần cuối sẽ im lặng. Bản ghi đầy đủ trên máy cá nhân không được đưa vào ZIP mã nguồn.

## Tích hợp bên ngoài

**TikTok.** [Danh mục](server/clip-catalog.js) gồm các liên kết công khai theo chủ đề. Backend tìm theo chủ đề và React hiển thị bằng [trình phát TikTok](https://developers.tiktok.com/docs/en/embed-player). Clip có thể bị gỡ hoặc giới hạn theo khu vực. Chọn **Tìm trên TikTok** để xem thêm. Có thể đặt `BRAVE_SEARCH_API_KEY` cho [Brave Video Search](https://api-dashboard.search.brave.com/app/documentation/video-search/query) để tìm thêm video công khai trên miền TikTok theo từ khóa trong tháng gần nhất. Bộ lọc dựa trên tiêu đề và mô tả để hạn chế clip có nhãn AI. Nếu dịch vụ không trả kết quả phù hợp, hệ thống dùng danh mục tuyển chọn. Trình duyệt chỉ nhận URL TikTok đã kiểm tra.

**CapCut.** [Kho theo tuần](server/weekly.json) có 15–20 mẫu. [Hướng dẫn cập nhật](docs/CAPCUT.md) mô tả cách kiểm tra và nhập danh sách vào MySQL. Trên điện thoại, Lovia thử mở ứng dụng bằng mã mẫu. Máy tính và trình duyệt không mở được ứng dụng sẽ chuyển tới trang mẫu chính thức. Khả năng chỉnh sửa, nhạc, logo khi xuất và quyền sử dụng tùy mẫu và [phiên bản CapCut](https://www.capcut.com/help/use-template). Các mẫu Lovia dùng trình chỉnh sửa riêng và xuất bằng FFmpeg.

### Địa điểm hẹn hò

Nhập tên hoặc một cụm như `khách sạn view đẹp tại Vũng Tàu`. Khu vực trong câu được ưu tiên trước ô khu vực. Tên khách sạn có từ gợi ý cảnh biển được ưu tiên trong các kết quả cùng phạm vi. Hãy xác nhận loại phòng qua ảnh hoặc review.

1. Khi dùng Geoapify, Lovia tìm trong các ghim của bạn và địa điểm đã duyệt, bao gồm [danh mục workshop](server/workshops.js) trước. Thử `workshop thủ công`, `vẽ gốm` hoặc `thêu tay`. Từng cơ sở có liên kết nguồn trong phần chi tiết.
2. Khi chưa có kết quả nội bộ, Lovia tìm bằng Geoapify. Nếu nhập cả hai điểm xuất phát và để khu vực mặc định hoặc để trống, Lovia lấy điểm giữa hai tọa độ. Điểm giữa địa lý có thể cho thời gian di chuyển khác nhau. Khi chọn địa điểm, Lovia vẫn gọi dịch vụ tính tuyến cho từng người.
3. Nếu Geoapify không tìm được kết quả phù hợp, máy chủ sẽ thử [Goong Places](https://document.goong.io/tutorial-Places.html) khi có `GOONG_API_KEY` trong `.env`. Dùng khóa REST, khởi động lại máy chủ sau khi cập nhật. Goong nhận từ khóa và tọa độ tâm tìm kiếm khi có. Mỗi lần chuyển nguồn có thể gọi AutoComplete và tối đa 6 lần Detail.
4. Chọn **Không tìm thấy? Dán link Google Maps tại đây**, dán URL đầy đủ hoặc rút gọn và bấm **Đọc liên kết**. Kiểm tra ghim, chỉnh tên, địa chỉ và từ khóa nếu cần rồi bấm **Lưu và chọn địa điểm**. Nếu link chỉ chứa tâm bản đồ hoặc tên, vị trí có thể gần đúng. Link thiếu thông tin cần được thay bằng đường dẫn từ ghim cụ thể.

Các ghim Google Maps được lưu vào MySQL cùng tọa độ và từ khóa. Chỉ gửi địa điểm công cộng. Khi quản trị viên duyệt, những người khác cũng tìm lại được ghim đã lưu.

**Geoapify và Leaflet**. Điền `GEOAPIFY_API_KEY` vào `.env` và khởi động lại máy chủ. Chỉ máy chủ gửi khóa và địa chỉ đến Geoapify. Khi có khóa này Lovia ưu tiên Geoapify. Trình duyệt tải nền bản đồ từ OpenStreetMap. Khi triển khai cần tuân thủ [điều kiện dùng máy chủ bản đồ](https://operations.osmfoundation.org/policies/tiles/) và [hạn mức Geoapify](https://www.geoapify.com/pricing/).

- Nhập tên riêng hoặc chọn **Homestay**, **Hotel**, **Quán nướng**, **Lẩu**. Lovia kết hợp [danh mục Geoapify](https://apidocs.geoapify.com/docs/places/) với tìm theo tên, bỏ địa điểm trùng và ưu tiên khu vực đã chọn. Tên món ăn và loại hình lưu trú dựa trên tên hoặc phân loại của nguồn bản đồ.
- Khi chưa đủ 5 địa điểm, Lovia mở rộng đến 35 km tính từ tâm khung tìm kiếm. Nhãn **Mở rộng** hiển thị khoảng cách đường thẳng. **Gợi ý tương tự** là lựa chọn cùng nhóm rộng hơn. Có thể có ít hơn 5 nơi nếu nguồn thiếu dữ liệu hoặc bạn lọc theo sao.
- Nút **Tìm review trên TikTok** mở tìm kiếm với tên và địa chỉ công khai của địa điểm. Nếu có `BRAVE_SEARCH_API_KEY`, khi mở chi tiết Lovia gửi tên và địa chỉ địa điểm đến Brave để tìm video có chú thích phù hợp. Không gửi hai địa chỉ xuất phát. Người dùng cũng có thể dán link `https://www.tiktok.com/@tacgia/video/...` vào bình luận Lovia để chia sẻ video. Nút **Xem trước** tải trình phát TikTok khi được bấm. Kiểm tra địa chỉ trong video để xác nhận đúng chi nhánh.
- Đánh giá và bình luận Lovia được lưu trong MySQL. Khi đã đăng nhập, bạn có thể sửa đánh giá trên thiết bị khác.
- Liên kết mở Google Maps vẫn dùng được. Google có thể đề xuất đường khác. Nếu không có khóa Geoapify, Lovia dùng cấu hình Google bên dưới.

**Google Maps**. Chọn một gợi ý khu vực hoặc nhập tay. Google trả về khung chữ nhật bao phủ khu vực, vì vậy địa điểm gần ranh giới có thể thuộc vùng lân cận. Hãy kiểm tra địa chỉ trước khi đi. [Text Search của Google](https://developers.google.com/maps/documentation/places/web-service/text-search) trả tối đa 12 kết quả cho mỗi lần tìm trong Lovia.
- Lọc từ 4 hoặc 4,5 sao và chọn cách sắp xếp theo điểm, lượt đánh giá hoặc độ liên quan. Chọn ghim hoặc thẻ để mở địa điểm. Nút **Xem bình luận** cuộn đến nội dung đánh giá. Danh sách vẫn ở bên dưới.
- Nhập điểm xuất phát A (xanh) và B (hồng), chọn xe máy, ô tô hoặc đi bộ cho mỗi người. Để trống một ô nếu chỉ cần một tuyến. Chọn điểm hẹn để xem quãng đường, thời gian ước tính và độ chênh lệch. Đổi phương tiện để tính lại tuyến tương ứng. Dùng **Điểm hẹn** để phóng to và **Toàn tuyến** để xem cả hai đường. Mỗi người có liên kết **Google Maps** riêng, dùng tọa độ đã xác định để đối chiếu đường đi.
- Xe máy và ô tô dùng [mô hình giao thông ước tính của Geoapify](https://apidocs.geoapify.com/docs/routing/) (`traffic=approximated`). Mô hình tính đến các đoạn thường đông xe, không phản ánh tình trạng kẹt xe trực tiếp. Nếu nhập tên một khu vực, hãy kiểm tra vị trí ghim xuất phát và nhập địa chỉ cụ thể khi cần.
- Lovia gửi nội dung nhập tới nhà cung cấp đã cấu hình để gợi ý và tính đường. Ứng dụng chỉ giữ các địa chỉ trong bộ nhớ khi mở trang, không ghi vào SQLite hoặc nhật ký. Mở liên kết chỉ đường sẽ chuyển địa chỉ đã chọn sang Google Maps.

Khi chưa cấu hình khóa nào, Lovia dùng bản đồ nhúng công khai theo từ khóa và [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started). Đường dẫn nhúng công khai có thể thay đổi. Bạn vẫn có thể mở Google Maps qua nút tìm trực tiếp. Đánh giá và bình luận trong danh sách Lovia cần [Places API (New)](https://developers.google.com/maps/documentation/places/web-service/place-details). Chỉ đường mở ứng dụng Google Maps nếu thiết bị hỗ trợ, hoặc mở trang web.

Để bật dữ liệu thật trong giao diện, tạo `.env` cạnh `package.json` theo [.env.example](.env.example), sau đó khởi động lại máy chủ. Giữ tập tin này ngoài Git.

| Biến | Cách dùng |
| --- | --- |
| `GEOAPIFY_API_KEY` | Khóa riêng cho máy chủ. Bật Geoapify, Leaflet và đánh giá Lovia. | 
| `GOOGLE_PLACES_API_KEY` | Khóa máy chủ cho Places API (New). Bật API và thanh toán trên dự án Google Cloud. Giới hạn khóa theo API và IP máy chủ nếu có IP cố định. |
| `GOOGLE_ROUTES_API_KEY` | Khóa máy chủ dành cho [Routes API](https://developers.google.com/maps/documentation/routes/compute_route_directions). Bật dịch vụ và giới hạn khóa theo API và IP máy chủ. Cần cùng với Places để tính đường đi tới địa điểm đã chọn. |
| `GOOGLE_MAPS_BROWSER_KEY` | Khóa riêng cho Maps JavaScript API để vẽ các ghim tương tác và hai tuyến màu. Giới hạn HTTP referrer cho `http://127.0.0.1:3000/*` và tên miền sử dụng. Khóa này hiển thị ở trình duyệt. |
| `GOOGLE_MAP_ID` | Mặc định dùng `DEMO_MAP_ID`. Tạo Map ID riêng khi triển khai. |
| `HOST`, `PORT` | Mặc định `127.0.0.1` và `3000`. |

Đặt hạn mức Google Cloud phù hợp. Mỗi lần tính đường có tối đa hai yêu cầu tới Google. Chế độ [xe máy](https://developers.google.com/maps/documentation/routes/route_two_wheel) mặc định thuộc mức giá cao hơn. Đường đi bộ và xe máy đang ở giai đoạn thử nghiệm. Nếu chưa có khóa Routes, dùng liên kết chỉ đường riêng. Nếu thiếu khóa trình duyệt, bản đồ nhúng chỉ hiển thị điểm đến. Chỉ yêu cầu trường `reviews` khi mở chi tiết. Google lựa chọn một số đánh giá tiêu biểu, nên số bình luận trả về có thể nhỏ hơn tổng lượt đánh giá. Tham khảo [bảo vệ khóa](https://developers.google.com/maps/api-security-best-practices) và [quy định hiển thị dữ liệu](https://developers.google.com/maps/documentation/places/web-service/policies).

## Kiến trúc backend

- [server/app.js](server/app.js) dùng Express 5, Multer, giới hạn tốc độ và kiểm tra nguồn yêu cầu. API tạo video trả HTTP 202. React hỏi tiến độ theo chu kỳ để người dùng có thể tiếp tục xem mẫu.
- [server/mysql](server/mysql) lưu dữ liệu tài khoản, mẫu, địa điểm, đánh giá và yêu thích trong MySQL. [server/library.js](server/library.js) quản lý phiên khách và tiến trình xuất video bằng SQLite. API kiểm tra chủ sở hữu khi đọc hoặc xóa video.
- [server/render.js](server/render.js) dùng Sharp kiểm tra, xoay ảnh theo EXIF và chuẩn hóa kích thước. FFmpeg ghép cảnh, xử lý nhạc và mã hóa H.264 ở 30 fps. Bảy mẫu dọc dùng [cùng mã vẽ khung hình](shared/compositor.js) trên trình duyệt và [worker](server/film-worker.js). Tiến trình FFmpeg nhận luồng RGBA và chỉ lấy kênh âm thanh của clip tham khảo khi chọn nhạc gốc. Lớp chữ do trình duyệt vẽ trước để giữ dấu tiếng Việt. Tệp đầu vào được dọn sau mỗi tác vụ, kể cả khi thất bại.
- [server/places.js](server/places.js) gọi Text Search và Place Details bằng mặt nạ trường, giới hạn thời gian chờ và chuẩn hóa lỗi. Dữ liệu địa điểm và bình luận không được ghi vào SQLite.
- [web](web) chứa React. [shared](shared) chứa tùy chọn xuất và cách chuẩn hóa tìm kiếm dùng chung.

### Vòng đời video và giới hạn triển khai

```text
POST /api/videos → queued → rendering → ready → tải xuống / xóa
                                 ↳ failed → xem lỗi / xóa
```

Một tiến trình xử lý từng video, tối đa 8 tác vụ chưa xong và 2 tác vụ mỗi phiên. Giới hạn này giúp kiểm soát RAM và CPU khi mã hóa. Khởi động lại sẽ đánh dấu tác vụ dang dở là thất bại. Video hoàn tất được giữ trên máy chủ khoảng 24 giờ từ lúc tạo, kiểm tra hết hạn mỗi 15 phút và khi khởi động. Cookie tồn tại 30 ngày. Dùng cùng trình duyệt và địa chỉ để truy cập thư viện.

Bản này phù hợp chạy cục bộ và trình diễn. Khi triển khai cho nhiều người, cần cân nhắc tài khoản có đăng nhập, HTTPS, dung lượng lưu trữ, giám sát, hàng đợi bền vững và worker tách riêng. Máy chủ lưu tệp cục bộ trong `.data`. Không đưa thư mục đó lên Git.

## Kiểm thử

```powershell
rtk proxy npm.cmd test
rtk proxy npm.cmd run build
rtk proxy npm.cmd run test:ui
```

Bộ kiểm thử API dùng máy chủ tạm, gửi multipart và giải mã lại MP4 bằng FFmpeg. Bài kiểm thử trình duyệt cần Chrome. Có thể đặt `CHROME_CHANNEL=msedge` để dùng Edge. Kiểm thử tự động mô phỏng Google Places, bản đồ, Brave và trình phát TikTok để tránh gọi dịch vụ có tính phí. Ảnh chụp và video kiểm thử nằm trong `.tmp`.
