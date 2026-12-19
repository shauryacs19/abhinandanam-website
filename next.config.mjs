/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export', // static HTML in out/; the booking API runs beside it as Cloudflare Pages Functions
  trailingSlash: true, // /hotels/abhinandanam/ -> /hotels/abhinandanam/index.html (works on plain S3)
  images: { unoptimized: true }, // we ship pre-built WebP + srcset ourselves
  poweredByHeader: false,
  reactStrictMode: true,
};

// `npm run dev` (port 3000) has no API of its own: forward /api/* to the booking API from
// `npx wrangler pages dev out --port 8788` (see BOOKING-SETUP.md). Dev only; static export ignores it.
if (process.env.NODE_ENV === 'development') {
  nextConfig.skipTrailingSlashRedirect = true;
  nextConfig.rewrites = async () => [{ source: '/api/:path*', destination: 'http://localhost:8788/api/:path*' }];
}

export default nextConfig;
