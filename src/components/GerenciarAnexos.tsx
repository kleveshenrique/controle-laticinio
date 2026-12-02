"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { gerenciarAnexos } from "@/app/actions";
import { AnexosEditor, alterouAnexos, anexosParaFormData, type AnexoExistente, type NovosAnexos } from "@/components/AnexosEditor";
import { BotaoAcao, useAcoesContas } from "@/components/AcoesContas";
import { ACCEPT_ANEXO, arquivoAceito, MAX_PDF_BYTES, MAX_PDF_MB, motivoNaoAnexa, podeAnexar, TIPOS_ACEITOS_TEXTO } from "@/lib/anexos";
import { brl, dateBR, dividirCentavos, parseMoney } from "@/lib/format";
import type { ParcelaBoleto } from "@/lib/parcelamento";

/** Linha da tabela de parcelas: parcela existente (com `id`) ou nova (só `chave`). Valor em centavos. */
type Linha = {
  chave: string;
  id?: string;
  code?: number;
  centavos: number;
  dueDate: string;
  /** Já enviada para pagamento ou paga: valor, data e existência não mudam mais. */
  travada: boolean;
  status?: "APROVADA" | "PAGA";
  boletos: ParcelaBoleto["boletos"];
};

const centavos = (v: number) => Math.round(v * 100);
const maisUmMes = (iso: string) => {
  const [a, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(a, m, 1));
  dt.setUTCDate(Math.min(d, new Date(Date.UTC(a, m + 1, 0)).getUTCDate()));
  return dt.toISOString().slice(0, 10);
};

const linhasIniciais = (parcelas: ParcelaBoleto[]): Linha[] =>
  parcelas.map((p) => ({
    chave: p.id,
    id: p.id,
    code: p.code,
    centavos: centavos(p.amount),
    dueDate: p.dueDate,
    travada: p.status !== "APROVADA" || p.enviada,
    status: p.status,
    boletos: p.boletos,
  }));

/** Ordem das parcelas (pela data de vencimento), usada para numerar "k/n" e para dividir o valor. */
const ordenar = (linhas: Linha[]) =>
  [...linhas].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || (a.code ?? Infinity) - (b.code ?? Infinity));

/**
 * Botão "Anexar" de uma conta aprovada/paga: abre um modal para incluir pedido, nota fiscal, comprovante e,
 * para cada parcela, o boleto com o seu vencimento.
 * - Nota fiscal: na conta parcelada, é copiada para todas as parcelas.
 * - Boleto: um por parcela, só na parcela correspondente.
 * - Parcelas ainda não enviadas para pagamento: dá para incluir/remover parcelas e mudar o vencimento
 *   (o valor restante é dividido igualmente). O valor de cada parcela só o administrador altera, clicando nele.
 * Arquivos só podem ser removidos pelo administrador.
 */
