-- Custo unitário dos insumos com até 5 casas decimais (antes 4). Valores existentes são preservados.
ALTER TABLE "Product" ALTER COLUMN "cost" SET DATA TYPE DECIMAL(14,5);
ALTER TABLE "ProductionOrderItem" ALTER COLUMN "unitCost" SET DATA TYPE DECIMAL(14,5);
