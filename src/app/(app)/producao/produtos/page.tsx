import Link from "next/link";
import { prisma } from "@/lib/db";
import { exigirRotina, exigirTela, requireUser } from "@/lib/auth";
import { podeRotina } from "@/lib/menu";
import { SubmitButton } from "@/components/SubmitButton";
import { salvarProduto } from "@/app/producao-actions";
import { InsumosProduto } from "@/components/InsumosProduto";
import { NovoProdutoModal } from "@/components/NovoProdutoModal";
import { CampoUnidade } from "@/components/CampoUnidade";

export default async function ProdutosProducao() {
  const user = await requireUser();
  exigirTela(user, "PRODUCAO");
  exigirRotina(user, "13");
  // Perfil de acesso (13-Cadastrar Produtos): sem Incluir some o "+ Produto"; sem Alterar somem os botões Salvar.
  const podeIncluir = podeRotina(user, "13", "incluir");
  const podeAlterar = podeRotina(user, "13", "alterar");

  const [produtos, unidadesDb] = await Promise.all([
    prisma.product.findMany({ orderBy: { name: "asc" }, include: { inputs: true } }),
    prisma.unit.findMany({ orderBy: { name: "asc" } }),
  ]);
  const unidades = unidadesDb.map((u) => ({ id: u.id, name: u.name, symbol: u.symbol }));
  const insumos = produtos.filter((p) => p.kind === "INSUMO");
  const acabados = produtos.filter((p) => p.kind === "ACABADO");

  const campos = (p?: (typeof produtos)[number]) => (
    <>
      {p && <input type="hidden" name="id" value={p.id} />}
      <input name="name" defaultValue={p?.name} className="input min-w-[12rem] flex-1 uppercase placeholder:normal-case" placeholder="Nome" required minLength={2} maxLength={80} aria-label="Nome" />
      <div className="w-56"><CampoUnidade unidades={unidades} defaultValue={p?.unit ?? ""} /></div>
      <label className="flex items-center gap-1.5 text-sm">
        <input type="checkbox" name="active" defaultChecked={p?.active ?? true} /> Ativo
      </label>
    </>
  );

  return (
    <div className="space-y-6">
      {/* Voltar à esquerda, título centralizado, + Produto à direita. */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <div><Link href="/producao" className="btn">Voltar para Produção</Link></div>
        <h1 className="text-center text-lg font-semibold">Produtos e insumos</h1>
        <div className="flex justify-end">{podeIncluir && <NovoProdutoModal produtos={produtos.map((p) => ({ id: p.id, name: p.name, kind: p.kind, unit: p.unit, active: p.active }))} unidades={unidades} />}</div>
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Produtos acabados e seus insumos</h2>
        {acabados.length === 0 && <p className="text-sm text-muted">Nenhum produto acabado cadastrado.</p>}
        {acabados.map((p) => {
          return (
            // Recolhido: clicar no produto mostra os dados e a lista de insumos. key fixa mantém aberto depois de salvar.
            <details key={p.id} className="card group">
              <summary className="flex cursor-pointer list-none items-center gap-3 p-3 hover:bg-paper">
                <span className="text-muted transition-transform group-open:rotate-90">▸</span>
                <span className={`text-sm font-medium ${p.active ? "" : "text-muted line-through"}`}>{p.name}</span>
                <span className="text-xs text-muted">({p.unit})</span>
                <span className="ml-auto text-xs text-muted">{p.inputs.length} insumo(s)</span>
              </summary>
              <form action={salvarProduto} className="space-y-3 border-t border-line p-3">
                <input type="hidden" name="kind" value="ACABADO" />
                <input type="hidden" name="temInsumos" value="1" />
                <div className="flex flex-wrap items-center gap-3">
                  {campos(p)}
                  {podeAlterar && <SubmitButton className="btn btn-primary ml-auto" pendingText="Salvando…">Salvar</SubmitButton>}
                </div>
                <div>
                  <div className="label">Insumos deste produto</div>
                  {insumos.length === 0 ? (
                    <p className="text-xs text-muted">Cadastre insumos para adicioná-los aqui.</p>
                  ) : (
                    <InsumosProduto
                      todos={insumos.map((i) => ({ id: i.id, name: i.name, unit: i.unit, active: i.active }))}
                      iniciais={p.inputs.map((i) => i.inputId)}
                    />
                  )}
                </div>
              </form>
            </details>
          );
        })}
      </section>
    </div>
  );
}
