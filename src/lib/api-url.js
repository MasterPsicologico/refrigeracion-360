const configuredBase = import.meta.env.VITE_API_BASE_URL || '';
const apiBase = configuredBase.endsWith('/') ? configuredBase.slice(0, -1) : configuredBase;

export function apiUrl(path) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${apiBase}${normalizedPath}`;
}
