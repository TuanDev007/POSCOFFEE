# POSCOFFEE trên Ubuntu

## Cài một quán mới

Dùng Ubuntu 22.04 hoặc 24.04 LTS, một tên miền trỏ về VPS và một bản mã nguồn đã có thư mục deploy. Đặt mã nguồn tại /opt/poscoffee do root sở hữu, chỉ cho quản trị viên tin cậy ghi vào vì cron chạy bằng root. Mở TCP 80 và 443, giữ cổng SSH quản trị. Kiểm tra cả DNS IPv6 nếu có. Không công khai 5000 hoặc 5432.

Thay tên miền và email mẫu, chạy từ thư mục dự án.

```bash
cd /opt/poscoffee
sudo bash deploy/install.sh pos.example.com admin@example.com
sudo bash deploy/healthcheck.sh
```

Bộ cài kiểm tra Docker Compose và Buildx, tạo deploy/.env lần đầu, dựng ứng dụng, sao lưu trước migration, xin chứng chỉ và kiểm tra HTTPS. Chạy lại khi đã sửa lỗi DNS hoặc cổng. Không xóa .env để thử lại. Nếu máy đã dùng Docker cho dịch vụ khác, kiểm tra xung đột cổng và tên dự án Compose poscoffee trước khi cài.

Mở https://pos.example.com/signup và điền mã ADMIN_SETUP_TOKEN từ deploy/.env khi được hỏi. Đăng ký đóng sau khi có tài khoản đầu tiên. Quán mới có 32 món, trong đó 31 đang bán, 53 nguyên liệu và 32 công thức. Nhập khóa nhà cung cấp tại Cài đặt AI. AI_MASTER_KEY là khóa mã hóa của máy chủ. Giữ nó riêng cùng bản sao lưu. Có thể đặt EMAIL_USER và EMAIL_PASS trong .env để gửi hóa đơn rồi tạo lại dịch vụ backend.

## Chuyển quán từ Windows

Chỉ thực hiện khi quyết định chuyển máy. Dừng nhận đơn trong thời gian chuyển. Cài VPS như trên và bỏ qua đăng ký. Trên Windows, tạo bản sao mới bằng chức năng Sao lưu của bộ cài. Lệnh dưới đây dành cho máy dùng backend/.env.ai.local làm khóa mã hóa. Nếu máy có AI_MASTER_KEY riêng, dùng đúng nguồn khóa đó.

```powershell
$dump = Get-ChildItem .local-pos/backups/*.dump | Sort-Object LastWriteTime -Descending | Select-Object -First 1
$key = (Get-Content backend/.env.ai.local -Raw).Trim()
if ($key -notmatch '^[a-fA-F0-9]{64}$') { throw 'Kiểm tra khóa mã hóa' }
$sha = [Security.Cryptography.SHA256]::Create()
$fingerprint = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::ASCII.GetBytes($key))).Replace('-','').ToLowerInvariant()
$sha.Dispose()
Remove-Variable key
$digest = (Get-FileHash $dump.FullName).Hash.ToLowerInvariant()
Set-Content -Encoding ascii -LiteralPath ($dump.FullName + '.sha256') -Value "$digest $fingerprint"
```

Chuyển tệp .dump và .dump.sha256 qua SSH vào thư mục riêng của root. Chuyển khóa mã hóa qua kênh riêng, đặt đúng giá trị AI_MASTER_KEY trong deploy/.env bằng trình soạn thảo trên máy chủ. Giữ nguyên các biến kết nối VPS. Không đưa khóa lên Git, chat hoặc dòng lệnh. Dùng đường dẫn tuyệt đối thực tế.

```bash
sudo bash deploy/restore.sh /root/transfer/ten-ban-sao.dump --confirm --from-windows
```

Đối chiếu đơn, tài khoản, tồn kho, giá và thử kết nối AI trước khi mở bán. Chỉ bán trên một hệ thống. Hai máy không đồng bộ đơn tự động.

## Vận hành

```bash
sudo bash deploy/healthcheck.sh
sudo bash deploy/backup.sh
sudo bash deploy/update.sh
sudo docker compose -p poscoffee -f deploy/docker-compose.yml ps
sudo tail -n 30 deploy/.state/maintenance.log
```

update.sh cần bản Git sạch có origin và nhánh hiện tại. Chạy trong giờ bảo trì. Script kéo mã bằng fast-forward, lưu hai image trước đó, dừng ghi đơn, sao lưu rồi chạy migration. Khi migration hoặc kiểm tra sức khỏe lỗi, kiểm tra nhật ký trước khi mở lại. Tránh phục hồi đè lên đơn phát sinh sau bản sao.

Theo giờ VPS, cron kiểm tra mỗi 5 phút, sao lưu lúc 03:15 với thời hạn giữ 14 ngày và kiểm tra gia hạn chứng chỉ lúc 04:25 và 16:25. Nhật ký được xoay hàng tuần. Cần bố trí riêng cảnh báo ngoài máy và bản sao mã hóa ở nơi khác. Bộ ba .dump, .dump.env và .dump.sha256 chứa dữ liệu riêng và bí mật. Giữ nguyên tên cả ba file.

Phục hồi VPS chỉ từ nguồn tin cậy, khi đã ngừng nhận đơn và còn đủ dung lượng cho cả hai database. Thay đường dẫn ví dụ bằng bản đã chọn.

```bash
sudo bash deploy/restore.sh /opt/poscoffee/deploy/backups/ten-ban-sao.dump --confirm
```

Thêm --previous-images khi cần dùng lại image trước lần cập nhật gần nhất. Script phục hồi vào database riêng, giữ database cũ dưới tên poscoffee_before_… và kiểm tra HTTPS. Nếu lỗi sau chuyển đổi, giữ dịch vụ dừng và đối chiếu hai bản trước khi tiếp tục.

## Kiểm tra trước khi phát hành

Trên máy thử có Node.js 22, Docker Compose từ 2.24.4 và các gói frontend đã cài, chạy `node deploy/verify.cjs` từ thư mục gốc. Bài thử tạo dự án Docker riêng, dùng chứng chỉ nội bộ, thử ba vai trò, thanh toán, tải đọc, phục hồi và khởi động lại. Chạy `bash deploy/ops.test.sh` trên Linux để thử các nhánh lỗi bằng lệnh mô phỏng. Trên VPS đích cần xác nhận DNS, HTTPS công khai, lịch cron, bản sao ngoài máy và tốc độ theo mạng thực tế.
