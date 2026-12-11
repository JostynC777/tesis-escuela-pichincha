/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    serverComponentsExternalPackages: ["pdf-parse", "mammoth"],
    outputFileTracingIncludes: {
      "/api/**": ["./public/formatos_institucionales/**/*"],
    },
  },
};

export default nextConfig;
