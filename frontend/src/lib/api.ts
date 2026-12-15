import { cache } from 'react';

export function getBrowserApiBaseUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_API_URL ||
    (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:8080/api/v1');

  return raw.trim().replace(/\/+$/, '');
}

function getPublicApiBaseUrl(): string {
  const isServer = typeof window === 'undefined';
  const raw = isServer
    ? process.env.API_INTERNAL_URL ||
      process.env.NEXT_PUBLIC_API_URL ||
      (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:8080/api/v1')
    : getBrowserApiBaseUrl();

  return raw.trim().replace(/\/+$/, '');
}

function requirePublicApiBaseUrl(): string {
  const baseUrl = getPublicApiBaseUrl();
  if (!baseUrl) {
    throw new Error('NEXT_PUBLIC_API_URL no está configurada en producción.');
  }
  return baseUrl;
}

export type ApiErrorReason = 'network' | 'timeout' | 'http' | 'invalid' | 'config';

export type ApiResult<T> =
  | { status: 'ok'; data: T; stale?: boolean; staleUpdatedAt?: string }
  | { status: 'not_found' }
  | {
      status: 'error';
      reason: ApiErrorReason;
      httpStatus?: number;
      message: string;
    };

export interface CompanyInfo {
  id: string;
  name: string;
  aboutUs?: string;
  mission?: string;
  vision?: string;
  contactEmail?: string;
  contactPhone?: string;
  contactAddress?: string;
  logoUrl?: string;
  whatsappNumber?: string;
  whatsappMessage?: string;
  instagramUrl?: string;
  facebookUrl?: string;
  tiktokUrl?: string;
  youtubeUrl?: string;
  heroVideoUrl?: string;
  heroTitle?: string;
  heroSubtitle?: string;
  metaTitle?: string;
  metaDescription?: string;
  metaKeywords?: string;
}

export interface TeamMember {
  id?: string;
  fullName?: string;
  role?: string;
  photoUrl?: string;
  bio?: string;
}

export interface AboutGalleryItem {
  id: string;
  mediaFileId: string;
  url: string;
  originalName: string;
  altText?: string | null;
  displayOrder: number;
}

export interface CompanyPublicInfo {
  company: CompanyInfo;
  team: TeamMember[];
  aboutGallery?: AboutGalleryItem[];
}

export interface ProjectFaqItem {
  question: string;
  answer: string;
}

export interface ProjectRequest {
  name: string;
  shortDescription?: string;
  longDescription?: string;
  status?: string;
  minPrice?: number;
  maxPrice?: number;
  estimatedDelivery?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  mapUrl?: string;
  cityId?: string;
  neighborhoodId?: string;
  metaTitle?: string;
  metaDescription?: string;
  amenityIds?: string[];
  tags?: string[];
  featured?: boolean;
  published?: boolean;
  // Parámetros de la Calculadora de Financiamiento (R1 / R2 / R3)
  hasFinancingCalculator?: boolean;
  reservationAmount?: number;
  downPaymentPercentage?: number;
  interestFreeMonths?: number;
  interestMonths?: number;
  monthlyInterestRate?: number;
  // Contenido propio del proyecto
  priceUnit?: string;
  seaDistanceLabel?: string;
  beachfront?: boolean;
  virtualRoomTitle?: string;
  virtualRoomSubtitle?: string;
  virtualRoomBanner?: string;
  faqs?: ProjectFaqItem[];
}

export interface ProjectSummary {
  id: string;
  name: string;
  slug: string;
  shortDescription?: string;
  description?: string;
  status?: string;
  minPrice?: number;
  maxPrice?: number;
  estimatedDelivery?: string;
  address?: string;
  location?: string;
  cityId?: string;
  cityName?: string;
  departmentName?: string;
  mapUrl?: string;
  mainImageUrl?: string;
  bannerImageUrl?: string;
  logoUrl?: string;
  brochureUrl?: string;
  galleryUrls?: string[];
  tags?: string[];
  metaTitle?: string;
  featured?: boolean;
  published?: boolean;
  hasFinancingCalculator?: boolean;
  reservationAmount?: number;
  downPaymentPercentage?: number;
  interestFreeMonths?: number;
  interestMonths?: number;
  monthlyInterestRate?: number;
  priceUnit?: string;
  seaDistanceLabel?: string;
  beachfront?: boolean;
  updatedAt?: string;
  area?: string;
  tag?: string;
  has3D?: boolean;
}

export interface AmenityItem {
  id: string;
  name: string;
  icon?: string;
}

export interface ProjectDetail extends ProjectSummary {
  longDescription?: string;
  latitude?: number;
  longitude?: number;
  neighborhoodId?: string;
  neighborhoodName?: string;
  metaDescription?: string;
  amenityIds?: string[];
  amenities?: AmenityItem[];
  virtualRoomTitle?: string;
  virtualRoomSubtitle?: string;
  virtualRoomBanner?: string;
  faqs?: ProjectFaqItem[];
}

export interface PropertyRequest {
  projectId: string;
  name?: string;
  type: string;
  builtArea?: number | null;
  privateArea?: number | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  parkingSpots?: number | null;
  stratum?: number | null;
  price?: number | null;
  status?: string;
  floorOrTower?: string;
}

export interface PropertyItem {
  id: string;
  projectId?: string;
  projectName?: string;
  name?: string;
  type: string;
  builtArea?: number | null;
  privateArea?: number | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  parkingSpots?: number | null;
  stratum?: number | null;
  price?: number | null;
  status: string;
  floorOrTower?: string;
}

export interface PageResult<T> {
  content: T[];
  totalPages?: number;
  totalElements?: number;
  number?: number;
  size?: number;
}

export interface DashboardStats {
  activeProjects: number;
  availableLots: number;
  soldLots: number;
  newLeads: number;
}

export interface AdminLead {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  message?: string;
  origin?: string;
  status: string;
  dataConsent?: boolean;
  projectId?: string;
  projectName?: string;
  assignedTo?: string;
  internalNotes?: string;
  createdAt: string;
}

export interface LeadRequest {
  projectId?: string;
  fullName: string;
  email: string;
  phone: string;
  message?: string;
  source?: string;
  turnstileToken?: string;
}

type NextFetchOptions = RequestInit & {
  next?: { revalidate?: number | false; tags?: string[] };
};

const PUBLIC_FETCH_TIMEOUT_MS = 15000;

async function fetchWithTimeout(
  url: string,
  options: NextFetchOptions = {},
  timeoutMs = PUBLIC_FETCH_TIMEOUT_MS
): Promise<Response> {
  if (
    process.env.NEXT_PHASE === 'phase-production-build' ||
    process.env.IS_BUILD_TIME === 'true'
  ) {
    throw new Error('Build-phase: skipping remote fetch to avoid CI/CD timeout');
  }
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...options,
      signal: options.signal
        ? AbortSignal.any([options.signal, controller.signal])
        : controller.signal,
    });
    return res;
  } finally {
    clearTimeout(id);
  }
}

