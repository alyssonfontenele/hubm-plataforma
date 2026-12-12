// Portal do Parceiro (J1261) — "Próximos passos" do Início: derivação a partir do quadro e respeito às capacidades.
// Dados 100% sintéticos (repo público, POR-H11).
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

afterEach(cleanup);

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
}));

import { pendenciasDoQuadro, ProximosPassos } from "@/components/portal/ProximosPassos";
import {
  COLUNAS_QUADRO,
  type CapacidadesPortal,
  type CartaoPedido,
  type ColetaPortal,
  type Quadro,
} from "@/lib/portal-api";

const CAP_GESTOR: CapacidadesPortal = {
  verValores: true,
  cobranca: true,
  implantar: false,
  gerirLoja: true,
  coleta: true,
};
const CAP_CONSULTA: CapacidadesPortal = {
  verValores: false,
  cobranca: false,
  implantar: false,
  gerirLoja: false,
};

const cartao = (numero: number, marca: string | null = null): CartaoPedido => ({
  numero,
  oc: null,
  emitidoEm: null,
  entregaPrevista: null,
  marca,
});

function quadro(porColuna: Partial<Record<string, CartaoPedido[]>>): Quadro {
  return {
    ok: true,
    foraDoQuadro: 0,
    colunas: COLUNAS_QUADRO.map((id) => ({
      id,
      rotulo: id,
      semFonte: false,
      aviso: null,
      pedidos: porColuna[id] ?? [],
    })),
  };
}

const coleta = (
  pedidos: number[],
  situacao: ColetaPortal["situacao"] = "SOLICITADA",
): ColetaPortal => ({
  id: 301,
  situacao,
  slot: { id: 1, data: "2026-12-07", turno: "MANHA", rotuloTurno: "Manhã" },
  quemBusca: { tipo: "VEICULO_PROPRIO", placa: null, motorista: null },
  observacao: null,
  motivo: null,
  pedidos,
  solicitadaEm: "2026-12-04T10:00:00Z",
  confirmadaEm: null,
  despachadaEm: null,
  documentos: 0,
  podeRemarcarOuCancelar: true,
});

const Q = quadro({
  AGUARDANDO_LIBERACAO_FINANCEIRA: [cartao(101), cartao(102)],
  EM_PRODUCAO: [cartao(103, "SUSPENSO")],
  AGUARDANDO_COLETA: [cartao(104), cartao(105)],
});

describe("pendenciasDoQuadro", () => {
  it("gestor: pagamento, coleta (só pedidos sem coleta ativa) e suspensos, nessa ordem", () => {
    expect(pendenciasDoQuadro(Q, CAP_GESTOR, [coleta([105])])).toEqual([
      { tipo: "pagar", pedidos: [101, 102] },
      { tipo: "coleta", pedidos: [104] },
      { tipo: "suspenso", pedido: 103 },
    ]);
  });

  it("coleta cancelada não tira o pedido da pendência", () => {
    const p = pendenciasDoQuadro(Q, CAP_GESTOR, [coleta([105], "CANCELADA")]);
    expect(p.find((x) => x.tipo === "coleta")).toEqual({ tipo: "coleta", pedidos: [104, 105] });
  });

  it("sem capacidade de cobrança nem de coleta: só o aviso de suspenso", () => {
    expect(pendenciasDoQuadro(Q, CAP_CONSULTA)).toEqual([{ tipo: "suspenso", pedido: 103 }]);
  });

  it("quadro sem pendências: lista vazia", () => {
    expect(pendenciasDoQuadro(quadro({ EM_PRODUCAO: [cartao(9)] }), CAP_GESTOR)).toEqual([]);
  });
});

describe("ProximosPassos", () => {
  it("mostra contagem, números dos pedidos e os atalhos das telas que já existem", () => {
    render(<ProximosPassos pendencias={pendenciasDoQuadro(Q, CAP_GESTOR)} />);
    expect(screen.getByRole("heading", { name: "Próximos passos" })).toBeTruthy();
    const pagar = screen.getByTestId("passo-pagar");
    expect(pagar.textContent).toContain("Pedidos aguardam pagamento");
    expect(pagar.textContent).toContain("101, 102");
    expect(screen.getByRole("link", { name: "Montar cobrança" }).getAttribute("href")).toBe(
      "/portal/cobrancas",
    );
    expect(screen.getByRole("link", { name: "Abrir pedido" }).getAttribute("href")).toBe(
      "/portal/pedido/103",
    );
    expect(screen.getByTestId("passo-coleta").textContent).toContain("Pedidos prontos para coleta");
  });

  it("sem pendências: mensagem e nenhum atalho", () => {
    render(<ProximosPassos pendencias={[]} />);
    expect(screen.getByText("Nenhuma pendência no momento.")).toBeTruthy();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });
});
