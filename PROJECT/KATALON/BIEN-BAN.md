# Biên bản kiểm tra ngày 03/12/2026

Website thử nghiệm `http://127.0.0.1:5188`. Cơ sở dữ liệu `nova_pc_katalon`. Môi trường macOS Apple Silicon, Chrome 158, ChromeDriver 158, Groovy và Selenium đi kèm Katalon Studio Enterprise 10.4.3.

Đã chạy nội dung của tám test case trên Chrome headless qua WebDriver. Bộ chạy kiểm chứng dùng cùng lớp Portal và thay lớp Session của Studio bằng trình khởi tạo phiên độc lập. Đã biên dịch riêng cả lớp Session và tám script với thư viện Katalon được cài trên máy. Báo cáo gốc trong mục Reports được tạo khi chạy suite trong Studio.

| Ca | Nội dung | Kết quả |
|---|---|---|
| 01_Guest | Bảo vệ checkout và kiểm tra dữ liệu đăng nhập | Đạt |
| 02_Catalog | Tìm kiếm, lọc giá, so sánh hai CPU | Đạt |
| 03_Builder | Chọn và gỡ linh kiện, kiểm tra chi phí | Đạt |
| 04_AI | CPU Intel, ngân sách và lý do chọn CPU | Đạt |
| 05_Customer | Đăng ký OTP, hồ sơ, đặt và hủy COD, hỗ trợ, phân quyền | Đạt |
| 06_Staff | Biểu mẫu tiếp nhận đơn và hàng đợi hỗ trợ | Đạt |
| 07_Manager | Mẫu CPU, ảnh, quản trị AI và báo cáo | Đạt |
| 08_Admin | Danh sách người dùng và tình trạng thanh toán | Đạt |

## Ghi nhận lần chạy trong Studio

| Ngày, giờ | Suite / ca | Kết quả mong đợi | Kết quả thực tế | Đạt / lỗi | Mã đơn, ảnh hoặc đường dẫn báo cáo |
|---|---|---|---|---|---|
| | | | | | |
