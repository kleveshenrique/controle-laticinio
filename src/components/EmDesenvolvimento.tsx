import Link from "next/link";

/** Página provisória dos módulos do menu hambúrguer que ainda não foram implementados. */
export function EmDesenvolvimento({ codigo, titulo, descricao }: { codigo: string; titulo: string; descricao?: string }) {
  return (
    <div className="mx-auto max-w-xl rounded-lg border border-line bg-white p-8 text-center">
      <div className="font-mono text-sm text-muted">{codigo}</div>
      <h1 className="mt-1 text-xl font-semibold">{titulo}</h1>
      {descricao && <p className="mt-2 text-sm text-muted">{descricao}</p>}
      <p className="mt-4 inline-block rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-sm text-amber-800">Módulo em desenvolvimento</p>
      <div className="mt-6">
        <Link href="/" className="btn">Voltar ao painel</Link>
      </div>
    </div>
  );
}
