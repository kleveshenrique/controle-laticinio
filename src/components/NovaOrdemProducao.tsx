"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SubmitButton } from "@/components/SubmitButton";
import { toast } from "@/components/Toast";
import { ConfirmarDialog } from "@/components/ConfirmarDialog";
import { IconeExcluir } from "@/components/Icones";
import { brl, parseDecimalBR } from "@/lib/format";
import { adicionarInsumoProduto, atualizarOrdemProducao, criarOrdemProducao, removerInsumoProduto } from "@/app/producao-actions";

/** custo: custo unitário do cadastro, já no formato do campo ("2,35"; vazio = sem custo). */
type Insumo = { id: string; name: string; unit: string; custo: string };
type Produto = { id: string; name: string; insumos: Insumo[] };
/** Ordem sendo editada (quantidade de cada insumo já formatada). */
export type OrdemEdicao = {
  id: string;
  number: string;
  productId: string;
  productName: string;
  date: string;
  notes: string;
  /** custo: custo unitário gravado na ordem (ou o do cadastro, se a ordem ainda não tinha custo). */
  itens: (Insumo & { qtd: string })[];
};

/**
 * Nova ordem de produção (ou edição, quando recebe "ordem"): ao escolher o produto acabado,
 * lista os insumos pré-configurados para digitar a quantidade consumida.
 */
