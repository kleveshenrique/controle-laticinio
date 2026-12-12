import { exigirRotina, requireUser } from "@/lib/auth";
import { EmDesenvolvimento } from "@/components/EmDesenvolvimento";

/** 4 — Frota (menu hambúrguer, lib/menu.ts). Provisória até o módulo ser implementado. */
export default async function Pagina() {
  exigirRotina(await requireUser(), "4");
  return <EmDesenvolvimento codigo="4" titulo="Frota" descricao="Veículos, manutenção e abastecimento." />;
}
