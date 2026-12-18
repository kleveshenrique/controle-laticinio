"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { excluirProduto } from "@/app/producao-actions";
import { ConfirmarDialog } from "@/components/ConfirmarDialog";
import { IconeExcluir } from "@/components/Icones";
import { toast } from "@/components/Toast";

/**
 * Botão "Excluir" de um produto acabado ou insumo (tela Produtos e insumos; só ADMIN): pede confirmação.
 * usos: ordens do produto acabado / ordens em que o insumo foi lançado. Com usos, a confirmação avisa o que
 * será apagado junto e exclui "mesmo assim". produtos: em quantos produtos acabados o insumo está configurado.
 * icone: botão só com ícone (tabela de insumos). derivado: produto do tipo PRODUTO (lançado como derivado nas ordens).
 */
export function ExcluirProduto({
  id,
  nome,
  insumo = false,
  derivado = false,
  usos,
  produtos = 0,
  icone = false,
}: {
  id: string;
  nome: string;
  insumo?: boolean;
  derivado?: boolean;
  usos: number;
  produtos?: number;
  icone?: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [aberto, setAberto] = useState(false);
  const temUso = usos > 0;
  const ordens = `${usos} ${usos === 1 ? "ordem" : "ordens"} de produção`;

  return (
    <>
      <button
        type="button"
        className={`btn btn-danger ${icone ? "btn-icon" : ""}`}
        disabled={pending}
        title={temUso ? `Excluir ${nome} (${insumo ? "usado em" : "tem"} ${ordens})` : `Excluir ${nome}`}
        aria-label={`Excluir ${nome}`}
        onClick={() => setAberto(true)}
      >
        {icone ? <IconeExcluir /> : pending ? "Excluindo…" : "Excluir"}
      </button>
      <ConfirmarDialog
        open={aberto}
        title={`Excluir ${insumo ? "o insumo" : derivado ? "o produto derivado" : "o produto"} ${nome}?`}
        confirmLabel={temUso ? "Excluir mesmo assim" : "Sim, excluir"}
        confirmClassName="btn btn-danger"
        pending={pending}
        onClose={() => setAberto(false)}
        onConfirm={() =>
          start(async () => {
            const r = await excluirProduto(id, temUso);
            setAberto(false);
            if (!r.ok) return toast("erro", r.erro);
            toast("ok", r.msg);
            router.refresh();
          })
        }
      >
        {temUso && (
          <div className="mb-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            <p className="font-semibold">
              Atenção: {insumo ? `este insumo já foi lançado em ${ordens}.` : derivado ? `este derivado já foi lançado em ${ordens}.` : `este produto já tem ${ordens}.`}
            </p>
            <p className="mt-1">
              {derivado ? (
                <>
                  Excluindo mesmo assim, o derivado será <strong>removido dessas ordens</strong> (quantidade e valor), o custo delas vai mudar e o
                  estoque e as movimentações dele serão apagados.
                </>
              ) : insumo ? (
                <>
                  Excluindo mesmo assim, o insumo será <strong>removido dessas ordens</strong> (quantidade e custo), e o custo de insumos e o custo
                  médio delas vão mudar.
                </>
              ) : (
                <>
                  Excluindo mesmo assim, <strong>as {ordens} também serão excluídas</strong>, com os insumos lançados, custos e produção
                  informada.
                </>
              )}
            </p>
            <p className="mt-1">Para manter o histórico, prefira desmarcar “Ativo” e inativar.</p>
          </div>
        )}
        {derivado ? (
          <p>
            <strong className="text-red-700">A exclusão é definitiva:</strong> o produto derivado será apagado
            {produtos > 0 && (
              <>
                {" "}e retirado da configuração de <strong>{produtos} {produtos === 1 ? "produto acabado" : "produtos acabados"}</strong>
              </>
            )}
            .
          </p>
        ) : insumo ? (
          <p>
            <strong className="text-red-700">A exclusão é definitiva:</strong> o insumo será apagado
            {produtos > 0 && (
              <>
                {" "}e retirado da configuração de <strong>{produtos} {produtos === 1 ? "produto acabado" : "produtos acabados"}</strong>
              </>
            )}
            .
          </p>
        ) : (
          <p>
            <strong className="text-red-700">A exclusão é definitiva:</strong> o produto e a lista de insumos configurados para ele serão apagados.
            Os insumos em si continuam cadastrados.
          </p>
        )}
      </ConfirmarDialog>
    </>
  );
}
