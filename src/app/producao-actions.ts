"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { checarRotina, requireUser } from "@/lib/auth";
import { podeExcluirProducaoConcluida, podeReabrirProducao, podeVerTela } from "@/lib/telas";
import { run } from "@/lib/action";
import { UserError } from "@/lib/errors";
import { custoBR, custoCampo, parseDecimalBR } from "@/lib/format";

/** Volta para a mesma página (mantendo filtros), sem ?ok/?erro antigos. */
function voltar(padrao: string) {
  try {
    const ref = new URL(headers().get("referer") ?? "");
    if (ref.pathname.startsWith("/producao")) {
      ref.searchParams.delete("ok");
      ref.searchParams.delete("erro");
      const q = ref.searchParams.toString();
      return ref.pathname + (q ? `?${q}` : "");
    }
  } catch {}
  return padrao;
}

/** Tira um parâmetro da URL (ex.: "nova" ou "editar", que deixam o formulário aberto). */
function semParam(url: string, nome: string) {
  const [caminho, q = ""] = url.split("?");
  const p = new URLSearchParams(q);
  p.delete(nome);
  const s = p.toString();
  return caminho + (s ? `?${s}` : "");
}

/** Só quem tem a tela Produção liberada no perfil. */
async function usuarioProducao() {
  const user = await requireUser();
  if (!podeVerTela(user, "PRODUCAO")) throw new UserError("Você não tem acesso à tela Produção.");
  return user;
}

/** Quantidade com até 3 casas: aceita "1.234,5", "1234,5", "1234.5". Vazio = null. */
function parseQtd(v: string): number | null {
  let s = v.trim();
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : NaN;
}

/* ---------- produtos e insumos ---------- */

