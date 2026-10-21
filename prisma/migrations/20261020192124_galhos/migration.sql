-- CreateTable
CREATE TABLE "Galho" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "decisaoId" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "titulo" TEXT NOT NULL,
    "descricao" TEXT NOT NULL DEFAULT '',
    CONSTRAINT "Galho_decisaoId_fkey" FOREIGN KEY ("decisaoId") REFERENCES "Etapa" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Etapa" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "versaoId" TEXT NOT NULL,
    "ordem" INTEGER NOT NULL,
    "tipo" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "descricao" TEXT NOT NULL DEFAULT '',
    "responsavel" TEXT NOT NULL DEFAULT '',
    "prazo" TEXT NOT NULL DEFAULT '',
    "ferramentas" TEXT NOT NULL DEFAULT '',
    "setorId" TEXT,
    "subprocessoId" TEXT,
    "subprocessoVersao" INTEGER,
    "galhoId" TEXT,
    CONSTRAINT "Etapa_versaoId_fkey" FOREIGN KEY ("versaoId") REFERENCES "Versao" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Etapa_setorId_fkey" FOREIGN KEY ("setorId") REFERENCES "Setor" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Etapa_subprocessoId_fkey" FOREIGN KEY ("subprocessoId") REFERENCES "Processo" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Etapa_galhoId_fkey" FOREIGN KEY ("galhoId") REFERENCES "Galho" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Etapa" ("descricao", "ferramentas", "id", "ordem", "prazo", "responsavel", "setorId", "subprocessoId", "subprocessoVersao", "tipo", "titulo", "versaoId") SELECT "descricao", "ferramentas", "id", "ordem", "prazo", "responsavel", "setorId", "subprocessoId", "subprocessoVersao", "tipo", "titulo", "versaoId" FROM "Etapa";
DROP TABLE "Etapa";
ALTER TABLE "new_Etapa" RENAME TO "Etapa";
CREATE INDEX "Etapa_versaoId_idx" ON "Etapa"("versaoId");
CREATE INDEX "Etapa_subprocessoId_idx" ON "Etapa"("subprocessoId");
CREATE INDEX "Etapa_galhoId_idx" ON "Etapa"("galhoId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "Galho_decisaoId_idx" ON "Galho"("decisaoId");
