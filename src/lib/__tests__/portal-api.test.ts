// Portal Mowig (J661) — cliente da API e regras de apresentação. Dados sintéticos.
import { describe, it, expect, vi } from "vitest";
import {
  brlDeCentavos,
  brlDeTexto,
  centavosDeEntrada,
  criarPortalApi,
  dataBr,
  mensagemDeErro,
  novaChaveIdempotencia,
  podeNovaVersao,
  podePagar,
  PortalApiErro,
  previaTotais,
  situacaoTerminal,
  tomDaSituacao,
} from "@/lib/portal-api";

const norm = (s: string) => s.replace(/ /g, " ");

function respostaJson(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("dinheiro", () => {
  it("formata centavos e reais em texto no padrão brasileiro", () => {
    expect(norm(brlDeCentavos(123456))).toBe("R$ 1.234,56");
    expect(norm(brlDeCentavos(0))).toBe("R$ 0,00");
    expect(norm(brlDeTexto("1234.50"))).toBe("R$ 1.234,50");
    expect(brlDeTexto(null)).toBe("—");
    expect(brlDeTexto("abc")).toBe("—");
  });

  it("centavosDeEntrada converte sem ponto flutuante e rejeita lixo", () => {
    expect(centavosDeEntrada("")).toBe(0);
    expect(centavosDeEntrada("150")).toBe(15000);
    expect(centavosDeEntrada("150,5")).toBe(15050);
    expect(centavosDeEntrada("1.234,56")).toBe(123456);
    expect(centavosDeEntrada("R$ 10,00")).toBe(1000);
    expect(centavosDeEntrada("0,07")).toBe(7);
    expect(centavosDeEntrada("19,99")).toBe(1999); // 19.99*100 = 1998.999… em float
    expect(centavosDeEntrada("-5")).toBeNull();
    expect(centavosDeEntrada("1,234")).toBeNull();
    expect(centavosDeEntrada("12a")).toBeNull();
    expect(centavosDeEntrada("1.23")).toBeNull();
  });

  it("previaTotais limita o crédito ao bruto e nunca deixa líquido negativo", () => {
    const pedidos = [{ valorCentavos: 10000 }, { valorCentavos: 5050 }];
    expect(previaTotais(pedidos, 0)).toEqual({
      brutoCentavos: 15050,
      creditoCentavos: 0,
      liquidoCentavos: 15050,
    });
    expect(previaTotais(pedidos, 5000)).toEqual({
      brutoCentavos: 15050,
      creditoCentavos: 5000,
      liquidoCentavos: 10050,
    });
    expect(previaTotais(pedidos, 99999)).toEqual({
      brutoCentavos: 15050,
      creditoCentavos: 15050,
      liquidoCentavos: 0,
    });
    expect(previaTotais(pedidos, -10).creditoCentavos).toBe(0);
    expect(previaTotais([], 100)).toEqual({
      brutoCentavos: 0,
      creditoCentavos: 0,
      liquidoCentavos: 0,
    });
  });

  it("datas ISO viram dd/mm/aaaa", () => {
    expect(dataBr("2026-11-16")).toBe("16/11/2026");
    expect(dataBr("2026-11-16T10:00:00Z")).toBe("16/11/2026");
    expect(dataBr(null)).toBe("—");
    expect(dataBr("lixo")).toBe("—");
  });
});

describe("regras de situação", () => {
  it("só PAGA, VENCIDA, CANCELADA e SUBSTITUIDA encerram a consulta", () => {
    expect(situacaoTerminal("AGUARDANDO")).toBe(false);
    expect(situacaoTerminal("PAGA_AGUARDANDO_CREDITO")).toBe(false);
    expect(situacaoTerminal("EM_ANALISE")).toBe(false);
    for (const s of ["PAGA", "VENCIDA", "CANCELADA", "SUBSTITUIDA"] as const)
      expect(situacaoTerminal(s)).toBe(true);
  });

  it("nova versão só de ABERTA, VENCIDA, CANCELADA; pagar só de ABERTA com valor", () => {
    expect(podeNovaVersao("ABERTA")).toBe(true);
    expect(podeNovaVersao("VENCIDA")).toBe(true);
    expect(podeNovaVersao("CANCELADA")).toBe(true);
    expect(podeNovaVersao("PAGA")).toBe(false);
    expect(podeNovaVersao("SUBSTITUIDA")).toBe(false);
    expect(podeNovaVersao("EM_ANALISE")).toBe(false);
    expect(podePagar({ situacao: "ABERTA", liquidoCentavos: 100 })).toBe(true);
    expect(podePagar({ situacao: "ABERTA", liquidoCentavos: 0 })).toBe(false);
    expect(podePagar({ situacao: "PAGA", liquidoCentavos: 100 })).toBe(false);
  });

  it("tom da pílula", () => {
    expect(tomDaSituacao("PAGA")).toBe("ok");
    expect(tomDaSituacao("VENCIDA")).toBe("critico");
    expect(tomDaSituacao("ABERTA")).toBe("atencao");
    expect(tomDaSituacao("SUBSTITUIDA")).toBe("neutro");
  });
});

describe("mensagens de erro", () => {
  it("usa o texto humano por código e nunca vaza texto técnico em erro 5xx", () => {
    expect(mensagemDeErro(new PortalApiErro(422, "CREDITO_INSUFICIENTE", "x"))).toMatch(/crédito/i);
    expect(mensagemDeErro(new PortalApiErro(409, "PEDIDOS_MUDARAM", "x"))).toMatch(/nova versão/i);
    expect(mensagemDeErro(new PortalApiErro(403, null, "x"))).toMatch(/permissão/i);
    expect(mensagemDeErro(new PortalApiErro(500, null, "stack trace interno"))).not.toMatch(
      /stack/,
    );
    expect(mensagemDeErro(new Error("qualquer"))).toBe(
      "Não foi possível concluir. Tente novamente.",
    );
  });
});

describe("chave de idempotência", () => {
  it("gera valores diferentes e aceitos pela API (8–200 caracteres [A-Za-z0-9_.:-])", () => {
    const a = novaChaveIdempotencia();
    const b = novaChaveIdempotencia();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9_.:-]{8,200}$/);
  });
});

