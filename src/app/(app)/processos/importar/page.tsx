import { exigirUsuario } from "@/lib/auth";
import { CabecalhoPagina } from "@/components/basicos";
import { Icone } from "@/components/Icone";
import { ImportarProcesso } from "@/components/ImportarProcesso";

export const metadata = { title: "Importar processo" };

export default async function PaginaImportar() {
  await exigirUsuario();

  return (
    <div className="importar">
      <CabecalhoPagina
        titulo={
          <>
            Importar <b>processo</b>
          </>
        }
        apoio="Traga um processo descrito em arquivo, por exemplo um que outro Claude preparou. A Central confere o arquivo e abre o editor já preenchido para você revisar e salvar."
      />

      <section className="cartao cartao-corpo importar-passos">
        <h2 className="titulo-secao">Como preparar o arquivo</h2>
        <ol className="lista-passos">
          <li>
            <b>Baixe as instruções</b> e entregue ao Claude, junto com a descrição do processo e os documentos, modelos e prints que
            ele usa.
          </li>
          <li>
            <b>O Claude gera um .zip</b> com o processo.json e a pasta de arquivos, ou só o processo.json, se não houver arquivos.
          </li>
          <li>
            <b>Envie o arquivo aqui.</b> Se algo estiver errado, a Central diz onde. Se estiver certo, o editor abre preenchido, e
            nada é gravado até você salvar.
          </li>
        </ol>
        <div className="grupo-botoes">
          <a href="/api/importar/instrucoes" className="btn btn-secundario" download>
            <Icone nome="documento" tamanho={16} /> Baixar instruções para o Claude
          </a>
        </div>
        <p className="suave">As instruções já trazem a lista atual de setores e os processos que você pode encaixar como subprocesso.</p>
      </section>

      <ImportarProcesso />
    </div>
  );
}
