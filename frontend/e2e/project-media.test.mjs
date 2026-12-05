import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FALLBACK_PROJECT_IMAGE,
  resolveProjectCardImage,
  resolveProjectHeroImage,
  resolveProjectLogo,
} from '../src/lib/project-media.ts';

test('MAIN_IMAGE con "logo" o "0536" en el nombre NO se descarta como portada ni en tarjeta', () => {
  const logoNamedCover = 'https://cdn.example.com/project/fachada-logo-0536.webp';
  assert.equal(
    resolveProjectHeroImage({ mainImageUrl: logoNamedCover }),
    logoNamedCover
  );
  assert.equal(
    resolveProjectCardImage({ mainImageUrl: logoNamedCover }),
    logoNamedCover
  );
});

test('BANNER_IMAGE con "logo" o "0536" en el nombre NO se descarta y tiene prioridad en el Hero', () => {
  const bannerWith0536 = 'https://cdn.example.com/project/IMG_0536_logo_aerea.webp';
  const mainPhoto = 'https://cdn.example.com/project/portada.webp';

  assert.equal(
    resolveProjectHeroImage({ bannerImageUrl: bannerWith0536, mainImageUrl: mainPhoto }),
    bannerWith0536
  );
  assert.equal(
    resolveProjectCardImage({ bannerImageUrl: bannerWith0536 }),
    bannerWith0536
  );
});

test('El logotipo se obtiene exclusivamente de LOGO (logoUrl), nunca de BANNER_IMAGE ni MAIN_IMAGE', () => {
  const bannerNamedLogo = 'https://cdn.example.com/project/LOGO_banner.png';
  const mainNamedLogo = 'https://cdn.example.com/project/LOGO_main.png';
  const officialLogo = 'https://cdn.example.com/project/corales-emblema.png';

  assert.equal(
    resolveProjectLogo({ bannerImageUrl: bannerNamedLogo, mainImageUrl: mainNamedLogo }),
    null
  );
  assert.equal(
    resolveProjectLogo({
      bannerImageUrl: bannerNamedLogo,
      mainImageUrl: mainNamedLogo,
      logoUrl: officialLogo,
    }),
    officialLogo
  );
});

test('Usa fallback explícito únicamente cuando no hay BANNER_IMAGE, MAIN_IMAGE ni galleryUrls', () => {
  assert.equal(resolveProjectHeroImage({}), FALLBACK_PROJECT_IMAGE);
  assert.equal(resolveProjectCardImage({}), FALLBACK_PROJECT_IMAGE);
  assert.equal(resolveProjectLogo({}), null);
});

test('Usa galleryUrls[0] como respaldo cuando faltan MAIN_IMAGE y BANNER_IMAGE, manteniendo prioridad y logo separado', () => {
  const g1 = 'https://xvderakdvfvmnuczamla.supabase.co/storage/v1/object/public/media/project/g1.webp';
  const g2 = 'https://xvderakdvfvmnuczamla.supabase.co/storage/v1/object/public/media/project/g2.webp';
  const main = 'https://xvderakdvfvmnuczamla.supabase.co/storage/v1/object/public/media/project/main.webp';
  const banner = 'https://xvderakdvfvmnuczamla.supabase.co/storage/v1/object/public/media/project/banner.webp';

  assert.equal(resolveProjectHeroImage({ galleryUrls: [g1, g2] }), g1);
  assert.equal(resolveProjectCardImage({ galleryUrls: [g1, g2] }), g1);
  assert.equal(resolveProjectLogo({ galleryUrls: [g1, g2] }), null);

  assert.equal(resolveProjectHeroImage({ bannerImageUrl: banner, mainImageUrl: main, galleryUrls: [g1] }), banner);
  assert.equal(resolveProjectCardImage({ bannerImageUrl: banner, mainImageUrl: main, galleryUrls: [g1] }), main);
});
