// Carga inicial: setores, administrador e (opcional) processos de exemplo.
// Os exemplos ficam marcados como "Exemplo" e não trazem dados contratuais ou financeiros reais —
// servem só para mostrar como a Central funciona.
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

const SETORES = [
  { nome: "Comercial", sigla: "COM", cor: "#29a3d9", descricao: "Relacionamento com interessados e condôminos na adesão ao condomínio." },
  { nome: "Jurídico", sigla: "JUR", cor: "#4a6fa5", descricao: "Contratos, documentação e segurança jurídica dos condomínios." },
  { nome: "Financeiro", sigla: "FIN", cor: "#21ab73", descricao: "Cadastros, cobranças, pagamentos e prestação de contas." },
  { nome: "Obra", sigla: "OBR", cor: "#d98a14", descricao: "Execução, acompanhamento e qualidade das obras." },
  { nome: "Suprimentos", sigla: "SUP", cor: "#9a6b2f", descricao: "Compras, cotações e relacionamento com fornecedores." },
  { nome: "Projetos", sigla: "PRJ", cor: "#5b6b7f", descricao: "Desenvolvimento e compatibilização de projetos." },
  { nome: "Marketing", sigla: "MKT", cor: "#b83f7a", descricao: "Marca, comunicação e experiência do condômino." },
  { nome: "RH", sigla: "RH", cor: "#6e4fa8", descricao: "Pessoas, admissões, desenvolvimento e desligamentos." },
  { nome: "TI", sigla: "TI", cor: "#0f8088", descricao: "Sistemas, acessos, equipamentos e suporte." },
];

const slug = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

async function guardar(conteudo: string) {
  const pasta = path.resolve(process.cwd(), process.env.STORAGE_DIR ?? "./storage/uploads");
  await mkdir(pasta, { recursive: true });
  const chave = randomBytes(16).toString("hex");
  await writeFile(path.join(pasta, chave), conteudo, "utf8");
  return { chave, tamanho: Buffer.byteLength(conteudo) };
}

type Etapa = {
  titulo: string;
  descricao?: string;
  responsavel?: string;
  prazo?: string;
  ferramentas?: string;
  setor?: string;
  sub?: string;
  // Bifurcação: o título é a pergunta; cada galho tem as suas etapas.
  galhos?: { titulo: string; descricao?: string; etapas: Etapa[] }[];
};

