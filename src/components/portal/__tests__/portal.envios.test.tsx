// Portal do Parceiro (J1308, CRG-3; J1364, contrato v2) — envios e coringa declarado: liberação, código de envio, cabeçalho
// do emissor, declaração (um padrão por coringa), confirmar (depois só leitura), pendências e regras puras. API em dublê;
// Link do router vira <a>. Dados 100% sintéticos (repo público).
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    params,
    children,
    ...resto
  }: Record<string, unknown> & { children?: ReactNode }) => {
    let href = String(to);
    for (const [k, v] of Object.entries((params ?? {}) as Record<string, string>))
      href = href.replace(`$${k}`, v);
    return (
      <a href={href} {...(resto as object)}>
        {children}
      </a>
    );
  },
  useNavigate: () => vi.fn(),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ signOut: vi.fn(async () => {}) }) }));

import { PortalApiProvider, PortalMeProvider } from "@/components/portal/PortalCasca";
import { EnvioPagina, EnviosPagina } from "@/components/portal/EnviosPaginas";
import { PortalApiErro, type EnvioPortal, type PortalApi, type PortalMe } from "@/lib/portal-api";
import {
  CODIGO_NA_ORDEM_DE_COMPRA,
  INSTRUCAO_CODIGO_ENVIO,
  INSTRUCAO_CODIGO_ENVIO_VIA_OC,
  instrucaoCodigoEnvio,
  pareceCodigoEnvio,
} from "@/lib/portal-api-v2";
import {
  AVISO_CADASTRO_VAZIO,
  AVISO_SEM_EQUIVALENTE,
  camposDoCabecalho,
  cabecalhoVazio,
  montarDeclaracao,
  OUTRO_PADRAO,
  problemasDoCabecalho,
  pareceXmlPromob,
  pendenciasDoEnvio,
  problemasDaDeclaracao,
  rotuloCoringa,
} from "@/lib/portal-envios";

const me: PortalMe = {
  ok: true,
  usuario: { email: "implantador@loja-teste.example", papel: "IMPLANTADOR" },
  capacidades: { verValores: false, cobranca: false, implantar: true, gerirLoja: false },
  cliente: { numero: 9001, razaoSocial: "Loja Teste Ltda", nomeFantasia: "Loja Teste", cnpj: null },
};

const CATALOGO = [
  {
    codigo: "CUR.COR.18.012",
    tipo: "MDF",
    tipo_rotulo: "MDF",
    espessura: "18",
    largura: null,
    cor: "012",
    nome: "CURINGA 2 GRUPO 1",
    grupo: "1",
    descricao: "Curinga 2 Grupo 1 18mm",
  },
  {
    codigo: "CUR.COR.15.012",
    tipo: "MDF",
    tipo_rotulo: "MDF",
    espessura: "15",
    largura: null,
    cor: "012",
    nome: "CURINGA 2 GRUPO 1",
    grupo: "1",
    descricao: "Curinga 2 Grupo 1 15mm",
  },
  {
    codigo: "FTPVC122.012",
    tipo: "FITA",
    tipo_rotulo: "Fita",
    espessura: null,
    largura: "22",
    cor: "012",
    nome: "CURINGA 2",
    grupo: null,
    descricao: "Fita curinga 2",
  },
];

const DERIVADOS = [
  {
    tipo: "CHAPA",
    medida: "18",
    de: "CUR.COR.18.012",
    para: "MDF.COR.18.GIA",
    para_descricao: "Padrão Exemplo 18mm",
    sem_equivalente: false,
  },
  {
    tipo: "CHAPA",
    medida: "15",
    de: "CUR.COR.15.012",
    para: "MDF.COR.15.GIA",
    para_descricao: "Padrão Exemplo 15mm",
    sem_equivalente: false,
  },
  {
    tipo: "FITA",
    medida: "22",
    de: "FTPVC122.012",
    para: "FTPVC122.GIA",
    para_descricao: "Fita Padrão Exemplo 22mm",
    sem_equivalente: false,
  },
];

