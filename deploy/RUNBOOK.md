# Roteiro da VPS — Central de Processos

O que se faz **uma vez** para pôr a Central de Processos na VPS da Galwan, e o que se repete a
cada versão nova. Escrito para ser seguido de cima a baixo, num terminal de root, com este
repositório aberto do lado. Segue o molde do CRM (`deploy/RUNBOOK.md` do CRM-Galwan): quem já
subiu o CRM reconhece cada passo.

Decisões que este roteiro executa (23/10/2026):

- **Onde:** a VPS que já existe (143.95.222.20, AlmaLinux 9, cPanel/WHM, HostGator), junto com
  o CRM, os hotsites e o e-mail.
- **Endereço:** `https://processos.galwan.com.br`.
- **Ambiente:** só produção. A versão nova é testada antes no notebook, com a mesma imagem
  Docker (`docker compose -p central-teste up -d`).
- **Borda:** o Apache do cPanel, com certificado do AutoSSL. Ele encaminha para o container em
  `127.0.0.1:8002`.
- **Conta cPanel:** uma própria, `processos`.
- **Dados:** banco SQLite, anexos e backups locais moram no volume `central-prod_dados`. No
  primeiro dia, os dados vêm do notebook (SUP-001 e o administrador).
- **Backup:** só local por enquanto, um por dia, 14 dias, no próprio volume. **Se o disco da
  VPS se perder, perde-se a Central.** A seção "Backup" diz como tirar uma cópia à mão e como
  ligar o backup externo depois.

## O CRM vem primeiro

A VPS é a do CRM, que é crítico. Medido no notebook, com o mesmo container e o mesmo teto do
`compose.yml` (23/10/2026): a Central parada usa 65 MB de memória e 0% de CPU; no teste completo
(login, importação com arquivo de 12 MB, salvar, baixar) chegou a 310 MB e usou 5 segundos de
CPU no total. O `compose.yml` limita a Central a 1 dos 4 processadores e 1 GB de memória, sem
swap: nem um defeito nela tira mais que isso do CRM.

Dois passos deste roteiro tocam o que o CRM usa e por isso vão **fora do horário de uso**
(antes das 8h, no almoço ou depois das 18h), marcados com ⏰:

- **o build da imagem** (seção 3 e cada versão nova): alguns minutos de CPU alta;
- **o reinício do Apache** (seção 4.3): o mesmo Apache atende o CRM e fica alguns segundos sem
  responder. O `httpd -t` antes do reinício é o que impede um erro de configuração de derrubar o
  CRM junto.

## 0. Antes de tocar na VPS

- [ ] **DNS.** Na Cloudflare, registro `A` `processos` → `143.95.222.20`, com o proxy
      **desligado** (nuvem cinza): com a nuvem laranja a prova do AutoSSL falha, e o limite de
      tentativas de login passaria a ver só o IP da Cloudflare. Quem cria é a Fernanda.
      Conferir antes de seguir: `nslookup processos.galwan.com.br` devolve o IP da VPS.
- [ ] **Acesso.** A rede do escritório bloqueia as portas 22 e 2087. O que funciona: hotspot do
      celular com `ssh root@143.95.222.20`, ou o Terminal do WHM.
- [ ] **Versão.** Uma tag anotada na `main` do GitHub, em CalVer, com o que a operação precisa
      saber. Exemplo: `git tag -a v2026.10.23 -m "Primeira versão na VPS" && git push origin v2026.10.23`.
- [ ] **Ponto de retorno.** A HostGator não tem snapshot desta VPS. Antes de mexer no Apache,
      cópia do que este roteiro toca:
  ```bash
  mkdir -p /root/antes-central && cp -a /etc/apache2/conf /etc/apache2/conf.d /root/antes-central/
  ```

## 1. A pasta e o clone

