import { createFileRoute } from "@tanstack/react-router";
import { PortalCasca } from "@/components/portal/PortalCasca";
import { EnviosPagina } from "@/components/portal/EnviosPaginas";

// J1308 (CRG-3): envio do projeto e coringa declarado.
export const Route = createFileRoute("/portal/envios")({
  ssr: false,
  head: () => ({ meta: [{ title: "Envios — Portal do Parceiro" }] }),
  component: () => (
    <PortalCasca aba="envios">
      <EnviosPagina />
    </PortalCasca>
  ),
});
