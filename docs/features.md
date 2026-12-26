# Feature và quy trình hiện tại

Cập nhật 17/11/2026. Mô tả hành vi đang có trong source, không phải roadmap.

## 1. Tạo Sheet

Tick Animation, UI hoặc cả hai. Mỗi section có hai nguồn phải điền:

- **Link Drive · lấy link folder cho sheet**: nhập link hoặc dùng Browse Drive ở cả Animation/UI; popup dùng chung trang Chuyển owner (folder được chia sẻ, search, breadcrumb). Chọn folder sẽ lưu link và xoá kết quả scan cũ để scan lại. Chỉ tìm folder tương ứng để gắn link ở cột Folder.
- **Local · nguồn thông tin và upload ảnh lên sheet**: đọc file, JSON Spine, kích thước ảnh và tạo thumbnail.

Chọn đúng folder Animation/UI của game, ví dụ `9676_Animations` và `9676_UI_EN`. Tên folder category/asset local cần khớp Drive. `_Cocos` được nhận diện trong luồng scan local Animation. Có kiểm tra giới hạn folder để tránh scan nhầm cây thư mục quá lớn.

Bấm Scan, xem tiến trình folder/file và thời gian hoàn tất. **Create / Update Sheet** chỉ enable sau khi scan có catalog. Có thể upload riêng từng tab, message ghi rõ tên tab đang chạy/đã xong.

### Tab SOURCE (optional)

Section UI có ô Link folder source không bắt buộc. Khi có link và upload UI, app tạo/cập nhật tab `SOURCE` và đưa lên đầu Sheet: No, Description, Status, Note / Link; PSD 7 dòng, SPINE 3 dòng. Dòng có file tự điền Status DONE, dòng không có file để trống; Status có dropdown DONE nền xanh. Description liệt kê từng file source có hyperlink riêng. Note / Link merge toàn bộ các dòng mỗi nhóm, ghi tên và link folder PSD/SPINE tương ứng; không có folder thì để trống. Đọc file trực tiếp trong `*-PSD` / `*-SPINE` của ArtSource hoặc nhập thẳng folder nhóm. Giữ tối thiểu PSD 7 dòng/SPINE 3 dòng, tự tăng nếu nhiều file hơn. Update sẽ dựng lại tab SOURCE; để trống input thì không đụng tab này.

### Định dạng Sheet

| Loại | Thứ tự cột |
| --- | --- |
| Animation | No, Type, Output Images, Folder, File Name, Status, Description/Note, Demo |
| UI | No, Type, Output Images, Folder, File Name, Dimensions, Status, Description/Note, Demo |

- No bắt đầu từ 1; Type là `Spine` hoặc `Static`; Status là `DONE`.
- Header vàng; Type/Status nền xanh lá nhạt. File Name, Type và Dimensions canh giữa.
- Folder là tên folder có hyperlink Drive tới folder chứa asset.
- Animation: một hàng cho một folder chứa Spine; nhiều skeleton cùng folder được gom một hàng. File Name liệt kê file không phải `.meta`. Description ghi từng skeleton, anim và số skin, dạng `File 9676_Symbol_2 có 8 anim:`. UI Description để trống.
- Output Images của Spine lấy PNG trong folder; ảnh có nội dung trùng được loại trùng trước khi ghép thumbnail. Không render animation ở cột này.
- UI bitmap font: PNG có file `.fnt` cùng tên hoặc được khai báo trong page của `.fnt` có Type `Bitmap Font`; File Name liệt kê `.fnt` và PNG tương ứng.
- UI gom các file cùng button theo Active → Normal → Pressed → Hover → Disable/Disabled. Output Images chỉ hiện một ảnh đại diện, ưu tiên Active rồi Normal (thiếu thì lấy trạng thái tiếp theo); File Name vẫn liệt kê đủ các file, không ghép ảnh state thành một khung.
- Ngoại lệ folder `*_BigWin-JPWin-TotalWin`: so khớp `bigwin-jpwin-totalwin` không phân biệt hoa thường, giữ nguyên tên hiển thị; mỗi ảnh là item Static riêng. Chỉ tên dạng `gameid_View...` (ví dụ `9676_View_BigWin_1.jpg`) đưa ảnh sang Description/Note; ảnh còn lại như `9676_Background_Jackpot.png` giữ ở Output Images. Không đưa View của folder này sang Demo.
- Ảnh UI có tên `_View_` chuyển sang Demo, không tính như item bình thường. Demo của Animation dùng GIF upload ở feature 3.

