import type { NextConfig } from "next";
import path from "path";

if (process.env.USE_MOCK_FONTS === "true" && !process.env.NEXT_FONT_GOOGLE_MOCKED_RESPONSES) {
  try {
    process.env.NEXT_FONT_GOOGLE_MOCKED_RESPONSES = path.resolve(process.cwd(), "mock-fonts.js");
  } catch {}
}

function resolveApiOrigin(isDev: boolean): string {
  const raw = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "";
    }
    const hostname = parsed.hostname.toLowerCase();
    if (
      !isDev &&
      (hostname === "localhost" ||
        hostname === "127.0.0.1" ||
        hostname === "::1" ||
        hostname === "[::1]")
    ) {
      return "";
    }
    return parsed.origin;
  } catch {
    return "";
  }
}

function buildContentSecurityPolicy(): string {
  const isDev = process.env.NODE_ENV === "development";
  const apiOrigin = resolveApiOrigin(isDev);
  const connectSources = Array.from(
    new Set(
      [
        "'self'",
        ...(isDev ? ["http://localhost:8080", "http://127.0.0.1:8080"] : []),
        "https://inmobiliaria-api-uzy2.onrender.com",
        ...(apiOrigin ? [apiOrigin] : []),
        "https://xvderakdvfvmnuczamla.supabase.co",
        "https://*.supabase.co",
        "https://challenges.cloudflare.com",
        "https://www.google-analytics.com",
        "https://*.google-analytics.com",
        "https://*.analytics.google.com",
        "https://www.googletagmanager.com",
      ].filter(Boolean)
    )
  ).join(" ");

  const devLocalMediaSources = isDev ? " http://localhost:8080 http://127.0.0.1:8080" : "";

  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://challenges.cloudflare.com https://www.googletagmanager.com`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    `img-src 'self' blob: data:${devLocalMediaSources} https://images.unsplash.com https://xvderakdvfvmnuczamla.supabase.co https://*.supabase.co https://www.transparenttextures.com https://www.google-analytics.com https://*.google-analytics.com https://www.googletagmanager.com`,
    `media-src 'self' blob: data:${devLocalMediaSources} https://xvderakdvfvmnuczamla.supabase.co https://*.supabase.co`,
    "font-src 'self' data: https://fonts.gstatic.com",
    `connect-src ${connectSources}`,
    "frame-src 'self' https://challenges.cloudflare.com https://www.google.com https://maps.google.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ];

  return `${directives.join("; ")};`;
}

const isDevEnv = process.env.NODE_ENV === "development";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      ...(isDevEnv
        ? [
            {
              protocol: 'http' as const,
              hostname: '127.0.0.1',
              port: '8080',
              pathname: '/api/v1/public/local-storage/**',
            },
            {
              protocol: 'http' as const,
              hostname: 'localhost',
              port: '8080',
              pathname: '/api/v1/public/local-storage/**',
            },
          ]
        : []),
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'xvderakdvfvmnuczamla.supabase.co',
        port: '',
        pathname: '/**',
      },
    ],
  },
  async redirects() {
    return [
      {
        source: '/contacto',
        destination: '/#contacto',
        permanent: false,
      },
      {
        source: '/nosotros',
        destination: '/#nosotros',
        permanent: false,
      },
      {
        source: '/servicios',
        destination: '/#servicios',
        permanent: false,
      },
      {
        source: '/ubicacion',
        destination: '/#ubicacion',
        permanent: false,
      },
      {
        source: '/proyectos/condominio-campestre-corales-del-viento',
        destination: '/proyectos/corales-del-viento',
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'on'
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload'
          },
          {
            key: 'X-Frame-Options',
            value: 'SAMEORIGIN'
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff'
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin'
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()'
          },
          {
            key: 'Content-Security-Policy',
            value: buildContentSecurityPolicy()
          }
        ]
      }
    ];
  }
};

export default nextConfig;
