-- Unidades de medida (nome e sigla) selecionáveis no cadastro de produtos. Product.unit guarda a sigla.
CREATE TABLE "Unit" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Unit_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Unit_name_key" ON "Unit"("name");
CREATE UNIQUE INDEX "Unit_symbol_key" ON "Unit"("symbol");

ALTER TABLE "Product" ALTER COLUMN "unit" SET DEFAULT 'UN';
UPDATE "Product" SET "unit" = UPPER("unit");

-- Unidades iniciais.
INSERT INTO "Unit" ("id", "name", "symbol") VALUES
  ('unit_un', 'UNIDADE', 'UN'),
  ('unit_kg', 'QUILOGRAMA', 'KG'),
  ('unit_g', 'GRAMA', 'G'),
  ('unit_l', 'LITRO', 'L'),
  ('unit_ml', 'MILILITRO', 'ML');

-- Siglas já usadas nos produtos que não estão na lista acima (nome = sigla; pode ser corrigido depois).
INSERT INTO "Unit" ("id", "name", "symbol")
SELECT 'unit_' || md5("unit"), "unit", "unit" FROM (SELECT DISTINCT "unit" FROM "Product") p
ON CONFLICT DO NOTHING;
