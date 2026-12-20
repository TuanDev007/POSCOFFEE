export function searchText(value) {
  return String(value ?? '').toLowerCase().normalize('NFD')
    .replace(/\p{M}/gu, '').replaceAll('đ', 'd').trim().replace(/\s+/g, ' ');
}

export function filterCustomers(list, search) {
  const query = searchText(search);
  if (!query) return list;
  return list.filter(({ name, email, phone }) =>
    [name, email, phone].some(field => searchText(field).includes(query)));
}