function envio(extra: Partial<EnvioPortal> = {}): EnvioPortal {
  return {
    id: 41,
    situacao: "RASCUNHO",
    nome_arquivo: "COZINHA EXEMPLO.promob",
    codigo_envio: "7K2M9QX4B",
    cabecalho: { ordem_compra: "#OC 123", tipo: "VENDA", observacao: null, consumidor_final: null },
    emissor: { cnpj: "00000000000191", razao_social: "Loja Teste Ltda" },
    import_key: "IK-EXEMPLO-1",
    tem_coringa: true,
    editavel: true,
    criado_em: "2026-12-07T15:00:00.000Z",
    confirmado_em: null,
    versao: 1,
    declaracao: [],
    pedido: null,
    trilha: [
      {
        tipo: "CRIADO",
        em: "2026-12-07T15:00:00.000Z",
        por: "LOJISTA",
        texto: "Envio registrado.",
      },
    ],
    ...extra,
  };
}

function apiDuble(s: Partial<PortalApi> = {}): PortalApi {
  return {
    situacaoEnvios: vi.fn(async () => ({ ok: true as const, liberado: true, motivo: null })),
    envios: vi.fn(async () => ({ envios: [envio()], proximoCursor: null })),
    envio: vi.fn(async () => envio()),
    catalogoCoringa: vi.fn(async () => ({ disponivel: true, coringas: CATALOGO, aviso: null })),
    opcoesCoringa: vi.fn(async (c: string) => ({
      ok: true as const,
      coringa: c,
      opcoes: [
        {
          valor: "MDF.COR.18.GIA",
          codigo: "MDF.COR.18.GIA",
          nome: "Padrão Exemplo 18mm",
          ativo: true,
        },
      ],
      proximoCursor: null,
    })),
    derivacaoCoringa: vi.fn(async (coringa: string, padrao: string) => ({
      ok: true as const,
      coringa,
      padrao,
      itens: DERIVADOS,
    })),
    salvarDeclaracao: vi.fn(async (_id: number, corpo) =>
      envio({
        versao: 2,
        declaracao: corpo.linhas.map(
          (l: { coringa: string; padrao?: string; outro_padrao?: string }) => ({
            coringa: l.coringa,
            padrao: l.padrao ?? null,
            padrao_descricao: l.padrao ? "Padrão Exemplo 18mm" : null,
            outro_padrao: l.outro_padrao ?? null,
            derivados: DERIVADOS,
          }),
        ),
      }),
    ),
    confirmarEnvio: vi.fn(async () =>
      envio({
        situacao: "CONFIRMADO",
        editavel: false,
        versao: 2,
        confirmado_em: "2026-12-07T15:10:00.000Z",
        declaracao: [
          {
            coringa: "CUR.COR.18.012",
            padrao: "MDF.COR.18.GIA",
            padrao_descricao: "Padrão Exemplo 18mm",
            outro_padrao: null,
            derivados: DERIVADOS,
          },
        ],
      }),
    ),
    criarEnvio: vi.fn(async () => envio()),
    ...s,
  } as unknown as PortalApi;
}

function montar(ui: ReactNode, api: PortalApi) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={qc}>
      <PortalApiProvider api={api}>
        <PortalMeProvider me={me}>{ui}</PortalMeProvider>
      </PortalApiProvider>
    </QueryClientProvider>,
  );
}

