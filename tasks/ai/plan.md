# Trợ lý Cafe POS

Giữ React và API Node hiện có. Cấu hình theo cơ sở, dùng quyền trong cơ sở dữ liệu và mã hóa khóa trước khi lưu. Mỗi lượt gọi giữ một chỗ trong ngân sách, ghi chi phí ước tính và lịch sử tối thiểu. Không gửi dữ liệu khách hàng tự động. Không thực thi SQL hoặc thao tác thanh toán do mô hình sinh ra.

Tách luồng giỏ nháp cần xác nhận khỏi báo cáo chỉ đọc. Kiểm tra bằng mô hình giả lập và PostgreSQL riêng trước khi mở giao diện cục bộ. Chưa có sổ kho trong schema nên cảnh báo chỉ dựa trên đơn và phiếu pha chế, tránh suy đoán tồn kho.
