import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Para a imagem Docker da VPS (Dockerfile): o build traz só o que o servidor precisa. O
  // "next start" do notebook continua funcionando, só avisa no log.
  output: "standalone",
  // Ninguém de fora precisa saber que é Next.js.
  poweredByHeader: false,
  // A Central não usa next/image. Desligado, o /_next/image responde 404 em vez de redimensionar
  // imagens para qualquer um, sem login, enchendo o cache na memória do container.
  images: { unoptimized: true },
  serverExternalPackages: ["bcryptjs"],
  experimental: {
    serverActions: { bodySizeLimit: "4mb" },
  },
};

export default nextConfig;
