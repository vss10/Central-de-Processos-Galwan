// Enquanto a página carrega (árvore de subprocessos, comparação de versões etc.): o esqueleto
// do cabeçalho e de alguns blocos, no lugar de uma tela parada.
export default function Carregando() {
  return (
    <div className="esqueleto-pagina" role="status" aria-live="polite">
      <span className="sr-only">Carregando…</span>
      <div className="esqueleto esqueleto-trilha" />
      <div className="esqueleto esqueleto-titulo" />
      <div className="esqueleto esqueleto-marcador" />
      <div className="esqueleto-grade">
        {[0, 1, 2].map((i) => (
          <div key={i} className="esqueleto esqueleto-bloco" />
        ))}
      </div>
    </div>
  );
}
