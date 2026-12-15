// Portal do Parceiro (J661; visual J1261) — casca das telas autenticadas: porta do lojista, /me, menu por capacidades, topo com a loja.
// O menu e os botões seguem `capacidades` de GET /v1/portal/me: botão sem permissão não aparece.
// J1430 (POR-ALC-1): a equipe da Mowig (login Google) entra aqui VENDO COMO A LOJA escolhida em /portal/ver-como: faixa fixa no topo,
// só leitura (botões de ação escondidos; a API recusa escrita com 403) e o recorte da matriz do Cerne decidido no servidor.
import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { isLojistaTeste, isLojistaUser } from "@/lib/portal";
import { MarcaPortal, RodapeMarca } from "@/components/portal/Marca";
import {
  criarPortalApi,
  mensagemDeErro,
  PortalApiErro,
  type PortalApi,
  type PortalMe,
} from "@/lib/portal-api";
import {
  isEquipeMowigUser,
  lerLojaVerComo,
  sairDoVerComo,
  type LojaVerComo,
} from "@/lib/portal-ver-como";

// ---------------------------------------------------------------------------------------------------------------------
// Cliente da API por contexto: o app usa o JWT do Supabase; os testes injetam um dublê.
// ---------------------------------------------------------------------------------------------------------------------
const ApiContext = createContext<PortalApi | null>(null);

export function PortalApiProvider({ api, children }: { api: PortalApi; children: ReactNode }) {
  return <ApiContext.Provider value={api}>{children}</ApiContext.Provider>;
}

export function usePortalApi(): PortalApi {
  const api = useContext(ApiContext);
  if (!api) throw new Error("PortalApiProvider ausente");
  return api;
}

async function tokenAtual(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  const exp = data.session?.expires_at ?? 0;
  // renova quando faltam menos de 30 s: evita um 401 à toa no meio de uma ação
  if (data.session && exp * 1000 - Date.now() < 30_000) {
    const r = await supabase.auth.refreshSession();
    return r.data.session?.access_token ?? null;
  }
  return data.session?.access_token ?? null;
}

// ---------------------------------------------------------------------------------------------------------------------
// /me por contexto
// ---------------------------------------------------------------------------------------------------------------------
const MeContext = createContext<PortalMe | null>(null);

export function PortalMeProvider({ me, children }: { me: PortalMe; children: ReactNode }) {
  return <MeContext.Provider value={me}>{children}</MeContext.Provider>;
}

export function usePortalMe(): PortalMe {
  const me = useContext(MeContext);
  if (!me) throw new Error("PortalMeProvider ausente");
  return me;
}

/** J1430: equipe vendo como a loja = só leitura (toda tela esconde os botões de ação). */
export function useSomenteLeitura(): boolean {
  return useContext(MeContext)?.somenteLeitura === true;
}

/** Vendo como a loja: nenhuma capacidade de ESCREVER (implantar, coleta) chega às telas, seja qual for o papel de leitura. */
export function meParaTela(me: PortalMe): PortalMe {
  if (!me.somenteLeitura) return me;
  return { ...me, capacidades: { ...me.capacidades, implantar: false, coleta: false } };
}

export function nomeDaLoja(me: PortalMe): string {
  return me.cliente.nomeFantasia ?? me.cliente.razaoSocial ?? `Parceiro ${me.cliente.numero}`;
}

// ---------------------------------------------------------------------------------------------------------------------
// Casca
// ---------------------------------------------------------------------------------------------------------------------
type Aba = "pedidos" | "envios" | "cobrancas" | "usuarios-loja" | "usuario";

/** Vendo como a loja só com cobrança e crédito (Financeiro): só Cobranças e Usuário existem. */
function soCobranca(me: PortalMe): boolean {
  return me.verComo?.escopo === "COBRANCA";
}

