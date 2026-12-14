// Portal Mowig — J1430: USUÁRIOS DA LOJA (POR-SEG-2) e VER COMO A LOJA (POR-ALC-1). API em dublê; dados 100% sintéticos.
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const navegar = vi.fn();
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...resto }: Record<string, unknown> & { children?: ReactNode }) => {
    const { activeOptions: _a, params: _p, search: _s, ...attrs } = resto;
    return (
      <a href={String(to)} {...(attrs as object)}>
        {children}
      </a>
    );
  },
  useNavigate: () => navegar,
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ signOut: vi.fn(async () => {}) }) }));

import {
  FaixaVerComo,
  meParaTela,
  PortalApiProvider,
  PortalMenu,
  PortalMeProvider,
} from "@/components/portal/PortalCasca";
import { UsuariosLojaPagina } from "@/components/portal/UsuariosLojaPagina";
import { CobrancasPagina } from "@/components/portal/CobrancasPagina";
import { VerComoSeletor } from "@/components/portal/VerComoSeletor";
import {
  PortalApiErro,
  type CapacidadesPortal,
  type PortalApi,
  type PortalMe,
  type UsuarioLoja,
} from "@/lib/portal-api";
import { lerLojaVerComo, sairDoVerComo } from "@/lib/portal-ver-como";

const CAP_GESTOR: CapacidadesPortal = {
  verValores: true,
  cobranca: true,
  implantar: true,
  gerirLoja: true,
  coleta: true,
};
const CAP_FIN: CapacidadesPortal = {
  verValores: true,
  cobranca: true,
  implantar: false,
  gerirLoja: false,
};

function meDe(cap: CapacidadesPortal, extra: Partial<PortalMe> = {}): PortalMe {
  return {
    ok: true,
    usuario: { email: "gestora@loja-ficticia.example", papel: "GESTOR" },
    capacidades: cap,
    cliente: {
      numero: 9001,
      razaoSocial: "Loja Fictícia Ltda",
      nomeFantasia: "Loja Fictícia",
      cnpj: "00.000.000/0001-00",
    },
    ...extra,
  };
}
const ME_VER_COMO = meDe(CAP_GESTOR, {
  somenteLeitura: true,
  verComo: {
    perfil: "SUPERVISAO_COMERCIAL",
    escopo: "COMPLETO",
    email: "supervisao@equipe.example",
  },
});

function usuario(p: Partial<UsuarioLoja>): UsuarioLoja {
  return {
    id: 1,
    email: "ana@loja-ficticia.example",
    nome: "Ana Fictícia",
    alcada: "CONSULTA",
    situacao: "ATIVO",
    desde: "2026-12-01T10:00:00Z",
    bloqueadoEm: null,
    contaHubm: "ATIVO",
    ultimoAcesso: "2026-12-12T14:30:00Z",
    voce: false,
    ...p,
  };
}

const LISTA: UsuarioLoja[] = [
  usuario({
    id: 10,
    email: "gestora@loja-ficticia.example",
    nome: "Gestora Fictícia",
    alcada: "GESTOR",
    voce: true,
  }),
  usuario({ id: 11 }),
  usuario({
    id: 5,
    email: "bruno@loja-ficticia.example",
    nome: "Bruno Fictício",
    situacao: "BLOQUEADO",
    bloqueadoEm: "2026-12-05T10:00:00Z",
    ultimoAcesso: null,
  }),
];

function apiDuble(s: Partial<PortalApi> = {}): PortalApi {
  return {
    usuarios: vi.fn(async () => LISTA),
    convidarUsuario: vi.fn(async (c: { email: string }) =>
      usuario({ id: 99, email: c.email, contaHubm: "CONVITE_ENVIADO" }),
    ),
    bloquearUsuario: vi.fn(async () => ({
      usuario: usuario({ situacao: "BLOQUEADO" }),
      hubm: { ok: true, erro: null },
    })),
    desbloquearUsuario: vi.fn(async () => usuario({})),
    mudarAlcada: vi.fn(async () => ({
      usuario: usuario({ alcada: "FINANCEIRO" }),
      trocaDeSenha: { ok: true, erro: null },
    })),
    redefinirSenha: vi.fn(async () => usuario({})),
    cobrancas: vi.fn(async () => ({ ok: true as const, disponivel: true, itens: [], aviso: null })),
    cobravel: vi.fn(async () => ({
      ok: true as const,
      pedidos: [],
      credito: { elegivelCentavos: 0, reservadoCentavos: 0, disponivelCentavos: 0 },
    })),
    ...s,
  } as unknown as PortalApi;
}

