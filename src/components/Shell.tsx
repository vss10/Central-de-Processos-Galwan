"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { sair } from "@/lib/acoes/sessao";
import { estiloSetor } from "@/lib/cores";
import { Icone, type NomeIcone } from "./Icone";
import { Avatar } from "./basicos";
import { BuscaRapida } from "./BuscaRapida";
import { PrenderFoco } from "./useCamada";

type Props = {
  usuario: { nome: string; email: string; papel: string; setor: string; cargo: string };
  setores: { slug: string; nome: string; cor: string; total: number }[];
  pedidos: number; // pedidos de acesso esperando resposta desta pessoa
  // Revisões dos processos que a pessoa cuida: o número no menu conta as vencidas.
  painel: { sempre: boolean; pendentes: number; vencidas: number };
  children: ReactNode;
};

export function Shell({ usuario, setores, pedidos, painel, children }: Props) {
  const caminho = usePathname();
  const [menuAberto, setMenuAberto] = useState(false);
  const [buscaAberta, setBuscaAberta] = useState(false);
  const lateral = useRef<HTMLElement>(null);

  useEffect(() => setMenuAberto(false), [caminho]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setBuscaAberta((a) => !a);
      }
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, []);

  const ativo = (href: string) => {
    if (href === "/") return caminho === "/";
    if (href === "/processos") {
      return caminho.startsWith("/processos") && caminho !== "/processos/novo" && !caminho.startsWith("/processos/importar");
    }
    return caminho.startsWith(href);
  };
  const item = (href: string, icone: NomeIcone, rotulo: string) => (
    <Link href={href} className="nav-item" aria-current={ativo(href) ? "page" : undefined}>
      <Icone nome={icone} /> {rotulo}
    </Link>
  );

  return (
    <div className="app">
      <a href="#conteudo" className="pular-conteudo">
        Pular para o conteúdo
      </a>
      <aside ref={lateral} className="lateral" id="menu-lateral" data-aberta={menuAberto}>
        <div className="lateral-topo">
          {/* Fora do Tab: o "Início" do menu, logo abaixo, leva ao mesmo lugar. */}
          <Link href="/" aria-label="Início" tabIndex={-1}>
            <img src="/marca/logo-galwan-branco.png" alt="Galwan" />
          </Link>
          <div className="lateral-nome">Central de Processos</div>
        </div>
        <nav className="lateral-nav" aria-label="Principal">
          {item("/", "inicio", "Início")}
          {item("/processos", "processos", "Todos os processos")}
          {item("/aplicacoes", "aplicacao", "Aplicações")}
          {item("/processos/novo", "mais", "Documentar processo")}
          {item("/processos/importar", "importar", "Importar processo")}
          {/* Só aparece quando há o que responder (ou na própria página, para o item não sumir
              debaixo de quem acabou de responder o último). */}
          {(pedidos > 0 || caminho === "/pedidos") && (
            <Link href="/pedidos" className="nav-item" aria-current={ativo("/pedidos") ? "page" : undefined}>
              <Icone nome="cadeado" /> Pedidos de acesso
              {pedidos > 0 && (
                <span className="nav-contagem nav-alerta" aria-label={`${pedidos} esperando resposta`}>
                  {pedidos}
                </span>
              )}
            </Link>
          )}
          {(painel.sempre || painel.pendentes > 0 || caminho === "/painel") && (
            <Link href="/painel" className="nav-item" aria-current={ativo("/painel") ? "page" : undefined}>
              <Icone nome="bandeira" /> Painel
              {painel.vencidas > 0 && (
                <span className="nav-contagem nav-alerta" aria-label={`${painel.vencidas} ${painel.vencidas === 1 ? "revisão vencida" : "revisões vencidas"}`}>
                  {painel.vencidas}
                </span>
              )}
            </Link>
          )}

          <div className="nav-grupo">Setores</div>
          {setores.map((s) => (
            <Link
              key={s.slug}
              href={`/setores/${s.slug}`}
              className="nav-item"
              aria-current={caminho === `/setores/${s.slug}` ? "page" : undefined}
              style={estiloSetor(s.cor)}
            >
              <span className="nav-setor-ponto" /> {s.nome}
              <span className="nav-contagem">{s.total || ""}</span>
            </Link>
          ))}

          {usuario.papel === "ADMIN" && (
            <>
              <div className="nav-grupo">Administração</div>
              {item("/admin/usuarios", "usuarios", "Pessoas e acessos")}
              {item("/admin/setores", "setores", "Setores")}
              {item("/admin/registro", "historico", "Registro de atividades")}
            </>
          )}
        </nav>
        <div className="lateral-rodape">
          <Link href="/perfil" className="pessoa">
            <Avatar nome={usuario.nome} />
            <span className="pessoa-texto">
              <div className="pessoa-nome">{usuario.nome}</div>
              <div className="pessoa-info">{usuario.setor}</div>
            </span>
          </Link>
        </div>
      </aside>

      <div className="principal">
        <header className="barra-topo">
          <button
            type="button"
            className="btn btn-fantasma btn-icone botao-menu"
            onClick={() => setMenuAberto((a) => !a)}
            aria-label={menuAberto ? "Fechar menu" : "Abrir menu"}
            aria-expanded={menuAberto}
            aria-controls="menu-lateral"
          >
            <Icone nome="menu" />
          </button>
          <button type="button" className="busca-gatilho" onClick={() => setBuscaAberta(true)} aria-keyshortcuts="Control+K">
            <Icone nome="busca" />
            <span>Buscar processo, código ou assunto…</span>
            <kbd className="tecla">Ctrl K</kbd>
          </button>
          <div className="topo-acoes">
            <Link href="/processos/novo" className="btn btn-tonal btn-sm" aria-label="Documentar processo">
              <Icone nome="mais" tamanho={16} /> <span>Documentar processo</span>
            </Link>
            <form action={sair}>
              <button className="btn btn-fantasma btn-icone btn-sm" title="Sair" aria-label="Sair">
                <Icone nome="sair" />
              </button>
            </form>
          </div>
        </header>
        <main id="conteudo" className="conteudo" tabIndex={-1}>
          {children}
        </main>
      </div>

      {menuAberto && (
        <>
          <div className="gaveta-fundo menu-fundo" onClick={() => setMenuAberto(false)} />
          <PrenderFoco alvo={lateral} aoFechar={() => setMenuAberto(false)} focoInicial=".nav-item" />
        </>
      )}
      {buscaAberta && <BuscaRapida aoFechar={() => setBuscaAberta(false)} />}
    </div>
  );
}
