-- Custo unitário do insumo no cadastro e custo gravado em cada item da ordem de produção.
ALTER TABLE "Product" ADD COLUMN "cost" DECIMAL(14,4);
ALTER TABLE "ProductionOrderItem" ADD COLUMN "unitCost" DECIMAL(14,4);
