'use client';

import Image, { type ImageProps } from 'next/image';
import { useState } from 'react';

const FALLBACK = '/images/image-unavailable.svg';

function isDevLocalStorageUrl(src: ImageProps['src']): boolean {
  if (process.env.NODE_ENV !== 'development' || typeof src !== 'string') return false;
  try {
    const url = new URL(src);
    return (
      url.protocol === 'http:' &&
      (url.hostname === '127.0.0.1' || url.hostname === 'localhost') &&
      url.port === '8080' &&
      url.pathname.startsWith('/api/v1/public/local-storage/') &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

function supportedSource(src: ImageProps['src']): boolean {
  if (typeof src !== 'string') return true;
  if (src.startsWith('/') && !src.startsWith('//')) return true;
  if (isDevLocalStorageUrl(src)) return true;
  try {
    const url = new URL(src);
    return url.protocol === 'https:' && !url.port && !url.username && !url.password &&
      ['images.unsplash.com', 'xvderakdvfvmnuczamla.supabase.co'].includes(url.hostname);
  } catch { return false; }
}

export default function ResilientImage({ src, alt, onError, unoptimized, ...props }: ImageProps) {
  const [failedSource, setFailedSource] = useState<ImageProps['src'] | null>(null);
  const fallback = !supportedSource(src) || failedSource === src;
  const useUnoptimized = unoptimized || (!fallback && isDevLocalStorageUrl(src));
  return <Image {...props} alt={alt} src={fallback ? FALLBACK : src} unoptimized={useUnoptimized} onError={(event) => {
    if (!fallback) setFailedSource(src);
    onError?.(event);
  }} />;
}
