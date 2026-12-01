import { exigirUsuario } from "@/lib/auth";
import { pedidosPendentes } from "@/lib/pedidos";
import { CabecalhoPagina, Vazio } from "@/components/basicos";
import { ListaPedidos } from "@/components/ListaPedidos";

export const metadata = { title: "Pedidos de acesso" };

export default async function PaginaPedidos() {
  const u = await exigirUsuario();
  const pedidos = await pedidosPendentes(u);
  return (
    <div className="coluna-estreita">
      <CabecalhoPagina
        titulo={
          <>
            Pedidos de <b>acesso</b>
          </>
        }
        apoio="Pessoas de outros setores pedindo para ver processos que você cuida. Liberar compartilha o processo com o setor inteiro de quem pediu."
      />
      {pedidos.length ? (
        <ListaPedidos pedidos={pedidos} />
      ) : (
        <Vazio titulo="Nenhum pedido esperando resposta">
          <p>Quando alguém de outro setor pedir acesso a um processo que você cuida, o pedido aparece aqui.</p>
        </Vazio>
      )}
    </div>
  );
}