export function NovaOrdemProducao({
  produtos: lista,
  hoje,
  sugestaoNumero,
  ordem,
  fecharHref,
  insumos: todosInsumos,
}: {
  produtos: Produto[];
  /** Todos os insumos ativos (busca do botão "+ Insumos"). */
  insumos: Insumo[];
  /** Para onde vai o botão Fechar/Cancelar (esconde o formulário). */
  fecharHref: string;
  hoje: string;
  sugestaoNumero: string;
  ordem?: OrdemEdicao;
}) {
  const [produtoId, setProdutoId] = useState(ordem?.productId ?? "");
  // Na edição, o produto da ordem aparece mesmo se estiver inativo.
  const produtos =
    ordem && !lista.some((p) => p.id === ordem.productId) ? [...lista, { id: ordem.productId, name: ordem.productName, insumos: [] }] : lista;
  const base = produtos.find((p) => p.id === produtoId);
  // Editando com o mesmo produto: mantém também os insumos já lançados que saíram da configuração.
  const doProduto = !!ordem && produtoId === ordem.productId;
  const extras = doProduto ? ordem!.itens.filter((i) => !base?.insumos.some((b) => b.id === i.id)) : [];
  // Insumos adicionados agora pelo botão "+ Insumos" (já gravados na configuração do produto).
  const [adicionados, setAdicionados] = useState<Record<string, Insumo[]>>({});
  // Insumos removidos pela lixeira (some da tabela e da configuração do produto).
  const [removidos, setRemovidos] = useState<Record<string, string[]>>({});
  const juntos = [...(base?.insumos ?? []), ...extras, ...(adicionados[produtoId] ?? [])].filter((i) => !(removidos[produtoId] ?? []).includes(i.id));
  const produto = base && { ...base, insumos: juntos.filter((i, k) => juntos.findIndex((x) => x.id === i.id) === k) };
  const [remover, setRemover] = useState<Insumo | null>(null);
  const router = useRouter();
  const confirmarRemocao = async () => {
    if (!remover) return;
    const alvo = remover;
    const pid = produtoId;
    // Atualiza a lista na hora (some da tabela e fecha a confirmação); desfaz se o servidor recusar.
    setRemovidos((m) => ({ ...m, [pid]: [...(m[pid] ?? []), alvo.id] }));
    setAdicionados((a) => ({ ...a, [pid]: (a[pid] ?? []).filter((x) => x.id !== alvo.id) }));
    setRemover(null);
    const r = await removerInsumoProduto(pid, alvo.id);
    if (!r.ok) {
      setRemovidos((m) => ({ ...m, [pid]: (m[pid] ?? []).filter((x) => x !== alvo.id) }));
      return toast("erro", r.erro);
    }
    toast("ok", `${alvo.name} removido do produto ${base?.name}.`);
    router.refresh();
  };
  const qtdInicial = (id: string) => (doProduto ? ordem!.itens.find((i) => i.id === id)?.qtd : undefined);
  // Custo: o gravado na ordem (edição) ou o do cadastro do insumo.
  const custoInicial = (i: Insumo) => (doProduto ? ordem!.itens.find((x) => x.id === i.id)?.custo : undefined) ?? i.custo;
  // Valores digitados (quantidade e custo) para calcular os totais na hora. Chave: "qtd_<produto>_<insumo>" / "custo_<produto>_<insumo>".
  const [digitado, setDigitado] = useState<Record<string, string>>({});
  const valor = (campo: "qtd" | "custo", i: Insumo) => digitado[`${campo}_${produtoId}_${i.id}`] ?? (campo === "qtd" ? qtdInicial(i.id) ?? "" : custoInicial(i));
  const digitar = (campo: "qtd" | "custo", i: Insumo, v: string) => setDigitado((d) => ({ ...d, [`${campo}_${produtoId}_${i.id}`]: v }));
  /** Total da linha (quantidade × custo); null se faltar algum dos dois ou for inválido. */
  const totalLinha = (i: Insumo) => {
    const q = parseDecimalBR(valor("qtd", i), 3);
    const c = parseDecimalBR(valor("custo", i), 5);
    return q === null || c === null || Number.isNaN(q) || Number.isNaN(c) ? null : Math.round(q * c * 100) / 100;
  };

  const [buscando, setBuscando] = useState(false);
  const [busca, setBusca] = useState("");
  const [salvando, iniciar] = useTransition();
  const termo = busca.trim().toLocaleUpperCase("pt-BR");
  const resultados = produto
    ? todosInsumos.filter((i) => !produto.insumos.some((x) => x.id === i.id) && (termo === "*" || (termo !== "" && i.name.includes(termo)))).slice(0, termo === "*" ? undefined : 10)
    : [];
  const adicionar = (i: Insumo) =>
    iniciar(async () => {
      const r = await adicionarInsumoProduto(produtoId, i.id);
      if (!r.ok) return toast("erro", r.erro);
      setAdicionados((a) => ({ ...a, [produtoId]: [...(a[produtoId] ?? []), i] }));
      setRemovidos((m) => ({ ...m, [produtoId]: (m[produtoId] ?? []).filter((x) => x !== i.id) }));
      setBusca("");
      toast("ok", `${i.name} adicionado ao produto ${base?.name}.`);
      router.refresh();
    });

  return (
    <form action={ordem ? atualizarOrdemProducao : criarOrdemProducao} className={`card space-y-4 p-4 ${ordem ? "border-brand-600" : ""}`}>
      {ordem && <input type="hidden" name="id" value={ordem.id} />}
      <h2 className="text-sm font-semibold">{ordem ? `Editar ordem de produção nº ${ordem.number}` : "Nova ordem de produção"}</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="op-numero">Número da ordem</label>
          <input id="op-numero" name="number" className="input" defaultValue={ordem?.number ?? sugestaoNumero} required maxLength={30} />
        </div>
        <div>
          <label className="label" htmlFor="op-produto">Produto acabado</label>
          <select id="op-produto" name="productId" className="input" required value={produtoId} onChange={(e) => setProdutoId(e.target.value)}>
            <option value="">Selecione…</option>
            {produtos.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="op-data">Data da produção</label>
          <input id="op-data" type="date" name="date" className="input" defaultValue={ordem?.date ?? hoje} required />
        </div>
      </div>

      {produto && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium">Insumos de {produto.name}</span>
            <button type="button" className="btn btn-primary" onClick={() => { setBuscando((v) => !v); setBusca(""); }}>
              + Insumos
            </button>
          </div>
          {buscando && (
            <div className="relative max-w-md">
              <input
                className="input uppercase placeholder:normal-case"
                placeholder="Buscar insumo para adicionar ao produto (* lista todos)"
                value={busca}
                autoFocus
                disabled={salvando}
                onChange={(e) => setBusca(e.target.value)}
                onKeyDown={(e) => {
                  // Enter adiciona o primeiro resultado em vez de enviar o formulário.
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (resultados[0]) adicionar(resultados[0]);
                  }
                }}
                aria-label="Buscar insumo"
              />
              {termo && (
                <ul className="max-h-60 divide-y divide-line overflow-y-auto rounded-b-md border border-t-0 border-line bg-white">
                  {resultados.length === 0 ? (
                    <li className="px-3 py-1.5 text-sm text-muted">Nenhum insumo encontrado.</li>
                  ) : (
                    resultados.map((i) => (
                      <li key={i.id}>
                        <button type="button" disabled={salvando} className="w-full px-3 py-1.5 text-left text-sm hover:bg-paper" onClick={() => adicionar(i)}>
                          {i.name} <span className="text-xs text-muted">({i.unit})</span>
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {produto &&
        (produto.insumos.length === 0 ? (
          <p className="text-sm text-muted">Nenhum insumo configurado para {produto.name}. Use “+ Insumos” para adicionar.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border border-line">
            <table className="w-full">
              <thead className="bg-paper">
                <tr>
                  <th className="th">Insumo</th>
                  <th className="th w-48">Quantidade consumida</th>
                  <th className="th w-16">Un.</th>
                  <th className="th w-40">Custo unit. (R$)</th>
                  <th className="th w-36 text-right">Total</th>
                  <th className="th w-12"><span className="sr-only">Remover</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {produto.insumos.map((i) => (
                  <tr key={`${produtoId}-${i.id}`}>
                    <td className="td">{i.name}</td>
                    <td className="td">
                      <input
                        name={`qtd_${i.id}`}
                        value={valor("qtd", i)}
                        onChange={(e) => digitar("qtd", i, e.target.value)}
                        inputMode="decimal"
                        className="input"
                        placeholder="0,000"
                        aria-label={`Quantidade de ${i.name}`}
                      />
                    </td>
                    <td className="td text-muted">{i.unit}</td>
                    <td className="td">
                      <input
                        name={`custo_${i.id}`}
                        value={valor("custo", i)}
                        onChange={(e) => digitar("custo", i, e.target.value)}
                        inputMode="decimal"
                        className="input"
                        placeholder="0,00"
                        title={`Custo por ${i.unit}`}
                        aria-label={`Custo unitário de ${i.name}`}
                      />
                    </td>
                    <td className="td text-right tabular-nums">{(() => { const t = totalLinha(i); return t === null ? <span className="text-muted">—</span> : brl(t); })()}</td>
                    <td className="td text-right">
                      <button
                        type="button"
                        className="btn btn-danger btn-icon"
                        title={`Remover ${i.name}`}
                        aria-label={`Remover ${i.name}`}
                        disabled={salvando}
                        onClick={() => setRemover(i)}
                      >
                        <IconeExcluir />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-paper">
                <tr>
                  <td className="td text-right font-semibold" colSpan={5}>Custo total de insumos</td>
                  <td className="td text-right font-semibold tabular-nums">{brl(produto.insumos.reduce((s, i) => s + (totalLinha(i) ?? 0), 0))}</td>
                  <td className="td" />
                </tr>
              </tfoot>
            </table>
          </div>
        ))}

      <ConfirmarDialog
        open={!!remover}
        title="Remover insumo"
        confirmLabel="Remover"
        confirmClassName="btn btn-danger"
        pending={salvando}
        onClose={() => setRemover(null)}
        onConfirm={confirmarRemocao}
      >
        <p className="text-sm">
          Remover <strong>{remover?.name}</strong> do produto <strong>{base?.name}</strong>? Ele deixa de aparecer nas próximas ordens deste produto
          (ordens já gravadas não mudam).
        </p>
      </ConfirmarDialog>

      <div>
        <label className="label" htmlFor="op-obs">Observações</label>
        <textarea id="op-obs" name="notes" className="input" rows={2} maxLength={500} defaultValue={ordem?.notes} />
      </div>
      <div className="flex justify-end gap-2">
        <Link href={fecharHref} className="btn">{ordem ? "Cancelar" : "Fechar"}</Link>
        <SubmitButton pendingText="Salvando…">{ordem ? "Salvar alterações" : "Criar ordem"}</SubmitButton>
      </div>
    </form>
  );
}
