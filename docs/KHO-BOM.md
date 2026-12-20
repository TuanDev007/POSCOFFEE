# Kho và định lượng

Vào **Quản trị → Kho & định lượng**. Kho ban đầu trống. Chỉ nhập số liệu thực đã kiểm đếm. Món chưa có công thức vẫn bán được và chưa có giá vốn trong báo cáo kho.

1. Tạo nhà cung cấp và nguyên liệu. Chọn đơn vị cơ sở nhỏ nhất dùng trong công thức. Ví dụ nhập theo kg và pha theo g thì hệ số là 1.000. Đơn vị cơ sở được cố định sau khi tạo.
2. Lập phiếu nhập theo số lượng, đơn giá, mã lô và hạn dùng. Khi đánh dấu nhập theo kg, điền giá cho một kg. Kiểm kê dùng số thực đếm được, kể cả lượng đang giữ cho đơn. Ghi phiếu hao hụt cho hàng hỏng. Đừng ghi thêm phiếu hao hụt nếu đã trừ phần đó bằng kiểm kê.
3. Tạo định lượng cho một phần món. Để trống biến thể cho phần tiêu chuẩn. Size hoặc tổ hợp topping dùng một công thức riêng với đầy đủ thành phần. Giá bán vẫn theo giá sản phẩm. Mỗi lần lưu tạo phiên bản mới. Để làm bán thành phẩm, khai báo nguyên liệu đầu ra, tạo công thức cho một đơn vị đầu ra và lập phiếu Sản xuất.
4. Khi gửi pha chế, hệ thống giữ nguyên liệu theo lô gần hết hạn trước, bỏ qua lô quá hạn. Khi phiếu chuyển sang đang pha hoặc hoàn thành, kho xuất một lần. Đơn thanh toán trực tiếp không qua pha chế xuất khi thu tiền. Hủy trước pha sẽ trả phần giữ, hủy sau khi pha ghi hao hụt. Khi đã xuất, hãy tạo đơn bổ sung cho món mới.
5. Xem báo cáo 30 ngày. Giá vốn tính theo bình quân tại lúc xuất. Chênh lệch là doanh thu sau giảm giá trước thuế trừ giá vốn nguyên liệu. Dự báo lấy lượng dùng 14 ngày chia 14, nhân 7, cộng tồn tối thiểu rồi trừ lượng khả dụng. Trong hai tuần đầu nên kiểm tra lại dự báo.

Trợ lý quản trị có thể lập nháp nguyên liệu, công thức, phiếu nhập và hao hụt. Kiểm tra đơn vị, giá và số lượng trước khi xác nhận. Trợ lý pha chế tra định lượng. Nhân viên phục vụ xem số phần có thể bán. Các món có thể dùng chung nguyên liệu nên số phần tối đa từng món không cộng được với nhau.

## Khi công thức hoặc tồn kho thay đổi

Mỗi món và biến thể đã giữ nguyên liệu sẽ giữ phiên bản công thức đã dùng lúc gửi pha chế. Nếu sửa số lượng của dòng đó trước khi xuất kho, hệ thống tính lại theo cùng phiên bản. Đơn mới và biến thể mới dùng công thức hiện hành. Hạn dùng của lô vẫn được kiểm tra khi xuất.

Khi có xung đột ghi đồng thời, hệ thống thử lại tối đa hai lần sau lần đầu nếu PostgreSQL xác nhận giao dịch đã bị hủy. Nếu hết hàng, POS báo lượng thiếu. Nếu vẫn xung đột, kiểm tra lại đơn và tồn trước khi thử lại.

## Kiểm thử

Từ thư mục dự án, đặt DATABASE_URL trỏ tới PostgreSQL thử nghiệm tại 127.0.0.1 và RUN_BOM_TESTS bằng 1. Chạy lệnh sau.

`node --test backend/src/models/serializable.test.js backend/src/services/inventory.test.js backend/src/services/inventory.http.test.js`

Bài thử nghiệp vụ hoàn tác đơn và kho tạm. Bài thử HTTP cần quyền tạo schema riêng để kiểm tra hai giao dịch đồng thời. Schema tạm có tên ngẫu nhiên và được dọn sau khi chạy.
