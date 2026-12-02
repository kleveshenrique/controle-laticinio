"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** Até quantos caracteres (e linhas) o texto aparece inteiro; acima disso, resumido com "…". */
const LIMITE = 120;
const LINHAS = 2;

/**
 * Observação resumida: mostra só o começo (até 2 linhas, com "…") para o card não ficar grande;
 * clicando no texto abre uma janela com a observação inteira.
 */
export function TextoResumido({ texto, titulo = "Observação", className = "" }: { texto: string; titulo?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  const limpo = texto.trim();
  const longo = limpo.length > LIMITE || limpo.split("\n").length > LINHAS;

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open, mounted]);

  if (!longo) return <span className={`whitespace-pre-line [overflow-wrap:anywhere] ${className}`}>{limpo}</span>;

  // Resumo: primeiras linhas, cortado no limite (sem partir palavra no meio, quando possível).
  const linhas = limpo.split("\n").slice(0, LINHAS).join(" ");
  const corte = linhas.length > LIMITE ? linhas.slice(0, LIMITE).replace(/\s+\S*$/, "") || linhas.slice(0, LIMITE) : linhas;

  return (
    <>
      <button
        type="button"
        className={`text-left [overflow-wrap:anywhere] hover:underline ${className}`}
        title="Clique para ver a observação inteira"
        onClick={(e) => {
          // Dentro de <summary> (sanfona) o clique não deve abrir/fechar a linha.
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
      >
        {corte}… <span className="whitespace-nowrap font-medium not-italic text-brand-700">ver tudo</span>
      </button>
      {mounted &&
        createPortal(
          <dialog
            ref={ref}
            onClose={() => setOpen(false)}
            onClick={(e) => e.target === ref.current && setOpen(false)}
            className="w-full max-w-lg rounded-lg p-0 shadow-xl backdrop:bg-black/40"
          >
            <div className="space-y-3 p-5">
              <h2 className="text-base font-semibold">{titulo}</h2>
              <p className="max-h-[60vh] overflow-y-auto whitespace-pre-line text-sm [overflow-wrap:anywhere]">{limpo}</p>
              <div className="flex justify-end border-t border-line pt-3">
                <button type="button" className="btn" onClick={() => setOpen(false)} autoFocus>
                  Fechar
                </button>
              </div>
            </div>
          </dialog>,
          document.body,
        )}
    </>
  );
}
