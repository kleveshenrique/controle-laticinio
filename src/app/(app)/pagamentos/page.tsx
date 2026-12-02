import type { Prisma } from "@prisma/client";
import { Observacoes } from "@/components/Observacoes";
import { SeloParcelamento } from "@/components/SeloParcelamento";
import { codigosParcelamento, comNotasDaPrimeiraParcela, parcelasComBoletos } from "@/lib/parcelamento";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { can, exigirTela, requireUser } from "@/lib/auth";
import { brl, dateBR, dateTimeBR, formaPagamentoTexto, todayISO } from "@/lib/format";
import { Anexos } from "@/components/Anexos";
import { PagarConta } from "@/components/PagarConta";
import { GerenciarAnexos } from "@/components/GerenciarAnexos";
import { AdicionarObservacao } from "@/components/AdicionarObservacao";
import { AreaBusca } from "@/components/AreaBusca";
import { AbaAcao } from "@/components/AcoesContas";
import { EstornarPagamento } from "@/components/EstornarPagamento";
import { FiltroAutomatico } from "@/components/FiltroAutomatico";

type SP = { erro?: string; ok?: string; aba?: string; de?: string; ate?: string; periodo?: string };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Início do dia (00:00) no fuso do Maranhão, para filtrar a data/hora do pagamento. */
const inicioDoDia = (iso: string) => new Date(`${iso}T00:00:00-03:00`);

/**
 * Pagamentos: "A pagar" (contas aprovadas já enviadas para pagamento, com o botão "Pagar") e "Pagas".
 * Período: escolhe se filtra pelo vencimento ou pela data do pagamento (em "A pagar", sempre vencimento;
 * em "Pagas", o padrão é a data do pagamento).
 */
