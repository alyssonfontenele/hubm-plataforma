import { useCallback } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { MarcaPortal, RodapeMarca } from "@/components/portal/Marca";
import { VerComoSeletor, VerComoSemEquipe } from "@/components/portal/VerComoSeletor";
import { buscarLojasVerComo, isEquipeMowigUser, VerComoErro } from "@/lib/portal-ver-como";

// J1430 (POR-ALC-1): entrada do VER COMO A LOJA pelo login de equipe da Mowig no HubM. A matriz (quem vê qual loja) é do servidor.
export const Route = createFileRoute("/portal/ver-como")({
  ssr: false,
  head: () => ({ meta: [{ title: "Ver como a loja — Portal do Parceiro" }] }),
  component: VerComoRota,
});

function VerComoRota() {
  const { session, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const equipe = isEquipeMowigUser(session?.user);
  const buscar = useCallback(async (q: string) => {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new VerComoErro(401, null, "Sessão expirada. Entre novamente.");
    return buscarLojasVerComo(token, q, { usuario: data.session?.user });
  }, []);

  if (loading) return null;

  return (
    <div className="portal-autenticada">
      <header className="portal-cabecalho">
        <div className="portal-topo">
          <MarcaPortal compacta />
          <div className="portal-topo-direita">
            <span className="portal-loja">Equipe Mowig</span>
            {session && (
              <button
                type="button"
                className="portal-botao portal-botao-topo"
                onClick={() => void signOut().then(() => navigate({ to: "/login", replace: true }))}
              >
                Sair
              </button>
            )}
          </div>
        </div>
      </header>
      <main className="portal-conteudo">
        {equipe ? <VerComoSeletor buscar={buscar} /> : <VerComoSemEquipe />}
      </main>
      <RodapeMarca />
    </div>
  );
}
