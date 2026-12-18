"use client";

import { useState, useTransition } from "react";
import { excluirOrdemProducao } from "@/app/producao-actions";
import { ConfirmarDialog } from "@/components/ConfirmarDialog";

/** Botão "Excluir" de uma ordem de produção concluída: pede confirmação antes de excluir. */
export function ExcluirOrdemProducao({ id, numero, produto }: { id: string; numero: string; produto: string }) {
  const [pending, start] = useTransition();
  const [aberto, setAberto] = useState(false);

  return (
    <>
      <button type="button" className="btn btn-danger" disabled={pending} onClick={() => setAberto(true)}>
        {pending ? "Excluindo…" : "Excluir"}
      </button>
      <ConfirmarDialog
        open={aberto}
        title={`Excluir a ordem de produção nº ${numero}?`}
        confirmLabel="Sim, excluir"
        confirmClassName="btn btn-danger"
        pending={pending}
        onClose={() => setAberto(false)}
        onConfirm={() => {
          const fd = new FormData();
          fd.append("id", id);
          start(() => excluirOrdemProducao(fd));
        }}
      >
        <p className="text-muted">{produto}</p>
        <p className="mt-2">
          <strong className="text-red-700">A exclusão é definitiva:</strong> a ordem concluída, a quantidade produzida e os insumos lançados serão
          apagados e não poderão ser recuperados.
        </p>
        <p className="mt-2 text-muted">O estoque movimentado na conclusão (produção, insumos e derivados) será estornado.</p>
      </ConfirmarDialog>
    </>
  );
}
