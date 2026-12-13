import { createFileRoute } from "@tanstack/react-router";
import { PortalCasca } from "@/components/portal/PortalCasca";
import { UsuariosLojaPagina } from "@/components/portal/UsuariosLojaPagina";

// J1430 (POR-SEG-2): usuários da loja, só para o GESTOR (o menu só mostra a aba com a capacidade gerirLoja; a API confere de novo).
export const Route = createFileRoute("/portal/usuarios-loja")({
  ssr: false,
  head: () => ({ meta: [{ title: "Usuários da loja — Portal do Parceiro" }] }),
  component: () => (
    <PortalCasca aba="usuarios-loja">
      <UsuariosLojaPagina />
    </PortalCasca>
  ),
});
