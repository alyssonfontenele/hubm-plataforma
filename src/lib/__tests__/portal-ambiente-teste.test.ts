// J1534 (PORTAL-TESTE-1): o lojista de teste NUNCA chama a API de produção; o lojista real NUNCA chama a de teste.
// Usuários e tokens 100% sintéticos; o fetch é um dublê que FALHA o teste se a origem proibida for chamada.
import type { User } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buscarPortalMe,
  isLojistaTeste,
  PORTAL_API_URL_PRODUCAO,
  portalApiUrl,
} from "@/lib/portal";
import { criarPortalApi, mensagemDeErro, PortalApiErro, type PortalApi } from "@/lib/portal-api";
import { buscarLojasVerComo } from "@/lib/portal-ver-como";

const URL_TESTE = "https://mowig-api-teste-596192369800.southamerica-east1.run.app";
const PROD = new URL(PORTAL_API_URL_PRODUCAO).origin;

const user = (app: Record<string, unknown>, meta: Record<string, unknown> = {}): User =>
  ({
    id: "u-1",
    app_metadata: app,
    user_metadata: meta,
    aud: "authenticated",
    created_at: "",
  }) as User;
const LOJISTA_TESTE = user({ tipo: "lojista", ambiente: "teste" });
const LOJISTA_REAL = user({ tipo: "lojista" });
const EQUIPE = user({ provider: "google" });