```bash
mkdir -p /srv/central && chmod 700 /srv/central && cd /srv/central
ssh-keygen -t ed25519 -N "" -f /root/.ssh/github-central -C "vps galwan, leitura da Central de Processos"
printf 'Host github-central\n  HostName github.com\n  User git\n  IdentityFile /root/.ssh/github-central\n  IdentitiesOnly yes\n' >> /root/.ssh/config
chmod 600 /root/.ssh/config
cat /root/.ssh/github-central.pub   # GitHub → Central-de-Processos-Galwan → Settings → Deploy keys, SEM escrita
git clone git@github-central:vss10/Central-de-Processos-Galwan.git prod
cd prod && git checkout v2026.10.23
```

A chave de deploy é só de leitura e só deste repositório. O `chmod 700` importa: os hotsites
rodam PHP como `galwan54`, e um plugin de WordPress comprometido lê o que esse usuário alcança.
O `.env`, com o segredo da sessão, não pode estar entre eles.

## 2. O `.env`

```bash
cd /srv/central/prod && python3 - v2026.10.23 <<'EOF'
import sys, secrets, pathlib
v = {
    "SESSION_SECRET": secrets.token_urlsafe(48),
    "COOKIE_SECURE": "true",
    "SEED_EXEMPLOS": "false",
    "BACKUP_AUTOMATICO": "true",
    "BACKUP_MANTER": "14",
    "APP_PORT": "8002",
    "IMAGE_TAG": sys.argv[1],
}
p = pathlib.Path(".env")
p.write_text("".join(f"{k}={valor}\n" for k, valor in v.items()), encoding="utf-8")
p.chmod(0o600)
print("ok:", p.resolve())
EOF
```

Banco, anexos e backups (`DATABASE_URL`, `STORAGE_DIR`, `BACKUP_DIR`) não entram no `.env`: o
`compose.yml` aponta os três para o volume. Guardar uma cópia do `.env` no cofre da empresa.
Trocar o `SESSION_SECRET` derruba todas as sessões abertas, e mais nada.

## 3. A imagem ⏰

```bash
cd /srv/central/prod
docker compose --profile manual build
docker images | grep central-processos
```

Saem duas imagens: `central-processos` (o app, uns 600 MB) e `central-processos-migrar` (a
migração do banco, maior, porque leva as ferramentas de build). A base do Node vem presa pela
digest no `Dockerfile`.

## 4. A borda: conta cPanel, certificado, include

### 4.1 A conta `processos`

Pela linha de comando, e não pelo formulário do WHM: o Bitdefender das máquinas da empresa
bloqueia formulário de senha enviado a um IP puro.

```bash
PW=$(python3 -c "import secrets;print(secrets.token_urlsafe(24))")
whmapi1 --output=jsonpretty createacct username=processos domain=processos.galwan.com.br password="$PW" \
    contactemail=ti@galwan.com.br hasshell=0 cgi=0 \
    maxaddon=0 maxpark=0 maxsub=0 maxsql=0 maxftp=0 maxpop=0 maxlst=0 \
    | grep -E '"result"|"reason"'
grep -n "ServerName processos" /etc/apache2/conf/httpd.conf
echo "processos: $PW"; unset PW
```

Esperado: `"result" : 1` e um `ServerName` (só a porta 80; o vhost da 443 nasce com o
certificado). A senha vai para o cofre; root entra na conta pelo WHM sem ela. A conta não tem
site nem PHP: existe para o Apache ter o vhost e o AutoSSL ter onde provar o domínio, e para o
log de acesso ficar legível só por root.

Se o WHM recusar por limite de contas da licença, a alternativa é o subdomínio na `galwan54`:
os caminhos abaixo trocam `processos` por `galwan54`, e o log de acesso fica legível pelos
hotsites.

### 4.2 O certificado

```bash
/usr/local/cpanel/bin/autossl_check --user=processos
ls /var/cpanel/ssl/apache_tls/ | grep processos
grep -n "ServerName processos" /etc/apache2/conf/httpd.conf
```

Esperado: a pasta `processos.galwan.com.br` e o `ServerName` duas vezes (80 e 443). Se não vier,
WHM → SSL/TLS → Gerenciar AutoSSL → registros: quase sempre é DNS ainda apontando para outro
lugar ou a nuvem laranja ligada.

### 4.3 O include do Apache ⏰

