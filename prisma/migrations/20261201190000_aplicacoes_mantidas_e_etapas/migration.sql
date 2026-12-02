-- CreateTable
CREATE TABLE "EtapaAplicacao" (
    "etapaId" TEXT NOT NULL,
    "aplicacaoId" TEXT NOT NULL,

    PRIMARY KEY ("etapaId", "aplicacaoId"),
    CONSTRAINT "EtapaAplicacao_etapaId_fkey" FOREIGN KEY ("etapaId") REFERENCES "Etapa" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EtapaAplicacao_aplicacaoId_fkey" FOREIGN KEY ("aplicacaoId") REFERENCES "Aplicacao" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Aplicacao" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "nome" TEXT NOT NULL,
    "descricao" TEXT NOT NULL DEFAULT '',
    "url" TEXT NOT NULL,
    "visibilidade" TEXT NOT NULL DEFAULT 'SETOR',
    "setorId" TEXT NOT NULL,
    "mantidaPorId" TEXT NOT NULL,
    "criadoPorId" TEXT NOT NULL,
    "criadoEm" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" DATETIME NOT NULL,
    CONSTRAINT "Aplicacao_setorId_fkey" FOREIGN KEY ("setorId") REFERENCES "Setor" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Aplicacao_mantidaPorId_fkey" FOREIGN KEY ("mantidaPorId") REFERENCES "Setor" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Aplicacao_criadoPorId_fkey" FOREIGN KEY ("criadoPorId") REFERENCES "Usuario" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
-- As aplicações que já existiam passam a ser mantidas pelo próprio setor delas.
INSERT INTO "new_Aplicacao" ("atualizadoEm", "criadoEm", "criadoPorId", "descricao", "id", "nome", "setorId", "mantidaPorId", "url", "visibilidade") SELECT "atualizadoEm", "criadoEm", "criadoPorId", "descricao", "id", "nome", "setorId", "setorId", "url", "visibilidade" FROM "Aplicacao";
DROP TABLE "Aplicacao";
ALTER TABLE "new_Aplicacao" RENAME TO "Aplicacao";
CREATE INDEX "Aplicacao_setorId_idx" ON "Aplicacao"("setorId");
CREATE INDEX "Aplicacao_mantidaPorId_idx" ON "Aplicacao"("mantidaPorId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "EtapaAplicacao_aplicacaoId_idx" ON "EtapaAplicacao"("aplicacaoId");

