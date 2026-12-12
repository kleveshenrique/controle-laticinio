import { podeVerTela, type TelaKey } from "./telas";

/**
 * Menu hambúrguer (módulos do sistema), numerado: 1-Cadastros → 11, 12...
 * `tela`: item ligado a uma tela já existente, mostrado só para quem tem acesso a ela (lib/telas.ts).
 * Itens sem `tela` são módulos ainda em desenvolvimento (página "Em desenvolvimento"), visíveis a todos.
 */
export type ItemMenu = { codigo: string; label: string; href?: string; tela?: TelaKey; filhos?: ItemMenu[] };

export const MENU: ItemMenu[] = [
  {
    codigo: "1",
    label: "Cadastros",
    filhos: [
      { codigo: "11", label: "Cadastrar Clientes", href: "/clientes" },
      { codigo: "12", label: "Cadastrar Fornecedores", href: "/fornecedores", tela: "FORNECEDORES" },
      { codigo: "13", label: "Cadastrar Produtos", href: "/producao/produtos", tela: "PRODUCAO" },
      { codigo: "14", label: "Cadastrar Rotas", href: "/rotas" },
      { codigo: "15", label: "Cadastrar Usuários", href: "/usuarios", tela: "USUARIOS" },
      { codigo: "16", label: "Cadastrar Perfil", href: "/perfis", tela: "USUARIOS" },
      { codigo: "17", label: "Cadastrar Veículos", href: "/veiculos" },
    ],
  },
  {
    codigo: "2",
    label: "Vendas",
    filhos: [
      { codigo: "21", label: "Faturamento", href: "/vendas/faturamento" },
      { codigo: "22", label: "Comissões", href: "/vendas/comissoes" },
    ],
  },
  { codigo: "3", label: "Logística", href: "/logistica" },
  { codigo: "4", label: "Frota", href: "/frota" },
  { codigo: "5", label: "Fiscal", href: "/fiscal" },
  { codigo: "6", label: "Relatórios", href: "/relatorios" },
];

/**
 * EM DESENVOLVIMENTO: o menu ☰ e o campo de código da rotina só aparecem para estes usuários (nome de login, sem
 * diferenciar maiúsculas). Para liberar para todos (validação/produção), deixe a lista vazia: [].
 */
export const MENU_LIBERADO_PARA: string[] = ["Kleves"];
export const menuLiberado = (u: { name: string }) =>
  MENU_LIBERADO_PARA.length === 0 || MENU_LIBERADO_PARA.some((n) => n.toLowerCase() === u.name.trim().toLowerCase());

/** Direitos de uma rotina no perfil de acesso (AccessProfileRight). */
export const ACOES_ROTINA = [
  { key: "visualizar", label: "Visualizar" },
  { key: "incluir", label: "Incluir" },
  { key: "alterar", label: "Alterar" },
  { key: "excluir", label: "Excluir" },
] as const;
export type AcaoRotina = (typeof ACOES_ROTINA)[number]["key"];
export type DireitoRotina = { codigo: string } & Record<AcaoRotina, boolean>;

type Usuario = { permissions: string[]; telas: string[]; profile?: { name: string; rights: DireitoRotina[] } | null };

/** Lista plana (menus e submenus), para achar um item pelo código. */
export const itensDoMenu = (l: ItemMenu[]): ItemMenu[] => l.flatMap((i) => [i, ...itensDoMenu(i.filhos ?? [])]);

/** Rotinas (itens que abrem uma página): são elas que recebem direitos no perfil. */
export const ROTINAS = itensDoMenu(MENU).filter((i) => i.href);
export const rotinaPorCodigo = (codigo: string) => ROTINAS.find((r) => r.codigo === codigo);

/**
 * O usuário pode executar `acao` na rotina `codigo`?
 * - Administrador: sempre.
 * - Rotina ligada a uma tela já existente (`tela`): exige também o acesso à tela (cadastro do usuário).
 * - Sem perfil: só as rotinas ligadas a telas existentes, com todos os direitos (comportamento anterior aos perfis).
 * - Com perfil: o direito marcado no perfil (Incluir/Alterar/Excluir só valem junto com Visualizar).
 */
export function podeRotina(u: Usuario, codigo: string, acao: AcaoRotina = "visualizar"): boolean {
  if (u.permissions.includes("ADMIN")) return true;
  const r = rotinaPorCodigo(codigo);
  if (!r) return false;
  if (r.tela && !podeVerTela(u, r.tela)) return false;
  if (!u.profile) return !!r.tela;
  const d = u.profile.rights.find((x) => x.codigo === codigo);
  return !!d && d.visualizar && d[acao];
}

/** Menu filtrado pelo acesso do usuário (Visualizar); menus que ficam sem nenhum submenu somem. */
export function menuDoUsuario(u: Usuario, itens: ItemMenu[] = MENU): ItemMenu[] {
  return itens.flatMap((i) => {
    if (!i.filhos) return podeRotina(u, i.codigo) ? [i] : [];
    const filhos = menuDoUsuario(u, i.filhos);
    return filhos.length ? [{ ...i, filhos }] : [];
  });
}
