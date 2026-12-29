# Đồng bộ video xem trước của Lovia

Chạy trong PowerShell từ thư mục dự án. Máy này đã có yt-dlp ở `.tmp/yt-dlp`. Khi chuyển sang máy khác, chạy `npm.cmd ci` và `python -m pip install --target .tmp/yt-dlp yt-dlp`. Có thể dùng `yt-dlp` trong PATH hoặc đặt `YT_DLP_PATH` trỏ đến tệp thực thi. Lovia dùng FFmpeg đi kèm dự án hoặc `FFMPEG_PATH`.

```powershell
Set-Location C:\AppLove
npm.cmd run previews:sync
```

## Đầu vào

Để xử lý lại các mục trong `.tmp/preview-report.json`, chạy `npm.cmd run previews:fetch`. Lệnh này đọc `pending` và `failures`, đối chiếu mã với URL rồi thử tải phần hình tách riêng bằng yt-dlp. Với CapCut, nếu không tải được, script kiểm tra phần hình cùng ID trong `.tmp/full-video`. MP4 đã có trong `music/originals` được giữ nguyên. Xem kết quả từng mục trong `.tmp/preview-downloads.json` và lỗi tải trực tiếp trong `.tmp/preview-download-errors.txt`.

Sau đó lệnh tự chạy `npm.cmd run previews:sync`. MP4 chỉ có hình vẫn mang tên `cc_<id>.mp4` hoặc `tt_<id>.mp4`. Để ghép tiếng, thêm tệp cùng tên có đuôi `.m4a` hoặc thay MP4 chỉ có hình bằng bản có tiếng của bạn. Chạy riêng `npm.cmd run previews:sync` sau khi bổ sung. Nếu một mẫu đã có bản xem trước từ lần đồng bộ trước và cần tạo lại, thêm `-- --force --only <mã>`.

Trong báo cáo, `pending` là mẫu đang chờ tệp gốc, `failures` là mẫu đã thử xử lý và gặp lỗi. Trường `required` liệt kê các lựa chọn, chỉ cần một tệp phù hợp. Ví dụ `cc_7710595955564875009.mp4` có cả hình và tiếng, hoặc `7710595955564875009.m4a` nếu đã có hình đúng mã. Các mã số dài phải được giữ nguyên khi đặt tên.

Nếu thiếu cả MP4 có tiếng lẫn tệp tiếng riêng, script sẽ bỏ qua yêu cầu mạng vì yt-dlp chỉ được dùng để tải hình. Mẫu thiếu tiếng sẽ hiển thị thông báo trên thẻ. Đường dẫn bản ghép cũ được gỡ khỏi mẫu. Dòng `Lỗi 0` vẫn có thể đi kèm mã thoát 2 khi còn mẫu chờ tệp.

- Script đọc `server/weekly.json`, `server/clip-catalog.js` và các hàng đang bật thuộc nhóm weekly hoặc admin trong `video_templates` nếu đã cấu hình SQL trong `.env`. Link do khách tự gửi chưa duyệt được bỏ qua.
- Mở `.tmp/preview-report.json` để xem mã, tên, link và lỗi. Trong `music/preview-links.json`, điền URL TikTok tương ứng vào giữa hai dấu ngoặc kép bên phải mã CapCut. Giữ mã dưới dạng chuỗi để tránh mất chữ số.
- Cách đơn giản nhất để giữ tiếng gốc là đặt bản có tiếng được phép dùng trong `music/originals`, ví dụ `cc_7441537930209889597.mp4` hoặc `tt_7573307441920707860.mp4`. Script cũng nhận MOV, MKV, WebM và bản gốc cũ dạng `music/capcut/7441537930209889597.mp4`. Tên tệp dùng phần mở rộng viết thường.
- Nếu đã có tiếng gốc riêng, đặt tệp M4A, WAV, MP3 hoặc AAC theo cùng mã. Video và âm thanh phải cùng mốc bắt đầu và chênh thời lượng tối đa 0,5 giây. Script dùng hình CapCut đủ thời lượng sẵn có trong `.tmp/full-video` hoặc tệp `<mã>.video.mp4` trong thư mục đầu vào. Khi thiếu hình, yt-dlp thử luồng MP4 chỉ có hình qua HTTPS tối đa 80 MB, sau đó thử link TikTok dự phòng khi không tải được. Link không thay thế cho tệp tiếng gốc. Script không tải nhạc có bản quyền từ Internet.
- Nếu có `MUSIC_DIR`, các đường dẫn bắt đầu bằng `music/` sẽ nằm dưới thư mục đó.

## Chạy thử và cập nhật

```powershell
npm.cmd run previews:sync -- --only cc_7441537930209889597 --offline --no-db
npm.cmd run previews:sync -- --only cc_7441537930209889597 --force
```

`--offline` bỏ qua yt-dlp. `--no-db` bỏ qua cả đọc và ghi SQL, vẫn xuất tệp và cập nhật danh mục cục bộ. `--force` tạo lại bản đã xử lý. `--inbox "D:\Video"` chỉ định thư mục đầu vào khác.

FFmpeg xuất H.264 tối đa 540 × 960, 30 fps, giữ tỉ lệ, bật faststart. AAC được sao chép, định dạng khác chuyển sang AAC. Chỉ khi giải mã được video và kiểm tra có tiếng, script mới lưu vào `public/previews`, ghi `templates.json` và cập nhật `preview_url` cho các hàng SQL trùng khớp. Mẫu chỉ có trong mã nguồn sử dụng danh mục JSON. Mục `verified` ghi số hàng SQL tương ứng với từng MP4 đã kiểm tra. Mẫu TikTok chỉ có trong danh mục tệp vẫn phát đúng MP4 ngay cả khi `sqlUpdated` bằng 0. Nếu quản trị viên sửa đường dẫn trong lúc đồng bộ, giao dịch SQL sẽ hoàn tác.

Mã thoát 0 là thành công, 2 là còn mẫu thiếu hoặc lỗi, 1 là không thể hoàn thành đồng bộ. Tệp tạm của lượt chạy được dọn sau khi kết thúc. Script không tự đẩy Git hay triển khai. Chỉ sử dụng cấu hình SQL cục bộ khi chạy trên máy. Để đưa bản mới lên website, cần triển khai cả MP4 và danh mục cùng mã nguồn trước khi trỏ cơ sở dữ liệu trực tuyến tới các đường dẫn mới.
