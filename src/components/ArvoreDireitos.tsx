"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { ACOES_ROTINA, itensDoMenu, MENU, type AcaoRotina, type ItemMenu } from "@/lib/menu";
import { IconeSetaDireita } from "@/components/Icones";

type Direitos = Record<string, Record<AcaoRotina, boolean>>;

const vazio = (): Record<AcaoRotina, boolean> => ({ visualizar: false, incluir: false, alterar: false, excluir: false });
const rotinasDe = (i: ItemMenu) => itensDoMenu([i]).filter((x) => x.href);

/** Aplica uma marcação respeitando a regra: Incluir/Alterar/Excluir exigem Visualizar; sem Visualizar, nada vale. */
function marcar(atual: Record<AcaoRotina, boolean>, acao: AcaoRotina, valor: boolean) {
  const d = { ...atual, [acao]: valor };
  if (acao === "visualizar" && !valor) return vazio();
  if (acao !== "visualizar" && valor) d.visualizar = true;
  return d;
}

function Check({ marcado, parcial, onChange, label }: { marcado: boolean; parcial?: boolean; onChange: (v: boolean) => void; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = !!parcial && !marcado;
  }, [parcial, marcado]);
  return <input ref={ref} type="checkbox" checked={marcado} onChange={(e) => onChange(e.target.checked)} aria-label={label} className="h-4 w-4 cursor-pointer accent-brand-700" />;
}

/**
 * Árvore de menus e submenus do menu hambúrguer com os direitos Visualizar / Incluir / Alterar / Excluir.
 * A linha do menu (ex.: 1-Cadastros) e o cabeçalho das colunas marcam/desmarcam todas as rotinas abaixo.
 * Envia tudo no campo oculto "direitos" (JSON).
 */
export function ArvoreDireitos({ inicial }: { inicial: Direitos }) {
  const [direitos, setDireitos] = useState<Direitos>(inicial);
  const [fechados, setFechados] = useState<string[]>([]);

  const d = (codigo: string) => direitos[codigo] ?? vazio();
  const aplicar = (rotinas: ItemMenu[], acao: AcaoRotina, valor: boolean) =>
    setDireitos((atual) => {
      const novo = { ...atual };
      for (const r of rotinas) novo[r.codigo] = marcar(novo[r.codigo] ?? vazio(), acao, valor);
      return novo;
    });
  const estado = (rotinas: ItemMenu[], acao: AcaoRotina) => {
    const n = rotinas.filter((r) => d(r.codigo)[acao]).length;
    return { marcado: rotinas.length > 0 && n === rotinas.length, parcial: n > 0 };
  };

  const todas = itensDoMenu(MENU).filter((x) => x.href);

  const linha = (i: ItemMenu, nivel: number): React.ReactNode => {
    const grupo = !!i.filhos;
    const rotinas = grupo ? rotinasDe(i) : [i];
    const fechado = fechados.includes(i.codigo);
    return (
      <Fragment key={i.codigo}>
        <tr className={`border-t border-line ${grupo ? "bg-paper font-medium" : "hover:bg-paper/60"}`}>
          <td className="py-2 pr-2" style={{ paddingLeft: `${0.75 + nivel * 1.5}rem` }}>
            <div className="flex items-center gap-2">
              {grupo ? (
                <button
                  type="button"
                  onClick={() => setFechados((l) => (fechado ? l.filter((c) => c !== i.codigo) : [...l, i.codigo]))}
                  aria-expanded={!fechado}
                  aria-label={fechado ? `Expandir ${i.label}` : `Recolher ${i.label}`}
                  className="text-muted"
                >
                  <IconeSetaDireita className={`h-4 w-4 transition-transform ${fechado ? "" : "rotate-90"}`} />
                </button>
              ) : (
                <span className="w-4" />
              )}
              <span className="w-7 font-mono text-xs text-muted">{i.codigo}</span>
              <span>{i.label}</span>
            </div>
          </td>
          {ACOES_ROTINA.map((a) => {
            const e = estado(rotinas, a.key);
            return (
              <td key={a.key} className="px-2 py-2 text-center">
                <Check marcado={e.marcado} parcial={grupo && e.parcial} onChange={(v) => aplicar(rotinas, a.key, v)} label={`${a.label} — ${i.codigo} ${i.label}`} />
              </td>
            );
          })}
        </tr>
        {grupo && !fechado && i.filhos!.map((f) => linha(f, nivel + 1))}
      </Fragment>
    );
  };

  return (
    <div className="overflow-x-auto rounded-md border border-line">
      <input type="hidden" name="direitos" value={JSON.stringify(direitos)} />
      <table className="w-full min-w-[34rem] text-sm">
        <thead className="bg-white text-xs text-muted">
          <tr>
            <th className="px-3 py-2 text-left font-semibold">Menu / rotina</th>
            {ACOES_ROTINA.map((a) => {
              const e = estado(todas, a.key);
              return (
                <th key={a.key} className="w-24 px-2 py-2 font-semibold">
                  <div className="flex flex-col items-center gap-1">
                    {a.label}
                    <Check marcado={e.marcado} parcial={e.parcial} onChange={(v) => aplicar(todas, a.key, v)} label={`${a.label} — todas as rotinas`} />
                  </div>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>{MENU.map((i) => linha(i, 0))}</tbody>
      </table>
    </div>
  );
}
