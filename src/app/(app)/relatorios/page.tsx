import { exigirRotina, requireUser } from "@/lib/auth";
import { EmDesenvolvimento } from "@/components/EmDesenvolvimento";

/** 6 — Relatórios (menu hambúrguer, lib/menu.ts). Provisória até o módulo ser implementado. */
export default async function Pagina() {
  exigirRotina(await requireUser(), "6");
  return <EmDesenvolvimento codigo="6" titulo="Relatórios" descricao="Relatórios gerenciais." />;
}
