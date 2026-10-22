import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["bcryptjs"],
  experimental: {
    serverActions: { bodySizeLimit: "4mb" },
    // Com middleware, o Next só repassa os primeiros 10 MB do corpo de cada requisição. Sem isto,
    // anexos de mais de 10 MB (o limite é 50) e importações de até 100 MB chegariam cortados.
    middlewareClientMaxBodySize: "110mb",
  },
};

export default nextConfig;
