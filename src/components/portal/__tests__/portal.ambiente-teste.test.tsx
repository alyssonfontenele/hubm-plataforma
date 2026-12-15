// J1534 (PORTAL-TESTE-1): a casca real do portal com o lojista de teste — faixa AMBIENTE DE TESTE fixa e nenhuma chamada à
// produção; o lojista real não vê a faixa e não chama o Cerne TESTE. Sessões e tokens 100% sintéticos.
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...resto }: Record<string, unknown> & { children?: ReactNode }) => {
    const { activeOptions: _a, params: _p, search: _s, ...attrs } = resto;
    return (
      <a href={String(to)} {...(attrs as object)}>
        {children}
      </a>
    );
  },
  useNavigate: () => vi.fn(),
}));

const sessao: { atual: unknown } = { atual: null };
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ session: sessao.atual, loading: false, signOut: vi.fn(async () => {}) }),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: { session: { access_token: "tok-sintetico", expires_at: Date.now() / 1000 + 3600 } },
      }),
      refreshSession: async () => ({ data: { session: null } }),
    },
  },
}));

import { PortalCasca } from "@/components/portal/PortalCasca";
import { PORTAL_API_URL_PRODUCAO } from "@/lib/portal";

const URL_TESTE = "https://mowig-api-teste-596192369800.southamerica-east1.run.app";
const PROD = new URL(PORTAL_API_URL_PRODUCAO).origin;
const ME = {
  ok: true,
  usuario: { email: "loja@ficticia.example", papel: "GESTOR" },
  capacidades: { verValores: true, cobranca: true, implantar: false, gerirLoja: false },
  cliente: {
    numero: 9001,
    razaoSocial: "Loja Fictícia Ltda",
    nomeFantasia: "Loja Fictícia",
    cnpj: null,
  },
};

let urls: string[];
let proibida: string;

beforeEach(() => {
  urls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (entrada: RequestInfo | URL) => {
      const url = String(entrada);
      urls.push(url);
      if (new URL(url).origin === proibida) throw new Error(`CHAMOU A ORIGEM PROIBIDA: ${url}`);
      return new Response(JSON.stringify(ME), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function montar(app: Record<string, unknown>) {
  sessao.atual = { user: { id: "u-sintetico", app_metadata: app, user_metadata: {} } };
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <PortalCasca aba="pedidos">
        <p>conteúdo</p>
      </PortalCasca>
    </QueryClientProvider>,
  );
}

describe("portal do lojista de teste (J1534)", () => {
  it("faixa AMBIENTE DE TESTE fixa e /me no Cerne TESTE; nada vai à produção", async () => {
    vi.stubEnv("VITE_PORTAL_API_URL_TESTE", URL_TESTE);
    proibida = PROD;
    montar({ tipo: "lojista", ambiente: "teste" });
    expect(screen.getByTestId("faixa-ambiente-teste").textContent).toContain("AMBIENTE DE TESTE");
    expect(await screen.findByText("conteúdo")).toBeTruthy();
    expect(urls).toEqual([`${URL_TESTE}/v1/portal/me`]);
  });

  it("sem a variável: faixa + 'Preparação', e nenhuma chamada sai", async () => {
    proibida = PROD;
    montar({ tipo: "lojista", ambiente: "teste" });
    expect(screen.getByTestId("faixa-ambiente-teste")).toBeTruthy();
    expect(await screen.findByText("Preparação")).toBeTruthy();
    expect(urls).toEqual([]);
  });

  it("lojista real: sem faixa e /me na produção, nunca no Cerne TESTE", async () => {
    vi.stubEnv("VITE_PORTAL_API_URL_TESTE", URL_TESTE);
    proibida = new URL(URL_TESTE).origin;
    montar({ tipo: "lojista" });
    expect(await screen.findByText("conteúdo")).toBeTruthy();
    expect(screen.queryByTestId("faixa-ambiente-teste")).toBeNull();
    await waitFor(() => expect(urls).toEqual([`${PORTAL_API_URL_PRODUCAO}/v1/portal/me`]));
  });
});
