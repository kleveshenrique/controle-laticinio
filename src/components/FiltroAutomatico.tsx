"use client";

import { useEffect, useRef, useTransition, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";

/**
 * Formulário de filtros (GET) que atualiza a lista sozinho quando qualquer campo muda.
 * Espera um instante antes de aplicar, para não recarregar a cada dígito digitado numa data.
 */
export function FiltroAutomatico({ children, className, atraso = 500 }: { children: ReactNode; className?: string; atraso?: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const [pendente, iniciar] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => () => clearTimeout(timer.current), []);

  const aplicar = (form: HTMLFormElement) => {
    clearTimeout(timer.current);
    const params = new URLSearchParams();
    new FormData(form).forEach((v, k) => params.append(k, String(v)));
    iniciar(() => router.replace(`${pathname}?${params}`, { scroll: false }));
  };

  return (
    <form
      className={className}
      aria-busy={pendente}
      onChange={(e) => {
        const form = e.currentTarget;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => aplicar(form), atraso);
      }}
      onSubmit={(e) => {
        e.preventDefault();
        aplicar(e.currentTarget);
      }}
    >
      {children}
      {pendente && <span className="text-sm text-muted">Atualizando…</span>}
    </form>
  );
}