export async function salvarProduto(fd: FormData) {
  const volta = voltar("/producao/produtos");
  await run(volta, volta, async () => {
    const user = await usuarioProducao();
    const id = String(fd.get("id") ?? "") || null;
    // Perfil de acesso: rotina 13-Cadastrar Produtos.
    checarRotina(user, "13", id ? "alterar" : "incluir");
    // Nomes de produtos acabados e insumos sempre em maiúsculas, para padronizar.
    const name = String(fd.get("name") ?? "").trim().replace(/\s+/g, " ").toLocaleUpperCase("pt-BR");
    const unit = String(fd.get("unit") ?? "").trim().toLocaleUpperCase("pt-BR");
    const kind = fd.get("kind") === "INSUMO" ? ("INSUMO" as const) : ("ACABADO" as const);
    const active = fd.get("active") === "on";
    const insumos = [...new Set(fd.getAll("insumos").map(String))];
    // Custo unitário (R$ por unidade, até 5 casas): só para insumo e só quando o campo vem no formulário.
    const custo = kind === "INSUMO" && fd.has("cost") ? parseDecimalBR(String(fd.get("cost")), 5) : undefined;
    if (custo !== undefined && custo !== null && (Number.isNaN(custo) || custo < 0)) throw new UserError("Custo do insumo inválido.");
    if (name.length < 2) throw new UserError("Informe o nome do produto.");
    if (!unit) throw new UserError("Selecione a unidade.");
    if (!(await prisma.unit.findUnique({ where: { symbol: unit } }))) throw new UserError(`Unidade ${unit} não cadastrada.`);
    try {
      await prisma.$transaction(async (tx) => {
        const dados = { name, unit, kind, active, ...(custo !== undefined ? { cost: custo } : {}) };
        const p = id ? await tx.product.update({ where: { id }, data: dados }) : await tx.product.create({ data: dados });
        // Insumos pré-configurados: só para produto acabado.
        if (p.kind === "ACABADO" && fd.has("temInsumos")) {
          await tx.productInput.deleteMany({ where: { productId: p.id } });
          if (insumos.length) {
            const validos = await tx.product.findMany({ where: { id: { in: insumos }, kind: "INSUMO" }, select: { id: true } });
            await tx.productInput.createMany({ data: validos.map((v) => ({ productId: p.id, inputId: v.id })) });
          }
        }
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new UserError(`Já existe um produto chamado “${name}”.`);
      throw e;
    }
    return id ? "Produto atualizado." : "Produto cadastrado.";
  });
}

/**
 * Exclui um produto acabado ou insumo — **só ADMIN**. A configuração de insumos dos produtos acabados é apagada junto (cascade).
 * Com movimentação (acabado: ordens do produto; insumo: lançamentos em ordens) só exclui com `mesmoAssim` (confirmado na tela):
 * acabado → as ordens de produção dele são excluídas também; insumo → os lançamentos dele saem das ordens.
 */
export async function excluirProduto(id: string, mesmoAssim = false): Promise<{ ok: true; msg: string } | { ok: false; erro: string }> {
  try {
    const user = await usuarioProducao();
    if (!user.permissions.includes("ADMIN")) throw new UserError("Só administradores podem excluir produtos e insumos.");
    const p = await prisma.product.findUnique({
      where: { id },
      include: { _count: { select: { productionOrders: true, consumptions: true } } },
    });
    if (!p) throw new UserError("Produto não encontrado.");
    const insumo = p.kind === "INSUMO";
    const n = insumo ? p._count.consumptions : p._count.productionOrders;
    if (n > 0 && !mesmoAssim)
      throw new UserError(
        insumo
          ? `${p.name} foi usado em ${n} ${n === 1 ? "ordem" : "ordens"} de produção. Confirme a exclusão mesmo assim.`
          : `${p.name} tem ${n} ${n === 1 ? "ordem" : "ordens"} de produção. Confirme a exclusão mesmo assim.`,
      );
    await prisma.$transaction([
      // Movimentação: insumo sai das ordens; produto acabado leva junto as ordens (itens caem em cascade).
      insumo
        ? prisma.productionOrderItem.deleteMany({ where: { inputId: id } })
        : prisma.productionOrder.deleteMany({ where: { productId: id } }),
      prisma.product.delete({ where: { id } }),
    ]);
    revalidatePath("/producao", "layout");
    const extra = n === 0 ? "" : insumo ? ` Removido de ${n} ${n === 1 ? "ordem" : "ordens"} de produção.` : ` ${n} ${n === 1 ? "ordem excluída" : "ordens excluídas"} junto.`;
    return { ok: true, msg: `${insumo ? "Insumo" : "Produto"} ${p.name} excluído.${extra}` };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, erro: e.message };
    throw e;
  }
}

/** Adiciona um insumo à configuração de um produto acabado (botão "+ Insumos" da ordem de produção). */
export async function adicionarInsumoProduto(productId: string, inputId: string): Promise<{ ok: true } | { ok: false; erro: string }> {
  try {
    checarRotina(await usuarioProducao(), "13", "alterar");
    const [produto, insumo] = await Promise.all([
      prisma.product.findFirst({ where: { id: productId, kind: "ACABADO" } }),
      prisma.product.findFirst({ where: { id: inputId, kind: "INSUMO", active: true } }),
    ]);
    if (!produto) throw new UserError("Produto acabado não encontrado.");
    if (!insumo) throw new UserError("Insumo não encontrado ou inativo.");
    await prisma.productInput.upsert({
      where: { productId_inputId: { productId, inputId } },
      create: { productId, inputId },
      update: {},
    });
    revalidatePath("/producao", "layout");
    return { ok: true };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, erro: e.message };
    throw e;
  }
}

/** Remove um insumo da configuração de um produto acabado (lixeira na ordem de produção). Ordens já gravadas não mudam. */
export async function removerInsumoProduto(productId: string, inputId: string): Promise<{ ok: true } | { ok: false; erro: string }> {
  try {
    checarRotina(await usuarioProducao(), "13", "alterar");
    await prisma.productInput.deleteMany({ where: { productId, inputId } });
    revalidatePath("/producao", "layout");
    return { ok: true };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, erro: e.message };
    throw e;
  }
}

/**
 * Altera o custo unitário de um insumo (edição direto na tabela de insumos de /producao/produtos).
 * Vazio = sem custo. Ordens já gravadas mantêm o custo da época.
 */
