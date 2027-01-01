// Portal do Parceiro (J2049) — pedido devolvido para a loja corrigir. Os testes passam pelo cliente real da API (criarPortalApi)
// contra um servidor em dublê com DUAS lojas: quem separa as lojas é o token, como na API. Dados 100% sintéticos.
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const navegar = vi.fn(async () => {});
vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    params,
    children,
    ...resto
  }: Record<string, unknown> & { children?: ReactNode }) => {
    const { activeOptions: _a, search: _s, ...attrs } = resto;
    let href = String(to);
    for (const [k, v] of Object.entries((params ?? {}) as Record<string, string>))
      href = href.replace(`$${k}`, v);
    return (
      <a href={href} {...(attrs as object)}>
        {children}
      </a>
    );
  },
  useNavigate: () => navegar,
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ signOut: vi.fn(async () => {}) }) }));

import { meParaTela, PortalApiProvider, PortalMeProvider } from "@/components/portal/PortalCasca";
import { PedidoPagina, PedidosPagina } from "@/components/portal/PedidosPagina";
import { EnvioPagina } from "@/components/portal/EnviosPaginas";
import {
  COLUNAS_QUADRO,
  criarPortalApi,
  type CapacidadesPortal,
  type PortalMe,
} from "@/lib/portal-api";
import {
  creditoDaDevolucao,
  TEXTO_CREDITO_INTEIRO,
  TEXTO_CREDITO_PARCIAL,
  TEXTO_SEM_CREDITO,
  type DevolucaoPedido,
} from "@/lib/portal-devolucao";

const TUDO: CapacidadesPortal = {
  verValores: true,
  cobranca: true,
  implantar: true,
  gerirLoja: true,
};
const SEM_VALORES: CapacidadesPortal = { ...TUDO, verValores: false, cobranca: false };

const meDe = (numero: number, cap = TUDO, extra: Partial<PortalMe> = {}): PortalMe => ({
  ok: true,
  usuario: { email: `gestor@loja-${numero}.example`, papel: "GESTOR" },
  capacidades: cap,
  cliente: { numero, razaoSocial: null, nomeFantasia: `Loja ${numero}`, cnpj: null },
  ...extra,
});

const devolucao = (p: Partial<DevolucaoPedido> = {}): DevolucaoPedido => ({
  situacao: "DEVOLVIDO",
  motivo: "Medida ou projeto com erro",
  motivo_texto: "O projeto tem medida que não fecha.",
  texto: "A torre do forno está com 58 cm e o eletrodoméstico pede 60 cm.",
  devolvido_em: "2027-01-01T13:05:00.000Z",
  pago: 0,
  credito_gerado: 0,
  credito_da_loja: null,
  virou_credito: false,
  pedido_novo: null,
  envio_id: null,
  pode_corrigir: true,
  ...p,
});
const COM_CREDITO = {
  pago: 7473.54,
  credito_gerado: 7473.54,
  credito_da_loja: 8623.54,
  virou_credito: true,
};

const envioDe = (id: number, p: Record<string, unknown> = {}) => ({
  id,
  situacao: "RASCUNHO",
  nome_arquivo: `Envio ${id}`,
  ordem_compra: null,
  import_key: null,
  tem_coringa: false,
  editavel: true,
  criado_em: "2027-01-01T13:10:00.000Z",
  confirmado_em: null,
  versao: 1,
  declaracao: [],
  pedido: null,
  ...p,
});

interface Loja {
  pedidos: number[];
  devolucoes?: Record<number, DevolucaoPedido>;
  envios?: ReturnType<typeof envioDe>[];
  /** Campos que a API da J2046 ainda não manda. */
  devolvidos?: { numero: number; oc: string | null }[];
  substitui?: Record<number, number | null>;
}

