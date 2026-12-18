-- Derivados da produção e estoque de produtos.
-- Novo tipo de produto: PRODUTO (derivado obtido na produção de um produto acabado, ex.: ricota do soro).
ALTER TYPE "ProductKind" ADD VALUE 'PRODUTO';

-- Estoque atual do produto.
ALTER TABLE "Product" ADD COLUMN "stock" DECIMAL(14,3) NOT NULL DEFAULT 0;

-- Derivados pré-configurados de um produto acabado.
CREATE TABLE "ProductDerivative" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "derivativeId" TEXT NOT NULL,
    CONSTRAINT "ProductDerivative_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ProductDerivative_productId_derivativeId_key" ON "ProductDerivative"("productId", "derivativeId");
ALTER TABLE "ProductDerivative" ADD CONSTRAINT "ProductDerivative_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProductDerivative" ADD CONSTRAINT "ProductDerivative_derivativeId_fkey" FOREIGN KEY ("derivativeId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Derivados lançados numa ordem de produção (abatem o custo e entram no estoque ao concluir).
CREATE TABLE "ProductionOrderDerivative" (
    "id" TEXT NOT NULL,
    "productionOrderId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unitValue" DECIMAL(14,5),
    CONSTRAINT "ProductionOrderDerivative_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ProductionOrderDerivative_productionOrderId_idx" ON "ProductionOrderDerivative"("productionOrderId");
ALTER TABLE "ProductionOrderDerivative" ADD CONSTRAINT "ProductionOrderDerivative_productionOrderId_fkey" FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProductionOrderDerivative" ADD CONSTRAINT "ProductionOrderDerivative_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Movimentações de estoque.
CREATE TABLE "StockMovement" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "type" "MovementType" NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "description" TEXT NOT NULL,
    "productionOrderId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "StockMovement_productId_createdAt_idx" ON "StockMovement"("productId", "createdAt");
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_productionOrderId_fkey" FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
