-- CreateTable
CREATE TABLE "Aplicacao" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "nome" TEXT NOT NULL,
    "descricao" TEXT NOT NULL DEFAULT '',
    "url" TEXT NOT NULL,
    "visibilidade" TEXT NOT NULL DEFAULT 'SETOR',
    "setorId" TEXT NOT NULL,
    "criadoPorId" TEXT NOT NULL,
    "criadoEm" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" DATETIME NOT NULL,
    CONSTRAINT "Aplicacao_setorId_fkey" FOREIGN KEY ("setorId") REFERENCES "Setor" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Aplicacao_criadoPorId_fkey" FOREIGN KEY ("criadoPorId") REFERENCES "Usuario" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CompartilhamentoAplicacao" (
    "aplicacaoId" TEXT NOT NULL,
    "setorId" TEXT NOT NULL,
    "criadoPorId" TEXT NOT NULL,
    "criadoEm" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("aplicacaoId", "setorId"),
    CONSTRAINT "CompartilhamentoAplicacao_aplicacaoId_fkey" FOREIGN KEY ("aplicacaoId") REFERENCES "Aplicacao" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CompartilhamentoAplicacao_setorId_fkey" FOREIGN KEY ("setorId") REFERENCES "Setor" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CompartilhamentoAplicacao_criadoPorId_fkey" FOREIGN KEY ("criadoPorId") REFERENCES "Usuario" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PedidoAplicacao" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "aplicacaoId" TEXT NOT NULL,
    "setorId" TEXT NOT NULL,
    "solicitanteId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDENTE',
    "criadoEm" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondidoPorId" TEXT,
    "respondidoEm" DATETIME,
    CONSTRAINT "PedidoAplicacao_aplicacaoId_fkey" FOREIGN KEY ("aplicacaoId") REFERENCES "Aplicacao" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PedidoAplicacao_setorId_fkey" FOREIGN KEY ("setorId") REFERENCES "Setor" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PedidoAplicacao_solicitanteId_fkey" FOREIGN KEY ("solicitanteId") REFERENCES "Usuario" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PedidoAplicacao_respondidoPorId_fkey" FOREIGN KEY ("respondidoPorId") REFERENCES "Usuario" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "Aplicacao_setorId_idx" ON "Aplicacao"("setorId");

-- CreateIndex
CREATE INDEX "PedidoAplicacao_status_aplicacaoId_idx" ON "PedidoAplicacao"("status", "aplicacaoId");

