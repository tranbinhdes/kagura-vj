# Chính sách Bảo mật (Security Policy) — KAGURA VJ

## Phiên bản được hỗ trợ (Supported Versions)

| Phiên bản | Trạng thái hỗ trợ |
|---|---|
| `2.5.x` | ✅ Đang được hỗ trợ & cập nhật bảo mật |
| `< 2.5.0` | ❌ Không còn hỗ trợ — vui lòng nâng cấp lên bản mới nhất |

## Nguyên tắc An toàn & Quyền riêng tư
- **100% Cục bộ (Offline-first)**: KAGURA VJ xử lý âm thanh và dựng đồ họa hoàn toàn trên máy người dùng, **không thu thập dữ liệu cá nhân** và không gửi âm thanh/hình ảnh ra máy chủ bên ngoài.
- **Tự động kiểm tra bản mới an toàn**: Chỉ gọi đọc (`GET`) duy nhất API công khai `https://api.github.com/repos/tranbinhdes/kagura-vj/releases/latest` và chỉ mở URL thuộc kho chính thức `https://github.com/tranbinhdes/kagura-vj`.
- **Bộ gỡ cài đặt an toàn theo Manifest**: Chỉ xóa các tệp thuộc KAGURA VJ, không bao giờ xóa dữ liệu cá nhân hay thư mục hệ thống.

## Báo cáo lỗ hổng bảo mật (Reporting a Vulnerability)

Nếu bạn phát hiện lỗ hổng bảo mật trong KAGURA VJ:

1. **Vui lòng KHÔNG mở Issue công khai** để tránh bị khai thác trước khi có bản vá.
2. Sử dụng tính năng **Private Vulnerability Reporting** ngay trên GitHub tại:
   👉 https://github.com/tranbinhdes/kagura-vj/security/advisories/new
3. Cung cấp phiên bản KAGURA VJ, hệ điều hành và các bước tái hiện chi tiết.

Mình sẽ phản hồi trong vòng **48 giờ** và phát hành bản vá sớm nhất qua [GitHub Releases](https://github.com/tranbinhdes/kagura-vj/releases).
