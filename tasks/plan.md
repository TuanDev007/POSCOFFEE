# Kho BOM 2.0
Giữ các phép xuất kho theo lô và chốt giá vốn tại lúc xuất. Mở rộng StockBook khi người dùng ghi, tệp hóa đơn lưu riêng theo tổ chức. Không tạo giao dịch mẫu trên quán.
1. Phân tích đơn giá 90 ngày, định mức và mô phỏng giá theo menu.
2. Hóa đơn gắn với dòng nhập, đối chiếu không ghi tăng tồn, kiểm tra thanh toán và tệp theo quán.
3. Công thức cây theo sản lượng thực, theo dõi dị ứng và lập kế hoạch mẻ.
4. Đối chiếu 30 ngày và theo ca, duyệt kiểm kê có kiểm tra tồn thay đổi.
5. Cung cấp dữ liệu giới hạn cho DeepSeek, tách nháp và ghi nhận.
Kiểm chứng bằng unit test, PostgreSQL tách biệt, build, giao diện và sao lưu trước khi triển khai. So khớp các bảng cũ sau migration.