describe("regras puras do envio", () => {
  it("rótulo do coringa: Coringa · Grupo · espessura", () => {
    expect(rotuloCoringa(CATALOGO[0])).toBe("Coringa 2 · Grupo 1 · 18 mm");
  });
  // v2 (CRG-3.11): o lojista escolhe o PADRÃO (antes "material real"); textos e corpo seguem o contrato v2.
  it("CRG-3.2: o mesmo coringa duas vezes no envio é problema; sem padrão também", () => {
    expect(
      problemasDaDeclaracao(true, [
        { coringa: "A", padrao: "X", outro: "" },
        { coringa: "A", padrao: "Y", outro: "" },
      ]),
    ).toContain("Cada coringa só pode ter um padrão por envio.");
    expect(problemasDaDeclaracao(true, [{ coringa: "A", padrao: "", outro: "" }])).toContain(
      "Escolha o padrão de cada coringa.",
    );
    expect(problemasDaDeclaracao(false, [])).toEqual([]);
  });
  it("sem coringa manda linhas vazias; com coringa só as completas e a versão", () => {
    expect(montarDeclaracao(false, [{ coringa: "A", padrao: "X", outro: "" }], 3)).toEqual({
      tem_coringa: false,
      linhas: [],
      versao: 3,
    });
    expect(
      montarDeclaracao(true, [
        { coringa: "A", padrao: "X", outro: "" },
        { coringa: "B", padrao: "", outro: "" },
      ]),
    ).toEqual({
      tem_coringa: true,
      linhas: [{ coringa: "A", padrao: "X" }],
    });
  });
  it("XML do Promob reconhecido pelo cabeçalho; outro arquivo não", () => {
    expect(pareceXmlPromob('<?xml version="1.0"?><PROMOB><IMPORTKEY CODIGO="x"/>')).toBe(true);
    expect(pareceXmlPromob("PK\u0003\u0004 binário")).toBe(false);
  });
  it("CRG-3.8: pendência CORINGA SEM DE/PARA e aviso sem ImportKey", () => {
    const p = pendenciasDoEnvio({
      import_key: null,
      avisos: ["SEM_IMPORT_KEY"],
      trilha: [{ tipo: "PENDENCIA_CORINGA_SEM_DE_PARA", em: "", por: "SISTEMA", texto: "" }],
    });
    expect(p.some((t) => t.startsWith("CORINGA SEM DE/PARA"))).toBe(true);
    expect(p.some((t) => t.includes("ImportKey"))).toBe(true);
  });
});

describe("tela ENVIOS", () => {
  it("loja não liberada: só o aviso, sem formulário", async () => {
    montar(
      <EnviosPagina />,
      apiDuble({
        situacaoEnvios: vi.fn(async () => ({
          ok: true as const,
          liberado: false,
          motivo: "NAO_LIBERADO" as const,
        })),
      }),
    );
    expect(await screen.findByText(/ainda não está liberado para a sua loja/)).toBeTruthy();
    expect(screen.queryByText("Registrar envio")).toBeNull();
  });
  it("função desligada (404): aviso de indisponível", async () => {
    montar(
      <EnviosPagina />,
      apiDuble({
        situacaoEnvios: vi.fn(async () => {
          throw new PortalApiErro(404, null, "x");
        }),
      }),
    );
    expect(await screen.findByText(/ainda não está disponível/)).toBeTruthy();
  });
  it("liberada: formulário e lista de envios com link para o envio", async () => {
    montar(<EnviosPagina />, apiDuble());
    expect(await screen.findByText("Registrar envio")).toBeTruthy();
    const link = await screen.findByText("COZINHA EXEMPLO.promob");
    expect(link.getAttribute("href")).toBe("/portal/envio/41");
  });
});

