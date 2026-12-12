-- Perfis de acesso dos usuários (Cadastros → 16-Cadastrar Perfil):
-- árvore de rotinas do menu hambúrguer com os direitos Visualizar / Incluir / Alterar / Excluir.
CREATE TABLE "AccessProfile" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccessProfile_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AccessProfile_name_key" ON "AccessProfile"("name");

CREATE TABLE "AccessProfileRight" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "visualizar" BOOLEAN NOT NULL DEFAULT false,
    "incluir" BOOLEAN NOT NULL DEFAULT false,
    "alterar" BOOLEAN NOT NULL DEFAULT false,
    "excluir" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "AccessProfileRight_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AccessProfileRight_profileId_codigo_key" ON "AccessProfileRight"("profileId", "codigo");
ALTER TABLE "AccessProfileRight" ADD CONSTRAINT "AccessProfileRight_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "AccessProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Usuário pode ter um perfil (sem perfil: só as rotinas ligadas a telas já existentes, como antes).
ALTER TABLE "User" ADD COLUMN "profileId" TEXT;
ALTER TABLE "User" ADD CONSTRAINT "User_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "AccessProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
