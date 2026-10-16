"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { exigirUsuario } from "../auth";
import { podeEditar, podeVer } from "../permissoes";
import { contemProcesso } from "../processos";
import type { ProcessoEntrada, Resultado } from "../tipos";

const texto = (max: number) => z.string().trim().max(max);

const esquemaEntrada = z.object({
  processoId: z.string().nullable(),
  setorId: z.string().nullable(),
  titulo: z.string().trim().min(3, "Dê um título ao processo (mínimo 3 caracteres).").max(140),
  resumo: texto(600),
  tags: z.array(texto(40)).max(12),
  objetivo: texto(4000),
  gatilho: texto(2000),
  resultado: texto(2000),
  instrucoes: texto(50000),
  mudancas: texto(4000),
  etapas: z
    .array(
      z.object({
        chave: z.string().min(1).max(64),
        tipo: z.enum(["TAREFA", "SUBPROCESSO"]),
        titulo: texto(200),
        descricao: texto(20000),
        responsavel: texto(140),
        prazo: texto(80),
        ferramentas: texto(400),
        setorId: z.string().nullable(),
        subprocessoId: z.string().nullable(),
      }),
    )
    .max(200),
  anexos: z
    .array(
      z.object({
        chave: z.string().min(1).max(64),
        tipo: z.enum(["SKILL", "MODELO", "DOCUMENTO", "LINK"]),
        nome: z.string().trim().min(1, "Todo anexo precisa de um nome.").max(200),
        descricao: texto(1000),
        arquivo: z.string().regex(/^[a-f0-9]{32}$/).nullable(),
        arquivoNome: z.string().max(260).nullable(),
        mime: z.string().max(200).nullable(),
        tamanho: z.number().int().nonnegative().nullable(),
        url: z.string().trim().max(2000).nullable(),
        etapaChave: z.string().nullable(),
      }),
    )
    .max(300),
});

async function proximoCodigo(tx: Prisma.TransactionClient, sigla: string) {
  const existentes = await tx.processo.findMany({
    where: { codigo: { startsWith: `${sigla}-` } },
    select: { codigo: true },
  });
  const maior = existentes.reduce((m, p) => Math.max(m, Number(p.codigo.split("-").pop()) || 0), 0);
  return `${sigla}-${String(maior + 1).padStart(3, "0")}`;
}

