# POSCOFFEE · Quản lý quán cà phê

POSCOFFEE kết nối thu ngân, phục vụ, quầy pha chế và quản trị. Bạn có thể nhận đơn tại bàn, theo dõi tiến độ pha chế, thu tiền và đối chiếu lượng nguyên liệu đã dùng với doanh thu của từng món.

**Dùng thử trên Windows** · Chạy `setup.bat`, đăng ký cơ sở mới và mở ca bán hàng. Quán mới có sẵn **32 món, 53 nguyên liệu và 32 công thức BOM**. Bạn có thể thử bán hàng trước khi cấu hình AI.

[Chạy trên Windows](#chạy-trên-windows) · [Thử một đơn hàng](#thử-một-đơn-hàng) · [Kho và BOM](#kho-và-bom) · [Trợ lý AI](#trợ-lý-ai) · [Giao diện](#giao-diện) · [Phát triển](#phát-triển) · [Kiểm thử](#kiểm-thử)

![Quầy thu ngân với thực đơn, giỏ hàng và ưu đãi theo món](screenshots/current/cart.png)

## Chạy trên VPS

Xem [cài đặt Ubuntu, chuyển dữ liệu từ Windows và phục hồi](deploy/README.md). Bản cài mới tạo danh mục khi chủ quán đăng ký lần đầu. Dữ liệu quán và khóa AI ở máy Windows được lưu riêng.

## Chạy trên Windows

Tải dự án bằng **Code → Download ZIP** trên GitHub rồi giải nén, hoặc dùng PowerShell nếu máy đã có Git.

```powershell
git clone https://github.com/TuanDev007/POSCOFFEE.git
cd POSCOFFEE
.\setup.bat
```

Nếu tải ZIP, nhấp đúp **setup.bat** trong thư mục vừa giải nén. Trình duyệt sẽ mở phần giới thiệu SmartCoffee khi các dịch vụ đã sẵn sàng.

Bộ cài kiểm tra Node.js, npm và Docker Desktop, dùng lại phiên bản phù hợp và gọi WinGet để cài phần mềm còn thiếu. Lần đầu cần kết nối Internet. Nếu Windows yêu cầu khởi động lại để bật WSL 2, hãy khởi động lại rồi đăng nhập để bộ cài tiếp tục.

### Cửa sổ điều khiển và sao lưu

Nhấp đúp **setup.bat** để khởi động tự động. Chạy `setup.bat menu` để mở cửa sổ điều khiển và tự chọn thao tác, hoặc `setup.bat console` để khởi động bằng dòng lệnh. Bộ cài tự tạo và cập nhật ứng dụng điều khiển trong `.local-pos/runtime/` khi cần.

- **Khởi động và mở** kiểm tra dịch vụ, khởi động lại API khi mã backend thay đổi và mở trang giới thiệu. Nếu có migration mới, bộ cài sao lưu PostgreSQL và kiểm tra bản sao trước khi cập nhật.
- **Dừng dự án** dừng hai máy chủ web của thư mục này và PostgreSQL của POS. Docker Desktop vẫn chạy. Đóng cửa sổ điều khiển không dừng POS.
- **Sao lưu** tạo file `.dump` trong `.local-pos/backups`. Nếu PostgreSQL đang dừng, thao tác này khởi động lại PostgreSQL. Bản sao có dữ liệu riêng của quán. Cất giữ an toàn và lưu riêng `backend/.env.ai.local` hoặc khóa AI_MASTER_KEY để đọc được cấu hình AI khi phục hồi. Bản sao không tự xoá.

Dữ liệu PostgreSQL nằm trong volume Docker `poscoffee-pg16-data`. Lần đầu chuyển từ volume ngẫu nhiên, bộ cài dừng API, sao lưu, sao chép khi PostgreSQL đã dừng và đối chiếu nội dung. Container cũ có hậu tố `-before-...` được giữ ở trạng thái dừng. Nếu có file `.local-pos/volume-switch.pending`, kiểm tra hai bản dữ liệu trước khi tiếp tục. Tránh xóa volume hoặc chạy hai bản POS trên cùng cổng. Thông tin kết nối dự phòng trong `.local-pos/postgres.dpapi` gắn với tài khoản Windows hiện tại.

### Đóng gói cho máy Windows khác

Chạy `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/package-setup.ps1`. File `.local-pos/packages/POSCOFFEE-Installer.exe` chứa mã nguồn và tài nguyên, bỏ qua file môi trường, dữ liệu quán và bản sao lưu. Chọn thư mục cha để tạo thư mục mới `POSCOFFEE`. Cần Internet để tải phần mềm và thư viện còn thiếu. Máy mới cần đăng ký tài khoản và cấu hình AI riêng.

### Tài khoản của quán

- **Quán đã có dữ liệu** — chọn Đăng nhập hệ thống và dùng tài khoản hiện tại. Đăng ký mới sẽ tạo một cơ sở khác.
- **Cài mới** — chạy `setup.bat`, chọn Đăng ký và tự tạo tài khoản quản trị. Mỗi cơ sở mới nhận 7 nhóm, 32 món (31 đang bán), giá bán, 53 nguyên liệu với đơn giá và tồn đầu kỳ, cùng 32 công thức BOM. Thêm nhân viên và bàn theo nhu cầu. Kiểm kê lại tồn đầu kỳ trước khi kinh doanh.
- **Dữ liệu khởi tạo** — `backend/src/services/starterCatalog.json` là bản chụp cố định. Mỗi quán có mã định danh và lô riêng. Tồn đầu kỳ không tạo phiếu mua, đơn hàng hay công nợ. Không có tài khoản dùng chung hoặc khóa AI. Chạy lại bộ cài hay đăng nhập không nạp lại danh mục. Khi chạy backend thủ công, bật `POS_STARTER_CATALOG=1` để có cùng hành vi khi đăng ký.
- **Dùng thử** — dùng database riêng với thông tin đăng nhập riêng. Không dùng chung chuỗi kết nối hoặc khóa AI với quán đang vận hành.

| Màn hình | Địa chỉ sau khi chạy bộ cài |
| --- | --- |
| Intro SmartCoffee | [localhost:18783](http://localhost:18783/) |
| Trang chủ | [Landing page](http://localhost:18783/landing/index.html) |
| Đăng ký cơ sở | [localhost:18783/signup](http://localhost:18783/signup) |
| Đăng nhập | [localhost:18783/login](http://localhost:18783/login) |
| Thu ngân | [localhost:18783/pos](http://localhost:18783/pos) |
| Phục vụ | [localhost:18783/service](http://localhost:18783/service) |
| Màn hình pha chế | [localhost:18783/kitchen](http://localhost:18783/kitchen) |
| Quản trị | [localhost:18783/backend](http://localhost:18783/backend) |
| Kho nguyên vật liệu | [localhost:18783/backend/inventory](http://localhost:18783/backend/inventory) |
| Cài đặt AI | [localhost:18783/backend/ai-settings](http://localhost:18783/backend/ai-settings) |
| Kiểm tra API | [localhost:18784/api/health](http://localhost:18784/api/health) |

## Thử một đơn hàng

1. Trong **Quản trị → Người dùng**, tạo tài khoản thu ngân. Đăng nhập bằng tài khoản đó. Mở ca nếu quán chưa có ca đang hoạt động.
2. Mở **Màn hình pha chế** trong tab thứ hai của cùng trình duyệt để theo dõi phiếu.
3. Tại quầy, chọn bàn trên sơ đồ hoặc chọn **Mang đi / tại quầy**. Thêm hai ly cà phê sữa đá với hai ghi chú khác nhau.
4. Gửi đơn đến quầy pha chế. Trong tab pha chế, cập nhật trạng thái pha chế và đánh dấu món đã xong. Quay lại quầy để xem trạng thái đơn.
5. Áp dụng mã giảm giá nếu có, chọn thanh toán bằng tiền mặt hoặc thẻ, hoặc chia hóa đơn. Kiểm tra tổng tiền và hóa đơn trước khi tạo đơn tiếp theo.
6. Đăng nhập bằng tài khoản quản trị để xem **Báo cáo**. Có thể dùng cửa sổ riêng tư để giữ phiên thu ngân ở cửa sổ ban đầu.

Các đơn đã thanh toán được ghi vào PostgreSQL và tính vào báo cáo của cơ sở. Khi thử trên dữ liệu thật, hãy kiểm tra đúng cơ sở trước khi xác nhận.

### Chức năng theo khu vực

| Khu vực | Công việc |
| --- | --- |
| Thu ngân | Mở và đóng ca, chọn tầng và bàn, tìm món, lưu đơn nháp, gắn khách hàng, xem gợi ý gọi thêm món và quản lý đơn. |
| Thanh toán | Tính thuế theo món, áp dụng ưu đãi và mã giảm giá, chia đều hoặc chia theo món, in hóa đơn và gửi qua email khi đã cấu hình SMTP. |
| Phục vụ | Nhận đơn tại bàn, theo dõi món đã xong, nhận phiếu và xác nhận đã giao món. |
| Pha chế | Nhận phiếu qua Socket.IO, xem ghi chú, lọc món và cập nhật tiến độ từng món hoặc cả phiếu. |
| Quản trị | Tìm và sửa sản phẩm, thay ảnh, quản lý danh mục, nhân viên, tầng, bàn, mã giảm giá, chương trình khuyến mãi và phương thức thanh toán. |
| Báo cáo | Lọc theo kỳ và nhân viên, xem doanh thu và món bán chạy, xuất CSV hoặc Excel, in hoặc lưu PDF qua trình duyệt. |

## Kho và BOM

Mở **Quản trị → Kho nguyên vật liệu**. Công thức BOM quy định lượng nguyên liệu cần cho một phần. Ví dụ, một ly Americano đá dùng 20 g cà phê hạt, 140 ml nước và 150 g đá. Giá vốn nguyên liệu được tính từ định lượng và đơn giá trong kho.

| Bạn muốn làm gì? | Mở mục |
| --- | --- |
| Xem tồn kho, cảnh báo thiếu hàng và các lô nguyên liệu | **Tổng quan**, **Nguyên liệu** |
| Sửa định lượng, xem phiên bản cũ hoặc số phần có thể làm | **Công thức BOM** |
| Kiểm tra phiếu nhập, xuất, hao hụt và chênh lệch kiểm kê | **Sổ kho**, **Đối chiếu** |
| Quản lý nguồn hàng, hóa đơn mua và công nợ | **Nhà cung cấp**, **Hóa đơn** |
| Xem nhu cầu 7 ngày tới và soạn phiếu nhập | **Dự báo** |
| Phân tích chi phí, thử báo giá và định giá theo từng kênh bán | **Giá vốn**, **BOM** |
| Xem doanh thu, giá vốn và lãi theo kỳ, từng món hoặc từng đơn | **Báo cáo** |

Trong **BOM → Rà soát giá vốn**, bạn có thể thử đơn giá và khẩu phần. **BOM → Định giá bán** so sánh bán tại quán, mang đi và giao qua nền tảng ở các mức biên lãi 15%, 20% và 25%. Kiểm tra các giả định chi phí trước khi duyệt giá. Lịch sử đổi giá cho phép lập bản duyệt khôi phục.

### Đọc báo cáo kho

- **Quán vừa đăng ký** có tồn đầu kỳ. Doanh thu, phiếu nhập và xuất vẫn bằng 0 cho đến khi có giao dịch. Chọn một kỳ có đơn đã thanh toán để xem bảng lãi theo món.
- **Giá vốn thực tế** lấy từ lần xuất kho đã ghi nhận. Với đơn cũ thiếu dữ liệu này, hệ thống dùng công thức và đơn giá hiện hành để **ước tính**. Kết quả có thể thay đổi khi sửa BOM và không làm giảm tồn kho.
- **Lãi gộp** bằng doanh thu sau giảm giá, trước thuế trừ giá vốn nguyên liệu. Lãi sau bao bì, hao hụt và chi phí vận hành là số mô phỏng. Món thiếu giá vốn được đánh dấu riêng.
- Chọn kỳ để so sánh với kỳ trước, xuất Excel hoặc dùng hộp thoại in để lưu PDF. Khi mở màn hình kho, dữ liệu tự làm mới mỗi phút.

Xem [hướng dẫn kho](docs/KHO-BOM.md) và [danh mục khởi tạo](backend/src/services/starterCatalog.json).

## Giao diện

Ảnh minh họa có thể dùng bảng giá và dữ liệu từ phiên bản trước.

Các ảnh chụp dùng dữ liệu của quán mẫu. Mở từng nhóm và nhấn vào ảnh để xem ở kích thước gốc.

<details>
<summary><strong>Tài khoản và quầy thu ngân</strong></summary>

![Đăng ký cơ sở mới](screenshots/current/signup.png)

| Bắt đầu nhận đơn | Chọn bàn theo tầng |
| --- | --- |
| ![Bắt đầu nhận đơn](screenshots/current/welcome.png) | ![Chọn bàn theo tầng](screenshots/current/floor.png) |

| Chọn món theo danh mục | Tra cứu khách hàng |
| --- | --- |
| ![Chọn món theo danh mục](screenshots/current/menu.png) | ![Tra cứu khách hàng](screenshots/current/customers.png) |

| Theo dõi đơn hàng | Phiếu tại quầy pha chế |
| --- | --- |
| ![Theo dõi đơn hàng](screenshots/current/orders.png) | ![Đơn đã gửi đến quầy pha chế](screenshots/current/kitchen.png) |

</details>

<details>
<summary><strong>Ưu đãi, gửi pha chế và thanh toán</strong></summary>

| Nhập mã WELCOME20 | Xem số tiền được giảm |
| --- | --- |
| ![Nhập mã WELCOME20](screenshots/current/coupon.png) | ![Xem số tiền được giảm](screenshots/current/discount.png) |

| Đơn đã gửi đến quầy pha chế | Chia đều hóa đơn cho hai khách |
| --- | --- |
| ![Đơn đã gửi đến quầy pha chế](screenshots/current/sent.png) | ![Chia đều hóa đơn cho hai khách](screenshots/current/split.png) |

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

![Phương thức thanh toán](screenshots/current/admin-payment-methods.png)

</details>

<details>
<summary><strong>Thu ngân trên điện thoại · khung nhìn 390 × 844</strong></summary>

| Duyệt thực đơn | Hai ly trà đào với ghi chú riêng |
| --- | --- |
| ![Duyệt thực đơn](screenshots/current/mobile-menu.png) | ![Hai ly trà đào với ghi chú riêng](screenshots/current/mobile-cart.png) |

</details>

## Trợ lý AI

**Quản trị** có thể hỏi về doanh thu, kho, dự báo và giá bán, sau đó kiểm tra bản nháp trước khi xác nhận thay đổi. **Thu ngân** và **phục vụ** có thể dùng trợ lý gọi món để soạn giỏ hàng. Màn hình phục vụ còn có trợ lý theo dõi các món chờ giao.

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

| Đề xuất tăng doanh thu | Cảnh báo phiếu pha chế chờ lâu |
| --- | --- |
| ![Đề xuất tăng doanh thu](screenshots/current/ai-advice.png) | ![Cảnh báo phiếu pha chế chờ lâu](screenshots/current/ai-alerts.png) |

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

### Cấu hình nhà cung cấp

1. Đăng nhập bằng tài khoản quản trị và mở [Cài đặt AI](http://localhost:18783/backend/ai-settings).
2. Chọn nhà cung cấp được hỗ trợ, chẳng hạn **DeepSeek**, OpenAI, Gemini, MiraiAPI hoặc HHTech. Nhập khóa API riêng của cơ sở, đặt ngân sách tháng và chọn tính năng cần bật.
3. Nhấn **Kiểm tra và bật** khi thiết lập lần đầu. Với khóa đã lưu, dùng **Kiểm tra kết nối** để thử lại.

Lượt kiểm tra có thể tốn phí. Ngân sách hiển thị dựa trên chi phí ước tính. Xem [hướng dẫn lưu khóa và tính chi phí](docs/AI.md).

### Câu hỏi và thao tác mẫu

| Mở ở đâu | Thử nhập | Kết quả cần kiểm tra |
| --- | --- | --- |
| Quản trị → Trợ lý AI | “So sánh báo cáo kho tháng này với tháng trước” | Số liệu theo kỳ, tách giá vốn đã ghi nhận và ước tính. |
| Quản trị → Trợ lý AI | “Nếu giảm giá Americano đá, cần bán thêm bao nhiêu ly để giữ nguyên lợi nhuận?” | Nhập giá thử và lượng bán cơ sở nếu thiếu lịch sử. |
| Quản trị → Trợ lý AI | “Biểu đồ doanh thu 7 ngày qua” | Số liệu theo ngày từ các đơn đã thanh toán. |
| Quản trị → Trợ lý AI | “Phân tích doanh thu hôm nay và cho tôi hai đề xuất” | Báo cáo của quán kèm gợi ý hành động. |
| Quản trị → Trợ lý AI | “Đơn 100.000 đồng nên dùng mã giảm giá nào lợi nhất?” | So sánh các mã đang bật và tính số tiền còn lại. |
| Quản trị → Trợ lý AI | “Thêm món trà mận giá 32k” | Biểu mẫu để kiểm tra tên, danh mục, giá và thuế trước khi lưu. |
| Quản trị → Trợ lý AI | “Có phiếu pha chế nào chờ lâu không?” | Cảnh báo vận hành theo dữ liệu hiện tại. |
| Thu ngân → Tạo đơn → Trợ lý gọi món | “Gợi ý đồ uống vị trái cây dưới 50k” | Các lựa chọn phù hợp với thực đơn của quán. |
| Trợ lý gọi món | “Cho tôi hai ly trà đào cam sả, một ly ít đá, một ly không đá” | Hai dòng có ghi chú riêng để xem lại trước khi áp dụng vào giỏ. |

- **Thao tác quản trị** gồm thêm món, đổi giá, ngừng bán, tạo hoặc bật/tắt mã giảm giá, thêm nhân viên, tầng và bàn. Kiểm tra biểu mẫu rồi chọn xác nhận hoặc hủy. Nhập mật khẩu nhân viên trong biểu mẫu.
- **Tệp đính kèm** hỗ trợ PNG, JPG, XLSX, CSV và TXT, tối đa 3 MB mỗi tệp. Nội dung văn bản sau khi trích xuất có giới hạn 24.000 ký tự.
- **Gọi món** hỗ trợ gõ tiếng Việt và nhập giọng nói trên trình duyệt có nhận dạng giọng nói. Micro cần quyền truy cập và môi trường HTTPS hoặc localhost. Thu ngân quyết định khi nào áp dụng giỏ nháp, gửi pha chế và thanh toán.
- **Xử lý tại máy** áp dụng cho nhiều truy vấn báo cáo và lệnh gọi món đơn giản. Khi cần mô hình trực tuyến, ứng dụng có thể gửi câu hỏi, lịch sử gần đây, dữ liệu liên quan hoặc tệp đính kèm cho nhà cung cấp.

## Phát triển

Frontend dùng React 19, Vite, Tailwind CSS, Zustand và phông Be Vietnam Pro. Backend dùng Node.js, Express 5, Prisma và PostgreSQL. Socket.IO đồng bộ trạng thái giữa thu ngân, pha chế và phục vụ.

| Thành phần | Vị trí |
| --- | --- |
| Bộ cài Windows | [setup.bat](setup.bat) và [scripts/setup.ps1](scripts/setup.ps1) |
| Giao diện quản trị, thu ngân, phục vụ và pha chế | [frontend/src/views](frontend/src/views) |
| Trợ lý quản trị và gọi món | [components/ai](frontend/src/components/ai) và [VoiceOrder.jsx](frontend/src/components/pos/VoiceOrder.jsx) |
| Máy chủ và các tuyến API | [backend/server.js](backend/server.js) và [backend/src/routes](backend/src/routes) |
| Controllers xử lý yêu cầu và trả kết quả | [backend/src/controllers](backend/src/controllers) |
| Models và kết nối Prisma dùng chung | [backend/src/models](backend/src/models) |
| Nghiệp vụ bán hàng, định giá và kho | [backend/src/services](backend/src/services) · [Hướng dẫn BOM](docs/KHO-BOM.md) |
| Xác thực, phân quyền và kiểm tra đầu vào | [backend/src/middleware](backend/src/middleware) |
| Xử lý AI, báo cáo, mã giảm giá và nhà cung cấp | [backend/src/services/ai](backend/src/services/ai) |
| Cấu trúc dữ liệu và lịch sử thay đổi | [schema.prisma](backend/prisma/schema.prisma) và [migrations](backend/prisma/migrations) |
| Ảnh thực đơn và nguồn tham khảo | [product-photos](frontend/public/product-photos) và [SOURCES.md](frontend/public/product-photos/SOURCES.md) |

### Dữ liệu và cấu hình

Bộ cài Windows dùng PostgreSQL 16 trong container Docker `odoo-cafe-pos-demo`, cơ sở dữ liệu `cafe_pos` tại `127.0.0.1:18785`. Có thể dùng DBeaver hoặc pgAdmin để xem các bảng `Product`, `ProductCategory`, `ProductPhoto`, `Order` và `OrderLine`.

Bộ cài và Render chỉ áp dụng migration bằng `prisma migrate deploy`. Các lần khởi động sau giữ nguyên tài khoản, danh mục, đơn và cấu hình AI của quán.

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
node --test scripts/setup.test.cjs backend/src/services/starterCatalog.test.js backend/src/services/warehouseReport.test.js backend/src/services/priceHistory.test.js
node --test backend/src/services/ai/*.test.js frontend/src/components/pos/VoiceOrder.test.js
```

Để kiểm tra thêm luồng HTTP với PostgreSQL, cấu hình `DATABASE_URL` cho backend tới một database thử nghiệm riêng trên `127.0.0.1` đã chạy migration. Bài kiểm thử dùng nhà cung cấp AI giả lập và hoàn tác giao dịch sau khi chạy.

```powershell
cd backend
$env:AI_TEST_DB = '1'
node --test src/services/ai/assistant.test.js
Remove-Item Env:AI_TEST_DB
```

Để kiểm tra kết nối thật, dùng nút **Kiểm tra kết nối** trên trang cài đặt AI và thử một câu tư vấn trong giao diện.

---

POSCOFFEE được phát triển từ [Odoo-Cafe-POS của DEXTERPIRO](https://github.com/DEXTERPIRO/Odoo-Cafe-POS).