describe("tela ENVIO (declaração)", () => {
  it("declara um coringa, mostra fita derivada e salva com a versão", async () => {
    const api = apiDuble();
    montar(<EnvioPagina id={41} />, api);
    const selCoringa = await screen.findByLabelText("Coringa 1");
    await waitFor(() => expect((selCoringa as HTMLSelectElement).options.length).toBe(3)); // vazio + 2 MDF (fita fora)
    fireEvent.change(selCoringa, { target: { value: "CUR.COR.18.012" } });
    const selPadrao = await screen.findByLabelText("Padrão");
    // vazio + 1 padrão do cadastro + OUTRO PADRÃO (CRG-3.13, sempre presente)
    await waitFor(() => expect((selPadrao as HTMLSelectElement).options.length).toBe(3));
    fireEvent.change(selPadrao, { target: { value: "MDF.COR.18.GIA" } });
    // CRG-3.11: o lojista vê o que o sistema derivou (chapa por espessura e fita) antes de salvar
    expect(await screen.findByText(/Fita Padrão Exemplo 22mm/)).toBeTruthy();
    expect(screen.getByTestId("derivados").textContent).toContain("Chapa 15 mm");
    expect(api.derivacaoCoringa).toHaveBeenCalledWith("CUR.COR.18.012", "MDF.COR.18.GIA");
    fireEvent.click(screen.getByText("Salvar rascunho"));
    await waitFor(() =>
      expect(api.salvarDeclaracao).toHaveBeenCalledWith(41, {
        tem_coringa: true,
        linhas: [{ coringa: "CUR.COR.18.012", padrao: "MDF.COR.18.GIA" }],
        versao: 1,
      }),
    );
    expect(await screen.findByText("Declaração salva.")).toBeTruthy();
  });
  it("sem material escolhido: botões travados e o motivo na tela", async () => {
    montar(<EnvioPagina id={41} />, apiDuble());
    expect(await screen.findByText("Escolha o coringa em todas as linhas.")).toBeTruthy();
    expect((screen.getByText("Confirmar envio") as HTMLButtonElement).disabled).toBe(true);
  });
  it("confirmado: só leitura, com o texto de que só a Mowig altera", async () => {
    montar(
      <EnvioPagina id={41} />,
      apiDuble({
        envio: vi.fn(async () =>
          envio({
            situacao: "CONFIRMADO",
            editavel: false,
            declaracao: [
              {
                coringa: "CUR.COR.18.012",
                padrao: "MDF.COR.18.GIA",
                padrao_descricao: "Padrão Exemplo 18mm",
                outro_padrao: null,
                derivados: [],
                origem: "MOWIG",
              },
            ],
          }),
        ),
      }),
    );
    expect(await screen.findByText(/alteração só pelo Comercial ou PCP da Mowig/)).toBeTruthy();
    expect(screen.getByTestId("declaracao-leitura").textContent).toContain("Padrão Exemplo 18mm");
    expect(screen.getByText(/definido pela Mowig/)).toBeTruthy();
    expect(screen.queryByText("Salvar rascunho")).toBeNull();
  });
  it("confirmar pede a segunda confirmação e manda salvar + confirmar", async () => {
    const api = apiDuble({
      envio: vi.fn(async () =>
        envio({
          declaracao: [
            {
              coringa: "CUR.COR.18.012",
              padrao: "MDF.COR.18.GIA",
              padrao_descricao: "Padrão Exemplo 18mm",
              outro_padrao: null,
              derivados: [],
            },
          ],
        }),
      ),
    });
    montar(<EnvioPagina id={41} />, api);
    fireEvent.click(await screen.findByText("Confirmar envio"));
    fireEvent.click(await screen.findByText("Confirmar envio de COZINHA EXEMPLO.promob"));
    await waitFor(() => expect(api.confirmarEnvio).toHaveBeenCalled());
    expect(api.salvarDeclaracao).toHaveBeenCalled();
  });
  it("contrato v1.1: declaração do lojista sem origem não mostra 'definido pela'", async () => {
    montar(
      <EnvioPagina id={41} />,
      apiDuble({
        envio: vi.fn(async () =>
          envio({
            situacao: "CONFIRMADO",
            editavel: false,
            declaracao: [
              {
                coringa: "CUR.COR.18.012",
                padrao: "MDF.COR.18.GIA",
                padrao_descricao: "Padrão Exemplo 18mm",
                outro_padrao: null,
                derivados: [],
              },
            ],
          }),
        ),
      }),
    );
    expect(await screen.findByTestId("declaracao-leitura")).toBeTruthy();
    expect(screen.queryByText(/definido pela/)).toBeNull();
  });
  it("contrato v1.1: catálogo indisponível mostra o aviso, sem erro", async () => {
    montar(
      <EnvioPagina id={41} />,
      apiDuble({
        catalogoCoringa: vi.fn(async () => ({
          disponivel: false,
          coringas: [],
          aviso: "Cadastro de coringas em atualização.",
        })),
      }),
    );
    expect(await screen.findByText("Cadastro de coringas em atualização.")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("contrato v1.1: opções indisponíveis mostram o aviso no lugar de 'nenhum padrão'", async () => {
    montar(
      <EnvioPagina id={41} />,
      apiDuble({
        opcoesCoringa: vi.fn(async (c: string) => ({
          ok: true as const,
          coringa: c,
          disponivel: false,
          aviso: "Padrões em atualização.",
          opcoes: [],
          proximoCursor: null,
        })),
      }),
    );
    const selCoringa = await screen.findByLabelText("Coringa 1");
    await waitFor(() => expect((selCoringa as HTMLSelectElement).options.length).toBe(3));
    fireEvent.change(selCoringa, { target: { value: "CUR.COR.18.012" } });
    expect(await screen.findByText("Padrões em atualização.")).toBeTruthy();
    expect(screen.queryByText("Nenhum padrão encontrado para este coringa.")).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// J1364 · contrato v2 (bloco provisório)
// ---------------------------------------------------------------------------------------------------------------------
const INSTRUCAO =
  "Cole este código no campo CÓDIGO DE ENVIO das Informações adicionais do projeto no Promob, antes de exportar.";

function comClipboard() {
  const writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  return writeText;
}

describe("código de envio (VINC-2/3/4)", () => {
  it("instrução exata; a reserva da OC (VINC-1) existe mas fica desligada numa constante única", () => {
    expect(INSTRUCAO_CODIGO_ENVIO).toBe(INSTRUCAO);
    expect(CODIGO_NA_ORDEM_DE_COMPRA).toBe(false);
    expect(instrucaoCodigoEnvio()).toBe(INSTRUCAO);
    expect(instrucaoCodigoEnvio(true)).toBe(INSTRUCAO_CODIGO_ENVIO_VIA_OC);
    expect(INSTRUCAO_CODIGO_ENVIO_VIA_OC).toContain("Ordem de Compra");
  });
  it("forma do código: 9 caracteres do alfabeto sem I, L, O, U", () => {
    expect(pareceCodigoEnvio("7K2M9QX4B")).toBe(true);
    expect(pareceCodigoEnvio("7K2M9QX4")).toBe(false);
    expect(pareceCodigoEnvio("7K2M9QX4I")).toBe(false);
    expect(pareceCodigoEnvio("7k2m9qx4b")).toBe(false);
    expect(pareceCodigoEnvio(null)).toBe(false);
  });
  it("lista: cada linha mostra o código, o COPIAR e a instrução; copiar leva o código exato", async () => {
    const writeText = comClipboard();
    montar(
      <EnviosPagina />,
      apiDuble({
        envios: vi.fn(async () => ({
          envios: [
            envio(),
            envio({ id: 42, nome_arquivo: "SALA EXEMPLO.promob", codigo_envio: "Q8W3N5R2T" }),
          ],
          proximoCursor: null,
        })),
      }),
    );
    const linha = await screen.findByTestId("envio-42");
    expect(linha.querySelector("[data-testid=codigo-envio-valor]")?.textContent).toBe("Q8W3N5R2T");
    expect(linha.querySelector("[data-testid=codigo-envio-instrucao]")?.textContent).toBe(
      INSTRUCAO,
    );
    expect(screen.getAllByTestId("codigo-envio")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Copiar código de envio Q8W3N5R2T" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("Q8W3N5R2T"));
    expect(await screen.findByText("Código copiado.")).toBeTruthy();
  });
  it("detalhe: código grande com COPIAR e instrução; nunca a instrução da OC", async () => {
    const writeText = comClipboard();
    montar(<EnvioPagina id={41} />, apiDuble());
    const valor = await screen.findByTestId("codigo-envio-valor");
    expect(valor.textContent).toBe("7K2M9QX4B");
    expect(screen.getByTestId("codigo-envio-instrucao").textContent).toBe(INSTRUCAO);
    expect(screen.queryByText(INSTRUCAO_CODIGO_ENVIO_VIA_OC)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Copiar código de envio 7K2M9QX4B" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("7K2M9QX4B"));
  });
  it("sem código vindo da API (envio antigo): não inventa código e não mostra COPIAR", async () => {
    montar(
      <EnvioPagina id={41} />,
      apiDuble({ envio: vi.fn(async () => envio({ codigo_envio: null })) }),
    );
    expect(await screen.findByTestId("codigo-envio-ausente")).toBeTruthy();
    expect(screen.queryByTestId("codigo-envio-valor")).toBeNull();
    expect(screen.queryByRole("button", { name: /Copiar código de envio/ })).toBeNull();
  });
});

describe("cabeçalho do envio (VINC-6)", () => {
  it("emissor logado só leitura; tipo obrigatório; o corpo nunca leva CNPJ nem razão social", async () => {
    const meComCnpj: PortalMe = { ...me, cliente: { ...me.cliente, cnpj: "00000000000191" } };
    const api = apiDuble();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
    render(
      <QueryClientProvider client={qc}>
        <PortalApiProvider api={api}>
          <PortalMeProvider me={meComCnpj}>
            <EnviosPagina />
          </PortalMeProvider>
        </PortalApiProvider>
      </QueryClientProvider>,
    );
    const cnpj = (await screen.findByLabelText("CNPJ do emissor")) as HTMLInputElement;
    const razao = screen.getByLabelText("Razão social") as HTMLInputElement;
    expect(cnpj.readOnly).toBe(true);
    expect(razao.readOnly).toBe(true);
    expect(cnpj.value).toBe("00.000.000/0001-91");
    expect(razao.value).toBe("Loja Teste Ltda");

    fireEvent.change(screen.getByLabelText(/^Projeto \(\.promob\)/), {
      target: { files: [new File(["x"], "COZINHA EXEMPLO.promob")] },
    });
    fireEvent.click(screen.getByLabelText("Não tem coringa"));
    fireEvent.click(screen.getByText("Registrar envio"));
    expect(await screen.findByText(/Escolha o tipo do envio\./)).toBeTruthy();
    expect(api.criarEnvio).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Tipo do envio"), { target: { value: "AT" } });
    fireEvent.change(screen.getByLabelText("Ordem de compra (opcional)"), {
      target: { value: " OC-77 " },
    });
    fireEvent.change(screen.getByLabelText(/^Observação \(opcional\)/), {
      target: { value: "Entregar pela manhã" },
    });
    fireEvent.click(screen.getByLabelText(/Tem consumidor final/));
    fireEvent.change(screen.getByLabelText("Nome do consumidor final"), {
      target: { value: "Consumidor Exemplo" },
    });
    fireEvent.change(screen.getByLabelText("CPF ou CNPJ do consumidor final (opcional)"), {
      target: { value: "000.000.001-91" },
    });
    fireEvent.click(screen.getByText("Registrar envio"));
    await waitFor(() => expect(api.criarEnvio).toHaveBeenCalledTimes(1));
    const corpo = (api.criarEnvio as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(corpo).toEqual({
      nome_arquivo: "COZINHA EXEMPLO.promob",
      tem_coringa: false,
      tipo: "AT",
      ordem_compra: "OC-77",
      observacao: "Entregar pela manhã",
      consumidor_final: { nome: "Consumidor Exemplo", documento: "00000000191" },
    });
    expect(JSON.stringify(corpo)).not.toMatch(/cnpj|razao/i);
  });
  it("regras puras do cabeçalho: documento incompleto e consumidor sem nome", () => {
    expect(problemasDoCabecalho({ ...cabecalhoVazio(), tipo: "VENDA" })).toEqual([]);
    expect(
      problemasDoCabecalho({
        ...cabecalhoVazio(),
        tipo: "VENDA",
        temConsumidor: true,
        consumidorDocumento: "123",
      }),
    ).toEqual([
      "Informe o nome do consumidor final.",
      "CPF ou CNPJ do consumidor final incompleto.",
    ]);
    expect(camposDoCabecalho({ ...cabecalhoVazio(), tipo: "VENDA" })).toEqual({ tipo: "VENDA" });
  });
  it("detalhe mostra o cabeçalho do portal e o emissor somente leitura", async () => {
    montar(<EnvioPagina id={41} />, apiDuble());
    const cab = await screen.findByTestId("cabecalho-envio");
    expect(cab.textContent).toContain("Venda");
    expect(cab.textContent).toContain("#OC 123");
    expect((screen.getByLabelText("CNPJ do emissor") as HTMLInputElement).readOnly).toBe(true);
    expect((screen.getByLabelText("CNPJ do emissor") as HTMLInputElement).value).toBe(
      "00.000.000/0001-91",
    );
  });
});

describe("coringa v2 (CRG-3.11 a 3.13, CRG-1.3)", () => {
  async function escolherCoringa() {
    const selCoringa = await screen.findByLabelText("Coringa 1");
    await waitFor(() => expect((selCoringa as HTMLSelectElement).options.length).toBe(3));
    fireEvent.change(selCoringa, { target: { value: "CUR.COR.18.012" } });
    return (await screen.findByLabelText(/^Padrão/)) as HTMLSelectElement;
  }

  it("OUTRO PADRÃO: texto livre obrigatório e corpo com outro_padrao", async () => {
    const api = apiDuble();
    montar(<EnvioPagina id={41} />, api);
    const selPadrao = await escolherCoringa();
    await waitFor(() => expect(selPadrao.options.length).toBe(3));
    fireEvent.change(selPadrao, { target: { value: OUTRO_PADRAO } });
    expect(
      await screen.findByText("Descreva o OUTRO PADRÃO (fabricante, nome e cor)."),
    ).toBeTruthy();
    expect((screen.getByText("Salvar rascunho") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/^Descreva o outro padrão/), {
      target: { value: "  Fabricante X Carvalho Claro  " },
    });
    expect(screen.queryByTestId("derivados")).toBeNull();
    fireEvent.click(screen.getByText("Salvar rascunho"));
    await waitFor(() =>
      expect(api.salvarDeclaracao).toHaveBeenCalledWith(41, {
        tem_coringa: true,
        linhas: [{ coringa: "CUR.COR.18.012", outro_padrao: "Fabricante X Carvalho Claro" }],
        versao: 1,
      }),
    );
    expect(api.derivacaoCoringa).not.toHaveBeenCalled();
  });
  it("CRG-3.12a: cadastro vazio mostra só OUTRO PADRÃO, com aviso e sem erro", async () => {
    montar(
      <EnvioPagina id={41} />,
      apiDuble({
        opcoesCoringa: vi.fn(async (c: string) => ({
          ok: true as const,
          coringa: c,
          opcoes: [],
          proximoCursor: null,
        })),
      }),
    );
    const selPadrao = await escolherCoringa();
    expect(await screen.findByText(AVISO_CADASTRO_VAZIO)).toBeTruthy();
    expect([...selPadrao.options].map((o) => o.value)).toEqual(["", OUTRO_PADRAO]);
    expect(screen.queryByLabelText("Buscar padrão (opcional)")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("SEM EQUIVALENTE aparece como aviso, sem travar a confirmação", async () => {
    montar(
      <EnvioPagina id={41} />,
      apiDuble({
        derivacaoCoringa: vi.fn(async (coringa: string, padrao: string) => ({
          ok: true as const,
          coringa,
          padrao,
          itens: [
            DERIVADOS[0],
            {
              tipo: "CHAPA",
              medida: "15",
              de: "CUR.COR.15.012",
              para: null,
              para_descricao: null,
              sem_equivalente: true,
            },
          ],
        })),
      }),
    );
    const selPadrao = await escolherCoringa();
    await waitFor(() => expect(selPadrao.options.length).toBe(3));
    fireEvent.change(selPadrao, { target: { value: "MDF.COR.18.GIA" } });
    expect(await screen.findByText("SEM EQUIVALENTE")).toBeTruthy();
    expect(screen.getByText(AVISO_SEM_EQUIVALENTE)).toBeTruthy();
    expect((screen.getByText("Confirmar envio") as HTMLButtonElement).disabled).toBe(false);
  });
  it("CRG-1.3: confirmado é só leitura mesmo se a API mandar editavel por engano", async () => {
    montar(
      <EnvioPagina id={41} />,
      apiDuble({
        envio: vi.fn(async () =>
          envio({
            situacao: "CONFIRMADO",
            editavel: true,
            declaracao: [
              {
                coringa: "CUR.COR.18.012",
                padrao: null,
                padrao_descricao: null,
                outro_padrao: "Fabricante X Carvalho Claro",
                derivados: [],
              },
            ],
          }),
        ),
      }),
    );
    expect(await screen.findByTestId("declaracao-leitura")).toBeTruthy();
    expect(screen.getByTestId("declaracao-leitura").textContent).toContain(
      "OUTRO PADRÃO: Fabricante X Carvalho Claro",
    );
    expect(screen.queryByText("Salvar rascunho")).toBeNull();
    expect(screen.queryByText("Confirmar envio")).toBeNull();
    expect(screen.queryByLabelText("Coringa 1")).toBeNull();
    expect(screen.getByTestId("codigo-envio-valor").textContent).toBe("7K2M9QX4B");
  });
});
