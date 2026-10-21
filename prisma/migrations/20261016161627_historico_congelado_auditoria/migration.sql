-- AlterTable
ALTER TABLE "Etapa" ADD COLUMN "subprocessoVersao" INTEGER;

-- CreateTable
CREATE TABLE "TentativaLogin" (
    "chave" TEXT NOT NULL PRIMARY KEY,
    "tentativas" INTEGER NOT NULL DEFAULT 0,
    "desde" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "Anexo_arquivo_idx" ON "Anexo"("arquivo");

-- Preenche os encaixes existentes com a versão do subprocesso que estava vigente quando
-- a versão do processo pai foi registrada (ou a primeira, se o subprocesso for mais novo).
UPDATE "Etapa"
SET "subprocessoVersao" = COALESCE(
    (SELECT MAX(s."numero") FROM "Versao" s
      WHERE s."processoId" = "Etapa"."subprocessoId"
        AND s."criadoEm" <= (SELECT p."criadoEm" FROM "Versao" p WHERE p."id" = "Etapa"."versaoId")),
    (SELECT MIN(s."numero") FROM "Versao" s WHERE s."processoId" = "Etapa"."subprocessoId")
)
WHERE "subprocessoId" IS NOT NULL;
