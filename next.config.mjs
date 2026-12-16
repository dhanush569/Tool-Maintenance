/** @type {import('next').NextConfig} */

// Only the app's own Supabase project may be contacted from the browser.
const supabase = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
const supabaseWs = supabase.replace(/^https:/, 'wss:');

const csp = [
  "default-src 'self'",
  // Next.js needs inline scripts for hydration
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  `connect-src 'self' ${supabase} ${supabaseWs}`.trim(),
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
];

const nextConfig = {
  poweredByHeader: false,
  async headers() {
    const headers = [...securityHeaders];
    // The dev server needs eval for hot reload, so CSP applies to production builds only
    if (process.env.NODE_ENV === 'production') headers.push({ key: 'Content-Security-Policy', value: csp });
    return [{ source: '/:path*', headers }];
  },
};

export default nextConfig;