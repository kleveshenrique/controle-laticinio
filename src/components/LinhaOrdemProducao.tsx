"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/components/Toast";
import { IconeAtualizar } from "@/components/Icones";
import { atualizarCustoItemOrdem, atualizarCustosOrdem, atualizarQtdInsumoOrdem } from "@/app/producao-actions";

/**
 * qtd: para exibir ("1.234,5"); qtdCampo: para editar, sem separador de milhar ("1234,5").
 * custo / total: custo unitário e total (qtd × custo) já formatados em R$; vazio = sem custo informado.
 * custoCadastro: custo atual do cadastro do insumo (R$; vazio = sem custo); difere: custo da ordem ≠ custo do cadastro.
 */
export type InsumoOrdem = {
  id: string;
  name: string;
  unit: string;
  qtd: string;
  qtdCampo: string;
  custo: string;
  total: string;
  custoCadastro: string;
  difere: boolean;
};

/** Evento disparado ao abrir uma ordem (detail = id); as demais linhas se fecham. */
const EVENTO_ORDEM_ABERTA = "producao:ordem-aberta";

/** Derivado lançado na ordem (valores já formatados; valor/total vazio = sem valor). */
export type DerivadoOrdem = { id: string; name: string; unit: string; qtd: string; valor: string; total: string };

/**
 * Item da lista de ordens de produção. Clicar na linha mostra/esconde os insumos
 * (com as quantidades) logo abaixo. Cliques em botões, links e formulários não alternam.
 * Com `editavel` (ordem iniciada), clicar na quantidade permite alterá-la ali mesmo.
 */
