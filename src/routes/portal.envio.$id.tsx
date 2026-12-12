import { createFileRoute } from "@tanstack/react-router";
import { PortalCasca } from "@/components/portal/PortalCasca";
import { EnvioPagina } from "@/components/portal/EnviosPaginas";

// J1308 (CRG-3): um envio — declaração dos coringas, confirmar e histórico.
export const Route = createFileRoute("/portal/envio/$id")({
  ssr: false,
  head: () => ({ meta: [{ title: "Envio — Portal do Parceiro" }] }),
  component: Rota,
});

function Rota() {
  const { id } = Route.useParams();
  const n = Number(id);
  return (
    <PortalCasca aba="envios">
      {Number.isInteger(n) && n > 0 ? (
        <EnvioPagina id={n} />
      ) : (
        <p className="portal-meta">Envio não encontrado.</p>
      )}
    </PortalCasca>
  );
}
