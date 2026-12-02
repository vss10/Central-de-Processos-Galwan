"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "../db";
import { exigirUsuario } from "../auth";
import { podeEditar, podeSaberQueAplicacaoExiste, podeVer } from "../permissoes";
import { contemProcesso } from "../processos";
import { MIMES_IMAGEM, TAMANHO_MAXIMO_IMAGEM, TIPO_IMAGEM, chavesCitadas } from "../imagens";
import type { ProcessoEntrada, Resultado, Visibilidade } from "../tipos";

const texto = (max: number) => z.string().trim().max(max);

const selectAplicacaoAcesso = {
  id: true,
  visibilidade: true,
  usadaPor: { select: { setorId: true } },
  mantidaPorId: true,
  compartilhamentos: { select: { setorId: true } },
} satisfies Prisma.AplicacaoSelect;

const esquemaEntrada = z.object({
  processoId: z.string().nullable(),
  versaoBase: z.number().int().nullable(), // versão vigente quando o editor foi aberto
  setorId: z.string().nullable(),
  visibilidade: z.enum(["SETOR", "PUBLICO", "OCULTO"]).nullable(),
  titulo: z.string().trim().min(3, "Dê um título ao processo (mínimo 3 caracteres).").max(140),
  resumo: texto(600),
  tags: z.array(texto(40)).max(12),
  objetivo: texto(4000),
  gatilho: texto(2000),
  resultado: texto(2000),
  instrucoes: texto(50000),
  mudancas: texto(4000),
  aplicacoes: z.array(z.string().max(64)).max(30),
  etapas: z
    .array(
      z.object({
        chave: z.string().min(1).max(64),
        tipo: z.enum(["TAREFA", "SUBPROCESSO", "DECISAO"]),
        titulo: texto(200),
        descricao: texto(20000),
        responsavel: texto(140),
        prazo: texto(80),
        ferramentas: texto(400),
        aplicacoes: z.array(z.string().max(64)).max(30),
        setorId: z.string().nullable(),
        subprocessoId: z.string().nullable(),
        galhoChave: z.string().max(64).nullable(),
        galhos: z
          .array(
            z.object({
              chave: z.string().min(1).max(64),
              titulo: texto(120),
              descricao: texto(1000),
            }),
          )
          .max(12),
      }),
    )
    .max(300),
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
          compartilhamentos: { select: { setorId: true } },
          versoes: {
            orderBy: { numero: "desc" },
            take: 1,
            select: {
              aplicacoes: { select: { aplicacao: { select: selectAplicacaoAcesso } } },
              etapas: {
                select: { id: true, subprocessoId: true, aplicacoes: { select: { aplicacao: { select: selectAplicacaoAcesso } } } },
              },
            },
          },
        },
      })
    : null;
  if (e.processoId && !existente) return { ok: false, erro: "Processo não encontrado." };
  if (existente && !podeEditar(u, existente)) return { ok: false, erro: "Você não pode editar este processo." };
  if (existente?.arquivado) return { ok: false, erro: "Este processo está arquivado. Reative-o antes de registrar uma nova versão." };
  if (existente && e.versaoBase !== existente.versaoAtual) return { ok: false, erro: await avisoConflito(existente.id) };
  if (existente && e.mudancas.length < 3) {
    return { ok: false, erro: "Conte o que mudou nesta versão — é isso que forma o histórico do processo." };
  }

  const setorId = existente ? existente.setorId : u.papel === "ADMIN" && e.setorId ? e.setorId : u.setorId;
  const setor = await db.setor.findUnique({ where: { id: setorId } });
  if (!setor) return { ok: false, erro: "Setor inválido." };

  // Etapas: títulos, setores executores e subprocessos.
  const setoresValidos = new Set((await db.setor.findMany({ select: { id: true } })).map((s) => s.id));
  const subsAnteriores = new Set(existente?.versoes[0]?.etapas.map((x) => x.subprocessoId).filter(Boolean));
  const versaoDosSubs = new Map<string, number>();
  // Bifurcações: cada galho pertence a uma bifurcação do tronco (não há bifurcação dentro de galho).
  const galhoDaChave = new Map<string, { decisao: string; titulo: string }>();
  for (const et of e.etapas) {
    if (et.tipo !== "DECISAO") continue;
    const nome = et.titulo || "sem título";
    if (et.galhoChave) return { ok: false, erro: `A bifurcação "${nome}" está dentro de um caminho de outra bifurcação, e isso não é permitido.` };
    if (et.titulo.length < 2) return { ok: false, erro: "Toda bifurcação precisa de uma pergunta ou critério (ex.: \"Tipo de condômino\")." };
    if (et.galhos.length < 2) return { ok: false, erro: `A bifurcação "${nome}" precisa de pelo menos dois caminhos.` };
    for (const [j, g] of et.galhos.entries()) {
      if (!g.titulo) return { ok: false, erro: `Dê um nome ao caminho ${j + 1} da bifurcação "${nome}".` };
      if (galhoDaChave.has(g.chave)) return { ok: false, erro: "Há caminhos repetidos. Recarregue o editor e tente de novo." };
      galhoDaChave.set(g.chave, { decisao: et.chave, titulo: g.titulo });
    }
  }
  // Posição de cada etapa no seu lugar (tronco ou galho), para as mensagens de erro.
  const posicaoNoLugar = new Map<string | null, number>();

  for (const et of e.etapas) {
    const lugar = et.galhoChave;
    if (lugar && !galhoDaChave.has(lugar)) return { ok: false, erro: "Uma etapa aponta para um caminho que não existe mais." };
    const n = (posicaoNoLugar.get(lugar) ?? 0) + 1;
    posicaoNoLugar.set(lugar, n);
    const etapaN = lugar ? `Etapa ${n} do caminho "${galhoDaChave.get(lugar)!.titulo}"` : `Etapa ${n}`;
    if (et.setorId && !setoresValidos.has(et.setorId)) return { ok: false, erro: `${etapaN}: setor inválido.` };
    if (et.tipo === "TAREFA" && et.titulo.length < 2) return { ok: false, erro: `${etapaN}: dê um título.` };
    if (et.tipo === "SUBPROCESSO") {
      if (!et.subprocessoId) return { ok: false, erro: `${etapaN}: escolha o subprocesso a encaixar.` };
      if (et.subprocessoId === e.processoId) return { ok: false, erro: "Um processo não pode conter ele mesmo." };
      const sub = await db.processo.findUnique({
        where: { id: et.subprocessoId },
        include: { compartilhamentos: { select: { setorId: true } } },
      });
      if (!sub) return { ok: false, erro: `${etapaN}: o subprocesso não existe mais.` };
      if (!podeVer(u, sub) && !subsAnteriores.has(sub.id)) {
        return { ok: false, erro: `${etapaN}: você não tem acesso a este subprocesso.` };
      }
      // Um subprocesso já encaixado pode continuar depois de arquivado; um novo, não.
      if (sub.arquivado && !subsAnteriores.has(sub.id)) {
        return { ok: false, erro: `${etapaN}: o processo ${sub.codigo} está arquivado e não pode ser encaixado.` };
      }
      if (e.processoId && (await contemProcesso(sub.id, e.processoId))) {
        return {
          ok: false,
          erro: `"${sub.titulo}" já usa este processo dentro dele — encaixá-lo aqui criaria um ciclo.`,
        };
      }
      et.titulo = sub.titulo;
      versaoDosSubs.set(sub.id, sub.versaoAtual);
    }
  }

  // Aplicações do processo e das etapas: só as que existem e que quem salva sabe que existem. Uma
  // oculta que a pessoa não vê, vinculada antes por quem a via, nem chega ao editor dela; continua
  // onde estava.
  const pedidas = [...new Set([...e.aplicacoes, ...e.etapas.flatMap((et) => (et.tipo === "TAREFA" ? et.aplicacoes : []))])];
  const conhecidas = new Set(
    (await db.aplicacao.findMany({ where: { id: { in: pedidas } }, select: selectAplicacaoAcesso }))
      .filter((a) => podeSaberQueAplicacaoExiste(u, a))
      .map((a) => a.id),
  );
  const ocultas = (vinculos: { aplicacao: Prisma.AplicacaoGetPayload<{ select: typeof selectAplicacaoAcesso }> }[]) =>
    vinculos.map((v) => v.aplicacao).filter((a) => !podeSaberQueAplicacaoExiste(u, a)).map((a) => a.id);
  const ocultasAntes = new Map((existente?.versoes[0]?.etapas ?? []).map((x) => [x.id, ocultas(x.aplicacoes)]));
  const juntar = (pedidasAqui: string[], ocultasAqui: string[]) => [
    ...new Set([...pedidasAqui.filter((id) => conhecidas.has(id)), ...ocultasAqui]),
  ];
  const aplicacoesDa = (et: (typeof e.etapas)[number]) =>
    et.tipo === "TAREFA" ? juntar(et.aplicacoes, ocultasAntes.get(et.chave) ?? []) : [];
  const aplicacoesDoProcesso = juntar(e.aplicacoes, ocultas(existente?.versoes[0]?.aplicacoes ?? []));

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
    const jaVinculado = e.processoId
      ? await db.anexo.findFirst({ where: { arquivo: a.arquivo, versao: { processoId: e.processoId } } })
      : null;
    if (!upload && !jaVinculado) return { ok: false, erro: `O arquivo de "${a.nome}" não foi encontrado.` };
    // Nome, tipo e tamanho do arquivo vêm do servidor, não do que o navegador mandou: sem isto,
    // quem edita renomearia o arquivo de outra pessoa (contrato.pdf virando contrato.exe).
    a.arquivoNome = upload?.nome ?? jaVinculado!.arquivoNome;
    a.mime = upload?.mime ?? jaVinculado!.mime;
    a.tamanho = upload?.tamanho ?? jaVinculado!.tamanho;
  }

  // Prints colados no texto: mesma regra dos anexos — enviados por quem salva ou já deste processo.
  const textos = [
    e.objetivo,
    e.gatilho,
    e.resultado,
    e.instrucoes,
    ...e.etapas.flatMap((et) => [et.descricao, ...et.galhos.map((g) => g.descricao)]),
  ];
  const prints: { chave: string; nome: string; mime: string; tamanho: number | null }[] = [];
  for (const chave of chavesCitadas(textos)) {
    const upload = await db.upload.findFirst({ where: { chave, usuarioId: u.id } });
    const anterior =
      !upload && e.processoId
        ? await db.anexo.findFirst({ where: { arquivo: chave, tipo: TIPO_IMAGEM, versao: { processoId: e.processoId } } })
        : null;
    const mime = upload?.mime ?? anterior?.mime ?? "";
    const tamanho = upload?.tamanho ?? anterior?.tamanho ?? null;
    if ((!upload && !anterior) || !MIMES_IMAGEM.includes(mime)) {
      return { ok: false, erro: "Um dos prints do texto não foi encontrado. Cole a imagem de novo e salve." };
    }
    if ((tamanho ?? 0) > TAMANHO_MAXIMO_IMAGEM) return { ok: false, erro: "Um dos prints passa de 10 MB." };
    prints.push({ chave, nome: upload?.nome ?? anterior?.arquivoNome ?? "print", mime, tamanho });
  }

  const gravar = () => db.$transaction(async (tx) => {
    let processoId: string;
    let numero: number;
    if (existente) {
      numero = existente.versaoAtual + 1;
      processoId = existente.id;
      // Só avança se ninguém registrou outra versão desde a leitura acima. Nova versão conta como
      // revisão (o processo novo nasce revisado, pelo valor padrão).
      const { count } = await tx.processo.updateMany({
        where: { id: processoId, versaoAtual: existente.versaoAtual },
        data: { titulo: e.titulo, resumo: e.resumo, tags: e.tags.join(","), versaoAtual: numero, revisadoEm: new Date() },
      });
      if (count === 0) throw new ConflitoVersao();
    } else {
      numero = 1;
      const criado = await tx.processo.create({
        data: {
          codigo: await proximoCodigo(tx, setor.sigla),
          titulo: e.titulo,
          resumo: e.resumo,
          tags: e.tags.join(","),
          visibilidade: e.visibilidade ?? "SETOR",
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
        aplicacoes: { create: aplicacoesDoProcesso.map((aplicacaoId) => ({ aplicacaoId })) },
      },
    });

    // Primeiro o tronco (as bifurcações criam os seus galhos), depois as etapas de cada galho.
    const idPorChave = new Map<string, string>();
    const idDoGalho = new Map<string, string>();
    const ordemNoLugar = new Map<string | null, number>();
    const doTronco = e.etapas.filter((et) => !et.galhoChave);
    const dosGalhos = e.etapas.filter((et) => et.galhoChave);
    for (const et of [...doTronco, ...dosGalhos]) {
      const ordem = ordemNoLugar.get(et.galhoChave) ?? 0;
      ordemNoLugar.set(et.galhoChave, ordem + 1);
      const executa = et.tipo !== "SUBPROCESSO";
      const criada = await tx.etapa.create({
        data: {
          versaoId: versao.id,
          ordem,
          tipo: et.tipo,
          titulo: et.titulo,
          descricao: et.descricao,
          responsavel: executa ? et.responsavel : "",
          prazo: et.prazo,
          ferramentas: et.tipo === "TAREFA" ? et.ferramentas : "",
          setorId: executa && et.setorId !== setor.id ? et.setorId : null,
          subprocessoId: et.tipo === "SUBPROCESSO" ? et.subprocessoId : null,
          subprocessoVersao: et.tipo === "SUBPROCESSO" && et.subprocessoId ? (versaoDosSubs.get(et.subprocessoId) ?? null) : null,
          galhoId: et.galhoChave ? idDoGalho.get(et.galhoChave) : null,
          aplicacoes: { create: aplicacoesDa(et).map((aplicacaoId) => ({ aplicacaoId })) },
          galhos:
            et.tipo === "DECISAO"
              ? { create: et.galhos.map((g, ordemGalho) => ({ ordem: ordemGalho, titulo: g.titulo, descricao: g.descricao })) }
              : undefined,
        },
        include: { galhos: { orderBy: { ordem: "asc" }, select: { id: true } } },
      });
      idPorChave.set(et.chave, criada.id);
      if (et.tipo === "DECISAO") et.galhos.forEach((g, j) => idDoGalho.set(g.chave, criada.galhos[j].id));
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

    if (prints.length) {
      await tx.anexo.createMany({
        data: prints.map((p) => ({
          versaoId: versao.id,
          tipo: TIPO_IMAGEM,
          nome: "Print",
          arquivo: p.chave,
          arquivoNome: p.nome,
          mime: p.mime,
          tamanho: p.tamanho,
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

  // Conflitos possíveis: outra pessoa registrou uma versão ao mesmo tempo, ou dois processos
  // novos do mesmo setor pegaram o mesmo código (nesse caso, tenta o código seguinte).
  let id: string | null = null;
  for (let tentativa = 0; tentativa < 3 && !id; tentativa++) {
    try {
      id = await gravar();
    } catch (erro) {
      if (erro instanceof ConflitoVersao || (existente && violouUnicidade(erro))) {
        return { ok: false, erro: await avisoConflito(existente!.id) };
      }
      if (!existente && violouUnicidade(erro)) continue;
      console.error("Falha ao salvar processo", erro);
      return { ok: false, erro: "Não foi possível salvar agora. Tente de novo em instantes — nada do que você digitou foi perdido." };
    }
  }
  if (!id) return { ok: false, erro: "Não foi possível gerar o código do processo. Tente de novo." };

  revalidatePath("/", "layout");
  return { ok: true, id };
}

class ConflitoVersao extends Error {}

const violouUnicidade = (erro: unknown) =>
  erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002";

async function avisoConflito(processoId: string) {
  const ultima = await db.versao.findFirst({
    where: { processoId },
    orderBy: { numero: "desc" },
    select: { numero: true, autor: { select: { nome: true } } },
  });
  const quem = ultima ? `${ultima.autor.nome} registrou a versão ${ultima.numero}` : "Outra pessoa registrou uma versão";
  return `${quem} enquanto você editava. Para não apagar essa mudança, copie o que você alterou, abra o editor de novo e aplique sobre a versão atual.`;
}

export async function atualizarAcesso(processoId: string, visibilidade: Visibilidade, setoresIds: string[]): Promise<Resultado> {
  const u = await exigirUsuario();
  const p = await db.processo.findUnique({
    where: { id: processoId },
    include: { setor: true, compartilhamentos: { select: { setorId: true } } },
  });
  if (!p) return { ok: false, erro: "Processo não encontrado." };
  if (!podeEditar(u, p)) return { ok: false, erro: "Você não pode alterar o acesso deste processo." };
  if (!["SETOR", "PUBLICO", "OCULTO"].includes(visibilidade)) return { ok: false, erro: "Visibilidade inválida." };

  const validos = await db.setor.findMany({ where: { id: { in: setoresIds } }, select: { id: true, nome: true } });
  const alvo = visibilidade === "PUBLICO" ? [] : validos.filter((s) => s.id !== p.setorId);
  const com = alvo.map((s) => s.nome).join(", ");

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
            ? "abriu o processo para toda a Galwan"
            : visibilidade === "OCULTO"
              ? `ocultou o processo dos outros setores${com ? ` e compartilhou com ${com}` : ""}`
              : com
                ? `compartilhou com ${com}`
                : `restringiu o acesso ao setor ${p.setor.nome}`,
      },
    }),
  ]);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function transferirResponsavel(processoId: string, novoId: string): Promise<Resultado> {
  const u = await exigirUsuario();
  const p = await db.processo.findUnique({ where: { id: processoId }, include: { compartilhamentos: { select: { setorId: true } } } });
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

const esquemaTituloResumo = z.object({
  titulo: z.string().trim().min(3, "Dê um título ao processo (mínimo 3 caracteres).").max(140, "O título passa de 140 caracteres."),
  resumo: z.string().trim().max(600, "O resumo passa de 600 caracteres."),
});

// Título e resumo mudam sem registrar versão: valem para o processo e para a versão vigente, e as
// versões antigas ficam como eram. Cada campo que muda vira um evento com o valor anterior, que o
// histórico mostra (ajusteDoEvento, em texto.ts).
export async function editarTituloResumo(processoId: string, bruto: { titulo: string; resumo: string }): Promise<Resultado> {
  const u = await exigirUsuario();
  const lido = esquemaTituloResumo.safeParse(bruto);
  if (!lido.success) return { ok: false, erro: lido.error.issues[0]?.message ?? "Dados inválidos." };
  const { titulo, resumo } = lido.data;
  const p = await db.processo.findUnique({ where: { id: processoId }, include: { compartilhamentos: { select: { setorId: true } } } });
  if (!p) return { ok: false, erro: "Processo não encontrado." };
  if (!podeEditar(u, p)) return { ok: false, erro: "Você não pode editar este processo." };
  if (p.arquivado) return { ok: false, erro: "Reative o processo para editar o título e o resumo." };

  const eventos = [
    titulo !== p.titulo && { tipo: "RENOMEOU", descricao: `renomeou o processo, que se chamava “${p.titulo}”` },
    resumo !== p.resumo && { tipo: "RESUMO", descricao: p.resumo ? `alterou o resumo, que era “${p.resumo}”` : "alterou o resumo, que estava vazio" },
  ].filter((e) => e !== false);
  if (!eventos.length) return { ok: true };

  await db.$transaction(async (tx) => {
    // Relido aqui dentro: se alguém registrou uma versão nesse meio-tempo, a mudança vai para ela.
    const { versaoAtual } = await tx.processo.update({ where: { id: p.id }, data: { titulo, resumo } });
    await tx.versao.updateMany({ where: { processoId: p.id, numero: versaoAtual }, data: { titulo, resumo } });
    for (const e of eventos) await tx.evento.create({ data: { ...e, processoId: p.id, usuarioId: u.id } });
  });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function arquivarProcesso(processoId: string, arquivar: boolean): Promise<Resultado> {
  const u = await exigirUsuario();
  const p = await db.processo.findUnique({ where: { id: processoId }, include: { compartilhamentos: { select: { setorId: true } } } });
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