/** fetch dublê: registra as URLs e lança (falha o teste) se a origem proibida for chamada. */
function fetchQueProibe(proibida: string) {
  const urls: string[] = [];
  const impl = vi.fn(async (entrada: RequestInfo | URL) => {
    const url = String(entrada);
    urls.push(url);
    if (new URL(url).origin === proibida) throw new Error(`CHAMOU A ORIGEM PROIBIDA: ${url}`);
    return new Response(JSON.stringify({}), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
  return { impl: impl as unknown as typeof fetch, urls, chamadas: impl };
}

/** Exercita todas as rotas do portal (leitura e escrita) do cliente. */
async function exercitarTudo(api: PortalApi) {
  const chamadas: Array<() => Promise<unknown>> = [
    () => api.me(),
    () => api.quadro(),
    () => api.pedido(1),
    () => api.cobrancas(),
    () => api.cobravel(),
    () => api.cobranca(1),
    () => api.situacao(1),
    () => api.pagar(1, "PIX", "chave-12345678"),
    () => api.coletas(),
    () => api.slots(),
    () => api.solicitarColeta({} as never, "chave-12345678"),
    () => api.cancelarColeta(1, null, "chave-12345678"),
    () => api.baixarDocumento(1, 1),
    () => api.situacaoEnvios(),
    () => api.envios(),
    () => api.criarEnvio({} as never, "chave-12345678"),
    () => api.usuarios(),
  ];
  const erros: unknown[] = [];
  for (const c of chamadas) {
    try {
      await c();
    } catch (e) {
      erros.push(e);
    }
  }
  return { total: chamadas.length, erros };
}

beforeEach(() => vi.unstubAllEnvs());
afterEach(() => vi.unstubAllEnvs());

describe("portalApiUrl — a única fonte da URL do portal", () => {
  it("lojista de teste com a variável → Cerne TESTE", () => {
    expect(portalApiUrl(LOJISTA_TESTE, { VITE_PORTAL_API_URL_TESTE: `${URL_TESTE}/` })).toBe(
      URL_TESTE,
    );
  });

  it("lojista de teste SEM a variável (ou inválida) → null (em preparação), nunca a produção", () => {
    expect(portalApiUrl(LOJISTA_TESTE, {})).toBeNull();
    expect(portalApiUrl(LOJISTA_TESTE, { VITE_PORTAL_API_URL_TESTE: "" })).toBeNull();
    expect(
      portalApiUrl(LOJISTA_TESTE, { VITE_PORTAL_API_URL_TESTE: "http://inseguro.example" }),
    ).toBeNull();
    expect(portalApiUrl(LOJISTA_TESTE, { VITE_PORTAL_API_URL_TESTE: "https://" })).toBeNull();
  });

  it("variável de teste apontando para a produção por engano → null", () => {
    expect(
      portalApiUrl(LOJISTA_TESTE, { VITE_PORTAL_API_URL_TESTE: PORTAL_API_URL_PRODUCAO }),
    ).toBeNull();
    expect(
      portalApiUrl(LOJISTA_TESTE, {
        VITE_PORTAL_API_URL_TESTE: "https://mowig-api-596192369800.southamerica-east1.run.app/x",
      }),
    ).toBeNull();
  });

  it("lojista real, equipe e sem sessão → produção, mesmo com a variável de teste definida", () => {
    const env = { VITE_PORTAL_API_URL_TESTE: URL_TESTE };
    expect(portalApiUrl(LOJISTA_REAL, env)).toBe(PORTAL_API_URL_PRODUCAO);
    expect(portalApiUrl(EQUIPE, env)).toBe(PORTAL_API_URL_PRODUCAO);
    expect(portalApiUrl(null, env)).toBe(PORTAL_API_URL_PRODUCAO);
  });

  it("a marca só vale em app_metadata (servidor); user_metadata (editável pelo próprio usuário) não conta", () => {
    expect(isLojistaTeste(LOJISTA_TESTE)).toBe(true);
    expect(isLojistaTeste(user({ tipo: "lojista" }, { ambiente: "teste" }))).toBe(false);
    expect(isLojistaTeste(user({ ambiente: "teste" }))).toBe(false); // não é lojista
    expect(isLojistaTeste(user({ tipo: "lojista", ambiente: "TESTE" }))).toBe(false);
  });
});

describe("lojista de teste nunca chama a produção", () => {
  it("com a variável: TODAS as rotas vão ao Cerne TESTE e nenhuma à produção", async () => {
    vi.stubEnv("VITE_PORTAL_API_URL_TESTE", URL_TESTE);
    const f = fetchQueProibe(PROD);
    const api = criarPortalApi(async () => "tok-sintetico", {
      usuario: LOJISTA_TESTE,
      fetchImpl: f.impl,
    });
    const { total, erros } = await exercitarTudo(api);
    expect(f.urls.length).toBe(total);
    expect(f.urls.every((u) => u.startsWith(`${URL_TESTE}/v1/portal/`))).toBe(true);
    expect(erros.some((e) => String((e as Error).message).includes("PROIBIDA"))).toBe(false);
  });

  it("sem a variável: nenhuma chamada sai; todas dão 503 'portal de teste em preparação'", async () => {
    const f = fetchQueProibe(PROD);
    const api = criarPortalApi(async () => "tok-sintetico", {
      usuario: LOJISTA_TESTE,
      fetchImpl: f.impl,
    });
    const { total, erros } = await exercitarTudo(api);
    expect(f.chamadas).not.toHaveBeenCalled();
    expect(erros).toHaveLength(total);
    for (const e of erros) {
      expect(e).toBeInstanceOf(PortalApiErro);
      expect((e as PortalApiErro).status).toBe(503);
      expect((e as PortalApiErro).codigo).toBe("PORTAL_TESTE_EM_PREPARACAO");
    }
    expect(mensagemDeErro(erros[0])).toMatch(/em preparação/i);
  });

  it("buscarPortalMe do lojista de teste sem a variável = em preparação, sem chamada", async () => {
    const f = fetchQueProibe(PROD);
    expect(await buscarPortalMe("tok", LOJISTA_TESTE, f.impl)).toEqual({ estado: "em-preparacao" });
    expect(f.chamadas).not.toHaveBeenCalled();
  });

  it("buscarPortalMe do lojista de teste com a variável vai ao Cerne TESTE", async () => {
    vi.stubEnv("VITE_PORTAL_API_URL_TESTE", URL_TESTE);
    const f = fetchQueProibe(PROD);
    expect((await buscarPortalMe("tok", LOJISTA_TESTE, f.impl)).estado).toBe("ok");
    expect(f.urls).toEqual([`${URL_TESTE}/v1/portal/me`]);
  });
});

describe("lojista real nunca chama a de teste", () => {
  it("TODAS as rotas vão à produção, mesmo com a variável de teste definida", async () => {
    vi.stubEnv("VITE_PORTAL_API_URL_TESTE", URL_TESTE);
    const f = fetchQueProibe(new URL(URL_TESTE).origin);
    const api = criarPortalApi(async () => "tok-sintetico", {
      usuario: LOJISTA_REAL,
      fetchImpl: f.impl,
    });
    const { total, erros } = await exercitarTudo(api);
    expect(f.urls.length).toBe(total);
    expect(f.urls.every((u) => u.startsWith(`${PORTAL_API_URL_PRODUCAO}/v1/portal/`))).toBe(true);
    expect(erros.some((e) => String((e as Error).message).includes("PROIBIDA"))).toBe(false);
  });

  it("buscarPortalMe e o VER COMO A LOJA (equipe) seguem na produção", async () => {
    vi.stubEnv("VITE_PORTAL_API_URL_TESTE", URL_TESTE);
    const f = fetchQueProibe(new URL(URL_TESTE).origin);
    await buscarPortalMe("tok", LOJISTA_REAL, f.impl);
    await buscarLojasVerComo("tok", "", { usuario: EQUIPE, fetchImpl: f.impl });
    expect(f.urls.every((u) => new URL(u).origin === PROD)).toBe(true);
    expect(f.urls).toHaveLength(2);
  });
});
