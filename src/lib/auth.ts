import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { SignJWT, jwtVerify } from "jose";
import { prisma } from "./db";
import { UserError } from "./errors";
import type { PermissionName } from "./permissions";
import { podeVerTela, telaInicial, TELAS, type TelaKey } from "./telas";
import { podeRotina, rotinaPorCodigo, ACOES_ROTINA, type AcaoRotina, type DireitoRotina } from "./menu";

const COOKIE = "session";
const secret = () => new TextEncoder().encode(process.env.AUTH_SECRET);

export async function createSession(userId: string) {
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setExpirationTime("7d")
    .sign(secret());
  cookies().set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export function destroySession() {
  cookies().delete(COOKIE);
}

/** Usuário logado (permissões sempre lidas do banco, então mudanças valem na hora). */
export const getUser = cache(async () => {
  const token = cookies().get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    // Junto vêm os direitos do perfil de acesso (rotinas do menu hambúrguer).
    const user = await prisma.user.findUnique({
      where: { id: String(payload.sub) },
      include: { profile: { select: { name: true, rights: { select: { codigo: true, visualizar: true, incluir: true, alterar: true, excluir: true } } } } },
    });
    return user?.active ? user : null;
  } catch {
    return null;
  }
});

export async function requireUser() {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}

export function can(user: { permissions: string[] }, p: PermissionName) {
  return user.permissions.includes(p) || user.permissions.includes("ADMIN");
}

export async function requirePermission(p: PermissionName) {
  const user = await requireUser();
  if (!can(user, p)) throw new UserError("Você não tem permissão para esta ação.");
  return user;
}

/**
 * Bloqueia a tela se o usuário não tiver acesso a ela (User.telas + permissão da tela):
 * manda para a primeira tela liberada com a mensagem de erro (ou para "/", que mostra o aviso de sem acesso).
 */
export function exigirTela(user: { permissions: string[]; telas: string[] }, key: TelaKey) {
  if (podeVerTela(user, key)) return;
  const tela = TELAS.find((t) => t.key === key)!;
  redirect((telaInicial(user) ?? "/") + "?erro=" + encodeURIComponent(`Você não tem acesso à tela ${tela.label}.`));
}

type UsuarioRotina = { permissions: string[]; telas: string[]; profile?: { name: string; rights: DireitoRotina[] } | null };
const textoRotina = (codigo: string, acao: AcaoRotina) =>
  `Você não tem permissão para ${ACOES_ROTINA.find((a) => a.key === acao)!.label.toLowerCase()} em ${codigo}-${rotinaPorCodigo(codigo)?.label ?? "rotina"}.`;

/** Página de rotina do menu hambúrguer: sem o direito Visualizar, manda para a primeira tela liberada com a mensagem. */
export function exigirRotina(user: UsuarioRotina, codigo: string) {
  if (podeRotina(user, codigo)) return;
  redirect((telaInicial(user) ?? "/") + "?erro=" + encodeURIComponent(textoRotina(codigo, "visualizar")));
}

/**
 * Server action de rotina: sem o direito (Incluir/Alterar/Excluir), erro de regra.
 * Usuário sem perfil segue só as regras que a action já tinha (permissões), como antes dos perfis.
 */
export function checarRotina(user: UsuarioRotina, codigo: string, acao: AcaoRotina) {
  if (!user.profile) return;
  if (!podeRotina(user, codigo, acao)) throw new UserError(textoRotina(codigo, acao));
}
