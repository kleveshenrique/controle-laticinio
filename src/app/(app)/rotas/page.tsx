import { exigirRotina, requireUser } from "@/lib/auth";
import { EmDesenvolvimento } from "@/components/EmDesenvolvimento";

/** 14 — Cadastrar Rotas (menu hambúrguer, lib/menu.ts). Provisória até o módulo ser implementado. */
export default async function Pagina() {
  exigirRotina(await requireUser(), "14");
  return <EmDesenvolvimento codigo="14" titulo="Cadastrar Rotas" descricao="Rotas de entrega e de coleta de leite." />;
}
