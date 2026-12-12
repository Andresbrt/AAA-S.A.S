'use client';

import Script from 'next/script';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, Suspense } from 'react';
import {
  CONSENT_CHANGE_EVENT,
  COOKIE_CONSENT_KEY,
  GA_MEASUREMENT_ID,
  hasAnalyticsConsent,
  isAnalyticsExcludedPath,
  pageview,
  trackWhatsAppLinkClick,
} from '@/lib/analytics';

function GoogleAnalyticsTracking() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [consented, setConsented] = useState(false);
  const initializedRef = useRef(false);
  const lastTrackedUrlRef = useRef<string | null>(null);

  useEffect(() => {
    const syncConsent = () => {
      setConsented(hasAnalyticsConsent());
    };

    syncConsent();

    const handleStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === COOKIE_CONSENT_KEY) {
        syncConsent();
      }
    };

    window.addEventListener(CONSENT_CHANGE_EVENT, syncConsent);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(CONSENT_CHANGE_EVENT, syncConsent);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  useEffect(() => {
    document.addEventListener('click', trackWhatsAppLinkClick);
    document.addEventListener('auxclick', trackWhatsAppLinkClick);
    return () => {
      document.removeEventListener('click', trackWhatsAppLinkClick);
      document.removeEventListener('auxclick', trackWhatsAppLinkClick);
    };
  }, []);

  const isExcluded = isAnalyticsExcludedPath(pathname);
  const isEnabled = Boolean(GA_MEASUREMENT_ID) && consented && !isExcluded;

  useEffect(() => {
    if (!GA_MEASUREMENT_ID) return;

    window[`ga-disable-${GA_MEASUREMENT_ID}`] = !isEnabled;

    if (isEnabled && !initializedRef.current) {
      window.dataLayer = window.dataLayer || [];
      if (!window.gtag) {
        window.gtag = function gtag() {
          // eslint-disable-next-line prefer-rest-params
          window.dataLayer!.push(arguments);
        } as Window['gtag'];
      }
      window.gtag?.('js', new Date());
      window.gtag?.('config', GA_MEASUREMENT_ID, {
        send_page_view: false,
      });
      initializedRef.current = true;
    }
  }, [isEnabled]);

  useEffect(() => {
    if (!isEnabled || !pathname) {
      lastTrackedUrlRef.current = null;
      return;
    }

    const query = searchParams?.toString();
    const url = query ? `${pathname}?${query}` : pathname;

    if (lastTrackedUrlRef.current === url) {
      return;
    }

    lastTrackedUrlRef.current = url;
    pageview(url);
  }, [isEnabled, pathname, searchParams]);

  if (!isEnabled || !GA_MEASUREMENT_ID) {
    return null;
  }

  return (
    <Script
      id="google-analytics-gtag"
      strategy="afterInteractive"
      src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
    />
  );
}

export default function GoogleAnalytics() {
  return (
    <Suspense fallback={null}>
      <GoogleAnalyticsTracking />
    </Suspense>
  );
}
