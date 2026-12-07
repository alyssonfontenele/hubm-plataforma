import { createFileRoute } from "@tanstack/react-router";
import { PortalCasca } from "@/components/portal/PortalCasca";
import { PedidosPagina } from "@/components/portal/PedidosPagina";

export const Route = createFileRoute("/portal/")({
  ssr: false,
  head: () => ({ meta: [{ title: "Início — Portal do Parceiro" }] }),
  component: () => (
    <PortalCasca aba="pedidos">
      <PedidosPagina />
    </PortalCasca>
  ),
});
