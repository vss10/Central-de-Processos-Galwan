# Central de Processos Galwan

Sistema interno para registrar **como cada processo da Galwan é feito**, setor por setor: o passo a passo, o histórico de como ele evoluiu e tudo o que é preciso para executá-lo (skills do Claude, modelos, documentos, links e sistemas).

A Central documenta processos; ela não acompanha cada execução nem manda notificações. Todos os avisos ficam dentro dela.

## O que ele faz

- **Mapa da Galwan** no Início: os setores num anel em volta da Galwan, ligados pelos processos que passam de um para o outro. Os códigos ficam junto das linhas, e clicar num código abre um balão com o processo e os setores por onde ele passa. Um processo que fica num setor só aparece num ramo curto preso à caixa do setor. O mapa tem zoom de 50% a 300% (botões, `Ctrl` + rolagem, pinça no touchpad, teclas `+` `-` `0`), arrastar e tela cheia.
- **Assistente do mapa**: a caixa Galwan, no centro do mapa, abre uma conversa com o Claude (Opus 5.5) sobre os processos. Ele responde só com o que a pessoa pode ver e cita os processos pelo código, com link. Veja [Assistente do mapa](#assistente-do-mapa).
- **Processos por setor**, com código próprio (ex.: `JUR-001`), responsável, resumo, palavras-chave, objetivo, quando começa e o que entrega.
- **Passo a passo em etapas**: cada etapa tem setor executor, quem faz, prazo, ferramentas, aplicações, instruções com prints e anexos.
- **Subprocessos**: um processo pode encaixar outros processos como etapas. Quando o subprocesso ganha uma nova versão, a mudança aparece automaticamente na versão vigente de quem o usa. As versões antigas ficam congeladas: cada uma mostra o subprocesso como ele era quando foi registrada.
- **Bifurcações (caminhos)**: a partir de um ponto, o processo pode seguir caminhos diferentes. Por exemplo, a adesão começa igual para todos e depois se divide em pessoa física, pessoa jurídica e permuta. Cada caminho tem as próprias etapas, numeradas 3A.1, 3B.1 e assim por diante. Se houver etapas depois da bifurcação, os caminhos se reencontram nelas; se não houver, cada caminho termina o processo. No modo passo a passo, a pessoa escolhe o caminho ao chegar na bifurcação.
- **Cores por setor**: cada etapa leva a cor do setor que a executa, para enxergar por quais setores o processo passa.
- **Três formas de ver um processo**
  - *Fluxo*: lista vertical com os subprocessos abertos dentro do processo principal.
  - *Mapa por setores*: raias por setor, com as passagens de um setor para outro destacadas.
  - *Executar passo a passo*: modo guiado, uma etapa por vez, com checklist e progresso. O progresso fica salvo no navegador, por versão.
- **Versões**: cada mudança na forma de fazer vira uma nova versão, com o registro obrigatório de "o que mudou". As versões antigas continuam consultáveis e podem ser comparadas ("antes × depois"). Se duas pessoas editarem o mesmo processo ao mesmo tempo, quem salvar por último é avisado e nada é sobrescrito. Título e resumo podem ser corrigidos sem versão nova.
- **Anexos**: skills do Claude (`.zip`, `.skill`, `SKILL.md`), modelos, documentos e links, no processo ou em cada etapa. Arquivos de texto podem ser lidos direto na tela. Prints são colados no texto das instruções.
- **Aplicações**: catálogo dos sistemas, painéis, planilhas e automações (ex.: Galwan CRM). Cada aplicação tem os setores que a usam e o setor que a mantém, em geral o TI. As aplicações são vinculadas à mão a etapas ou ao processo inteiro.
- **Importar processo**: o Claude gera um arquivo (`processo.json`, ou um `.zip` com os arquivos) a partir da descrição do processo; a Central confere tudo e abre o editor já preenchido para revisar e salvar. Veja [Importar processos](#importar-processos).
- **Pedidos de acesso**: quem vê um processo ou uma aplicação com cadeado pode pedir acesso. Aprovar o pedido libera para o setor de quem pediu.
- **Revisão periódica e Painel**: cada processo tem um prazo de revisão (padrão 12 meses, de 1 a 120, vazio para não revisar). Registrar uma nova versão ou confirmar que o processo continua igual conta como revisão. O *Painel* mostra as revisões que vencem logo e as vencidas, os setores sem processo e as etapas sem "Quem faz" ou "Quem decide".
- **Busca rápida** com `Ctrl K`.
- **Continuidade**: ao desativar uma pessoa, o administrador escolhe quem assume os processos dela. Nada fica sem dono.
- **Registro de atividades**: versões, acessos, revisões, aplicações e ações de administração (cadastro e desativação de pessoas, senhas provisórias, setores), com autor e data, em *Administração › Registro de atividades*.

## Quem vê e quem edita

| Ação | Quem pode |
| --- | --- |
| Ver um processo | Todo o setor dono; setores com quem ele foi compartilhado; todos, se o acesso for "Toda a Galwan"; administradores |
| Saber que um processo existe | Toda a Galwan: quem não vê o conteúdo enxerga código, título, setor e resumo com cadeado e pode pedir acesso. O processo **oculto** não aparece para quem não o vê, nem pelo nome |
| Registrar nova versão, mudar acesso, transferir responsável, arquivar | O responsável pelo processo, o gestor do setor dono e administradores |
| Documentar ou importar um processo novo | Qualquer pessoa (no próprio setor; administradores escolhem o setor) |
| Cadastrar e editar aplicações | Gestores dos setores que usam ou mantêm a aplicação, e administradores |
| Gerenciar pessoas e setores | Administradores |

As aplicações seguem as mesmas regras de ver e de saber que existe, com os setores que a usam no lugar do setor dono. Quem não vê a aplicação não recebe o link, e o setor que a mantém sempre a vê.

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

### Assistente do mapa

O assistente usa a API da Anthropic (modelo `claude-opus-5-5`). Para ligá-lo, cole a chave em `ANTHROPIC_API_KEY` no `.env` e reinicie a Central. Sem a chave, o assistente avisa que ainda não foi configurado e o resto da Central funciona normalmente.

- O acesso é garantido antes do modelo: a cada pergunta, o material de consulta é montado só com o que aquela pessoa pode ver. Processos com cadeado entram só com código, título, setor e resumo. Ocultos que ela não vê, arquivados e exemplos ficam de fora.
- O material de cada processo traz a versão vigente completa, as palavras-chave e o histórico de versões (só o "o que mudou" de cada uma).
- O texto das perguntas, os tokens e o custo estimado de cada resposta ficam guardados. O administrador vê as últimas perguntas e o gasto do mês no *Painel*.
- Não há limite de perguntas por pessoa.

### Importar processos

Em *Importar processo › Baixar instruções para o Claude*, a Central gera um documento com o formato do arquivo (`central-de-processos/1`), as regras de conteúdo e a lista atual de setores e de processos que a pessoa pode encaixar como subprocesso. A pessoa entrega esse documento ao Claude junto com a descrição do processo e os arquivos, e envia o resultado na mesma tela.

O arquivo pode ser só o `processo.json` ou um `.zip` com o `processo.json` e uma pasta `arquivos/` (até 50 MB). Se houver problemas, a Central lista cada um com o lugar exato. Se estiver tudo certo, o editor abre preenchido, e nada é gravado até a pessoa clicar em **Salvar processo**. O formato está em `src/lib/importacao/formato.ts`, e as instruções, em `src/lib/importacao/instrucoes.ts`; mudou um, muda o outro.

## Publicar para a empresa

```bash
npm run build
npm start                   # porta 3000; use -p para outra
```

Antes de abrir para todos:

1. **HTTPS**: publique atrás de um proxy com certificado (IIS, Nginx, Apache, Azure App Service etc.) e defina `COOKIE_SECURE="true"`. O proxy deve repassar o IP de quem acessa em `X-Forwarded-For`: o limite de tentativas de login conta por e-mail e por IP.
2. **Banco**: o SQLite atende bem um servidor único. Veja abaixo como migrar para Postgres, se precisar.
3. **Backup**: é automático (veja abaixo). Confira que a pasta de backups está num disco que também é copiado para fora do servidor.
4. **Exemplos**: rode `npm run db:limpar-exemplos` ou crie o banco com `SEED_EXEMPLOS="false"`.

Para publicar num servidor com Docker (`Dockerfile` e `compose.yml`) atrás do Apache, siga o roteiro em [`deploy/RUNBOOK.md`](deploy/RUNBOOK.md).

### Backup

O servidor faz sozinho um backup por dia, em `./backups` (ou em `BACKUP_DIR`), e guarda os 14 mais recentes (`BACKUP_MANTER`). Cada backup é uma pasta `backup-AAAA-MM-DD_HHMMSS` com:

- `central.db`: cópia consistente do banco, feita com o sistema em uso;
- `uploads/`: os anexos. Arquivos que já estavam no backup anterior entram como link físico e não ocupam espaço de novo.

Banco e anexos vão sempre juntos, porque um não serve sem o outro. Para fazer um backup na hora, use `npm run backup`. Para usar só o Agendador de Tarefas do Windows, desligue o automático com `BACKUP_AUTOMATICO="false"` e agende `npm run backup`.

**Restaurar:** pare o servidor, copie `central.db` para `prisma/central.db` e o conteúdo de `uploads/` para `storage/uploads` (ou `STORAGE_DIR`), e suba de novo.

### Arquivos sem uso

Um arquivo enviado no editor (ou numa importação) e descartado sem salvar fica no disco por até 24 horas e depois é apagado. O servidor faz essa limpeza a cada 6 horas, e ela também pode ser feita na hora com `npm run arquivos:limpar`. Os arquivos de versões antigas continuam guardados, porque o histórico precisa deles. O `db:limpar-exemplos` apaga os arquivos dos exemplos.

Cada arquivo pode ter até 50 MB e cada print até 10 MB. Cada pessoa pode enviar até 1 GB a cada 24 horas, e a Central deixa de aceitar arquivos quando o disco fica com menos de 10 GB livres.

### Migrar para Postgres

Não basta trocar o `provider`: as migrações em `prisma/migrations` foram geradas para SQLite (veja `migration_lock.toml`) e não rodam no Postgres. O caminho é:

1. Faça um backup (`npm run backup`).
2. Em `prisma/schema.prisma`, troque `provider = "sqlite"` por `provider = "postgresql"` e aponte a `DATABASE_URL` para o Postgres.
3. Guarde a pasta `prisma/migrations` atual fora do projeto e gere uma migração inicial nova para Postgres com `npx prisma migrate dev --name inicial`.
4. Copie os dados do SQLite para o Postgres, por exemplo com o [pgloader](https://pgloader.io/) (`pgloader prisma/central.db postgresql://...`). Use a opção de só dados, porque as tabelas já foram criadas pela migração.
5. O backup automático passa a copiar só os anexos. O banco fica com o `pg_dump` do servidor de banco.

## Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Ambiente de desenvolvimento |
| `npm run build` / `npm start` | Build e servidor de produção |
| `npm run setup` | Aplica as migrações e roda o seed |
| `npm run db:migrate` | Cria uma migração nova após mudar o `schema.prisma` |
| `npm run db:deploy` | Aplica as migrações pendentes (sem seed), como numa atualização |
| `npm run db:seed` | Roda só o seed |
| `npm run db:reset` | Apaga e recria o banco (perde os dados) |
| `npm run db:limpar-exemplos` | Remove processos e pessoas de exemplo |
| `npm run backup` | Backup do banco e dos anexos, na hora |
| `npm run arquivos:limpar` | Apaga anexos enviados e descartados há mais de 24 h |
| `npm test` | Testes automatizados (regras de acesso, subprocessos e bifurcações, salvar e importar processos, mapa, zoom, revisões, assistente, login) |
| `npm run typecheck` | Checagem de tipos |

## Estrutura

```
prisma/
  schema.prisma            modelo de dados (setores, pessoas, processos, versões, etapas, caminhos,
                           anexos, aplicações, pedidos de acesso, atividades, perguntas ao assistente)
  migrations/              histórico das mudanças no banco
  seed.ts                  carga inicial
src/
  middleware.ts            exige sessão em todas as páginas
  instrumentation.ts       rotinas automáticas: backup diário e limpeza de arquivos sem uso
  lib/
    permissoes.ts          regras de quem vê, quem sabe que existe e quem edita
    processos.ts           consultas, incluindo a carga da árvore de subprocessos (uma consulta por nível)
    montar-arvore.ts       monta a árvore e escolhe a versão de cada subprocesso (vigente ou da época)
    arvore.ts              numeração das etapas, passos do Executar e percurso entre setores
    mapa.ts                cálculo do mapa da Galwan: anel de setores, ligações e ramos
    zoom.ts                cálculo do zoom do mapa
    revisoes.ts            vencimento da revisão periódica
    painel.ts              consultas do Painel
    pedidos.ts             pedidos de acesso esperando resposta
    aplicacoes.ts          consultas de aplicações
    importacao/            formato do processo.json, leitura do .zip e instruções para o Claude
    assistente/            material de consulta, instruções e custo do assistente do mapa
    limite-login.ts        limite de tentativas de login (no banco)
    backup.ts, limpeza.ts  backup e limpeza de arquivos sem uso
    armazenamento.ts       gravação dos anexos em disco, com cota por pessoa
    acoes/                 gravações (sessão, processos, revisões, pedidos, aplicações, administração)
  components/
    mapa/                  mapa da Galwan, zoom e balões
    assistente/            conversa com o assistente
    processo/              fluxo, mapa por setores, detalhe da etapa, modo execução, acesso, revisão
    editor/                editor de etapas com arrastar e soltar, prints, anexos, aplicações, subprocesso
    aplicacoes/            cartão e cadastro de aplicações
    admin/                 pessoas e setores
  app/
    (app)/                 páginas com a barra lateral (Início, processos, setores, aplicações,
                           Painel, pedidos, administração, perfil)
    executar/[id]/         modo passo a passo em tela cheia
    api/                   upload, anexos, imagens, busca, importação, assistente e saúde
scripts/                   backup e limpeza manuais
deploy/                    roteiro e configuração da publicação com Docker e Apache
tests/                     testes automatizados (Vitest)
```

Visual: segue o design system **Galwan - Design System** (azul institucional dominante, vermelho só como fio/marcador, Titillium Web, logos oficiais em `public/marca`). As cores dos setores começam pelas cores institucionais e auxiliares da marca e podem ser trocadas em *Administração › Setores*.
