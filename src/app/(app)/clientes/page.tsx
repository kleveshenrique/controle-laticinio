import { exigirRotina, requireUser } from "@/lib/auth";
import { EmDesenvolvimento } from "@/components/EmDesenvolvimento";

/** 11 — Cadastrar Clientes (menu hambúrguer, lib/menu.ts). Provisória até o módulo ser implementado. */
export default async function Pagina() {
  exigirRotina(await requireUser(), "11");
  return <EmDesenvolvimento codigo="11" titulo="Cadastrar Clientes" descricao="Cadastro de clientes (laticínios, mercados, distribuidores)." />;
}
