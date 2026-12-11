"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SubmitButton } from "@/components/SubmitButton";
import { concluirOrdemProducao } from "@/app/producao-actions";

/** Só dígitos e uma vírgula decimal (ponto vira vírgula), com até 3 casas. */
function somenteDecimal(v: string) {
  const s = v.replace(/\./g, ",").replace(/[^\d,]/g, "");
  const i = s.indexOf(",");
  if (i < 0) return s;
  return s.slice(0, i + 1) + s.slice(i + 1).replace(/,/g, "").slice(0, 3);
}

const CAMPO_ERRO = "border-red-500 bg-red-50 focus:border-red-500 focus:ring-red-500";

function validarKg(v: string) {
  if (!v.trim()) return "Informe a quantidade de queijo produzida.";
  if (!/^\d+(,\d{1,3})?$/.test(v)) return "Use apenas números, com até 3 casas decimais (ex.: 125,5).";
  if (Number(v.replace(",", ".")) <= 0) return "A quantidade deve ser maior que zero.";
  return "";
}

function validarPecas(v: string) {
  if (!v.trim()) return "Informe a quantidade de peças produzidas.";
  if (!/^\d+$/.test(v)) return "Use apenas números inteiros.";
  if (Number(v) <= 0) return "A quantidade de peças deve ser maior que zero.";
  return "";
}

/**
 * Botão "Concluir" da ordem de produção: abre um modal pedindo o queijo produzido (kg)
 * e o número de peças. O modal é renderizado no <body>.
 */
export function ConcluirOrdemProducao({
  id,
  numero,
  kgAnterior,
  pecasAnterior,
}: {
  id: string;
  numero: string;
  /** Valores de uma conclusão anterior (ordem reaberta), para já virem preenchidos. */
  kgAnterior?: string;
  pecasAnterior?: string;
}) {
  const [mounted, setMounted] = useState(false);
  const [aberto, setAberto] = useState(false);
  const [kg, setKg] = useState("");
  const [pecas, setPecas] = useState("");
  const [erros, setErros] = useState({ kg: "", pecas: "" });
  const ref = useRef<HTMLDialogElement>(null);
  const kgId = useId();
  const pecasId = useId();

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aberto && !d.open) d.showModal();
    if (!aberto && d.open) d.close();
  }, [aberto, mounted]);

  return (
    <>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => {
          setKg(kgAnterior ?? "");
          setPecas(pecasAnterior ?? "");
          setErros({ kg: "", pecas: "" });
          setAberto(true);
        }}
      >
        Concluir
      </button>
      {mounted &&
        createPortal(
          <dialog ref={ref} onClose={() => setAberto(false)} className="w-full max-w-sm rounded-lg p-0 shadow-xl backdrop:bg-black/40">
            {aberto && (
              <form
                action={concluirOrdemProducao}
                noValidate
                className="space-y-4 p-5"
                onSubmit={(e) => {
                  const erroKg = validarKg(kg);
                  const erroPecas = validarPecas(pecas);
                  setErros({ kg: erroKg, pecas: erroPecas });
                  if (erroKg || erroPecas) {
                    // Não envia: foca o primeiro campo com erro.
                    e.preventDefault();
                    document.getElementById(erroKg ? kgId : pecasId)?.focus();
                  }
                }}
              >
                <input type="hidden" name="id" value={id} />
                <h2 className="text-base font-semibold">Concluir ordem nº {numero}</h2>
                <div>
                  <label className={`label ${erros.kg ? "text-red-700" : ""}`} htmlFor={kgId}>Queijo produzido (kg)</label>
                  <input
                    id={kgId}
                    name="producedKg"
                    className={`input ${erros.kg ? CAMPO_ERRO : ""}`}
                    inputMode="decimal"
                    placeholder="0,000"
                    value={kg}
                    onChange={(e) => {
                      setKg(somenteDecimal(e.target.value));
                      if (erros.kg) setErros((v) => ({ ...v, kg: "" }));
                    }}
                    aria-invalid={!!erros.kg}
                    aria-describedby={erros.kg ? `${kgId}-erro` : undefined}
                    autoFocus
                  />
                  {erros.kg && <p id={`${kgId}-erro`} className="mt-1 text-xs text-red-700">{erros.kg}</p>}
                </div>
                <div>
                  <label className={`label ${erros.pecas ? "text-red-700" : ""}`} htmlFor={pecasId}>Peças produzidas</label>
                  <input
                    id={pecasId}
                    name="producedPieces"
                    inputMode="numeric"
                    className={`input ${erros.pecas ? CAMPO_ERRO : ""}`}
                    placeholder="0"
                    value={pecas}
                    onChange={(e) => {
                      setPecas(e.target.value.replace(/\D/g, "").slice(0, 9));
                      if (erros.pecas) setErros((v) => ({ ...v, pecas: "" }));
                    }}
                    aria-invalid={!!erros.pecas}
                    aria-describedby={erros.pecas ? `${pecasId}-erro` : undefined}
                  />
                  {erros.pecas && <p id={`${pecasId}-erro`} className="mt-1 text-xs text-red-700">{erros.pecas}</p>}
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" className="btn" onClick={() => setAberto(false)}>Voltar</button>
                  <SubmitButton pendingText="Concluindo…">Concluir ordem</SubmitButton>
                </div>
              </form>
            )}
          </dialog>,
          document.body,
        )}
    </>
  );
}
