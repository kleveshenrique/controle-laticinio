-- Resultado da produção, informado ao concluir a ordem: queijo produzido (kg) e número de peças.
ALTER TABLE "ProductionOrder" ADD COLUMN "producedKg" DECIMAL(14,3);
ALTER TABLE "ProductionOrder" ADD COLUMN "producedPieces" INTEGER;