export function GerenciarAnexos({
  id,
  code,
  status,
  anexos,
  admin,
  volta,
  voltaTela,
  parcelas = [],
}: {
  id: string;
  code: number;
  status: "APROVADA" | "PAGA";
  anexos: AnexoExistente[];
  admin: boolean;
  /** Parcelas da conta (ou a própria conta, se não for parcelada), com vencimento e boleto. */
  parcelas?: ParcelaBoleto[];
  /** Tela para onde voltar depois de salvar. Padrão: aba da situação em Contas. */
  volta?: "PAGAMENTOS";
  /** Tela fora de Contas para onde voltar (ex.: "/ordens?status=APROVADA"). */
  voltaTela?: string;
}) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [novos, setNovos] = useState<NovosAnexos>({});
  const [remover, setRemover] = useState<string[]>([]);
  const [linhas, setLinhas] = useState<Linha[]>(() => linhasIniciais(parcelas));
  // Boletos novos por linha (chave) e boletos existentes marcados para remover.
  const [boletos, setBoletos] = useState<Record<string, File>>({});
  const [removerBoletos, setRemoverBoletos] = useState<string[]>([]);
  // Valor sendo editado pelo administrador (chave da linha → texto digitado).
  const [editandoValor, setEditandoValor] = useState<{ chave: string; texto: string } | null>(null);
  const [aviso, setAviso] = useState("");
  const proxima = useRef(1);
  const acoes = useAcoesContas();
  const pending = acoes.ocupado;
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      setNovos({});
      setRemover([]);
      setLinhas(linhasIniciais(parcelas));
      setBoletos({});
      setRemoverBoletos([]);
      setEditandoValor(null);
      setAviso("");
      d.showModal();
    }
    if (!open && d.open) d.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mounted]);

  const totalOriginal = parcelas.reduce((s, p) => s + centavos(p.amount), 0);
  const total = linhas.reduce((s, l) => s + l.centavos, 0);
  const ordem = ordenar(linhas);
  const numero = (l: Linha) => `${ordem.indexOf(l) + 1}/${linhas.length}`;

  // Houve mudança nas parcelas (quantidade, vencimento ou valor)?
  const iniciais = linhasIniciais(parcelas);
  const parcelasAlteradas =
    linhas.length !== iniciais.length ||
    linhas.some((l) => {
      const o = iniciais.find((i) => i.chave === l.chave);
      return !o || o.dueDate !== l.dueDate || o.centavos !== l.centavos;
    });
  const alterou = alterouAnexos(novos, remover) || Object.keys(boletos).length > 0 || removerBoletos.length > 0 || parcelasAlteradas;
  const parcelada = linhas.length > 1 || parcelas.some((p) => p.numero);
  // Conta aprovada ainda não enviada para pagamento: as parcelas são só o plano (divididas ao enviar).
  const emPlano = parcelas.some((p) => p.id.startsWith("plano-"));

  /** Redivide igualmente, entre as parcelas livres, o que sobra do total depois das parcelas travadas. */
  const redividir = (lista: Linha[]) => {
    const livres = ordenar(lista).filter((l) => !l.travada);
    const restante = total - lista.filter((l) => l.travada).reduce((s, l) => s + l.centavos, 0);
    const partes = dividirCentavos(restante, livres.length);
    return lista.map((l) => (l.travada ? l : { ...l, centavos: partes[livres.indexOf(l)] }));
  };

  const incluirParcela = () => {
    const ultima = ordem[ordem.length - 1];
    const nova: Linha = { chave: `novo-${proxima.current++}`, centavos: 0, dueDate: maisUmMes(ultima?.dueDate ?? new Date().toISOString().slice(0, 10)), travada: false, boletos: [] };
    setLinhas(redividir([...linhas, nova]));
  };
  const removerParcela = (l: Linha) => {
    const { [l.chave]: _, ...resto } = boletos;
    setBoletos(resto);
    setLinhas(redividir(linhas.filter((x) => x !== l)));
  };
  const mudar = (l: Linha, campos: Partial<Linha>) => setLinhas(linhas.map((x) => (x === l ? { ...x, ...campos } : x)));

  const escolherBoleto = (chave: string, lista: FileList | null) => {
    const f = lista?.[0];
    if (!f) return;
    if (!arquivoAceito(f)) return setAviso(`"${f.name}" não é ${TIPOS_ACEITOS_TEXTO}.`);
    if (f.size > MAX_PDF_BYTES) return setAviso(`"${f.name}" passa de ${MAX_PDF_MB} MB.`);
    setAviso("");
    setBoletos({ ...boletos, [chave]: f });
  };

  const livres = linhas.filter((l) => !l.travada);
  // Sem ser administrador o total não muda: removendo uma parcela já enviada sem outra livre, o valor dela ficaria sem destino.
  const semDestino = !admin && total !== totalOriginal;
  const valorInvalido = linhas.some((l) => l.centavos <= 0) || semDestino;

  return (
    <>
      <BotaoAcao acoes={acoes} chave={`anexos-${id}`} className="btn px-2 py-0.5 text-xs" title="Gerenciar anexos" onClick={() => setOpen(true)}>
        Anexar
      </BotaoAcao>

      {mounted &&
        createPortal(
          <dialog ref={ref} onClose={() => setOpen(false)} className="w-full max-w-2xl rounded-lg p-0 shadow-xl backdrop:bg-black/40">
            <form
              className="space-y-4 p-5"
              onSubmit={(e) => {
                e.preventDefault();
                if (!alterou || valorInvalido) return;
                const fd = new FormData();
                fd.append("id", id);
                fd.append("volta", volta ?? status);
                if (voltaTela) fd.append("voltaTela", voltaTela);
                anexosParaFormData(fd, novos, remover);
                Object.entries(boletos).forEach(([chave, f]) => fd.append(`boleto_${chave}`, f));
                removerBoletos.forEach((b) => fd.append("remover_boleto", b));
                if (parcelasAlteradas)
                  fd.append("parcelas", JSON.stringify(linhas.map((l) => ({ id: l.id, chave: l.chave, dueDate: l.dueDate, centavos: l.centavos }))));
                setOpen(false);
                acoes.executar(`anexos-${id}`, () => gerenciarAnexos(fd));
              }}
            >
              <div>
                <h2 className="text-base font-semibold">Anexos da conta #{code}</h2>
                <p className="text-sm text-muted">
                  {parcelada
                    ? "A nota fiscal é exibida em todas as parcelas. Cada boleto fica só na sua parcela, com o vencimento informado."
                    : "Inclua a nota fiscal e o boleto com o vencimento, se necessário."}
                </p>
                {emPlano && (
                  <p className="mt-1 text-xs text-muted">
                    Defina aqui a quantidade de parcelas, vencimentos, valores e boletos. A conta só é dividida em parcelas ao ser
                    enviada para pagamento — aí cada parcela aparece em Pagamentos com seu boleto e a nota fiscal.
                  </p>
                )}
              </div>

              <AnexosEditor
                tipos={status === "PAGA" ? ["PEDIDO", "NOTA_FISCAL", "COMPROVANTE"] : ["PEDIDO", "NOTA_FISCAL"]}
                anexos={anexos}
                novos={novos}
                onNovos={setNovos}
                remover={remover}
                onRemover={setRemover}
                podeAlterar={(k) => podeAnexar(k, { status, admin })}
                podeRemover={() => admin}
                motivoBloqueio={(k) => motivoNaoAnexa(k, { status })}
              />

              {linhas.length > 0 && (
                <section className="space-y-1 border-t border-line pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-muted">
                      {parcelada ? `Parcelas, boletos e vencimentos (${linhas.length}x)` : "Boleto e vencimento"}
                    </p>
                    <button type="button" className="btn px-2 py-0.5 text-xs" onClick={incluirParcela} title="Incluir uma parcela (o valor é dividido igualmente entre as parcelas ainda não enviadas para pagamento)">
                      + Parcela
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-muted">
                          <th className="py-1 pr-2 font-medium">Parcela</th>
                          <th className="py-1 pr-2 font-medium">Valor</th>
                          <th className="py-1 pr-2 font-medium">Vencimento</th>
                          <th className="py-1 pr-2 font-medium">Boleto</th>
                          <th className="py-1" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {ordem.map((l) => {
                          // Boleto: parcela aprovada ou nova (paga: só o administrador).
                          const podeBoleto = l.status !== "PAGA" || admin;
                          const ficam = l.boletos.filter((b) => !removerBoletos.includes(b.id));
                          const novo = boletos[l.chave];
                          const editando = editandoValor?.chave === l.chave;
                          return (
                            <tr key={l.chave} className={l.id === id ? "bg-gray-50" : ""}>
                              <td className="py-1.5 pr-2 whitespace-nowrap">
                                {linhas.length > 1 ? numero(l) : "única"}
                                {l.id === id && <span className="text-muted"> (esta)</span>}
                                {!l.id && <span className="text-brand-700"> (nova)</span>}
                              </td>
                              <td className="py-1.5 pr-2 whitespace-nowrap">
                                {editando ? (
                                  <input
                                    autoFocus
                                    className="input w-24 px-1.5 py-0.5 text-xs"
                                    value={editandoValor.texto}
                                    onChange={(e) => setEditandoValor({ chave: l.chave, texto: e.target.value })}
                                    onBlur={() => { mudar(l, { centavos: centavos(parseMoney(editandoValor.texto)) }); setEditandoValor(null); }}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); }
                                      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setEditandoValor(null); }
                                    }}
                                    aria-label={`Valor da parcela ${numero(l)}`}
                                  />
                                ) : admin && !l.travada ? (
                                  <button
                                    type="button"
                                    className={`underline decoration-dotted hover:text-brand-700 ${l.centavos <= 0 ? "text-red-700" : ""}`}
                                    title="Clique para alterar o valor (somente administrador)"
                                    onClick={() => setEditandoValor({ chave: l.chave, texto: (l.centavos / 100).toFixed(2).replace(".", ",") })}
                                  >
                                    {brl(l.centavos / 100)}
                                  </button>
                                ) : (
                                  <span title={admin ? undefined : "Somente o administrador altera o valor"}>{brl(l.centavos / 100)}</span>
                                )}
                              </td>
                              <td className="py-1.5 pr-2 whitespace-nowrap">
                                {!l.travada ? (
                                  <input
                                    type="date"
                                    className="input px-1.5 py-0.5 text-xs"
                                    value={l.dueDate}
                                    onChange={(e) => e.target.value && mudar(l, { dueDate: e.target.value })}
                                    required
                                    aria-label={`Vencimento da parcela ${numero(l)}`}
                                  />
                                ) : (
                                  <span title={l.status === "PAGA" ? "Parcela paga" : "Já enviada para pagamento"}>
                                    {dateBR(new Date(l.dueDate + "T00:00:00.000Z"))}
                                    <span className="text-muted"> · {l.status === "PAGA" ? "paga" : "enviada"}</span>
                                  </span>
                                )}
                              </td>
                              <td className="py-1.5 pr-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {l.boletos.map((b) => {
                                    const marcado = removerBoletos.includes(b.id);
                                    return (
                                      <span key={b.id} className="flex items-center gap-1">
                                        <a href={`/anexos/${b.id}`} target="_blank" rel="noopener" title={b.fileName} className={`max-w-[10rem] truncate hover:underline ${marcado ? "text-muted line-through" : ""}`}>
                                          {b.fileName}
                                        </a>
                                        {admin && (
                                          <button
                                            type="button"
                                            className={marcado ? "text-brand-700 hover:underline" : "text-red-700 hover:underline"}
                                            onClick={() => setRemoverBoletos(marcado ? removerBoletos.filter((x) => x !== b.id) : [...removerBoletos, b.id])}
                                          >
                                            {marcado ? "desfazer" : "remover"}
                                          </button>
                                        )}
                                      </span>
                                    );
                                  })}
                                  {novo && (
                                    <span className="flex items-center gap-1">
                                      <span className="max-w-[10rem] truncate font-medium" title={novo.name}>{novo.name}</span>
                                      <button type="button" className="text-red-700 hover:underline" onClick={() => { const { [l.chave]: _, ...resto } = boletos; setBoletos(resto); }}>
                                        tirar
                                      </button>
                                    </span>
                                  )}
                                  {podeBoleto && ficam.length === 0 && !novo && (
                                    <label className="btn cursor-pointer px-2 py-0.5 text-xs">
                                      + Boleto
                                      <input type="file" accept={ACCEPT_ANEXO} className="hidden" onChange={(e) => { escolherBoleto(l.chave, e.target.files); e.target.value = ""; }} />
                                    </label>
                                  )}
                                  {!podeBoleto && ficam.length === 0 && <span className="text-muted">somente o administrador pode alterar</span>}
                                </div>
                              </td>
                              <td className="py-1.5 text-right">
                                {linhas.length > 1 &&
                                  // Antes de enviar para pagamento: quem tem acesso. Depois de enviada: só o administrador. Paga: ninguém.
                                  (l.status === "PAGA" || (l.travada && !admin) ? (
                                    <button
                                      type="button"
                                      className="cursor-not-allowed text-muted"
                                      disabled
                                      title={l.status === "PAGA" ? "Parcela paga não pode ser removida (o pagamento já saiu do caixa)" : "Parcela já enviada para pagamento: somente o administrador pode remover"}
                                    >
                                      remover
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      className="text-red-700 hover:underline"
                                      title={
                                        l.travada
                                          ? "Remover esta parcela: ela já foi enviada para pagamento e sai da tela Pagamentos (o valor é redividido entre as parcelas livres)"
                                          : "Remover esta parcela (o valor é redividido entre as demais)"
                                      }
                                      onClick={() => removerParcela(l)}
                                    >
                                      remover
                                    </button>
                                  ))}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-xs text-muted">
                    Total: <strong className="text-ink">{brl(total / 100)}</strong>
                    {total !== totalOriginal && <span className="text-amber-700"> (antes: {brl(totalOriginal / 100)})</span>}
                    {livres.length === 0 && " · todas as parcelas já foram enviadas para pagamento"}
                    {!admin && " · o valor das parcelas só o administrador altera"}
                  </p>
                  {semDestino ? (
                    <p className="text-xs text-red-700">Não há parcela ainda não enviada para pagamento para receber o valor da parcela removida. Inclua uma parcela nova.</p>
                  ) : (
                    valorInvalido && <p className="text-xs text-red-700">Toda parcela precisa ter valor maior que zero.</p>
                  )}
                  {aviso && <p className="text-xs text-red-700">{aviso}</p>}
                </section>
              )}

              <div className="flex justify-end gap-2 border-t border-line pt-3">
                <button type="button" className="btn" onClick={() => setOpen(false)}>Voltar</button>
                <button type="submit" className="btn btn-primary" disabled={!alterou || valorInvalido || pending}>Salvar</button>
              </div>
            </form>
          </dialog>,
          document.body,
        )}
    </>
  );
}
