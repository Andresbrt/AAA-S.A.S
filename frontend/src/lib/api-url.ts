export function getBrowserApiBaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_API_URL ||
    (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:8080/api/v1');

  return raw.trim().replace(/\/+$/, '');
}

export function getPublicApiBaseUrl(): string {
  const isServer = typeof window === 'undefined';
  const raw = isServer
    ? process.env.API_INTERNAL_URL ||
      process.env.NEXT_PUBLIC_API_URL ||
      (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:8080/api/v1')
    : getBrowserApiBaseUrl();

  return raw.trim().replace(/\/+$/, '');
}

export function requirePublicApiBaseUrl(): string {
  const baseUrl = getPublicApiBaseUrl();
  if (!baseUrl) {
    throw new Error('NEXT_PUBLIC_API_URL no está configurada en producción.');
  }
  return baseUrl;
}
