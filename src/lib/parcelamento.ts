import type { TipoAnexo } from "@/lib/anexos";
import { prisma } from "@/lib/db";
import { boletosDoPlano, lerParcelas } from "@/lib/format";

/**
 * Código de identificação do parcelamento: o número (#) da conta original, que vira a parcela 1/N na aprovação.
 * Devolve parcelamentoId → código para as contas informadas.
 */
export async function codigosParcelamento(contas: { parcelamentoId: string | null }[]) {
  const ids = [...new Set(contas.map((c) => c.parcelamentoId).filter((id): id is string => !!id))];
  if (!ids.length) return new Map<string, number>();
  const originais = await prisma.account.findMany({ where: { id: { in: ids } }, select: { id: true, code: true } });
  return new Map(originais.map((o) => [o.id, o.code]));
}

type AnexoLista = { id: string; kind: TipoAnexo; fileName: string };

/**
 * A nota fiscal é anexada só na 1ª parcela (a conta original), mas aparece em todas as parcelas da conta.
 * Devolve uma função que junta aos anexos da parcela as notas fiscais da 1ª parcela (sem repetir pelo nome do arquivo,
 * já que as parcelas recebem cópias dos anexos do lançamento na aprovação).
 */
export async function comNotasDaPrimeiraParcela(contas: { id: string; parcelamentoId: string | null }[]) {
  const ids = [...new Set(contas.filter((c) => c.parcelamentoId && c.parcelamentoId !== c.id).map((c) => c.parcelamentoId!))];
  const notas = ids.length
    ? await prisma.attachment.findMany({
        where: { accountId: { in: ids }, kind: "NOTA_FISCAL" },
        select: { id: true, kind: true, fileName: true, accountId: true },
        orderBy: { createdAt: "asc" },
      })
    : [];
  return <T extends AnexoLista>(conta: { id: string; parcelamentoId: string | null }, anexos: T[]): (T | AnexoLista)[] => {
    if (!conta.parcelamentoId || conta.parcelamentoId === conta.id) return anexos;
    const daPrimeira = notas
      .filter((n) => n.accountId === conta.parcelamentoId)
      .filter((n) => !anexos.some((a) => a.kind === "NOTA_FISCAL" && a.fileName === n.fileName))
      .map(({ id, kind, fileName }) => ({ id, kind, fileName }));
    return [...anexos, ...daPrimeira];
  };
}

/**
 * Quantas parcelas de cada parcelamento ainda existem (não canceladas). Usado para avisar, ao excluir,
 * quando é a última parcela (aí a nota fiscal também é apagada).
 */
export async function parcelasAtivas(contas: { parcelamentoId: string | null }[]) {
  const ids = [...new Set(contas.map((c) => c.parcelamentoId).filter((id): id is string => !!id))];
  if (!ids.length) return new Map<string, number>();
  const grupos = await prisma.account.groupBy({
    by: ["parcelamentoId"],
    where: { parcelamentoId: { in: ids }, status: { not: "CANCELADA" } },
    _count: { _all: true },
  });
  return new Map(grupos.map((g) => [g.parcelamentoId!, g._count._all]));
}

/** "2/3" a partir da descrição da parcela ("Compra de leite (2/3)"). */
export const numeroParcela = (descricao: string) => descricao.match(/\((\d+\/\d+)\)$/)?.[1] ?? "";

/** Parcela de uma conta (ou a própria conta, se não for parcelada) com seu vencimento e boleto, para a janela "Anexar". */
export type ParcelaBoleto = {
  id: string;
  code: number;
  /** "2/3" (vazio na conta sem parcelamento). */
  numero: string;
  amount: number;
  /** Vencimento no formato AAAA-MM-DD. */
  dueDate: string;
  status: "APROVADA" | "PAGA";
  /** Já foi enviada para pagamento (aí o vencimento não muda mais). */
  enviada: boolean;
  boletos: AnexoLista[];
};

/**
 * Todas as parcelas (não canceladas) do parcelamento de cada conta, com vencimento e boletos.
 * Conta sem parcelamento: só ela mesma. Devolve uma função conta → parcelas, em ordem.
 */
export async function parcelasComBoletos(contas: { id: string; parcelamentoId: string | null }[]) {
  const grupos = [...new Set(contas.map((c) => c.parcelamentoId ?? c.id))];
  const lista = grupos.length
    ? await prisma.account.findMany({
        where: { OR: [{ id: { in: grupos } }, { parcelamentoId: { in: grupos } }], status: { in: ["APROVADA", "PAGA"] } },
        orderBy: { code: "asc" },
        select: {
          id: true, code: true, description: true, amount: true, dueDate: true, status: true, sentToPaymentAt: true, parcelamentoId: true, parcelas: true,
          attachments: { where: { kind: "BOLETO" }, select: { id: true, kind: true, fileName: true }, orderBy: { createdAt: "asc" } },
        },
      })
    : [];
  const porGrupo = new Map<string, ParcelaBoleto[]>();
  for (const p of lista) {
    const g = p.parcelamentoId ?? p.id;
    // Aprovada e ainda não enviada para pagamento: as parcelas são o plano da própria conta (id "plano-k");
    // ela só é dividida em uma conta por parcela ao ser enviada.
    if (p.status === "APROVADA" && !p.sentToPaymentAt && !p.parcelamentoId) {
      const lido = lerParcelas(p.parcelas);
      const plano = lido.length >= 2 ? lido : [{ amount: Number(p.amount), dueDate: p.dueDate.toISOString().slice(0, 10) }];
      const boletos = boletosDoPlano(plano, p.attachments);
      porGrupo.set(
        g,
        plano.map((x, k) => ({
          id: `plano-${k}`,
          code: p.code,
          numero: plano.length > 1 ? `${k + 1}/${plano.length}` : "",
          amount: x.amount,
          dueDate: x.dueDate,
          status: "APROVADA" as const,
          enviada: false,
          boletos: boletos[k] ? [boletos[k]!] : [],
        })),
      );
      continue;
    }
    porGrupo.set(g, [
      ...(porGrupo.get(g) ?? []),
      {
        id: p.id,
        code: p.code,
        numero: p.parcelamentoId ? numeroParcela(p.description) : "",
        amount: Number(p.amount),
        dueDate: p.dueDate.toISOString().slice(0, 10),
        status: p.status as "APROVADA" | "PAGA",
        enviada: Boolean(p.sentToPaymentAt),
        boletos: p.attachments,
      },
    ]);
  }
  return (conta: { id: string; parcelamentoId: string | null }) => porGrupo.get(conta.parcelamentoId ?? conta.id) ?? [];
}