```bash
U=/etc/apache2/conf.d/userdata
H=processos.galwan.com.br
install -d -m 755 $U/ssl/2_4/processos/$H $U/std/2_4/processos/$H
\cp -f /srv/central/prod/deploy/apache/ssl/$H.conf          $U/ssl/2_4/processos/$H/central.conf
\cp -f /srv/central/prod/deploy/apache/std/redirect-https.conf $U/std/2_4/processos/$H/central.conf
/scripts/ensure_vhost_includes --user=processos
httpd -t
```

A barra antes do `cp` importa: o shell de root desta VPS tem `cp` configurado para perguntar
antes de sobrescrever, e a pergunta engole as linhas seguintes de um bloco colado.

`httpd -t` tem que dizer `Syntax OK`. Só então, porque o mesmo Apache serve os hotsites e o CRM:

```bash
/scripts/restartsrv_httpd
grep -c "userdata/ssl/2_4/processos\|userdata/std/2_4/processos" /etc/apache2/conf/httpd.conf
curl -sI https://owresidence.com.br | head -1
curl -s -o /dev/null -w "%{http_code}\n" https://crm.galwan.com.br/healthz
curl -s -o /dev/null -w "%{http_code}\n" https://processos.galwan.com.br/api/saude
```

Esperado: o `grep` conta 2; o hotsite e o CRM respondem `200` (nada deles mudou); a Central
responde `503`, porque o container ainda não subiu.

Voltar atrás, se precisar:
`rm -r $U/ssl/2_4/processos $U/std/2_4/processos && /scripts/ensure_vhost_includes --all-users && /scripts/restartsrv_httpd`.

## 5. Os dados do notebook

Só no dia da troca, para não ficarem duas Centrais com dados diferentes.

**No notebook (PowerShell)**, depois de parar a Central dele (menu Iniciar → **Parar Central de
Processos**):

```powershell
cd "C:\Users\victor.setubal\Documents\Central de Processos Galwan"
npm run backup
$b = Get-ChildItem backups -Directory | Sort-Object Name | Select-Object -Last 1
tar -czf "$env:USERPROFILE\Desktop\central-migracao.tar.gz" -C $b.FullName .
scp "$env:USERPROFILE\Desktop\central-migracao.tar.gz" root@143.95.222.20:/root/
```

O `npm run backup` faz a cópia consistente do banco (`VACUUM INTO`) e dos anexos. O `scp` só
passa pelo hotspot. Se não der, suba o arquivo pelo Gerenciador de Arquivos do cPanel na conta
`processos` e, na VPS, troque `/root/central-migracao.tar.gz` por
`/home/processos/central-migracao.tar.gz` abaixo.

**Na VPS:**

```bash
mkdir -p /root/migracao-central && tar -xzf /root/central-migracao.tar.gz -C /root/migracao-central
ls -la /root/migracao-central /root/migracao-central/uploads | head -20   # central.db e uploads/
cd /srv/central/prod
docker compose run --rm --no-deps --entrypoint sh -v /root/migracao-central:/origem:ro app -c \
  'cp /origem/central.db /data/central.db && mkdir -p /data/uploads && cp -r /origem/uploads/. /data/uploads/ &&
   chmod 644 /data/central.db && chmod 755 /data/uploads && find /data/uploads -type f -exec chmod 644 {} + && ls -la /data'
docker compose --profile manual run --rm migrar
```

A cópia roda dentro do container, com o usuário do app (10001, que não existe na VPS): os
arquivos já nascem do dono certo. As
permissões são fixadas porque o `.tar.gz` vem do Windows, que não guarda as do Linux. A
migração tem que dizer `No pending migrations to apply` (o banco do notebook já está na versão
do código) ou aplicar só as que a tag trouxe.

## 6. Subir

```bash
cd /srv/central/prod
docker compose up -d
docker compose ps
ss -tlnp | grep ':8002 '
curl -fsS https://processos.galwan.com.br/api/saude
curl -sI https://processos.galwan.com.br/login | grep -iE "strict-transport|x-frame|x-powered"
```

