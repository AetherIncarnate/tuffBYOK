/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Zero-config Vercel deployment: the app is fully client-side except the
  // optional stateless /api/proxy CORS forwarder.
  experimental: { serverComponentsExternalPackages: [] },
};
export default nextConfig;
