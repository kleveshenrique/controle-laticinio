"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { atualizarQtdInsumoOrdem } from "@/app/producao-actions";

/** qtd: para exibir ("1.234,5"); qtdCampo: para editar, sem separador de milhar ("1234,5"). */
export type InsumoOrdem = { id: string; name: string; unit: string; qtd: string; qtdCampo: string };

/**
 * Item da lista de ordens de produção. Clicar na linha mostra/esconde os insumos
 * (com as quantidades) logo abaixo. Cliques em botões, links e formulários não alternam.
 * Com `editavel` (ordem iniciada), clicar na quantidade permite alterá-la ali mesmo.
 */
export function LinhaOrdemProducao({ children, insumos, editavel = false }: { children: ReactNode; insumos: InsumoOrdem[]; editavel?: boolean }) {
  const [aberto, setAberto] = useState(false);
  const alternar = () => setAberto((v) => !v);

  return (
    <li
      className={`cursor-pointer space-y-2 p-4 hover:bg-paper ${aberto ? "bg-paper" : ""}`}
      aria-expanded={aberto}
      onClick={(e) => {
        // Eventos de portais (modal) também chegam aqui: ignora qualquer coisa interativa.
        if ((e.target as HTMLElement).closest("button, a, form, input, select, textarea, label, dialog")) return;
        alternar();
      }}
    >
      {children}
      {aberto && (
        <div className="cursor-default rounded-md border border-line bg-white" onClick={(e) => e.stopPropagation()}>
          <p className="border-b border-line px-3 py-2 text-xs font-semibold text-muted">Insumos utilizados</p>
          {insumos.length === 0 ? (
            <p className="px-3 py-2 text-sm text-muted">Nenhum insumo lançado nesta ordem.</p>
          ) : (
            <table className="w-full text-sm">
              <tbody className="divide-y divide-line">
                {insumos.map((i) => (
                  <tr key={i.id} className="transition-colors hover:bg-gray-100">
                    <td className="px-3 py-1.5">{i.name}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      {editavel ? <QtdEditavel insumo={i} /> : i.qtd}{" "}
                      <span className="text-xs text-muted">{i.unit}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </li>
  );
}

/** Quantidade: com duplo clique vira campo; Enter ou sair do campo salva, Esc cancela. */
function QtdEditavel({ insumo }: { insumo: InsumoOrdem }) {
  const router = useRouter();
  const [exibir, setExibir] = useState(insumo.qtd);
  const [campoSalvo, setCampoSalvo] = useState(insumo.qtdCampo);
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(insumo.qtdCampo);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  // Evita salvar duas vezes (Enter seguido do blur ao sair do campo).
  const ocupado = useRef(false);

  // Sincroniza com o servidor quando a página é atualizada.
  useEffect(() => {
    setExibir(insumo.qtd);
    setCampoSalvo(insumo.qtdCampo);
  }, [insumo.qtd, insumo.qtdCampo]);

  const abrir = () => {
    setValor(campoSalvo);
    setErro("");
    setEditando(true);
  };

  const cancelar = () => {
    setErro("");
    setEditando(false);
  };

  const salvar = async () => {
    if (ocupado.current) return;
    if (valor.trim() === campoSalvo) return cancelar();
    ocupado.current = true;
    setSalvando(true);
    try {
      const r = await atualizarQtdInsumoOrdem(insumo.id, valor);
      if (r.ok) {
        setExibir(r.qtd);
        setCampoSalvo(r.qtdCampo);
        setErro("");
        setEditando(false);
        router.refresh();
      } else {
        setErro(r.erro);
      }
    } catch {
      setErro("Não foi possível salvar. Tente novamente.");
    } finally {
      ocupado.current = false;
      setSalvando(false);
    }
  };

  if (!editando) {
    return (
      <button
        type="button"
        className="select-none rounded px-1 tabular-nums underline decoration-dotted underline-offset-4 hover:bg-brand-50"
        title="Clique duas vezes para alterar a quantidade"
        onDoubleClick={abrir}
      >
        {exibir}
      </button>
    );
  }

  return (
    <span className="inline-flex flex-col items-end">
      <span className="inline-flex items-center gap-1.5">
      {salvando && (
        <svg className="h-4 w-4 animate-spin text-brand-700" viewBox="0 0 24 24" fill="none" role="status" aria-label="Atualizando…">
          <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" className="opacity-25" />
          <path d="M4 12a8 8 0 0 1 8-8" stroke="currentColor" strokeWidth="4" strokeLinecap="round" className="opacity-90" />
        </svg>
      )}
      <input
        className="input w-28 py-0.5 text-right tabular-nums"
        inputMode="decimal"
        value={valor}
        autoFocus
        disabled={salvando}
        aria-invalid={!!erro}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setValor(e.target.value)}
        onBlur={salvar}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            salvar();
          } else if (e.key === "Escape") {
            e.preventDefault();
            cancelar();
          }
        }}
      />
      </span>
      {erro && <span className="mt-0.5 text-xs text-red-700">{erro}</span>}
    </span>
  );
}
