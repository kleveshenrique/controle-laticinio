import { exigirRotina, requireUser } from "@/lib/auth";
import { EmDesenvolvimento } from "@/components/EmDesenvolvimento";

/** 22 — Comissões (menu hambúrguer, lib/menu.ts). Provisória até o módulo ser implementado. */
export default async function Pagina() {
  exigirRotina(await requireUser(), "22");
  return <EmDesenvolvimento codigo="22" titulo="Comissões" descricao="Comissões de vendedores." />;
}
