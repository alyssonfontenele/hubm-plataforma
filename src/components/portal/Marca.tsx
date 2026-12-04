// Portal do Parceiro (J1261) — marca Mowig e casca das telas públicas (entrar, esqueci, definir senha).
// O SVG oficial do logo não está no repositório: por ora, wordmark em texto (Barlow 600, espaçamento largo). Pendência no diário J1261.
import type { ReactNode } from "react";

export const SLOGAN = "A indústria perto de você";

export function LogoMowig() {
  return (
    <span className="portal-logo" role="img" aria-label="Mowig">
      MOWIG
    </span>
  );
}

/** Logo + "PORTAL DO PARCEIRO". `compacta` esconde o nome do portal em telas estreitas (cabeçalho autenticado). */
export function MarcaPortal({ compacta = false }: { compacta?: boolean }) {
  return (
    <span className={`portal-marca${compacta ? " portal-marca-compacta" : ""}`}>
      <LogoMowig />
      <span className="portal-marca-nome">Portal do Parceiro</span>
    </span>
  );
}

export function RodapeMarca() {
  return (
    <footer className="portal-rodape">
      <span className="portal-rodape-slogan">{SLOGAN}</span>
      <span className="portal-rodape-meta">Mowig · Portal do Parceiro</span>
    </footer>
  );
}

/** Casca das telas sem sessão: cabeçalho escuro, conteúdo, rodapé com o slogan. */
export function CascaPublica({
  children,
  larga = false,
}: {
  children: ReactNode;
  larga?: boolean;
}) {
  return (
    <div className="portal-publica">
      <header className="portal-cabecalho">
        <div className="portal-topo">
          <MarcaPortal />
        </div>
      </header>
      <main className={larga ? "portal-entrada-corpo" : "portal-centro"}>{children}</main>
      <RodapeMarca />
    </div>
  );
}
