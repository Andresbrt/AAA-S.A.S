import axios from 'axios';
import { getPublicApiBaseUrl, requirePublicApiBaseUrl } from '@/lib/api-url';

const initialBaseURL = getPublicApiBaseUrl();

export const apiClient = axios.create({
  baseURL: initialBaseURL || undefined,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 10000,
});

apiClient.interceptors.request.use((config) => {
  const resolved = config.baseURL?.trim() || requirePublicApiBaseUrl();
  config.baseURL = resolved;
  return config;
});

// Interceptor global para manejo de errores de red
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.code === 'ERR_NETWORK') {
      console.error('Error de conexión con el servidor. Verifica tu internet o si el servidor está en línea.');
    }
    return Promise.reject(error);
  }
);
