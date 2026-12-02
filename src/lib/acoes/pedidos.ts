"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { exigirUsuario } from "../auth";
import { dataHora } from "../formatos";
import {
  podeEditar,
  podeEditarAplicacao,
  podeSaberQueAplicacaoExiste,
  podeSaberQueExiste,
  podeVer,
  podeVerAplicacao,
} from "../permissoes";
import { avisoJaPedido, gestoresDosSetores, juntarComE } from "../texto";
import type { Resultado } from "../tipos";

// Um pedido por setor: se alguém do setor já pediu e ninguém respondeu, quem pede de novo só fica
// sabendo disso, para quem cuida do processo não receber o mesmo pedido várias vezes.
export async function pedirAcesso(processoId: string): Promise<Resultado<{ mensagem: string }>> {
  const u = await exigirUsuario();
  const p = await db.processo.findUnique({
    where: { id: processoId },
    include: { setor: { select: { nome: true } }, compartilhamentos: { select: { setorId: true } } },
  });
  // O oculto responde como inexistente, como na página do processo.
  if (!p || !podeSaberQueExiste(u, p)) return { ok: false, erro: "Processo não encontrado." };
  if (podeVer(u, p)) return { ok: false, erro: "Você já tem acesso a este processo." };

  const aberto = await db.pedidoAcesso.findFirst({
    where: { processoId: p.id, setorId: u.setorId, status: "PENDENTE" },
    include: { solicitante: { select: { id: true, nome: true } } },
  });
  if (aberto) {
    const quem = aberto.solicitante.id === u.id ? null : aberto.solicitante.nome;
    return { ok: true, mensagem: avisoJaPedido(quem, u.setor.nome, dataHora(aberto.criadoEm), p.setor.nome) };
  }

  await db.$transaction([
    db.pedidoAcesso.create({ data: { processoId: p.id, setorId: u.setorId, solicitanteId: u.id } }),
    db.evento.create({
      data: { tipo: "PEDIU_ACESSO", processoId: p.id, usuarioId: u.id, descricao: `pediu acesso para o setor ${u.setor.nome}` },
    }),
  ]);
  revalidatePath("/", "layout");
  return { ok: true, mensagem: `Pedido enviado. Ele aparece para o responsável e o gestor do setor ${p.setor.nome} na Central.` };
}

// Aprovar compartilha o processo com o setor de quem pediu, como o painel Acesso faz; responde
// quem pode mudar o acesso do processo.
export async function responderPedido(pedidoId: string, aprovar: boolean): Promise<Resultado> {
  const u = await exigirUsuario();
  const pedido = await db.pedidoAcesso.findUnique({
    where: { id: pedidoId },
    include: {
      processo: { include: { compartilhamentos: { select: { setorId: true } } } },
      setor: { select: { nome: true } },
      solicitante: { select: { nome: true } },
    },
  });
  if (!pedido) return { ok: false, erro: "Pedido não encontrado." };
  if (!podeEditar(u, pedido.processo)) return { ok: false, erro: "Você não pode liberar o acesso deste processo." };
  if (pedido.status !== "PENDENTE") return { ok: false, erro: "Este pedido já foi respondido." };

  const resposta = { status: aprovar ? "APROVADO" : "RECUSADO", respondidoPorId: u.id, respondidoEm: new Date() };
  const chave = { processoId: pedido.processoId, setorId: pedido.setorId };
  const respondido = await db.$transaction(async (tx) => {
    // A troca de status só vale se o pedido ainda estiver pendente: duas pessoas respondendo ao
    // mesmo tempo não liberam nem registram duas vezes.
    const marcado = await tx.pedidoAcesso.updateMany({ where: { id: pedido.id, status: "PENDENTE" }, data: resposta });
    if (!marcado.count) return false;
    if (aprovar) {
      await tx.compartilhamento.upsert({ where: { processoId_setorId: chave }, create: { ...chave, criadoPorId: u.id }, update: {} });
      // Outros pedidos do mesmo setor que tenham ficado abertos são atendidos junto.
      await tx.pedidoAcesso.updateMany({ where: { ...chave, status: "PENDENTE" }, data: resposta });
    }
    await tx.evento.create({
      data: {
        tipo: "ACESSO",
        processoId: pedido.processoId,
        usuarioId: u.id,
        descricao: aprovar
          ? `liberou o acesso ao setor ${pedido.setor.nome}, a pedido de ${pedido.solicitante.nome}`
          : `recusou o pedido de acesso do setor ${pedido.setor.nome}, feito por ${pedido.solicitante.nome}`,
      },
    });
    return true;
  });
  if (!respondido) return { ok: false, erro: "Este pedido já foi respondido." };
  revalidatePath("/", "layout");
  return { ok: true };
}

