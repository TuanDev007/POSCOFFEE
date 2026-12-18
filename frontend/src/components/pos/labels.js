export const printFontStylesheet = new URL(`${import.meta.env.BASE_URL}fonts/be-vietnam-pro/font.css`, window.location.origin).href;

const paymentNames = { CASH: 'Tiền mặt', CARD: 'Thẻ', UPI: 'UPI', SPLIT: 'Chia hóa đơn' };
const roleNames = { ADMIN: 'Quản trị viên', EMPLOYEE: 'Nhân viên', WAITER: 'Phục vụ' };

export const paymentLabel = (method) => paymentNames[method] ?? '—';
export const roleLabel = (role) => roleNames[role] ?? '—';

export function durationLabel(duration) {
  return duration?.replace(/(\d+)h\s*/g, '$1 giờ ').replace(/(\d+)m\b/g, '$1 phút').trim() || '—';
}

export function paymentReferenceLabel(reference) {
  return ['Split Billing', 'Split Payments'].includes(reference)
    ? 'Chia hóa đơn'
    : reference?.replace(/^Cash Change: /, 'Tiền thừa: ');
}
