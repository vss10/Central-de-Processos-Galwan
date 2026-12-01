-- CreateTable
CREATE TABLE "PedidoAcesso" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "processoId" TEXT NOT NULL,
    "setorId" TEXT NOT NULL,
    "solicitanteId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDENTE',
    "criadoEm" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondidoPorId" TEXT,
    "respondidoEm" DATETIME,
    CONSTRAINT "PedidoAcesso_processoId_fkey" FOREIGN KEY ("processoId") REFERENCES "Processo" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PedidoAcesso_setorId_fkey" FOREIGN KEY ("setorId") REFERENCES "Setor" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PedidoAcesso_solicitanteId_fkey" FOREIGN KEY ("solicitanteId") REFERENCES "Usuario" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "PedidoAcesso_respondidoPorId_fkey" FOREIGN KEY ("respondidoPorId") REFERENCES "Usuario" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "PedidoAcesso_status_processoId_idx" ON "PedidoAcesso"("status", "processoId");