O `ps` tem que mostrar o app `healthy`. O `ss` tem que mostrar a porta em `127.0.0.1`, **nunca**
em `0.0.0.0`; se mostrar `0.0.0.0`, `docker compose down` na hora e conferir o `ports:` do
`compose.yml`: sem firewall, isso é a Central na internet sem o Apache na frente (há teste disso
em `tests/deploy.test.ts`). A saúde responde `{"ok":true}`. Os cabeçalhos trazem
`Strict-Transport-Security` e `X-Frame-Options`, e não trazem `X-Powered-By`.

## 7. Boot

```bash
\cp -f /srv/central/prod/deploy/systemd/central-prod.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable central-prod
systemctl status central-prod --no-pager | head -5
```

O serviço só sobe o que está construído; não migra o banco. O Apache já sobe com a máquina, pelo
cPanel.

## 8. Conferir no navegador

- [ ] Entrar em `https://processos.galwan.com.br` com o administrador, com a mesma senha do
      notebook. Abrir o SUP-001.
- [ ] Anexar um arquivo de mais de 10 MB num processo de teste, salvar e baixar de volta: o
      tamanho tem que bater (é o limite do Apache que se confere; o teto é 50 MB).
- [ ] Importar um processo pela tela **Importar processo** e descartar o rascunho.
- [ ] Abrir de fora da rede da Galwan (celular no 4G).
- [ ] Criar as pessoas da equipe em Administração › Pessoas.

Com tudo certo: apagar a cópia em claro dos dados, `rm -r /root/migracao-central /root/central-migracao.tar.gz`
(ou `/home/processos/central-migracao.tar.gz`), e o arquivo da Área de Trabalho do notebook.

## 9. Desligar a Central do notebook

No notebook, apagar o atalho **Central de Processos** da pasta Inicializar e a pasta **Central de
Processos** do menu Iniciar. O banco do notebook fica como estava no dia da troca e não deve ser
usado de novo: a Central passa a ser só a da VPS.

## Backup

**Só local, por decisão de 23/10/2026.** O app faz uma cópia por dia, 2 minutos depois de subir e
de hora em hora confere se já passou um dia, e guarda as 14 mais recentes em `/data/backups` do
volume:

```bash
cd /srv/central/prod && docker compose exec app ls -la /data/backups
```

O backup diário do cPanel **não** cobre a Central: ele guarda as contas, e o volume do Docker fica
em `/var/lib/docker`. Enquanto não houver backup externo, tirar uma cópia para fora toda semana:

```bash
# Na VPS
V=$(docker volume inspect central-prod_dados -f '{{.Mountpoint}}')
ULTIMO=$(ls -1 $V/backups | sort | tail -1)
tar -czf /root/central-$ULTIMO.tar.gz -C $V/backups $ULTIMO
```

```powershell
# No notebook, pelo hotspot
New-Item -ItemType Directory -Force "$env:USERPROFILE\Documents\Backups Central" | Out-Null
scp "root@143.95.222.20:/root/central-backup-*.tar.gz" "$env:USERPROFILE\Documents\Backups Central\"
```

Depois de baixar, apagar o `.tar.gz` da VPS.

**Para ligar o backup externo depois:** o mesmo destino que o CRM adotar (o plano aprovado é o
Cloudflare R2). Um container de backup com `rclone` e `age`, como o do CRM, lê `/data/backups`
só para leitura, cifra a cópia do dia e manda para fora. Fica para quando o destino existir.

## Versão nova ⏰

Produção só roda tags. O build vai fora do horário de uso do CRM.

1. Testar no notebook com a imagem: `docker compose -p central-teste --profile manual build`,
   `docker compose -p central-teste up -d`, abrir `http://127.0.0.1:8002`.
   Depois, `docker compose -p central-teste down -v`.
2. Tag anotada na `main`, com o que a operação precisa saber (migração, variável nova):
   `git tag -a v2026.11.05 -m "..." && git push origin v2026.11.05`.
