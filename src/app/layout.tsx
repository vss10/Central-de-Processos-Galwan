import type { Metadata } from "next";
import { Titillium_Web } from "next/font/google";
import "./globals.css";
import "./processo.css";

const titillium = Titillium_Web({
  subsets: ["latin"],
  weight: ["200", "300", "400", "600", "700"],
  variable: "--font-titillium",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Central de Processos · Galwan", template: "%s · Central de Processos Galwan" },
  description: "Como a Galwan trabalha: os processos de cada setor, etapa por etapa, com histórico e tudo o que é preciso para executá-los.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={titillium.variable}>
      <body>{children}</body>
    </html>
  );
}
