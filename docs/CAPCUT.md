# Cập nhật mẫu CapCut trong Lovia

Danh sách chuẩn là [server/weekly.json](../server/weekly.json). Bản chạy đầu tiên nhập danh sách này vào bảng `video_templates`. Sau đó API đọc MySQL. Khi cập nhật, Lovia giữ các mẫu cũ để người đã bấm tim có thể mở lại trong Thư viện.

1. Chọn 15–20 mẫu phù hợp với cặp đôi. Ưu tiên tác giả Việt, ảnh thật, nhiều kiểu chuyển cảnh, lượt dùng cao và mẫu mới. Mở từng trang gốc để đối chiếu mã, tác giả, thời lượng, tên bài hoặc tên âm thanh, số ảnh hay đoạn cần thay. Lượt dùng là số cộng dồn tại lúc chọn mẫu. Nhãn Hot là lựa chọn biên tập.
2. Chuẩn bị bìa WebP và đoạn hình dọc MP4 H.264 360 × 640 không âm thanh dài khoảng 3–6 giây. Dùng tư liệu có quyền sử dụng. Giữ thông tin nguồn, không chèn chữ Lovia lên hình. Lưu vào `public/capcut/<id>.webp` và `public/capcut/<id>.mp4`. Giữ nguyên mã dạng chuỗi lấy từ cuối URL. Không xóa tệp của các tuần trước.
3. Ghi ngày theo dạng `YYYY-MM-DD` và mảng `items` theo thứ tự mong muốn. Mỗi mục gồm `url` trang template-detail chính thức, `name` tên hiển thị, `title` tên gốc, `author`, `song`, `topics` theo [catalog.js](../server/catalog.js), `uses` lượt dùng, `count` số vị trí thay, `unit` là ảnh hoặc đoạn, `seconds` thời lượng mẫu đầy đủ. Tên nhạc lấy theo cách tác giả ghi trên trang, có thể là tên bản phối hoặc một câu nhận diện.
4. Kiểm tra trước khi cập nhật. Nếu mẫu lỗi, sửa hoặc thay mẫu đó. Giữ nguyên bản đã phát hành khi chưa đủ 15 mẫu hợp lệ.

```powershell
rtk proxy npm.cmd run weekly -- --check
rtk proxy npm.cmd run weekly
```

Lệnh thứ hai ghi MySQL trong một giao dịch. Máy chủ đọc tài nguyên từ `public/capcut`, nên chỉ cần tải lại trang khi danh sách đổi. Mở `http://127.0.0.1:3000/api/templates` để xem `weekly.date` và `weekly.items`. Khi chuyển sang máy khác, mang theo danh sách và các tệp hình, chạy lại build.

Video trên thẻ ghép vài cảnh ngắn để xem nhanh. Thời lượng hiển thị là thời lượng mẫu gốc. Việc chọn ảnh và xuất video diễn ra trong CapCut. Nếu thiết bị không mở ứng dụng, Lovia dùng trang mẫu HTTPS làm phương án dự phòng.

## Tìm và chia sẻ mẫu

Ô tìm kiếm tra các tuần đã lưu, mẫu chỉnh sửa trong Lovia và link do người dùng chia sẻ. Có thể tìm không dấu. Nếu chưa có kết quả, nút TikTok thêm cụm “template CapCut” vào từ khóa. Nút CapCut mở trang chủ đề nếu có, nếu thiếu trang thì dùng Google để tìm trong capcut.com. Khi đã có kết quả nội bộ, người dùng có thể chủ động chọn **Xem clip TikTok liên quan**.

Bấm **Lưu link mẫu**, nhập link chia sẻ CapCut hoặc TikTok và từ khóa rồi chọn **Lưu vào kho chung**. Người dùng cùng máy chủ có thể tìm lại từ khóa này. Máy chủ kiểm tra định dạng và tên miền, bỏ tham số theo dõi và chỉ lưu liên kết trong MySQL. Máy chủ không mở link được dán để xác minh nội dung. Người dùng có thể gắn thêm từ khóa cho một mẫu đã có.

## Xem trọn mẫu có tiếng

Khi cập nhật danh sách tuần, chuẩn bị thêm bản đầy đủ cho từng mẫu. Chạm vào video hoặc nút loa để bật và tắt tiếng ngay trên thẻ. Chỉ một thẻ phát tiếng tại một thời điểm. Nút phóng to mở bản đầy đủ trong Lovia. Chỉ tiêu đề và nút dùng mẫu mở liên kết gốc.

- Với video đầy đủ có âm thanh do người dùng cung cấp, lưu bản MP4 H.264/AAC vào `music/capcut/<id>.mp4`. Tệp này luôn được ưu tiên.
- Nếu chỉ có phần hình, lưu video H.264 dọc đầy đủ không âm thanh vào `music/capcut-silent/<id>.mp4`. Chọn bài đã có trong thư viện người dùng và ghi mã hai chữ số vào trường `listenId` của mẫu trong `server/weekly.json`. Ưu tiên đúng bài và bản phối. Nếu chọn bài khác, giữ đúng tên nhạc gốc ở `song`. Trình phát tự hiển thị tên bài nghe thử riêng.
- Chạy `rtk proxy npm.cmd run preview:sound` để ghép nhạc cục bộ, cân âm lượng và giảm âm cuối đoạn. Lệnh tạo `music/capcut/<id>-<listenId>.mp4`. Nếu đổi bài, chỉ giữ một bản ghép cho mỗi mã trong thư mục này. Nếu đặt `MUSIC_DIR`, các bản nghe thử nằm trong thư mục con `capcut` của thư viện đó.
- Kiểm tra thời lượng, âm thanh và khả năng tua trước khi cập nhật. Nếu chỉ có đoạn hình không tiếng, chạm vào loa sẽ hiện thông báo tại chỗ. Các tệp nhạc gốc trong `music/` vẫn nằm riêng trên máy.

## Bản có tiếng trên Vercel

Chỉ đưa những bản được phép công khai vào `public/capcut/<id>-<listenId>.mp4`. Giữ nguyên tệp ngắn `<id>.mp4` để thẻ tự chạy không tiếng. Sử dụng H.264, AAC và đặt thông tin MP4 ở đầu tệp để phát nhanh.

Khi khởi động, backend cập nhật `video_templates.preview_url` cho mẫu tuần chưa chỉnh sửa nếu có tệp tương ứng. API cung cấp đoạn ngắn trong `preview` và video có tiếng trong `playback.url`. Lovia chỉ tải bản có tiếng khi người dùng yêu cầu. Trên máy phát triển, bản nghe thử riêng trong thư viện cục bộ vẫn được ưu tiên.
