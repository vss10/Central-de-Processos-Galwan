// Instruções para o Claude gerar um arquivo de importação. O texto é montado na hora, com os
// setores e os processos que a pessoa pode encaixar, para o arquivo já sair com siglas e
// códigos que existem. Descreve o formato de formato.ts; mudou lá, muda aqui.
import { FORMATO } from "./formato";

export type DadosInstrucoes = {
  geradoEm: string;
  setores: { sigla: string; nome: string }[];
  processos: { codigo: string; titulo: string; setor: string }[];
};

const CERCA = "```";

export function textoInstrucoes({ geradoEm, setores, processos }: DadosInstrucoes): string {
  const siglaA = setores[0]?.sigla ?? "SIGLA";
  const siglaB = setores[1]?.sigla ?? siglaA;
  const exemplo = {
    formato: FORMATO,
    titulo: "Pedido de material de escritório",
    resumo: "Como um setor pede material de escritório e como o pedido é atendido.",
    palavrasChave: ["material de escritório", "pedido"],
    setor: siglaA,
    objetivo: "Garantir que o material pedido chegue a quem precisa, com o pedido registrado.",
    quandoComeca: "Quando alguém do setor precisa de material de escritório.",
    oQueEntrega: "Material entregue e pedido encerrado.",
    instrucoesGerais:
      "Liste os itens na planilha modelo, um por linha.\n\n![Onde preencher o centro de custo na planilha](arquivos/print-planilha.png)",
    anexos: [{ tipo: "modelo", nome: "Planilha de pedido", paraQueServe: "Lista de itens e quantidades.", arquivo: "arquivos/planilha-pedido.xlsx" }],
    etapas: [
      {
        tipo: "tarefa",
        titulo: "Preencher a planilha de pedido",
        setor: siglaA,
        quemFaz: "Quem precisa do material",
        prazo: "",
        ferramentas: "Excel",
        comoFazer: "1. Abra a planilha modelo.\n2. Liste cada item com a quantidade.\n3. Envie a planilha para o almoxarifado.",
      },
      {
        tipo: "bifurcacao",
        pergunta: "Todos os itens estão no estoque?",
        setor: siglaB,
        quemDecide: "Responsável pelo almoxarifado",
        comoDecidir: "Confira cada item da planilha no controle de estoque.",
        caminhos: [
          {
            nome: "Sim, tem tudo",
            quandoSeguir: "Todos os itens estão disponíveis.",
            etapas: [{ tipo: "tarefa", titulo: "Separar e entregar os itens", setor: siglaB }],
          },
          {
            nome: "Falta algum item",
            quandoSeguir: "Pelo menos um item não está no estoque.",
            etapas: [
              {
                tipo: "tarefa",
                titulo: "Pedir a compra dos itens que faltam",
                setor: siglaB,
                anexos: [{ tipo: "link", nome: "Portal de compras (exemplo)", url: "https://exemplo.com.br" }],
              },
            ],
          },
        ],
      },
      { tipo: "tarefa", titulo: "Encerrar o pedido", setor: siglaA, comoFazer: "Avise quem pediu e marque o pedido como entregue." },
    ],
  };

  const tabelaSetores = setores.length
    ? ["| Sigla | Setor |", "|---|---|", ...setores.map((s) => `| ${s.sigla} | ${s.nome} |`)].join("\n")
    : "Ainda não há setores cadastrados.";
  const tabelaProcessos = processos.length
    ? ["| Código | Processo | Setor |", "|---|---|---|", ...processos.map((p) => `| ${p.codigo} | ${p.titulo.replace(/\|/g, "/")} | ${p.setor} |`)].join("\n")
    : "Nenhum por enquanto. Não use etapas do tipo `subprocesso`.";

  return `# Como gerar um arquivo de importação para a Central de Processos Galwan

Para o Claude: este documento explica como transformar a descrição de um processo num arquivo que a Central de Processos Galwan importa. A pessoa vai enviar o arquivo na tela **Importar processo**; a Central confere tudo e abre o editor já preenchido para ela revisar e salvar.

Gerado em ${geradoEm}. As listas de setores e de processos refletem esse momento.

## O que entregar

Um arquivo \`.zip\` com esta estrutura:

${CERCA}
processo.json      o processo (obrigatório)
arquivos/          documentos, modelos, skills e prints citados no processo.json
  print-planilha.png
  planilha-pedido.xlsx
${CERCA}

- Se o processo não tiver nenhum arquivo, entregue só o \`processo.json\`.
- O \`processo.json\` fica na raiz do .zip (ou dentro de uma única pasta).
- Limites: .zip de até 50 MB, até 300 arquivos, 100 MB descompactado no total, cada arquivo de até 50 MB, cada imagem de até 10 MB e o processo.json de até 5 MB.

## Antes de montar

- **Use só o que a pessoa informou.** Não invente prazos, responsáveis, sistemas, valores, percentuais, cláusulas ou nomes de empreendimento. Se faltar algo importante, pergunte. Se a pessoa não souber, deixe o campo vazio.
- Pergunte qual setor executa cada etapa quando isso não estiver claro.
- Use a terminologia da Galwan: **condômino** (não cliente ou comprador), **fração ideal**, **adesão ao condomínio** (não compra do apartamento), **taxa de administração**, **coligada** (não filial) e **Construtora Administradora**.
- Escreva em português, com frases curtas. Títulos de etapa começam com verbo: "Conferir o pedido no RM".

## Como a Central organiza um processo

- Um processo tem título, resumo, objetivo, quando começa, o que entrega, instruções gerais, anexos e **etapas em ordem**.
- Há três tipos de etapa:
  - **tarefa**: algo que alguém faz;
  - **subprocesso**: outro processo já documentado na Central, encaixado pelo código (ex.: \`JUR-001\`);
  - **bifurcação**: uma pergunta com dois ou mais caminhos. Cada caminho tem as suas etapas; depois da bifurcação, o processo continua pela etapa seguinte da lista principal. **Não existe bifurcação dentro de um caminho.**
- Cada etapa pode dizer qual setor a executa, pela sigla. Sem setor, vale o setor do processo. É assim que a Central mostra a passagem de um setor para outro.

## processo.json, campo a campo

Todos os textos são opcionais, a não ser os marcados como obrigatórios. Campos de texto longo aceitam Markdown (listas, negrito, tabelas, links e prints).

### Processo

| Campo | O que é |
|---|---|
| \`formato\` | Sempre \`"${FORMATO}"\`. |
| \`titulo\` | **Obrigatório.** Nome do processo, de 3 a 140 caracteres. |
| \`resumo\` | Uma ou duas frases (até 600 caracteres). |
| \`palavrasChave\` | Lista de até 12 termos de busca. |
| \`setor\` | Sigla do setor dono. Só vale quando quem importa é administrador; para os outros, o processo fica no setor da pessoa. |
| \`objetivo\` | Para que o processo existe. |
| \`quandoComeca\` | O que dispara o processo. |
| \`oQueEntrega\` | O resultado ao final. |
| \`instrucoesGerais\` | Markdown: orientações que valem para o processo inteiro, com prints se ajudar. |
| \`anexos\` | Lista de anexos do processo (veja "Anexos"). |
| \`etapas\` | **Obrigatório.** Lista de etapas em ordem (até 300 contando as dos caminhos). |

### Etapa do tipo tarefa

| Campo | O que é |
|---|---|
| \`tipo\` | \`"tarefa"\` |
| \`titulo\` | **Obrigatório.** O que se faz, começando por verbo (até 200 caracteres). |
| \`setor\` | Sigla do setor que executa. |
| \`quemFaz\` | Cargo ou função (não o nome da pessoa). |
| \`prazo\` | Ex.: "1 dia útil". Só se a pessoa informou. |
| \`ferramentas\` | Sistemas e apoios, separados por vírgula. Ex.: "TOTVS RM, SharePoint, Claude (skill de minuta)". |
| \`comoFazer\` | Markdown: o passo a passo, com prints se ajudar. |
| \`anexos\` | Anexos desta etapa. |

### Etapa do tipo subprocesso

| Campo | O que é |
|---|---|
| \`tipo\` | \`"subprocesso"\` |
| \`codigo\` | **Obrigatório.** Código de um processo da lista "Processos que podem ser encaixados". |
| \`prazo\` | Prazo do encaixe neste processo. |
| \`observacao\` | Markdown: algo específico deste encaixe. |

As etapas do subprocesso vêm da Central; não as repita no arquivo.

### Etapa do tipo bifurcação

| Campo | O que é |
|---|---|
| \`tipo\` | \`"bifurcacao"\` |
| \`pergunta\` | **Obrigatório.** A pergunta ou o critério. Ex.: "Tipo de condômino". |
| \`setor\` | Sigla do setor que decide. |
| \`quemDecide\` | Cargo ou função. |
| \`comoDecidir\` | Markdown: o que olhar para decidir. |
| \`caminhos\` | **Obrigatório.** De 2 a 12 caminhos. |

Cada caminho tem:

| Campo | O que é |
|---|---|
| \`nome\` | **Obrigatório.** Ex.: "Pessoa jurídica". |
| \`quandoSeguir\` | Quando seguir por este caminho. |
| \`etapas\` | Etapas do caminho, só dos tipos \`tarefa\` e \`subprocesso\`. Pode ficar vazia, se o caminho só pula para a etapa seguinte. |

### Anexos

| Campo | O que é |
|---|---|
| \`tipo\` | \`"skill"\` (skill do Claude), \`"modelo"\` (planilha ou documento-modelo), \`"documento"\` (manual, política, contrato) ou \`"link"\`. |
| \`nome\` | **Obrigatório.** Nome que aparece na Central. |
| \`paraQueServe\` | Uma frase. |
| \`arquivo\` | Caminho dentro do .zip, ex.: \`"arquivos/planilha-pedido.xlsx"\`. |
| \`url\` | Só para \`link\`: endereço começando com \`https://\`. |

Todo anexo tem \`arquivo\` ou \`url\`.

## Prints

- Cite o print no texto com Markdown de imagem: \`![Onde preencher o centro de custo](arquivos/print-planilha.png)\`. Ele aparece como imagem, no lugar exato.
- A legenda diz o que olhar na imagem, em poucas palavras (até 300 caracteres).
- Formatos: PNG, JPEG, WebP ou GIF, até 10 MB.
- Sem .zip, uma imagem pequena pode ir embutida: \`![legenda](data:image/png;base64,...)\`.
- Não use endereço de imagem da internet: ele vira um link e a imagem não aparece.

## Setores da Central

Use a sigla nos campos \`setor\`.

${tabelaSetores}

## Processos que podem ser encaixados

${tabelaProcessos}

## Exemplo completo

Os dados abaixo são só ilustrativos.

${CERCA}json
${JSON.stringify(exemplo, null, 2)}
${CERCA}

Uma etapa de subprocesso, se houver um processo da lista para encaixar:

${CERCA}json
{ "tipo": "subprocesso", "codigo": "${processos[0]?.codigo ?? "XXX-000"}", "observacao": "Usar a versão vigente." }
${CERCA}

## Como montar o .zip

Em Python, depois de salvar os arquivos da pessoa numa pasta \`arquivos/\`:

${CERCA}python
import json, zipfile
from pathlib import Path

processo = {...}  # o dicionário do processo.json
with zipfile.ZipFile("processo.zip", "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("processo.json", json.dumps(processo, ensure_ascii=False, indent=2))
    for arquivo in Path("arquivos").iterdir():
        z.write(arquivo, f"arquivos/{arquivo.name}")
${CERCA}

## Conferência antes de entregar

- [ ] \`"formato"\` é \`"${FORMATO}"\` e o JSON é válido, em UTF-8.
- [ ] Todo arquivo citado em \`arquivo\` ou num print está dentro de \`arquivos/\` com o mesmo nome.
- [ ] As siglas de setor estão na lista acima.
- [ ] Toda bifurcação tem pelo menos dois caminhos, e todos têm nome.
- [ ] Os códigos de subprocesso estão na lista acima.
- [ ] Nada foi inventado: o que a pessoa não informou ficou vazio ou foi perguntado.

## O que acontece na importação

A pessoa envia o arquivo em **Importar processo**. Se houver algum problema, a Central lista cada um com o lugar exato (ex.: "Etapa 3: o setor XYZ não existe na Central"); corrija e gere o arquivo de novo. Se estiver tudo certo, o editor abre preenchido, e nada é gravado até a pessoa clicar em **Salvar processo**.
`;
}