export async function atualizarCustoInsumo(
  id: string,
  valor: string,
): Promise<{ ok: true; custo: string; custoCampo: string } | { ok: false; erro: string }> {
  try {
    checarRotina(await usuarioProducao(), "13", "alterar");
    const c = parseDecimalBR(String(valor ?? ""), 5);
    if (c !== null && (Number.isNaN(c) || c < 0)) throw new UserError("Informe um custo válido (até 5 casas decimais).");
    const insumo = await prisma.product.findFirst({ where: { id, kind: "INSUMO" } });
    if (!insumo) throw new UserError("Insumo não encontrado.");
    await prisma.product.update({ where: { id }, data: { cost: c } });
    revalidatePath("/producao", "layout");
    return { ok: true, custo: c === null ? "" : custoBR(c), custoCampo: custoCampo(c) };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, erro: e.message };
    throw e;
  }
}

/* ---------- unidades de medida ---------- */

export type ResultadoUnidade = { ok: true; unidade: { id: string; name: string; symbol: string } } | { ok: false; erro: string };

/** Cadastra uma unidade (nome e sigla, em maiúsculas) sem sair da página. */
export async function criarUnidade(nome: string, sigla: string): Promise<ResultadoUnidade> {
  try {
    await usuarioProducao();
    const name = String(nome ?? "").trim().replace(/\s+/g, " ").toLocaleUpperCase("pt-BR");
    const symbol = String(sigla ?? "").trim().replace(/\s+/g, "").toLocaleUpperCase("pt-BR");
    if (name.length < 2) throw new UserError("Informe o nome da unidade.");
    if (!symbol) throw new UserError("Informe a sigla da unidade.");
    if (symbol.length > 10) throw new UserError("Sigla muito longa (máx. 10 caracteres).");
    const existe = await prisma.unit.findFirst({ where: { OR: [{ name }, { symbol }] } });
    if (existe) throw new UserError(existe.symbol === symbol ? `A sigla ${symbol} já está cadastrada.` : `A unidade ${name} já está cadastrada.`);
    const u = await prisma.unit.create({ data: { name, symbol } });
    revalidatePath("/producao", "layout");
    return { ok: true, unidade: { id: u.id, name: u.name, symbol: u.symbol } };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, erro: e.message };
    throw e;
  }
}

/* ---------- ordens de produção ---------- */

/**
 * Lê e valida o formulário da ordem. Aceita quantidades dos insumos configurados no produto e,
 * ao editar mantendo o mesmo produto (ordemId), também dos insumos já lançados na ordem.
 */
