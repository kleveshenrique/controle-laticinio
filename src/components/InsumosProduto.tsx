"use client";

import { useState } from "react";

type Insumo = { id: string; name: string; unit: string; active: boolean };

/** Insumos de um produto acabado: lista os selecionados (com remover) e busca insumos para adicionar. Envia "insumos" no formulário. */
export function InsumosProduto({ todos, iniciais }: { todos: Insumo[]; iniciais: string[] }) {
  const [selecionados, setSelecionados] = useState<string[]>(iniciais);
  const [busca, setBusca] = useState("");

  const porId = new Map(todos.map((i) => [i.id, i]));
  const lista = selecionados.map((id) => porId.get(id)).filter((i): i is Insumo => !!i);
  const termo = busca.trim().toLocaleUpperCase("pt-BR");
  const resultados = termo
    ? todos.filter((i) => i.active && !selecionados.includes(i.id) && i.name.includes(termo)).slice(0, 10)
    : [];

  const adicionar = (id: string) => {
    setSelecionados((s) => [...s, id]);
    setBusca("");
  };

  return (
    <div className="space-y-2">
      {selecionados.map((id) => <input key={id} type="hidden" name="insumos" value={id} />)}

      {lista.length === 0 ? (
        <p className="text-xs text-muted">Nenhum insumo adicionado.</p>
      ) : (
        <ul className="divide-y divide-line rounded-md border border-line">
          {lista.map((i) => (
            <li key={i.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
              <span className={i.active ? "" : "text-muted line-through"}>{i.name}</span>
              <span className="text-xs text-muted">({i.unit})</span>
              <button
                type="button"
                className="btn btn-danger ml-auto px-2 py-0.5 text-xs"
                onClick={() => setSelecionados((s) => s.filter((x) => x !== i.id))}
              >
                Remover
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="relative max-w-md">
        <input
          className="input uppercase placeholder:normal-case"
          placeholder="Buscar insumo para adicionar…"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => {
            // Enter adiciona o primeiro resultado em vez de enviar o formulário.
            if (e.key === "Enter") {
              e.preventDefault();
              if (resultados[0]) adicionar(resultados[0].id);
            }
          }}
          aria-label="Buscar insumo"
        />
        {termo && (
          <ul className="absolute z-10 mt-1 w-full divide-y divide-line rounded-md border border-line bg-white shadow">
            {resultados.length === 0 ? (
              <li className="px-3 py-1.5 text-sm text-muted">Nenhum insumo encontrado.</li>
            ) : (
              resultados.map((i) => (
                <li key={i.id}>
                  <button type="button" className="w-full px-3 py-1.5 text-left text-sm hover:bg-paper" onClick={() => adicionar(i.id)}>
                    {i.name} <span className="text-xs text-muted">({i.unit})</span>
                  </button>
                </li>
              ))
            )}
          </ul>
        )}
      </div>
      <p className="text-xs text-muted">Clique em “Salvar” para gravar as alterações dos insumos.</p>
    </div>
  );
}
