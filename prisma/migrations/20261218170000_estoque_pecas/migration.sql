-- Queijo (produto acabado) controlado em kg e em peças: saldo de peças no produto e peças em cada movimentação.
ALTER TABLE "Product" ADD COLUMN "stockPieces" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "StockMovement" ADD COLUMN "pieces" INTEGER;
