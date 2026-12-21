/** @type {import('next').NextConfig} */
const nextConfig = {
  images: { unoptimized: true },
  serverExternalPackages: ["@prisma/client", ".prisma/client"],
  // Docker image uses the standalone server; Hostinger Node.js hosting and Vercel use `next start`
  ...(process.env.NEXT_OUTPUT === "standalone" ? { output: "standalone" } : {}),
};
export default nextConfig;
