// Portal do Parceiro (J1308, CRG-3; J1364, contrato v2 da J1363) — envios e coringa declarado: liberação, código de envio,
// cabeçalho do emissor, arquivos, padrão por coringa, confirmar (depois só leitura), pendências e regras puras. API em dublê;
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
  camposV2,
  padraoSalvo,
  type CoringaComPadroes,
  type ItemDerivacao,
} from "@/lib/portal-api-v2";
import {
  CODIGO_NA_ORDEM_DE_COMPRA,
  INSTRUCAO_CODIGO_ENVIO,
  INSTRUCAO_CODIGO_ENVIO_VIA_OC,
  instrucaoCodigoEnvio,
  pareceCodigoEnvio,
} from "@/lib/portal-api-v2";
import {
  AVISO_CADASTRO_VAZIO,
  AVISO_OUTRO_PADRAO,
  AVISO_SEM_ARQUIVO,
  AVISO_SEM_EQUIVALENTE,
  cabecalhoVazio,
  cabecalhoParaSalvar,
  camposDoCabecalho,
  montarPadroes,
  OUTRO_PADRAO,
  problemasDoCabecalho,
  problemasDosPadroes,
  rotuloCoringaV2,
  montarDeclaracao,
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

// Contrato v2 (J1363): coringas com padrões permitidos (GET /envios/coringa/padroes) e derivação devolvida no envio.
const PADROES: CoringaComPadroes[] = [
  {
    coringa: "012",
    nome: "CURINGA 2 GRUPO 1",
    grupo: "1",
    itens: [
      { codigo: "CUR.COR.18.012", tipo: "MDF", espessura: "18", largura: null },
      { codigo: "CUR.COR.15.012", tipo: "MDF", espessura: "15", largura: null },
      { codigo: "FTPVC122.012", tipo: "FITA", espessura: null, largura: "22" },
    ],
    padroes: [{ padrao: "GIA", nome: "Padrão Exemplo" }],
    outro_padrao: true,
  },
  {
    coringa: "013",
    nome: "CURINGA 3 GRUPO 2",
    grupo: "2",
    itens: [{ codigo: "CUR.COR.18.013", tipo: "MDF", espessura: "18", largura: null }],
    padroes: [{ padrao: "NOG", nome: "Padrão Exemplo Dois" }],
    outro_padrao: true,
  },
];

const DERIVACAO: ItemDerivacao[] = [
  {
    coringa: "012",
    item: "CUR.COR.18.012",
    tipo: "MDF",
    espessura: "18",
    largura: null,
    real: "MDF.COR.18.GIA",
    real_descricao: "Padrão Exemplo 18mm",
    situacao: "OK",
  },
  {
    coringa: "012",
    item: "CUR.COR.15.012",
    tipo: "MDF",
    espessura: "15",
    largura: null,
    real: "MDF.COR.15.GIA",
    real_descricao: "Padrão Exemplo 15mm",
    situacao: "OK",
  },
  {
    coringa: "012",
    item: "FTPVC122.012",
    tipo: "FITA",
    espessura: null,
    largura: "22",
    real: "FTPVC122.GIA",
    real_descricao: "Fita Padrão Exemplo 22mm",
    situacao: "OK",
  },
];

function envio(extra: Partial<EnvioPortal> = {}): EnvioPortal {
  // camposV2 completa os campos v2 (como faz o cliente da API) sem inventar código.
  return camposV2({
    codigo_envio: "7K2M9QX4B",
    tipo: "VENDA",
    emissor: { cnpj: "00000000000191", razao_social: "Loja Teste Ltda" },
    id: 41,
    situacao: "RASCUNHO",
    nome_arquivo: "COZINHA EXEMPLO.promob",
    ordem_compra: "#OC 123",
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
  } as EnvioPortal);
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
    sugestoesCoringa: vi.fn(async () => ({ "FTPVC122.012": "FTPVC122.GIA" })),
    salvarDeclaracao: vi.fn(async (_id: number, corpo) =>
      envio({
        versao: 2,
        declaracao: corpo.linhas.map((l: { coringa: string; real: string }) => ({
          ...l,
          tipo: "MDF",
          espessura: "18",
          real_descricao: "Padrão Exemplo 18mm",
        })),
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
            real: "MDF.COR.18.GIA",
            tipo: "MDF",
            espessura: "18",
            real_descricao: "Padrão Exemplo 18mm",
          },
        ],
      }),
    ),
    criarEnvio: vi.fn(async () => envio()),
    padroesCoringa: vi.fn(async () => ({ disponivel: true, coringas: PADROES, aviso: null })),
    salvarPadroes: vi.fn(async (_id: number, corpo) =>
      envio({
        versao: 2,
        tem_coringa: corpo.tem_coringa,
        // como a API: devolve o padrão salvo com `outro_padrao` booleano e `nome`
        padroes: corpo.padroes.map(padraoSalvo),
        derivacao: DERIVACAO.filter((d) =>
          corpo.padroes.some(
            (p: { coringa: string; padrao?: string }) => p.coringa === d.coringa && p.padrao,
          ),
        ),
      }),
    ),
    salvarCabecalho: vi.fn(async (_id: number, corpo) => envio({ versao: 2, ...corpo })),
    enviarArquivo: vi.fn(async (_id: number, tipo: string, arquivo: File) =>
      envio({
        arquivos: [
          {
            tipo,
            nome: arquivo.name,
            tamanho: arquivo.size,
            sha256: "a".repeat(64),
            em: "2026-12-09T10:00:00.000Z",
          },
        ],
      }),
    ),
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
  it("CRG-3.2: o mesmo coringa duas vezes no envio é problema; sem material também", () => {
    expect(
      problemasDaDeclaracao(true, [
        { coringa: "A", real: "X" },
        { coringa: "A", real: "Y" },
      ]),
    ).toContain("Cada coringa só pode ter um material por envio.");
    expect(problemasDaDeclaracao(true, [{ coringa: "A", real: "" }])).toContain(
      "Escolha o material real de cada coringa.",
    );
    expect(problemasDaDeclaracao(false, [])).toEqual([]);
  });
  it("sem coringa manda linhas vazias; com coringa só as completas e a versão", () => {
    expect(montarDeclaracao(false, [{ coringa: "A", real: "X" }], 3)).toEqual({
      tem_coringa: false,
      linhas: [],
      versao: 3,
    });
    expect(
      montarDeclaracao(true, [
        { coringa: "A", real: "X" },
        { coringa: "B", real: "" },
      ]),
    ).toEqual({
      tem_coringa: true,
      linhas: [{ coringa: "A", real: "X" }],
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
  // v2 (CRG-3.11): o lojista escolhe o PADRÃO por coringa (GET …/padroes), salva (PUT …/padroes, antes PUT …/coringa) e a
  // derivação volta no envio. A lista de coringas são as 2 representações; a de padrões ganha OUTRO PADRÃO (CRG-3.13).
  it("declara um coringa, mostra fita derivada e salva com a versão", async () => {
    const api = apiDuble();
    montar(<EnvioPagina id={41} />, api);
    const selCoringa = await screen.findByLabelText("Coringa 1");
    await waitFor(() => expect((selCoringa as HTMLSelectElement).options.length).toBe(3)); // vazio + 2 coringas
    fireEvent.change(selCoringa, { target: { value: "012" } });
    const selPadrao = await screen.findByLabelText("Padrão");
    await waitFor(() => expect((selPadrao as HTMLSelectElement).options.length).toBe(3)); // vazio + 1 padrão + OUTRO
    fireEvent.change(selPadrao, { target: { value: "GIA" } });
    expect(screen.getByTestId("salvar-antes")).toBeTruthy();
    expect((screen.getByText("Confirmar envio") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText("Salvar e ver derivação"));
    await waitFor(() =>
      expect(api.salvarPadroes).toHaveBeenCalledWith(41, {
        tem_coringa: true,
        padroes: [{ coringa: "012", padrao: "GIA" }],
        versao: 1,
      }),
    );
    expect(await screen.findByText(/Fita Padrão Exemplo 22mm/)).toBeTruthy();
    expect(screen.getByTestId("derivacao").textContent).toContain("Chapa 15 mm");
    expect(await screen.findByText("Padrões salvos.")).toBeTruthy();
    expect((screen.getByText("Confirmar envio") as HTMLButtonElement).disabled).toBe(false);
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
                real: "MDF.COR.18.GIA",
                tipo: "MDF",
                espessura: "18",
                real_descricao: "Padrão Exemplo 18mm",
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
  // v2 (CRG-3.11): só confirma o que já foi salvo e conferido; o confirmar não salva por baixo (antes salvava + confirmava).
  it("confirmar pede a segunda confirmação e confirma só o que está salvo", async () => {
    const api = apiDuble({
      envio: vi.fn(async () =>
        envio({
          padroes: [{ coringa: "012", padrao: "GIA", nome: "Padrão Exemplo", outro_padrao: false }],
          derivacao: DERIVACAO,
        }),
      ),
    });
    montar(<EnvioPagina id={41} />, api);
    expect(await screen.findByText(/Fita Padrão Exemplo 22mm/)).toBeTruthy();
    fireEvent.click(await screen.findByText("Confirmar envio"));
    fireEvent.click(await screen.findByText("Confirmar envio de COZINHA EXEMPLO.promob"));
    await waitFor(() => expect(api.confirmarEnvio).toHaveBeenCalledWith(41, expect.any(String)));
    expect(api.salvarPadroes).not.toHaveBeenCalled();
    expect(api.salvarDeclaracao).not.toHaveBeenCalled();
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
                real: "MDF.COR.18.GIA",
                tipo: "MDF",
                espessura: "18",
                real_descricao: "Padrão Exemplo 18mm",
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
        // v2: o catálogo da tela vem de GET …/padroes (mesma regra: indisponível = aviso, nunca erro)
        padroesCoringa: vi.fn(async () => ({
          disponivel: false,
          coringas: [],
          aviso: "Cadastro de coringas em atualização.",
        })),
      }),
    );
    expect(await screen.findByText("Cadastro de coringas em atualização.")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
  // v2 (CRG-3.12a): não há mais GET de opções por coringa; o estado equivalente é o cadastro vazio (`padroes: []`).
  it("contrato v2: cadastro vazio mostra o aviso e só OUTRO PADRÃO, sem erro", async () => {
    montar(
      <EnvioPagina id={41} />,
      apiDuble({
        padroesCoringa: vi.fn(async () => ({
          disponivel: true,
          coringas: PADROES.map((c) => ({ ...c, padroes: [] })),
          aviso: null,
        })),
      }),
    );
    const selCoringa = await screen.findByLabelText("Coringa 1");
    await waitFor(() => expect((selCoringa as HTMLSelectElement).options.length).toBe(3));
    fireEvent.change(selCoringa, { target: { value: "012" } });
    expect(await screen.findByText(AVISO_CADASTRO_VAZIO)).toBeTruthy();
    const selPadrao = screen.getByLabelText("Padrão") as HTMLSelectElement;
    expect([...selPadrao.options].map((o) => o.value)).toEqual(["", OUTRO_PADRAO]);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// J1364 · contrato v2 (J1363, #1234 de 09/12 02:31Z)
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
  it("sem código vindo da API (envio v1.1): não inventa código e não mostra COPIAR", async () => {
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
  it("emissor logado só leitura; tipo e por conta obrigatórios em AT; corpo sem CNPJ nem razão social", async () => {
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

    fireEvent.change(screen.getByLabelText("Nome do projeto"), {
      target: { value: "COZINHA EXEMPLO" },
    });
    fireEvent.click(screen.getByLabelText("Não tem coringa"));
    fireEvent.click(screen.getByText("Registrar envio"));
    expect(await screen.findByText(/Escolha o tipo do envio\./)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Tipo do envio"), { target: { value: "AT" } });
    fireEvent.click(screen.getByText("Registrar envio"));
    expect(await screen.findByText(/diga se é por conta da loja ou da indústria/)).toBeTruthy();
    expect(api.criarEnvio).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Por conta de"), { target: { value: "INDUSTRIA" } });
    fireEvent.change(screen.getByLabelText("Ordem de compra (opcional)"), {
      target: { value: " OC-77 " },
    });
    fireEvent.change(screen.getByLabelText("Observação (opcional)"), {
      target: { value: "Entregar pela manhã" },
    });
    fireEvent.click(screen.getByLabelText(/Tem consumidor final/));
    fireEvent.click(screen.getByText("Registrar envio"));
    await waitFor(() => expect(api.criarEnvio).toHaveBeenCalledTimes(1));
    const corpo = (api.criarEnvio as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(corpo).toEqual({
      nome_arquivo: "COZINHA EXEMPLO",
      tem_coringa: false,
      tipo: "AT",
      por_conta: "INDUSTRIA",
      ordem_compra: "OC-77",
      observacao: "Entregar pela manhã",
      consumidor_final: true,
    });
    expect(JSON.stringify(corpo)).not.toMatch(/cnpj|razao|codigo_envio/i);
  });
  it("regras puras: por conta só em AT; observação até 600", () => {
    expect(problemasDoCabecalho({ ...cabecalhoVazio(), tipo: "VENDA" })).toEqual([]);
    expect(problemasDoCabecalho({ ...cabecalhoVazio(), tipo: "AT_ESPECIAL" })).toEqual([
      "Em assistência técnica, diga se é por conta da loja ou da indústria.",
    ]);
    expect(camposDoCabecalho({ ...cabecalhoVazio(), tipo: "VENDA", porConta: "LOJA" })).toEqual({
      tipo: "VENDA",
      consumidor_final: false,
    });
    expect(
      camposDoCabecalho({ ...cabecalhoVazio(), tipo: "VENDA", observacao: "x".repeat(700) })
        .observacao,
    ).toHaveLength(600);
  });
  it("RASCUNHO: edita o cabeçalho (PUT …/cabecalho) com o emissor só leitura", async () => {
    const api = apiDuble();
    montar(<EnvioPagina id={41} />, api);
    const oc = (await screen.findByLabelText("Ordem de compra (opcional)")) as HTMLInputElement;
    expect(oc.value).toBe("#OC 123");
    expect((screen.getByLabelText("CNPJ do emissor") as HTMLInputElement).readOnly).toBe(true);
    expect((screen.getByLabelText("CNPJ do emissor") as HTMLInputElement).value).toBe(
      "00.000.000/0001-91",
    );
    fireEvent.change(oc, { target: { value: "OC-88" } });
    fireEvent.click(screen.getByText("Salvar dados do pedido"));
    await waitFor(() =>
      // contrato v2.0 §2.3: no PUT, ausente mantém e `null` limpa; a tela manda o formulário inteiro (vazio = null)
      expect(api.salvarCabecalho).toHaveBeenCalledWith(41, {
        tipo: "VENDA",
        ordem_compra: "OC-88",
        por_conta: null,
        observacao: null,
        consumidor_final: false,
      }),
    );
    expect(await screen.findByText("Dados do pedido salvos.")).toBeTruthy();
  });
  it("confirmado: cabeçalho só leitura, sem campos nem botão de salvar", async () => {
    montar(
      <EnvioPagina id={41} />,
      apiDuble({
        envio: vi.fn(async () =>
          envio({ situacao: "CONFIRMADO", editavel: false, tipo: "AT", por_conta: "LOJA" }),
        ),
      }),
    );
    const cab = await screen.findByTestId("cabecalho-envio");
    expect(cab.textContent).toContain("Assistência técnica · por conta da Loja");
    expect(cab.textContent).toContain("#OC 123");
    expect(screen.queryByText("Salvar dados do pedido")).toBeNull();
    expect(screen.queryByLabelText("Tipo do envio")).toBeNull();
  });
});

describe("arquivos do envio (PUT cru)", () => {
  // contrato v2 atualizado (02:55Z): sem aviso SEM_ARQUIVO; a falta vem de `arquivos` (vigente por tipo), só em RASCUNHO
  it("anexa o .promob e mostra na lista; sem .promob e XML, o aviso de arquivo pendente", async () => {
    const api = apiDuble();
    montar(<EnvioPagina id={41} />, api);
    expect(await screen.findByText(AVISO_SEM_ARQUIVO)).toBeTruthy();
    const arquivo = new File(["conteudo"], "COZINHA EXEMPLO.promob");
    fireEvent.change(screen.getByLabelText("Anexar projeto (.promob)"), {
      target: { files: [arquivo] },
    });
    await waitFor(() => expect(api.enviarArquivo).toHaveBeenCalledWith(41, "PROMOB", arquivo));
    expect((await screen.findByTestId("arquivos")).textContent).toContain("COZINHA EXEMPLO.promob");
  });
  it("XML que não é do Promob e .promob com outra extensão não sobem", async () => {
    const api = apiDuble();
    montar(<EnvioPagina id={41} />, api);
    fireEvent.change(await screen.findByLabelText("Anexar XML do projeto"), {
      target: { files: [new File(["PK binário"], "x.xml")] },
    });
    expect(await screen.findByText(/não parece o XML do Promob/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Anexar projeto (.promob)"), {
      target: { files: [new File(["x"], "x.zip")] },
    });
    expect(await screen.findByText("Escolha o arquivo .promob do projeto.")).toBeTruthy();
    expect(api.enviarArquivo).not.toHaveBeenCalled();
  });
});

describe("coringa v2 (CRG-3.11 a 3.13, CRG-1.3)", () => {
  async function escolherCoringa() {
    const selCoringa = await screen.findByLabelText("Coringa 1");
    await waitFor(() => expect((selCoringa as HTMLSelectElement).options.length).toBe(3));
    fireEvent.change(selCoringa, { target: { value: "012" } });
    return (await screen.findByLabelText("Padrão")) as HTMLSelectElement;
  }

  it("regras puras: padrão repetido, OUTRO PADRÃO sem texto, corpo e rótulo", () => {
    expect(
      problemasDosPadroes(true, [
        { coringa: "012", padrao: "GIA", outro: "" },
        { coringa: "012", padrao: "NOG", outro: "" },
      ]),
    ).toContain("Cada coringa só pode ter um padrão por envio.");
    expect(
      problemasDosPadroes(true, [{ coringa: "012", padrao: OUTRO_PADRAO, outro: " " }]),
    ).toContain("Descreva o OUTRO PADRÃO (fabricante, nome e cor).");
    expect(
      montarPadroes(
        true,
        [
          { coringa: "012", padrao: "GIA", outro: "" },
          { coringa: "013", padrao: OUTRO_PADRAO, outro: "  Texto  " },
          { coringa: "014", padrao: "", outro: "" },
        ],
        4,
      ),
    ).toEqual({
      tem_coringa: true,
      padroes: [
        { coringa: "012", padrao: "GIA" },
        { coringa: "013", outro_padrao: "Texto" },
      ],
      versao: 4,
    });
    expect(rotuloCoringaV2(PADROES[0])).toBe("Coringa 2 · Grupo 1 · 15/18 mm");
  });
  it("OUTRO PADRÃO: texto livre obrigatório e corpo com outro_padrao", async () => {
    const api = apiDuble();
    montar(<EnvioPagina id={41} />, api);
    const selPadrao = await escolherCoringa();
    fireEvent.change(selPadrao, { target: { value: OUTRO_PADRAO } });
    expect(
      await screen.findByText("Descreva o OUTRO PADRÃO (fabricante, nome e cor)."),
    ).toBeTruthy();
    expect(screen.getByText(AVISO_OUTRO_PADRAO)).toBeTruthy();
    expect((screen.getByText("Salvar e ver derivação") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Descreva o outro padrão"), {
      target: { value: "  Fabricante X Carvalho Claro  " },
    });
    fireEvent.click(screen.getByText("Salvar e ver derivação"));
    await waitFor(() =>
      expect(api.salvarPadroes).toHaveBeenCalledWith(41, {
        tem_coringa: true,
        padroes: [{ coringa: "012", outro_padrao: "Fabricante X Carvalho Claro" }],
        versao: 1,
      }),
    );
  });
  it("SEM EQUIVALENTE aparece como aviso, sem travar a confirmação", async () => {
    montar(
      <EnvioPagina id={41} />,
      apiDuble({
        envio: vi.fn(async () =>
          envio({
            padroes: [
              { coringa: "012", padrao: "GIA", nome: "Padrão Exemplo", outro_padrao: false },
            ],
            pendencias: ["SEM_EQUIVALENTE"],
            derivacao: [
              DERIVACAO[0],
              { ...DERIVACAO[1], real: null, real_descricao: null, situacao: "SEM_EQUIVALENTE" },
            ],
          }),
        ),
      }),
    );
    expect(await screen.findByText("SEM EQUIVALENTE")).toBeTruthy();
    expect(screen.getAllByText(AVISO_SEM_EQUIVALENTE).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByRole("alert")).toBeNull();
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
            padroes: [
              {
                coringa: "012",
                padrao: null,
                nome: "Fabricante X Carvalho Claro",
                outro_padrao: true,
              },
            ],
          }),
        ),
      }),
    );
    const leitura = await screen.findByTestId("padroes-leitura");
    expect(leitura.textContent).toContain("OUTRO PADRÃO: Fabricante X Carvalho Claro");
    await waitFor(() => expect(leitura.textContent).toContain("Coringa 2 · Grupo 1"));
    expect(screen.queryByText("Salvar e ver derivação")).toBeNull();
    expect(screen.queryByText("Confirmar envio")).toBeNull();
    expect(screen.queryByLabelText("Coringa 1")).toBeNull();
    expect(screen.queryByLabelText("Anexar projeto (.promob)")).toBeNull();
    expect(screen.getByTestId("codigo-envio-valor").textContent).toBe("7K2M9QX4B");
  });
});

describe("arquivos: aviso de pendência pelos arquivos vigentes", () => {
  const arq = (tipo: string) => ({
    tipo,
    nome: `x.${tipo}`,
    tamanho: 1,
    sha256: "c".repeat(64),
    em: "",
  });
  it("some com .promob e XML; não aparece depois de confirmado", () => {
    const base = { trilha: [], import_key: null, avisos: [], codigo_envio: "7K2M9QX4B" };
    expect(
      pendenciasDoEnvio({ ...base, situacao: "RASCUNHO", arquivos: [arq("PROMOB")] }),
    ).toContain(AVISO_SEM_ARQUIVO);
    expect(
      pendenciasDoEnvio({ ...base, situacao: "RASCUNHO", arquivos: [arq("PROMOB"), arq("XML")] }),
    ).not.toContain(AVISO_SEM_ARQUIVO);
    expect(pendenciasDoEnvio({ ...base, situacao: "CONFIRMADO", arquivos: [] })).not.toContain(
      AVISO_SEM_ARQUIVO,
    );
  });
});

describe("cabeçalho no PUT (contrato v2.0 §2.3)", () => {
  it("campo esvaziado vai null; por conta fora de AT vai null (o contrato recusa por_conta fora de AT)", () => {
    expect(
      cabecalhoParaSalvar({
        tipo: "VENDA",
        porConta: "LOJA",
        oc: "  ",
        observacao: "",
        consumidorFinal: true,
      }),
    ).toEqual({
      tipo: "VENDA",
      ordem_compra: null,
      por_conta: null,
      observacao: null,
      consumidor_final: true,
    });
    expect(
      cabecalhoParaSalvar({
        tipo: "AT",
        porConta: "INDUSTRIA",
        oc: "OC 1",
        observacao: " x ",
        consumidorFinal: false,
      }),
    ).toEqual({
      tipo: "AT",
      ordem_compra: "OC 1",
      por_conta: "INDUSTRIA",
      observacao: "x",
      consumidor_final: false,
    });
  });
});
