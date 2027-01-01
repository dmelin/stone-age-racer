export function normalizeRoomCode(value) {
  if (typeof value !== 'string') return null;
  const code = value.trim().toLowerCase();
  if (!/^(?:[0-9a-f]{16}|[0-9a-f]{4}(?:-[0-9a-f]{4}){3})$/.test(code)) return null;
  return code.replaceAll('-', '').match(/.{4}/g).join('-');
}
