"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { itensDoMenu, type ItemMenu } from "@/lib/menu";
import { alternarFavoritoMenu } from "@/app/actions";
import { IconeEstrela, IconeMenu, IconeRejeitar, IconeSetaDireita } from "@/components/Icones";
import { toast } from "@/components/Toast";

/** Chave do grupo "Favoritos" na lista de menus expandidos. */
const FAVORITOS = "FAV";

const ativo = (pathname: string, href?: string) => !!href && (pathname === href || pathname.startsWith(href + "/"));
const contemAtivo = (pathname: string, i: ItemMenu): boolean => ativo(pathname, i.href) || !!i.filhos?.some((f) => contemAtivo(pathname, f));

/**
 * Botão ☰ do topo + campo de código da rotina.
 * O painel lateral mostra no topo "Favoritos" (rotinas marcadas com a estrela, gravadas em User.menuFavoritos)
 * e abaixo os módulos (menus numerados e submenus expansíveis).
 */
export function MenuHamburguer({ itens, favoritosIniciais }: { itens: ItemMenu[]; favoritosIniciais: string[] }) {
  const pathname = usePathname();
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  // Menus com submenu expandidos (inclui FAVORITOS).
  const [expandidos, setExpandidos] = useState<string[]>([]);
  const [codigo, setCodigo] = useState("");
  const [favoritos, setFavoritos] = useState(favoritosIniciais);
  const [, startTransition] = useTransition();

  // Mantém em dia se o servidor mandar outra lista (ex.: favoritou em outra aba).
  useEffect(() => setFavoritos(favoritosIniciais), [favoritosIniciais]);

  const planos = itensDoMenu(itens);
  // Favoritos na ordem em que foram marcados; códigos sem acesso (ou removidos do menu) não aparecem.
  const itensFavoritos = favoritos.map((c) => planos.find((i) => i.codigo === c && i.href)).filter((i): i is ItemMenu => !!i);

  /** Abre o painel com Favoritos e o menu da página atual expandidos (ou só o menu `expandir`, vindo do campo de código). */
  const abrir = (expandir?: string) => {
    setExpandidos(
      expandir ? [expandir] : [FAVORITOS, ...itens.filter((i) => i.filhos && contemAtivo(pathname, i)).map((i) => i.codigo)],
    );
    setAberto(true);
  };

  // Fecha ao navegar.
  useEffect(() => setAberto(false), [pathname]);

  // Esc fecha; trava a rolagem da página enquanto aberto.
  useEffect(() => {
    if (!aberto) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAberto(false);
    document.addEventListener("keydown", esc);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", esc);
      document.body.style.overflow = overflow;
    };
  }, [aberto]);

  /**
   * Campo de código: abre a rotina do código digitado (ex.: 12 → Cadastrar Fornecedores).
   * `itens` já vem filtrado pelo acesso do usuário, então código sem permissão é tratado como inexistente.
   */
  const irParaCodigo = (e: React.FormEvent) => {
    e.preventDefault();
    const c = codigo.trim();
    if (!c) return;
    const item = planos.find((i) => i.codigo === c);
    if (!item) {
      toast("erro", `Rotina ${c} não encontrada ou sem permissão de acesso.`);
      return;
    }
    setCodigo("");
    if (item.href) router.push(item.href);
    else abrir(item.codigo); // menu com submenus: mostra as opções dele
  };

  const alternar = (chave: string) => setExpandidos((l) => (l.includes(chave) ? l.filter((c) => c !== chave) : [...l, chave]));

  /** Estrela: atualiza na hora e grava no servidor; se falhar, volta como estava. */
  const favoritar = (c: string) => {
    const antes = favoritos;
    setFavoritos(antes.includes(c) ? antes.filter((f) => f !== c) : [...antes, c]);
    startTransition(async () => {
      const r = await alternarFavoritoMenu(c);
      if (r.ok) setFavoritos(r.favoritos);
      else {
        setFavoritos(antes);
        toast("erro", r.erro);
      }
    });
  };

  const rotulo = (i: ItemMenu) => (
    <>
      <span className="w-7 shrink-0 font-mono text-xs text-muted">{i.codigo}</span>
      <span className="flex-1 text-left">{i.label}</span>
    </>
  );

  /** Linha de uma rotina (abre uma página), com a estrela de favoritar à direita. */
  const rotina = (i: ItemMenu, chave: string, sub: boolean) => {
    const atual = ativo(pathname, i.href);
    const fav = favoritos.includes(i.codigo);
    return (
      <li key={chave} className={`flex items-center hover:bg-paper ${atual ? "bg-brand-50" : ""}`}>
        <Link
          href={i.href!}
          aria-current={atual ? "page" : undefined}
          className={`flex flex-1 items-center gap-2 py-2 pl-4 ${sub ? "" : "py-2.5 font-medium"} ${atual ? "font-medium text-brand-700" : "text-ink"}`}
        >
          {rotulo(i)}
        </Link>
        <button
          type="button"
          onClick={() => favoritar(i.codigo)}
          aria-pressed={fav}
          aria-label={fav ? `Remover ${i.label} dos favoritos` : `Adicionar ${i.label} aos favoritos`}
          title={fav ? "Remover dos favoritos" : "Adicionar aos favoritos"}
          className={`mr-2 rounded p-1.5 hover:bg-amber-50 ${fav ? "text-amber-500" : "text-gray-300 hover:text-amber-400"}`}
        >
          <IconeEstrela className="h-4 w-4" cheia={fav} />
        </button>
      </li>
    );
  };

  /** Cabeçalho expansível de um grupo (Favoritos ou menu com submenus). */
  const grupo = (chave: string, conteudo: React.ReactNode, destaque: boolean) => {
    const exp = expandidos.includes(chave);
    return (
      <button
        type="button"
        onClick={() => alternar(chave)}
        aria-expanded={exp}
        className={`flex w-full items-center gap-2 px-4 py-2.5 font-medium hover:bg-paper ${destaque ? "text-brand-700" : "text-ink"}`}
      >
        {conteudo}
        <IconeSetaDireita className={`h-4 w-4 text-muted transition-transform ${exp ? "rotate-90" : ""}`} />
      </button>
    );
  };

  return (
    <>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => abrir()}
          aria-label="Abrir menu de módulos"
          aria-expanded={aberto}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-white hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
        >
          <IconeMenu className="h-6 w-6" />
        </button>
        <form onSubmit={irParaCodigo}>
          <input
            value={codigo}
            onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 4))}
            inputMode="numeric"
            placeholder="Cód."
            aria-label="Código da rotina (Enter para abrir)"
            title="Digite o código da rotina e tecle Enter (ex.: 12 = Cadastrar Fornecedores)"
            className="h-9 w-16 rounded-md border border-white/40 bg-white/15 px-2 text-center font-mono text-sm text-white placeholder:text-white/70 focus:bg-white focus:text-ink focus:outline-none focus:placeholder:text-muted"
          />
        </form>
      </div>

      {aberto && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Menu de módulos">
          <div className="absolute inset-0 bg-black/40" onClick={() => setAberto(false)} />
          <nav className="absolute inset-y-0 left-0 flex w-80 max-w-[85vw] flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between bg-gradient-to-r from-blue-900 to-blue-500 px-4 py-3 text-white">
              <span className="font-semibold">Módulos</span>
              <button type="button" onClick={() => setAberto(false)} aria-label="Fechar menu" className="rounded p-1 hover:bg-white/15">
                <IconeRejeitar className="h-5 w-5" />
              </button>
            </div>

            <ul className="flex-1 overflow-y-auto py-2 text-sm">
              {/* Favoritos: sempre no topo. */}
              <li className="border-b border-line pb-1 mb-1">
                {grupo(
                  FAVORITOS,
                  <>
                    <span className="flex w-7 shrink-0 text-amber-500">
                      <IconeEstrela className="h-4 w-4" cheia />
                    </span>
                    <span className="flex-1 text-left">
                      Favoritos {itensFavoritos.length > 0 && <span className="text-xs font-normal text-muted">({itensFavoritos.length})</span>}
                    </span>
                  </>,
                  false,
                )}
                {expandidos.includes(FAVORITOS) &&
                  (itensFavoritos.length ? (
                    <ul className="mb-1 ml-6 border-l-2 border-amber-200">{itensFavoritos.map((f) => rotina(f, `fav-${f.codigo}`, true))}</ul>
                  ) : (
                    <p className="mb-2 ml-6 border-l-2 border-amber-200 px-4 py-2 text-xs text-muted">
                      Clique na estrela ao lado de uma rotina para adicioná-la aqui.
                    </p>
                  ))}
              </li>

              {itens.map((i) =>
                i.filhos ? (
                  <li key={i.codigo}>
                    {grupo(i.codigo, rotulo(i), contemAtivo(pathname, i))}
                    {expandidos.includes(i.codigo) && (
                      <ul className="mb-1 ml-6 border-l-2 border-line">{i.filhos.map((f) => rotina(f, f.codigo, true))}</ul>
                    )}
                  </li>
                ) : (
                  rotina(i, i.codigo, false)
                ),
              )}
            </ul>
          </nav>
        </div>
      )}
    </>
  );
}
