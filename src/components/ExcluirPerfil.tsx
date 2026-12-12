"use client";

import { useRef, useState } from "react";
import { excluirPerfil } from "@/app/actions";
import { ConfirmarDialog } from "@/components/ConfirmarDialog";
import { IconeExcluir } from "@/components/Icones";

/** Excluir perfil de acesso, com confirmação (avisa quantos usuários ficarão sem perfil). */
export function ExcluirPerfil({ id, nome, usuarios }: { id: string; nome: string; usuarios: number }) {
  const [aberto, setAberto] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  return (
    <form ref={form} action={excluirPerfil}>
      <input type="hidden" name="id" value={id} />
      <button type="button" onClick={() => setAberto(true)} className="btn btn-danger gap-1.5">
        <IconeExcluir /> Excluir
      </button>
      <ConfirmarDialog
        open={aberto}
        title={`Excluir o perfil "${nome}"?`}
        confirmLabel="Excluir perfil"
        confirmClassName="btn btn-danger"
        pending={enviando}
        onClose={() => setAberto(false)}
        onConfirm={() => {
          setEnviando(true);
          form.current?.requestSubmit();
        }}
      >
        <p className="text-sm text-muted">
          {usuarios
            ? `${usuarios} usuário(s) usam este perfil e ficarão sem perfil (acesso só às rotinas ligadas às telas já liberadas no cadastro deles).`
            : "Nenhum usuário usa este perfil."}
        </p>
      </ConfirmarDialog>
    </form>
  );
}
