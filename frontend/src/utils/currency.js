const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });

export const formatVND = (amount) => vnd.format(Number(amount ?? 0));