export function LinhaOrdemProducao({
  children,
  ordemId,
  insumos,
  custoTotal = "",
  editavel = false,
  admin = false,
  derivados = [],
  valorDerivados = "",
  custoLiquido = "",
  estoqueLancado = false,
}: {
  /** Derivados obtidos na ordem (abatem o custo; entram no estoque ao concluir). */
  derivados?: DerivadoOrdem[];
  /** Valor total dos derivados (R$ formatado); vazio = sem valor. */
  valorDerivados?: string;
  /** Custo líquido = insumos − derivados (R$ formatado); vazio = não mostra. */
  custoLiquido?: string;
  /** Ordem concluída: a quantidade dos derivados já entrou no estoque. */
  estoqueLancado?: boolean;
  children: ReactNode;
  ordemId: string;
  /** ADMIN: mostra os botões de atualizar custo pelo cadastro (por insumo e da ordem toda). */
  admin?: boolean;
  insumos: InsumoOrdem[];
  /** Custo total de insumos da ordem (R$ formatado); vazio = nenhum insumo com custo. */
  custoTotal?: string;
  editavel?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  // Só uma ordem aberta por vez: ao abrir, avisa as outras linhas (evento na window), que se fecham.
  useEffect(() => {
    const fechar = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== ordemId) setAberto(false);
    };
    window.addEventListener(EVENTO_ORDEM_ABERTA, fechar);
    return () => window.removeEventListener(EVENTO_ORDEM_ABERTA, fechar);
  }, [ordemId]);
  const alternar = () => {
    if (!aberto) window.dispatchEvent(new CustomEvent(EVENTO_ORDEM_ABERTA, { detail: ordemId }));
    setAberto(!aberto);
  };
  const router = useRouter();
  const [atualizando, iniciar] = useTransition();
  /** Recalcula o custo pelo cadastro: um insumo (itemId) ou todos da ordem. */
  const atualizarCusto = (itemId?: string) =>
    iniciar(async () => {
      const r = itemId ? await atualizarCustoItemOrdem(itemId) : await atualizarCustosOrdem(ordemId);
      if (!r.ok) return toast("erro", r.erro);
      toast("ok", r.msg);
      router.refresh();
    });
  const algumDifere = insumos.some((i) => i.difere);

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
          <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
            <p className="text-xs font-semibold text-muted">Insumos utilizados</p>
            {admin && insumos.length > 0 && (
              <button
                type="button"
                className={`btn py-1 text-xs ${algumDifere ? "btn-primary" : ""}`}
                disabled={atualizando}
                title="Recalcula o custo de todos os insumos desta ordem com o custo atual do cadastro"
                onClick={() => atualizarCusto()}
              >
                <IconeAtualizar className={`h-3.5 w-3.5 ${atualizando ? "animate-spin" : ""}`} /> Atualizar todos os custos
              </button>
            )}
          </div>
          {insumos.length === 0 ? (
            <p className="px-3 py-2 text-sm text-muted">Nenhum insumo lançado nesta ordem.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-xs text-muted">
                <tr className="border-b border-line">
                  <th className="px-3 py-1.5 text-left font-medium">Insumo</th>
                  <th className="px-3 py-1.5 text-right font-medium">Quantidade</th>
                  <th className="px-3 py-1.5 text-right font-medium">Custo unit.</th>
                  <th className="px-3 py-1.5 text-right font-medium">Total</th>
                  {admin && <th className="w-10 px-3 py-1.5"><span className="sr-only">Atualizar custo</span></th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {insumos.map((i) => (
                  <tr key={i.id} className="transition-colors hover:bg-gray-100">
                    <td className="px-3 py-1.5">{i.name}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">
                      {editavel ? <QtdEditavel insumo={i} /> : i.qtd}{" "}
                      <span className="text-xs text-muted">{i.unit}</span>
                    </td>
                    <td
                      className={`px-3 py-1.5 text-right tabular-nums ${admin && i.difere ? "text-amber-700" : ""}`}
                      title={admin && i.difere ? `Custo atual do cadastro: ${i.custoCadastro || "sem custo"}` : undefined}
                    >
                      {i.custo || <span className="text-muted">—</span>}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{i.total || <span className="text-muted">—</span>}</td>
                    {admin && (
                      <td className="px-3 py-1.5 text-right">
                        <button
                          type="button"
                          className={`btn btn-icon ${i.difere ? "btn-primary" : ""}`}
                          disabled={atualizando || !i.custoCadastro}
                          title={
                            i.custoCadastro
                              ? `Atualizar com o custo atual do cadastro (${i.custoCadastro})`
                              : `${i.name} não tem custo cadastrado`
                          }
                          aria-label={`Atualizar custo de ${i.name}`}
                          onClick={() => atualizarCusto(i.id)}
                        >
                          <IconeAtualizar />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-line bg-paper font-semibold">
                  <td className="px-3 py-1.5 text-right" colSpan={3}>Custo total de insumos</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{custoTotal || <span className="font-normal text-muted">—</span>}</td>
                  {admin && <td />}
                </tr>
              </tfoot>
            </table>
          )}
          {derivados.length > 0 && (
            <>
              <div className="flex items-center justify-between gap-2 border-y border-line px-3 py-2">
                <p className="text-xs font-semibold text-muted">Derivados obtidos</p>
                <p className="text-xs text-muted">{estoqueLancado ? "Lançados no estoque" : "Entram no estoque ao concluir a ordem"}</p>
              </div>
              <table className="w-full text-sm">
                <thead className="text-xs text-muted">
                  <tr className="border-b border-line">
                    <th className="px-3 py-1.5 text-left font-medium">Derivado</th>
                    <th className="px-3 py-1.5 text-right font-medium">Quantidade</th>
                    <th className="px-3 py-1.5 text-right font-medium">Valor unit.</th>
                    <th className="px-3 py-1.5 text-right font-medium">Total</th>
                    {admin && <th className="w-10 px-3 py-1.5" />}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {derivados.map((d) => (
                    <tr key={d.id} className="transition-colors hover:bg-gray-100">
                      <td className="px-3 py-1.5">{d.name}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {d.qtd} <span className="text-xs text-muted">{d.unit}</span>
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{d.valor || <span className="text-muted">—</span>}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{d.total ? <>− {d.total}</> : <span className="text-muted">—</span>}</td>
                      {admin && <td />}
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t border-line bg-paper">
                    <td className="px-3 py-1.5 text-right" colSpan={3}>Valor dos derivados (abate o custo)</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{valorDerivados ? <>− {valorDerivados}</> : <span className="text-muted">—</span>}</td>
                    {admin && <td />}
                  </tr>
                  {custoLiquido && (
                    <tr className="border-t border-line bg-paper font-semibold">
                      <td className="px-3 py-1.5 text-right" colSpan={3}>Custo líquido da produção</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{custoLiquido}</td>
                      {admin && <td />}
                    </tr>
                  )}
                </tfoot>
              </table>
            </>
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
