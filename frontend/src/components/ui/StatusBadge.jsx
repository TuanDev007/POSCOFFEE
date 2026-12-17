const STATUS_MAP = {
  /* Order statuses */
  DRAFT:            { label: 'Bản nháp',       cls: 'bg-gray-700 text-gray-300' },
  SENT_TO_KITCHEN:  { label: 'Đã gửi pha chế',  cls: 'bg-blue-500/20 text-blue-400 border border-blue-500/30' },
  READY:            { label: 'Đã sẵn sàng', cls: 'bg-violet-500/20 text-violet-400 border border-violet-500/30' },
  PAID:             { label: 'Đã thanh toán',        cls: 'bg-green-500/20 text-green-400 border border-green-500/30' },
  CANCELLED:        { label: 'Đã hủy',   cls: 'bg-red-500/20 text-red-400 border border-red-500/30' },

  /* Session statuses */
  OPEN:             { label: 'Đang mở',        cls: 'bg-green-500/20 text-green-400 border border-green-500/30' },
  CLOSED:           { label: 'Đã đóng',      cls: 'bg-gray-700 text-gray-400' },

  /* KDS stages */
  TO_COOK:          { label: 'Chờ chế biến',     cls: 'bg-red-500/20 text-red-400 border border-red-500/30' },
  PREPARING:        { label: 'Đang chế biến',   cls: 'bg-amber-500/20 text-amber-400 border border-amber-500/30' },
  COMPLETED:        { label: 'Đã hoàn tất',   cls: 'bg-green-500/20 text-green-400 border border-green-500/30' },

  /* User / generic */
  ACTIVE:           { label: 'Đang hoạt động',      cls: 'bg-green-500/20 text-green-400 border border-green-500/30' },
  ARCHIVED:         { label: 'Đã lưu trữ',    cls: 'bg-gray-700 text-gray-500' },
  ENABLED:          { label: 'Đã bật',     cls: 'bg-green-500/20 text-green-400 border border-green-500/30' },
  DISABLED:         { label: 'Đã tắt',    cls: 'bg-gray-700 text-gray-500' },
};

export default function StatusBadge({ status, className = '' }) {
  const key = (status || '').toString().toUpperCase().replace(/\s+/g, '_');
  const meta = STATUS_MAP[key] || { label: status || '—', cls: 'bg-gray-700 text-gray-400' };

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${meta.cls} ${className}`}>
      {meta.label}
    </span>
  );
}