function montar(ui: ReactNode, api: PortalApi, me: PortalMe) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={qc}>
      <PortalApiProvider api={api}>
        <PortalMeProvider me={me}>{ui}</PortalMeProvider>
      </PortalApiProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  sairDoVerComo();
  navegar.mockReset();
});

describe("USUÁRIOS DA LOJA (gestor)", () => {
  it("lista nome, e-mail, alçada, situação e último acesso; bloqueado vem depois dos ativos", async () => {
    montar(<UsuariosLojaPagina />, apiDuble(), meDe(CAP_GESTOR));
    const linhas = await screen.findAllByTestId(/^usuario-/);
    expect(linhas.map((l) => l.getAttribute("data-testid"))).toEqual([
      "usuario-11",
      "usuario-10",
      "usuario-5",
    ]);
    const ana = within(linhas[0]!);
    expect(ana.getByText("Ana Fictícia")).toBeTruthy();
    expect(ana.getByText("ana@loja-ficticia.example")).toBeTruthy();
    expect(
      (ana.getByLabelText("Alçada de ana@loja-ficticia.example") as HTMLSelectElement).value,
    ).toBe("CONSULTA");
    expect(ana.getByText("Ativo")).toBeTruthy();
    expect(ana.getByText(/12\/12\/2026/)).toBeTruthy();
    const bruno = within(linhas[2]!);
    expect(bruno.getByText("Bloqueado")).toBeTruthy();
    expect(bruno.getByText("Nunca entrou")).toBeTruthy();
    expect(bruno.getByRole("button", { name: "Desbloquear" })).toBeTruthy();
    expect(bruno.queryByRole("button", { name: "Bloquear" })).toBeNull();
    expect(screen.getByRole("button", { name: "Convidar novo usuário" })).toBeTruthy();
  });

  it("gestor tentando bloquear o próprio acesso: a tela mostra a mensagem do 409 da API", async () => {
    const msg =
      "Você não pode bloquear o seu próprio acesso. Peça a outro gestor da loja ou à Mowig.";
    const api = apiDuble({
      bloquearUsuario: vi.fn(async () =>
        Promise.reject(new PortalApiErro(409, "PROPRIO_USUARIO", msg)),
      ),
    });
    montar(<UsuariosLojaPagina />, api, meDe(CAP_GESTOR));
    const eu = within(await screen.findByTestId("usuario-10"));
    fireEvent.click(eu.getByRole("button", { name: "Bloquear" }));
    fireEvent.click(eu.getByRole("button", { name: "Confirmar bloqueio" }));
    expect((await screen.findByRole("alert")).textContent).toBe(msg);
    expect(api.bloquearUsuario).toHaveBeenCalledWith(10);
  });

  it("mudar alçada, desbloquear e redefinir senha chamam o contrato com o id do usuário", async () => {
    const api = apiDuble();
    montar(<UsuariosLojaPagina />, api, meDe(CAP_GESTOR));
    const ana = within(await screen.findByTestId("usuario-11"));
    fireEvent.change(ana.getByLabelText("Alçada de ana@loja-ficticia.example"), {
      target: { value: "FINANCEIRO" },
    });
    fireEvent.click(ana.getByRole("button", { name: "Mudar alçada" }));
    await waitFor(() => expect(api.mudarAlcada).toHaveBeenCalledWith(11, "FINANCEIRO"));
    expect((await screen.findByRole("status")).textContent).toContain("Financeiro");
    fireEvent.click(
      within(await screen.findByTestId("usuario-11")).getByRole("button", {
        name: "Redefinir senha",
      }),
    );
    await waitFor(() => expect(api.redefinirSenha).toHaveBeenCalledWith(11));
    fireEvent.click(
      within(await screen.findByTestId("usuario-5")).getByRole("button", { name: "Desbloquear" }),
    );
    await waitFor(() => expect(api.desbloquearUsuario).toHaveBeenCalledWith(5));
  });

  it("convidar: envia nome, e-mail (minúsculo) e alçada; nunca loja nem cliente", async () => {
    const api = apiDuble();
    montar(<UsuariosLojaPagina />, api, meDe(CAP_GESTOR));
    fireEvent.click(await screen.findByRole("button", { name: "Convidar novo usuário" }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Carla Fictícia" } });
    fireEvent.change(screen.getByLabelText("E-mail"), {
      target: { value: "Carla@Loja-Ficticia.example" },
    });
    fireEvent.change(screen.getByLabelText("Alçada"), { target: { value: "IMPLANTADOR" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar convite" }));
    await waitFor(() =>
      expect(api.convidarUsuario).toHaveBeenCalledWith({
        nome: "Carla Fictícia",
        email: "carla@loja-ficticia.example",
        alcada: "IMPLANTADOR",
      }),
    );
    expect((await screen.findByRole("status")).textContent).toBe(
      "Convite enviado para carla@loja-ficticia.example.",
    );
  });

  it("vendo como a loja: a lista aparece e NENHUM botão de ação", async () => {
    montar(<UsuariosLojaPagina />, apiDuble(), ME_VER_COMO);
    await screen.findAllByTestId(/^usuario-/);
    expect(screen.queryAllByRole("button")).toEqual([]);
    expect(screen.queryAllByRole("combobox")).toEqual([]);
  });

  it("sem a capacidade gerirLoja: nem consulta a API", async () => {
    const api = apiDuble();
    montar(<UsuariosLojaPagina />, api, meDe(CAP_FIN));
    expect(screen.getByText("Só o gestor da loja gerencia os acessos.")).toBeTruthy();
    expect(api.usuarios).not.toHaveBeenCalled();
  });
});

describe("menu", () => {
  it("aba Usuários da loja só para quem gere a loja", () => {
    const { unmount } = render(<PortalMenu me={meDe(CAP_GESTOR)} ativa="pedidos" />);
    expect(screen.getByText("Usuários da loja")).toBeTruthy();
    unmount();
    render(<PortalMenu me={meDe(CAP_FIN)} ativa="pedidos" />);
    expect(screen.queryByText("Usuários da loja")).toBeNull();
  });

  it("financeiro vendo como a loja: só Cobranças e Usuário", () => {
    const me = meDe(
      { ...CAP_FIN },
      {
        somenteLeitura: true,
        verComo: { perfil: "FINANCEIRO", escopo: "COBRANCA", email: "fin@equipe.example" },
      },
    );
    render(<PortalMenu me={meParaTela(me)} ativa="cobrancas" />);
    expect(screen.getAllByRole("link").map((l) => l.textContent)).toEqual(["Cobranças", "Usuário"]);
  });
});

describe("VER COMO A LOJA", () => {
  it("faixa fixa: VOCÊ ESTÁ VENDO COMO <LOJA> · SÓ LEITURA", () => {
    const qc = new QueryClient();
    render(
      <QueryClientProvider client={qc}>
        <FaixaVerComo loja="Loja Fictícia" />
      </QueryClientProvider>,
    );
    expect(screen.getByTestId("faixa-ver-como").textContent).toContain(
      "VOCÊ ESTÁ VENDO COMO LOJA FICTÍCIA · SÓ LEITURA",
    );
  });

  it("só leitura tira as capacidades de escrever (implantar, coleta); a loja normal fica igual", () => {
    expect(meParaTela(ME_VER_COMO).capacidades).toMatchObject({
      implantar: false,
      coleta: false,
      verValores: true,
    });
    const normal = meDe(CAP_GESTOR);
    expect(meParaTela(normal)).toBe(normal);
  });

  it("cobranças vendo como a loja: sem Montar cobrança", async () => {
    const api = apiDuble();
    montar(<CobrancasPagina />, api, ME_VER_COMO);
    await waitFor(() => expect(api.cobrancas).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Montar cobrança" })).toBeNull();
  });

  it("seletor: busca no servidor, mostra o perfil e guarda a loja escolhida na sessão", async () => {
    const buscar = vi.fn(async (q: string) => ({
      perfis: ["REPRESENTANTE" as const],
      lojas:
        q === "alfa"
          ? [
              {
                numero: 9001,
                nome: "Alfa Fictícia",
                razaoSocial: "Alfa Fictícia Ltda",
                cnpj: "11.222.333/0001-81",
              },
            ]
          : [],
    }));
    const escolhida = vi.fn();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <VerComoSeletor buscar={buscar} aoEscolher={escolhida} />
      </QueryClientProvider>,
    );
    expect((await screen.findByTestId("perfis-ver-como")).textContent).toContain("Representante");
    fireEvent.change(screen.getByLabelText("Nome ou CNPJ"), { target: { value: " alfa " } });
    fireEvent.click(screen.getByRole("button", { name: "Buscar loja" }));
    fireEvent.click(await screen.findByRole("button", { name: "Ver como Alfa Fictícia" }));
    expect(buscar).toHaveBeenLastCalledWith("alfa");
    expect(lerLojaVerComo()).toEqual({ numero: 9001, nome: "Alfa Fictícia" });
    expect(escolhida).toHaveBeenCalled();
  });
});
