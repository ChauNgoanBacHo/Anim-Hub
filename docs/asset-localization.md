# Asset Localization

Module ở **Handoff → Asset Localization**, dùng offline, không cần Google login. Dùng để tạo asset tạm cho dev trong lúc chờ Art, không phục dựng font/effect gốc.

## Sử dụng

1. **Import ảnh** (chọn nhiều PNG/JPG/JPEG) hoặc **Import folder** (đọc đệ quy, giữ đường dẫn tương đối). Mỗi lần import thay danh sách trước đó; app hỏi nếu đang có chỉnh sửa chưa export.
2. App tự OCR rồi lọc **ảnh có tiếng Việt**. Ảnh trống, chỉ có tiếng Anh hoặc số không có trong list; không có nút hiện lại tất cả. Nhận diện dựa trên dấu tiếng Việt và các nhãn game quen thuộc (kể cả không dấu), nên cần bỏ chọn nếu OCR nhận nhầm. Có thể chạy lại **Scan ảnh / Scan tất cả**.
3. Ảnh tiếng Việt tự tick sẵn. Bỏ tick từng ảnh không phù hợp hoặc dùng **Chọn hết / Bỏ chọn**. Bỏ tick vẫn giữ ảnh trong list để có thể chọn lại. Rescan giữ quyết định bỏ chọn của user.
4. Chọn folder xuất, bấm **Dịch & render đã chọn (N)** một lần. App tự điền tiếng Anh, auto fit chữ rồi xuất các ảnh đã tick; ảnh không tick hoặc không có tiếng Việt không được xuất. Trong ảnh có cả hai ngôn ngữ, chỉ các vùng Việt được tự dịch; chữ Anh có sẵn giữ nguyên. Có thể **Render ảnh** riêng lẻ.
5. Model dịch [Xenova/opus-mt-vi-en](https://huggingface.co/Xenova/opus-mt-vi-en) được tải lần đầu khi cần, khoảng 103 MB, lưu trong `userData/localization-models` và dùng lại offline qua các lần mở/cập nhật app. Bản revision được cố định trong source. Chỉ tải trọng số; text/ảnh không gửi tới API dịch. Các nhãn game phổ biến dùng bảng thuật ngữ local (SPINS, FREE SPINS, BET, TOTAL WIN…) để tránh model dịch sai ngữ cảnh. Câu khác dùng model chạy trong browser worker qua WASM. Huỷ có thể dừng download/dịch và các ảnh chưa xuất; file đã hoàn tất vẫn giữ lại. Model chỉ tải thành file chính thức khi tải đủ, tải dở sẽ được xoá để thử lại.
6. Sau render có thể xem Preview và sửa **English replacement**, font/màu/cỡ chữ/căn lề rồi render lại. Vẽ vùng, kéo/move/resize/delete vẫn có để sửa OCR. Vùng được bỏ tick Áp dụng sẽ không tự bật lại khi render. Bản dịch user nhập tay được giữ, không bị model ghi đè. Nếu một vùng dịch lỗi, ảnh đó bị bỏ qua, không xuất ảnh chưa dịch giả làm kết quả thành công.

OCR và bản dịch có thể sai với font cách điệu hoặc câu thiếu ngữ cảnh. Đây là asset tạm cho dev, cần xem lại trước khi dùng. Inpainting chưa triển khai; xoá chữ dùng trong suốt hoặc màu nền. App lấy mẫu quanh từng vùng để chọn trong suốt/màu nền, tránh xoá thủng nền button chỉ vì PNG có góc trong suốt; vẫn có thể sửa method/màu thủ công.

## Bảo toàn dữ liệu

- PNG 8-bit: thay RGBA đúng trong từng vùng được bật, giữ chính xác pixel bên ngoài (kể cả alpha và RGB ẩn). Giữ transparency; vùng transparent xoá alpha cả hình chữ nhật đã chọn.
- JPG: giữ định dạng/kích thước nhưng phải mã hoá lại khi sửa, nên pixel ngoài vùng có thể chênh do JPEG lossy. Dùng PNG nếu cần pixel ngoài vùng giống tuyệt đối. Không tái tạo EXIF/ICC metadata.
- Batch render chỉ xuất ảnh Việt đã chọn có vùng thay thế hợp lệ; ảnh bị bỏ chọn không bị copy ra folder xuất. Codec vẫn hỗ trợ sao chép nguyên byte khi không có patch.
- Ghi đè file trùng tên hoặc ảnh gốc luôn cần xác nhận qua dialog native; mặc định Huỷ. Kiểm tra file gốc thay đổi trước khi đọc/export; không đi qua symlink trong cây import hoặc đường dẫn xuất.
- Giới hạn mỗi lần import: 500 ảnh, 32 MB/file, tổng 512 MB, 25 megapixel/ảnh; tối đa 200 vùng/ảnh. PNG 16-bit chưa hỗ trợ, app báo bỏ qua. File lỗi được liệt kê, không làm mất các file hợp lệ còn lại.
- Chỉnh sửa chỉ giữ trong phiên app, cần export trước khi đóng app hoặc import bộ mới.

## Source và build

- `src/localization/model.mjs`: hình học vùng, OCR mapping, wrap/auto fit text.
- `ocr.js`: browser worker Tesseract; tự thử AUTO rồi SPARSE_TEXT nếu không thấy chữ.
- `language.mjs` / `glossary.mjs`: lọc vùng tiếng Việt, tự chọn ảnh và thuật ngữ game.
- `translation.js` / `translation-worker.js`: dịch local bằng Transformers.js/ONNX WASM, giữ bản dịch đã sửa tay và cache kết quả.
- `translation-model.mjs` / `model-cache.mjs`: model/revision/file allowlist cố định, download có progress/cancel và cache trên đĩa.
- `render.js` / `view.js`: canvas render patch và UI/interaction.
- `main.js` / `files.mjs`: IPC, native dialog, registry asset và export an toàn.
- `image-codec.mjs` / `image-worker.mjs`: decode/encode, ghi patch trên worker thread.
- `scripts/prepare-localization.cjs`: copy offline OCR/ONNX WASM runtime và bundle image worker vào `assets/localization` (generated, không commit). Forge `generateAssets` chạy tự động ở start/package/make. Chạy thủ công: `npm run localization:prepare`.

Kiểm tra:

```bash
npm run test:localization
npm run package
node scripts/test-localization-electron.cjs
```

Integration test dùng profile/ảnh tạm riêng, mock dialog chọn folder và ghi đè; chạy OCR, tải model/dịch thật và export thật qua IPC/worker; kiểm tra bỏ chọn ảnh, loại ảnh Anh/trống, giữ pixel ngoài vùng và dùng cache khi offline. Lần chạy test này cần mạng để tải model vào profile tạm. Không dùng tài khoản hoặc asset của người dùng.
