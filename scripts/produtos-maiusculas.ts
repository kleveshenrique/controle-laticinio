// Converte para maiúsculas os nomes de produtos acabados e insumos já cadastrados.
import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();
(async () => {
  const produtos = await prisma.product.findMany();
  for (const p of produtos) {
    const nome = p.name.toLocaleUpperCase("pt-BR");
    if (nome === p.name) continue;
    if (produtos.some((o) => o.id !== p.id && o.name === nome)) { console.log(`Pulado (nome duplicado): ${p.name}`); continue; }
    await prisma.product.update({ where: { id: p.id }, data: { name: nome } });
    console.log(`${p.name} -> ${nome}`);
  }
  console.log(`${produtos.length} produto(s) verificados.`);
  await prisma.$disconnect();
})();