export function PortalMenu({ me, ativa }: { me: PortalMe; ativa: Aba }) {
  // `exact`: o Link de /portal não pode se dizer ativo em /portal/cobrancas; a aba ativa vem da tela (`ativa`), que também vale
  // para subtelas (pedido, pagamento).
  const classe = (aba: Aba) => `portal-menu-item${ativa === aba ? " portal-menu-ativa" : ""}`;
  const atual = (aba: Aba) => (ativa === aba ? ("page" as const) : undefined);
  return (
    <nav className="portal-menu" aria-label="Portal">
      {!soCobranca(me) && (
        <Link
          to="/portal"
          activeOptions={{ exact: true }}
          className={classe("pedidos")}
          aria-current={atual("pedidos")}
        >
          Início
        </Link>
      )}
      {/* J1308 (CRG-3.7): ENVIOS para quem pode implantar; a liberação da loja (piloto) é conferida na própria tela. */}
      {me.capacidades.implantar && (
        <Link
          to="/portal/envios"
          activeOptions={{ exact: true }}
          className={classe("envios")}
          aria-current={atual("envios")}
        >
          Envios
        </Link>
      )}
      {me.capacidades.cobranca && (
        <Link
          to="/portal/cobrancas"
          activeOptions={{ exact: true }}
          className={classe("cobrancas")}
          aria-current={atual("cobrancas")}
        >
          Cobranças
        </Link>
      )}
      {/* J1430 (POR-SEG-2): USUÁRIOS DA LOJA só para o GESTOR (capacidade gerirLoja). */}
      {me.capacidades.gerirLoja && !soCobranca(me) && (
        <Link
          to="/portal/usuarios-loja"
          activeOptions={{ exact: true }}
          className={classe("usuarios-loja")}
          aria-current={atual("usuarios-loja")}
        >
          Usuários da loja
        </Link>
      )}
      <Link
        to="/portal/usuario"
        activeOptions={{ exact: true }}
        className={classe("usuario")}
        aria-current={atual("usuario")}
      >
        Usuário
      </Link>
    </nav>
  );
}

