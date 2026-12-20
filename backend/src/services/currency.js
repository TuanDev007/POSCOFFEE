const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });

const formatVND = (amount) => vnd.format(Number(amount));
const isVND = (amount) => (typeof amount === 'number' || typeof amount === 'string' && amount.trim() !== '')
  && Number.isSafeInteger(Number(amount)) && Number(amount) >= 0;

module.exports = { formatVND, isVND };
