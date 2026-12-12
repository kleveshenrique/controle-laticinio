import Link from "next/link";
import { prisma } from "@/lib/db";
import { exigirTela, requireUser } from "@/lib/auth";
import { ACOES_ROTINA, type AcaoRotina } from "@/lib/menu";
import { SubmitButton } from "@/components/SubmitButton";
import { ArvoreDireitos } from "@/components/ArvoreDireitos";
import { ExcluirPerfil } from "@/components/ExcluirPerfil";
import { salvarPerfil } from "@/app/actions";

/**
 * 16 — Cadastrar Perfil: perfis de acesso dos usuários, como árvore de menus e submenus (menu hambúrguer)
 * com Visualizar / Incluir / Alterar / Excluir por rotina. Só administrador (mesma regra da tela Usuários).
 */
export default async function Perfis({ searchParams }: { searchParams: { novo?: string } }) {
  const user = await requireUser();
  exigirTela(user, "USUARIOS");

  const perfis = await prisma.accessProfile.findMany({
    orderBy: { name: "asc" },
    include: { rights: true, users: { select: { name: true }, orderBy: { name: "asc" } } },
  });
  const direitosDe = (rights: ({ codigo: string } & Record<AcaoRotina, boolean>)[]) =>
    Object.fromEntries(rights.map((r) => [r.codigo, Object.fromEntries(ACOES_ROTINA.map((a) => [a.key, r[a.key]])) as Record<AcaoRotina, boolean>]));

  const campos = (p?: (typeof perfis)[number]) => (
    <div className="grid gap-3 sm:grid-cols-[16rem_1fr]">
      <div>
        <label className="label">Nome do perfil</label>
        <input name="name" className="input" defaultValue={p?.name} required minLength={2} maxLength={60} placeholder="Ex.: Vendedor, Produção, Financeiro" />
      </div>
      <div>
        <label className="label">Descrição (opcional)</label>
        <input name="description" className="input" defaultValue={p?.description ?? ""} maxLength={300} />
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold">
            <span className="mr-2 font-mono text-sm text-muted">16</span>Perfis de acesso
          </h1>
          <p className="text-sm text-muted">
            Direitos por rotina do menu ☰. Atribua o perfil ao usuário em <Link href="/usuarios" className="underline">Usuários</Link>.
            Rotinas ligadas a telas existentes (ex.: 12-Fornecedores) também exigem a tela liberada no cadastro do usuário.
          </p>
        </div>
        {!searchParams.novo && (
          <Link href="/perfis?novo=1" className="btn btn-primary">Novo perfil</Link>
        )}
      </div>

      {searchParams.novo && (
        // key muda a cada perfil criado: o formulário volta limpo.
        <form key={`novo-${perfis.length}`} action={salvarPerfil} className="card space-y-3 p-4">
          <h2 className="text-sm font-semibold">Novo perfil</h2>
          {campos()}
          <ArvoreDireitos inicial={{}} />
          <div className="flex gap-2">
            <SubmitButton pendingText="Salvando…">Criar perfil</SubmitButton>
            <Link href="/perfis" className="btn">Cancelar</Link>
          </div>
        </form>
      )}

      {perfis.length === 0 && !searchParams.novo && <p className="text-sm text-muted">Nenhum perfil cadastrado.</p>}

      <section className="space-y-3">
        {perfis.map((p) => (
          <details key={`${p.id}-${p.updatedAt.getTime()}`} className="card group">
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 p-3 hover:bg-paper">
              <span className="text-muted transition-transform group-open:rotate-90">▸</span>
              <span className="text-sm font-medium">{p.name}</span>
              {p.description && <span className="text-xs text-muted">{p.description}</span>}
              <span className="ml-auto text-xs text-muted">
                {p.rights.length} rotina(s) · {p.users.length} usuário(s)
              </span>
            </summary>
            <div className="space-y-3 border-t border-line p-3">
              {p.users.length > 0 && (
                <p className="text-xs text-muted">Usuários: {p.users.map((u) => u.name).join(", ")}</p>
              )}
              <form action={salvarPerfil} className="space-y-3">
                <input type="hidden" name="id" value={p.id} />
                {campos(p)}
                <ArvoreDireitos inicial={direitosDe(p.rights)} />
                <SubmitButton pendingText="Salvando…">Salvar</SubmitButton>
              </form>
              <div className="flex justify-end">
                <ExcluirPerfil id={p.id} nome={p.name} usuarios={p.users.length} />
              </div>
            </div>
          </details>
        ))}
      </section>
    </div>
  );
}
