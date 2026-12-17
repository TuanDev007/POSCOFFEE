# POSCOFFEE · Quản lý quán cà phê

POSCOFFEE kết nối **quầy thu ngân, bếp và trang quản trị** trong cùng một ứng dụng web. Thu ngân tạo đơn tại bàn hoặc mang đi, bếp nhận phiếu theo thời gian thực và quản lý theo dõi doanh thu theo ca. Giao diện dùng tiếng Việt, giá bán và báo cáo tính bằng đồng Việt Nam (VND).

[Giao diện](#giao-diện) · [Chạy trên Windows](#chạy-trên-windows) · [Thử một đơn hàng](#thử-một-đơn-hàng) · [Trợ lý AI](#trợ-lý-ai) · [Phát triển](#phát-triển) · [Kiểm thử](#kiểm-thử)

![Quầy thu ngân với thực đơn, giỏ hàng và ưu đãi theo món](screenshots/current/cart.png)

## Chạy trên Windows

Tải dự án bằng **Code → Download ZIP** trên GitHub rồi giải nén, hoặc dùng PowerShell nếu máy đã có Git.

```powershell
git clone https://github.com/TuanDev007/POSCOFFEE.git
cd POSCOFFEE
.\setup.bat
```

Nếu tải ZIP, nhấp đúp **setup.bat** trong thư mục vừa giải nén. Trình duyệt sẽ mở trang thu ngân khi các dịch vụ đã sẵn sàng.

Bộ cài kiểm tra Node.js, npm và Docker Desktop, dùng lại phiên bản phù hợp và gọi WinGet để cài phần mềm còn thiếu. Lần đầu cần kết nối Internet. Nếu Windows yêu cầu khởi động lại để bật WSL 2, hãy khởi động lại rồi đăng nhập để bộ cài tiếp tục.

### Tài khoản mẫu

Các tài khoản dưới đây được tạo khi khởi tạo quán mẫu lần đầu. Nếu đã đổi mật khẩu, hãy dùng mật khẩu hiện tại.

| Vai trò | Email | Mật khẩu ban đầu |
| --- | --- | --- |
| Quản trị viên | `admin@cafe.com` | `Admin@123` |
| Thu ngân | `rahul@cafe.com` | `Rahul@123` |
| Thu ngân | `priya@cafe.com` | `Priya@123` |

Đăng nhập bằng tài khoản mẫu để xem **32 món thuộc 7 danh mục**. Đăng ký tài khoản mới sẽ tạo một cơ sở riêng và cấp quyền quản trị cho người đăng ký.

| Màn hình | Địa chỉ sau khi chạy bộ cài |
| --- | --- |
| Intro SmartCoffee | [localhost:18783](http://localhost:18783/) |
| Trang chủ | [Landing page](http://localhost:18783/landing/index.html) |
| Đăng nhập | [localhost:18783/login](http://localhost:18783/login) |
| Thu ngân | [localhost:18783/pos](http://localhost:18783/pos) |
| Màn hình pha chế | [localhost:18783/kitchen](http://localhost:18783/kitchen) |
| Quản trị | [localhost:18783/backend](http://localhost:18783/backend) |
| Cài đặt AI | [localhost:18783/backend/ai-settings](http://localhost:18783/backend/ai-settings) |
| Kiểm tra API | [localhost:18784/api/health](http://localhost:18784/api/health) |

## Thử một đơn hàng

1. Đăng nhập bằng tài khoản thu ngân. Mở ca nếu quán chưa có ca đang hoạt động.
2. Mở **Bếp và pha chế** trong tab thứ hai của cùng trình duyệt để theo dõi phiếu.
3. Tại quầy, chọn bàn trên sơ đồ hoặc chọn **Mang đi / tại quầy**. Thêm hai ly cà phê sữa đá với hai ghi chú khác nhau.
4. Gửi đơn xuống bếp. Trong tab bếp, cập nhật trạng thái pha chế và đánh dấu món đã xong. Quay lại quầy để xem trạng thái đơn.
5. Áp dụng mã giảm giá nếu có, chọn thanh toán bằng tiền mặt hoặc thẻ, hoặc chia hóa đơn. Kiểm tra tổng tiền và hóa đơn trước khi tạo đơn tiếp theo.
6. Đăng nhập bằng tài khoản quản trị để xem **Báo cáo**. Có thể dùng cửa sổ riêng tư để giữ phiên thu ngân ở cửa sổ ban đầu.

Các đơn đã thanh toán được ghi vào PostgreSQL và tính vào báo cáo của cơ sở. Khi thử trên dữ liệu thật, hãy kiểm tra đúng cơ sở trước khi xác nhận.

### Chức năng theo khu vực

| Khu vực | Công việc |
| --- | --- |
| Thu ngân | Mở và đóng ca, chọn tầng và bàn, tìm món, lưu đơn nháp, gắn khách hàng, xem gợi ý gọi thêm món và quản lý đơn. |
| Thanh toán | Tính thuế theo món, áp dụng ưu đãi và mã giảm giá, chia đều hoặc chia theo món, in hóa đơn và gửi qua email khi đã cấu hình SMTP. |
| Bếp | Nhận phiếu qua Socket.IO, xem ghi chú, lọc món và cập nhật tiến độ từng món hoặc cả phiếu. |
| Quản trị | Tìm và sửa sản phẩm, thay ảnh, quản lý danh mục, nhân viên, tầng, bàn, mã giảm giá, chương trình khuyến mãi và phương thức thanh toán. |
| Báo cáo | Lọc theo kỳ và nhân viên, xem doanh thu và món bán chạy, xuất CSV hoặc Excel, in hoặc lưu PDF qua trình duyệt. |

## Giao diện

Các ảnh chụp dùng dữ liệu của quán mẫu. Mở từng nhóm và nhấn vào ảnh để xem ở kích thước gốc.

<details>
<summary><strong>Tài khoản và quầy thu ngân</strong></summary>

| Đăng nhập | Đăng ký cơ sở mới |
| --- | --- |
| ![Đăng nhập](screenshots/current/login.png) | ![Đăng ký cơ sở mới](screenshots/current/signup.png) |

| Bắt đầu nhận đơn | Chọn bàn theo tầng |
| --- | --- |
| ![Bắt đầu nhận đơn](screenshots/current/welcome.png) | ![Chọn bàn theo tầng](screenshots/current/floor.png) |

| Chọn món theo danh mục | Tra cứu khách hàng |
| --- | --- |
| ![Chọn món theo danh mục](screenshots/current/menu.png) | ![Tra cứu khách hàng](screenshots/current/customers.png) |

| Theo dõi đơn hàng | Phiếu pha chế tại bếp |
| --- | --- |
| ![Theo dõi đơn hàng](screenshots/current/orders.png) | ![Đơn đã gửi xuống bếp](screenshots/current/kitchen.png) |

</details>

<details>
<summary><strong>Ưu đãi, gửi bếp và thanh toán</strong></summary>

| Nhập mã WELCOME20 | Xem số tiền được giảm |
| --- | --- |
| ![Nhập mã WELCOME20](screenshots/current/coupon.png) | ![Xem số tiền được giảm](screenshots/current/discount.png) |

| Đơn đã gửi xuống bếp | Chia đều hóa đơn cho hai khách |
| --- | --- |
| ![Đơn đã gửi xuống bếp](screenshots/current/sent.png) | ![Chia đều hóa đơn cho hai khách](screenshots/current/split.png) |

| Tính tiền thừa khi khách trả tiền mặt | Hóa đơn sau khi thanh toán |
| --- | --- |
| ![Tính tiền thừa khi khách trả tiền mặt](screenshots/current/payment.png) | ![Hóa đơn sau khi thanh toán](screenshots/current/receipt.png) |

</details>

<details>
<summary><strong>Tổng quan và báo cáo</strong></summary>

| Tổng quan ca bán hàng | Doanh thu và món bán chạy |
| --- | --- |
| ![Tổng quan ca bán hàng](screenshots/current/admin-dashboard.png) | ![Doanh thu và món bán chạy](screenshots/current/admin-reports.png) |

</details>

<details>
<summary><strong>Thực đơn, sơ đồ bàn và cài đặt quán</strong></summary>

| Danh sách sản phẩm | Chỉnh sửa thông tin món |
| --- | --- |
| ![Danh sách sản phẩm](screenshots/current/admin-products.png) | ![Chỉnh sửa thông tin món](screenshots/current/edit-product.png) |

| Phân loại món | Sắp xếp bàn theo tầng |
| --- | --- |
| ![Phân loại món](screenshots/current/admin-categories.png) | ![Sắp xếp bàn theo tầng](screenshots/current/admin-tables.png) |

| Quản lý mã giảm giá | Chương trình khuyến mãi |
| --- | --- |
| ![Quản lý mã giảm giá](screenshots/current/admin-coupons.png) | ![Chương trình khuyến mãi](screenshots/current/promotions.png) |

| Tài khoản nhân viên | Phương thức thanh toán |
| --- | --- |
| ![Tài khoản nhân viên](screenshots/current/admin-users.png) | ![Phương thức thanh toán](screenshots/current/admin-payment-methods.png) |

</details>

<details>
<summary><strong>Thu ngân trên điện thoại · khung nhìn 390 × 844</strong></summary>

| Duyệt thực đơn | Hai ly trà đào với ghi chú riêng |
| --- | --- |
| ![Duyệt thực đơn](screenshots/current/mobile-menu.png) | ![Hai ly trà đào với ghi chú riêng](screenshots/current/mobile-cart.png) |

</details>

## Trợ lý AI

Ứng dụng có hai trợ lý. **Trợ lý quản trị** hỗ trợ tra cứu, phân tích và lập biểu mẫu thay đổi dữ liệu. **Trợ lý gọi món** hỗ trợ tư vấn và chuẩn bị giỏ hàng cho thu ngân.

<details>
<summary><strong>Trợ lý gọi món tại quầy</strong></summary>

| Gợi ý trà trái cây dưới 50.000 đồng | Tách hai ly theo yêu cầu về lượng đá |
| --- | --- |
| ![Gợi ý trà trái cây dưới 50.000 đồng](screenshots/current/pos-ai-advice.png) | ![Tách hai ly theo yêu cầu về lượng đá](screenshots/current/pos-ai-draft.png) |

</details>

<details>
<summary><strong>Trợ lý quản trị · cấu hình và phân tích</strong></summary>

| Cài đặt nhà cung cấp và ngân sách | Biểu đồ doanh thu 7 ngày |
| --- | --- |
| ![Cài đặt nhà cung cấp và ngân sách](screenshots/current/admin-ai-settings.png) | ![Biểu đồ doanh thu 7 ngày](screenshots/current/ai-chart.png) |

| Đề xuất tăng doanh thu | Cảnh báo phiếu bếp chờ lâu |
| --- | --- |
| ![Đề xuất tăng doanh thu](screenshots/current/ai-advice.png) | ![Cảnh báo phiếu bếp chờ lâu](screenshots/current/ai-alerts.png) |

| Tìm mã giảm giá cho đơn 180.000 đồng | Tính tổng đơn từ tệp CSV |
| --- | --- |
| ![Tìm mã giảm giá cho đơn 180.000 đồng](screenshots/current/ai-best.png) | ![Tính tổng đơn từ tệp CSV](screenshots/current/ai-file.png) |

</details>

<details>
<summary><strong>Trợ lý quản trị · xem lại thay đổi trước khi xác nhận</strong></summary>

| Thêm món Trà mận | Đổi giá cà phê sữa đá |
| --- | --- |
| ![Thêm món Trà mận](screenshots/current/ai-product.png) | ![Đổi giá cà phê sữa đá](screenshots/current/ai-price.png) |

| Ngừng bán Espresso | Thêm nhân viên |
| --- | --- |
| ![Ngừng bán Espresso](screenshots/current/ai-stop.png) | ![Thêm nhân viên](screenshots/current/ai-staff.png) |

| Tạo mã HE2026 giảm 15% | Tắt mã WELCOME20 |
| --- | --- |
| ![Tạo mã HE2026 giảm 15%](screenshots/current/ai-coupon.png) | ![Tắt mã WELCOME20](screenshots/current/ai-toggle.png) |

| Thêm tầng Sân vườn | Thêm bàn T9 cho bốn khách |
| --- | --- |
| ![Thêm tầng Sân vườn](screenshots/current/ai-floor.png) | ![Thêm bàn T9 cho bốn khách](screenshots/current/ai-table.png) |

</details>

### Bật HHTech

1. Đăng nhập bằng tài khoản quản trị và mở [Cài đặt AI](http://localhost:18783/backend/ai-settings?provider=hhtech).
2. Chọn **HHTech**, nhập khóa API vào ô dành riêng cho khóa, đặt ngân sách tháng và chọn các tính năng cần bật.
3. Nhấn **Kiểm tra và bật** khi thiết lập lần đầu. Với khóa đã lưu, dùng **Kiểm tra kết nối** để thử lại.

Bộ kết nối HHTech hiện gửi yêu cầu với mã mô hình `claude-opus-5-5`. Dự án cũng có bộ kết nối OpenAI, Gemini, DeepSeek và MiraiAPI. Lượt kiểm tra kết nối có thể tốn phí. Ngân sách trong ứng dụng được tính theo chi phí ước tính. Xem [hướng dẫn cấu hình, lưu khóa và tính chi phí](AI.md).

### Câu hỏi và thao tác mẫu

| Mở ở đâu | Thử nhập | Kết quả cần kiểm tra |
| --- | --- | --- |
| Quản trị → Trợ lý AI | “Biểu đồ doanh thu 7 ngày qua” | Số liệu theo ngày từ các đơn đã thanh toán. |
| Quản trị → Trợ lý AI | “Phân tích doanh thu hôm nay và cho tôi hai đề xuất” | Báo cáo của quán kèm gợi ý hành động. |
| Quản trị → Trợ lý AI | “Đơn 100.000 đồng nên dùng mã giảm giá nào lợi nhất?” | So sánh các mã đang bật và tính số tiền còn lại. |
| Quản trị → Trợ lý AI | “Thêm món trà mận giá 32k” | Biểu mẫu để kiểm tra tên, danh mục, giá và thuế trước khi lưu. |
| Quản trị → Trợ lý AI | “Có phiếu pha chế nào chờ lâu không?” | Cảnh báo vận hành theo dữ liệu hiện tại. |
| Thu ngân → Tạo đơn → Trợ lý gọi món | “Gợi ý đồ uống vị trái cây dưới 50k” | Các lựa chọn phù hợp với thực đơn của quán. |
| Trợ lý gọi món | “Cho tôi hai ly trà đào cam sả, một ly ít đá, một ly không đá” | Hai dòng có ghi chú riêng để xem lại trước khi áp dụng vào giỏ. |

- **Thao tác quản trị** gồm thêm món, đổi giá, ngừng bán, tạo hoặc bật/tắt mã giảm giá, thêm nhân viên, tầng và bàn. Kiểm tra biểu mẫu rồi chọn xác nhận hoặc hủy. Nhập mật khẩu nhân viên trong biểu mẫu.
- **Tệp đính kèm** hỗ trợ PNG, JPG, XLSX, CSV và TXT, tối đa 3 MB mỗi tệp. Nội dung văn bản sau khi trích xuất có giới hạn 24.000 ký tự.
- **Gọi món** hỗ trợ gõ tiếng Việt và nhập giọng nói trên trình duyệt có nhận dạng giọng nói. Micro cần quyền truy cập và môi trường HTTPS hoặc localhost. Thu ngân quyết định khi nào áp dụng giỏ nháp, gửi bếp và thanh toán.
- **Xử lý tại máy** áp dụng cho nhiều truy vấn báo cáo và lệnh gọi món đơn giản. Khi cần mô hình trực tuyến, ứng dụng có thể gửi câu hỏi, lịch sử gần đây, dữ liệu liên quan hoặc tệp đính kèm cho nhà cung cấp.

## Phát triển

Frontend dùng React 19, Vite, Tailwind CSS, Zustand và phông Be Vietnam Pro. Backend dùng Node.js, Express 5, Prisma và PostgreSQL. Socket.IO đồng bộ trạng thái giữa quầy và bếp.

| Thành phần | Vị trí |
| --- | --- |
| Bộ cài Windows | [setup.bat](setup.bat) và [scripts/setup.ps1](scripts/setup.ps1) |
| Giao diện quản trị, thu ngân và bếp | [frontend/src/pages](frontend/src/pages) |
| Trợ lý quản trị và gọi món | [components/ai](frontend/src/components/ai) và [VoiceOrder.jsx](frontend/src/components/pos/VoiceOrder.jsx) |
| Máy chủ và các tuyến API | [backend/server.js](backend/server.js) và [backend/src/routes](backend/src/routes) |
| Xử lý AI, báo cáo, mã giảm giá và nhà cung cấp | [backend/src/ai](backend/src/ai) |
| Cấu trúc dữ liệu và lịch sử thay đổi | [schema.prisma](backend/prisma/schema.prisma) và [migrations](backend/prisma/migrations) |
| Dữ liệu mẫu | [backend/prisma/seed.js](backend/prisma/seed.js) |
| Ảnh thực đơn và nguồn tham khảo | [product-photos](frontend/public/product-photos) và [SOURCES.md](frontend/public/product-photos/SOURCES.md) |

### Dữ liệu và cấu hình

Bộ cài Windows dùng PostgreSQL 16 trong container Docker `odoo-cafe-pos-demo`, cơ sở dữ liệu `cafe_pos` tại `127.0.0.1:18785`. Có thể dùng DBeaver hoặc pgAdmin để xem các bảng `Product`, `ProductCategory`, `ProductPhoto`, `Order` và `OrderLine`.

Bộ cài chạy `prisma migrate deploy` và `node prisma/seed.js --setup`. Khi quán mẫu đã có người dùng, chế độ này đồng bộ danh mục và món mẫu còn thiếu. Lệnh `npm run seed` trong backend chạy lại kịch bản tạo dữ liệu mẫu, bao gồm việc xóa và tạo lại một số đơn mẫu.

Nếu chạy thủ công, dùng Node.js 22.12 trở lên, npm và PostgreSQL. Tạo các tệp cấu hình trên máy trước khi khởi động hai dịch vụ.

| Tệp | Biến cần thiết |
| --- | --- |
| `backend/.env` | `DATABASE_URL` trỏ tới PostgreSQL, hai giá trị bí mật riêng cho `JWT_SECRET` và `JWT_REFRESH_SECRET`, `PORT=18784`, `FRONTEND_URL=http://localhost:18783` |
| `frontend/.env.local` | `VITE_API_URL=http://localhost:18784/api` để cả HTTP và Socket.IO cùng kết nối máy chủ cục bộ |
| `backend/.env` khi gửi hóa đơn | `EMAIL_USER` và `EMAIL_PASS` cho Gmail SMTP |
| Biến môi trường máy chủ khi chạy AI ở production | `AI_MASTER_KEY` gồm 64 ký tự hex để mã hóa và giải mã khóa của từng cơ sở |

Ở môi trường phát triển, backend có thể tạo `backend/.env.ai.local` khi lưu khóa AI lần đầu. Sao lưu khóa mã hóa riêng cùng với bản sao cơ sở dữ liệu. Giữ các tệp chứa khóa, mật khẩu và chuỗi kết nối ngoài Git.

**Cửa sổ lệnh thứ nhất** — chạy từ thư mục gốc để khởi động backend.

```powershell
cd backend
npm ci
npx prisma generate
npx prisma migrate deploy
# Chỉ chạy dòng này khi muốn dùng dữ liệu mẫu
node prisma/seed.js --setup
npm start
```

**Cửa sổ lệnh thứ hai** — chạy từ thư mục gốc để khởi động frontend.

```powershell
cd frontend
npm ci
npm run dev -- --host localhost --port 18783 --strictPort
```

API sẵn sàng khi [đường dẫn kiểm tra](http://localhost:18784/api/health) trả về `{"status":"ok"}`. Nếu chạy bằng bộ cài, xem `setup-server-error.log` trong thư mục `backend` hoặc `frontend` khi dịch vụ tương ứng gặp lỗi.

## Kiểm thử

Chạy từ thư mục gốc sau khi cài các gói phụ thuộc.

```powershell
npm --prefix frontend run lint -- --max-warnings 0
npm --prefix frontend run build
node --test backend/src/ai/*.test.js frontend/src/components/pos/VoiceOrder.test.js
```

Để kiểm tra thêm luồng HTTP với PostgreSQL, cấu hình `DATABASE_URL` cho backend tới máy `127.0.0.1` đã chạy migration. Bài kiểm thử dùng nhà cung cấp AI giả lập và hoàn tác giao dịch sau khi chạy.

```powershell
cd backend
$env:AI_TEST_DB = '1'
node --test src/ai/assistant.test.js
Remove-Item Env:AI_TEST_DB
```

Để kiểm tra kết nối thật, dùng nút **Kiểm tra kết nối** trên trang cài đặt AI và thử một câu tư vấn trong giao diện.

---

POSCOFFEE được phát triển từ [Odoo-Cafe-POS của DEXTERPIRO](https://github.com/DEXTERPIRO/Odoo-Cafe-POS).
