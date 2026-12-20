# Cấu hình triển khai bằng Render

Các tệp Blueprint `render.yaml` và `backend/render.yaml` thiết lập API và kiểm tra cơ sở dữ liệu qua `/api/ready`. Khi sử dụng frontend trên Vercel, đặt `VITE_API_URL` thành địa chỉ HTTPS đầy đủ của API, gồm hậu tố `/api`, rồi build lại frontend.

Trong trang Environment của dịch vụ Render, cấu hình riêng các biến sau trước khi triển khai phiên bản mới.

| Biến | Giá trị |
| --- | --- |
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL |
| `FRONTEND_URL` | Origin HTTPS của frontend, ví dụ `https://pos.example.com` |
| `JWT_SECRET` | 64 ký tự hex ngẫu nhiên để ký phiên truy cập |
| `JWT_REFRESH_SECRET` | 64 ký tự hex ngẫu nhiên khác để ký phiên gia hạn |
| `AI_MASTER_KEY` | 64 ký tự hex để bảo vệ khóa API AI, giữ khóa hiện tại nếu đã cấu hình AI |
| `ADMIN_SETUP_TOKEN` | 64 ký tự hex ngẫu nhiên riêng cho đăng ký cơ sở đầu tiên |
| `ALLOW_SIGNUP` | `first` chỉ cho đăng ký cơ sở đầu tiên khi có mã thiết lập, `closed` đóng đăng ký, `open` mở đăng ký |
| `POS_STARTER_CATALOG` | `1` để khởi tạo thực đơn và BOM khi đăng ký cơ sở |
| `AUTH_COOKIE_SAMESITE` | `none` khi frontend và API nằm trên hai site khác nhau, `lax` cho cùng site |

Chạy lệnh sau riêng cho từng bí mật mới, lưu tại trang Environment của dịch vụ.

```sh
node -p "require('node:crypto').randomBytes(32).toString('hex')"
```

Render tự sinh khóa dạng base64 khi dùng `generateValue`. Phiên bản này yêu cầu dạng hex nên Blueprint dùng `sync: false`. Với dịch vụ Render đang tồn tại, các biến này cần được cập nhật thủ công. Thay JWT secret sẽ hết hiệu lực phiên đăng nhập hiện có và người dùng cần đăng nhập lại. Giữ lại `AI_MASTER_KEY` cũ để đọc khóa AI đã mã hóa, đồng thời sao lưu riêng khóa này trước khi đổi cấu hình.

Cơ sở đầu tiên có thể đăng ký bằng mã `ADMIN_SETUP_TOKEN` trong giao diện. Cơ sở đã đăng ký tiếp tục đăng nhập bằng tài khoản hiện tại. Bảo quản mã thiết lập ở nơi riêng, chỉ trao cho người được phép tạo cơ sở.

Tài liệu cấu hình biến môi trường và Blueprint của Render tại [Environment variables and secrets](https://render.com/docs/configure-environment-variables) và [Blueprint YAML Reference](https://render.com/docs/blueprint-spec).