function getPublicFetchPolicy(): NextFetchOptions {
  if (typeof window === 'undefined') {
    return { next: { revalidate: 60 } };
  }
  return { cache: 'no-store' };
}

function classifyCatchError(err: unknown): {
  reason: ApiErrorReason;
  message: string;
} {
  if (err instanceof Error) {
    if (err.message.includes('NEXT_PUBLIC_API_URL')) {
      return { reason: 'config', message: err.message };
    }
    if (err.name === 'AbortError' || err.name === 'TimeoutError') {
      return {
        reason: 'timeout',
        message: 'Tiempo de espera agotado al consultar el servidor.',
      };
    }
    return {
      reason: 'network',
      message: err.message || 'No fue posible conectar con el servidor.',
    };
  }
  return {
    reason: 'network',
    message: 'No fue posible conectar con el servidor.',
  };
}

async function fetchPublicJson<T>(
  path: string,
  options: NextFetchOptions,
  timeoutMs = PUBLIC_FETCH_TIMEOUT_MS
): Promise<ApiResult<T>> {
  let baseUrl: string;
  try {
    baseUrl = requirePublicApiBaseUrl();
  } catch (err) {
    const classified = classifyCatchError(err);
    return { status: 'error', ...classified };
  }

  try {
    const res = await fetchWithTimeout(`${baseUrl}${path}`, options, timeoutMs);
    if (res.status === 404) {
      return { status: 'not_found' };
    }
    if (!res.ok) {
      let message = `Error del servidor (HTTP ${res.status}).`;
      try {
        const errBody = (await res.json()) as {
          detail?: string;
          message?: string;
        };
        if (typeof errBody?.detail === 'string' && errBody.detail) {
          message = errBody.detail;
        } else if (typeof errBody?.message === 'string' && errBody.message) {
          message = errBody.message;
        }
      } catch {
        // Ignore non-JSON error body
      }
      return {
        status: 'error',
        reason: 'http',
        httpStatus: res.status,
        message,
      };
    }
    try {
      const data = (await res.json()) as T;
      return { status: 'ok', data };
    } catch {
      return {
        status: 'error',
        reason: 'invalid',
        message: 'La respuesta del servidor no tiene formato JSON válido.',
      };
    }
  } catch (err) {
    const classified = classifyCatchError(err);
    return { status: 'error', ...classified };
  }
}

