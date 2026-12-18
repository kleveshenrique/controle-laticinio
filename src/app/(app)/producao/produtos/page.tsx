import Link from "next/link";
import { prisma } from "@/lib/db";
import { exigirRotina, exigirTela, requireUser } from "@/lib/auth";
import { podeRotina } from "@/lib/menu";
import { SubmitButton } from "@/components/SubmitButton";
import { salvarProduto } from "@/app/producao-actions";
import { InsumosProduto } from "@/components/InsumosProduto";
import { NovoProdutoModal } from "@/components/NovoProdutoModal";
import { CampoUnidade } from "@/components/CampoUnidade";
import { brl, custoBR, custoCampo } from "@/lib/format";
import { TabelaInsumos } from "@/components/TabelaInsumos";
import { ExcluirProduto } from "@/components/ExcluirProduto";

export default async function ProdutosProducao() {
  const user = await requireUser();
  exigirTela(user, "PRODUCAO");
  exigirRotina(user, "13");
  // Perfil de acesso (13-Cadastrar Produtos): sem Incluir some o "+ Produto"; sem Alterar somem os botões Salvar.
  const podeIncluir = podeRotina(user, "13", "incluir");
  const podeAlterar = podeRotina(user, "13", "alterar");
  // Excluir produto acabado ou insumo: só ADMIN.
  const admin = user.permissions.includes("ADMIN");

  const [produtos, unidadesDb, concluidas] = await Promise.all([
    prisma.product.findMany({ orderBy: { name: "asc" }, include: { inputs: true, derivatives: true, _count: { select: { productionOrders: true, consumptions: true, usedIn: true, derivedIn: true, derivedFrom: true } } } }),
    prisma.unit.findMany({ orderBy: { name: "asc" } }),
    // Ordens concluídas com produção informada: base do custo médio dos produtos acabados.
    prisma.productionOrder.findMany({
      where: { status: "CONCLUIDA", producedKg: { gt: 0 } },
      select: {
        productId: true,
        producedKg: true,
        items: { select: { quantity: true, unitCost: true } },
        derivatives: { select: { quantity: true, unitValue: true } },
      },
    }),
  ]);

  /**
   * Custo médio por kg do produto acabado = soma do custo líquido (insumos − valor dos derivados) ÷ soma dos kg produzidos
   * das ordens concluídas. Só entram ordens com pelo menos um insumo com custo.
   */
  const custoMedio = new Map<string, { custo: number; kg: number; ordens: number }>();
  for (const o of concluidas) {
    if (!o.items.some((i) => i.unitCost != null)) continue;
    const custo =
      o.items.reduce((s, i) => s + (i.unitCost == null ? 0 : Math.round(Number(i.quantity) * Number(i.unitCost) * 100) / 100), 0) -
      o.derivatives.reduce((s, d) => s + (d.unitValue == null ? 0 : Math.round(Number(d.quantity) * Number(d.unitValue) * 100) / 100), 0);
    const m = custoMedio.get(o.productId) ?? { custo: 0, kg: 0, ordens: 0 };
    m.custo += custo;
    m.kg += Number(o.producedKg);
    m.ordens += 1;
    custoMedio.set(o.productId, m);
  }
  /** Estoque para exibição: "1.234,5". */
  const estoqueBR = (v: unknown) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
  const unidades = unidadesDb.map((u) => ({ id: u.id, name: u.name, symbol: u.symbol }));
  const insumos = produtos.filter((p) => p.kind === "INSUMO");
  const acabados = produtos.filter((p) => p.kind === "ACABADO");
  // Produtos do tipo PRODUTO: podem ser adicionados como derivados de um produto acabado.
  const derivados = produtos.filter((p) => p.kind === "PRODUTO");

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
        <div className="flex justify-end">{podeIncluir && <NovoProdutoModal produtos={produtos.map((p) => ({ id: p.id, name: p.name, kind: p.kind, unit: p.unit, active: p.active, custo: custoCampo(p.cost) }))} unidades={unidades} />}</div>
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Produtos acabados e seus insumos</h2>
        {acabados.length === 0 && <p className="text-sm text-muted">Nenhum produto acabado cadastrado.</p>}
        {acabados.map((p) => {
          const m = custoMedio.get(p.id);
          return (
            // Recolhido: clicar no produto mostra os dados e a lista de insumos. key fixa mantém aberto depois de salvar.
            <details key={p.id} className="card group">
              <summary className="flex cursor-pointer list-none items-center gap-3 p-3 hover:bg-paper">
                <span className="text-muted transition-transform group-open:rotate-90">▸</span>
                <span className={`text-sm font-medium ${p.active ? "" : "text-muted line-through"}`}>{p.name}</span>
                <span className="text-xs text-muted">({p.unit})</span>
                {m && (
                  <span
                    className="rounded-full border border-line bg-white px-2.5 py-0.5 text-xs font-medium"
                    title={`Custo de insumos − derivados ÷ produção informada em ${m.ordens} ordem(ns) concluída(s): ${brl(m.custo)} / ${m.kg.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} kg`}
                  >
                    Custo médio: {brl(m.custo / m.kg)}/kg
                    <span className="text-muted"> ({m.ordens} {m.ordens === 1 ? "ordem" : "ordens"})</span>
                  </span>
                )}
                <span
                  className={`rounded-full border border-line bg-white px-2.5 py-0.5 text-xs font-medium ${Number(p.stock) < 0 || p.stockPieces < 0 ? "text-red-700" : ""}`}
                  title="Entra ao concluir as ordens de produção (kg produzidos e nº de peças)"
                >
                  <span className="text-muted">Estoque:</span> {estoqueBR(p.stock)} kg · {p.stockPieces.toLocaleString("pt-BR")}{" "}
                  {Math.abs(p.stockPieces) === 1 ? "peça" : "peças"}
                </span>
                <span className="ml-auto text-xs text-muted">
                  {p.inputs.length} insumo(s){p.derivatives.length > 0 && <> · {p.derivatives.length} derivado(s)</>}
                </span>
              </summary>
              <form action={salvarProduto} className="space-y-3 border-t border-line p-3">
                <input type="hidden" name="kind" value="ACABADO" />
                <input type="hidden" name="temInsumos" value="1" />
                <div className="flex flex-wrap items-center gap-3">
                  {campos(p)}
                  <div className="ml-auto flex gap-2">
                    {admin && <ExcluirProduto id={p.id} nome={p.name} usos={p._count.productionOrders} />}
                    {podeAlterar && <SubmitButton className="btn btn-primary" pendingText="Salvando…">Salvar</SubmitButton>}
                  </div>
                </div>
                <div>
                  <div className="label">Insumos deste produto</div>
                  <InsumosProduto
                    todos={insumos.map((i) => ({ id: i.id, name: i.name, unit: i.unit, active: i.active }))}
                    iniciais={p.inputs.map((i) => i.inputId)}
                    derivados={derivados.map((d) => ({ id: d.id, name: d.name, unit: d.unit, active: d.active }))}
                    derivadosIniciais={p.derivatives.map((d) => d.derivativeId)}
                  />
                </div>
              </form>
            </details>
          );
        })}
      </section>

      {/* Todos os insumos com unidade e custo; duplo clique no custo altera direto na célula (exige Alterar na rotina 13). */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Insumos cadastrados ({insumos.length})</h2>
        <TabelaInsumos
          editavel={podeAlterar}
          admin={admin}
          insumos={insumos.map((i) => ({
            id: i.id,
            name: i.name,
            unit: i.unit,
            active: i.active,
            custo: i.cost == null ? "" : custoBR(i.cost),
            custoCampo: custoCampo(i.cost),
            usos: i._count.consumptions,
            produtos: i._count.usedIn,
            estoque: estoqueBR(i.stock),
          }))}
        />
      </section>

      {/* Produtos derivados (tipo PRODUTO): valor unitário abatido da produção (duplo clique altera) e estoque atual. */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Produtos derivados ({derivados.length})</h2>
        <TabelaInsumos
          derivados
          editavel={podeAlterar}
          admin={admin}
          insumos={derivados.map((d) => ({
            id: d.id,
            name: d.name,
            unit: d.unit,
            active: d.active,
            custo: d.cost == null ? "" : custoBR(d.cost),
            custoCampo: custoCampo(d.cost),
            usos: d._count.derivedIn,
            produtos: d._count.derivedFrom,
            estoque: estoqueBR(d.stock),
          }))}
        />
      </section>
    </div>
  );
}
