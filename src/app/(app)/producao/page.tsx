import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { exigirTela, requireUser } from "@/lib/auth";
import { podeExcluirProducaoConcluida, podeReabrirProducao } from "@/lib/telas";
import { brl, custoBR, custoCampo, dateBR, todayISO } from "@/lib/format";
import { SubmitButton } from "@/components/SubmitButton";
import { NovaOrdemProducao } from "@/components/NovaOrdemProducao";
import { ConcluirOrdemProducao } from "@/components/ConcluirOrdemProducao";
import { LinhaOrdemProducao } from "@/components/LinhaOrdemProducao";
import { ExcluirOrdemProducao } from "@/components/ExcluirOrdemProducao";
import { FiltroDatasProducao } from "@/components/FiltroDatasProducao";
import { ReabrirOrdemProducao } from "@/components/ReabrirOrdemProducao";
import { excluirOrdemProducao } from "@/app/producao-actions";

/** Quantidade para exibição: "1.234,5". */
const qtdBR = (v: unknown) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
/** Quantidade para campo editável, sem separador de milhar: "1234,5". */
const qtdCampo = (v: unknown) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 3, useGrouping: false });

/** Custo de um insumo da ordem (qtd × custo unitário, em centavos arredondados); null = sem custo. */
const custoItem = (i: { quantity: unknown; unitCost: unknown }) =>
  i.unitCost == null ? null : Math.round(Number(i.quantity) * Number(i.unitCost) * 100) / 100;
/** Custo total de insumos da ordem. */
const custoOrdem = (items: { quantity: unknown; unitCost: unknown }[]) => items.reduce((s, i) => s + (custoItem(i) ?? 0), 0);
/** Valor de um derivado da ordem (qtd × valor unitário); null = sem valor. */
const valorDerivado = (d: { quantity: unknown; unitValue: unknown }) =>
  d.unitValue == null ? null : Math.round(Number(d.quantity) * Number(d.unitValue) * 100) / 100;
/** Valor total dos derivados da ordem (abate o custo de insumos). */
const valorDerivados = (ds: { quantity: unknown; unitValue: unknown }[]) => ds.reduce((s, d) => s + (valorDerivado(d) ?? 0), 0);

type SP = { status?: string; editar?: string; nova?: string; de?: string; ate?: string; erro?: string; ok?: string };