export const DEFAULT_COMPANY_INFO: CompanyPublicInfo = {
  company: {
    id: 'c1000000-0000-0000-0000-000000000001',
    name: 'GRUPO AAA S.A.S.',
    aboutUs:
      'Somos una empresa inmobiliaria comprometida con el desarrollo de proyectos campestres y costeros en el Caribe colombiano.',
    mission:
      'Desarrollar y comercializar proyectos inmobiliarios que generen valor y bienestar para nuestros clientes, ofreciendo inmuebles con potencial de crecimiento, calidad y ubicación estratégica. Trabajamos con compromiso, transparencia y responsabilidad, acompañando a nuestros clientes durante el proceso de adquisición y construyendo relaciones basadas en la confianza.',
    vision:
      'Consolidarnos como una empresa referente en el sector inmobiliario, reconocida por la calidad de nuestros proyectos, la confianza de nuestros clientes y nuestra capacidad para identificar y desarrollar oportunidades de inversión. Buscamos crecer de manera sostenible, ampliando nuestro portafolio y contribuyendo al desarrollo de espacios que mejoren la calidad de vida y generen valor a largo plazo.',
    contactEmail: 'aaagrupo.med@gmail.com',

    contactPhone: '+57 312 238 4172',
    contactAddress: '',
    whatsappNumber: '573122384172',
    whatsappMessage:
      'Hola, me interesa conocer más sobre el Portafolio de Proyectos de Grupo AAA.',
    instagramUrl:
      'https://www.instagram.com/grupoaaa_inversiones?stkn=M204eDJoaWJuZXRs',
    facebookUrl: 'https://www.facebook.com/share/1CYRi2nCtT/?mibextid=wwXIfr',
    tiktokUrl: 'https://www.tiktok.com/@grupo.aaa?_r=1&_t=ZS-9A6rSjywCjl',
    youtubeUrl: '',
    heroVideoUrl: '/videos/hero-background.mp4',
    heroTitle: 'Vive el lujo en\ntu lugar ideal',
    heroSubtitle:
      'Descubre nuestros condominios y proyectos costeros diseñados para un estilo de vida excepcional.',
  },

  team: [],
};

