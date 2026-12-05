export interface ProjectMediaFields {
  bannerImageUrl?: string | null;
  mainImageUrl?: string | null;
  logoUrl?: string | null;
  galleryUrls?: Array<string | null | undefined> | null;
}

export const FALLBACK_PROJECT_IMAGE = '/images/image-unavailable.svg';

function cleanUrl(url?: string | null): string | null {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function firstValidGalleryUrl(galleryUrls?: Array<string | null | undefined> | null): string | null {
  if (!Array.isArray(galleryUrls)) return null;
  for (const item of galleryUrls) {
    const cleaned = cleanUrl(item);
    if (cleaned) return cleaned;
  }
  return null;
}

/**
 * Resolves the Hero cover photo strictly from assigned media types:
 * BANNER_IMAGE -> MAIN_IMAGE -> first valid galleryUrls entry -> fallback.
 * Never filters by filename.
 */
export function resolveProjectHeroImage(media?: ProjectMediaFields | null): string {
  return (
    cleanUrl(media?.bannerImageUrl) ??
    cleanUrl(media?.mainImageUrl) ??
    firstValidGalleryUrl(media?.galleryUrls) ??
    FALLBACK_PROJECT_IMAGE
  );
}

/**
 * Resolves the catalog/portfolio card photo strictly from assigned media types:
 * MAIN_IMAGE -> BANNER_IMAGE -> first valid galleryUrls entry -> fallback.
 * Never filters by filename.
 */
export function resolveProjectCardImage(media?: ProjectMediaFields | null): string {
  return (
    cleanUrl(media?.mainImageUrl) ??
    cleanUrl(media?.bannerImageUrl) ??
    firstValidGalleryUrl(media?.galleryUrls) ??
    FALLBACK_PROJECT_IMAGE
  );
}

/**
 * Resolves the project logo exclusively from the assigned LOGO media type.
 * Never infers a logo from BANNER_IMAGE, MAIN_IMAGE or galleryUrls.
 */
export function resolveProjectLogo(media?: ProjectMediaFields | null): string | null {
  return cleanUrl(media?.logoUrl);
}
