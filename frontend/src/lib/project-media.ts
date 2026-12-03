export interface ProjectMediaFields {
  bannerImageUrl?: string | null;
  mainImageUrl?: string | null;
  logoUrl?: string | null;
}

export const FALLBACK_PROJECT_IMAGE = '/images/image-unavailable.svg';

function cleanUrl(url?: string | null): string | null {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Resolves the Hero cover photo strictly from assigned media types:
 * BANNER_IMAGE -> MAIN_IMAGE -> fallback. Never filters by filename.
 */
export function resolveProjectHeroImage(media?: ProjectMediaFields | null): string {
  return (
    cleanUrl(media?.bannerImageUrl) ??
    cleanUrl(media?.mainImageUrl) ??
    FALLBACK_PROJECT_IMAGE
  );
}

/**
 * Resolves the catalog/portfolio card photo strictly from assigned media types:
 * MAIN_IMAGE -> BANNER_IMAGE -> fallback. Never filters by filename.
 */
export function resolveProjectCardImage(media?: ProjectMediaFields | null): string {
  return (
    cleanUrl(media?.mainImageUrl) ??
    cleanUrl(media?.bannerImageUrl) ??
    FALLBACK_PROJECT_IMAGE
  );
}

/**
 * Resolves the project logo exclusively from the assigned LOGO media type.
 * Never infers a logo from BANNER_IMAGE or MAIN_IMAGE filenames.
 */
export function resolveProjectLogo(media?: ProjectMediaFields | null): string | null {
  return cleanUrl(media?.logoUrl);
}
