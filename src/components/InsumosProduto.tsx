"use client";

import { useState } from "react";

type Insumo = { id: string; name: string; unit: string; active: boolean };

/** Lista de itens selecionados com botão Remover. */
function ListaSelecionados({ itens, vazio, onRemover }: { itens: Insumo[]; vazio: string; onRemover: (id: string) => void }) {
  if (itens.length === 0) return <p className="text-xs text-muted">{vazio}</p>;
  return (
    <ul className="divide-y divide-line rounded-md border border-line">
      {itens.map((i) => (
        <li key={i.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
          <span className={i.active ? "" : "text-muted line-through"}>{i.name}</span>
          <span className="text-xs text-muted">({i.unit})</span>
          <button type="button" className="btn btn-danger ml-auto px-2 py-0.5 text-xs" onClick={() => onRemover(i.id)}>
            Remover
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Campo de busca com lista de resultados; Enter adiciona o primeiro. "*" lista todos. */
function Busca({
  todos,
  ignorar,
  placeholder,
  nenhum,
  onAdicionar,
  autoFocus = false,
}: {
  todos: Insumo[];
  ignorar: string[];
  placeholder: string;
  nenhum: string;
  onAdicionar: (id: string) => void;
  autoFocus?: boolean;
}) {
  const [busca, setBusca] = useState("");
  const termo = busca.trim().toLocaleUpperCase("pt-BR");
  const resultados = termo
    ? todos.filter((i) => i.active && !ignorar.includes(i.id) && (termo === "*" || i.name.includes(termo))).slice(0, termo === "*" ? undefined : 10)
    : [];
  const adicionar = (id: string) => {
    onAdicionar(id);
    setBusca("");
  };
  return (
    <div className="relative w-full max-w-md">
      <input
        className="input uppercase placeholder:normal-case"
        placeholder={placeholder}
        value={busca}
        autoFocus={autoFocus}
        onChange={(e) => setBusca(e.target.value)}
        onKeyDown={(e) => {
          // Enter adiciona o primeiro resultado em vez de enviar o formulário.
          if (e.key === "Enter") {
            e.preventDefault();
            if (resultados[0]) adicionar(resultados[0].id);
          }
        }}
        aria-label={placeholder}
      />
      {termo && (
        <ul className="absolute z-10 mt-1 max-h-60 w-full divide-y divide-line overflow-y-auto rounded-md border border-line bg-white shadow">
          {resultados.length === 0 ? (
            <li className="px-3 py-1.5 text-sm text-muted">{nenhum}</li>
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
  );
}

/**
 * Insumos e derivados de um produto acabado: lista os selecionados (com remover) e busca para adicionar.
 * Ao lado da busca de insumos, o botão "+ Derivados" abre a busca de produtos do tipo PRODUTO (derivados desta produção:
 * abatem o custo e entram no estoque ao concluir a ordem). Envia "insumos" e "derivados" no formulário.
 */
export function InsumosProduto({
  todos,
  iniciais,
  derivados = [],
  derivadosIniciais = [],
}: {
  todos: Insumo[];
  iniciais: string[];
  /** Produtos do tipo PRODUTO (podem ser derivados). */
  derivados?: Insumo[];
  derivadosIniciais?: string[];
}) {
  const [selecionados, setSelecionados] = useState<string[]>(iniciais);
  const [derivSel, setDerivSel] = useState<string[]>(derivadosIniciais);
  const [buscandoDerivado, setBuscandoDerivado] = useState(false);

  const porId = new Map(todos.map((i) => [i.id, i]));
  const lista = selecionados.map((id) => porId.get(id)).filter((i): i is Insumo => !!i);
  const derivPorId = new Map(derivados.map((i) => [i.id, i]));
  const listaDeriv = derivSel.map((id) => derivPorId.get(id)).filter((i): i is Insumo => !!i);

  return (
    <div className="space-y-2">
      {selecionados.map((id) => <input key={id} type="hidden" name="insumos" value={id} />)}
      <input type="hidden" name="temDerivados" value="1" />
      {derivSel.map((id) => <input key={id} type="hidden" name="derivados" value={id} />)}

      <ListaSelecionados itens={lista} vazio={todos.length === 0 ? "Cadastre insumos para adicioná-los aqui." : "Nenhum insumo adicionado."} onRemover={(id) => setSelecionados((s) => s.filter((x) => x !== id))} />

      <div className="flex flex-wrap items-start gap-2">
        <Busca
          todos={todos}
          ignorar={selecionados}
          placeholder="Buscar insumo para adicionar…"
          nenhum="Nenhum insumo encontrado."
          onAdicionar={(id) => setSelecionados((s) => [...s, id])}
        />
        <button
          type="button"
          className={`btn ${buscandoDerivado ? "" : "btn-primary"}`}
          title="Produtos obtidos junto nesta produção: abatem o custo e entram no estoque ao concluir a ordem"
          onClick={() => setBuscandoDerivado((v) => !v)}
        >
          + Derivados
        </button>
      </div>

      {(buscandoDerivado || listaDeriv.length > 0) && (
        <div className="space-y-2 pt-2">
          <div className="label">Derivados deste produto</div>
          <ListaSelecionados itens={listaDeriv} vazio="Nenhum derivado adicionado." onRemover={(id) => setDerivSel((s) => s.filter((x) => x !== id))} />
          {buscandoDerivado &&
            (derivados.length === 0 ? (
              <p className="text-xs text-muted">Nenhum produto derivado cadastrado. Cadastre em “+ Produto” com o tipo “Produto (derivado)”.</p>
            ) : (
              <Busca
                todos={derivados}
                ignorar={derivSel}
                placeholder="Buscar produto derivado (* lista todos)…"
                nenhum="Nenhum produto derivado encontrado."
                onAdicionar={(id) => setDerivSel((s) => [...s, id])}
                autoFocus
              />
            ))}
        </div>
      )}
      <p className="text-xs text-muted">Clique em “Salvar” para gravar as alterações dos insumos e derivados.</p>
    </div>
  );
}
