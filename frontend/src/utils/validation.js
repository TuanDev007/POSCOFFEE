export function localizeValidation(event) {
  const field = event.target;
  if (!field.validity || field.validity.customError) return;
  const validity = field.validity;
  let message = 'Vui lòng kiểm tra lại giá trị đã nhập.';
  if (validity.valueMissing) message = 'Vui lòng điền thông tin bắt buộc.';
  else if (validity.typeMismatch && field.type === 'email') message = 'Vui lòng nhập địa chỉ email hợp lệ.';
  else if (validity.rangeUnderflow) message = `Giá trị nhỏ nhất là ${field.min}.`;
  else if (validity.rangeOverflow) message = `Giá trị lớn nhất là ${field.max}.`;
  else if (validity.tooShort) message = `Vui lòng nhập ít nhất ${field.minLength} ký tự.`;
  else if (validity.badInput || validity.stepMismatch) message = 'Vui lòng nhập số hợp lệ.';
  field.setCustomValidity(message);
  // Release the temporary message after the browser displays it, including for fields updated by React.
  setTimeout(() => field.setCustomValidity(''), 0);
}
