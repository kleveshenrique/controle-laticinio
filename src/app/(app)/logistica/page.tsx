import { exigirRotina, requireUser } from "@/lib/auth";
import { EmDesenvolvimento } from "@/components/EmDesenvolvimento";

/** 3 — Logística (menu hambúrguer, lib/menu.ts). Provisória até o módulo ser implementado. */
export default async function Pagina() {
  exigirRotina(await requireUser(), "3");
  return <EmDesenvolvimento codigo="3" titulo="Logística" descricao="Entregas e coletas." />;
}
