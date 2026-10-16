# Central de Processos Galwan

Sistema interno para registrar **como cada processo da Galwan é feito**, setor por setor: o passo a passo, o histórico de como ele evoluiu e tudo o que é preciso para executá-lo (skills do Claude, modelos, documentos, links).

## O que ele faz

- **Processos por setor**, com código próprio (ex.: `JUR-001`), responsável, resumo, objetivo, gatilho e entrega.
- **Passo a passo em blocos ("caixinhas")**: cada etapa tem setor executor, quem faz, prazo, ferramentas, instruções e anexos.
- **Processos encaixados**: um processo pode usar outros processos como etapas. Quando o processo encaixado ganha uma nova versão, a mudança aparece automaticamente em quem o usa.
- **Cores por setor**: cada caixinha leva a cor do setor que a executa, para enxergar por quais departamentos o processo passa.
- **Três formas de ver um processo**
  - *Fluxo*: lista vertical com os subprocessos abertos dentro do processo principal.
  - *Mapa por setores*: raias por departamento, com as passagens de um setor para outro destacadas.
  - *Executar passo a passo*: modo guiado, uma etapa por vez, com checklist e progresso.
- **Versões**: cada mudança na forma de fazer vira uma nova versão, com o registro obrigatório de "o que mudou". As versões antigas continuam consultáveis e podem ser comparadas ("antes × depois").
- **Anexos**: skills do Claude (`.zip`, `.skill`, `SKILL.md`), modelos, documentos e links, no processo ou em cada etapa. Arquivos de texto podem ser lidos direto na tela.
- **Busca rápida** com `Ctrl K`.
- **Continuidade**: ao desativar uma pessoa, o administrador escolhe quem assume os processos dela. Nada fica sem dono.

## Quem vê e quem edita

| Ação | Quem pode |
| --- | --- |
| Ver um processo | Todo o setor dono; setores com quem ele foi compartilhado; todos, se for público; administradores |
| Registrar nova versão, mudar acesso, transferir responsável, arquivar | O responsável pelo processo, o gestor do setor dono e administradores |
| Documentar um processo novo | Qualquer pessoa (no próprio setor; administradores escolhem o setor) |
| Gerenciar pessoas e setores | Administradores |

Quando um processo encaixa outro que a pessoa não pode ver, a etapa aparece com cadeado: dá para enxergar o percurso completo entre setores sem expor o detalhamento.

## Como rodar

Requisitos: Node.js 22 ou superior.

```bash
npm install
cp .env.example .env        # depois edite o .env (veja abaixo)
npm run setup               # cria o banco e carrega setores, administrador e exemplos
npm run dev                 # http://localhost:3000
```

No `.env`, preencha obrigatoriamente:

- `SESSION_SECRET`: um valor aleatório longo (por exemplo, a saída de `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`);
- `ADMIN_SENHA`: a senha provisória do primeiro administrador (mínimo 8 caracteres). Sem ela o seed não roda.

**Primeiro acesso:** `admin@galwan.local` com a senha definida em `ADMIN_SENHA`. O sistema pede a troca da senha no primeiro login.

### Processos e pessoas de exemplo

O seed cria cinco processos marcados como **Exemplo** (adesão de condômino passando por Comercial, Jurídico, Financeiro e Marketing; desligamento passando por RH e TI) e uma pessoa de exemplo por setor (`exemplo.comercial@exemplo.galwan`, `exemplo.juridico@…`, `exemplo.financeiro@…`, `exemplo.obra@…`, `exemplo.rh@…`), todas com a mesma senha do administrador. Servem para testar as permissões entrando com setores diferentes.

Os exemplos não contêm dados contratuais ou financeiros reais. Para removê-los antes de começar a usar:

```bash
npm run db:limpar-exemplos
```

Para não criá-los, use `SEED_EXEMPLOS="false"` no `.env` antes do `npm run setup`.

## Publicar para a empresa

```bash
npm run build
npm start                   # porta 3000; use -p para outra
```

Antes de abrir para todos:

1. **HTTPS**: publique atrás de um proxy com certificado (IIS, Nginx, Azure App Service etc.) e defina `COOKIE_SECURE="true"`.
2. **Banco**: o SQLite atende bem um servidor único. Para várias instâncias ou mais robustez, troque o `provider` em `prisma/schema.prisma` para `postgresql`, ajuste a `DATABASE_URL` e rode `npm run db:deploy`.
3. **Backup**: copie periodicamente o banco (`prisma/central.db`) e a pasta de anexos (`storage/uploads`, ou o que estiver em `STORAGE_DIR`).
4. **Exemplos**: rode `npm run db:limpar-exemplos` ou crie o banco com `SEED_EXEMPLOS="false"`.

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Ambiente de desenvolvimento |
| `npm run build` / `npm start` | Build e servidor de produção |
| `npm run setup` | Aplica as migrações e roda o seed |
| `npm run db:migrate` | Cria uma migração nova após mudar o `schema.prisma` |
| `npm run db:reset` | Apaga e recria o banco (perde os dados) |
| `npm run db:limpar-exemplos` | Remove processos e pessoas de exemplo |
| `npm run typecheck` | Checagem de tipos |

## Estrutura

```
prisma/
  schema.prisma            modelo de dados (setores, pessoas, processos, versões, etapas, anexos)
  seed.ts                  carga inicial
src/
  middleware.ts            exige sessão em todas as páginas
  lib/
    permissoes.ts          regras de quem vê e quem edita
    processos.ts           consultas, incluindo a árvore de subprocessos
    arvore.ts              achata a árvore em passos e calcula o percurso entre setores
    acoes/                 gravações (sessão, processos, administração)
  components/
    processo/              fluxo, mapa por setores, detalhe da etapa, modo execução, acesso
    editor/                editor de blocos com arrastar e soltar, anexos, escolha de subprocesso
    admin/                 pessoas e setores
  app/
    (app)/                 páginas com a barra lateral
    executar/[id]/         modo passo a passo em tela cheia
    api/                   upload, download de anexos e busca
```

Visual: segue o design system **Galwan - Design System** (azul institucional dominante, vermelho só como fio/marcador, Titillium Web, logos oficiais em `public/marca`). As cores dos setores começam pelas cores institucionais e auxiliares da marca e podem ser trocadas em *Administração › Setores*.
