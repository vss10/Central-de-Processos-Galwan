// Enquanto a página carrega (árvore de subprocessos, comparação de versões etc.): o esqueleto
// do cabeçalho e de alguns blocos, no lugar de uma tela parada.
export default function Carregando() {
  return (
    <div className="esqueleto-pagina" role="status" aria-live="polite">
      <span className="sr-only">Carregando…</span>
      <div className="esqueleto" style={{ width: 120, height: 12 }} />
      <div className="esqueleto" style={{ width: "min(520px, 80%)", height: 34, marginTop: 14 }} />
      <div className="esqueleto" style={{ width: 52, height: 3, marginTop: 14 }} />
      <div className="esqueleto-grade">
        {[0, 1, 2].map((i) => (
          <div key={i} className="esqueleto esqueleto-bloco" />
        ))}
      </div>
    </div>
  );
}