export async function salvarProcesso(bruto: ProcessoEntrada): Promise<Resultado<{ id: string }>> {
  const u = await exigirUsuario();
  const lido = esquemaEntrada.safeParse(bruto);
  if (!lido.success) return { ok: false, erro: lido.error.issues[0]?.message ?? "Dados inválidos." };
  const e = lido.data;

  // Processo existente → nova versão; senão, criação.
  const existente = e.processoId
    ? await db.processo.findUnique({
        where: { id: e.processoId },
        include: {
          versoes: {
            orderBy: { numero: "desc" },
            take: 1,
            select: { etapas: { select: { subprocessoId: true } } },
          },
        },
      })
    : null;
  if (e.processoId && !existente) return { ok: false, erro: "Processo não encontrado." };
  if (existente && !podeEditar(u, existente)) return { ok: false, erro: "Você não pode editar este processo." };
  if (existente && e.mudancas.length < 3) {
    return { ok: false, erro: "Conte o que mudou nesta versão — é isso que forma o histórico do processo." };
  }

  const setorId = existente ? existente.setorId : u.papel === "ADMIN" && e.setorId ? e.setorId : u.setorId;
  const setor = await db.setor.findUnique({ where: { id: setorId } });
  if (!setor) return { ok: false, erro: "Setor inválido." };

  // Etapas: títulos, setores executores e subprocessos.
  const setoresValidos = new Set((await db.setor.findMany({ select: { id: true } })).map((s) => s.id));
  const subsAnteriores = new Set(existente?.versoes[0]?.etapas.map((x) => x.subprocessoId).filter(Boolean));
  for (const [i, et] of e.etapas.entries()) {
    if (et.setorId && !setoresValidos.has(et.setorId)) return { ok: false, erro: `Etapa ${i + 1}: setor inválido.` };
    if (et.tipo === "TAREFA" && et.titulo.length < 2) return { ok: false, erro: `Dê um título à etapa ${i + 1}.` };
    if (et.tipo === "SUBPROCESSO") {
      if (!et.subprocessoId) return { ok: false, erro: `Etapa ${i + 1}: escolha o processo a encaixar.` };
      if (et.subprocessoId === e.processoId) return { ok: false, erro: "Um processo não pode conter ele mesmo." };
      const sub = await db.processo.findUnique({
        where: { id: et.subprocessoId },
        include: { compartilhamentos: { select: { setorId: true } } },
      });
      if (!sub) return { ok: false, erro: `Etapa ${i + 1}: o processo encaixado não existe mais.` };
      if (!podeVer(u, sub) && !subsAnteriores.has(sub.id)) {
        return { ok: false, erro: `Etapa ${i + 1}: você não tem acesso ao processo encaixado.` };
      }
      if (e.processoId && (await contemProcesso(sub.id, e.processoId))) {
        return {
          ok: false,
          erro: `"${sub.titulo}" já usa este processo dentro dele — encaixá-lo aqui criaria um ciclo.`,
        };
      }
      et.titulo = sub.titulo;
    }
  }

  // Anexos: só arquivos enviados por quem está salvando ou já vinculados a este processo.
  const chavesEtapas = new Set(e.etapas.map((x) => x.chave));
  for (const a of e.anexos) {
    if (a.etapaChave && !chavesEtapas.has(a.etapaChave)) a.etapaChave = null;
    if (a.tipo === "LINK" && !a.arquivo && !/^https?:\/\//i.test(a.url ?? "")) {
      return { ok: false, erro: `O link "${a.nome}" precisa começar com http:// ou https://.` };
    }
    if (a.url && !/^https?:\/\//i.test(a.url)) a.url = null;
    if (!a.arquivo) continue;
    const upload = await db.upload.findFirst({ where: { chave: a.arquivo, usuarioId: u.id } });
    const jaVinculado =
      e.processoId &&
      (await db.anexo.findFirst({ where: { arquivo: a.arquivo, versao: { processoId: e.processoId } } }));
    if (!upload && !jaVinculado) return { ok: false, erro: `O arquivo de "${a.nome}" não foi encontrado.` };
  }

  const id = await db.$transaction(async (tx) => {
    let processoId: string;
    let numero: number;
    if (existente) {
      numero = existente.versaoAtual + 1;
      processoId = existente.id;
      await tx.processo.update({
        where: { id: processoId },
        data: { titulo: e.titulo, resumo: e.resumo, tags: e.tags.join(","), versaoAtual: numero },
      });
    } else {
      numero = 1;
      const criado = await tx.processo.create({
        data: {
          codigo: await proximoCodigo(tx, setor.sigla),
          titulo: e.titulo,
          resumo: e.resumo,
          tags: e.tags.join(","),
          setorId: setor.id,
          responsavelId: u.id,
        },
      });
      processoId = criado.id;
    }

    const versao = await tx.versao.create({
      data: {
        processoId,
        numero,
        titulo: e.titulo,
        resumo: e.resumo,
        objetivo: e.objetivo,
        gatilho: e.gatilho,
        resultado: e.resultado,
        instrucoes: e.instrucoes,
        mudancas: existente ? e.mudancas : e.mudancas || "Primeiro registro do processo.",
        autorId: u.id,
      },
    });

    const idPorChave = new Map<string, string>();
    for (const [ordem, et] of e.etapas.entries()) {
      const criada = await tx.etapa.create({
        data: {
          versaoId: versao.id,
          ordem,
          tipo: et.tipo,
          titulo: et.titulo,
          descricao: et.descricao,
          responsavel: et.tipo === "TAREFA" ? et.responsavel : "",
          prazo: et.prazo,
          ferramentas: et.tipo === "TAREFA" ? et.ferramentas : "",
          setorId: et.tipo === "TAREFA" && et.setorId !== setor.id ? et.setorId : null,
          subprocessoId: et.tipo === "SUBPROCESSO" ? et.subprocessoId : null,
        },
      });
      idPorChave.set(et.chave, criada.id);
    }

    if (e.anexos.length) {
      await tx.anexo.createMany({
        data: e.anexos.map((a) => ({
          versaoId: versao.id,
          etapaId: a.etapaChave ? (idPorChave.get(a.etapaChave) ?? null) : null,
          tipo: a.tipo,
          nome: a.nome,
          descricao: a.descricao,
          arquivo: a.arquivo,
          arquivoNome: a.arquivo ? a.arquivoNome : null,
          mime: a.arquivo ? a.mime : null,
          tamanho: a.arquivo ? a.tamanho : null,
          url: a.url || null,
          enviadoPorId: u.id,
        })),
      });
    }

    await tx.evento.create({
      data: {
        tipo: existente ? "NOVA_VERSAO" : "CRIOU",
        descricao: existente ? `registrou a versão ${numero}: ${e.mudancas}` : "documentou o processo",
        processoId,
        usuarioId: u.id,
      },
    });
    return processoId;
  });

  revalidatePath("/", "layout");
  return { ok: true, id };
}

export async function atualizarAcesso(
  processoId: string,
  visibilidade: "SETOR" | "PUBLICO",
  setoresIds: string[],
): Promise<Resultado> {
  const u = await exigirUsuario();
  const p = await db.processo.findUnique({ where: { id: processoId }, include: { setor: true } });
  if (!p) return { ok: false, erro: "Processo não encontrado." };
  if (!podeEditar(u, p)) return { ok: false, erro: "Você não pode alterar o acesso deste processo." };
  if (visibilidade !== "SETOR" && visibilidade !== "PUBLICO") return { ok: false, erro: "Visibilidade inválida." };

  const validos = await db.setor.findMany({ where: { id: { in: setoresIds } }, select: { id: true, nome: true } });
  const alvo = validos.filter((s) => s.id !== p.setorId);

  await db.$transaction([
    db.processo.update({ where: { id: p.id }, data: { visibilidade } }),
    db.compartilhamento.deleteMany({ where: { processoId: p.id } }),
    db.compartilhamento.createMany({
      data: alvo.map((s) => ({ processoId: p.id, setorId: s.id, criadoPorId: u.id })),
    }),
    db.evento.create({
      data: {
        tipo: "ACESSO",
        processoId: p.id,
        usuarioId: u.id,
        descricao:
          visibilidade === "PUBLICO"
            ? "tornou o processo público para toda a Galwan"
            : alvo.length
              ? `compartilhou com ${alvo.map((s) => s.nome).join(", ")}`
              : `restringiu o acesso ao setor ${p.setor.nome}`,
      },
    }),
  ]);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function transferirResponsavel(processoId: string, novoId: string): Promise<Resultado> {
  const u = await exigirUsuario();
  const p = await db.processo.findUnique({ where: { id: processoId } });
  if (!p) return { ok: false, erro: "Processo não encontrado." };
  if (!podeEditar(u, p)) return { ok: false, erro: "Você não pode transferir este processo." };
  const novo = await db.usuario.findUnique({ where: { id: novoId } });
  if (!novo || !novo.ativo) return { ok: false, erro: "Escolha uma pessoa ativa." };
  if (u.papel !== "ADMIN" && novo.setorId !== p.setorId) {
    return { ok: false, erro: "O novo responsável precisa ser do setor dono do processo." };
  }
  await db.$transaction([
    db.processo.update({ where: { id: p.id }, data: { responsavelId: novo.id } }),
    db.evento.create({
      data: { tipo: "RESPONSAVEL", processoId: p.id, usuarioId: u.id, descricao: `passou a responsabilidade para ${novo.nome}` },
    }),
  ]);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function arquivarProcesso(processoId: string, arquivar: boolean): Promise<Resultado> {
  const u = await exigirUsuario();
  const p = await db.processo.findUnique({ where: { id: processoId } });
  if (!p) return { ok: false, erro: "Processo não encontrado." };
  if (!podeEditar(u, p)) return { ok: false, erro: "Você não pode arquivar este processo." };
  await db.$transaction([
    db.processo.update({ where: { id: p.id }, data: { arquivado: arquivar } }),
    db.evento.create({
      data: {
        tipo: arquivar ? "ARQUIVOU" : "REATIVOU",
        processoId: p.id,
        usuarioId: u.id,
        descricao: arquivar ? "arquivou o processo" : "reativou o processo",
      },
    }),
  ]);
  revalidatePath("/", "layout");
  return { ok: true };
}
