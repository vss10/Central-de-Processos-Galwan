# Imagem de produção da Central de Processos, para a VPS da Galwan (ver deploy/RUNBOOK.md).
#
# A base vem presa pela digest: um build futuro não troca de Node sem alguém decidir. Para
# atualizar: `docker buildx imagetools inspect node:22-bookworm-slim` mostra a digest nova;
# trocar e commitar.
FROM node:22-bookworm-slim@sha256:de170b39439eb0e5a3444ad7d60b015614a381e10fecae2e30ec9e735122f38d AS base
ENV NEXT_TELEMETRY_DISABLED=1
# O Prisma detecta a versão do OpenSSL para escolher o motor do banco.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*

FROM base AS dependencias
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

FROM dependencias AS construcao
COPY . .
RUN npx prisma generate && npx next build

# Migração do banco: roda à parte (`docker compose run --rm migrar`), nunca na subida do app.
FROM construcao AS migrar
ENV HOME=/tmp
# Se a migração for a primeira a usar o volume, ele também nasce do usuário do app.
RUN mkdir -p /data && chown 10001:10001 /data
CMD ["npx", "prisma", "migrate", "deploy"]

FROM base AS producao
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
# Os arquivos do app ficam do root, só leitura para o usuário que roda: quem invadir o processo
# não reescreve o código. Só /data (o volume) é do usuário do app.
COPY --from=construcao /app/.next/standalone ./
COPY --from=construcao /app/.next/static ./.next/static
COPY --from=construcao /app/public ./public
# O rastreamento do Next nem sempre leva o motor do Prisma; vai explícito.
COPY --from=construcao /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=construcao /app/node_modules/@prisma/client ./node_modules/@prisma/client
# Um volume novo nasce com o dono desta pasta.
# Usuário 10001, e não o `node` (1000): na VPS o 1000 pode ser uma conta real, como a dos sites
# em PHP, e o mesmo número deixaria essa conta ler a memória do processo e o banco da Central.
RUN mkdir -p /data && chown 10001:10001 /data
USER 10001:10001
EXPOSE 3000
CMD ["node", "server.js"]
