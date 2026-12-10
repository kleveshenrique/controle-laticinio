"use client";

import { useState, useTransition } from "react";
import { criarUnidade } from "@/app/producao-actions";
import { toast } from "@/components/Toast";

export type Unidade = { id: string; name: string; symbol: string };

/**
 * Seleção da unidade (envia a sigla em "unit") com botão "+" para cadastrar uma nova (nome e sigla) sem sair da tela.
 * Controlado (value/onChange) ou não controlado (defaultValue).
 */
export function CampoUnidade({
  unidades: iniciais,
  value,
  defaultValue,
  onChange,
  id,
}: {
  unidades: Unidade[];
  value?: string;
  defaultValue?: string;
  onChange?: (sigla: string) => void;
  id?: string;
}) {
  const [unidades, setUnidades] = useState(iniciais);
  const [interno, setInterno] = useState(defaultValue ?? "");
  const atual = value ?? interno;
  const mudar = (s: string) => {
    setInterno(s);
    onChange?.(s);
  };

  const [novo, setNovo] = useState(false);
  const [nome, setNome] = useState("");
  const [sigla, setSigla] = useState("");
  const [salvando, iniciar] = useTransition();

  const salvar = () =>
    iniciar(async () => {
      const r = await criarUnidade(nome, sigla);
      if (!r.ok) return toast("erro", r.erro);
      setUnidades((l) => [...l, r.unidade].sort((a, b) => a.name.localeCompare(b.name)));
      mudar(r.unidade.symbol);
      setNovo(false);
      setNome("");
      setSigla("");
      toast("ok", `Unidade ${r.unidade.name} (${r.unidade.symbol}) cadastrada.`);
    });

  // Unidade gravada no produto que não está mais na lista: mantém como opção para não perder o valor.
  const semCadastro = atual && !unidades.some((u) => u.symbol === atual);

  return (
    <div className="space-y-1">
      <div className="flex gap-1">
        <select id={id} name="unit" className="input" required value={atual} onChange={(e) => mudar(e.target.value)} aria-label="Unidade">
          <option value="">Selecione…</option>
          {semCadastro && <option value={atual}>{atual}</option>}
          {unidades.map((u) => (
            <option key={u.id} value={u.symbol}>{u.symbol} – {u.name}</option>
          ))}
        </select>
        <button type="button" className="btn btn-icon" title="Cadastrar unidade" aria-label="Cadastrar unidade" onClick={() => setNovo((v) => !v)}>
          +
        </button>
      </div>
      {novo && (
        <div className="flex flex-wrap items-center gap-1 rounded-md border border-line bg-paper p-2">
          <input
            className="input min-w-[8rem] flex-1 uppercase placeholder:normal-case"
            placeholder="Nome (ex.: Quilograma)"
            value={nome}
            maxLength={40}
            onChange={(e) => setNome(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), salvar())}
            aria-label="Nome da unidade"
            autoFocus
          />
          <input
            className="input w-20 uppercase placeholder:normal-case"
            placeholder="Sigla"
            value={sigla}
            maxLength={10}
            onChange={(e) => setSigla(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), salvar())}
            aria-label="Sigla da unidade"
          />
          <button type="button" className="btn btn-primary" disabled={salvando} onClick={salvar}>
            {salvando ? "Salvando…" : "Adicionar"}
          </button>
          <button type="button" className="btn" onClick={() => setNovo(false)}>Cancelar</button>
        </div>
      )}
    </div>
  );
}