### Ghi và huỷ

Sheets API tạo tab, ghi text, format; ảnh đi qua hidden queue và Apps Script. Ghi lại một tab sẽ clear vùng A:I và ghi lại dữ liệu; các tab không thuộc lượt upload được giữ. Tab đầu mặc định `Sheet1`/`Trang tính 1` có thể được đổi tên để tái sử dụng.

**Cancel** hiện khi Create/Update hoặc upload tab chạy. Huỷ dừng phần còn lại và đánh dấu job ảnh đang chờ; dữ liệu đã ghi được giữ. Request/ảnh đang thực hiện có thể hoàn tất. Worker cần bản Code.gs mới để kiểm tra trạng thái huỷ giữa các ảnh.

**Clear all data** có popup Xác nhận/Huỷ, xoá các tab và để lại một tab trắng. **Make a copy** mở trang copy của Google trong browser; Sheet gốc giữ nguyên. Google có thể copy cả bound script cũ nếu Sheet gốc còn gắn script; worker hiện tại là project standalone.

Popup thành công báo tab, ảnh và tổng thời gian, có nút Tạo GIF/Upload GIF.

## 2. Tạo GIF

Scan local Spine, list dọc từng Spine và animation. Click item để toggle chọn; có search, Uncheck all. **Check All** chọn đúng một anim mỗi Spine: anim đầu tiên có chứa `idle` không phân biệt hoa thường, không có thì index 0.

Mỗi animation chọn skin, preview và trim khoảng thời gian. Có global duration 0.5/1/1.5 giây, object size 50/60/70/80/90/100%, padding, Background (nền caro/trong suốt/màu nền với color picker) và Optimize GIF. Màu nền áp dụng cho cả single và nhóm, lưu lại trên máy. Mức hiển thị 100% dùng hệ số thực 96% để chừa mép. Thanh timeline dùng gradient xanh; preview phát theo thao tác người dùng.

- Auto crop để giảm khoảng trống; mục tiêu dung lượng tối đa 512 KiB/GIF, có các bước tối ưu trong exporter.
- GIF là định dạng palette và transparency giới hạn; VFX cần kiểm tra kết quả thực tế.
- Single mặc định xuất tên Spine `.gif`; trùng tên được thêm hậu tố.
- Dropdown **Nhóm GIF** trên từng item: Single, nhóm có sẵn, tạo nhóm mới. Có nhiều nhóm, đổi tên và xoá nhóm. Xoá đưa item về Single.
- Item trong nhóm có **Slot** và **Layer**. Cùng Slot render chồng theo cùng gốc toạ độ, scale/căn chung cả cụm; layer thấp nằm dưới, cùng layer giữ thứ tự thêm. Shadow mặc định layer 0, item khác layer 1. Mỗi item mới mặc định slot riêng. Ví dụ 4 Symbol + 4 Shadow ghép thành 4 slot, đếm theo slot thay vì số Spine; **Slot / row** điều khiển số vị trí trên một hàng. Bounds lấy suốt animation để tránh crop chuyển động.
- Một lượt export có thể gồm single và các nhóm được chọn. Nhóm có tên file riêng, cấu hình số object mỗi hàng.
- Popup thành công có tổng kết và nút Upload GIF.

## 3. Upload GIF

Load Sheet gốc, đọc các tab animation gồm Spine/Symbols. Hỗ trợ layout mới với Demo H/I và layout A:C cũ. Không hiện dropdown chọn tab.

Hàng chọn folder GIF dùng chung **GIF output** của Tạo GIF. Scan GIF và map theo tên tự động; tên trùng bị bỏ qua. Có thể chọn file/drop thủ công từng hàng, bấm × để bỏ file rồi thay file khác. File đã map có trạng thái sáng hơn dropzone trống.

Upload ghi queue qua Sheets API; Apps Script nhúng GIF. UI theo dõi số completed/processing/queued và elapsed. Popup success có thời gian và nút Chuyển owner. Có nút Cancel để dừng upload còn chờ; GIF đã chèn vẫn giữ lại, request đang thực hiện có thể hoàn tất.

## 4. Chuyển owner và di chuyển Sheet

Email nhận mặc định `owner@enotion.io`, lưu email mới sau khi sửa. Ô email khoá; Edit để mở, Lưu để khoá lại.

Hai section chuyển owner độc lập:

