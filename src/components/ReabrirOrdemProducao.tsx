"use client";

import { useState, useTransition } from "react";
import { alterarStatusProducao } from "@/app/producao-actions";
import { ConfirmarDialog } from "@/components/ConfirmarDialog";

/**
 * Botão "Reabrir" de uma ordem de produção concluída: avisa que a quantidade produzida (kg)
 * e o número de peças serão excluídos e pede confirmação.
 */
export function ReabrirOrdemProducao({ id, numero, produto, producao }: { id: string; numero: string; produto: string; producao: string }) {
  const [pending, start] = useTransition();
  const [aberto, setAberto] = useState(false);

  return (
    <>
      <button type="button" className="btn" disabled={pending} onClick={() => setAberto(true)}>
        {pending ? "Reabrindo…" : "Reabrir"}
      </button>
      <ConfirmarDialog
        open={aberto}
        title={`Reabrir a ordem de produção nº ${numero}?`}
        confirmLabel="Sim, reabrir"
        confirmClassName="btn btn-primary"
        pending={pending}
        onClose={() => setAberto(false)}
        onConfirm={() => {
          const fd = new FormData();
          fd.append("id", id);
          fd.append("status", "INICIADA");
          start(() => alterarStatusProducao(fd));
        }}
      >
        <p className="text-muted">{produto}</p>
        <p className="mt-2">
          A ordem volta para <strong>Iniciadas</strong> e{" "}
          <strong className="text-red-700">a quantidade produzida (kg) e a quantidade de peças serão excluídas</strong>
          {producao && <> ({producao})</>}. Ao concluir de novo, será preciso informá-las outra vez.
        </p>
        <p className="mt-2 text-muted">Os insumos lançados e seus custos são mantidos.</p>
        <p className="mt-2 text-muted">
          O estoque movimentado na conclusão é estornado (sai o produto produzido e os derivados, voltam os insumos) e será lançado de novo ao concluir.
        </p>
      </ConfirmarDialog>
    </>
  );
}
