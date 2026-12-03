// Ícones geométricos com terminações quadradas, no espírito da iconografia Galwan.
import type { ReactNode } from "react";

const ICONES = {
  inicio: (
    <>
      <path d="M3.5 11 12 4l8.5 7" />
      <path d="M6 9.5V20h12V9.5" />
      <path d="M10 20v-6h4v6" />
    </>
  ),
  processos: (
    <>
      <path d="M12 3 3 8l9 5 9-5-9-5Z" />
      <path d="m3 12.5 9 5 9-5" />
      <path d="m3 17 9 5 9-5" />
    </>
  ),
  setores: (
    <>
      <path d="M3 3h7.5v7.5H3zM13.5 3H21v7.5h-7.5zM3 13.5h7.5V21H3zM13.5 13.5H21V21h-7.5z" />
    </>
  ),
  usuarios: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c0-3.6 2.9-6.5 6.5-6.5s6.5 2.9 6.5 6.5" />
      <path d="M15.5 4.6a3.5 3.5 0 0 1 0 6.8" />
      <path d="M18 14c2.2.8 3.5 3.1 3.5 6" />
    </>
  ),
  escudo: <path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6l-8-3Z" />,
  busca: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.5 15.5 5 5" />
    </>
  ),
  mais: <path d="M12 5v14M5 12h14" />,
  menos: <path d="M5 12h14" />,
  "seta-direita": <path d="M4 12h15M13 6l6 6-6 6" />,
  "seta-esquerda": <path d="M20 12H5M11 6l-6 6 6 6" />,
  "chevron-baixo": <path d="m6 9 6 6 6-6" />,
  "chevron-cima": <path d="m6 15 6-6 6 6" />,
  "chevron-direita": <path d="m9 6 6 6-6 6" />,
  "chevron-esquerda": <path d="m15 6-6 6 6 6" />,
  editar: (
    <>
      <path d="M4 20h4L19 9l-4-4L4 16v4Z" />
      <path d="m13 7 4 4" />
    </>
  ),
  executar: <path d="M7 4v16l13-8L7 4Z" />,
  relogio: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7v5l3 3" />
    </>
  ),
  arquivo: (
    <>
      <path d="M6 3h8l4 4v14H6V3Z" />
      <path d="M14 3v4h4" />
    </>
  ),
  importar: (
    <>
      <path d="M12 3v11" />
      <path d="m7.5 9.5 4.5 4.5 4.5-4.5" />
      <path d="M4 15v5h16v-5" />
    </>
  ),
  documento: (
    <>
      <path d="M5 3h14v18H5z" />
      <path d="M9 8h6M9 12h6M9 16h3" />
    </>
  ),
  skill: <path d="m12 3 2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3Z" />,
  modelo: <path d="M4 4h16v5H4zM4 13h7v7H4zM15 13h5v7h-5z" />,
  link: (
    <>
      <path d="m10 14 4-4" />
      <path d="M8.5 11.5 6 14a3.5 3.5 0 0 0 5 5l2.5-2.5" />
      <path d="M15.5 12.5 18 10a3.5 3.5 0 0 0-5-5l-2.5 2.5" />
    </>
  ),
  baixar: <path d="M12 4v11M7 10l5 5 5-5M4 20h16" />,
  enviar: <path d="M12 16V5M7 10l5-5 5 5M4 20h16" />,
  cadeado: (
    <>
      <path d="M5 11h14v10H5z" />
      <path d="M8 11V7.5a4 4 0 0 1 8 0V11" />
    </>
  ),
  olho: (
    <>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  "olho-fechado": (
    <>
      <path d="M4.5 8.5C3 10.2 2 12 2 12s3.5 7 10 7c1.8 0 3.4-.5 4.7-1.3M9 5.4C9.9 5.1 10.9 5 12 5c6.5 0 10 7 10 7s-.9 1.8-2.5 3.6" />
      <path d="M3 3l18 18" />
    </>
  ),
  globo: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3c2.4 2.5 3.6 5.5 3.6 9s-1.2 6.5-3.6 9c-2.4-2.5-3.6-5.5-3.6-9S9.6 5.5 12 3Z" />
    </>
  ),
  compartilhar: (
    <>
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="18" cy="5.5" r="2.5" />
      <circle cx="18" cy="18.5" r="2.5" />
      <path d="m8.3 10.8 7.4-4M8.3 13.2l7.4 4" />
    </>
  ),
  sair: (
    <>
      <path d="M14 4h6v16h-6" />
      <path d="m9 8-4 4 4 4M5 12h11" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  fechar: <path d="M6 6l12 12M18 6 6 18" />,
  arrastar: (
    <path
      d="M8 5h2.5v2.5H8zM13.5 5H16v2.5h-2.5zM8 10.75h2.5v2.5H8zM13.5 10.75H16v2.5h-2.5zM8 16.5h2.5V19H8zM13.5 16.5H16V19h-2.5z"
      fill="currentColor"
      stroke="none"
    />
  ),
  lixeira: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />,
  "mais-acoes": <path d="M4.5 10.75h2.5v2.5h-2.5zM10.75 10.75h2.5v2.5h-2.5zM17 10.75h2.5v2.5H17z" fill="currentColor" />,
  galhos: (
    <>
      <path d="M12 21v-8" />
      <path d="m12 13-5.5-5.5" />
      <path d="m12 13 5.5-5.5" />
      <path d="M3.5 3.5h4v4h-4zM16.5 3.5h4v4h-4z" />
    </>
  ),
  subprocesso: (
    <>
      <path d="M8 8h13v13H8z" />
      <path d="M3 16V3h13" />
      <path d="M12 14.5h5" />
    </>
  ),
  fluxo: (
    <>
      <path d="M4 3h7v5H4zM13 16h7v5h-7z" />
      <path d="M7.5 8v4.5h9V16" />
    </>
  ),
  raias: <path d="M3 4h18v16H3zM3 9.33h18M3 14.66h18M8 4v16" />,
  comparar: <path d="M4 5h7v14H4zM13 5h7v14h-7zM6.5 9h2M15.5 9h2M15.5 13h2" />,
  copiar: (
    <>
      <path d="M8 8h12v12H8z" />
      <path d="M4 16V4h12" />
    </>
  ),
  alerta: (
    <>
      <path d="M12 3 2 20h20L12 3Z" />
      <path d="M12 10v4M12 17v.5" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v6M12 7.5V8" />
    </>
  ),
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  pessoa: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" />
    </>
  ),
  bandeira: <path d="M5 21V4h13l-2.5 4.5L18 13H5" />,
  aplicacao: (
    <>
      <path d="M3.5 4.5h17v15h-17z" />
      <path d="M3.5 9h17" />
      <path d="M6.5 6.75h1.5M10 6.75h1.5" />
    </>
  ),
  externo: (
    <>
      <path d="M13.5 4.5h6v6" />
      <path d="m19.5 4.5-8 8" />
      <path d="M17.5 13.5v6h-13v-13h6" />
    </>
  ),
  imagem: (
    <>
      <path d="M3 5h18v14H3z" />
      <path d="m3 16 5-5 4 4 3-3 6 6" />
      <circle cx="16" cy="9" r="1.5" />
    </>
  ),
  ferramenta: (
    <>
      <path d="M7 7h10v10H7z" />
      <path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4" />
    </>
  ),
  arquivar: <path d="M3 4h18v5H3zM5 9v11h14V9M10 13h4" />,
  "tela-cheia": <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
  "sair-tela-cheia": <path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" />,
  reiniciar: (
    <>
      <path d="M4 12a8 8 0 1 0 2.4-5.7" />
      <path d="M4 4v4.5h4.5" />
    </>
  ),
  historico: (
    <>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" />
      <path d="M3.5 4v4.5H8" />
      <path d="M12 8v4.5l3 2" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type NomeIcone = keyof typeof ICONES;

export function Icone({
  nome,
  tamanho = 18,
  className,
  titulo,
}: {
  nome: NomeIcone;
  tamanho?: number;
  className?: string;
  titulo?: string;
}) {
  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="square"
      strokeLinejoin="miter"
      className={className}
      aria-hidden={titulo ? undefined : true}
      role={titulo ? "img" : undefined}
    >
      {titulo && <title>{titulo}</title>}
      {ICONES[nome]}
    </svg>
  );
}
