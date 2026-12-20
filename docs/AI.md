# Trợ lý AI cho Cafe POS

## Dùng thử

Chạy `setup.bat` tại máy Windows để dùng PostgreSQL của dự án. Đăng nhập bằng tài khoản quản trị và vào [Trí tuệ nhân tạo](http://localhost:18783/backend/ai-settings). Chưa cần khóa để hỏi “Doanh thu hôm nay”, “So sánh doanh thu tuần này với tuần trước” hoặc “Món bán chạy 7 ngày qua”. Số liệu tính theo ngày tạo đơn đã thanh toán, giờ Việt Nam. Chưa có dữ liệu giá vốn, lợi nhuận hay định lượng nguyên liệu.

Trong màn hình bán hàng, mở trợ lý và nhập tên món đúng theo menu, chẳng hạn “2 trà đào”. Kiểm tra tên món, số lượng và ghi chú trước khi áp dụng. Trợ lý chỉ sửa giỏ nháp. Nhân viên vẫn chủ động gửi bếp và thanh toán. Micro cần trình duyệt hỗ trợ nhận dạng giọng nói tiếng Việt và quyền micro trên HTTPS hoặc localhost. Trình duyệt có thể dùng dịch vụ nhận dạng trực tuyến riêng. Khi không dùng được micro, hãy nhập bằng bàn phím.

## Trợ lý quản trị dùng DeepSeek

Nhập tối đa 20.000 ký tự. Nhấn Shift+Enter để xuống dòng và Enter để gửi. Có thể yêu cầu nhiều bước trong một câu, chẳng hạn “So sánh doanh thu 30 ngày qua với kỳ trước, liệt kê 5 món bán chậm và lập kế hoạch 3 tuần với ngân sách 4 triệu, giảm tối đa 11%”. Nếu dữ liệu thiếu, hãy kiểm tra lại các giả định trước khi áp dụng.

Trợ lý quản trị dùng DeepSeek Flash và tắt suy luận mở rộng. Mỗi lần gọi cho câu hỏi thông thường có trần 2.048 token đầu ra, phân tích phức tạp 4.096 token và lập chiến dịch theo mẫu 3.072 token. Mỗi lượt có tối đa 4 lần gọi model và 12 lần tra cứu khác nhau, trong 165 giây. Mỗi lần gọi đều tính vào ngân sách ước tính. Kết quả có thể gồm bảng và một biểu đồ. Các thao tác ghi vẫn cần duyệt. Tệp và ảnh đi theo luồng đọc tài liệu riêng.

### Kế hoạch marketing

Ví dụ “Phân tích doanh thu 30 ngày qua và lập kế hoạch marketing 4 tuần, ngân sách 3 triệu, tăng doanh thu 20%, đề xuất 3 mã giảm giá tối đa 15%”. Khi nhận diện đủ kỳ, số tuần, ngân sách, mục tiêu tăng, số mã và trần giảm, hệ thống truy vấn số liệu song song, hiển thị kết quả rồi dùng Flash để viết đề xuất. Máy chủ kiểm tra số tuần, tổng tỷ trọng, mức giảm và mã trùng, đồng thời tính tiền từng tuần. Nếu kế hoạch không hợp lệ, hệ thống thử lại một lần.

Hỏi tiếp “Giữ nguyên điều kiện, giảm ngân sách xuống còn 1,5 triệu và chỉ tập trung vào sinh viên”. Trong tối đa 2 phút, máy chủ có thể dùng lại số liệu từ câu trả lời ngay trước đó của cùng tài khoản và quán. Xem thời điểm trên đầu báo cáo hoặc yêu cầu “tra lại” để làm mới. Món đã ngừng bán vẫn có thể xuất hiện trong doanh số lịch sử. Thống kê chưa bán chỉ tính các món còn kinh doanh.

### Mã giảm giá có điều kiện

Mở **Mã giảm giá và khuyến mãi** để thêm hoặc sửa mã. Có thể kết hợp xác minh thẻ sinh viên tại quầy, đơn đầu tiên theo hồ sơ khách, khung giờ Việt Nam (kể cả qua nửa đêm), món bắt buộc trong combo, số lượng tối thiểu, tạm tính tối thiểu và trần tổng giảm. Khi có trần, phần giảm của mã được giới hạn ở mức còn lại sau khuyến mãi tự động. Nếu đã chạm trần, hệ thống từ chối áp dụng thêm mã.

Ngay sau kế hoạch, gửi “Tạo mã SV10” với tên mã trong bảng để mở bản nháp. Trong thời gian lưu tạm, hệ thống điền các điều kiện từ đề xuất. Kiểm tra lại trước khi xác nhận. Thu ngân xác nhận thẻ bằng tay. Hệ thống kiểm tra lại mã khi giỏ thay đổi và trước khi ghi nhận thanh toán.

PostgreSQL lưu nội dung chữ theo tài khoản quản trị và quán. Giữ tối đa 40 tin nhắn gần nhất trong 48.000 ký tự, mỗi tin tối đa 20.000 ký tự, và trích lược các lượt cũ trong 8.000 ký tự. Phần trích lược có thể bỏ sót chi tiết. Các lượt có tệp, biểu mẫu thao tác hoặc chuỗi nhận diện là thông tin xác thực được loại khỏi lịch sử lưu trữ. Nút xóa lịch sử xóa cả phần trích lược của tài khoản ở quán này. Xóa lịch sử không hoàn tác thao tác đã xác nhận.

## Kết nối dịch vụ

### HHTech

Trong [trang cài đặt HHTech](http://localhost:18783/backend/ai-settings?provider=hhtech), dán khóa từ [API Keys](https://hhtechapi.net/portal/#/keys) rồi chọn **Kiểm tra và bật**. Nếu đã phải đăng nhập lại, chọn HHTech trong danh sách nhà cung cấp. Bước thử gửi một câu kiểm tra ngắn, có thể tính phí. Khi thành công, khóa mới thay khóa cũ trên POS. Việc này không thu hồi khóa tại nhà cung cấp cũ. Giữ nguyên ngân sách và số tiền đã dùng trong tháng.

Máy chủ dùng `https://hhtechapi.net/v1/messages` với `claude-opus-5-5`. HHTech là trung gian nhận thông tin được gửi cho AI. Giá tham khảo 2.000 credit/triệu token đầu vào và đầu ra cộng lại, 1 credit tương ứng 1 đồng. Đây là mức ước tính nội bộ, có thể khác theo gói, giá hiện hành, ưu đãi và làm tròn. Kiểm tra [danh mục HHTech](https://hhtechapi.net/portal/#/models) và lịch sử trên Portal để đối soát.

### Dùng thử MiraiAPI một ngày

Mở [cài đặt MiraiAPI](http://localhost:18783/backend/ai-settings?provider=mirai) bằng tài khoản quản trị. Nếu đã lưu nhà cung cấp khác, chọn MiraiAPI thủ công. [Đổi mã](https://miraiapi.com/usage/#redeem) trên trang của dịch vụ, dán khóa `sk-...` vào ô Khóa API rồi nhấn **Kiểm tra và bật**. Phép thử chỉ gửi câu kiểm tra ngắn. Khi thành công, khóa mới sẽ thay khóa cũ của cơ sở. Nếu thất bại, cấu hình cũ vẫn được giữ.

Máy chủ dùng `https://api.miraiapi.com/v1/chat/completions` và `claude-sonnet-5`. Gói cần hỗ trợ model này. Tránh gửi dữ liệu thật của quán qua trung gian trong lần thử. Hỗ trợ ảnh tùy gói. Mức quy đổi tham khảo theo gói 22.000đ/10M quota là (đầu vào + 5 × đầu ra) × 0,8. Số tiền hiển thị phản ánh phần sử dụng ước tính của POS, không phải số dư hoặc tiền mua gói. [Tra cứu hạn và quota](https://miraiapi.com/usage/#check) tại MiraiAPI. POS không tự gia hạn hoặc mua thêm. Sau khi thử, chọn **Xóa khóa** để ngừng dùng khóa này và trở về chế độ cục bộ.

### Dịch vụ trực tiếp

Chọn OpenAI, Gemini hoặc DeepSeek. Nhập khóa trong trang quản trị, thử kết nối, bật tính năng cần thiết và lưu. Thử kết nối là một yêu cầu API có thể tính phí. Đổi nhà cung cấp cần khóa tương ứng. Xóa khóa đã lưu không thu hồi khóa bên nhà cung cấp.

Khi bật, ứng dụng có thể gửi câu hỏi, ngữ cảnh hội thoại (tối đa 8 tin nhắn ở thu ngân hoặc 40 tin nhắn và phần trích lược ở Admin), dữ liệu menu hoặc thống kê liên quan và tệp người dùng chọn tới nhà cung cấp. Chỉ gửi dữ liệu được phép chia sẻ. Đừng đưa khóa vào ô trò chuyện. Nội dung trích từ tài liệu chỉ dùng để xem xét, hệ thống không tự ghi kho hay tạo sản phẩm.

Ngân sách là giới hạn nội bộ dựa trên ước tính VND theo tỷ giá 26.000 VND/USD và bảng giá trong `backend/src/services/ai/provider.js`. Mỗi cơ sở có một lượt trực tuyến tại một thời điểm. Máy chủ kiểm tra ngân sách còn lại với chi phí dự kiến cho đầu vào và tối đa 4.096 token đầu ra mỗi lần gọi (8.192 với câu hỏi Admin phức tạp qua DeepSeek) trước khi gửi. Khi có kết quả, chi phí ước tính được làm tròn lên theo đồng. Nếu thiếu thông tin token thì dùng mức dự trù. Không thể đối soát yêu cầu mất phản hồi hoặc chi phí nhà cung cấp thay đổi. Nên đặt hạn mức ở tài khoản dịch vụ nếu có. Tổng ước tính tính theo tháng Việt Nam. Lưu tối đa 100 sự kiện cấu hình và gọi dịch vụ gần nhất, không lưu khóa hay nội dung chat trong nhật ký này.

## Vận hành

- Dùng Node.js có fetch và AbortSignal.timeout. Cập nhật Prisma Client bằng `npx prisma generate` và chạy `npx prisma migrate deploy` trong backend khi triển khai ngoài bộ cài. Đảm bảo VITE_API_URL trỏ đúng API của cơ sở trước khi build frontend. Dùng HTTPS ngoài máy cục bộ.
- Máy chủ production cần biến bí mật `AI_MASTER_KEY` gồm 64 ký tự hex ngẫu nhiên. Tạo một lần bằng `node -p "require('node:crypto').randomBytes(32).toString('hex')"` và lưu vào kho bí mật. Dùng chung giá trị trên các máy phục vụ cùng cơ sở dữ liệu. Môi trường phát triển tự sinh khóa tại `backend/.env.ai.local` khi lưu API key lần đầu. Không đưa tệp này vào Git. Sao lưu khóa độc lập với PostgreSQL. Mất khóa thì phải nhập lại thông tin nhà cung cấp.
- Máy chủ mã hóa API key bằng AES-256-GCM gắn với cơ sở và nhà cung cấp. Quyền truy cập được kiểm tra lại từ PostgreSQL mỗi lượt. Không chạy mã hay truy vấn do AI sinh ra.
- Trong backend chạy `node --test src/services/ai/*.test.js`. Đặt thêm `AI_TEST_DB=1` để kiểm thử HTTP trên PostgreSQL 127.0.0.1 sau migration. Bộ kiểm thử dùng nhà cung cấp giả lập và rollback dữ liệu kiểm thử.
