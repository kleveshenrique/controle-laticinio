/** label: etiqueta do status nas listas; tab (opcional): nome mais curto no botão de filtro da tela Contas. */
export const STATUS = {
  PENDENTE: { label: "Aguardando aprovação", tab: "Aprovar", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  APROVADA: { label: "Aprovada, a pagar", tab: "Aprovada", cls: "bg-sky-50 text-sky-800 border-sky-200" },
  REJEITADA: { label: "Rejeitada", cls: "bg-red-50 text-red-800 border-red-200" },
  PAGA: { label: "Paga", cls: "bg-brand-50 text-brand-700 border-brand-600/30" },
  CANCELADA: { label: "Cancelada", cls: "bg-gray-100 text-gray-600 border-gray-200" },
} as const;

/** Conta aprovada que ainda não foi enviada para pagamento (status APROVADA, sem sentToPaymentAt). */
export const APROVADA_SEM_ENVIO = { label: "Aprovada, enviar p/ pagamento", cls: "bg-indigo-50 text-indigo-800 border-indigo-200" };

/** Cor de "Vencidas" (não é um status, mas aparece no painel e nos filtros de Contas). */
export const VENCIDAS_CLS = "bg-orange-50 text-orange-800 border-orange-200";

export const brl = (v: unknown) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(v ?? 0));

export const dateBR = (d: Date | null | undefined) =>
  d ? d.toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "—";

export const dateTimeBR = (d: Date | null | undefined) =>
  d ? d.toLocaleString("pt-BR", { timeZone: "America/Fortaleza", dateStyle: "short", timeStyle: "short" }) : "—";

/** Hoje (YYYY-MM-DD) no fuso do Maranhão. */
export const todayISO = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Fortaleza" });

/** Aceita "1.234,56", "1234,56", "1234.56", "R$ 10". */
export function parseMoney(input: string): number {
  let s = String(input ?? "").replace(/[R$\s]/g, "");
  if (!s) return 0;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

/**
 * Número pt-BR com até `casas` decimais: aceita "1.234,5678", "1234,5", "1234.5", "R$ 10". Vazio = null; inválido = NaN.
 * Usado no custo unitário dos insumos (5 casas).
 */
export function parseDecimalBR(input: string, casas: number): number | null {
  let s = String(input ?? "").replace(/[R$\s]/g, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  const f = 10 ** casas;
  return Number.isFinite(n) ? Math.round(n * f) / f : NaN;
}

/** Custo unitário para exibição: "R$ 2,35" ou "R$ 0,01255" (2 a 5 casas). */
export const custoBR = (v: unknown) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 5 }).format(Number(v ?? 0));

/** Custo unitário para campo editável, sem separador de milhar: "1234,56789". */
export const custoCampo = (v: unknown) =>
  v == null ? "" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 5, useGrouping: false });

/** A forma de pagamento é Pix (ex.: "Pix", "PIX Bradesco")? Nesse caso a conta precisa da chave Pix. */
export const ehPix = (formaPagamento: string | null | undefined) => /\bpix\b/i.test(formaPagamento ?? "");

/** Texto da forma de pagamento para listas/histórico: "Pix (chave: ...)" ou só o nome. */
export const formaPagamentoTexto = (forma: string | null | undefined, chavePix: string | null | undefined) =>
  forma ? (ehPix(forma) && chavePix ? `${forma} (chave: ${chavePix})` : forma) : "";

/** Uma parcela de conta parcelada (campo Account.parcelas). */
/** Parcela do plano de uma conta parcelada. `boletoId`: boleto (anexo da conta) desta parcela, definido na janela "Anexar". */
export type ParcelaConta = { amount: number; dueDate: string; boletoId?: string };

/** Lê o campo JSON Account.parcelas; devolve [] quando a conta não é parcelada. */
export const lerParcelas = (json: unknown): ParcelaConta[] =>
  Array.isArray(json)
    ? json
        .filter((p): p is ParcelaConta => typeof p?.amount === "number" && typeof p?.dueDate === "string")
        .map((p) => ({ amount: p.amount, dueDate: p.dueDate, ...(typeof p.boletoId === "string" ? { boletoId: p.boletoId } : {}) }))
    : [];

/**
 * Boleto de cada parcela do plano: o indicado em `boletoId` e, nas parcelas sem indicação, os boletos ainda sem parcela
 * na ordem em que foram anexados (o 1º boleto lançado vai para a 1ª parcela sem boleto, e assim por diante).
 */
export function boletosDoPlano<B extends { id: string }>(plano: { boletoId?: string }[], boletos: B[]): (B | undefined)[] {
  const usados = new Set(plano.map((p) => p.boletoId).filter((id) => id && boletos.some((b) => b.id === id)));
  const livres = boletos.filter((b) => !usados.has(b.id));
  return plano.map((p) => (p.boletoId && usados.has(p.boletoId) ? boletos.find((b) => b.id === p.boletoId) : livres.shift()));
}

/** Uma alteração registrada no histórico de edição de uma conta (valores já formatados para exibição). */
export type AlteracaoConta = { campo: string; de: string; para: string };

/** Máscara de moeda: considera só os dígitos digitados como centavos. Ex.: "123456" -> "R$ 1.234,56". */
export const maskMoney = (v: string) => {
  const digits = v.replace(/\D/g, "").replace(/^0+/, "").slice(0, 13);
  if (!digits) return "";
  const n = Number(digits) / 100;
  return "R$ " + n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

/** Divide um valor em centavos em `n` partes iguais; a diferença de arredondamento vai para a última. */
export function dividirCentavos(total: number, n: number): number[] {
  if (n < 1) return [];
  const parte = Math.floor(total / n);
  return Array.from({ length: n }, (_, k) => (k === n - 1 ? total - parte * (n - 1) : parte));
}

/** Descrição sem o sufixo de parcela: "Compra de leite (2/3)" → "Compra de leite". */
export const descricaoSemParcela = (descricao: string) => descricao.replace(/\s*\(\d+\/\d+\)$/, "");
