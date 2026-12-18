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
    const tipo = String(fd.get("kind") ?? "");
    const kind: "ACABADO" | "INSUMO" | "PRODUTO" = tipo === "INSUMO" || tipo === "PRODUTO" ? tipo : "ACABADO";
    const active = fd.get("active") === "on";
    const insumos = [...new Set(fd.getAll("insumos").map(String))];
    const derivados = [...new Set(fd.getAll("derivados").map(String))].filter((d) => d !== id);
    // Custo unitário (R$ por unidade, até 5 casas): insumo = custo; produto (derivado) = valor abatido da produção.
    // Só quando o campo vem no formulário.
    const custo = kind !== "ACABADO" && fd.has("cost") ? parseDecimalBR(String(fd.get("cost")), 5) : undefined;
    if (custo !== undefined && custo !== null && (Number.isNaN(custo) || custo < 0))
      throw new UserError(kind === "INSUMO" ? "Custo do insumo inválido." : "Valor unitário do produto inválido.");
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
        // Derivados pré-configurados (produtos do tipo PRODUTO): só para produto acabado.
        if (p.kind === "ACABADO" && fd.has("temDerivados")) {
          await tx.productDerivative.deleteMany({ where: { productId: p.id } });
          if (derivados.length) {
            const validos = await tx.product.findMany({ where: { id: { in: derivados }, kind: "PRODUTO" }, select: { id: true } });
            await tx.productDerivative.createMany({ data: validos.map((v) => ({ productId: p.id, derivativeId: v.id })) });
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
 * Exclui um produto acabado, insumo ou produto (derivado) — **só ADMIN**. A configuração de insumos dos produtos acabados é apagada junto (cascade).
 * Com movimentação (acabado: ordens do produto; insumo: lançamentos em ordens) só exclui com `mesmoAssim` (confirmado na tela):
 * acabado → as ordens de produção dele são excluídas também (com estorno do estoque dos derivados das concluídas);
 * insumo → os lançamentos dele saem das ordens; produto (derivado) → sai das ordens (o estoque e as movimentações dele são apagados junto).
 */
export async function excluirProduto(id: string, mesmoAssim = false): Promise<{ ok: true; msg: string } | { ok: false; erro: string }> {
  try {
    const user = await usuarioProducao();
    if (!user.permissions.includes("ADMIN")) throw new UserError("Só administradores podem excluir produtos e insumos.");
    const p = await prisma.product.findUnique({
      where: { id },
      include: { _count: { select: { productionOrders: true, consumptions: true, derivedIn: true } } },
    });
    if (!p) throw new UserError("Produto não encontrado.");
    // "insumo" = lançado como linha nas ordens (insumo ou produto derivado); acabado = dono das ordens.
    const insumo = p.kind !== "ACABADO";
    const n = p.kind === "INSUMO" ? p._count.consumptions : p.kind === "PRODUTO" ? p._count.derivedIn : p._count.productionOrders;
    if (n > 0 && !mesmoAssim)
      throw new UserError(
        insumo
          ? `${p.name} foi usado em ${n} ${n === 1 ? "ordem" : "ordens"} de produção. Confirme a exclusão mesmo assim.`
          : `${p.name} tem ${n} ${n === 1 ? "ordem" : "ordens"} de produção. Confirme a exclusão mesmo assim.`,
      );
    await prisma.$transaction(async (tx) => {
      // Movimentação: insumo / derivado sai das ordens; produto acabado leva junto as ordens (itens caem em cascade).
      if (p.kind === "INSUMO") await tx.productionOrderItem.deleteMany({ where: { inputId: id } });
      else if (p.kind === "PRODUTO") await tx.productionOrderDerivative.deleteMany({ where: { productId: id } });
      else {
        // Ordens concluídas já movimentaram o estoque (produção, insumos e derivados): estorna antes de excluir.
        const concluidas = await tx.productionOrder.findMany({ where: { productId: id, status: "CONCLUIDA" }, select: { id: true, number: true } });
        for (const o of concluidas) await estornarEstoqueOrdem(tx, o, user.id, `Estorno: ordem de produção nº ${o.number} excluída com o produto ${p.name}`);
        await tx.productionOrder.deleteMany({ where: { productId: id } });
      }
      await tx.product.delete({ where: { id } });
    });
    revalidatePath("/producao", "layout");
    const extra = n === 0 ? "" : insumo ? ` Removido de ${n} ${n === 1 ? "ordem" : "ordens"} de produção.` : ` ${n} ${n === 1 ? "ordem excluída" : "ordens excluídas"} junto.`;
    return { ok: true, msg: `${p.kind === "INSUMO" ? "Insumo" : "Produto"} ${p.name} excluído.${extra}` };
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

/** Adiciona um produto (derivado) à configuração de um produto acabado (botão "+ Derivados" da ordem de produção). */
export async function adicionarDerivadoProduto(productId: string, derivativeId: string): Promise<{ ok: true } | { ok: false; erro: string }> {
  try {
    checarRotina(await usuarioProducao(), "13", "alterar");
    if (productId === derivativeId) throw new UserError("O produto não pode ser derivado dele mesmo.");
    const [produto, derivado] = await Promise.all([
      prisma.product.findFirst({ where: { id: productId, kind: "ACABADO" } }),
      prisma.product.findFirst({ where: { id: derivativeId, kind: "PRODUTO", active: true } }),
    ]);
    if (!produto) throw new UserError("Produto acabado não encontrado.");
    if (!derivado) throw new UserError("Produto derivado não encontrado ou inativo.");
    await prisma.productDerivative.upsert({
      where: { productId_derivativeId: { productId, derivativeId } },
      create: { productId, derivativeId },
      update: {},
    });
    revalidatePath("/producao", "layout");
    return { ok: true };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, erro: e.message };
    throw e;
  }
}

/** Remove um derivado da configuração de um produto acabado (lixeira na ordem de produção). Ordens já gravadas não mudam. */
export async function removerDerivadoProduto(productId: string, derivativeId: string): Promise<{ ok: true } | { ok: false; erro: string }> {
  try {
    checarRotina(await usuarioProducao(), "13", "alterar");
    await prisma.productDerivative.deleteMany({ where: { productId, derivativeId } });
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
    // Insumo (custo) ou produto derivado (valor unitário abatido da produção).
    const insumo = await prisma.product.findFirst({ where: { id, kind: { in: ["INSUMO", "PRODUTO"] } } });
    if (!insumo) throw new UserError("Produto não encontrado.");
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

/* ---------- estoque ---------- */

/**
 * Grava uma movimentação de estoque e atualiza o saldo: `Product.stock` (quantidade na unidade do produto; queijo = kg)
 * e, quando informado, `Product.stockPieces` (nº de peças do produto acabado).
 */
async function movimentar(
  tx: Prisma.TransactionClient,
  d: {
    productId: string;
    tipo: "ENTRADA" | "SAIDA";
    quantidade: Prisma.Decimal | number;
    pecas?: number | null;
    descricao: string;
    ordemId: string;
    userId: string;
  },
) {
  const entrada = d.tipo === "ENTRADA";
  const pecas = d.pecas || null;
  await tx.product.update({
    where: { id: d.productId },
    data: {
      stock: entrada ? { increment: d.quantidade } : { decrement: d.quantidade },
      ...(pecas ? { stockPieces: entrada ? { increment: pecas } : { decrement: pecas } } : {}),
    },
  });
  await tx.stockMovement.create({
    data: {
      productId: d.productId,
      type: d.tipo,
      quantity: d.quantidade,
      pieces: pecas,
      description: d.descricao,
      productionOrderId: d.ordemId,
      createdById: d.userId,
    },
  });
}

/**
 * Movimenta o estoque ao concluir uma ordem: ENTRADA do produto acabado (kg produzidos **e** nº de peças),
 * SAIDA dos insumos consumidos e ENTRADA dos derivados obtidos.
 */
async function lancarEstoqueOrdem(
  tx: Prisma.TransactionClient,
  ordem: { id: string; number: string; productId: string },
  kg: number,
  pecas: number,
  userId: string,
) {
  const base = { ordemId: ordem.id, userId };
  const [itens, derivados] = await Promise.all([
    tx.productionOrderItem.findMany({ where: { productionOrderId: ordem.id } }),
    tx.productionOrderDerivative.findMany({ where: { productionOrderId: ordem.id } }),
  ]);
  await movimentar(tx, { ...base, productId: ordem.productId, tipo: "ENTRADA", quantidade: kg, pecas, descricao: `Produção da ordem nº ${ordem.number}` });
  for (const i of itens)
    await movimentar(tx, { ...base, productId: i.inputId, tipo: "SAIDA", quantidade: i.quantity, descricao: `Consumo na ordem de produção nº ${ordem.number}` });
  for (const d of derivados)
    await movimentar(tx, { ...base, productId: d.productId, tipo: "ENTRADA", quantidade: d.quantity, descricao: `Derivado da ordem de produção nº ${ordem.number}` });
}

/**
 * Estorna o estoque de uma ordem (ao reabrir ou excluir a concluída): pelo saldo (quantidade e peças) das movimentações
 * já gravadas para a ordem, lança o movimento contrário por produto. Ordens concluídas antes do controle de estoque
 * não têm movimentações → nada a estornar. Devolve quantos produtos foram estornados.
 */
async function estornarEstoqueOrdem(tx: Prisma.TransactionClient, ordem: { id: string }, userId: string, descricao: string) {
  const movs = await tx.stockMovement.findMany({
    where: { productionOrderId: ordem.id },
    select: { productId: true, type: true, quantity: true, pieces: true },
  });
  const saldo = new Map<string, { q: Prisma.Decimal; pecas: number }>();
  for (const m of movs) {
    const atual = saldo.get(m.productId) ?? { q: new Prisma.Decimal(0), pecas: 0 };
    const sinal = m.type === "ENTRADA" ? 1 : -1;
    saldo.set(m.productId, { q: sinal > 0 ? atual.q.plus(m.quantity) : atual.q.minus(m.quantity), pecas: atual.pecas + sinal * (m.pieces ?? 0) });
  }
  let n = 0;
  for (const [productId, { q, pecas }] of saldo) {
    if (q.isZero() && pecas === 0) continue;
    // Entradas e saídas de uma ordem andam juntas (kg e peças no mesmo sentido): o sinal define o estorno.
    const positivo = q.isZero() ? pecas > 0 : q.isPositive();
    await movimentar(tx, {
      productId,
      tipo: positivo ? "SAIDA" : "ENTRADA",
      quantidade: q.abs(),
      pecas: Math.abs(pecas),
      descricao,
      ordemId: ordem.id,
      userId,
    });
    n++;
  }
  return n;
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
    include: { inputs: { include: { input: true } }, derivatives: { include: { derivative: true } } },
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

  // Derivados: os configurados no produto e, editando com o mesmo produto, os já lançados na ordem.
  const derivadosOk = new Map(produto.derivatives.map((d) => [d.derivativeId, d.derivative.name]));
  if (ordemId && produtoAnterior === productId) {
    const lancados = await prisma.productionOrderDerivative.findMany({ where: { productionOrderId: ordemId }, include: { product: true } });
    for (const l of lancados) if (!derivadosOk.has(l.productId)) derivadosOk.set(l.productId, l.product.name);
  }
  const derivatives: { productId: string; quantity: number; unitValue: number | null }[] = [];
  for (const [derivId, nome] of derivadosOk) {
    const q = parseQtd(String(fd.get(`dqtd_${derivId}`) ?? ""));
    if (q === null) continue;
    if (Number.isNaN(q) || q < 0) throw new UserError(`Quantidade inválida para o derivado ${nome}.`);
    // Valor unitário do derivado (vem do cadastro do produto). Vazio = não abate o custo.
    const v = parseDecimalBR(String(fd.get(`dval_${derivId}`) ?? ""), 5);
    if (v !== null && (Number.isNaN(v) || v < 0)) throw new UserError(`Valor inválido para o derivado ${nome}.`);
    if (q > 0) derivatives.push({ productId: derivId, quantity: q, unitValue: v });
  }
  return { number, productId: produto.id, date: new Date(data + "T00:00:00.000Z"), notes, items, derivatives };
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
        data: {
          number: d.number,
          productId: d.productId,
          date: d.date,
          notes: d.notes,
          createdById: user.id,
          items: { create: d.items },
          derivatives: { create: d.derivatives },
        },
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
        prisma.productionOrderDerivative.deleteMany({ where: { productionOrderId: id } }),
        prisma.productionOrder.update({
          where: { id },
          data: { number: d.number, productId: d.productId, date: d.date, notes: d.notes, items: { create: d.items }, derivatives: { create: d.derivatives } },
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
    const user = await usuarioProducao();
    const id = String(fd.get("id") ?? "");
    const kg = parseQtd(String(fd.get("producedKg") ?? ""));
    const pecasTxt = String(fd.get("producedPieces") ?? "").trim().replace(/\./g, "");
    const pecas = /^\d+$/.test(pecasTxt) ? Number(pecasTxt) : NaN;
    if (kg === null || Number.isNaN(kg) || kg <= 0) throw new UserError("Informe a quantidade de queijo produzida (kg).");
    if (!Number.isSafeInteger(pecas) || pecas <= 0) throw new UserError("Informe a quantidade de peças produzidas (número inteiro).");
    const atual = await prisma.productionOrder.findUnique({ where: { id } });
    if (!atual) throw new UserError("Ordem não encontrada.");
    if (atual.status === "CONCLUIDA") throw new UserError(`Ordem nº ${atual.number} já está concluída.`);
    await prisma.$transaction(async (tx) => {
      // Só conclui se ainda estiver iniciada (evita entrada dupla no estoque com dois cliques/abas).
      const r = await tx.productionOrder.updateMany({ where: { id, status: "INICIADA" }, data: { status: "CONCLUIDA", producedKg: kg, producedPieces: pecas } });
      if (r.count === 0) throw new UserError(`Ordem nº ${atual.number} já está concluída.`);
      // Estoque: entra o produto acabado, saem os insumos consumidos, entram os derivados.
      await lancarEstoqueOrdem(tx, atual, kg, pecas, user.id);
    });
    return `Ordem nº ${atual.number} concluída. Estoque atualizado (produção, insumos e derivados).`;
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
    const id = String(fd.get("id"));
    const { o, n } = await prisma.$transaction(async (tx) => {
      const atual = await tx.productionOrder.findUnique({ where: { id } });
      if (!atual) throw new UserError("Ordem não encontrada.");
      const r = await tx.productionOrder.updateMany({ where: { id, status: "CONCLUIDA" }, data: { status: "INICIADA", producedKg: null, producedPieces: null } });
      if (r.count === 0) throw new UserError(`Ordem nº ${atual.number} já está iniciada.`);
      // Estorna o estoque movimentado na conclusão (volta a movimentar ao concluir de novo).
      const n = await estornarEstoqueOrdem(tx, atual, user.id, `Estorno: ordem de produção nº ${atual.number} reaberta`);
      return { o: atual, n };
    });
    return `Ordem nº ${o.number} reaberta. Quantidade produzida e peças foram excluídas.${n ? " Movimentação de estoque estornada." : ""}`;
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
    await prisma.$transaction(async (tx) => {
      // Concluída: estorna o estoque movimentado (produção, insumos e derivados) antes de excluir.
      if (o.status === "CONCLUIDA") await estornarEstoqueOrdem(tx, o, user.id, `Estorno: ordem de produção nº ${o.number} excluída`);
      await tx.productionOrder.delete({ where: { id: o.id } });
    });
    return `Ordem nº ${o.number} excluída.`;
  });
}