export default async function Pagamentos({ searchParams: sp }: { searchParams: SP }) {
  const user = await requireUser();
  if (!can(user, "PAGAR")) redirect("/contas?erro=" + encodeURIComponent("Você não tem permissão para pagar."));
  exigirTela(user, "PAGAMENTOS");

  const admin = can(user, "ADMIN");
  const estorna = can(user, "ESTORNAR");
  const pagas = sp.aba === "pagas";
  const hoje = todayISO();
  // Padrão de "A pagar" (sem período na URL): vencimento do dia 1º do mês atual até hoje.
  // "Limpar" manda o período vazio (de=&ate=) para ver tudo.
  const padrao = !pagas && sp.de === undefined && sp.ate === undefined;
  const de = padrao ? hoje.slice(0, 8) + "01" : sp.de && ISO.test(sp.de) ? sp.de : "";
  const ate = padrao ? hoje : sp.ate && ISO.test(sp.ate) ? sp.ate : "";

  const whereAPagar: Prisma.AccountWhereInput = { status: "APROVADA", sentToPaymentAt: { not: null } };
  const wherePagas: Prisma.AccountWhereInput = { status: "PAGA" };
  // Período por vencimento ou por data do pagamento (só nas pagas, onde é o padrão; em "A pagar" é sempre vencimento).
  const periodo = pagas && sp.periodo !== "vencimento" ? "pagamento" : "vencimento";
  if (de || ate) {
    if (periodo === "pagamento") {
      const ateFim = ate ? inicioDoDia(ate) : null;
      if (ateFim) ateFim.setUTCDate(ateFim.getUTCDate() + 1);
      wherePagas.paidAt = { ...(de ? { gte: inicioDoDia(de) } : {}), ...(ateFim ? { lt: ateFim } : {}) };
    } else {
      (pagas ? wherePagas : whereAPagar).dueDate = {
        ...(de ? { gte: new Date(de + "T00:00:00.000Z") } : {}),
        ...(ate ? { lte: new Date(ate + "T00:00:00.000Z") } : {}),
      };
    }
  }

  const incluir = {
    supplier: true,
    paymentMethod: { select: { name: true } },
    createdBy: { select: { name: true } },
    reviewedBy: true,
    paidBy: true,
    cashRegister: true,
    extraNotes: { orderBy: { createdAt: "desc" }, include: { user: { select: { name: true } } } },
    edits: { orderBy: { createdAt: "desc" }, include: { user: { select: { name: true } } } },
    rejections: { orderBy: { createdAt: "desc" }, include: { user: { select: { name: true } } } },
    attachments: { select: { id: true, kind: true, fileName: true }, orderBy: { createdAt: "asc" } },
  } satisfies Prisma.AccountInclude;

  const [contas, caixas, qtdAPagar, qtdPagas] = await Promise.all([
    pagas
      ? prisma.account.findMany({ where: wherePagas, orderBy: { paidAt: "desc" }, take: 500, include: incluir })
      : prisma.account.findMany({ where: whereAPagar, orderBy: [{ dueDate: "asc" }, { code: "asc" }], include: incluir }),
    pagas ? Promise.resolve([]) : prisma.cashRegister.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    prisma.account.count({ where: { status: "APROVADA", sentToPaymentAt: { not: null } } }),
    prisma.account.count({ where: { status: "PAGA" } }),
  ]);
  // Anexos: nota fiscal (inclusive a da 1ª parcela), boletos e, nas pagas, o comprovante.
  const [parcelamentos, anexosExibidos, parcelasDe] = await Promise.all([
    codigosParcelamento(contas),
    comNotasDaPrimeiraParcela(contas),
    parcelasComBoletos(contas),
  ]);
  const caixasModal = caixas.map((c) => ({ id: c.id, name: c.name, balance: Number(c.balance) }));
  const total = contas.reduce((s, a) => s + Number(a.amount), 0);

  // Troca de aba mantém o período.
  const link = (aba: "apagar" | "pagas") =>
    `/pagamentos?${new URLSearchParams({ ...(aba === "pagas" ? { aba } : {}), ...(de && !padrao ? { de } : {}), ...(ate && !padrao ? { ate } : {}), ...(sp.periodo === "vencimento" ? { periodo: "vencimento" } : {}) })}`;
  const voltaTela = pagas ? "/pagamentos?aba=pagas" : undefined;

  type Conta = (typeof contas)[number];
  const contaCard = (a: Conta, gerenciar: boolean) => (
    <Observacoes
      className=""
      recolher
      conta={
        <>
          <div className="text-sm font-medium">
            {a.supplier.name}
            <SeloParcelamento codigo={a.parcelamentoId ? parcelamentos.get(a.parcelamentoId) : undefined} descricao={a.description} />
          </div>
          <div className="text-muted">{a.description}{a.paymentMethod ? ` · ${formaPagamentoTexto(a.paymentMethod.name, a.pixKey)}` : ""}</div>
        </>
      }
      notes={a.notes}
      autor={{ name: a.createdBy.name, createdAt: a.createdAt }}
      extras={a.extraNotes}
      rejeicoes={a.rejections}
      edicoes={a.edits}
      aoLadoObs={
        <>
          <Anexos className="" anexos={anexosExibidos(a, a.attachments)} />
          {gerenciar && (
            <div className="ml-auto">
              <GerenciarAnexos id={a.id} code={a.code} status={a.status as "APROVADA" | "PAGA"} anexos={a.attachments} admin={admin} volta="PAGAMENTOS" voltaTela={voltaTela} parcelas={parcelasDe(a)} />
            </div>
          )}
        </>
      }
    />
  );

  return (
    <AreaBusca
      placeholder="Buscar por número, fornecedor, descrição, valor…"
      aoLado={
        <>
          <AbaAcao href={link("apagar")} ativa={!pagas}>A pagar ({qtdAPagar})</AbaAcao>
          <AbaAcao href={link("pagas")} ativa={pagas}>Pagas ({qtdPagas})</AbaAcao>
          {/* key: remonta quando o filtro vem da URL (abas, "Limpar"), para os campos mostrarem os valores atuais. */}
          <FiltroAutomatico key={`${pagas}|${periodo}|${de}|${ate}`} className="flex flex-wrap items-center gap-2">
            {pagas && <input type="hidden" name="aba" value="pagas" />}
            <select name="periodo" defaultValue={periodo} className="input w-auto" aria-label="Tipo de período">
              <option value="vencimento">Vencimento</option>
              {/* Em "A pagar" ainda não há data de pagamento. */}
              <option value="pagamento" disabled={!pagas}>Pagamento</option>
            </select>
            <span className="text-sm text-muted">de</span>
            <input name="de" type="date" defaultValue={de} className="input w-auto" aria-label="Período a partir de" />
            <span className="text-sm text-muted">até</span>
            <input name="ate" type="date" defaultValue={ate} className="input w-auto" aria-label="Período até" />
            {(de || ate) && <a href={pagas ? "/pagamentos?aba=pagas" : "/pagamentos?de=&ate="} className="btn" title="Mostrar todas, sem período">Limpar</a>}
          </FiltroAutomatico>
        </>
      }
    >
      {pagas ? (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[900px]">
            <thead className="border-b border-line">
              <tr>
                <th className="th">#</th><th className="th">Pago em</th><th className="th">Fornecedor / descrição</th>
                <th className="th">Pago por</th><th className="th">Caixa</th><th className="th text-right">Valor</th>{estorna && <th className="th text-right">Ações</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {contas.map((a) => (
                <tr key={a.id} data-busca>
                  <td className="td text-muted">{a.code}</td>
                  <td className="td whitespace-nowrap">
                    {dateTimeBR(a.paidAt)}
                    <div className="text-xs text-muted">venc. {dateBR(a.dueDate)}</div>
                  </td>
                  {/* Conta paga: só o administrador altera os anexos (mesma regra de Contas → Pagas). */}
                  <td className="td">{contaCard(a, admin)}</td>
                  <td className="td text-sm">{a.paidBy?.name ?? <span className="text-muted">—</span>}</td>
                  <td className="td text-sm">{a.cashRegister?.name ?? <span className="text-muted">—</span>}</td>
                  <td className="td text-right font-medium">{brl(a.amount)}</td>
                  {estorna && (
                    <td className="td">
                      <div className="flex justify-end">
                        <EstornarPagamento id={a.id} code={a.code} descricao={`${a.supplier.name} · ${a.description} · ${brl(a.amount)}`} caixa={a.cashRegister?.name} />
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              {contas.length === 0 && <tr><td colSpan={estorna ? 7 : 6} className="td py-8 text-center text-muted">Nenhum pagamento {de || ate ? "nesse período" : "registrado ainda"}.</td></tr>}
            </tbody>
            {contas.length > 0 && (
              <tfoot className="border-t border-line">
                <tr><td colSpan={5} className="td text-right text-muted">Total ({contas.length}{contas.length === 500 ? ", os 500 mais recentes" : ""})</td><td className="td text-right font-semibold">{brl(total)}</td>{estorna && <td />}</tr>
              </tfoot>
            )}
          </table>
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[820px]">
            <thead className="border-b border-line">
              <tr>
                <th className="th">#</th><th className="th">Vencimento</th>
                <th className="th">Fornecedor / descrição</th><th className="th">Aprovada por</th><th className="th text-right">Valor</th><th className="th text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {contas.map((a) => {
                const atrasada = a.dueDate.toISOString().slice(0, 10) < hoje;
                const own = !admin && a.reviewedById === user.id;
                return (
                  <tr key={a.id} data-busca className={own ? "opacity-60" : ""}>
                    <td className="td text-muted">{a.code}</td>
                    <td className={`td ${atrasada ? "font-medium text-red-700" : ""}`}>{dateBR(a.dueDate)}{atrasada && <div className="text-xs">vencida</div>}</td>
                    <td className="td">{contaCard(a, true)}</td>
                    <td className="td text-xs text-muted">{a.reviewedBy?.name}{own && <div>(você — outra pessoa paga)</div>}</td>
                    <td className="td text-right font-medium">{brl(a.amount)}</td>
                    <td className="td">
                      <div className="flex items-center justify-end gap-2">
                        <AdicionarObservacao id={a.id} code={a.code} />
                        <PagarConta id={a.id} code={a.code} amount={Number(a.amount)} caixas={caixasModal} disabled={own} />
                      </div>
                    </td>
                  </tr>
                );
              })}
              {contas.length === 0 && <tr><td colSpan={6} className="td py-8 text-center text-muted">Nenhuma conta {de || ate ? "a pagar nesse período" : "aguardando pagamento"}.</td></tr>}
            </tbody>
            {contas.length > 0 && (
              <tfoot className="border-t border-line">
                <tr><td colSpan={4} className="td text-right text-muted">Total ({contas.length})</td><td className="td text-right font-semibold">{brl(total)}</td><td /></tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </AreaBusca>
  );
}
