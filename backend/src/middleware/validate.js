'use strict';

/* ─────────────────────────────────────────────────────────
   PRIMITIVE VALIDATORS
   Each returns null (ok) or an error string.
───────────────────────────────────────────────────────── */
const required = (v) =>
  v === undefined || v === null || v === '' ? 'Trường này là bắt buộc' : null;

const minLength = (n) => (v) =>
  typeof v === 'string' && v.length < n ? `Tối thiểu ${n} ký tự` : null;

const maxLength = (n) => (v) =>
  typeof v === 'string' && v.length > n ? `Tối đa ${n} ký tự` : null;

const isEmail = (v) =>
  typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)
    ? null
    : 'Địa chỉ email không hợp lệ';

const isPositive = (v) =>
  Number(v) > 0 ? null : 'Phải lớn hơn 0';

const isNonNegative = (v) =>
  Number(v) >= 0 ? null : 'Phải từ 0 trở lên';

const isEnum = (...vals) => (v) =>
  vals.includes(v) ? null : `Chọn một trong các giá trị sau: ${vals.join(', ')}`;

const isUUID = (v) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)
    ? null
    : 'Định dạng mã định danh không hợp lệ';

/* ─────────────────────────────────────────────────────────
   VALIDATE MIDDLEWARE FACTORY
   Usage:
     validate({ name: [required], price: [required, isPositive] })
───────────────────────────────────────────────────────── */
function validate(rules) {
  return (req, res, next) => {
    const errors = {};
    for (const [field, checks] of Object.entries(rules)) {
      const value = req.body[field];
      for (const check of checks) {
        const error = check(value);
        if (error) { errors[field] = error; break; }
      }
    }
    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ error: 'Thông tin nhập vào chưa hợp lệ', errors });
    }
    next();
  };
}

/* ─────────────────────────────────────────────────────────
   UUID PARAM GUARD
   Usage: router.use('/:id', validateUUIDParam('id'), handler)
───────────────────────────────────────────────────────── */
function validateUUIDParam(paramName = 'id') {
  return (req, res, next) => {
    const val = req.params[paramName];
    if (!val || isUUID(val)) {
      return res.status(400).json({ error: `Tham số ${paramName} không hợp lệ` });
    }
    next();
  };
}

module.exports = {
  validate,
  validateUUIDParam,
  /* export primitives so routes can compose their own rules */
  rules: { required, minLength, maxLength, isEmail, isPositive, isNonNegative, isEnum, isUUID },
};
