/**
 * Junta de volta em UMA conta as contas aprovadas que já tinham sido divididas em parcelas na aprovação
 * (fluxo antigo) e que ainda não foram enviadas para pagamento — para seguir o fluxo novo: a conta aprovada
 * guarda o plano de parcelas (Account.parcelas) e só é dividida ao ser enviada para pagamento.
 *
 * Só junta o parcelamento quando TODAS as parcelas ativas (não canceladas) estão aprovadas e nenhuma foi enviada
 * para pagamento. Parcelamentos com alguma parcela já enviada ou paga ficam como estão (listados no fim).
 *
 * Para cada parcelamento:
 * - a conta original (1ª parcela; se ela foi cancelada, a parcela ativa mais antiga) fica com o valor total,
 *   o 1º vencimento, a descrição sem "(k/n)" e o plano de parcelas (valor, vencimento e boleto de cada uma);
 * - os boletos das outras parcelas passam para ela (cada um ligado à sua parcela no plano);
 * - nota fiscal/pedido das outras parcelas: as cópias repetidas (mesmo tipo e nome de arquivo) são apagadas
 *   (banco e S3); as diferentes passam para a conta;
 * - observações, alterações e rejeições das outras parcelas passam para a conta (o histórico não se perde);
 * - as outras parcelas são excluídas, e a conta registra no histórico a junção.
 *
 * Uso:  npx tsx --env-file=.env scripts/juntar-parcelas-aprovadas.ts            (simulação: só mostra o que seria feito)
 *       npx tsx --env-file=.env scripts/juntar-parcelas-aprovadas.ts --aplicar  (grava no banco)
 */
import { PrismaClient, Prisma } from "@prisma/client";
import { descricaoSemParcela, type ParcelaConta } from "../src/lib/format";
import { removerPdfs } from "../src/lib/storage";

const prisma = new PrismaClient();
const aplicar = process.argv.includes("--aplicar");
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const iso = (d: Date) => d.toISOString().slice(0, 10);

