"use client";

import { useState, useTransition } from "react";
import { estornarPagamento } from "@/app/actions";
import { ConfirmarDialog } from "@/components/ConfirmarDialog";
import { IconeEstornar } from "@/components/Icones";

/** Botão "Estornar pagamento" de uma conta paga: pede o motivo e devolve a conta para "A pagar" (o valor volta ao caixa). */
export function EstornarPagamento({ id, code, descricao, caixa }: { id: string; code: number; descricao: string; caixa?: string }) {
  const [pending, start] = useTransition();
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState("");

  return (
    <>
      <button
        type="button"
        className="btn btn-icon"
        title="Estornar pagamento"
        aria-label={`Estornar pagamento da conta #${code}`}
        disabled={pending}
        onClick={() => setAberto(true)}
      >
        <IconeEstornar />
      </button>
      <ConfirmarDialog
        open={aberto}
        title={`Estornar o pagamento da conta #${code}?`}
        confirmLabel="Sim, estornar"
        confirmClassName="btn btn-danger"
        pending={pending || motivo.trim().length < 3}
        onClose={() => setAberto(false)}
        onConfirm={() => {
          const fd = new FormData();
          fd.append("id", id);
          fd.append("motivo", motivo.trim());
          start(() => estornarPagamento(fd));
        }}
      >
        <p className="text-muted">{descricao}</p>
        <p className="mt-2">
          A conta volta para <strong>A pagar</strong> e o valor volta para o caixa{caixa ? ` ${caixa}` : ""} (lançamento de entrada de estorno).
          O pagamento desfeito fica registrado no histórico da conta.
        </p>
        <label className="label mt-3 block" htmlFor={`motivo-estorno-${id}`}>Motivo do estorno</label>
        <textarea
          id={`motivo-estorno-${id}`}
          className="input min-h-[70px] w-full"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          maxLength={500}
          required
        />
      </ConfirmarDialog>
    </>
  );
}