/** Servidor em dublê: a loja é a do token; pedido de outra loja = o mesmo 404 de pedido inexistente. */
function servidor(
  lojas: Record<number, Loja>,
  falhas: { devolucao?: number; corrigir?: number } = {},
) {
  const chamadas: { metodo: string; caminho: string; corpo: unknown }[] = [];
  const json = (status: number, corpo: unknown) =>
    new Response(JSON.stringify(corpo), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  const nao = () => json(404, { ok: false, erro: "pedido não encontrado" });
  const fetchImpl = (async (url: string, init: RequestInit) => {
    const caminho = new URL(url).pathname.replace("/v1/portal", "");
    const metodo = init.method ?? "GET";
    chamadas.push({
      metodo,
      caminho,
      corpo: init.body ? JSON.parse(String(init.body)) : undefined,
    });
    const numeroLoja = Number(
      /loja-(\d+)/.exec((init.headers as Record<string, string>).Authorization)![1],
    );
    const loja = lojas[numeroLoja];
    let m: RegExpExecArray | null;
    if (caminho === "/pedidos")
      return json(200, {
        ok: true,
        foraDoQuadro: 0,
        colunas: COLUNAS_QUADRO.map((id) => ({
          id,
          rotulo: id,
          semFonte: false,
          aviso: null,
          pedidos: [],
        })),
        ...(loja.devolvidos ? { devolvidos: loja.devolvidos } : {}),
      });
    if (caminho === "/coletas") return json(200, { ok: true, coletas: [] });
    if (caminho === "/envios") return json(200, { ok: true, envios: loja.envios ?? [] });
    if ((m = /^\/envios\/(\d+)$/.exec(caminho))) {
      const e = loja.envios?.find((x) => x.id === Number(m![1]));
      return e ? json(200, { ok: true, envio: e }) : nao();
    }
    if ((m = /^\/pedidos\/(\d+)$/.exec(caminho))) {
      const n = Number(m[1]);
      if (!loja.pedidos.includes(n)) return nao();
      return json(200, {
        ok: true,
        cabecalho: { numero: n, oc: null, tipo: null, ambiente: null, emitidoEm: null },
        situacao: {
          coluna: "AGUARDANDO_CONFIRMACAO_COMERCIAL",
          rotulo: "AGUARDANDO CONFIRMAÇÃO COMERCIAL",
          marca: null,
          statusCanonico: "ABERTO",
        },
        entrega: { data: null, origem: null },
        linhaDoTempo: [],
        ...(loja.substitui && n in loja.substitui ? { substituiPedido: loja.substitui[n] } : {}),
      });
    }
    if ((m = /^\/pedidos\/(\d+)\/devolucao$/.exec(caminho))) {
      if (falhas.devolucao) return json(falhas.devolucao, { ok: false, erro: "indisponível" });
      const d = loja.devolucoes?.[Number(m[1])];
      return d ? json(200, { ok: true, devolucao: d }) : nao();
    }
    if (metodo === "POST" && (m = /^\/pedidos\/(\d+)\/corrigir$/.exec(caminho))) {
      if (falhas.corrigir === 403)
        return json(403, { ok: false, codigo: "ENVIO_NAO_LIBERADO", erro: "não liberado" });
      const d = loja.devolucoes?.[Number(m[1])];
      return d?.pode_corrigir
        ? json(201, { ok: true, envio: envioDe(77, { substitui_pedido: Number(m[1]) }) })
        : json(404, { ok: false, codigo: "PEDIDO_INEXISTENTE", erro: "pedido não encontrado" });
    }
    return nao();
  }) as unknown as typeof fetch;
  return {
    chamadas,
    correcoes: () => chamadas.filter((c) => c.caminho.endsWith("/corrigir")),
    api: (loja: number) =>
      criarPortalApi(async () => `loja-${loja}`, { baseUrl: "http://api.example", fetchImpl }),
  };
}

const novoCliente = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

function montar(
  ui: ReactNode,
  s: ReturnType<typeof servidor>,
  me: PortalMe,
  qc: QueryClient = novoCliente(),
) {
  return render(
    <QueryClientProvider client={qc}>
      <PortalApiProvider api={s.api(me.cliente.numero)}>
        <PortalMeProvider me={meParaTela(me)}>{ui}</PortalMeProvider>
      </PortalApiProvider>
    </QueryClientProvider>,
  );
}
const umaLoja = (n: number, d: DevolucaoPedido | null, extra: Partial<Loja> = {}) =>
  servidor({ 1: { pedidos: [n], devolucoes: d ? { [n]: d } : {}, ...extra } });

const BOTAO = { name: "Enviar o projeto corrigido" };
/** O pedido abriu e todas as leituras da tela já voltaram. */
async function telaPronta(s: ReturnType<typeof servidor>, n: number) {
  await screen.findByRole("heading", { name: String(n) });
  await waitFor(() =>
    expect(s.chamadas.some((c) => c.caminho === `/pedidos/${n}/devolucao`)).toBe(true),
  );
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
}

beforeEach(() => navegar.mockClear());
afterEach(cleanup);

describe("detalhe do pedido devolvido", () => {
  it("sem pagamento (D6): motivo, texto e botão; nenhum quadro de dinheiro", async () => {
    montar(<PedidoPagina numero={101} />, umaLoja(101, devolucao()), meDe(1));
    const faixa = await screen.findByTestId("devolucao");
    expect(within(faixa).getByText("A fábrica devolveu este pedido")).toBeTruthy();
    expect(within(faixa).getByText("Motivo: Medida ou projeto com erro")).toBeTruthy();
    expect(within(faixa).getByText(/torre do forno está com 58 cm/)).toBeTruthy();
    expect(within(faixa).getByText(TEXTO_SEM_CREDITO)).toBeTruthy();
    expect(within(faixa).getByRole("button", BOTAO)).toBeTruthy();
    expect(screen.queryByTestId("devolucao-credito")).toBeNull();
    // a etapa de antes da devolução sai da situação
    expect(screen.getByText("DEVOLVIDO")).toBeTruthy();
    expect(screen.queryByText("AGUARDANDO CONFIRMAÇÃO COMERCIAL")).toBeNull();
  });

  it("com crédito (F4): mostra os valores da API, sem conta", async () => {
    montar(<PedidoPagina numero={102} />, umaLoja(102, devolucao(COM_CREDITO)), meDe(1));
    const c = await screen.findByTestId("devolucao-credito");
    expect(c.textContent).toMatch(/Pago neste pedidoR\$\s7\.473,54/);
    expect(c.textContent).toMatch(/Seu crédito agoraR\$\s8\.623,54/);
    expect(c.textContent).not.toContain("Virou crédito");
    expect(screen.getByText(TEXTO_CREDITO_INTEIRO)).toBeTruthy();
  });

  it("crédito menor que o pago: a diferença fica à vista e a tela não diz que tudo virou crédito", async () => {
    montar(
      <PedidoPagina numero={103} />,
      umaLoja(103, devolucao({ ...COM_CREDITO, credito_gerado: 5000 })),
      meDe(1),
    );
    const c = await screen.findByTestId("devolucao-credito");
    expect(c.textContent).toMatch(/Virou créditoR\$\s5\.000,00/);
    expect(screen.getByText(TEXTO_CREDITO_PARCIAL)).toBeTruthy();
    expect(screen.queryByText(TEXTO_CREDITO_INTEIRO)).toBeNull();
  });

  it("Financeiro não respondeu: traço, nunca zero, e nenhuma promessa de crédito", async () => {
    montar(
      <PedidoPagina numero={104} />,
      umaLoja(104, devolucao({ pago: 900, credito_gerado: null, credito_da_loja: null })),
      meDe(1),
    );
    const c = await screen.findByTestId("devolucao-credito");
    expect(c.textContent).toContain("Virou crédito—");
    expect(c.textContent).toContain("Seu crédito agora—");
    expect(c.textContent).not.toContain("0,00—");
    expect(c.textContent).not.toMatch(/R\$\s0,00/);
    expect(screen.queryByText(/virou crédito\. |pode ser usado/)).toBeNull();
  });

  it("papel que não vê valor não vê crédito, mesmo que a API mande por engano", async () => {
    montar(
      <PedidoPagina numero={102} />,
      umaLoja(102, devolucao(COM_CREDITO)),
      meDe(1, SEM_VALORES),
    );
    const faixa = await screen.findByTestId("devolucao");
    expect(faixa.textContent).not.toMatch(/crédito|R\$|—/i);
    expect(within(faixa).getByRole("button", BOTAO)).toBeTruthy();
  });

  it("desfeita: só o aviso de devolução desfeita, com a situação normal do pedido", async () => {
    montar(
      <PedidoPagina numero={105} />,
      umaLoja(105, devolucao({ ...COM_CREDITO, situacao: "DESFEITA", pode_corrigir: false })),
      meDe(1),
    );
    await screen.findByText("Devolução desfeita");
    expect(screen.queryByTestId("devolucao")).toBeNull();
    expect(screen.queryByTestId("devolucao-credito")).toBeNull();
    expect(screen.queryByRole("button", BOTAO)).toBeNull();
    expect(screen.getByText("AGUARDANDO CONFIRMAÇÃO COMERCIAL")).toBeTruthy();
  });

  it("já tem pedido novo: aponta para ele e não oferece o botão", async () => {
    montar(
      <PedidoPagina numero={106} />,
      umaLoja(106, devolucao({ pedido_novo: 206, pode_corrigir: false })),
      meDe(1),
    );
    const link = await screen.findByRole("link", { name: "pedido 206" });
    expect(link.getAttribute("href")).toBe("/portal/pedido/206");
    expect(screen.queryByRole("button", BOTAO)).toBeNull();
    expect(screen.queryByText(TEXTO_SEM_CREDITO)).toBeNull();
  });
});

describe("ENVIAR O PROJETO CORRIGIDO", () => {
  it("dois cliques seguidos = um envio só; segue para a tela do envio", async () => {
    const s = umaLoja(101, devolucao());
    montar(<PedidoPagina numero={101} />, s, meDe(1));
    const botao = await screen.findByRole("button", BOTAO);
    // no mesmo ciclo, antes de a tela redesenhar o botão desabilitado
    act(() => {
      botao.click();
      botao.click();
    });
    await waitFor(() =>
      expect(navegar).toHaveBeenCalledWith({ to: "/portal/envio/$id", params: { id: "77" } }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Abrindo o envio…" }));
    expect(s.correcoes()).toEqual([
      { metodo: "POST", caminho: "/pedidos/101/corrigir", corpo: {} },
    ]);
    expect(navegar).toHaveBeenCalledTimes(1);
  });

  it("loja sem envio liberado: mensagem clara, fica na tela e deixa tentar de novo", async () => {
    const s = servidor(
      { 1: { pedidos: [101], devolucoes: { 101: devolucao() } } },
      { corrigir: 403 },
    );
    montar(<PedidoPagina numero={101} />, s, meDe(1));
    fireEvent.click(await screen.findByRole("button", BOTAO));
    expect((await screen.findByRole("alert")).textContent).toContain("ainda não está liberado");
    expect(navegar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", BOTAO));
    await waitFor(() => expect(s.correcoes()).toHaveLength(2));
  });

  it("papel que não envia projeto não vê o botão; sabe a quem pedir", async () => {
    montar(
      <PedidoPagina numero={101} />,
      umaLoja(101, devolucao()),
      meDe(
        1,
        { ...TUDO, implantar: false },
        { usuario: { email: "fin@loja-1.example", papel: "FINANCEIRO" } },
      ),
    );
    await screen.findByText(/peça ao gestor ou ao implantador/);
    expect(screen.queryByRole("button", BOTAO)).toBeNull();
    cleanup();
    // envio pelo portal desligado para todos: o gestor não pode ler "peça ao gestor"
    montar(
      <PedidoPagina numero={101} />,
      umaLoja(101, devolucao()),
      meDe(1, { ...TUDO, implantar: false }),
    );
    await screen.findByText(/ainda não está liberado para a sua loja/);
    expect(screen.queryByText(/peça ao gestor/)).toBeNull();
    expect(screen.queryByRole("button", BOTAO)).toBeNull();
  });

  it("equipe da Mowig vendo como a loja: só leitura, sem botão", async () => {
    montar(
      <PedidoPagina numero={101} />,
      umaLoja(101, devolucao()),
      meDe(1, TUDO, { somenteLeitura: true }),
    );
    await screen.findByTestId("devolucao");
    expect(screen.queryByRole("button", BOTAO)).toBeNull();
    expect(screen.queryByText(/peça ao gestor|ainda não está liberado/)).toBeNull();
  });
});

describe("API antiga ou fora do ar", () => {
  it.each([404, 503, 500])(
    "devolução responde %i: a tela do pedido é a de hoje",
    async (status) => {
      const s = servidor(
        { 1: { pedidos: [101], devolucoes: { 101: devolucao() } } },
        { devolucao: status },
      );
      montar(<PedidoPagina numero={101} />, s, meDe(1));
      await telaPronta(s, 101);
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.queryByRole("status")).toBeNull();
      expect(screen.queryByTestId("devolucao")).toBeNull();
      expect(screen.queryByRole("button", BOTAO)).toBeNull();
      expect(screen.getByText("AGUARDANDO CONFIRMAÇÃO COMERCIAL")).toBeTruthy();
    },
  );

  it("lista sem o campo `devolvidos` (a API de hoje): início sem bloco nem pendência", async () => {
    montar(<PedidosPagina />, servidor({ 1: { pedidos: [] } }), meDe(1));
    await screen.findByTestId("quadro");
    expect(screen.queryByTestId("devolvidos")).toBeNull();
    expect(screen.getByText("Nenhuma pendência no momento.")).toBeTruthy();
  });
});

describe("lista de pedidos", () => {
  it("etiqueta DEVOLVIDO em cada pedido e a contagem nas pendências", async () => {
    const devolvidos = [
      { numero: 101, oc: "OC-1" },
      { numero: 102, oc: null },
    ];
    montar(<PedidosPagina />, servidor({ 1: { pedidos: [], devolvidos } }), meDe(1));
    const passo = await screen.findByTestId("passo-devolvido");
    expect(passo.textContent).toContain("2Pedidos devolvidos para corrigir101, 102");
    for (const n of [101, 102])
      expect(
        within(screen.getByTestId(`pedido-devolvido-${n}`)).getByText("DEVOLVIDO"),
      ).toBeTruthy();
  });
});

describe("pedido novo", () => {
  it("API de hoje: acha pelo envio que o originou", async () => {
    const envios = [
      envioDe(8, { pedido: 206, substitui_pedido: 106 }),
      envioDe(9, { pedido: 300 }),
    ];
    montar(<PedidoPagina numero={206} />, umaLoja(206, null, { envios }), meDe(1));
    expect((await screen.findByTestId("substitui-pedido")).textContent).toBe(
      "Substitui o pedido 106.",
    );
  });

  it("se a API disser no detalhe, vale o que ela diz, sem consultar os envios", async () => {
    const s = umaLoja(206, null, { substitui: { 206: 106 } });
    montar(<PedidoPagina numero={206} />, s, meDe(1));
    await screen.findByText("pedido 106");
    expect(s.chamadas.some((c) => c.caminho === "/envios")).toBe(false);
  });

  it("pedido comum não ganha frase nenhuma", async () => {
    const s = umaLoja(300, null, { envios: [envioDe(9, { pedido: 300 })] });
    montar(<PedidoPagina numero={300} />, s, meDe(1));
    await telaPronta(s, 300);
    expect(screen.queryByTestId("substitui-pedido")).toBeNull();
  });

  it("a tela do envio diz qual pedido ele substitui", async () => {
    const s = umaLoja(106, null, { envios: [envioDe(8, { substitui_pedido: 106 })] });
    montar(<EnvioPagina id={8} />, s, meDe(1));
    const link = await screen.findByRole("link", { name: "pedido 106" });
    expect(link.getAttribute("href")).toBe("/portal/pedido/106");
  });
});

describe("cada loja só vê o que é dela (duas lojas fictícias)", () => {
  const duas = () =>
    servidor({
      1: {
        pedidos: [101],
        devolucoes: { 101: devolucao({ ...COM_CREDITO, texto: "Segredo da loja 1" }) },
        devolvidos: [{ numero: 101, oc: "OC-LOJA-1" }],
      },
      2: {
        pedidos: [201],
        devolucoes: { 201: devolucao({ texto: "Segredo da loja 2" }) },
        devolvidos: [{ numero: 201, oc: "OC-LOJA-2" }],
      },
    });

  it("cada uma abre o seu; o pedido da outra é 'não encontrado', sem faixa nem botão", async () => {
    const s = duas();
    for (const [loja, meu, alheio] of [
      [1, 101, 201],
      [2, 201, 101],
    ]) {
      montar(<PedidoPagina numero={meu} />, s, meDe(loja));
      await screen.findByText(`Segredo da loja ${loja}`);
      cleanup();
      montar(<PedidoPagina numero={alheio} />, s, meDe(loja));
      await screen.findByText("Pedido não encontrado.");
      expect(document.body.textContent).not.toMatch(/Segredo|crédito|R\$/);
      expect(screen.queryByRole("button", BOTAO)).toBeNull();
      cleanup();
    }
  });

  it("a lista de uma não traz os devolvidos da outra", async () => {
    montar(<PedidosPagina />, duas(), meDe(2));
    await screen.findByTestId("pedido-devolvido-201");
    expect(screen.queryByTestId("pedido-devolvido-101")).toBeNull();
    expect(document.body.textContent).not.toContain("OC-LOJA-1");
  });

  it("troca de loja na mesma aba: a devolução lida pela primeira não aparece para a segunda", async () => {
    // mesmo número de pedido nas duas, para provar que a loja está na chave do cache
    const s = servidor({
      1: { pedidos: [500], devolucoes: { 500: devolucao({ texto: "Segredo da loja 1" }) } },
      2: { pedidos: [500] },
    });
    const qc = novoCliente();
    montar(<PedidoPagina numero={500} />, s, meDe(1), qc);
    await screen.findByText("Segredo da loja 1");
    cleanup();
    montar(<PedidoPagina numero={500} />, s, meDe(2), qc);
    await screen.findByRole("heading", { name: "500" });
    expect(screen.queryByText("Segredo da loja 1")).toBeNull();
  });
});

describe("regra do crédito", () => {
  it("só existe para quem vê valores, em pedido devolvido com pagamento", () => {
    expect(creditoDaDevolucao(devolucao(), true)).toBeNull();
    expect(creditoDaDevolucao(devolucao(COM_CREDITO), false)).toBeNull();
    expect(
      creditoDaDevolucao(devolucao({ ...COM_CREDITO, situacao: "DESFEITA" }), true),
    ).toBeNull();
    expect(creditoDaDevolucao(devolucao(COM_CREDITO), true)).toEqual({
      mostraGerado: false,
      texto: TEXTO_CREDITO_INTEIRO,
    });
    // tudo nulo: mostra traço, não some e não promete
    expect(creditoDaDevolucao(devolucao({ pago: null, credito_gerado: null }), true)).toEqual({
      mostraGerado: true,
      texto: null,
    });
  });
});
