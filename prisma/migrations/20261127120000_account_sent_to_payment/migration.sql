-- Conta aprovada precisa ser "enviada para pagamento" antes de aparecer em Pagamentos.
ALTER TABLE "Account" ADD COLUMN "sentToPaymentById" TEXT;
ALTER TABLE "Account" ADD COLUMN "sentToPaymentAt" TIMESTAMP(3);

ALTER TABLE "Account" ADD CONSTRAINT "Account_sentToPaymentById_fkey" FOREIGN KEY ("sentToPaymentById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Contas já aprovadas ou pagas continuam liberadas para pagamento (como já estavam).
UPDATE "Account" SET "sentToPaymentById" = "reviewedById", "sentToPaymentAt" = COALESCE("reviewedAt", NOW())
WHERE "status" IN ('APROVADA', 'PAGA');
