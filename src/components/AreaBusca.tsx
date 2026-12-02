"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Minúsculas e sem acento, para comparar "Laticínio" com "laticinio". */
const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Campo de busca acima das listas: filtra na hora (enquanto digita) os itens marcados com `data-busca`
 * dentro da área (linhas de contas, ordens de compra, orçamentos...). Todas as palavras digitadas precisam aparecer
 * no item (fornecedor, descrição, número, valor, observações...).
 */
export function AreaBusca({ children, placeholder = "Buscar…", aoLado }: { children: ReactNode; placeholder?: string; /** Botões na mesma linha, depois do campo (ex.: filtros). */ aoLado?: ReactNode }) {
  const [termo, setTermo] = useState("");
  const [vazio, setVazio] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const termoRef = useRef("");

  const aplicar = () => {
    const el = area.current;
    if (!el) return;
    const palavras = normalizar(termoRef.current).split(/\s+/).filter(Boolean);
    const itens = Array.from(el.querySelectorAll<HTMLElement>("[data-busca]"));
    let visiveis = 0;
    for (const item of itens) {
      const texto = normalizar(item.textContent ?? "");
      const mostra = palavras.every((p) => texto.includes(p));
      if (item.hidden === mostra) item.hidden = !mostra;
      if (mostra) visiveis++;
    }
    setVazio(palavras.length > 0 && visiveis === 0 && itens.length > 0);
  };

  // Reaplica quando a lista muda (ex.: depois de aprovar, pagar ou salvar algo, a tela é atualizada).
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const obs = new MutationObserver(() => termoRef.current && aplicar());
    obs.observe(el, { childList: true, subtree: true });
    return () => obs.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
      <div className="relative min-w-[14rem] flex-1">
        <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          type="search"
          value={termo}
          onChange={(e) => {
            setTermo(e.target.value);
            termoRef.current = e.target.value;
            aplicar();
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape" && termo) {
              e.preventDefault();
              setTermo("");
              termoRef.current = "";
              aplicar();
            }
          }}
          placeholder={placeholder}
          aria-label="Buscar nas listas"
          className="input pl-9"
        />
      </div>
      {aoLado}
      </div>
      {vazio && <p className="mb-4 text-sm text-muted">Nada encontrado para &quot;{termo}&quot;.</p>}
      <div ref={area}>{children}</div>
    </>
  );
}
