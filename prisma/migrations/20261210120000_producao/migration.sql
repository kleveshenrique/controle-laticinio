-- Produção: produtos acabados/insumos, insumos pré-configurados por produto e ordens de produção.
CREATE TYPE "ProductKind" AS ENUM ('ACABADO', 'INSUMO');
CREATE TYPE "ProductionStatus" AS ENUM ('INICIADA', 'CONCLUIDA');

CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "ProductKind" NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'un',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Product_name_key" ON "Product"("name");

CREATE TABLE "ProductInput" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "inputId" TEXT NOT NULL,
    CONSTRAINT "ProductInput_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ProductInput_productId_inputId_key" ON "ProductInput"("productId", "inputId");
ALTER TABLE "ProductInput" ADD CONSTRAINT "ProductInput_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProductInput" ADD CONSTRAINT "ProductInput_inputId_fkey" FOREIGN KEY ("inputId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ProductionOrder" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "status" "ProductionStatus" NOT NULL DEFAULT 'INICIADA',
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProductionOrder_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ProductionOrder_number_key" ON "ProductionOrder"("number");
CREATE INDEX "ProductionOrder_date_idx" ON "ProductionOrder"("date");
CREATE INDEX "ProductionOrder_status_idx" ON "ProductionOrder"("status");
ALTER TABLE "ProductionOrder" ADD CONSTRAINT "ProductionOrder_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProductionOrder" ADD CONSTRAINT "ProductionOrder_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "ProductionOrderItem" (
    "id" TEXT NOT NULL,
    "productionOrderId" TEXT NOT NULL,
    "inputId" TEXT NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    CONSTRAINT "ProductionOrderItem_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ProductionOrderItem_productionOrderId_idx" ON "ProductionOrderItem"("productionOrderId");
ALTER TABLE "ProductionOrderItem" ADD CONSTRAINT "ProductionOrderItem_productionOrderId_fkey" FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProductionOrderItem" ADD CONSTRAINT "ProductionOrderItem_inputId_fkey" FOREIGN KEY ("inputId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Usuários que já veem o Painel passam a ver também a tela Produção.
UPDATE "User" SET "telas" = array_append("telas", 'PRODUCAO') WHERE 'PAINEL' = ANY("telas") AND NOT ('PRODUCAO' = ANY("telas"));
