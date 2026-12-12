import { exigirRotina, requireUser } from "@/lib/auth";
import { EmDesenvolvimento } from "@/components/EmDesenvolvimento";

/** 5 — Fiscal (menu hambúrguer, lib/menu.ts). Provisória até o módulo ser implementado. */
export default async function Pagina() {
  exigirRotina(await requireUser(), "5");
  return <EmDesenvolvimento codigo="5" titulo="Fiscal" descricao="Notas fiscais e obrigações fiscais." />;
}
