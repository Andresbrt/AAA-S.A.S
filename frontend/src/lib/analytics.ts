export const GA_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;

export const COOKIE_CONSENT_KEY = 'cookie_consent';
export const CONSENT_CHANGE_EVENT = 'aaa:cookie-consent-change';
export const COOKIE_BANNER_VISIBILITY_EVENT = 'aaa:cookie-banner-visibility';
export type CookieConsentStatus = 'accepted' | 'rejected';

declare global {
  interface Window {
    gtag?: (
      command: 'config' | 'event' | 'js' | 'consent',
      targetIdOrAction: string | Date | Record<string, unknown>,
      options?: Record<string, unknown>
    ) => void;
    dataLayer?: unknown[];
    [key: `ga-disable-${string}`]: boolean | undefined;
  }
}

export function getCookieConsent(): CookieConsentStatus | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(COOKIE_CONSENT_KEY);
    if (val === 'accepted' || val === 'rejected') {
      return val;
    }
    return null;
  } catch {
    return null;
  }
}

export function setCookieConsent(status: CookieConsentStatus): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(COOKIE_CONSENT_KEY, status);
  } catch {
    // Ignore storage quota/privacy mode failures
  }
  window.dispatchEvent(
    new CustomEvent<CookieConsentStatus>(CONSENT_CHANGE_EVENT, { detail: status })
  );
}

export function hasAnalyticsConsent(): boolean {
  return getCookieConsent() === 'accepted';
}

export function isAnalyticsExcludedPath(pathname?: string | null): boolean {
  if (!pathname) return false;
  return (
    pathname.startsWith('/admin') ||
    pathname.startsWith('/portal-asesores') ||
    pathname.startsWith('/login')
  );
}

/**
 * Log pageviews to Google Analytics 4 (only with explicit consent and on public routes)
 */
export const pageview = (url: string) => {
  if (typeof window === 'undefined') return;
  if (!hasAnalyticsConsent() || isAnalyticsExcludedPath(window.location.pathname)) return;

  if (GA_MEASUREMENT_ID && window.gtag) {
    window.gtag('event', 'page_view', {
      page_path: url,
      page_location: window.location.href,
      page_title: document.title,
    });
  } else if (process.env.NODE_ENV === 'development') {
    console.debug(`[GA4 Debug] Pageview: ${url}`);
  }
};

/**
 * Generic event tracker for Google Analytics 4 (only with explicit consent and on public routes)
 */
export const trackEvent = (
  eventName: string,
  eventParams: Record<string, unknown> = {}
) => {
  if (typeof window === 'undefined') return;
  if (!hasAnalyticsConsent() || isAnalyticsExcludedPath(window.location.pathname)) return;

  if (GA_MEASUREMENT_ID && window.gtag) {
    window.gtag('event', eventName, eventParams);
  } else if (process.env.NODE_ENV === 'development') {
    console.debug(`[GA4 Debug] Event "${eventName}":`, eventParams);
  }
};

/**
 * High-intent Real Estate conversion triggers
 */
export const trackWhatsAppClick = (placement: string, label?: string) => {
  trackEvent('whatsapp_click', {
    placement,
    label: label || 'Asesor VIP WhatsApp',
    timestamp: new Date().toISOString(),
  });
};

export const trackLeadSubmit = () => {
  trackEvent('lead_form_submitted', {
    project_interest: 'General / Website Contact',
    form_id: 'contact_form_main',
  });
};

export const trackBrochureDownload = (projectSlug: string, projectName?: string) => {
  trackEvent('brochure_download', {
    project_slug: projectSlug,
    project_name: projectName || projectSlug,
    file_type: 'pdf',
  });
};

export const trackLotSelect = (lotNumber: string, areaM2?: number, price?: number) => {
  trackEvent('lot_selected', {
    lot_number: lotNumber,
    area_m2: areaM2,
    price_cop: price,
  });
};

export const trackCatalogFilter = (category: string) => {
  trackEvent('filter_projects', {
    category,
  });
};

/** Track links centrally, including links rendered by Server Components.
 * Never send href/text: WhatsApp URLs may contain personal messages or phones.
 */
export function trackWhatsAppLinkClick(event: MouseEvent): void {
  if (event.defaultPrevented || (event.type === 'auxclick' ? event.button !== 1 : event.button !== 0)) return;
  if (!(event.target instanceof Element)) return;
  const link = event.target.closest<HTMLAnchorElement>('a[href]');
  if (!link) return;
  let url: URL;
  try {
    url = new URL(link.href);
  } catch {
    return;
  }
  if (url.protocol !== 'https:' || !['wa.me', 'api.whatsapp.com', 'web.whatsapp.com'].includes(url.hostname)) return;
  const placement = link.dataset.analyticsPlacement
    || (link.closest('footer') ? 'footer' : link.closest('nav, header') ? 'navigation' : 'public_content');
  trackWhatsAppClick(placement, link.dataset.analyticsLabel);
}
