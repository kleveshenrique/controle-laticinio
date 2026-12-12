"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { checarRotina, requireUser } from "@/lib/auth";
import { podeExcluirProducaoConcluida, podeReabrirProducao, podeVerTela } from "@/lib/telas";
import { run } from "@/lib/action";
import { UserError } from "@/lib/errors";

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
    const kind = fd.get("kind") === "INSUMO" ? "INSUMO" : "ACABADO";
    const active = fd.get("active") === "on";
    const insumos = [...new Set(fd.getAll("insumos").map(String))];
    if (name.length < 2) throw new UserError("Informe o nome do produto.");
    if (!unit) throw new UserError("Selecione a unidade.");
    if (!(await prisma.unit.findUnique({ where: { symbol: unit } }))) throw new UserError(`Unidade ${unit} não cadastrada.`);
    try {
      await prisma.$transaction(async (tx) => {
        const dados = { name, unit, kind, active } as const;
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

  const items: { inputId: string; quantity: number }[] = [];
  for (const [inputId, nome] of insumos) {
    const q = parseQtd(String(fd.get(`qtd_${inputId}`) ?? ""));
    if (q === null) continue;
    if (Number.isNaN(q) || q < 0) throw new UserError(`Quantidade inválida para ${nome}.`);
    if (q > 0) items.push({ inputId, quantity: q });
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
    // Mantém kg e peças: vêm preenchidos no modal ao concluir de novo.
    const o = await prisma.productionOrder.update({ where: { id: String(fd.get("id")) }, data: { status: "INICIADA" } });
    return `Ordem nº ${o.number} reaberta.`;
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
