import { APROVADA_SEM_ENVIO, STATUS } from "@/lib/format";

/** `enviada`: para contas aprovadas, se já foram enviadas para pagamento (false = "Aprovada, enviar p/ pagamento"). */
export function StatusBadge({ status, enviada = true }: { status: keyof typeof STATUS; enviada?: boolean }) {
  const s = status === "APROVADA" && !enviada ? APROVADA_SEM_ENVIO : STATUS[status];
  return <span className={`inline-block whitespace-nowrap rounded border px-2 py-0.5 text-xs ${s.cls}`}>{s.label}</span>;
}
