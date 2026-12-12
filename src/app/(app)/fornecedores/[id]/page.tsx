import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { can, exigirRotina, exigirTela, requireUser } from "@/lib/auth";
import { podeRotina } from "@/lib/menu";
import { FornecedorForm } from "@/components/FornecedorForm";

export default async function EditarFornecedor({ params, searchParams }: { params: { id: string }; searchParams: { erro?: string } }) {
  const user = await requireUser();
  if (!can(user, "LANCAR")) redirect("/contas?erro=" + encodeURIComponent("Você não tem permissão para gerenciar fornecedores."));
  exigirTela(user, "FORNECEDORES");
  exigirRotina(user, "12");
  const s = await prisma.supplier.findUnique({ where: { id: params.id } });
  if (!s) notFound();
  return (
    <div>
      <h1 className="mb-4 text-lg font-semibold">Editar fornecedor</h1>
      {!podeRotina(user, "12", "alterar") && (
        <p className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">Seu perfil de acesso permite só visualizar fornecedores: alterações não serão gravadas.</p>
      )}
      <div className="card p-4">
        <FornecedorForm
          inicial={{
            id: s.id,
            personType: s.personType,
            document: s.document ?? "",
            name: s.name,
            active: s.active,
            zipCode: s.zipCode ?? "",
            state: s.state ?? "",
            city: s.city ?? "",
            address: s.address ?? "",
            number: s.number ?? "",
            district: s.district ?? "",
            phoneCompany: s.phoneCompany ?? "",
            phoneFinance: s.phoneFinance ?? "",
            phoneCommercial: s.phoneCommercial ?? "",
          }}
        />
      </div>
    </div>
  );
}
