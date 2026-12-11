/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    outputFileTracingIncludes: {
      "/api/**": ["./public/formatos_institucionales/**/*"],
    },
  },
};

export default nextConfig;
