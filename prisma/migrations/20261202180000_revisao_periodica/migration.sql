-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Processo" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "codigo" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "resumo" TEXT NOT NULL DEFAULT '',
    "tags" TEXT NOT NULL DEFAULT '',
    "visibilidade" TEXT NOT NULL DEFAULT 'SETOR',
    "arquivado" BOOLEAN NOT NULL DEFAULT false,
    "exemplo" BOOLEAN NOT NULL DEFAULT false,
    "versaoAtual" INTEGER NOT NULL DEFAULT 1,
    "setorId" TEXT NOT NULL,
    "responsavelId" TEXT NOT NULL,
    "criadoEm" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" DATETIME NOT NULL,
    "revisadoEm" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revisarACadaMeses" INTEGER DEFAULT 12,
    CONSTRAINT "Processo_setorId_fkey" FOREIGN KEY ("setorId") REFERENCES "Setor" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Processo_responsavelId_fkey" FOREIGN KEY ("responsavelId") REFERENCES "Usuario" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
-- Cada processo que já existia conta como revisado quando a versão atual dele foi registrada.
INSERT INTO "new_Processo" ("arquivado", "atualizadoEm", "codigo", "criadoEm", "exemplo", "id", "responsavelId", "resumo", "setorId", "tags", "titulo", "versaoAtual", "visibilidade", "revisadoEm")
SELECT "arquivado", "atualizadoEm", "codigo", "criadoEm", "exemplo", "id", "responsavelId", "resumo", "setorId", "tags", "titulo", "versaoAtual", "visibilidade",
    COALESCE((SELECT "Versao"."criadoEm" FROM "Versao" WHERE "Versao"."processoId" = "Processo"."id" AND "Versao"."numero" = "Processo"."versaoAtual"), "criadoEm")
FROM "Processo";
DROP TABLE "Processo";
ALTER TABLE "new_Processo" RENAME TO "Processo";
CREATE UNIQUE INDEX "Processo_codigo_key" ON "Processo"("codigo");
CREATE INDEX "Processo_setorId_idx" ON "Processo"("setorId");
CREATE INDEX "Processo_responsavelId_idx" ON "Processo"("responsavelId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