- Google Sheet: link Sheet và nút Chuyển owner sheet.
- Folder Drive chứa asset: nhận folder tổng, đi qua folder/file con; chỉ chuyển các mục tài khoản có quyền sở hữu, mục không có quyền được bỏ qua. Kết quả liệt kê folder đã chuyển và tổng file, không liệt kê tất cả mục bỏ qua.

Popup xác nhận màu warning, email nổi bật, thông điệp “Thím nhắc con, bút sa gà chết, nhìn kỹ email trước khi bấm”. Chỉ hỗ trợ chuyển cùng domain theo kiểm tra của app; Google vẫn có thể từ chối theo quyền/chính sách. Cancel dừng trước mục tiếp theo, không hoàn tác mục đã chuyển.

### Di chuyển Sheet vào folder

Section riêng có **link Sheet riêng**, folder đích và nút Di chuyển sheet. Không dùng ô Sheet của phần chuyển owner, không đổi owner và không dùng Apps Script.

**Browse Drive** mở popup:

- Bắt đầu ở Được chia sẻ với tôi; chỉ list folder.
- Vào folder con, breadcrumb quay lại; phân trang 100 folder/lượt, Tải thêm.
- Search theo tên ở danh sách hiện tại: ngoài cùng tìm các folder được chia sẻ, bên trong tìm folder con trực tiếp, không tìm đệ quy.
- Folder cuối vẫn chọn được dù không có con. Huỷ/Chọn folder này ở trong popup.
- Chọn chỉ điền link; user bấm Di chuyển sheet riêng để thực hiện.

API dùng quyền tài khoản đăng nhập: đọc metadata Sheet/folder và PATCH parents. Cần quyền di chuyển phù hợp trên nguồn/đích; không suy ra quyền move chỉ từ việc nhìn thấy folder. `File not found` có thể là ID sai, file không tồn tại hoặc tài khoản không truy cập được. Chưa có bằng chứng rằng Sheet chưa đặt tên là nguyên nhân bắt buộc gây lỗi move.

## 5. Cảnh sát chính tả

Chỉ cảnh báo, không tự rename hay sửa nội dung vì có thể làm hỏng đường dẫn tham chiếu.

- Folder/file: khoảng trắng và chữ in hoa là lỗi (`HOME`, `Home`, `hOme`). Ký tự `+`, `-` trong tên folder/file được phép.
- Animation: khoảng trắng hoặc ký tự đặc biệt ở đầu tên là lỗi, ví dụ `-a-b`, `+1`, `@1`, `#1`; `a-b` được phép. Chữ in hoa trong anim không bị đánh lỗi.
- Bỏ qua `.meta`; Open mở folder chứa mục lỗi.

## 6. Sổ tay animation

Database là Sheet riêng từ env; mỗi Game ID số là một tab. Tải danh sách game khi mở feature, user chọn game để đọc; không tự chọn game bất kỳ.

Section tạo/cập nhật game: Drive folder + Game ID → Scan. Quét JSON Spine trên Drive, merge theo fileId + animation, giữ note cũ và đánh dấu missing cho anim không còn trong lần scan. Scan tự ghi database bằng Sheets API, không Apps Script. Sau thành công, Game ID mới được thêm/sắp xếp ngay trên UI.

Mỗi Spine là một button. Có note thì sáng; hover preview ghi chú chung và anim có note, một anim một dòng, ellipsis nếu dài. Popover được canh trong viewport. Click mở ngay form chung với các anim; tất cả field optional, Save riêng Spine, Cancel/Escape/click ngoài để đóng khi không lưu. Không autosave hay nút save tổng.

Hướng dẫn hiện trên page: “Bạn có thể ghi chú các Spine đặc thù của game xuất hiện ở giao diện nào và khi nào. Các animation thông dụng có thể để trống.”

## 7. Phòng thử font

Feature offline trong nhóm Handoff, không cần Google login. Chọn riêng file FNT hoặc chọn cả folder BitmapFonts: app list FNT trực tiếp trong folder, tự load font đầu tiên và cho đổi font qua dropdown. Hỗ trợ FNT text/XML/JSON; app đọc các texture được khai báo trong cùng folder (hỗ trợ tối đa 16 page). Không hỗ trợ FNT binary hoặc packed-channel. Giữ texture gốc, không tint/đổi file source.

