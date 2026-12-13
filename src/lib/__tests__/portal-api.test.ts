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
  ROTULO_SITUACAO_COBRANCA,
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

  it("J1365 (POR-SEG-3): AGUARDANDO_APROVACAO e RECUSADA — sem PAGAR, nova versão permitida, RECUSADA encerra a consulta", () => {
    expect(podePagar({ situacao: "AGUARDANDO_APROVACAO", liquidoCentavos: 100 })).toBe(false);
    expect(podePagar({ situacao: "RECUSADA", liquidoCentavos: 100 })).toBe(false);
    expect(podeNovaVersao("AGUARDANDO_APROVACAO")).toBe(true);
    expect(podeNovaVersao("RECUSADA")).toBe(true);
    expect(situacaoTerminal("AGUARDANDO_APROVACAO")).toBe(false);
    expect(situacaoTerminal("RECUSADA")).toBe(true);
    expect(tomDaSituacao("AGUARDANDO_APROVACAO")).toBe("atencao");
    expect(tomDaSituacao("RECUSADA")).toBe("critico");
    expect(ROTULO_SITUACAO_COBRANCA.AGUARDANDO_APROVACAO).toBe(
      "Aguardando aprovação do Financeiro",
    );
    expect(ROTULO_SITUACAO_COBRANCA.RECUSADA).toBe("Crédito recusado");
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

describe("envios · contrato v2 (J1363 → J1364)", () => {
  function apiCom(respostas: Response[]) {
    const fetchImpl = vi.fn(async () => respostas.shift()!);
    const api = criarPortalApi(async () => "jwt-teste", {
      baseUrl: "https://api.exemplo.test",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    return { api, fetchImpl };
  }
  function chamada(f: ReturnType<typeof vi.fn>, i: number) {
    const [url, init] = f.mock.calls[i] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    const corpoJson =
      typeof init.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
    return { url: String(url), metodo: init.method, corpoJson, body: init.body, headers };
  }
  const BASE = "https://api.exemplo.test/v1/portal";
  const ENV = { id: 5, situacao: "RASCUNHO", nome_arquivo: "C.promob", declaracao: [] };

  it("padrões: GET /envios/coringa/padroes; cadastro vazio chega como padroes [] e OUTRO PADRÃO ligado", async () => {
    const { api, fetchImpl } = apiCom([
      respostaJson({
        ok: true,
        disponivel: true,
        coringas: [{ coringa: "012", nome: "CURINGA 2", grupo: "1", itens: [], padroes: [] }],
      }),
    ]);
    const r = await api.padroesCoringa();
    expect(chamada(fetchImpl, 0).url).toBe(`${BASE}/envios/coringa/padroes`);
    expect(r.disponivel).toBe(true);
    expect(r.coringas[0].padroes).toEqual([]);
    expect(r.coringas[0].outro_padrao).toBe(true);
  });
  it("criar: POST /envios com Idempotency-Key; o código vem da resposta (o navegador não gera)", async () => {
    const { api, fetchImpl } = apiCom([
      respostaJson({ ok: true, envio: { ...ENV, codigo_envio: "7K2MX9QAR" } }, 201),
    ]);
    const e = await api.criarEnvio(
      { nome_arquivo: "C", tem_coringa: false, tipo: "VENDA", consumidor_final: false },
      "chave-teste-123",
    );
    expect(e.codigo_envio).toBe("7K2MX9QAR");
    const c = chamada(fetchImpl, 0);
    expect([c.url, c.metodo]).toEqual([`${BASE}/envios`, "POST"]);
    expect(c.headers["Idempotency-Key"]).toBe("chave-teste-123");
    expect(c.corpoJson).toEqual({
      nome_arquivo: "C",
      tem_coringa: false,
      tipo: "VENDA",
      consumidor_final: false,
    });
  });
  it("envio v1.1 ganha os campos v2 vazios, sem inventar código", async () => {
    const { api } = apiCom([respostaJson({ ok: true, envio: ENV })]);
    const e = await api.envio(5);
    expect(e).toMatchObject({
      codigo_envio: null,
      tipo: null,
      por_conta: null,
      observacao: null,
      consumidor_final: false,
      emissor: null,
      arquivos: [],
      padroes: [],
      derivacao: [],
      pendencias: [],
    });
  });
  it("cabeçalho e padrões: PUT com JSON; lista normaliza cada envio", async () => {
    const { api, fetchImpl } = apiCom([
      respostaJson({ ok: true, envio: ENV }),
      respostaJson({ ok: true, envio: { ...ENV, derivacao: [{ coringa: "012" }] } }),
      respostaJson({ ok: true, envios: [ENV], proximoCursor: null }),
    ]);
    await api.salvarCabecalho(5, { tipo: "AT", por_conta: "LOJA" });
    const p = await api.salvarPadroes(5, {
      tem_coringa: true,
      padroes: [{ coringa: "012", outro_padrao: "Texto" }],
      versao: 2,
    });
    expect(p.derivacao).toHaveLength(1);
    const lista = await api.envios();
    expect(lista.envios[0].arquivos).toEqual([]);
    const a = chamada(fetchImpl, 0);
    expect([a.url, a.metodo, a.corpoJson]).toEqual([
      `${BASE}/envios/5/cabecalho`,
      "PUT",
      { tipo: "AT", por_conta: "LOJA" },
    ]);
    const b = chamada(fetchImpl, 1);
    expect([b.url, b.metodo, b.corpoJson]).toEqual([
      `${BASE}/envios/5/padroes`,
      "PUT",
      { tem_coringa: true, padroes: [{ coringa: "012", outro_padrao: "Texto" }], versao: 2 },
    ]);
  });
  // contrato v2 atualizado (02:55Z): o arquivo vai em JSON { tipo, nome, conteudo_base64 } (antes PUT cru octet-stream)
  it("arquivo: PUT JSON com tipo, nome e conteúdo em base64; 413 vira PortalApiErro", async () => {
    const { api, fetchImpl } = apiCom([
      respostaJson({ ok: true, arquivo: {}, envio: ENV }, 201),
      respostaJson({ ok: false, codigo: null, erro: "grande" }, 413),
    ]);
    const arq = new File(["abc"], "COZINHA 1.promob");
    await api.enviarArquivo(5, "PROMOB", arq);
    const c = chamada(fetchImpl, 0);
    expect(c.url).toBe(`${BASE}/envios/5/arquivo`);
    expect(c.metodo).toBe("PUT");
    expect(c.headers["Content-Type"]).toBe("application/json");
    expect(c.headers.Authorization).toBe("Bearer jwt-teste");
    expect(c.corpoJson).toEqual({
      tipo: "PROMOB",
      nome: "COZINHA 1.promob",
      conteudo_base64: "YWJj",
    });
    await expect(api.enviarArquivo(5, "XML", new File(["x"], "a.xml"))).rejects.toMatchObject({
      status: 413,
    });
  });
  it("padrão salvo: outro_padrao booleano com nome; o texto do PUT também é aceito", async () => {
    const { api } = apiCom([
      respostaJson({
        ok: true,
        envio: {
          ...ENV,
          padroes: [
            { coringa: "012", padrao: "GIA", nome: "Padrão A", outro_padrao: false },
            { coringa: "016", padrao: null, nome: "Louro Exemplo", outro_padrao: true },
            { coringa: "017", outro_padrao: "Texto livre" },
          ],
        },
      }),
    ]);
    const e = await api.envio(5);
    expect(e.padroes).toEqual([
      { coringa: "012", padrao: "GIA", nome: "Padrão A", outro_padrao: false },
      { coringa: "016", padrao: null, nome: "Louro Exemplo", outro_padrao: true },
      { coringa: "017", padrao: null, nome: "Texto livre", outro_padrao: true },
    ]);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// J1430 — usuários da loja e VER COMO A LOJA (dados sintéticos)
// ---------------------------------------------------------------------------------------------------------------------
import { usuariosVigentes, type UsuarioLoja } from "@/lib/portal-api";
import { buscarLojasVerComo, isEquipeMowigUser, VerComoErro } from "@/lib/portal-ver-como";

describe("J1430 cliente da API", () => {
  it("ver como a loja: toda chamada leva X-Portal-Ver-Como; sem loja escolhida, não leva", async () => {
    const fetchImpl = vi.fn(async () => respostaJson({ usuarios: [] }));
    await criarPortalApi(async () => "tok", {
      baseUrl: "https://api.example",
      fetchImpl,
      verComoLoja: 9001,
    }).usuarios();
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.example/v1/portal/usuarios");
    expect((init.headers as Record<string, string>)["X-Portal-Ver-Como"]).toBe("9001");
    fetchImpl.mockClear();
    await criarPortalApi(async () => "tok", {
      baseUrl: "https://api.example",
      fetchImpl,
    }).usuarios();
    const [, init2] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(init2.headers as Record<string, string>).not.toHaveProperty("X-Portal-Ver-Como");
  });

  it("ações do gestor: caminhos e corpos do contrato (sem loja, cliente ou e-mail do alvo no corpo)", async () => {
    const fetchImpl = vi.fn(async () => respostaJson({ ok: true, usuario: {} }));
    const api = criarPortalApi(async () => "tok", { baseUrl: "https://api.example", fetchImpl });
    await api.bloquearUsuario(7);
    await api.desbloquearUsuario(7);
    await api.mudarAlcada(7, "FINANCEIRO");
    await api.redefinirSenha(7);
    const chamadas = (fetchImpl.mock.calls as unknown as [string, RequestInit][]).map(([u, i]) => [
      u.replace("https://api.example/v1/portal", ""),
      i.method,
      i.body,
    ]);
    expect(chamadas).toEqual([
      ["/usuarios/7/bloquear", "POST", "{}"],
      ["/usuarios/7/desbloquear", "POST", "{}"],
      ["/usuarios/7/alcada", "POST", JSON.stringify({ alcada: "FINANCEIRO" })],
      ["/usuarios/7/redefinir-senha", "POST", "{}"],
    ]);
  });

  it("409 PROPRIO_USUARIO mostra a mensagem do servidor (diz a ação); escrita no ver-como = só leitura", () => {
    const msg = "Você não pode mudar a sua própria alçada. Peça a outro gestor da loja.";
    expect(mensagemDeErro(new PortalApiErro(409, "PROPRIO_USUARIO", msg))).toBe(msg);
    expect(mensagemDeErro(new PortalApiErro(403, "VER_COMO_SO_LEITURA", "x"))).toBe(
      "Você está vendo como a loja: só leitura.",
    );
  });

  it("usuariosVigentes: um por e-mail (o vínculo mais novo), ativos antes dos bloqueados", () => {
    const u = (
      id: number,
      email: string,
      situacao: "ATIVO" | "BLOQUEADO",
      nome: string,
    ): UsuarioLoja => ({
      id,
      email,
      nome,
      alcada: "CONSULTA",
      situacao,
      desde: "2026-12-01",
      bloqueadoEm: null,
      contaHubm: null,
      voce: false,
    });
    const r = usuariosVigentes([
      u(1, "a@x.example", "BLOQUEADO", "Ana"),
      u(3, "A@x.example", "ATIVO", "Ana"),
      u(2, "b@x.example", "BLOQUEADO", "Bia"),
      u(4, "c@x.example", "ATIVO", "Caio"),
    ]);
    expect(r.map((x) => x.id)).toEqual([3, 4, 2]);
  });

  it("seletor: busca com q; recusa do servidor vira mensagem clara", async () => {
    const ok = vi.fn(async () =>
      respostaJson({
        ok: true,
        perfis: ["ADMIN"],
        lojas: [{ numero: 1, nome: "L", razaoSocial: null, cnpj: null }],
      }),
    );
    const r = await buscarLojasVerComo("tok", " alfa ", {
      baseUrl: "https://api.example",
      fetchImpl: ok,
    });
    expect((ok.mock.calls[0] as unknown as [string])[0]).toBe(
      "https://api.example/v1/equipe-portal/ver-como/lojas?q=alfa",
    );
    expect(r.perfis).toEqual(["ADMIN"]);
    const negado = vi.fn(async () =>
      respostaJson({ ok: false, codigo: "SEM_PERFIL", erro: "x" }, 403),
    );
    await expect(
      buscarLojasVerComo("tok", "", { baseUrl: "https://api.example", fetchImpl: negado }),
    ).rejects.toBeInstanceOf(VerComoErro);
  });

  it("login de equipe = Google e não lojista", () => {
    const user = (app_metadata: Record<string, unknown>) => ({ app_metadata }) as never;
    expect(isEquipeMowigUser(user({ provider: "google" }))).toBe(true);
    expect(isEquipeMowigUser(user({ provider: "google", tipo: "lojista" }))).toBe(false);
    expect(isEquipeMowigUser(user({ provider: "email" }))).toBe(false);
    expect(isEquipeMowigUser(null)).toBe(false);
  });
});
