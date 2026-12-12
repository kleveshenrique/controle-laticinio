-- Rotinas favoritadas no menu hambúrguer (códigos de src/lib/menu.ts).
ALTER TABLE "User" ADD COLUMN "menuFavoritos" TEXT[] DEFAULT ARRAY[]::TEXT[];