Nhập nội dung bất kỳ hoặc chọn mẫu tiền tệ USD/VND/EUR/BRL/PHP/THB. Chỉnh cỡ chữ, spacing, chiều rộng khung và màu nền. Preview áp dụng offset, advance, kerning và glyph Unicode; đánh dấu ký tự thiếu bằng ô đỏ/mã Unicode, báo tràn ngang bằng px. Không tự co chữ để giấu lỗi tràn.

Source: `src/fontLab.js` (UI/canvas), `src/shared/bitmap-font.mjs` (parser/layout), IPC `load-bitmap-font` trong main/preload. Metadata tối đa 4 MB, texture 20 MB/file và 64 MB/font, không đọc texture ngoài thư mục font. Test parser/layout: `node --test tests/bitmap-font.test.mjs`.

Create/Update Sheet định dạng tuần tự từng tab, mỗi batch tối đa 100 thao tác; thử lại tối đa 3 lần với lỗi Google 429/500/502/503/504. Có kiểm tra Cancel giữa các batch và lần thử lại.

### Sheet đích

Tạo Sheet và Upload GIF dùng chung một ô nhập link Sheet, lưu link trên máy; nút Về Sheet gốc khôi phục URL cấu hình. App so sánh Sheet ID để tự chọn luồng: Sheet gốc giữ trigger hiện tại, Sheet khác nhận link có quyền chỉnh sửa; ảnh/GIF được chèn qua Apps Script API executable bằng OAuth user. App kiểm tra API trước khi ghi dữ liệu. Xem `apps-script/README.md` để cấu hình `APPS_SCRIPT_DEPLOYMENT_ID` và Cloud project. Không cần quyền edit source script cho người dùng cuối.

Bên dưới link Sheet hiển thị người sửa gần nhất (tên/email nếu Google cung cấp) và thời gian sửa theo metadata Drive. Đọc lại khi đổi link, đăng nhập, quay lại app và kết thúc upload; không phải lịch sử từng ô. Nếu trigger sửa file, người sửa có thể là tài khoản chạy trigger. Không yêu cầu Apps Script mới.

### Thanh thao tác cố định

Các page Tạo Sheet, Upload GIF và Tạo GIF có footer cố định ở đáy cửa sổ. Nút chính canh phải, Cancel ở cùng thanh; nội dung cuộn và chừa khoảng cuối theo chiều cao footer thực tế. Cửa sổ hẹp cho phép nút xuống dòng. Các thao tác theo item và nút trong popup giữ tại ngữ cảnh của chúng.

Page Chuyển owner giữ các nút chuyển sheet, chuyển folder, di chuyển sheet và Cancel tại section tương ứng; không dùng footer cố định.

Phòng thử font giữ nút Chọn folder font ở header, không dùng footer cố định.

Sổ tay animation và Cảnh sát chính tả giữ nút thao tác tại vị trí cũ trong nội dung/header, không dùng footer cố định.

Chuyển owner hiển thị tiến độ ngay tại section đang chạy: giai đoạn kiểm tra danh sách có thanh chờ và số folder/file đã tìm thấy; giai đoạn chuyển có số mục đã xử lý/tổng số, phần trăm, đường dẫn mục hiện tại và số folder/file đã chuyển. Mục không có quyền vẫn tính vào tiến độ đã xử lý nhưng không liệt kê riêng. Cancel hoạt động trong cả hai giai đoạn.

### Cocos trong Animation

Category `Cocos` hoặc `*_Cocos` (không phân biệt hoa/thường) tạo tab Cocos với Type Cocos. Mỗi folder asset là một dòng; scanner tìm đệ quy các folder `images`/`*_Images`, gom toàn bộ ảnh bên trong thành một khung Output Images. File Name liệt kê prefab; Description ghi số prefab và tên; bỏ `.meta`, cache và symlink. Cột Demo để trống cho team tự quay và bổ sung. Drive chỉ lấy link folder như các asset khác. Nếu category chứa trực tiếp Images/Prefabs thì dùng một dòng cho project đó.

Ảnh tĩnh trong Output Images được ghi thành giá trị ảnh trong ô (Image in cell), tránh kéo lệch như ảnh nổi. GIF Demo vẫn dùng ảnh nổi để giữ animation. Cần cập nhật bản triển khai Apps Script và upload lại để chuyển các preview cũ.

## Asset Localization (Handoff)

Import PNG/JPG hoặc folder, OCR offline tiếng Việt, sửa vùng chữ thủ công và thay bằng text tiếng Anh; preview trước/sau, export riêng từng ảnh hoặc cả bộ. Xem [hướng dẫn và giới hạn](asset-localization.md).