describe("criarPortalApi", () => {
  const BASE = "https://api.exemplo.test";

  it("manda o JWT no Authorization e usa a base + /v1/portal", async () => {
    const f = vi.fn(async () => respostaJson({ ok: true }));
    const api = criarPortalApi(async () => "jwt-sintetico", {
      baseUrl: `${BASE}/`,
      fetchImpl: f as unknown as typeof fetch,
    });
    await api.quadro();
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${BASE}/v1/portal/pedidos`);
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer jwt-sintetico");
    expect(init.method).toBe("GET");
  });

  it("sem sessão não chama a rede e dá 401", async () => {
    const f = vi.fn();
    const api = criarPortalApi(async () => null, {
      baseUrl: BASE,
      fetchImpl: f as unknown as typeof fetch,
    });
    await expect(api.me()).rejects.toMatchObject({ status: 401 });
    expect(f).not.toHaveBeenCalled();
  });

  it("POST leva Idempotency-Key e SÓ pedidos + creditoCentavos no corpo", async () => {
    const f = vi.fn(async () => respostaJson({ ok: true, cobranca: { id: 1 } }, 201));
    const api = criarPortalApi(async () => "t", {
      baseUrl: BASE,
      fetchImpl: f as unknown as typeof fetch,
    });
    await api.criarCobranca({ pedidos: [10, 11], creditoCentavos: 500 }, "chave-123456");
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${BASE}/v1/portal/cobrancas`);
    expect(init.method).toBe("POST");
    const h = init.headers as Record<string, string>;
    expect(h["Idempotency-Key"]).toBe("chave-123456");
    expect(h["Content-Type"]).toBe("application/json");
    expect(JSON.parse(init.body as string)).toEqual({ pedidos: [10, 11], creditoCentavos: 500 });
  });

  it("aceita a Cobranca solta ou embrulhada em `cobranca`", async () => {
    const solta = { id: 7, numero: "P-2026-000007" };
    const f1 = vi.fn(async () => respostaJson(solta, 201));
    const f2 = vi.fn(async () => respostaJson({ ok: true, cobranca: solta }, 201));
    const a1 = criarPortalApi(async () => "t", {
      baseUrl: BASE,
      fetchImpl: f1 as unknown as typeof fetch,
    });
    const a2 = criarPortalApi(async () => "t", {
      baseUrl: BASE,
      fetchImpl: f2 as unknown as typeof fetch,
    });
    expect((await a1.criarCobranca({ pedidos: [1] }, "chave-123456")).id).toBe(7);
    expect((await a2.novaVersao(7, { pedidos: [1] }, "chave-123456")).id).toBe(7);
  });

  it("pagar manda { forma } em /cobrancas/:id/pagar", async () => {
    const f = vi.fn(async () => respostaJson({ ok: true }));
    const api = criarPortalApi(async () => "t", {
      baseUrl: BASE,
      fetchImpl: f as unknown as typeof fetch,
    });
    await api.pagar(42, "PIX", "chave-123456");
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${BASE}/v1/portal/cobrancas/42/pagar`);
    expect(JSON.parse(init.body as string)).toEqual({ forma: "PIX" });
  });

  it("traduz o erro da API em PortalApiErro (status + código + texto)", async () => {
    const f = vi.fn(async () =>
      respostaJson({ ok: false, codigo: "CREDITO_INSUFICIENTE", erro: "sem saldo" }, 422),
    );
    const api = criarPortalApi(async () => "t", {
      baseUrl: BASE,
      fetchImpl: f as unknown as typeof fetch,
    });
    await expect(api.criarCobranca({ pedidos: [1] }, "chave-123456")).rejects.toMatchObject({
      status: 422,
      codigo: "CREDITO_INSUFICIENTE",
      message: "sem saldo",
    });
  });

  it("falha de rede e corpo que não é JSON viram erros tratáveis", async () => {
    const rede = criarPortalApi(async () => "t", {
      baseUrl: BASE,
      fetchImpl: (async () => {
        throw new TypeError("Failed to fetch");
      }) as unknown as typeof fetch,
    });
    await expect(rede.me()).rejects.toMatchObject({ status: 0 });
    const html = criarPortalApi(async () => "t", {
      baseUrl: BASE,
      fetchImpl: (async () =>
        new Response("<html>502</html>", { status: 502 })) as unknown as typeof fetch,
    });
    await expect(html.me()).rejects.toMatchObject({ status: 502 });
  });
});

describe("envios e coringa · contrato v1.1 (J1307 → J1308)", () => {
  it("opções do coringa: código no caminho, codificado; busca e limite na query", async () => {
    const fetchImpl = vi.fn(async () =>
      respostaJson({ ok: true, coringa: "CUR.COR.18.012", opcoes: [], proximoCursor: null }),
    );
    const api = criarPortalApi(async () => "jwt-teste", {
      baseUrl: "https://api.exemplo.test/v1/portal",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    await api.opcoesCoringa("CUR.COR.18.012", " gian ");
    const url = String((fetchImpl.mock.calls[0] as unknown[])[0]);
    expect(url).toContain("/envios/coringa/CUR.COR.18.012/opcoes?");
    expect(url).toContain("busca=gian");
    expect(url).not.toContain("coringa=");
    await api.opcoesCoringa("A/B C");
    expect(String((fetchImpl.mock.calls[1] as unknown[])[0])).toContain(
      "/envios/coringa/A%2FB%20C/opcoes?",
    );
  });
  it("catálogo: disponível com coringas; indisponível vira aviso, nunca erro", async () => {
    const respostas = [
      respostaJson({ ok: true, regra_versao: 3, coringas: [{ codigo: "CUR.COR.18.012" }] }),
      respostaJson({ ok: true, disponivel: false, coringas: [], aviso: "Regra em ajuste." }),
    ];
    const fetchImpl = vi.fn(async () => respostas.shift()!);
    const api = criarPortalApi(async () => "jwt-teste", {
      baseUrl: "https://api.exemplo.test/v1/portal",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const a = await api.catalogoCoringa();
    expect(a.disponivel).toBe(true);
    expect(a.coringas).toHaveLength(1);
    expect(a.aviso).toBeNull();
    const b = await api.catalogoCoringa();
    expect(b).toEqual({ disponivel: false, coringas: [], aviso: "Regra em ajuste." });
  });
});

describe("envios · contrato v2 (J1364, bloco provisório)", () => {
  function apiCom(respostas: Response[]) {
    const fetchImpl = vi.fn(async () => respostas.shift()!);
    const api = criarPortalApi(async () => "jwt-teste", {
      baseUrl: "https://api.exemplo.test",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    return { api, fetchImpl };
  }
  const chamada = (f: ReturnType<typeof vi.fn>, i: number) => {
    const [url, init] = f.mock.calls[i] as [string, RequestInit];
    return {
      url: String(url),
      metodo: init.method,
      corpo: init.body ? JSON.parse(String(init.body)) : undefined,
      headers: init.headers as Record<string, string>,
    };
  };

  it("derivação: POST com { coringa, padrao } e devolve os itens", async () => {
    const itens = [
      {
        tipo: "CHAPA",
        medida: "18",
        de: "C",
        para: "P",
        para_descricao: "Padrão 18",
        sem_equivalente: false,
      },
    ];
    const { api, fetchImpl } = apiCom([
      respostaJson({ ok: true, coringa: "C", padrao: "P", itens }),
    ]);
    const r = await api.derivacaoCoringa("C", "P");
    expect(r.itens).toEqual(itens);
    const c = chamada(fetchImpl, 0);
    expect(c.url).toBe("https://api.exemplo.test/v1/portal/envios/coringa/derivacao");
    expect(c.metodo).toBe("POST");
    expect(c.corpo).toEqual({ coringa: "C", padrao: "P" });
  });
  it("criar envio: POST /envios com Idempotency-Key e o código vem da resposta (o navegador não gera)", async () => {
    const { api, fetchImpl } = apiCom([
      respostaJson(
        {
          ok: true,
          envio: {
            id: 7,
            situacao: "RASCUNHO",
            nome_arquivo: "A.promob",
            codigo_envio: "7K2M9QX4B",
            declaracao: [],
          },
        },
        201,
      ),
    ]);
    const e = await api.criarEnvio(
      { nome_arquivo: "A.promob", tem_coringa: false, tipo: "VENDA" },
      "chave-teste-123",
    );
    expect(e.codigo_envio).toBe("7K2M9QX4B");
    const c = chamada(fetchImpl, 0);
    expect(c.url).toBe("https://api.exemplo.test/v1/portal/envios");
    expect(c.headers["Idempotency-Key"]).toBe("chave-teste-123");
    expect(c.corpo).toEqual({ nome_arquivo: "A.promob", tem_coringa: false, tipo: "VENDA" });
    expect(c.corpo).not.toHaveProperty("codigo_envio");
  });
  it("envio antigo (v1) vira v2 sem inventar código: cabeçalho a partir da OC, declaração com campos nulos", async () => {
    const { api } = apiCom([
      respostaJson({
        ok: true,
        envio: {
          id: 3,
          situacao: "CONFIRMADO",
          nome_arquivo: "B.promob",
          ordem_compra: "OC 9",
          declaracao: [{ coringa: "C" }],
        },
      }),
    ]);
    const e = await api.envio(3);
    expect(e.codigo_envio).toBeNull();
    expect(e.cabecalho).toEqual({
      ordem_compra: "OC 9",
      tipo: null,
      observacao: null,
      consumidor_final: null,
    });
    expect(e.emissor).toBeNull();
    expect(e.declaracao[0]).toMatchObject({
      padrao: null,
      padrao_descricao: null,
      outro_padrao: null,
      derivados: [],
    });
  });
  it("declaração: PUT /envios/:id/coringa; confirmar: POST com {} e chave", async () => {
    const env = { id: 5, situacao: "RASCUNHO", nome_arquivo: "C.promob", declaracao: [] };
    const { api, fetchImpl } = apiCom([
      respostaJson({ ok: true, envio: env }),
      respostaJson({ ok: true, envio: env }),
    ]);
    await api.salvarDeclaracao(5, {
      tem_coringa: true,
      linhas: [{ coringa: "C", outro_padrao: "Texto" }],
      versao: 2,
    });
    await api.confirmarEnvio(5, "chave-teste-456");
    const a = chamada(fetchImpl, 0);
    expect([a.url, a.metodo]).toEqual([
      "https://api.exemplo.test/v1/portal/envios/5/coringa",
      "PUT",
    ]);
    expect(a.corpo).toEqual({
      tem_coringa: true,
      linhas: [{ coringa: "C", outro_padrao: "Texto" }],
      versao: 2,
    });
    const b = chamada(fetchImpl, 1);
    expect([b.url, b.metodo, b.corpo]).toEqual([
      "https://api.exemplo.test/v1/portal/envios/5/confirmar",
      "POST",
      {},
    ]);
    expect(b.headers["Idempotency-Key"]).toBe("chave-teste-456");
  });
});
