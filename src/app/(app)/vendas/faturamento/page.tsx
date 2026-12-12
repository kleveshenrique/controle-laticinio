import { exigirRotina, requireUser } from "@/lib/auth";
import { EmDesenvolvimento } from "@/components/EmDesenvolvimento";

/** 21 — Faturamento (menu hambúrguer, lib/menu.ts). Provisória até o módulo ser implementado. */
export default async function Pagina() {
  exigirRotina(await requireUser(), "21");
  return <EmDesenvolvimento codigo="21" titulo="Faturamento" descricao="Pedidos de venda e faturamento." />;
}