async function main() {
  console.log(aplicar ? "== APLICANDO (grava no banco) ==" : "== SIMULAÇÃO (nada é gravado; use --aplicar para gravar) ==");
  const grupos = await prisma.account.findMany({
    where: { parcelamentoId: { not: null }, status: { not: "CANCELADA" } },
    distinct: ["parcelamentoId"],
    select: { parcelamentoId: true },
  });

  let juntados = 0;
  const ignorados: string[] = [];
  for (const { parcelamentoId } of grupos) {
    const grupo = parcelamentoId!;
    const ativas = await prisma.account.findMany({
      where: { OR: [{ id: grupo }, { parcelamentoId: grupo }], status: { not: "CANCELADA" } },
      orderBy: { code: "asc" },
      include: { attachments: { select: { id: true, kind: true, fileName: true, storageKey: true }, orderBy: { createdAt: "asc" } } },
    });
    const codigos = ativas.map((a) => `#${a.code}`).join(", ");
    if (ativas.some((a) => a.status !== "APROVADA" || a.sentToPaymentAt)) {
      ignorados.push(`Parcelamento ${codigos}: tem parcela já enviada para pagamento, paga ou fora de "aprovada" — fica como está.`);
      continue;
    }
    if (ativas.length < 2) {
      ignorados.push(`Parcelamento ${codigos}: só resta uma parcela ativa — nada a juntar.`);
      continue;
    }

    const base = ativas.find((a) => a.id === grupo) ?? ativas[0];
    const outras = ativas.filter((a) => a.id !== base.id);
    const ordenadas = [...ativas].sort((x, y) => x.dueDate.getTime() - y.dueDate.getTime() || x.code - y.code);
    const plano: ParcelaConta[] = ordenadas.map((a) => {
      const boleto = a.attachments.find((x) => x.kind === "BOLETO");
      return { amount: Number(a.amount), dueDate: iso(a.dueDate), ...(boleto ? { boletoId: boleto.id } : {}) };
    });
    const totalCentavos = ordenadas.reduce((s, a) => s + Math.round(Number(a.amount) * 100), 0);

    // Anexos das outras parcelas: boletos passam para a conta; NF/pedido repetidos são apagados, os diferentes passam.
    const mover: string[] = [];
    const apagar: { id: string; storageKey: string | null }[] = [];
    const nomesBase = new Set(base.attachments.map((x) => `${x.kind}|${x.fileName}`));
    for (const a of outras) {
      for (const x of a.attachments) {
        if (x.kind === "BOLETO" || x.kind === "COMPROVANTE") mover.push(x.id);
        else if (nomesBase.has(`${x.kind}|${x.fileName}`)) apagar.push(x);
        else {
          nomesBase.add(`${x.kind}|${x.fileName}`);
          mover.push(x.id);
        }
      }
    }

    console.log(
      `\n• Conta #${base.code} — ${descricaoSemParcela(base.description)}: junta ${ativas.length} parcelas (${codigos}) em uma conta de ${brl(totalCentavos / 100)}`,
    );
    plano.forEach((p, k) => console.log(`    ${k + 1}/${plano.length}  ${brl(p.amount)}  vence ${p.dueDate}${p.boletoId ? "  (com boleto)" : ""}`));
    console.log(`    anexos movidos: ${mover.length} · cópias repetidas apagadas: ${apagar.length} · contas excluídas: ${outras.map((a) => `#${a.code}`).join(", ")}`);

    if (aplicar) {
      await prisma.$transaction(async (tx) => {
        const outrasIds = outras.map((a) => a.id);
        // Confere de novo dentro da transação: ninguém enviou/pagou nesse meio tempo.
        const conferidas = await tx.account.count({ where: { id: { in: ativas.map((a) => a.id) }, status: "APROVADA", sentToPaymentAt: null } });
        if (conferidas !== ativas.length) throw new Error(`Parcelamento ${codigos} foi alterado durante a junção; rode de novo.`);
        await tx.attachment.updateMany({ where: { id: { in: mover } }, data: { accountId: base.id } });
        await tx.attachment.deleteMany({ where: { id: { in: apagar.map((x) => x.id) } } });
        await tx.accountNote.updateMany({ where: { accountId: { in: outrasIds } }, data: { accountId: base.id } });
        await tx.accountEdit.updateMany({ where: { accountId: { in: outrasIds } }, data: { accountId: base.id } });
        await tx.rejection.updateMany({ where: { accountId: { in: outrasIds } }, data: { accountId: base.id } });
        await tx.account.deleteMany({ where: { id: { in: outrasIds } } });
        await tx.account.update({
          where: { id: base.id },
          data: {
            description: descricaoSemParcela(base.description),
            amount: new Prisma.Decimal(totalCentavos).div(100),
            dueDate: ordenadas[0].dueDate,
            parcelas: plano as Prisma.InputJsonValue,
            parcelamentoId: null,
          },
        });
        await tx.accountEdit.create({
          data: {
            accountId: base.id,
            userId: base.reviewedById ?? base.createdById,
            changes: [{ campo: "Parcelamento", de: `${ativas.length} contas separadas (${codigos})`, para: `1 conta com ${ativas.length} parcelas, divididas ao enviar para pagamento` }],
          },
        });
      }, { timeout: 60000 });
      // Só depois de gravar no banco: apaga do S3 as cópias repetidas (falha aqui só deixa arquivo órfão, vai para o log).
      await removerPdfs(apagar.map((x) => x.storageKey));
    }
    juntados++;
  }

  if (ignorados.length) {
    console.log("\nNão alterados:");
    ignorados.forEach((l) => console.log("  - " + l));
  }
  console.log(`\n${juntados} parcelamento(s) ${aplicar ? "juntado(s)" : "seriam juntados"}.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