async function lerOrdem(fd: FormData, ordemId?: string, produtoAnterior?: string) {
  const number = String(fd.get("number") ?? "").trim();
  const productId = String(fd.get("productId") ?? "");
  const data = String(fd.get("date") ?? "");
  const notes = String(fd.get("notes") ?? "").trim() || null;
  if (!number) throw new UserError("Informe o número da ordem.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new UserError("Informe a data da produção.");
  const produto = await prisma.product.findFirst({
    where: { id: productId, kind: "ACABADO" },
    include: { inputs: { include: { input: true } } },
  });
  if (!produto) throw new UserError("Selecione o produto acabado.");

  const insumos = new Map(produto.inputs.map((pi) => [pi.inputId, pi.input.name]));
  if (ordemId && produtoAnterior === productId) {
    const lancados = await prisma.productionOrderItem.findMany({ where: { productionOrderId: ordemId }, include: { input: true } });
    for (const l of lancados) if (!insumos.has(l.inputId)) insumos.set(l.inputId, l.input.name);
  }

  const items: { inputId: string; quantity: number; unitCost: number | null }[] = [];
  for (const [inputId, nome] of insumos) {
    const q = parseQtd(String(fd.get(`qtd_${inputId}`) ?? ""));
    if (q === null) continue;
    if (Number.isNaN(q) || q < 0) throw new UserError(`Quantidade inválida para ${nome}.`);
    // Custo unitário do insumo nesta ordem (vem preenchido com o custo do cadastro). Vazio = sem custo.
    const c = parseDecimalBR(String(fd.get(`custo_${inputId}`) ?? ""), 5);
    if (c !== null && (Number.isNaN(c) || c < 0)) throw new UserError(`Custo inválido para ${nome}.`);
    if (q > 0) items.push({ inputId, quantity: q, unitCost: c });
  }
  return { number, productId: produto.id, date: new Date(data + "T00:00:00.000Z"), notes, items };
}

const numeroRepetido = (e: unknown, number: string) => {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return new UserError(`Já existe a ordem de produção nº ${number}.`);
  return e;
};

export async function criarOrdemProducao(fd: FormData) {
  const volta = voltar("/producao");
  // Ao criar, esconde o formulário (tira ?nova= da URL); com erro, continua aberto para corrigir.
  const ok = semParam(volta, "nova");
  await run(volta, ok, async () => {
    const user = await usuarioProducao();
    const d = await lerOrdem(fd);
    try {
      await prisma.productionOrder.create({
        data: { number: d.number, productId: d.productId, date: d.date, notes: d.notes, createdById: user.id, items: { create: d.items } },
      });
    } catch (e) {
      throw numeroRepetido(e, d.number);
    }
    return `Ordem de produção nº ${d.number} criada.`;
  });
}

/** Altera uma ordem de produção iniciada (número, produto, data, quantidades e observações). */
export async function atualizarOrdemProducao(fd: FormData) {
  const id = String(fd.get("id") ?? "");
  const volta = voltar("/producao");
  // Ao salvar, sai do modo edição (tira ?editar= da URL).
  const ok = semParam(volta, "editar");
  await run(volta, ok, async () => {
    await usuarioProducao();
    const atual = await prisma.productionOrder.findUnique({ where: { id } });
    if (!atual) throw new UserError("Ordem não encontrada.");
    if (atual.status === "CONCLUIDA") throw new UserError("Ordem concluída não pode ser alterada. Reabra a ordem antes.");
    const d = await lerOrdem(fd, id, atual.productId);
    try {
      await prisma.$transaction([
        prisma.productionOrderItem.deleteMany({ where: { productionOrderId: id } }),
        prisma.productionOrder.update({
          where: { id },
          data: { number: d.number, productId: d.productId, date: d.date, notes: d.notes, items: { create: d.items } },
        }),
      ]);
    } catch (e) {
      throw numeroRepetido(e, d.number);
    }
    return `Ordem de produção nº ${d.number} alterada.`;
  });
}

/** Altera a quantidade de um insumo lançado numa ordem iniciada (edição direto na lista). */
export async function atualizarQtdInsumoOrdem(
  itemId: string,
  valor: string,
): Promise<{ ok: true; qtd: string; qtdCampo: string } | { ok: false; erro: string }> {
  try {
    await usuarioProducao();
    const q = parseQtd(String(valor ?? ""));
    if (q === null || Number.isNaN(q) || q <= 0) throw new UserError("Informe uma quantidade maior que zero.");
    const item = await prisma.productionOrderItem.findUnique({ where: { id: itemId }, include: { productionOrder: true } });
    if (!item) throw new UserError("Insumo não encontrado na ordem.");
    if (item.productionOrder.status === "CONCLUIDA") throw new UserError("Ordem concluída não pode ser alterada. Reabra a ordem antes.");
    await prisma.productionOrderItem.update({ where: { id: itemId }, data: { quantity: q } });
    revalidatePath("/producao", "layout");
    return {
      ok: true,
      qtd: q.toLocaleString("pt-BR", { maximumFractionDigits: 3 }),
      qtdCampo: q.toLocaleString("pt-BR", { maximumFractionDigits: 3, useGrouping: false }),
    };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, erro: e.message };
    throw e;
  }
}

/** Só ADMIN recalcula custos de ordens (vale também para ordens concluídas). */
async function adminProducao() {
  const user = await usuarioProducao();
  if (!user.permissions.includes("ADMIN")) throw new UserError("Só administradores podem atualizar o custo dos insumos da ordem.");
  return user;
}

/** Atualiza o custo de um insumo da ordem com o custo atual do cadastro do insumo (ADMIN). */
export async function atualizarCustoItemOrdem(itemId: string): Promise<{ ok: true; msg: string } | { ok: false; erro: string }> {
  try {
    await adminProducao();
    const item = await prisma.productionOrderItem.findUnique({ where: { id: itemId }, include: { input: true, productionOrder: true } });
    if (!item) throw new UserError("Insumo não encontrado na ordem.");
    if (item.input.cost == null) throw new UserError(`${item.input.name} não tem custo cadastrado.`);
    await prisma.productionOrderItem.update({ where: { id: itemId }, data: { unitCost: item.input.cost } });
    revalidatePath("/producao", "layout");
    return { ok: true, msg: `Custo de ${item.input.name} atualizado para ${custoBR(item.input.cost)} na ordem nº ${item.productionOrder.number}.` };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, erro: e.message };
    throw e;
  }
}

