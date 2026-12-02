-- CreateTable
CREATE TABLE "AplicacaoSetor" (
    "aplicacaoId" TEXT NOT NULL,
    "setorId" TEXT NOT NULL,

    PRIMARY KEY ("aplicacaoId", "setorId"),
    CONSTRAINT "AplicacaoSetor_aplicacaoId_fkey" FOREIGN KEY ("aplicacaoId") REFERENCES "Aplicacao" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AplicacaoSetor_setorId_fkey" FOREIGN KEY ("setorId") REFERENCES "Setor" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- O setor de cada aplicação que já existia passa a ser o primeiro (e único) setor que a usa.
INSERT INTO "AplicacaoSetor" ("aplicacaoId", "setorId") SELECT "id", "setorId" FROM "Aplicacao";

-- CreateTable
CREATE TABLE "VersaoAplicacao" (
    "versaoId" TEXT NOT NULL,
    "aplicacaoId" TEXT NOT NULL,

    PRIMARY KEY ("versaoId", "aplicacaoId"),
    CONSTRAINT "VersaoAplicacao_versaoId_fkey" FOREIGN KEY ("versaoId") REFERENCES "Versao" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "VersaoAplicacao_aplicacaoId_fkey" FOREIGN KEY ("aplicacaoId") REFERENCES "Aplicacao" ("id") ON DELETE CASCADE ON UPDATE CASCADE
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
    "mantidaPorId" TEXT NOT NULL,
    "observacaoManutencao" TEXT NOT NULL DEFAULT '',
    "criadoPorId" TEXT NOT NULL,
    "criadoEm" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" DATETIME NOT NULL,
    CONSTRAINT "Aplicacao_mantidaPorId_fkey" FOREIGN KEY ("mantidaPorId") REFERENCES "Setor" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Aplicacao_criadoPorId_fkey" FOREIGN KEY ("criadoPorId") REFERENCES "Usuario" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Aplicacao" ("atualizadoEm", "criadoEm", "criadoPorId", "descricao", "id", "mantidaPorId", "nome", "observacaoManutencao", "url", "visibilidade") SELECT "atualizadoEm", "criadoEm", "criadoPorId", "descricao", "id", "mantidaPorId", "nome", "observacaoManutencao", "url", "visibilidade" FROM "Aplicacao";
DROP TABLE "Aplicacao";
ALTER TABLE "new_Aplicacao" RENAME TO "Aplicacao";
CREATE INDEX "Aplicacao_mantidaPorId_idx" ON "Aplicacao"("mantidaPorId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "AplicacaoSetor_setorId_idx" ON "AplicacaoSetor"("setorId");

-- CreateIndex
CREATE INDEX "VersaoAplicacao_aplicacaoId_idx" ON "VersaoAplicacao"("aplicacaoId");

