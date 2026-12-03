-- CreateTable
CREATE TABLE "PerguntaAssistente" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "usuarioId" TEXT NOT NULL,
    "pergunta" TEXT NOT NULL,
    "situacao" TEXT NOT NULL,
    "modelo" TEXT NOT NULL DEFAULT '',
    "tokensEntrada" INTEGER NOT NULL DEFAULT 0,
    "tokensCacheGravado" INTEGER NOT NULL DEFAULT 0,
    "tokensCacheLido" INTEGER NOT NULL DEFAULT 0,
    "tokensSaida" INTEGER NOT NULL DEFAULT 0,
    "custoUsd" REAL NOT NULL DEFAULT 0,
    "criadoEm" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PerguntaAssistente_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "PerguntaAssistente_criadoEm_idx" ON "PerguntaAssistente"("criadoEm");