// Os setores que usam a aplicação, com o nome, na ordem do menu de setores.
const usadaPorComNome = {
  select: { setorId: true, setor: { select: { nome: true } } },
  orderBy: [{ setor: { ordem: "asc" } }, { setor: { nome: "asc" } }],
} satisfies Prisma.Aplicacao$usadaPorArgs;
const nomesDe = (usadaPor: { setor: { nome: string } }[]) => usadaPor.map((s) => s.setor.nome);

// Os mesmos pedidos, para aplicações: liberar mostra o link ao setor de quem pediu. O acesso dentro
// da aplicação (o login dela) continua sendo dado nela.
export async function pedirAcessoAplicacao(aplicacaoId: string): Promise<Resultado<{ mensagem: string }>> {
  const u = await exigirUsuario();
  const a = await db.aplicacao.findUnique({
    where: { id: aplicacaoId },
    include: { usadaPor: usadaPorComNome, compartilhamentos: { select: { setorId: true } } },
  });
  if (!a || !podeSaberQueAplicacaoExiste(u, a)) return { ok: false, erro: "Aplicação não encontrada." };
  if (podeVerAplicacao(u, a)) return { ok: false, erro: "Você já tem acesso a esta aplicação." };
  const usadaPor = nomesDe(a.usadaPor);

  const aberto = await db.pedidoAplicacao.findFirst({
    where: { aplicacaoId: a.id, setorId: u.setorId, status: "PENDENTE" },
    include: { solicitante: { select: { id: true, nome: true } } },
  });
  if (aberto) {
    const quem = aberto.solicitante.id === u.id ? null : aberto.solicitante.nome;
    return { ok: true, mensagem: avisoJaPedido(quem, u.setor.nome, dataHora(aberto.criadoEm), usadaPor, true) };
  }

  await db.$transaction([
    db.pedidoAplicacao.create({ data: { aplicacaoId: a.id, setorId: u.setorId, solicitanteId: u.id } }),
    db.evento.create({
      data: {
        tipo: "PEDIU_ACESSO_APLICACAO",
        usuarioId: u.id,
        descricao: `pediu acesso à aplicação ${a.nome}, usada por ${juntarComE(usadaPor)}, para o setor ${u.setor.nome}`,
      },
    }),
  ]);
  revalidatePath("/", "layout");
  return { ok: true, mensagem: `Pedido enviado. Ele aparece para ${gestoresDosSetores(usadaPor)} na Central.` };
}

export async function responderPedidoAplicacao(pedidoId: string, aprovar: boolean): Promise<Resultado> {
  const u = await exigirUsuario();
  const pedido = await db.pedidoAplicacao.findUnique({
    where: { id: pedidoId },
    include: {
      aplicacao: { include: { usadaPor: usadaPorComNome } },
      setor: { select: { nome: true } },
      solicitante: { select: { nome: true } },
    },
  });
  if (!pedido) return { ok: false, erro: "Pedido não encontrado." };
  if (!podeEditarAplicacao(u, pedido.aplicacao)) return { ok: false, erro: "Você não pode liberar o acesso desta aplicação." };
  if (pedido.status !== "PENDENTE") return { ok: false, erro: "Este pedido já foi respondido." };

  const resposta = { status: aprovar ? "APROVADO" : "RECUSADO", respondidoPorId: u.id, respondidoEm: new Date() };
  const chave = { aplicacaoId: pedido.aplicacaoId, setorId: pedido.setorId };
  const { nome } = pedido.aplicacao;
  const usadaPor = juntarComE(nomesDe(pedido.aplicacao.usadaPor));
  const respondido = await db.$transaction(async (tx) => {
    const marcado = await tx.pedidoAplicacao.updateMany({ where: { id: pedido.id, status: "PENDENTE" }, data: resposta });
    if (!marcado.count) return false;
    if (aprovar) {
      await tx.compartilhamentoAplicacao.upsert({
        where: { aplicacaoId_setorId: chave },
        create: { ...chave, criadoPorId: u.id },
        update: {},
      });
      await tx.pedidoAplicacao.updateMany({ where: { ...chave, status: "PENDENTE" }, data: resposta });
    }
    await tx.evento.create({
      data: {
        tipo: "APLICACAO_ACESSO",
        usuarioId: u.id,
        descricao: aprovar
          ? `liberou a aplicação ${nome}, usada por ${usadaPor}, para o setor ${pedido.setor.nome}, a pedido de ${pedido.solicitante.nome}`
          : `recusou o pedido de acesso à aplicação ${nome}, usada por ${usadaPor}, feito por ${pedido.solicitante.nome} (${pedido.setor.nome})`,
      },
    });
    return true;
  });
  if (!respondido) return { ok: false, erro: "Este pedido já foi respondido." };
  revalidatePath("/", "layout");
  return { ok: true };
}