/** Atualiza o custo de todos os insumos da ordem com o custo atual do cadastro (ADMIN). Insumos sem custo cadastrado ficam como estão. */
export async function atualizarCustosOrdem(ordemId: string): Promise<{ ok: true; msg: string } | { ok: false; erro: string }> {
  try {
    await adminProducao();
    const ordem = await prisma.productionOrder.findUnique({ where: { id: ordemId }, include: { items: { include: { input: true } } } });
    if (!ordem) throw new UserError("Ordem não encontrada.");
    const comCusto = ordem.items.filter((i) => i.input.cost != null);
    const semCusto = ordem.items.filter((i) => i.input.cost == null).map((i) => i.input.name);
    if (comCusto.length === 0) throw new UserError("Nenhum insumo desta ordem tem custo cadastrado.");
    await prisma.$transaction(
      comCusto.map((i) => prisma.productionOrderItem.update({ where: { id: i.id }, data: { unitCost: i.input.cost } })),
    );
    revalidatePath("/producao", "layout");
    return {
      ok: true,
      msg:
        `Custos de ${comCusto.length} insumo(s) da ordem nº ${ordem.number} atualizados.` +
        (semCusto.length ? ` Sem custo cadastrado (não alterados): ${semCusto.join(", ")}.` : ""),
    };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, erro: e.message };
    throw e;
  }
}

/** Conclui uma ordem iniciada, gravando o queijo produzido (kg) e o número de peças. */
export async function concluirOrdemProducao(fd: FormData) {
  const volta = voltar("/producao");
  await run(volta, volta, async () => {
    await usuarioProducao();
    const id = String(fd.get("id") ?? "");
    const kg = parseQtd(String(fd.get("producedKg") ?? ""));
    const pecasTxt = String(fd.get("producedPieces") ?? "").trim().replace(/\./g, "");
    const pecas = /^\d+$/.test(pecasTxt) ? Number(pecasTxt) : NaN;
    if (kg === null || Number.isNaN(kg) || kg <= 0) throw new UserError("Informe a quantidade de queijo produzida (kg).");
    if (!Number.isSafeInteger(pecas) || pecas <= 0) throw new UserError("Informe a quantidade de peças produzidas (número inteiro).");
    const atual = await prisma.productionOrder.findUnique({ where: { id } });
    if (!atual) throw new UserError("Ordem não encontrada.");
    if (atual.status === "CONCLUIDA") throw new UserError(`Ordem nº ${atual.number} já está concluída.`);
    await prisma.productionOrder.update({ where: { id }, data: { status: "CONCLUIDA", producedKg: kg, producedPieces: pecas } });
    return `Ordem nº ${atual.number} concluída.`;
  });
}

export async function alterarStatusProducao(fd: FormData) {
  const volta = voltar("/producao");
  await run(volta, volta, async () => {
    const user = await usuarioProducao();
    // Concluir exige kg e peças (concluirOrdemProducao); aqui só se reabre.
    if (fd.get("status") === "CONCLUIDA") throw new UserError("Informe a quantidade produzida para concluir a ordem.");
    if (!podeReabrirProducao(user)) throw new UserError("Você não tem permissão para reabrir ordens de produção.");
    // Ao reabrir, a produção informada na conclusão (kg e peças) é excluída: precisa ser informada de novo ao concluir.
    const o = await prisma.productionOrder.update({
      where: { id: String(fd.get("id")) },
      data: { status: "INICIADA", producedKg: null, producedPieces: null },
    });
    return `Ordem nº ${o.number} reaberta. Quantidade produzida e peças foram excluídas.`;
  });
}

export async function excluirOrdemProducao(fd: FormData) {
  const volta = voltar("/producao");
  await run(volta, volta, async () => {
    const user = await usuarioProducao();
    const o = await prisma.productionOrder.findUnique({ where: { id: String(fd.get("id")) } });
    if (!o) throw new UserError("Ordem não encontrada.");
    if (o.status === "CONCLUIDA" && !podeExcluirProducaoConcluida(user))
      throw new UserError("Você não tem permissão para excluir ordens de produção concluídas.");
    await prisma.productionOrder.delete({ where: { id: o.id } });
    return `Ordem nº ${o.number} excluída.`;
  });
}
