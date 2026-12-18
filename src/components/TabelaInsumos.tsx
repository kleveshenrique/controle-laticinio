"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { atualizarCustoInsumo } from "@/app/producao-actions";
import { ExcluirProduto } from "@/components/ExcluirProduto";

/**
 * custo: para exibir ("R$ 2,35"; vazio = sem custo); custoCampo: para editar ("2,35").
 * usos: lançamentos em ordens de produção (com usos não pode excluir); produtos: em quantos produtos acabados está configurado.
 * estoque: saldo em estoque já formatado (sem o campo, a coluna Estoque não aparece).
 */
export type InsumoTabela = {
  id: string;
  name: string;
  unit: string;
  active: boolean;
  custo: string;
  custoCampo: string;
  usos: number;
  produtos: number;
  estoque?: string;
};

/**
 * Tabela com todos os insumos cadastrados (nome, unidade e custo unitário).
 * Com `editavel`, clicar duas vezes no custo permite alterá-lo ali mesmo. Com `admin`, botão de excluir em cada insumo.
 * Com `derivados`, lista os produtos derivados (valor unitário abatido da produção e estoque).
 */
export function TabelaInsumos({
  insumos,
  editavel,
  admin = false,
  derivados = false,
}: {
  insumos: InsumoTabela[];
  editavel: boolean;
  admin?: boolean;
  derivados?: boolean;
}) {
  const comEstoque = insumos.some((i) => i.estoque !== undefined);
  if (insumos.length === 0)
    return <p className="text-sm text-muted">{derivados ? "Nenhum produto derivado cadastrado (tipo “Produto (derivado)” em “+ Produto”)." : "Nenhum insumo cadastrado."}</p>;
  return (
    <div className="card overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-paper">
          <tr>
            <th className="th">{derivados ? "Produto" : "Insumo"}</th>
            <th className="th w-24">Unidade</th>
            <th className="th w-56 text-right">{derivados ? "Valor unitário" : "Custo unitário"}</th>
            {comEstoque && <th className="th w-40 text-right">Estoque</th>}
            {admin && <th className="th w-12"><span className="sr-only">Excluir</span></th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {insumos.map((i) => (
            <tr key={i.id} className="transition-colors hover:bg-gray-100">
              <td className={`td ${i.active ? "" : "text-muted line-through"}`} title={i.active ? undefined : "Inativo"}>{i.name}</td>
              <td className="td text-muted">{i.unit}</td>
              <td className="td text-right tabular-nums">
                {editavel ? <CustoEditavel insumo={i} derivado={derivados} /> : i.custo || <span className="text-muted">—</span>}
                <span className="text-xs text-muted"> /{i.unit}</span>
              </td>
              {comEstoque && (
                <td className={`td text-right tabular-nums ${i.estoque?.startsWith("-") ? "text-red-700" : ""}`}>
                  {i.estoque} <span className="text-xs text-muted">{i.unit}</span>
                </td>
              )}
              {admin && (
                <td className="td text-right">
                  <ExcluirProduto id={i.id} nome={i.name} insumo={!derivados} derivado={derivados} usos={i.usos} produtos={i.produtos} icone />
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Custo: com duplo clique vira campo; Enter ou sair do campo salva, Esc cancela. Vazio = sem custo. */
function CustoEditavel({ insumo, derivado = false }: { insumo: InsumoTabela; derivado?: boolean }) {
  const router = useRouter();
  const [exibir, setExibir] = useState(insumo.custo);
  const [campoSalvo, setCampoSalvo] = useState(insumo.custoCampo);
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(insumo.custoCampo);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  // Evita salvar duas vezes (Enter seguido do blur ao sair do campo).
  const ocupado = useRef(false);

  // Sincroniza com o servidor quando a página é atualizada.
  useEffect(() => {
    setExibir(insumo.custo);
    setCampoSalvo(insumo.custoCampo);
  }, [insumo.custo, insumo.custoCampo]);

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
      const r = await atualizarCustoInsumo(insumo.id, valor);
      if (r.ok) {
        setExibir(r.custo);
        setCampoSalvo(r.custoCampo);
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
        title={`Clique duas vezes para alterar o ${derivado ? "valor" : "custo"}`}
        onDoubleClick={abrir}
      >
        {exibir || <span className="text-muted">—</span>}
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
          className="input w-32 py-0.5 text-right tabular-nums"
          inputMode="decimal"
          placeholder="0,00"
          value={valor}
          autoFocus
          disabled={salvando}
          aria-label={`${derivado ? "Valor" : "Custo"} unitário de ${insumo.name}`}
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
