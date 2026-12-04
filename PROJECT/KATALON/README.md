# Kiểm thử web NOVA PC bằng Katalon Studio

## Chạy lần đầu trên máy Mac của dự án

1. Mở [website kiểm thử](http://127.0.0.1:5188). Nếu web chưa chạy, bấm đúp `start-test.command` trong Finder và giữ cửa sổ Terminal đó mở. Script dùng PostgreSQL cục bộ qua socket `/tmp`, tài khoản PostgreSQL trùng tên người dùng macOS, .NET 10 và các gói đã cài trong `FRONTEND/node_modules`. Máy mới cần chạy `npm ci` trong FRONTEND trước. Dùng Ctrl+C trong cửa sổ chạy web để dừng cả web và API.
2. Trong Katalon Studio chọn **File → Open Project** và mở `NovaPC.prj` trong thư mục này. Nếu Studio yêu cầu kích hoạt, đăng nhập tài khoản Katalon của bạn.
3. Trong **Tests Explorer → Test Suites**, mở **Smoke**, chọn profile **default** rồi bấm **Run ▶ → Chrome**. Bộ này gồm 3 ca, dùng được ngay khi danh mục mẫu có sản phẩm.
4. Chạy **Regression** để kiểm tra đủ 8 ca. Suite này đã bao gồm Smoke. Từng ca mở một phiên Chrome mới. Tài khoản, giỏ hàng và trạng thái đăng nhập không phụ thuộc vào cookie của trình duyệt cá nhân.
5. Mở **Log Viewer** để xem ca lỗi, hoặc **Reports** để mở kết quả theo lần chạy. Khi một ca lỗi sau khi trình duyệt đã mở, kịch bản chụp ảnh `<tên ca>-failure.png` vào thư mục báo cáo của lần chạy. Có thể cấu hình định dạng xuất tại **Project → Settings → Report**. [Hướng dẫn báo cáo Katalon](https://docs.katalon.com/katalon-studio/test-reports/view-test-reports/view-test-suite-and-test-suite-collection-reports-in-katalon-studio)

## Dữ liệu và cấu hình

| Thành phần | Giá trị dùng cho bài test |
|---|---|
| Web / API | http://127.0.0.1:5188 / http://127.0.0.1:5218/api/health |
| PostgreSQL | `nova_pc_katalon`. Script khởi tạo schema và API nạp dữ liệu mẫu. Chạy lại giữ dữ liệu và kết quả các lần trước. |
| Khách hàng | Ca 05 tự đăng ký email `qa-<mã riêng>@example.com`, xác thực OTP hiển thị trên web Development. Tài khoản mẫu để test tay là `customer@pcstore.vn` / `Customer@2026`. |
| Nhân viên | `staff@pcstore.vn` / `Staff@2026` |
| Quản lý | `manager@pcstore.vn` / `Manager@2026` |
| Quản trị viên | `admin@pcstore.vn` / `Admin@2026` |
| Đơn hàng | Ca 05 chọn nhận tại showroom, trả tại showroom rồi hủy chính đơn vừa tạo. Tài khoản, lịch sử đơn và phiếu hỗ trợ được giữ để đối chiếu. |
| Thanh toán và vận chuyển | VietQR dùng số tài khoản giả trong môi trường test. GHN, SMTP và gọi mô hình AI ngoài được tắt cho lần chạy này. Chatbot được kiểm tra trên bộ chọn cấu hình cục bộ. |
| Ảnh | `Fixtures/product.png` dùng để kiểm tra chọn tệp và xem trước khi tạo sản phẩm CPU. |

## Phạm vi so với khóa luận

Đối chiếu các bảng 2.2–2.16 của Chương II. Một ca Katalon có thể đi qua nhiều nghiệp vụ. Bảng dưới nêu rõ mức kiểm tra để chọn bằng chứng đúng cho Chương III.

| Bảng | Nghiệp vụ | Ca | Kết quả được kiểm tra tự động |
|---|---|---|---|
| 2.2 | Đăng nhập | 01, 06–08 | Checkout chuyển khách đến đăng nhập. Form báo lỗi với email sai. Ba tài khoản nội bộ truy cập đúng khu vực. |
| 2.3 | Đăng ký | 05 | Email riêng từng lần, xác thực mã OTP sáu chữ số, vào được hồ sơ. |
| 2.4 | Thông tin cá nhân | 05 | Email hiển thị trong hồ sơ khớp tài khoản vừa tạo. |
| 2.5 | Tìm kiếm, lọc và so sánh | 02 | Chọn gợi ý Intel mở chi tiết. Mức giá dưới 15 triệu được áp dụng. Hai CPU xuất hiện trên trang so sánh. |
| 2.6 | Giỏ hàng và đặt hàng | 05 | Thêm CPU, mở giỏ, chọn showroom, thấy VietQR và nhận mã đơn. Kiểm tra checkout đã gỡ MoMo, VNPAY. |
| 2.7 | Theo dõi đơn | 05 | Chi tiết khớp mã vừa tạo, hủy thành công, lịch sử có đúng mã đơn. |
| 2.8 | Chatbot AI | 04 | CPU là Intel, tổng tiền dương và tối đa 30 triệu. Câu hỏi tiếp nối nhận phần giải thích nhắc đúng tên CPU. |
| 2.9 | Dựng PC | 03 | Chọn được một linh kiện, tổng tăng. Gỡ linh kiện, tổng về 0. |
| 2.10 | Nhân viên tiếp nhận đơn | 06 | Mở được biểu mẫu tiếp nhận đơn từ danh sách. |
| 2.11 | Hỗ trợ khách hàng | 05, 06 | Khách gửi phiếu có nội dung riêng, nội dung xuất hiện trong hội thoại. Nhân viên mở được hàng đợi. |
| 2.12 | Quản lý sản phẩm và linh kiện | 07 | Chọn CPU hiện nhóm thông số CPU, tải ảnh từ máy và thấy ảnh xem trước. |
| 2.13 | Quản lý dữ liệu AI | 07 | Quản lý mở được trang AI và chuyển sang bảng cấu hình thứ hai. |
| 2.14 | Báo cáo kinh doanh | 07 | Mở báo cáo rồi chuyển sang phần phân tích hiệu quả AI. |
| 2.15 | Người dùng và phân quyền | 05, 08 | Khách bị từ chối ở trang admin. Admin tìm được người dùng mẫu. |
| 2.16 | Nhật ký và bảo trì | 08 | Admin vào trang giám sát, đọc trạng thái cấu hình thanh toán hiện tại. |

## Kiểm thử bổ sung khi nghiệm thu

Chạy các bước dưới trên cùng website 5188. Ghi mã đơn, SKU hoặc mã phiếu ở cột bằng chứng của biên bản.

| Kịch bản | Thao tác | Điều kiện đạt |
|---|---|---|
| Kiểm tra tương thích | Trong PC Builder chọn CPU Intel, mở danh sách mainboard, bật lọc tương thích. Đối chiếu socket của CPU với mainboard có trong danh mục. | Danh sách phù hợp với socket. Khi cho phép chọn linh kiện xung đột, hệ thống cảnh báo trước khi hoàn tất cấu hình. |
| Đối soát VietQR | Tạo đơn VietQR mới. Ghi mã đơn, số tiền và nội dung. Nhân viên nhập một lần số tiền sai, sau đó nhập số tiền đúng và mã sao kê giả riêng của lần chạy. | Số tiền sai bị từ chối. Lần đúng cập nhật thanh toán trên chính đơn đó. |
| Lưu sản phẩm | Tạo SKU riêng, chọn CPU và điền thông số bắt buộc, tải ảnh mẫu, lưu rồi mở lại bằng chức năng chỉnh sửa. | SKU, giá, tồn kho, thông số và ảnh đã lưu khớp dữ liệu nhập. |
| Hỗ trợ hai chiều | Từ tài khoản nhân viên, tìm phiếu do ca 05 tạo, trả lời. Mở lại phiếu bằng tài khoản khách tương ứng hoặc thực hiện toàn bộ bằng một tài khoản khách tự tạo. | Cùng một phiếu hiển thị đúng người gửi, nội dung và trạng thái. |
| Báo cáo và sao lưu | Tạo đơn giao thành công ở dữ liệu test. Lọc báo cáo theo kỳ tương ứng. Trong trang bảo trì tạo rồi tải bản sao lưu. | Doanh thu kỳ khớp đơn hoàn thành và bản ZIP chứa database.dump. |
| Lỗi mạng | Trong Chrome DevTools → Network chọn Offline rồi mở danh mục. Bật mạng và bấm Thử lại. | Có thông báo lỗi. Danh sách phục hồi sau khi bấm thử lại. |
| GHN | Dùng môi trường staging riêng có Token và Shop ID hợp lệ khi cần nghiệm thu tích hợp đối tác. | Phí và mã vận đơn đối chiếu được trên GHN staging. Suite Regression chạy cục bộ không chứng minh kết quả này. |

## Khi môi trường thay đổi

- **Chrome cập nhật hoặc chuyển máy** — chạy `update-driver.command`. Công cụ tải bản ChromeDriver cùng nhánh Chrome từ Chrome for Testing vào `.runtime`. Trên máy hiện tại driver đã được chuẩn bị. [Nguồn driver của Google](https://googlechromelabs.github.io/chrome-for-testing/)
- **Cổng bận** — mở website kiểm thử và kiểm tra có đúng NOVA PC. Nếu tiến trình khác đang dùng cổng, đóng tiến trình đó hoặc cửa sổ test cũ rồi mở lại script. Nhật ký máy chủ và web nằm trong `.runtime/api.log` và `.runtime/web.log`.
- **Đăng nhập báo gửi quá nhanh** — API giới hạn năm yêu cầu xác thực mỗi phút. Chạy từng suite tuần tự. Nếu chạy lại ngay sau nhiều thao tác đăng ký, chờ một phút trước khi chạy.
- **Sửa hoặc debug một ca** — mở ca trong **Test Cases → Script**. Hành động trình duyệt dùng Selenium WebDriver đi cùng Studio, các lệnh chờ và nhập liệu nằm trong `Keywords/nova/Portal.groovy`. `Session.groovy` đăng ký driver với Katalon và chụp ảnh khi thất bại.

## Chạy bằng Excel

Mở [NovaPC-TestData.xlsx](Fixtures/NovaPC-TestData.xlsx), chỉnh sheet **Catalog**, lưu và chạy **Test Suites → Excel_Catalog → Run → Chrome**. Katalon đọc từng dòng dưới hàng tiêu đề qua **Data Files → ExcelCatalog**. Bạn có thể thêm dòng ở cuối. Giữ tên sheet và bốn tiêu đề cột.

| Cột | Giá trị |
|---|---|
| caseId | Mã ca riêng cho mỗi dòng |
| category | Tên danh mục như CPU, RAM hoặc PC Gaming |
| maxPrice | Giá tối đa tính bằng đồng, nhập số nguyên dương |
| expected | HAS_RESULTS nếu phải có sản phẩm hoặc EMPTY nếu phải hiện thông báo trống |
