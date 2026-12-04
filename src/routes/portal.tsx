import { createFileRoute, Outlet } from "@tanstack/react-router";
import { COMPANY_SLUG } from "@/lib/company";
// POR-M2: Barlow auto-hospedada (só latin, pesos 300–700); nada de fonte por link externo (CSP font-src 'self' data:).
import "@fontsource/barlow/latin-300.css";
import "@fontsource/barlow/latin-400.css";
import "@fontsource/barlow/latin-500.css";
import "@fontsource/barlow/latin-600.css";
import "@fontsource/barlow/latin-700.css";
import "@/components/portal/portal.css";

export const Route = createFileRoute("/portal")({
  ssr: false,
  head: () => ({ meta: [{ title: "Portal do Parceiro" }, { name: "robots", content: "noindex" }] }),
  component: PortalLayout,
});

function PortalLayout() {
  // Módulo exclusivo do tenant Mowig (build sem slug definido também libera, para o preview).
  if (COMPANY_SLUG && COMPANY_SLUG !== "mowig") {
    return (
      <div className="portal-mowig">
        <div className="portal-centro">
          <div className="portal-cartao">
            <h1>Página não encontrada</h1>
            <p className="portal-sub">Este endereço não existe.</p>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="portal-mowig">
      <Outlet />
    </div>
  );
}
