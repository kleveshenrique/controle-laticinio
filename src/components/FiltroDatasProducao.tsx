"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

/**
 * Filtro por data da produção (Data início / Data fim) da tela /producao.
 * Atualiza a lista sozinho ao alterar uma data (sem botão Filtrar), com uma pequena espera
 * para não recarregar a cada dígito quando o ano é digitado.
 * Em Concluídas as datas vão sempre na URL (vazias = todas; sem elas a aba voltaria para hoje).
 */
export function FiltroDatasProducao({ status, de: deInicial, ate: ateInicial }: { status: "INICIADA" | "CONCLUIDA"; de: string; ate: string }) {
  const router = useRouter();
  const [de, setDe] = useState(deInicial);
  const [ate, setAte] = useState(ateInicial);
  const [carregando, iniciar] = useTransition();
  const espera = useRef<ReturnType<typeof setTimeout>>();

  // Sincroniza quando a URL muda por fora (abas, Limpar, voltar do navegador).
  useEffect(() => {
    setDe(deInicial);
    setAte(ateInicial);
  }, [deInicial, ateInicial]);

  useEffect(() => () => clearTimeout(espera.current), []);

  const urlDe = (d: string, a: string) => {
    const p = new URLSearchParams();
    if (status === "CONCLUIDA") {
      p.set("status", status);
      p.set("de", d);
      p.set("ate", a);
    } else {
      if (d) p.set("de", d);
      if (a) p.set("ate", a);
    }
    const q = p.toString();
    return q ? `/producao?${q}` : "/producao";
  };

  const aplicar = (d: string, a: string) => {
    clearTimeout(espera.current);
    espera.current = setTimeout(() => {
      // Data incompleta/inválida (ex.: ano ainda sendo digitado) não filtra.
      const ok = (v: string) => v === "" || (/^\d{4}-\d{2}-\d{2}$/.test(v) && v >= "1900");
      if (!ok(d) || !ok(a)) return;
      iniciar(() => router.replace(urlDe(d, a), { scroll: false }));
    }, 400);
  };

  const limpar = () => {
    clearTimeout(espera.current);
    setDe("");
    setAte("");
    iniciar(() => router.replace(urlDe("", ""), { scroll: false }));
  };

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div>
        <label className="label" htmlFor="f-de">Data início</label>
        <input
          id="f-de"
          type="date"
          className="input"
          value={de}
          max={ate || undefined}
          onChange={(e) => {
            setDe(e.target.value);
            aplicar(e.target.value, ate);
          }}
        />
      </div>
      <div>
        <label className="label" htmlFor="f-ate">Data fim</label>
        <input
          id="f-ate"
          type="date"
          className="input"
          value={ate}
          min={de || undefined}
          onChange={(e) => {
            setAte(e.target.value);
            aplicar(de, e.target.value);
          }}
        />
      </div>
      {(de || ate) && (
        <button type="button" className="btn" onClick={limpar} disabled={carregando}>
          Limpar
        </button>
      )}
      {carregando && (
        <svg className="mb-2.5 h-4 w-4 animate-spin text-brand-700" viewBox="0 0 24 24" fill="none" role="status" aria-label="Atualizando…">
          <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" className="opacity-25" />
          <path d="M4 12a8 8 0 0 1 8-8" stroke="currentColor" strokeWidth="4" strokeLinecap="round" className="opacity-90" />
        </svg>
      )}
    </div>
  );
}