const STATUS_PRODUCAO = {
  INICIADA: { label: "Iniciada", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  CONCLUIDA: { label: "Concluída", cls: "bg-brand-50 text-brand-700 border-brand-600/30" },
} as const;


export default async function Producao({ searchParams: sp }: { searchParams: SP }) {
  const user = await requireUser();
  exigirTela(user, "PRODUCAO");
  const reabrir = podeReabrirProducao(user);
  const excluirConcluida = podeExcluirProducaoConcluida(user);
  // Botões de atualizar custo dos insumos pelo cadastro: só ADMIN.
  const admin = user.permissions.includes("ADMIN");

  // Sem "Todas": padrão é Iniciadas.
  const status = sp.status === "CONCLUIDA" ? "CONCLUIDA" : "INICIADA";
  // Filtro por data da produção (início e fim, inclusive).
  // Padrão: Concluídas abre no dia de hoje; Iniciadas abre sem datas. Com ?de=&ate= vazios (botão Limpar / filtro em branco) mostra todas.
  const hoje = todayISO();
  const dataOk = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
  const semFiltroNaUrl = sp.de === undefined && sp.ate === undefined;
  const de = status === "CONCLUIDA" && semFiltroNaUrl ? hoje : dataOk(sp.de);
  const ate = status === "CONCLUIDA" && semFiltroNaUrl ? hoje : dataOk(sp.ate);
  const filtroData = (d: string, a: string): Prisma.ProductionOrderWhereInput =>
    d || a ? { date: { ...(d ? { gte: new Date(d + "T00:00:00.000Z") } : {}), ...(a ? { lte: new Date(a + "T00:00:00.000Z") } : {}) } } : {};
  const porData = filtroData(de, ate);
  const where: Prisma.ProductionOrderWhereInput = { status, ...porData };

  const [ordens, produtos, nIniciadas, nConcluidas, ultima, insumosAtivos] = await Promise.all([
    prisma.productionOrder.findMany({
      where,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 200,
      include: {
        product: true,
        createdBy: { select: { name: true } },
        items: { include: { input: { select: { id: true, name: true, unit: true, cost: true } } }, orderBy: { input: { name: "asc" } } },
        derivatives: { include: { product: { select: { id: true, name: true, unit: true } } }, orderBy: { product: { name: "asc" } } },
      },
    }),
    prisma.product.findMany({
      where: { kind: "ACABADO", active: true },
      orderBy: { name: "asc" },
      include: {
        inputs: { where: { input: { active: true } }, include: { input: true }, orderBy: { input: { name: "asc" } } },
        derivatives: { where: { derivative: { active: true } }, include: { derivative: true }, orderBy: { derivative: { name: "asc" } } },
      },
    }),
    // Contagem das abas: a aba atual usa o filtro da tela; a outra, o padrão dela (Iniciadas sem datas, Concluídas hoje).
    prisma.productionOrder.count({ where: { status: "INICIADA", ...(status === "INICIADA" ? porData : {}) } }),
    prisma.productionOrder.count({ where: { status: "CONCLUIDA", ...(status === "CONCLUIDA" ? porData : filtroData(hoje, hoje)) } }),
    prisma.productionOrder.findFirst({ orderBy: { createdAt: "desc" }, select: { id: true, number: true } }),
    prisma.product.findMany({ where: { kind: "INSUMO", active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, unit: true, cost: true } }),
  ]);
  // Produtos derivados ativos (busca do "+ Derivados" no formulário da ordem).
  const derivadosAtivos = await prisma.product.findMany({
    where: { kind: "PRODUTO", active: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, unit: true, cost: true },
  });

  /**
   * Resumo das concluídas (aba Concluídas, respeitando o filtro de datas, sem o limite de 200 da lista):
   * produção total (kg e peças), custo total de insumos, valor dos derivados e custo médio por kg.
   * Custo médio = Σ (custo de insumos − derivados) ÷ Σ kg só das ordens com kg > 0 e algum insumo com custo (mesma regra de /producao/produtos).
   */
  const resumo =
    status === "CONCLUIDA"
      ? (
          await prisma.productionOrder.findMany({
            where,
            select: {
              producedKg: true,
              producedPieces: true,
              items: { select: { quantity: true, unitCost: true } },
              derivatives: { select: { quantity: true, unitValue: true } },
            },
          })
        ).reduce(
          (r, o) => {
            const kg = Number(o.producedKg ?? 0);
            const custo = custoOrdem(o.items);
            const deriv = valorDerivados(o.derivatives);
            const temCusto = o.items.some((i) => i.unitCost != null);
            r.ordens += 1;
            r.kg += kg;
            r.pecas += o.producedPieces ?? 0;
            r.custo += custo;
            r.derivados += deriv;
            if (temCusto && kg > 0) {
              r.custoBase += custo - deriv;
              r.kgBase += kg;
            }
            return r;
          },
          { ordens: 0, kg: 0, pecas: 0, custo: 0, derivados: 0, custoBase: 0, kgBase: 0 },
        )
      : null;

  // Ordem em edição (?editar=id): só ordens iniciadas podem ser alteradas.
  const edicao = sp.editar
    ? await prisma.productionOrder.findFirst({
        where: { id: sp.editar, status: "INICIADA" },
        include: {
          product: true,
          items: { include: { input: true }, orderBy: { input: { name: "asc" } } },
          derivatives: { include: { product: true }, orderBy: { product: { name: "asc" } } },
        },
      })
    : null;

  const mostrarForm = !!edicao || sp.nova === "1";
  /** Link para /producao mantendo os filtros (status e datas). */
  const linkProducao = (extra: Record<string, string> = {}, st: string = status) => {
    // Em Concluídas as datas vão sempre na URL (mesmo vazias = todas); sem elas a aba voltaria para hoje.
    const datas = st === "CONCLUIDA" ? { de, ate } : { ...(de ? { de } : {}), ...(ate ? { ate } : {}) };
    const q = new URLSearchParams({ ...(st === "CONCLUIDA" ? { status: st } : {}), ...datas, ...extra }).toString();
    return q ? `/producao?${q}` : "/producao";
  };

  // Sugere o próximo número quando o último é numérico.
  const sugestao = !ultima ? "1" : /^\d+$/.test(ultima.number) ? String(Number(ultima.number) + 1).padStart(ultima.number.length, "0") : "";
  // As abas não levam as datas: cada uma abre no seu padrão.
  const abas: [string, string, number, string][] = [
    ["INICIADA", "Iniciadas", nIniciadas, "/producao"],
    ["CONCLUIDA", "Concluídas", nConcluidas, "/producao?status=CONCLUIDA"],
  ];

  return (
    <div className="space-y-4">
      <h1 className="text-center text-2xl font-bold tracking-wide text-brand-700">Produção<span className="mx-auto mt-1 block h-1 w-16 rounded-full bg-brand-600" aria-hidden="true" /></h1>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {abas.map(([s, label, total, href]) => (
            <Link key={label} href={href} className={`btn ${s === status ? "btn-primary" : ""}`}>
              {label} ({total})
            </Link>
          ))}
        </div>

        {/* Filtro por data da produção: atualiza a lista sozinho ao alterar as datas. */}
        <FiltroDatasProducao status={status} de={de} ate={ate} />

        <div className="ml-auto flex gap-2">
          <Link href={linkProducao({ nova: "1" })} className="btn btn-primary">+ Nova ordem</Link>
          <Link href="/producao/produtos" className="btn btn-primary">+ Produtos e insumos</Link>
        </div>
      </div>

      {/* Formulário oculto: aparece ao clicar em "+ Nova ordem" (?nova=1) ou em "Editar" (?editar=id). */}
      {!mostrarForm ? null : produtos.length === 0 && !edicao ? (
        <div className="card p-4 text-sm text-muted">
          Cadastre primeiro os produtos acabados e seus insumos em{" "}
          <Link href="/producao/produtos" className="text-brand-700 underline">Produtos e insumos</Link>.
        </div>
      ) : (
        <NovaOrdemProducao
          // Muda a cada ordem criada ou ao entrar/sair da edição: recria o formulário com os campos certos.
          key={edicao ? `editar-${edicao.id}` : ultima?.id ?? "nova"}
          hoje={todayISO()}
          sugestaoNumero={sugestao}
          fecharHref={linkProducao()}
          insumos={insumosAtivos.map((i) => ({ id: i.id, name: i.name, unit: i.unit, custo: custoCampo(i.cost) }))}
          derivados={derivadosAtivos.map((d) => ({ id: d.id, name: d.name, unit: d.unit, custo: custoCampo(d.cost) }))}
          ordem={
            edicao ? {
              id: edicao.id,
              number: edicao.number,
              productId: edicao.productId,
              productName: edicao.product.name,
              date: edicao.date.toISOString().slice(0, 10),
              notes: edicao.notes ?? "",
              itens: edicao.items.map((i) => ({
                id: i.input.id,
                name: i.input.name,
                unit: i.input.unit,
                // Sem separador de milhar: "1234,5" (1.234 seria lido como 1,234).
                qtd: Number(i.quantity).toLocaleString("pt-BR", { maximumFractionDigits: 3, useGrouping: false }),
                // Custo gravado na ordem; ordens antigas (sem custo) sugerem o custo atual do cadastro.
                custo: custoCampo(i.unitCost ?? i.input.cost),
              })),
              derivados: edicao.derivatives.map((d) => ({
                id: d.product.id,
                name: d.product.name,
                unit: d.product.unit,
                qtd: qtdCampo(d.quantity),
                custo: custoCampo(d.unitValue),
              })),
            } : undefined
          }
          produtos={produtos.map((p) => ({
            id: p.id,
            name: p.name,
            insumos: p.inputs.map((i) => ({ id: i.input.id, name: i.input.name, unit: i.input.unit, custo: custoCampo(i.input.cost) })),
            derivados: p.derivatives.map((d) => ({ id: d.derivative.id, name: d.derivative.name, unit: d.derivative.unit, custo: custoCampo(d.derivative.cost) })),
          }))}
        />
      )}

      {resumo && resumo.ordens > 0 && (
        <section className="grid gap-3 sm:grid-cols-3" aria-label="Resumo das ordens concluídas">
          <div className="card p-4">
            <p className="text-xs font-medium text-muted">Produção</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">{qtdBR(resumo.kg)} kg</p>
            <p className="text-xs text-muted">
              {resumo.pecas.toLocaleString("pt-BR")} {resumo.pecas === 1 ? "peça" : "peças"} · {resumo.ordens} {resumo.ordens === 1 ? "ordem" : "ordens"}
            </p>
          </div>
          <div className="card p-4">
            <p className="text-xs font-medium text-muted">Insumos</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">{brl(resumo.custo)}</p>
            <p className="text-xs text-muted">
              custo total de insumos
              {resumo.derivados > 0 && <> · derivados − {brl(resumo.derivados)} · líquido {brl(resumo.custo - resumo.derivados)}</>}
            </p>
          </div>
          <div className="card border-brand-600/30 bg-brand-50 p-4">
            <p className="text-xs font-medium text-brand-700">Custo médio</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-brand-700">
              {resumo.kgBase > 0 ? <>{brl(resumo.custoBase / resumo.kgBase)}/kg</> : "—"}
            </p>
            <p className="text-xs text-muted" title="Só ordens com kg produzido e insumos com custo; custo líquido (insumos − derivados)">
              {resumo.kgBase > 0 ? <>{brl(resumo.custoBase)} ÷ {qtdBR(resumo.kgBase)} kg</> : "sem ordens com custo de insumos"}
            </p>
          </div>
        </section>
      )}

      <section className="card">
        {ordens.length === 0 ? (
          <p className="p-4 text-sm text-muted">Nenhuma ordem de produção.</p>
        ) : (
          <ul className="divide-y divide-line">
            {ordens.map((o) => {
              const st = STATUS_PRODUCAO[o.status];
              // Custo de cada insumo = quantidade × custo unitário gravado na ordem.
              const totalItem = custoItem;
              const custoInsumos = custoOrdem(o.items);
              const derivTotal = valorDerivados(o.derivatives);
              // Custo da produção = insumos − valor dos derivados.
              const custoTotal = custoInsumos - derivTotal;
              const temCusto = o.items.some((i) => i.unitCost != null);
              return (
                <LinhaOrdemProducao
                  key={o.id}
                  ordemId={o.id}
                  admin={admin}
                  editavel={o.status === "INICIADA"}
                  insumos={o.items.map((i) => {
                    const t = totalItem(i);
                    return {
                      id: i.id,
                      name: i.input.name,
                      unit: i.input.unit,
                      qtd: qtdBR(i.quantity),
                      qtdCampo: qtdCampo(i.quantity),
                      custo: i.unitCost == null ? "" : custoBR(i.unitCost),
                      total: t == null ? "" : brl(t),
                      custoCadastro: i.input.cost == null ? "" : custoBR(i.input.cost),
                      difere: i.input.cost != null && (i.unitCost == null || !i.unitCost.equals(i.input.cost)),
                    };
                  })}
                  custoTotal={temCusto ? brl(custoInsumos) : ""}
                  derivados={o.derivatives.map((d) => {
                    const t = valorDerivado(d);
                    return {
                      id: d.id,
                      name: d.product.name,
                      unit: d.product.unit,
                      qtd: qtdBR(d.quantity),
                      valor: d.unitValue == null ? "" : custoBR(d.unitValue),
                      total: t == null ? "" : brl(t),
                    };
                  })}
                  valorDerivados={derivTotal > 0 ? brl(derivTotal) : ""}
                  custoLiquido={temCusto && derivTotal > 0 ? brl(custoTotal) : ""}
                  estoqueLancado={o.status === "CONCLUIDA"}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <strong className="text-sm">Nº {o.number}</strong>
                    <span className="text-sm">{o.product.name}</span>
                    <span className="text-sm text-muted">{dateBR(o.date)}</span>
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${st.cls}`}>{st.label}</span>
                    {/* Etiquetas separadas: Produção (kg · peças), Insumos (custo total) e, na concluída, Custo médio/kg. */}
                    {(o.producedKg != null || o.producedPieces != null) && (
                      <span className="rounded-full border border-line bg-white px-2.5 py-0.5 text-xs font-medium" title="Produção informada na conclusão">
                        <span className="text-muted">Produção:</span>{" "}
                        {o.producedKg != null && <>{qtdBR(o.producedKg)} kg</>}
                        {o.producedKg != null && o.producedPieces != null && " · "}
                        {o.producedPieces != null && <>{o.producedPieces.toLocaleString("pt-BR")} {o.producedPieces === 1 ? "peça" : "peças"}</>}
                      </span>
                    )}
                    {temCusto && (
                      <span className="rounded-full border border-line bg-white px-2.5 py-0.5 text-xs font-medium" title="Custo total de insumos da ordem">
                        <span className="text-muted">Insumos:</span> {brl(custoInsumos)}
                      </span>
                    )}
                    {o.derivatives.length > 0 && (
                      <span
                        className="rounded-full border border-line bg-white px-2.5 py-0.5 text-xs font-medium"
                        title={o.derivatives.map((d) => `${d.product.name}: ${qtdBR(d.quantity)} ${d.product.unit}`).join(" · ")}
                      >
                        <span className="text-muted">Derivados:</span> {derivTotal > 0 ? <>− {brl(derivTotal)}</> : `${o.derivatives.length} item(ns)`}
                      </span>
                    )}
                    {o.status === "CONCLUIDA" && temCusto && o.producedKg != null && Number(o.producedKg) > 0 && (
                      <span
                        className="rounded-full border border-brand-600/30 bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-700"
                        title={`Custo de insumos − derivados ÷ kg produzido: ${brl(custoTotal)} / ${qtdBR(o.producedKg)} kg`}
                      >
                        <span className="opacity-75">Custo médio:</span> {brl(custoTotal / Number(o.producedKg))}/kg
                      </span>
                    )}
                    <span className="text-xs text-muted">por {o.createdBy.name}</span>
                    <div className="ml-auto flex gap-2">
                      {o.status === "INICIADA" && (
                        <Link href={linkProducao({ editar: o.id })} className="btn">
                          Editar
                        </Link>
                      )}
                      {o.status === "INICIADA" && (
                        <ConcluirOrdemProducao
                          id={o.id}
                          numero={o.number}
                          kgAnterior={o.producedKg != null ? qtdCampo(o.producedKg) : undefined}
                          pecasAnterior={o.producedPieces != null ? String(o.producedPieces) : undefined}
                        />
                      )}
                      {o.status === "CONCLUIDA" && reabrir && (
                        <ReabrirOrdemProducao
                          id={o.id}
                          numero={o.number}
                          produto={o.product.name}
                          producao={[
                            o.producedKg != null ? `${qtdBR(o.producedKg)} kg` : "",
                            o.producedPieces != null ? `${o.producedPieces.toLocaleString("pt-BR")} ${o.producedPieces === 1 ? "peça" : "peças"}` : "",
                          ].filter(Boolean).join(" · ")}
                        />
                      )}
                      {o.status === "CONCLUIDA" && excluirConcluida && (
                        <ExcluirOrdemProducao id={o.id} numero={o.number} produto={o.product.name} />
                      )}
                      {o.status === "INICIADA" && (
                        <form action={excluirOrdemProducao}>
                          <input type="hidden" name="id" value={o.id} />
                          <SubmitButton className="btn btn-danger" pendingText="Excluindo…">Excluir</SubmitButton>
                        </form>
                      )}
                    </div>
                  </div>
                  {o.notes && <p className="text-xs text-muted">{o.notes}</p>}
                </LinhaOrdemProducao>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
