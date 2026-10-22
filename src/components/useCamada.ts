"use client";

// Comportamento comum das camadas sobrepostas (modal, busca rápida, gaveta de etapa):
// - leva o foco para dentro ao abrir e devolve a quem abriu ao fechar;
// - prende o Tab dentro da camada;
// - Esc fecha só a camada de cima (uma gaveta com um modal aberto por cima não fecha junto);
// - trava a rolagem da página enquanto houver qualquer camada aberta.
import { useEffect, useRef, type RefObject } from "react";

const pilha: symbol[] = [];

export const camadaAberta = () => pilha.length > 0;

const FOCAVEIS =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function useCamada(
  ref: RefObject<HTMLElement | null>,
  aoFechar: () => void,
  opcoes: { focoInicial?: string; travarRolagem?: boolean } = {},
) {
  // A função de fechar muda a cada render de quem usa; guardada aqui, o efeito roda uma vez só.
  const fechar = useRef(aoFechar);
  fechar.current = aoFechar;
  const { focoInicial, travarRolagem = true } = opcoes;

  useEffect(() => {
    const id = Symbol("camada");
    pilha.push(id);
    const doTopo = () => pilha[pilha.length - 1] === id;
    const anterior = document.activeElement as HTMLElement | null;
    const raiz = ref.current;

    const primeiro =
      (focoInicial && raiz?.querySelector<HTMLElement>(focoInicial)) ||
      raiz?.querySelector<HTMLElement>("input, select, textarea, button:not([data-fechar])") ||
      raiz;
    primeiro?.focus();

    const tecla = (e: KeyboardEvent) => {
      if (!doTopo() || !raiz) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        fechar.current();
        return;
      }
      if (e.key !== "Tab") return;
      const itens = [...raiz.querySelectorAll<HTMLElement>(FOCAVEIS)].filter((el) => el.offsetParent !== null && el.tabIndex >= 0);
      if (!itens.length) return e.preventDefault();
      const [inicio, fim] = [itens[0], itens[itens.length - 1]];
      const dentro = raiz.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === inicio || !dentro)) {
        e.preventDefault();
        fim.focus();
      } else if (!e.shiftKey && (document.activeElement === fim || !dentro)) {
        e.preventDefault();
        inicio.focus();
      }
    };
    document.addEventListener("keydown", tecla);
    if (travarRolagem) document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", tecla);
      pilha.splice(pilha.indexOf(id), 1);
      if (!pilha.length) document.body.style.overflow = "";
      if (anterior?.isConnected) anterior.focus();
    };
  }, [ref, focoInicial, travarRolagem]);
}

// Para uma camada que já existe na página e só abre e fecha (o menu lateral do celular): o foco
// fica preso nela enquanto este componente estiver montado.
export function PrenderFoco({
  alvo,
  aoFechar,
  focoInicial,
}: {
  alvo: RefObject<HTMLElement | null>;
  aoFechar: () => void;
  focoInicial?: string;
}) {
  useCamada(alvo, aoFechar, { focoInicial });
  return null;
}

// Atalhos de página (setas para trocar de etapa etc.) não devem agir enquanto a pessoa
// digita num campo ou quando há uma camada aberta por cima.
export function atalhoPermitido(e: KeyboardEvent, camadasPermitidas = 0) {
  if ((e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]")) return false;
  return pilha.length <= camadasPermitidas;
}
