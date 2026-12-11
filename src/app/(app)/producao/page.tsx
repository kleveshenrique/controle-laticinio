import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { exigirTela, requireUser } from "@/lib/auth";
import { podeExcluirProducaoConcluida, podeReabrirProducao } from "@/lib/telas";
import { dateBR, todayISO } from "@/lib/format";
import { SubmitButton } from "@/components/SubmitButton";
import { NovaOrdemProducao } from "@/components/NovaOrdemProducao";
import { ConcluirOrdemProducao } from "@/components/ConcluirOrdemProducao";
import { LinhaOrdemProducao } from "@/components/LinhaOrdemProducao";
import { ExcluirOrdemProducao } from "@/components/ExcluirOrdemProducao";
import { alterarStatusProducao, excluirOrdemProducao } from "@/app/producao-actions";

/** Quantidade para exibição: "1.234,5". */
const qtdBR = (v: unknown) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
/** Quantidade para campo editável, sem separador de milhar: "1234,5". */
const qtdCampo = (v: unknown) => Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 3, useGrouping: false });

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

  // Sem "Todas": padrão é Iniciadas.
  const status = sp.status === "CONCLUIDA" ? "CONCLUIDA" : "INICIADA";
  // Filtro por data da produção (início e fim, inclusive).
  const dataOk = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
  const de = dataOk(sp.de);
  const ate = dataOk(sp.ate);
  const porData: Prisma.ProductionOrderWhereInput =
    de || ate ? { date: { ...(de ? { gte: new Date(de + "T00:00:00.000Z") } : {}), ...(ate ? { lte: new Date(ate + "T00:00:00.000Z") } : {}) } } : {};
  const where: Prisma.ProductionOrderWhereInput = { status, ...porData };

  const [ordens, produtos, contagem, ultima, insumosAtivos] = await Promise.all([
    prisma.productionOrder.findMany({
      where,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      take: 200,
      include: {
        product: true,
        createdBy: { select: { name: true } },
        items: { include: { input: { select: { id: true, name: true, unit: true } } }, orderBy: { input: { name: "asc" } } },
      },
    }),
    prisma.product.findMany({
      where: { kind: "ACABADO", active: true },
      orderBy: { name: "asc" },
      include: { inputs: { where: { input: { active: true } }, include: { input: true }, orderBy: { input: { name: "asc" } } } },
    }),
    prisma.productionOrder.groupBy({ by: ["status"], where: porData, _count: true }),
    prisma.productionOrder.findFirst({ orderBy: { createdAt: "desc" }, select: { id: true, number: true } }),
    prisma.product.findMany({ where: { kind: "INSUMO", active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, unit: true } }),
  ]);

  // Ordem em edição (?editar=id): só ordens iniciadas podem ser alteradas.
  const edicao = sp.editar
    ? await prisma.productionOrder.findFirst({
        where: { id: sp.editar, status: "INICIADA" },
        include: { product: true, items: { include: { input: true }, orderBy: { input: { name: "asc" } } } },
      })
    : null;

  const mostrarForm = !!edicao || sp.nova === "1";
  /** Link para /producao mantendo os filtros (status e datas). */
  const linkProducao = (extra: Record<string, string> = {}, st: string = status) => {
    const q = new URLSearchParams({ ...(st === "CONCLUIDA" ? { status: st } : {}), ...(de ? { de } : {}), ...(ate ? { ate } : {}), ...extra }).toString();
    return q ? `/producao?${q}` : "/producao";
  };

  // Sugere o próximo número quando o último é numérico.
  const sugestao = !ultima ? "1" : /^\d+$/.test(ultima.number) ? String(Number(ultima.number) + 1).padStart(ultima.number.length, "0") : "";
  const n = (s: string) => contagem.find((c) => c.status === s)?._count ?? 0;
  const abas: [string, string, number][] = [
    ["INICIADA", "Iniciadas", n("INICIADA")],
    ["CONCLUIDA", "Concluídas", n("CONCLUIDA")],
  ];

  return (
    <div className="space-y-4">
      <h1 className="text-center text-2xl font-bold tracking-wide text-brand-700">Produção<span className="mx-auto mt-1 block h-1 w-16 rounded-full bg-brand-600" aria-hidden="true" /></h1>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {abas.map(([s, label, total]) => (
            <Link key={label} href={linkProducao({}, s)} className={`btn ${s === status ? "btn-primary" : ""}`}>
              {label} ({total})
            </Link>
          ))}
        </div>

        {/* Filtro por data da produção (GET: mantém o status atual). */}
        <form method="get" action="/producao" className="flex flex-wrap items-end gap-2">
          {status === "CONCLUIDA" && <input type="hidden" name="status" value={status} />}
          <div>
            <label className="label" htmlFor="f-de">Data início</label>
            <input id="f-de" type="date" name="de" defaultValue={de} max={ate || undefined} className="input" />
          </div>
          <div>
            <label className="label" htmlFor="f-ate">Data fim</label>
            <input id="f-ate" type="date" name="ate" defaultValue={ate} min={de || undefined} className="input" />
          </div>
          <button type="submit" className="btn btn-primary">Filtrar</button>
          {(de || ate) && (
            <Link href={status === "CONCLUIDA" ? "/producao?status=CONCLUIDA" : "/producao"} className="btn">Limpar</Link>
          )}
        </form>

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
          insumos={insumosAtivos}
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
              })),
            } : undefined
          }
          produtos={produtos.map((p) => ({
            id: p.id,
            name: p.name,
            insumos: p.inputs.map((i) => ({ id: i.input.id, name: i.input.name, unit: i.input.unit })),
          }))}
        />
      )}

      <section className="card">
        {ordens.length === 0 ? (
          <p className="p-4 text-sm text-muted">Nenhuma ordem de produção.</p>
        ) : (
          <ul className="divide-y divide-line">
            {ordens.map((o) => {
              const st = STATUS_PRODUCAO[o.status];
              return (
                <LinhaOrdemProducao
                  key={o.id}
                  editavel={o.status === "INICIADA"}
                  insumos={o.items.map((i) => ({ id: i.id, name: i.input.name, unit: i.input.unit, qtd: qtdBR(i.quantity), qtdCampo: qtdCampo(i.quantity) }))}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <strong className="text-sm">Nº {o.number}</strong>
                    <span className="text-sm">{o.product.name}</span>
                    <span className="text-sm text-muted">{dateBR(o.date)}</span>
                    <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${st.cls}`}>{st.label}</span>
                    {(o.producedKg != null || o.producedPieces != null) && (
                      <span className="rounded-full border border-line bg-white px-2.5 py-0.5 text-xs font-medium">
                        {o.producedKg != null && <>{qtdBR(o.producedKg)} kg</>}
                        {o.producedKg != null && o.producedPieces != null && " · "}
                        {o.producedPieces != null && <>{o.producedPieces.toLocaleString("pt-BR")} {o.producedPieces === 1 ? "peça" : "peças"}</>}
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
                      <form action={alterarStatusProducao}>
                        <input type="hidden" name="id" value={o.id} />
                        <input type="hidden" name="status" value="INICIADA" />
                        <SubmitButton className="btn" pendingText="Salvando…">Reabrir</SubmitButton>
                      </form>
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
