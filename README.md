# Central de Processos Galwan

Sistema interno para registrar **como cada processo da Galwan é feito**, setor por setor: o passo a passo, o histórico de como ele evoluiu e tudo o que é preciso para executá-lo (skills do Claude, modelos, documentos, links).

## O que ele faz

- **Processos por setor**, com código próprio (ex.: `JUR-001`), responsável, resumo, objetivo, gatilho e entrega.
- **Passo a passo em blocos ("caixinhas")**: cada etapa tem setor executor, quem faz, prazo, ferramentas, instruções e anexos.
- **Processos encaixados**: um processo pode usar outros processos como etapas. Quando o processo encaixado ganha uma nova versão, a mudança aparece automaticamente na versão vigente de quem o usa. As versões antigas ficam congeladas: cada uma mostra o subprocesso como ele era quando foi registrada.
- **Bifurcações (caminhos)**: a partir de um ponto, o processo pode seguir caminhos diferentes. Por exemplo, a adesão começa igual para todos e depois se divide em pessoa física, pessoa jurídica e permuta. Cada caminho tem as próprias etapas, numeradas 3A.1, 3B.1 e assim por diante. Se houver etapas depois da bifurcação, os caminhos se reencontram nelas; se não houver, cada caminho termina o processo. No modo passo a passo, a pessoa escolhe o caminho ao chegar na bifurcação.
- **Cores por setor**: cada caixinha leva a cor do setor que a executa, para enxergar por quais departamentos o processo passa.
- **Três formas de ver um processo**
  - *Fluxo*: lista vertical com os subprocessos abertos dentro do processo principal.
  - *Mapa por setores*: raias por departamento, com as passagens de um setor para outro destacadas.
  - *Executar passo a passo*: modo guiado, uma etapa por vez, com checklist e progresso.
- **Versões**: cada mudança na forma de fazer vira uma nova versão, com o registro obrigatório de "o que mudou". As versões antigas continuam consultáveis e podem ser comparadas ("antes × depois"). Se duas pessoas editarem o mesmo processo ao mesmo tempo, quem salvar por último é avisado e nada é sobrescrito.
- **Anexos**: skills do Claude (`.zip`, `.skill`, `SKILL.md`), modelos, documentos e links, no processo ou em cada etapa. Arquivos de texto podem ser lidos direto na tela.
- **Busca rápida** com `Ctrl K`.
- **Continuidade**: ao desativar uma pessoa, o administrador escolhe quem assume os processos dela. Nada fica sem dono.
- **Registro de atividades**: versões, acessos e ações de administração (cadastro e desativação de pessoas, senhas provisórias, setores), com autor e data, em *Administração › Registro de atividades*.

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

1. **HTTPS**: publique atrás de um proxy com certificado (IIS, Nginx, Azure App Service etc.) e defina `COOKIE_SECURE="true"`. O proxy deve repassar o IP de quem acessa em `X-Forwarded-For`: o limite de tentativas de login conta por e-mail e por IP.
2. **Banco**: o SQLite atende bem um servidor único. Veja abaixo como migrar para Postgres, se precisar.
3. **Backup**: é automático (veja abaixo). Confira que a pasta de backups está num disco que também é copiado para fora do servidor.
4. **Exemplos**: rode `npm run db:limpar-exemplos` ou crie o banco com `SEED_EXEMPLOS="false"`.

### Backup

O servidor faz sozinho um backup por dia, em `./backups` (ou em `BACKUP_DIR`), e guarda os 14 mais recentes (`BACKUP_MANTER`). Cada backup é uma pasta `backup-AAAA-MM-DD_HHMMSS` com:

- `central.db`: cópia consistente do banco, feita com o sistema em uso;
- `uploads/`: os anexos. Arquivos que já estavam no backup anterior entram como link físico e não ocupam espaço de novo.

Banco e anexos vão sempre juntos, porque um não serve sem o outro. Para fazer um backup na hora, use `npm run backup`. Para usar só o Agendador de Tarefas do Windows, desligue o automático com `BACKUP_AUTOMATICO="false"` e agende `npm run backup`.

**Restaurar:** pare o servidor, copie `central.db` para `prisma/central.db` e o conteúdo de `uploads/` para `storage/uploads` (ou `STORAGE_DIR`), e suba de novo.

### Arquivos sem uso

Um arquivo enviado no editor e descartado sem salvar fica no disco por até 24 horas e depois é apagado. O servidor faz essa limpeza a cada 6 horas, e ela também pode ser feita na hora com `npm run arquivos:limpar`. Os arquivos de versões antigas continuam guardados, porque o histórico precisa deles. O `db:limpar-exemplos` apaga os arquivos dos exemplos.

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
| `npm run db:reset` | Apaga e recria o banco (perde os dados) |
| `npm run db:limpar-exemplos` | Remove processos e pessoas de exemplo |
| `npm run backup` | Backup do banco e dos anexos, na hora |
| `npm run arquivos:limpar` | Apaga anexos enviados e descartados há mais de 24 h |
| `npm test` | Testes automatizados (regras de acesso, árvore de subprocessos, login) |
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
    processos.ts           consultas, incluindo a carga da árvore de subprocessos (uma consulta por nível)
    montar-arvore.ts       monta a árvore e escolhe a versão de cada subprocesso (vigente ou da época)
    arvore.ts              achata a árvore em passos e calcula o percurso entre setores
    limite-login.ts        limite de tentativas de login (no banco)
    backup.ts, limpeza.ts  backup e limpeza de arquivos sem uso (rodam sozinhos via instrumentation.ts)
    acoes/                 gravações (sessão, processos, administração)
  components/
    processo/              fluxo, mapa por setores, detalhe da etapa, modo execução, acesso
    editor/                editor de blocos com arrastar e soltar, anexos, escolha de subprocesso
    admin/                 pessoas, setores e registro de atividades
  app/
    (app)/                 páginas com a barra lateral
    executar/[id]/         modo passo a passo em tela cheia
    api/                   upload, download de anexos e busca
scripts/                   backup e limpeza manuais
tests/                     testes automatizados (Vitest)
```

Visual: segue o design system **Galwan - Design System** (azul institucional dominante, vermelho só como fio/marcador, Titillium Web, logos oficiais em `public/marca`). As cores dos setores começam pelas cores institucionais e auxiliares da marca e podem ser trocadas em *Administração › Setores*.
