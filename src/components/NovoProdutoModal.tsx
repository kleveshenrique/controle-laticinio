"use client";

import { useRef, useState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { salvarProduto } from "@/app/producao-actions";
import { CampoUnidade, type Unidade } from "@/components/CampoUnidade";

/** custo: custo unitário do insumo / valor unitário do produto derivado, no formato do campo ("2,35"; vazio = sem valor). */
type Produto = { id: string; name: string; kind: "ACABADO" | "INSUMO" | "PRODUTO"; unit: string; active: boolean; custo: string };

const vazio = { id: "", name: "", kind: "ACABADO" as Produto["kind"], unit: "", active: true, custo: "" };
const TIPO = { ACABADO: "Produto acabado", INSUMO: "Insumo", PRODUTO: "Produto (derivado)" };
const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLocaleUpperCase("pt-BR");

/**
 * Botão "+ Produto" que abre o modal de cadastro de produto acabado ou insumo.
 * Ao digitar o nome, mostra os já cadastrados parecidos; clicando em um, o modal passa a alterar esse cadastro.
 */
export function NovoProdutoModal({ produtos, unidades }: { produtos: Produto[]; unidades: Unidade[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [f, setF] = useState(vazio);

  const abrir = () => {
    setF(vazio);
    ref.current?.showModal();
  };
  const fechar = () => ref.current?.close();

  const editando = f.id !== "";
  const termo = norm(f.name);
  // "*" lista todos os cadastros (ativos e inativos).
  const todos = !editando && termo === "*";
  const exato = !editando && !todos ? produtos.find((p) => p.name === termo) : undefined;
  // A lista mostra só cadastros do tipo selecionado (Produto acabado, Insumo ou Produto derivado).
  const doTipo = produtos.filter((p) => p.kind === f.kind);
  const parecidos = todos ? doTipo : !editando && termo.length >= 2 ? doTipo.filter((p) => p.name.includes(termo)).slice(0, 6) : [];
  const alterar = (p: Produto) => setF({ id: p.id, name: p.name, kind: p.kind, unit: p.unit, active: p.active, custo: p.custo });

  return (
    <>
      <button type="button" className="btn btn-primary" onClick={abrir}>+ Produto</button>
      <dialog ref={ref} className="w-full max-w-lg rounded-lg p-0 shadow-xl backdrop:bg-black/40">
        <form
          action={async (fd) => {
            await salvarProduto(fd);
          }}
          onSubmit={(e) => {
            // Nome já cadastrado: não cria duplicado, abre o existente para alterar.
            if (exato) {
              e.preventDefault();
              alterar(exato);
              return;
            }
            // Fecha o modal ao enviar; a mensagem de sucesso/erro aparece no toast.
            setTimeout(fechar, 0);
          }}
          className="space-y-4 p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">{editando ? "Alterar cadastro" : "Novo cadastro"}</h2>
            {editando && (
              <button type="button" className="text-xs text-brand-700 underline" onClick={() => setF(vazio)}>Cadastrar outro</button>
            )}
          </div>
          {editando && <input type="hidden" name="id" value={f.id} />}
          <div>
            <label className="label" htmlFor="np-tipo">Tipo</label>
            <select id="np-tipo" name="kind" className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as Produto["kind"] })}>
              <option value="ACABADO">{TIPO.ACABADO}</option>
              <option value="INSUMO">{TIPO.INSUMO}</option>
              <option value="PRODUTO">{TIPO.PRODUTO}</option>
            </select>
            {f.kind === "PRODUTO" && (
              <p className="mt-1 text-xs text-muted">
                Produto obtido junto na produção de um produto acabado (ex.: ricota do soro). Adicione-o como derivado no produto acabado; ao concluir a
                ordem, a quantidade entra no estoque e o valor abate o custo da produção.
              </p>
            )}
          </div>
          <div className="relative">
            <label className="label" htmlFor="np-nome">Nome</label>
            <input
              id="np-nome"
              name="name"
              className="input uppercase placeholder:normal-case"
              placeholder="Ex.: Queijo mussarela (* lista todos)"
              required
              minLength={2}
              maxLength={80}
              autoComplete="off"
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
            />
            {/* Lista simples logo abaixo do campo: clique em um item para alterar. */}
            {parecidos.length > 0 && (
              <ul className="max-h-60 divide-y divide-line overflow-y-auto rounded-b-md border border-t-0 border-line">
                {parecidos.map((p) => (
                  <li key={p.id}>
                    <button type="button" className="w-full px-3 py-1.5 text-left text-sm hover:bg-paper" onClick={() => alterar(p)}>
                      <span className={p.active ? "" : "text-muted line-through"}>{p.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex items-start gap-4">
            <div className="flex-1">
              <label className="label" htmlFor="np-un">Unidade</label>
              <CampoUnidade id="np-un" unidades={unidades} value={f.unit} onChange={(unit) => setF({ ...f, unit })} />
            </div>
            <label className="flex items-center gap-1.5 pt-7 text-sm">
              <input type="checkbox" name="active" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Ativo
            </label>
          </div>
          {f.kind !== "ACABADO" && (
            <div>
              <label className="label" htmlFor="np-custo">{f.kind === "INSUMO" ? "Custo" : "Valor"} unitário (R${f.unit ? ` por ${f.unit}` : ""})</label>
              <input
                id="np-custo"
                name="cost"
                className="input"
                inputMode="decimal"
                placeholder="0,00"
                value={f.custo}
                onChange={(e) => setF({ ...f, custo: e.target.value })}
              />
              <p className="mt-1 text-xs text-muted">
                {f.kind === "INSUMO"
                  ? "Sugerido nas novas ordens de produção para calcular o custo dos insumos (até 5 casas decimais)."
                  : "Sugerido nas novas ordens de produção para abater o valor do derivado do custo da produção (até 5 casas decimais)."}
              </p>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn" onClick={fechar}>Cancelar</button>
            <SubmitButton pendingText="Salvando…">{editando ? "Salvar alterações" : exato ? "Alterar existente" : "Cadastrar"}</SubmitButton>
          </div>
        </form>
      </dialog>
    </>
  );
}