function normalizeDistanceText(text?: string): string | undefined {
  if (!text) return text;
  return text
    .replace(
      /a solo 150 metros de la orilla del mar\s*\(a 5 minutos a pie/gi,
      'a solo 5 min del mar Caribe ('
    )
    .replace(/a solo 150 metros del mar\s*\(5 min a pie\)/gi, 'a solo 5 min del mar Caribe')
    .replace(
      /a 150\s*m(?:etros)?\s*del mar\s*\(?5 min(?:utos)? a pie\)?/gi,
      'A 5 min del mar Caribe'
    )
    .replace(/150\s*metros\s*(?:de la orilla\s*)?del mar/gi, '5 min del mar Caribe')
    .replace(/150m\s*Playa/gi, 'Frente al Mar');
}

function normalizeProjectPayload<T extends ProjectSummary>(project: T): T {
  const copy: T = { ...project };
  if (typeof copy.shortDescription === 'string') {
    copy.shortDescription = normalizeDistanceText(copy.shortDescription);
  }
  if ('longDescription' in copy && typeof copy.longDescription === 'string') {
    (copy as ProjectDetail).longDescription = normalizeDistanceText(copy.longDescription);
  }
  if (typeof copy.description === 'string') {
    copy.description = normalizeDistanceText(copy.description);
  }
  if (Array.isArray(copy.tags)) {
    copy.tags = copy.tags.map((t) => normalizeDistanceText(t) || t);
  }
  return copy;
}

export const getCompanyInfo = cache(async (): Promise<ApiResult<CompanyPublicInfo>> => {
  const result = await fetchPublicJson<CompanyPublicInfo>(
    '/public/company',
    getPublicFetchPolicy(),
    PUBLIC_FETCH_TIMEOUT_MS
  );
  if (result.status !== 'ok') return result;
  if (!result.data || typeof result.data.company !== 'object' || result.data.company === null) {
    return {
      status: 'error',
      reason: 'invalid',
      message: 'Información corporativa con formato inesperado.',
    };
  }
  return result;
});

export const getFeaturedProjects = cache(async (): Promise<ApiResult<ProjectSummary[]>> => {
  const result = await fetchPublicJson<ProjectSummary[]>(
    '/public/projects/featured',
    getPublicFetchPolicy(),
    PUBLIC_FETCH_TIMEOUT_MS
  );
  if (result.status !== 'ok') return result;
  if (!Array.isArray(result.data)) {
    return {
      status: 'error',
      reason: 'invalid',
      message: 'Respuesta de proyectos destacados inválida.',
    };
  }
  return {
    status: 'ok',
    data: result.data.map(normalizeProjectPayload),
  };
});

export const getAllPublicProjects = cache(
  async (page = 0, size = 12): Promise<ApiResult<PageResult<ProjectSummary>>> => {
    const result = await fetchPublicJson<PageResult<ProjectSummary>>(
      `/public/projects?page=${page}&size=${size}`,
      getPublicFetchPolicy(),
      PUBLIC_FETCH_TIMEOUT_MS
    );
    if (result.status !== 'ok') return result;
    if (!result.data || !Array.isArray(result.data.content)) {
      return {
        status: 'error',
        reason: 'invalid',
        message: 'Respuesta de catálogo de proyectos inválida.',
      };
    }
    return {
      status: 'ok',
      data: {
        ...result.data,
        content: result.data.content.map(normalizeProjectPayload),
      },
    };
  }
);

export const getProjectBySlug = cache(
  async (slug: string): Promise<ApiResult<ProjectDetail>> => {
    const fetchOptions: NextFetchOptions = { cache: 'no-store' };
    const result = await fetchPublicJson<ProjectDetail>(
      `/public/projects/${encodeURIComponent(slug)}`,
      fetchOptions,
      PUBLIC_FETCH_TIMEOUT_MS
    );
    if (result.status === 'ok') {
      return { status: 'ok', data: normalizeProjectPayload(result.data) };
    }

    if (result.status === 'not_found') {
      // Soporte transparente para slugs alternativos de Corales del Viento
      const altSlug =
        slug === 'corales-del-viento'
          ? 'condominio-campestre-corales-del-viento'
          : slug === 'condominio-campestre-corales-del-viento'
            ? 'corales-del-viento'
            : null;
      if (altSlug) {
        const altResult = await fetchPublicJson<ProjectDetail>(
          `/public/projects/${encodeURIComponent(altSlug)}`,
          fetchOptions,
          PUBLIC_FETCH_TIMEOUT_MS
        );
        if (altResult.status === 'ok') {
          return {
            status: 'ok',
            data: normalizeProjectPayload(altResult.data),
          };
        }
        return altResult;
      }
    }

    return result;
  }
);

export async function createLead(data: LeadRequest) {
  try {
    const baseUrl = requirePublicApiBaseUrl();
    const res = await fetch(`${baseUrl}/public/leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const errorData = (await res.json().catch(() => ({}))) as {
        detail?: string;
        message?: string;
      };
      throw new Error(
        errorData.detail || errorData.message || 'Error al enviar el formulario'
      );
    }
    return await res.json();
  } catch (error) {
    console.error('Error creating lead:', error);
    throw error;
  }
}

// ---------------- ADMIN API (BFF + HttpOnly Cookies) ----------------

export interface AuthSessionUser {
  id: string;
  email: string;
  role: string;
}

export interface AuthSessionResponse {
  authenticated: boolean;
  user: AuthSessionUser | null;
  csrfToken?: string;
}

class SessionExpiredError extends Error {
  readonly status = 401;
  constructor(message = 'Sesión expirada. Por favor inicie sesión nuevamente.') {
    super(message);
    this.name = 'SessionExpiredError';
  }
}

export function getCsrfTokenFromDocument(): string | null {
  if (typeof document === 'undefined') return null;
  const cookies = document.cookie ? document.cookie.split(';') : [];
  for (const part of cookies) {
    const trimmed = part.trim();
    if (trimmed.startsWith('aaa_csrf_token=')) {
      return decodeURIComponent(trimmed.slice('aaa_csrf_token='.length));
    }
  }
  return null;
}

export async function ensureCsrfToken(): Promise<string> {
  const existing = getCsrfTokenFromDocument();
  if (existing && existing.length >= 32) {
    return existing;
  }
  try {
    const res = await fetch('/api/auth/session', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (res.ok) {
      const data = (await res.json()) as AuthSessionResponse;
      return data.csrfToken || getCsrfTokenFromDocument() || '';
    }
  } catch {
    // Fall back to whatever cookie is present
  }
  return getCsrfTokenFromDocument() || '';
}

function redirectToExpiredLogin(): void {
  if (typeof window !== 'undefined') {
    const currentPath = window.location.pathname;
    if (!currentPath.startsWith('/portal-asesores') && !currentPath.startsWith('/login')) {
      const targetUrl = new URL('/portal-asesores?reason=expired', window.location.origin);
      window.location.assign(targetUrl.href);
    }
  }
}

async function adminFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const normalizedPath = path.replace(/^\/+/, '');
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || undefined);

  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const csrfToken = await ensureCsrfToken();
    if (csrfToken) {
      headers.set('X-CSRF-Token', csrfToken);
    }
  }

  const res = await fetch(`/api/proxy/${normalizedPath}`, {
    ...options,
    method,
    headers,
    credentials: 'same-origin',
    cache: 'no-store',
  });

  if (res.status === 401) {
    redirectToExpiredLogin();
    throw new SessionExpiredError();
  }

  return res;
}

export async function getAuthSession(): Promise<AuthSessionResponse> {
  const res = await fetch('/api/auth/session', {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (!res.ok) {
    return { authenticated: false, user: null };
  }
  return res.json();
}

export async function login(
  email: string,
  password: string
): Promise<{
  mfaRequired: boolean;
  user?: AuthSessionUser;
}> {
  const csrfToken = await ensureCsrfToken();
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
    },
    body: JSON.stringify({ email, password }),
    cache: 'no-store',
  });
  if (!res.ok) {
    let msg = 'Credenciales inválidas';
    try {
      const errorData = (await res.json()) as { message?: string; detail?: string };
      if (errorData.message) msg = errorData.message;
      else if (errorData.detail) msg = errorData.detail;
    } catch {}
    throw new Error(msg);
  }
  return res.json();
}

export async function verifyMfa(code: string): Promise<{
  mfaRequired: boolean;
  user?: AuthSessionUser;
}> {
  const csrfToken = await ensureCsrfToken();
  const res = await fetch('/api/auth/mfa/verify', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
    },
    body: JSON.stringify({ code }),
    cache: 'no-store',
  });
  if (!res.ok) {
    let msg = 'Código MFA inválido o expirado';
    try {
      const errorData = (await res.json()) as { message?: string; detail?: string };
      if (errorData.message) msg = errorData.message;
      else if (errorData.detail) msg = errorData.detail;
    } catch {}
    throw new Error(msg);
  }
  return res.json();
}

export async function logoutSession(): Promise<void> {
  const csrfToken = await ensureCsrfToken();
  const res = await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
    },
    cache: 'no-store',
  });
  if (!res.ok) throw new Error('No se pudo cerrar la sesión. Intenta nuevamente.');
}

// Interceptor para manejar errores de respuestas BFF
async function handleResponse<T = unknown>(
  res: Response,
  errorMessage: string
): Promise<T> {
  if (res.status === 401) {
    redirectToExpiredLogin();
    throw new SessionExpiredError();
  }
  if (!res.ok) {
    let msg = errorMessage;
    try {
      const errorData = (await res.json()) as { message?: string; detail?: string };
      if (errorData.message) msg = errorData.message;
      else if (errorData.detail) msg = errorData.detail;
    } catch {}
    throw new Error(msg);
  }
  if (res.status === 204 || res.status === 205) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const res = await adminFetch('admin/dashboard/stats');
  return handleResponse<DashboardStats>(
    res,
    'Error al cargar las estadísticas del panel'
  );
}

export async function updateCompanySettings(
  id: string,
  data: Record<string, unknown>
) {
  const res = await adminFetch(`admin/company/${id}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
  });
  return handleResponse(res, 'Error al actualizar los ajustes de la empresa');
}

export async function changePassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const res = await adminFetch('auth/change-password', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    let msg = 'No se pudo cambiar la contraseña.';
    try {
      const parsed = JSON.parse(errText) as { detail?: string; message?: string };
      msg = parsed.detail || parsed.message || msg;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
}

export async function getCompanyAboutGallery(
  companyId: string
): Promise<AboutGalleryItem[]> {
  const res = await adminFetch(`admin/company/${companyId}/about-gallery`, {
    method: 'GET',
  });
  return handleResponse<AboutGalleryItem[]>(
    res,
    'Error al cargar la galería de Quiénes Somos'
  );
}

export async function updateCompanyAboutGallery(
  companyId: string,
  items: Array<{ mediaFileId: string; altText?: string | null }>
): Promise<AboutGalleryItem[]> {
  const res = await adminFetch(`admin/company/${companyId}/about-gallery`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ items }),
  });
  return handleResponse<AboutGalleryItem[]>(
    res,
    'Error al guardar la galería de Quiénes Somos'
  );
}

