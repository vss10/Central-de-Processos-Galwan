"use client";

// Proteção contra sair de uma tela com alterações não salvas. O aviso do navegador
// (beforeunload) só cobre fechar a aba e recarregar; aqui cobrimos também a navegação
// interna — links, a barra lateral e a busca rápida.
import { useEffect } from "react";

let aviso: string | null = null;

export function podeSair() {
  return !aviso || window.confirm(aviso);
}

export function useSaidaProtegida(ativa: boolean, mensagem: string) {
  useEffect(() => {
    if (!ativa) return;
    aviso = mensagem;

    const aoDescarregar = (e: BeforeUnloadEvent) => e.preventDefault();
    // Fase de captura: decide antes de o <Link> do Next navegar.
    const aoClicar = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const destino = new URL(a.href, location.href);
      if (destino.origin !== location.origin || destino.pathname === location.pathname) return;
      if (!podeSair()) {
        e.preventDefault();
        e.stopPropagation();
      } else {
        aviso = null;
      }
    };

    window.addEventListener("beforeunload", aoDescarregar);
    document.addEventListener("click", aoClicar, true);
    return () => {
      aviso = null;
      window.removeEventListener("beforeunload", aoDescarregar);
      document.removeEventListener("click", aoClicar, true);
    };
  }, [ativa, mensagem]);
}
