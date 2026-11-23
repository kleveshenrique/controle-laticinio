"use client";

import { useState, useTransition } from "react";
import { estornarCancelamentoOrdem } from "@/app/actions";
import { ConfirmarDialog } from "@/components/ConfirmarDialog";
import { IconeEstornar } from "@/components/Icones";

/** Botão "Estornar cancelamento" de uma ordem cancelada: pede confirmação e devolve a ordem à situação anterior. */
export function EstornarCancelamentoOrdem({ id, code, descricao }: { id: string; code: number; descricao: string }) {
  const [pending, start] = useTransition();
  const [aberto, setAberto] = useState(false);

  return (
    <>
      <button
        type="button"
        className="btn btn-icon"
        title="Estornar cancelamento"
        aria-label={`Estornar cancelamento da ordem de compra #${code}`}
        disabled={pending}
        onClick={() => setAberto(true)}
      >
        <IconeEstornar />
      </button>
      <ConfirmarDialog
        open={aberto}
        title={`Estornar o cancelamento da ordem de compra #${code}?`}
        confirmLabel="Sim, estornar"
        confirmClassName="btn btn-primary"
        pending={pending}
        onClose={() => setAberto(false)}
        onConfirm={() => {
          const fd = new FormData();
          fd.append("id", id);
          start(() => estornarCancelamentoOrdem(fd));
        }}
      >
        <p className="text-muted">{descricao}</p>
        <p className="mt-2">
          A ordem volta para a situação em que estava antes de ser cancelada. Se já estava concluída, as contas a pagar canceladas junto com ela voltam
          para pagamento.
        </p>
      </ConfirmarDialog>
    </>
  );
}