export async function getAdminLeads(): Promise<PageResult<AdminLead>> {
  const res = await adminFetch('admin/leads?page=0&size=10');
  return handleResponse<PageResult<AdminLead>>(res, 'Error al cargar los leads');
}

export async function updateLeadStatus(id: string, status: string) {
  const res = await adminFetch(
    `admin/leads/${id}/status?status=${encodeURIComponent(status)}`,
    {
      method: 'PATCH',
    }
  );
  return handleResponse<void>(res, 'Error al actualizar estado del lead');
}

export async function getAdminProjects(): Promise<PageResult<ProjectDetail>> {
  const res = await adminFetch('admin/projects?page=0&size=50');
  return handleResponse<PageResult<ProjectDetail>>(
    res,
    'Error al cargar los proyectos'
  );
}

export async function createProject(data: ProjectRequest): Promise<ProjectDetail> {
  const res = await adminFetch('admin/projects', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
  });
  return handleResponse<ProjectDetail>(res, 'Error al crear el proyecto');
}

export async function updateProject(
  id: string,
  data: Partial<ProjectRequest>
): Promise<ProjectDetail> {
  const res = await adminFetch(`admin/projects/${id}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
  });
  return handleResponse<ProjectDetail>(res, 'Error al actualizar el proyecto');
}

export async function deleteProject(id: string) {
  const res = await adminFetch(`admin/projects/${id}`, {
    method: 'DELETE',
  });
  return handleResponse<void>(res, 'Error al eliminar el proyecto');
}

export interface PresignedUploadResponse {
  uploadId?: string;
  fileKey: string;
  uploadUrl: string;
  publicUrl: string;
  httpMethod: string;
  headers?: Record<string, string>;
}

class DirectUploadRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DirectUploadRejectedError';
  }
}

export async function uploadMedia(
  file: File,
  mediaType: string,
  entityType: string,
  entityId: string,
  altText: string = '',
  displayOrder: number = 0
): Promise<MediaFile> {
  if (
    file.type === 'image/svg+xml' ||
    file.name?.toLowerCase().endsWith('.svg')
  ) {
    throw new Error(
      'Los archivos SVG deben convertirse a PNG o WebP antes de subirse.'
    );
  }

  // 1. Intento de subida directa con Presigned URL (cero consumo de CPU/RAM en el backend de Render)
  // Nota: Los archivos PDF (Brochures) pasan por el endpoint multipart del backend para aplicar compresión automática antes de guardarse en Supabase.
  const isPdf = file.type === 'application/pdf' || mediaType === 'BROCHURE';
  if (!isPdf) {
    try {
      const presignRes = await adminFetch('admin/media/presign', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: file.name,
          contentType: file.type || 'application/octet-stream',
          mediaType,
          entityType,
          entityId,
          fileSize: file.size,
        }),
      });

      if (presignRes.ok) {
        const presignData: PresignedUploadResponse = await presignRes.json();

        const uploadHeaders: Record<string, string> = {
          'Content-Type': file.type || 'application/octet-stream',
          ...(presignData.headers || {}),
        };

        const directRes = await fetch(presignData.uploadUrl, {
          method: presignData.httpMethod || 'PUT',
          headers: uploadHeaders,
          body: file,
        });

        if (directRes.ok) {
          // Confirmar en el backend y persistir metadatos
          const confirmRes = await adminFetch('admin/media/complete-direct-upload', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              uploadId: presignData.uploadId,
              fileKey: presignData.fileKey,
              url: presignData.publicUrl,
              originalName: file.name,
              contentType: file.type || 'application/octet-stream',
              fileSize: file.size,
              mediaType,
              entityType,
              entityId,
              altText,
              displayOrder,
            }),
          });

          if (confirmRes.ok) {
            return await confirmRes.json();
          }

          if (confirmRes.status >= 400 && confirmRes.status < 500) {
            try {
              await handleResponse<MediaFile>(
                confirmRes,
                'Error al confirmar la subida directa del archivo'
              );
            } catch (confirmErr) {
              if (confirmErr instanceof SessionExpiredError) {
                throw confirmErr;
              }
              throw new DirectUploadRejectedError(
                confirmErr instanceof Error
                  ? confirmErr.message
                  : 'Error al confirmar la subida directa del archivo'
              );
            }
          }
        }
      }
    } catch (err) {
      if (
        err instanceof SessionExpiredError ||
        err instanceof DirectUploadRejectedError
      ) {
        throw err;
      }
      console.warn(
        'Subida directa con URL prefirmada no disponible, usando fallback multipart:',
        err
      );
    }
  }

  // 2. Subida multipart/form-data (con compresión de PDF en servidor para Brochures)
  const formData = new FormData();
  formData.append('file', file);
  formData.append('mediaType', mediaType);
  formData.append('entityType', entityType);
  formData.append('entityId', entityId);
  formData.append('altText', altText);
  formData.append('displayOrder', String(displayOrder));

  const res = await adminFetch('admin/media', {
    method: 'POST',
    body: formData,
  });
  return handleResponse<MediaFile>(res, 'Error al subir el archivo');
}

export interface MediaFile {
  id: string;
  url: string;
  originalName: string;
  contentType: string;
  fileSize: number;
  mediaType: string;
  displayOrder: number;
  altText?: string;
  entityType: string;
  entityId: string;
}

export async function getMedia(
  entityType: string,
  entityId: string
): Promise<MediaFile[]> {
  const res = await adminFetch(
    `admin/media?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}`
  );
  return handleResponse<MediaFile[]>(res, 'Error al cargar los archivos');
}

export async function deleteMedia(id: string) {
  const res = await adminFetch(`admin/media/${id}`, {
    method: 'DELETE',
  });
  return handleResponse<void>(res, 'Error al eliminar el archivo');
}

// ---------------- PROPERTIES API ----------------

export const getProperties = cache(
  async (projectId: string): Promise<ApiResult<PageResult<PropertyItem>>> => {
    const loadPage = async (
      page: number
    ): Promise<ApiResult<PageResult<PropertyItem> & { totalPages: number }>> => {
      const res = await fetchPublicJson<
        PageResult<PropertyItem> & { totalPages?: number }
      >(
        `/public/properties?projectId=${encodeURIComponent(projectId)}&page=${page}&size=200`,
        { cache: 'no-store' },
        PUBLIC_FETCH_TIMEOUT_MS
      );
      if (res.status !== 'ok') return res;
      const data = res.data;
      if (
        !data ||
        !Array.isArray(data.content) ||
        !Number.isInteger(data.totalPages) ||
        (data.totalPages as number) < 0
      ) {
        return {
          status: 'error',
          reason: 'invalid',
          message: 'Respuesta de inventario inválida',
        };
      }
      return {
        status: 'ok',
        data: data as PageResult<PropertyItem> & { totalPages: number },
      };
    };

    const first = await loadPage(0);
    if (first.status !== 'ok') return first;
    // Bound pathological responses and never present a partially loaded inventory as complete.
    if (first.data.totalPages > 50) {
      return {
        status: 'error',
        reason: 'invalid',
        message: 'Inventario excede el límite de consulta',
      };
    }
    const combinedContent = [...first.data.content];
    for (let page = 1; page < first.data.totalPages; page++) {
      const next = await loadPage(page);
      if (next.status !== 'ok') {
        return next.status === 'not_found'
          ? {
              status: 'error',
              reason: 'http',
              httpStatus: 404,
              message: 'Página de inventario no encontrada',
            }
          : next;
      }
      combinedContent.push(...next.data.content);
    }
    return {
      status: 'ok',
      data: {
        ...first.data,
        content: combinedContent,
      },
    };
  }
);

export async function createProperty(data: PropertyRequest): Promise<PropertyItem> {
  const res = await adminFetch('admin/properties', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
  });
  return handleResponse<PropertyItem>(res, 'Error al crear el inmueble');
}

export async function updateProperty(
  id: string,
  data: Partial<PropertyRequest>
): Promise<PropertyItem> {
  const res = await adminFetch(`admin/properties/${id}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(data),
  });
  return handleResponse<PropertyItem>(res, 'Error al actualizar el inmueble');
}

export async function deleteProperty(id: string) {
  const res = await adminFetch(`admin/properties/${id}`, {
    method: 'DELETE',
  });
  return handleResponse<void>(res, 'Error al eliminar el inmueble');
}
