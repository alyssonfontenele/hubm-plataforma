// Portal do Parceiro (J1308, CRG-3) — envios e coringa declarado: liberação, declaração (um material por coringa), confirmar
// (depois só leitura), pendências e regras puras. API em dublê; Link do router vira <a>. Dados 100% sintéticos (repo público).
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

function envio(extra: Partial<EnvioPortal> = {}): EnvioPortal {
  return {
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
  it("declara um coringa, mostra fita derivada e salva com a versão", async () => {
    const api = apiDuble();
    montar(<EnvioPagina id={41} />, api);
    const selCoringa = await screen.findByLabelText("Coringa 1");
    await waitFor(() => expect((selCoringa as HTMLSelectElement).options.length).toBe(3)); // vazio + 2 MDF (fita fora)
    fireEvent.change(selCoringa, { target: { value: "CUR.COR.18.012" } });
    const selReal = await screen.findByLabelText("Material real");
    await waitFor(() => expect((selReal as HTMLSelectElement).options.length).toBe(2));
    fireEvent.change(selReal, { target: { value: "MDF.COR.18.GIA" } });
    expect(await screen.findByText(/FTPVC122.GIA/)).toBeTruthy();
    fireEvent.click(screen.getByText("Salvar rascunho"));
    await waitFor(() =>
      expect(api.salvarDeclaracao).toHaveBeenCalledWith(41, {
        tem_coringa: true,
        linhas: [{ coringa: "CUR.COR.18.012", real: "MDF.COR.18.GIA" }],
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
  it("confirmar pede a segunda confirmação e manda salvar + confirmar", async () => {
    const api = apiDuble({
      envio: vi.fn(async () =>
        envio({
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