async function main() {
  const setores: Record<string, { id: string }> = {};
  for (const [ordem, s] of SETORES.entries()) {
    setores[s.sigla] = await db.setor.upsert({
      where: { sigla: s.sigla },
      update: {},
      create: { ...s, slug: slug(s.nome), ordem },
    });
  }

  const emailAdmin = (process.env.ADMIN_EMAIL ?? "admin@galwan.local").toLowerCase();
  const senhaAdmin = process.env.ADMIN_SENHA ?? "";
  if (senhaAdmin.length < 8) {
    throw new Error("Defina ADMIN_SENHA no .env (mínimo 8 caracteres) antes de rodar o seed.");
  }
  await db.usuario.upsert({
    where: { email: emailAdmin },
    update: {},
    create: {
      nome: "Administrador da Central",
      email: emailAdmin,
      senhaHash: await bcrypt.hash(senhaAdmin, 10),
      papel: "ADMIN",
      cargo: "Administração da Central de Processos",
      setorId: setores.TI.id,
      trocarSenha: true,
    },
  });
  console.log(`Administrador: ${emailAdmin}`);

  if (process.env.SEED_EXEMPLOS === "false") return;
  if (await db.processo.findFirst({ where: { exemplo: true } })) {
    console.log("Exemplos já existem — nada a fazer.");
    return;
  }

  // Pessoas de exemplo, uma por setor usado nos exemplos (senha igual à do administrador).
  const hash = await bcrypt.hash(senhaAdmin, 10);
  const pessoa = async (sigla: string, nome: string, papel: string, cargo: string) =>
    db.usuario.upsert({
      where: { email: `${slug(nome).replace(/-/g, ".")}@exemplo.galwan` },
      update: {},
      create: {
        nome,
        email: `${slug(nome).replace(/-/g, ".")}@exemplo.galwan`,
        senhaHash: hash,
        papel,
        cargo,
        setorId: setores[sigla].id,
        trocarSenha: false,
      },
    });
  const jur = await pessoa("JUR", "Exemplo Juridico", "GESTOR", "Coordenação jurídica");
  const com = await pessoa("COM", "Exemplo Comercial", "GESTOR", "Coordenação comercial");
  const fin = await pessoa("FIN", "Exemplo Financeiro", "MEMBRO", "Analista financeiro");
  const rh = await pessoa("RH", "Exemplo RH", "GESTOR", "Coordenação de RH");
  await pessoa("OBR", "Exemplo Obra", "MEMBRO", "Engenharia de obra");

  const skill = await guardar(`---
name: minuta-contrato-adesao (exemplo)
description: Arquivo ilustrativo. Substitua pela skill real usada pelo Jurídico.
---

# Minuta do contrato de adesão — skill de exemplo

Este arquivo existe só para demonstrar como uma skill aparece anexada a um processo na Central.

## Como usar

1. Abra o Claude no Project do Jurídico.
2. Envie a ficha de adesão e os documentos do condômino.
3. Peça: "Gere a minuta do contrato de adesão para este condômino."
4. Revise os pontos sinalizados pela skill antes de encaminhar para a revisão jurídica.
`);

  const criar = async (opcoes: {
    sigla: string;
    codigo: string;
    titulo: string;
    resumo: string;
    tags: string;
    responsavelId: string;
    visibilidade?: string;
    compartilhar?: string[];
    versoes: {
      autorId: string;
      criadoEm: Date;
      mudancas: string;
      objetivo: string;
      gatilho: string;
      resultado: string;
      instrucoes?: string;
      etapas: Etapa[];
      anexos?: { tipo: string; nome: string; descricao?: string; etapa?: number; arquivo?: { chave: string; tamanho: number; nome: string; mime: string }; url?: string }[];
    }[];
  }) => {
    const ids: Record<string, string> = {};
    for (const p of await db.processo.findMany({ select: { id: true, codigo: true } })) ids[p.codigo] = p.id;
    const ultima = opcoes.versoes[opcoes.versoes.length - 1];
    const processo = await db.processo.create({
      data: {
        codigo: opcoes.codigo,
        titulo: opcoes.titulo,
        resumo: opcoes.resumo,
        tags: opcoes.tags,
        exemplo: true,
        visibilidade: opcoes.visibilidade ?? "SETOR",
        versaoAtual: opcoes.versoes.length,
        setorId: setores[opcoes.sigla].id,
        responsavelId: opcoes.responsavelId,
        criadoEm: opcoes.versoes[0].criadoEm,
        compartilhamentos: {
          create: (opcoes.compartilhar ?? []).map((s) => ({ setorId: setores[s].id, criadoPorId: opcoes.responsavelId })),
        },
      },
    });
    for (const [i, v] of opcoes.versoes.entries()) {
      const versao = await db.versao.create({
        data: {
          processoId: processo.id,
          numero: i + 1,
          titulo: opcoes.titulo,
          resumo: opcoes.resumo,
          objetivo: v.objetivo,
          gatilho: v.gatilho,
          resultado: v.resultado,
          instrucoes: v.instrucoes ?? "",
          mudancas: v.mudancas,
          autorId: v.autorId,
          criadoEm: v.criadoEm,
        },
      });
      const etapaIds: string[] = [];
      const criarEtapa = async (e: Etapa, ordem: number, galhoId: string | null) => {
        const versaoSub = e.sub
          ? await db.versao.findFirst({
              where: { processoId: ids[e.sub], criadoEm: { lte: v.criadoEm } },
              orderBy: { numero: "desc" },
              select: { numero: true },
            })
          : null;
        return db.etapa.create({
          data: {
            versaoId: versao.id,
            ordem,
            galhoId,
            tipo: e.galhos ? "DECISAO" : e.sub ? "SUBPROCESSO" : "TAREFA",
            titulo: e.titulo,
            descricao: e.descricao ?? "",
            responsavel: e.responsavel ?? "",
            prazo: e.prazo ?? "",
            ferramentas: e.ferramentas ?? "",
            setorId: e.setor ? setores[e.setor].id : null,
            subprocessoId: e.sub ? ids[e.sub] : null,
            subprocessoVersao: versaoSub?.numero ?? null,
            galhos: e.galhos
              ? { create: e.galhos.map((g, i) => ({ ordem: i, titulo: g.titulo, descricao: g.descricao ?? "" })) }
              : undefined,
          },
          include: { galhos: { orderBy: { ordem: "asc" } } },
        });
      };
      for (const [ordem, e] of v.etapas.entries()) {
        const criada = await criarEtapa(e, ordem, null);
        etapaIds.push(criada.id);
        for (const [i, g] of (e.galhos ?? []).entries()) {
          for (const [ordemNoGalho, x] of g.etapas.entries()) await criarEtapa(x, ordemNoGalho, criada.galhos[i].id);
        }
      }
      for (const a of v.anexos ?? []) {
        await db.anexo.create({
          data: {
            versaoId: versao.id,
            etapaId: a.etapa !== undefined ? etapaIds[a.etapa] : null,
            tipo: a.tipo,
            nome: a.nome,
            descricao: a.descricao ?? "",
            arquivo: a.arquivo?.chave ?? null,
            arquivoNome: a.arquivo?.nome ?? null,
            mime: a.arquivo?.mime ?? null,
            tamanho: a.arquivo?.tamanho ?? null,
            url: a.url ?? null,
            enviadoPorId: v.autorId,
            criadoEm: v.criadoEm,
          },
        });
      }
      await db.evento.create({
        data: {
          tipo: i === 0 ? "CRIOU" : "NOVA_VERSAO",
          descricao: i === 0 ? "documentou o processo" : `registrou a versão ${i + 1}: ${v.mudancas}`,
          processoId: processo.id,
          usuarioId: v.autorId,
          criadoEm: v.criadoEm,
        },
      });
    }
    await db.processo.update({ where: { id: processo.id }, data: { atualizadoEm: ultima.criadoEm } });
    return processo;
  };

  await criar({
    sigla: "COM",
    codigo: "COM-001",
    titulo: "Ficha de adesão do condômino",
    resumo: "Do primeiro atendimento ao envio da ficha de adesão completa para o Jurídico.",
    tags: "adesão,atendimento,ficha",
    responsavelId: com.id,
    visibilidade: "PUBLICO",
    versoes: [
      {
        autorId: com.id,
        criadoEm: new Date("2026-08-18T14:00:00"),
        mudancas: "Primeiro registro do processo, levantado com a equipe comercial.",
        objetivo: "Garantir que toda adesão chegue ao Jurídico com a ficha e os documentos completos.",
        gatilho: "O interessado decide aderir ao condomínio.",
        resultado: "Ficha de adesão preenchida e documentos do condômino enviados ao Jurídico.",
        etapas: [
          {
            titulo: "Apresentar o modelo de construção por administração a preço de custo",
            responsavel: "Corretor(a)",
            descricao: "Explique o modelo, a taxa de administração e como funciona a prestação de contas aos condôminos.",
            ferramentas: "Apresentação institucional",
          },
          {
            titulo: "Preencher a ficha de adesão",
            responsavel: "Corretor(a)",
            ferramentas: "CRM",
            descricao: "- [ ] Dados pessoais do condômino\n- [ ] Fração ideal escolhida\n- [ ] Forma de contato preferida",
          },
          {
            titulo: "Coletar os documentos do condômino",
            responsavel: "Assistente comercial",
            descricao: "Confira a lista de documentos vigente com o Jurídico antes de solicitar.",
          },
          { titulo: "Encaminhar a ficha e os documentos ao Jurídico", responsavel: "Assistente comercial", ferramentas: "SharePoint" },
        ],
      },
    ],
  });

  await criar({
    sigla: "JUR",
    codigo: "JUR-001",
    titulo: "Elaboração do contrato de adesão ao condomínio",
    resumo: "Da conferência dos documentos à assinatura e arquivamento do contrato de adesão.",
    tags: "contrato,adesão,minuta,claude",
    responsavelId: jur.id,
    compartilhar: ["COM", "FIN"],
    versoes: [
      {
        autorId: jur.id,
        criadoEm: new Date("2026-08-20T10:00:00"),
        mudancas: "Primeiro registro: como o contrato é elaborado hoje, com redação manual a partir do modelo.",
        objetivo: "Formalizar a adesão do condômino com um contrato revisado e assinado.",
        gatilho: "O Comercial envia a ficha de adesão e os documentos do condômino.",
        resultado: "Contrato de adesão assinado e arquivado.",
        etapas: [
          { titulo: "Receber a ficha de adesão e os documentos", responsavel: "Analista jurídico", ferramentas: "E-mail, SharePoint" },
          { titulo: "Conferir a documentação do condômino", responsavel: "Analista jurídico" },
          { titulo: "Redigir a minuta a partir do modelo", responsavel: "Advogado(a)", ferramentas: "Word" },
          { titulo: "Revisar e aprovar a minuta", responsavel: "Coordenação jurídica" },
          { titulo: "Enviar para assinatura", responsavel: "Analista jurídico", ferramentas: "Assinatura eletrônica" },
          { titulo: "Arquivar o contrato assinado", responsavel: "Analista jurídico", ferramentas: "SharePoint" },
        ],
      },
      {
        autorId: jur.id,
        criadoEm: new Date("2026-10-02T16:30:00"),
        mudancas:
          "A minuta passou a ser gerada pelo Claude com a skill de minuta de adesão. A redação manual a partir do modelo saiu do fluxo e a revisão passou a focar nos pontos sinalizados pela skill.",
        objetivo: "Formalizar a adesão do condômino com um contrato revisado e assinado.",
        gatilho: "O Comercial envia a ficha de adesão e os documentos do condômino.",
        resultado: "Contrato de adesão assinado e arquivado.",
        instrucoes:
          "Em caso de dúvida sobre cláusulas ou condições específicas, consulte sempre o contrato-padrão vigente do empreendimento — **não reaproveite condições de outro empreendimento**.",
        etapas: [
          { titulo: "Receber a ficha de adesão e os documentos", responsavel: "Analista jurídico", ferramentas: "E-mail, SharePoint" },
          {
            titulo: "Conferir a documentação do condômino",
            responsavel: "Analista jurídico",
            descricao: "- [ ] Documentos pessoais\n- [ ] Ficha de adesão assinada\n- [ ] Fração ideal confere com a ficha",
          },
          {
            titulo: "Gerar a minuta com o Claude",
            responsavel: "Analista jurídico",
            ferramentas: "Claude (skill de minuta de adesão)",
            descricao:
              "1. Abra o Claude no Project do Jurídico.\n2. Anexe a ficha de adesão e os documentos.\n3. Use a skill anexada a esta etapa para gerar a minuta.\n4. Salve a minuta na pasta do condômino.",
          },
          {
            titulo: "Revisar os pontos sinalizados e aprovar",
            responsavel: "Coordenação jurídica",
            descricao: "Foque nos pontos que a skill marcou para revisão humana.",
          },
          { titulo: "Enviar para assinatura", responsavel: "Analista jurídico", ferramentas: "Assinatura eletrônica" },
          { titulo: "Arquivar o contrato assinado", responsavel: "Analista jurídico", ferramentas: "SharePoint" },
        ],
        anexos: [
          {
            tipo: "SKILL",
            nome: "Skill de minuta de adesão (exemplo)",
            descricao: "Arquivo ilustrativo — substitua pela skill real.",
            etapa: 2,
            arquivo: { ...skill, nome: "SKILL.md", mime: "text/markdown" },
          },
        ],
      },
    ],
  });

  await criar({
    sigla: "FIN",
    codigo: "FIN-001",
    titulo: "Cadastro financeiro do condômino",
    resumo: "Cadastro do condômino no ERP e emissão das primeiras cobranças conforme o contrato assinado.",
    tags: "cadastro,erp,cobrança",
    responsavelId: fin.id,
    compartilhar: ["COM"],
    versoes: [
      {
        autorId: fin.id,
        criadoEm: new Date("2026-09-05T09:00:00"),
        mudancas: "Primeiro registro do processo.",
        objetivo: "Deixar o condômino pronto para as cobranças do condomínio de construção.",
        gatilho: "O Jurídico arquiva o contrato de adesão assinado.",
        resultado: "Condômino cadastrado e primeiras cobranças emitidas.",
        etapas: [
          { titulo: "Cadastrar o condômino no ERP", responsavel: "Analista financeiro", ferramentas: "TOTVS RM" },
          {
            titulo: "Lançar o plano de pagamentos",
            responsavel: "Analista financeiro",
            ferramentas: "TOTVS RM",
            descricao: "Use exatamente as condições do contrato assinado do condômino.",
          },
          { titulo: "Emitir as primeiras cobranças", responsavel: "Analista financeiro", ferramentas: "TOTVS RM" },
          { titulo: "Confirmar o cadastro ao Comercial", responsavel: "Analista financeiro", ferramentas: "E-mail" },
        ],
      },
    ],
  });

  await criar({
    sigla: "COM",
    codigo: "COM-002",
    titulo: "Documentação completa da adesão de um condômino",
    resumo: "O processo de ponta a ponta: ficha, contrato, cadastro financeiro e boas-vindas — passando por quatro setores.",
    tags: "adesão,ponta a ponta,condômino",
    responsavelId: com.id,
    visibilidade: "PUBLICO",
    versoes: [
      {
        autorId: com.id,
        criadoEm: new Date("2026-10-06T11:00:00"),
        mudancas: "Primeiro registro: processo completo montado a partir dos processos de cada setor.",
        objetivo: "Dar uma visão única de tudo que acontece desde a decisão de aderir até as boas-vindas.",
        gatilho: "O interessado decide aderir ao condomínio.",
        resultado: "Condômino com contrato assinado, cadastro financeiro ativo e kit de boas-vindas recebido.",
        etapas: [
          { titulo: "Ficha de adesão do condômino", sub: "COM-001" },
          { titulo: "Elaboração do contrato de adesão ao condomínio", sub: "JUR-001" },
          { titulo: "Cadastro financeiro do condômino", sub: "FIN-001" },
          {
            titulo: "Enviar as boas-vindas ao condômino",
            setor: "MKT",
            responsavel: "Relacionamento",
            descricao: "Envie o kit de boas-vindas e apresente os canais de prestação de contas do condomínio.",
            ferramentas: "E-mail marketing",
          },
        ],
      },
    ],
  });

  await criar({
    sigla: "RH",
    codigo: "RH-001",
    titulo: "Desligamento de colaborador",
    resumo: "Passos para desligar alguém sem perder acessos, equipamentos ou processos pelo caminho.",
    tags: "desligamento,acessos,offboarding",
    responsavelId: rh.id,
    compartilhar: ["TI"],
    versoes: [
      {
        autorId: rh.id,
        criadoEm: new Date("2026-09-22T15:00:00"),
        mudancas: "Primeiro registro do processo.",
        objetivo: "Desligar com respeito e sem deixar pontas soltas.",
        gatilho: "Decisão de desligamento comunicada ao RH.",
        resultado: "Desligamento formalizado, acessos revogados e processos transferidos.",
        instrucoes: "Prazos e verbas seguem a legislação trabalhista e a política interna vigente — confirme sempre com o RH.",
        etapas: [
          { titulo: "Alinhar o desligamento com o gestor", responsavel: "Business partner de RH" },
          {
            titulo: "Transferir os processos da pessoa na Central",
            setor: "TI",
            responsavel: "Administrador da Central",
            descricao: "Em **Pessoas e acessos**, desative a pessoa e escolha quem assume os processos dela.",
            ferramentas: "Central de Processos",
          },
          { titulo: "Revogar acessos aos sistemas", setor: "TI", responsavel: "Suporte de TI", ferramentas: "Microsoft 365, TOTVS RM" },
          { titulo: "Recolher os equipamentos", setor: "TI", responsavel: "Suporte de TI" },
          { titulo: "Conduzir a conversa de desligamento", responsavel: "Business partner de RH" },
        ],
      },
      {
        autorId: rh.id,
        criadoEm: new Date("2026-10-08T10:00:00"),
        mudancas: "O processo passou a ter dois caminhos, conforme quem toma a iniciativa do desligamento.",
        objetivo: "Desligar com respeito e sem deixar pontas soltas.",
        gatilho: "Decisão de desligamento comunicada ao RH.",
        resultado: "Desligamento formalizado, acessos revogados e processos transferidos.",
        instrucoes: "Prazos e verbas seguem a legislação trabalhista e a política interna vigente — confirme sempre com o RH.",
        etapas: [
          { titulo: "Alinhar o desligamento com o gestor", responsavel: "Business partner de RH" },
          {
            titulo: "Quem tomou a iniciativa do desligamento?",
            responsavel: "Business partner de RH",
            galhos: [
              {
                titulo: "Pedido do colaborador",
                descricao: "A pessoa pediu para sair.",
                etapas: [
                  { titulo: "Receber o pedido de desligamento por escrito", responsavel: "Business partner de RH" },
                  { titulo: "Combinar a data de saída com o gestor", responsavel: "Business partner de RH" },
                ],
              },
              {
                titulo: "Decisão da empresa",
                descricao: "O gestor decidiu pelo desligamento.",
                etapas: [{ titulo: "Conduzir a conversa de desligamento", responsavel: "Business partner de RH" }],
              },
            ],
          },
          {
            titulo: "Transferir os processos da pessoa na Central",
            setor: "TI",
            responsavel: "Administrador da Central",
            descricao: "Em **Pessoas e acessos**, desative a pessoa e escolha quem assume os processos dela.",
            ferramentas: "Central de Processos",
          },
          { titulo: "Revogar acessos aos sistemas", setor: "TI", responsavel: "Suporte de TI", ferramentas: "Microsoft 365, TOTVS RM" },
          { titulo: "Recolher os equipamentos", setor: "TI", responsavel: "Suporte de TI" },
        ],
      },
    ],
  });

  console.log("Processos de exemplo criados. Pessoas de exemplo usam a mesma senha do administrador:");
  for (const u of await db.usuario.findMany({ where: { email: { endsWith: "@exemplo.galwan" } } })) console.log(`  ${u.email}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