3. Na VPS:
   ```bash
   cd /srv/central/prod && git fetch --tags && git checkout v2026.11.05
   sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=v2026.11.05/" .env
   docker compose --profile manual build
   docker compose stop app
   docker compose run --rm --no-deps --entrypoint sh app -c 'cp /data/central.db /data/backups/central-antes-v2026.11.05.db'
   docker compose --profile manual run --rm migrar
   docker compose up -d
   docker compose ps
   ```
   A cópia do banco com o app parado é o ponto de volta da migração. A Central fica fora do ar
   por menos de um minuto.
4. Se a versão mudou algo em `deploy/apache/`, repetir a cópia da seção 4.3 e o
   `restartsrv_httpd`: o Apache não lê o repositório, lê a cópia em `userdata`.

**Voltar atrás:** `git checkout` da tag anterior, `IMAGE_TAG` dela, `build` e `up -d`. Se a
versão tinha migração, antes de subir, com o app parado:
`docker compose run --rm --no-deps --entrypoint sh app -c 'cp /data/backups/central-antes-<tag>.db /data/central.db'`.

## Se algo der errado

| Sintoma | Onde olhar |
|---|---|
| Não abre, ou abre a página padrão do cPanel | `grep -c userdata/ssl/2_4/processos /etc/apache2/conf/httpd.conf` deu 1? `httpd -t`; `/etc/apache2/logs/error_log`; o DNS resolve para a VPS? |
| Certificado inválido | `autossl_check --user=processos`; registros do AutoSSL no WHM; nuvem laranja ligada na Cloudflare? |
| 503 | O app está `healthy` no `docker compose ps`? `ss -tlnp \| grep 8002`; `docker compose logs --tail 100 app` |
| Envio de arquivo grande falha | `413` vem do Apache (`LimitRequestBody` do include); arquivo cortado vem do Next (`middlewareClientMaxBodySize` no `next.config.ts`) |
| Ninguém consegue entrar depois de várias tentativas | O limite é por e-mail (6 em 15 min) e por IP (30 em 15 min). Espera 15 minutos ou, se for ataque, olhar o log de acesso do Apache |
| Hotsite ou CRM quebrou depois de mexer no Apache | `httpd -t`; desfazer a seção 4.3 com o comando de voltar atrás; a cópia em `/root/antes-central` |
| Banco corrompido | Parar o app, `cp` do backup mais recente de `/data/backups/<pasta>/central.db` para `/data/central.db` (e `uploads/` junto), subir |

## Limites que protegem a máquina

- **Envio de arquivo:** até 50 MB por anexo e por importação; 1 GB por pessoa a cada 24 horas; e
  nenhum arquivo é aceito com menos de 10 GB livres no disco da VPS.
- **Importação:** uma de cada vez; `processo.json` de até 5 MB e 20 mil campos.
- **Login:** 6 tentativas por e-mail no mesmo IP, 50 por e-mail e 30 por IP, a cada 15 minutos.
  A senha provisória só abre o perfil, para ser trocada.
- **Container:** 1 CPU, 1 GB de memória sem swap, áreas em memória com tamanho fixo, usuário 10001.

Fica de fora, por decisão: um processo da própria VPS (por exemplo, um PHP comprometido dos
hotsites) que fale direto com `127.0.0.1:8002`, sem passar pelo Apache, consegue inventar o IP
de origem e escapa do limite de login por IP (os limites por e-mail continuam valendo).

## O que fica com quem administra a VPS

Registrado aqui porque a segurança da Central nunca vai ser maior que a da máquina onde ela
mora: quem for root nela lê o `.env` e o banco inteiro.

1. **SSH de root com senha na porta 22**, com 1.928 tentativas de login falhas em cerca de 20
   horas (23/10/2026). A única proteção é o cPHulk. Recomendado: bloqueio por IP no cPHulk, ou
   aceitar só chave SSH (`PermitRootLogin prohibit-password` depois de confirmar que a chave
   entra).
2. **Sem firewall.** Por isso a regra do `127.0.0.1` em toda porta publicada.
3. **Backup do cPanel** guarda um dia, no mesmo disco, e não cobre os volumes do Docker.
