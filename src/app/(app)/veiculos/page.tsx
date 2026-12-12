import { exigirRotina, requireUser } from "@/lib/auth";
import { EmDesenvolvimento } from "@/components/EmDesenvolvimento";

/** 17 — Cadastrar Veículos (menu hambúrguer, lib/menu.ts). Provisória até o módulo ser implementado. */
export default async function Pagina() {
  exigirRotina(await requireUser(), "17");
  return <EmDesenvolvimento codigo="17" titulo="Cadastrar Veículos" descricao="Cadastro de veículos da frota (placa, modelo, capacidade, refrigeração)." />;
}
