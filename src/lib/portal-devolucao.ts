// Portal do Parceiro (J2049) — pedido devolvido para a loja corrigir: tipos e regras de apresentação (puras, testáveis).
// Contrato: mowig-api docs/portal/CONTRATO-DEVOLUCAO-LOJA.md (J2046). A API decide tudo; aqui só se escolhe o que mostrar.
// Nenhuma conta com dinheiro: o portal não calcula nem promete crédito. Valor nulo = "—", nunca zero.
import type { EnvioPortal, PedidoDevolvido, Quadro } from "@/lib/portal-api";

export interface DevolucaoPedido {
  situacao: "DEVOLVIDO" | "DESFEITA";
  motivo: string;
  motivo_texto: string;
  texto: string;
  devolvido_em: string;
  /** Reais. Nulo = o papel não vê valores, ou o Financeiro não respondeu. */
  pago: number | null;
  credito_gerado: number | null;
  credito_da_loja: number | null;
  virou_credito: boolean;
  pedido_novo: number | null;
  envio_id: number | null;
  pode_corrigir: boolean;
}

export const TEXTO_SEM_CREDITO =
  "Este pedido não será produzido. Corrija o projeto e envie como pedido novo; ele já sai ligado a este.";
export const TEXTO_CREDITO_INTEIRO =
  "O valor pago virou crédito. Você pode usar no pedido corrigido ou em outro.";
export const TEXTO_CREDITO_PARCIAL =
  "O valor que virou crédito pode ser usado no pedido corrigido ou em outro.";

/** O que mostrar de dinheiro. Nulo = nada (papel sem valores, devolução desfeita ou pedido sem pagamento). */
export function creditoDaDevolucao(
  d: DevolucaoPedido,
  verValores: boolean,
): { mostraGerado: boolean; texto: string | null } | null {
  if (!verValores || d.situacao !== "DEVOLVIDO") return null;
  if (d.pago === 0 && d.credito_gerado === 0) return null;
  const inteiro = d.pago !== null && d.credito_gerado === d.pago;
  return {
    // o crédito pode ser menor que o pago: a diferença fica à vista
    mostraGerado: !inteiro,
    texto: !d.virou_credito ? null : inteiro ? TEXTO_CREDITO_INTEIRO : TEXTO_CREDITO_PARCIAL,
  };
}

/** Pedidos devolvidos do quadro. Campo opcional: API que não manda = lista vazia e a tela de sempre. */
export function devolvidosDoQuadro(q: Pick<Quadro, "devolvidos">): PedidoDevolvido[] {
  return Array.isArray(q.devolvidos) ? q.devolvidos : [];
}

/** O pedido que `numero` substitui, pelo envio que o originou. */
export function substituidoPeloEnvio(
  envios: Pick<EnvioPortal, "pedido" | "substitui_pedido">[],
  numero: number,
): number | null {
  return envios.find((e) => e.pedido === numero && e.substitui_pedido)?.substitui_pedido ?? null;
}