export function PortalCasca({ aba, children }: { aba: Aba; children: ReactNode }) {
  const { session, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const lojista = isLojistaUser(session?.user);
  // J1430: equipe da Mowig com uma loja escolhida no seletor = VER COMO A LOJA (só leitura).
  const equipe = isEquipeMowigUser(session?.user);
  const verComo: LojaVerComo | null = !lojista && equipe ? lerLojaVerComo() : null;
  const numeroVerComo = verComo?.numero ?? null;
  // J1534 (PORTAL-TESTE-1): o usuário logado decide o destino (lojista de teste → Cerne TESTE; os demais → produção).
  const usuario = session?.user ?? null;
  const teste = isLojistaTeste(usuario);
  const usuarioId = usuario?.id ?? null;
  const api = useMemo(
    () => criarPortalApi(tokenAtual, { usuario, verComoLoja: numeroVerComo }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recria só quando muda a pessoa, o ambiente ou a loja do ver-como
    [usuarioId, teste, numeroVerComo],
  );

  useEffect(() => {
    if (loading) return;
    if (!session) void navigate({ to: "/portal/entrar", replace: true });
    else if (!lojista && equipe && !numeroVerComo)
      void navigate({ to: "/portal/ver-como", replace: true });
    else if (!lojista && !numeroVerComo) void navigate({ to: "/portal/entrar", replace: true });
  }, [loading, session, lojista, equipe, numeroVerComo, navigate]);

  if (loading || (!lojista && !numeroVerComo)) return null;

  return (
    <PortalApiProvider api={api}>
      <CascaAutenticada aba={aba} sair={signOut} verComo={verComo} teste={teste}>
        {children}
      </CascaAutenticada>
    </PortalApiProvider>
  );
}

/** Faixa fixa no topo enquanto a equipe vê como a loja: impossível confundir com o portal da própria loja. */
export function FaixaVerComo({ loja }: { loja: string }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  return (
    <div className="portal-faixa-ver-como" role="status" data-testid="faixa-ver-como">
      <strong>VOCÊ ESTÁ VENDO COMO {loja.toUpperCase()} · SÓ LEITURA</strong>
      <span className="portal-faixa-ver-como-acoes">
        <Link to="/portal/ver-como" className="portal-faixa-ver-como-link">
          Trocar loja
        </Link>
        <button
          type="button"
          className="portal-faixa-ver-como-link"
          onClick={() => {
            sairDoVerComo();
            qc.removeQueries({ queryKey: ["portal"] });
            void navigate({ to: "/portal/ver-como", replace: true });
          }}
        >
          Sair do ver como
        </button>
      </span>
    </div>
  );
}

/** J1534 (PORTAL-TESTE-1): faixa fixa para o lojista de teste — tudo aqui vai para o Cerne TESTE, nada para a produção. */
export function FaixaAmbienteTeste() {
  return (
    <div className="portal-faixa-teste" role="status" data-testid="faixa-ambiente-teste">
      <strong>AMBIENTE DE TESTE</strong>
      <span>Dados fictícios · nada aqui vale para a produção</span>
    </div>
  );
}

function CascaAutenticada({
  aba,
  sair,
  verComo = null,
  teste = false,
  children,
}: {
  aba: Aba;
  sair: () => Promise<void>;
  verComo?: LojaVerComo | null;
  teste?: boolean;
  children: ReactNode;
}) {
  const api = usePortalApi();
  const navigate = useNavigate();
  const consulta = useQuery({
    // a loja do ver-como entra na chave: trocar de loja nunca reaproveita o /me de outra
    queryKey: ["portal", "me", teste ? "teste" : "producao", verComo?.numero ?? "propria"],
    queryFn: () => api.me(),
    retry: false,
    staleTime: 60_000,
  });

  const erro = consulta.error;
  const expirou = erro instanceof PortalApiErro && erro.status === 401;
  useEffect(() => {
    if (expirou) void sair().then(() => navigate({ to: "/portal/entrar", replace: true }));
  }, [expirou, sair, navigate]);

  const meApi = consulta.data;
  const me = meApi ? meParaTela(meApi) : undefined;
  // Financeiro vendo como a loja: só Cobranças e Usuário (o resto a API recusa com 403 VER_COMO_FORA_DO_ESCOPO).
  const foraDoEscopo = !!me && soCobranca(me) && aba !== "cobrancas" && aba !== "usuario";

  return (
    <div
      className={`portal-autenticada${verComo ? " portal-modo-ver-como" : ""}${teste ? " portal-modo-teste" : ""}`}
    >
      {teste && <FaixaAmbienteTeste />}
      {verComo && <FaixaVerComo loja={me ? nomeDaLoja(me) : verComo.nome} />}
      <header className="portal-cabecalho">
        <div className="portal-topo">
          <MarcaPortal compacta />
          <div className="portal-topo-direita">
            {me && <span className="portal-loja">{nomeDaLoja(me)}</span>}
            <button
              type="button"
              className="portal-botao portal-botao-topo"
              onClick={() =>
                void sair().then(() => navigate({ to: "/portal/entrar", replace: true }))
              }
            >
              Sair
            </button>
          </div>
        </div>
        {me && <PortalMenu me={me} ativa={aba} />}
      </header>
      <main className="portal-conteudo">
        {consulta.isPending && <p className="portal-meta">Carregando…</p>}
        {!consulta.isPending &&
          !me &&
          !expirou &&
          (verComo ? <EstadoVerComoSemMe erro={erro} /> : <EstadoSemMe erro={erro} />)}
        {me && foraDoEscopo && (
          <section className="portal-painel" aria-live="polite">
            <h2>Só cobrança e crédito</h2>
            <p className="portal-meta">
              Seu perfil vê desta loja só as cobranças e o crédito.{" "}
              <Link to="/portal/cobrancas" className="portal-link">
                Abrir Cobranças
              </Link>
            </p>
          </section>
        )}
        {me && !foraDoEscopo && <PortalMeProvider me={me}>{children}</PortalMeProvider>}
      </main>
      <RodapeMarca />
    </div>
  );
}

function EstadoVerComoSemMe({ erro }: { erro: unknown }) {
  return (
    <section className="portal-painel" aria-live="polite">
      <h2>Ver como a loja</h2>
      <p className="portal-meta">{mensagemDeErro(erro)}</p>
      <Link to="/portal/ver-como" className="portal-link">
        Escolher outra loja
      </Link>
    </section>
  );
}

function EstadoSemMe({ erro }: { erro: unknown }) {
  const status = erro instanceof PortalApiErro ? erro.status : 0;
  return (
    <section className="portal-painel" aria-live="polite">
      {status === 403 ? (
        <>
          <h2>Acesso</h2>
          <p className="portal-meta">
            Sua conta foi criada, mas ainda não está vinculada a uma loja. Fale com a Mowig.
          </p>
        </>
      ) : (
        <>
          <h2>Preparação</h2>
          <p className="portal-meta">Estamos finalizando o seu acesso. Volte em breve.</p>
        </>
      )}
    </section>
  );
}
