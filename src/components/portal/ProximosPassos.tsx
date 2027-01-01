// Portal do Parceiro (J1261) — "Próximos passos" do Início.
// Só apresentação: deriva as pendências do quadro (GET /v1/portal/pedidos) e das coletas que a tela já carrega. Nenhuma chamada nova,
// nenhuma regra nova: a coluna onde o pedido está e a marca do cartão vêm da API; os atalhos respeitam as mesmas capacidades do quadro.
import { Link } from "@tanstack/react-router";
import type { CapacidadesPortal, ColetaPortal, Quadro } from "@/lib/portal-api";
import { devolvidosDoQuadro } from "@/lib/portal-devolucao";
import { coletaPorPedido, podeGerirColeta } from "@/lib/portal-coletas";

export type Pendencia =
  | { tipo: "devolvido"; pedidos: number[] }
  | { tipo: "pagar"; pedidos: number[] }
  | { tipo: "coleta"; pedidos: number[] }
  | { tipo: "suspenso"; pedido: number };

const plural = (n: number, um: string, varios: string) => (n === 1 ? um : varios);

/** Pendências do parceiro a partir do quadro. Ordem: devolvidos, pagamento, coleta, pedidos suspensos. */
export function pendenciasDoQuadro(
  quadro: Quadro,
  cap: CapacidadesPortal,
  coletas: ColetaPortal[] = [],
): Pendencia[] {
  const coluna = (id: string) => quadro.colunas.find((c) => c.id === id)?.pedidos ?? [];
  const lista: Pendencia[] = [];

  const devolvidos = devolvidosDoQuadro(quadro).map((p) => p.numero);
  if (devolvidos.length > 0) lista.push({ tipo: "devolvido", pedidos: devolvidos });

  if (cap.cobranca) {
    const aPagar = coluna("AGUARDANDO_LIBERACAO_FINANCEIRA").map((p) => p.numero);
    if (aPagar.length > 0) lista.push({ tipo: "pagar", pedidos: aPagar });
  }

  if (podeGerirColeta(cap)) {
    const comColeta = coletaPorPedido(coletas);
    const prontos = coluna("AGUARDANDO_COLETA")
      .filter((p) => !comColeta.has(p.numero))
      .map((p) => p.numero);
    if (prontos.length > 0) lista.push({ tipo: "coleta", pedidos: prontos });
  }

  for (const c of quadro.colunas) {
    for (const p of c.pedidos) {
      if (p.marca === "SUSPENSO") lista.push({ tipo: "suspenso", pedido: p.numero });
    }
  }
  return lista;
}

function Item({ pendencia }: { pendencia: Pendencia }) {
  if (pendencia.tipo === "devolvido") {
    const n = pendencia.pedidos.length;
    return (
      <li className="portal-passo" data-testid="passo-devolvido">
        <span className="portal-passo-numero">{n}</span>
        <div className="portal-passo-texto">
          <strong>{plural(n, "Pedido devolvido", "Pedidos devolvidos")} para corrigir</strong>
          <span className="portal-meta">{pendencia.pedidos.join(", ")}</span>
        </div>
        {n === 1 ? (
          <Link
            to="/portal/pedido/$numero"
            params={{ numero: String(pendencia.pedidos[0]) }}
            className="portal-link portal-passo-acao"
          >
            Abrir pedido
          </Link>
        ) : (
          <a href="#devolvidos" className="portal-link portal-passo-acao">
            Ver na lista
          </a>
        )}
      </li>
    );
  }
  if (pendencia.tipo === "pagar") {
    const n = pendencia.pedidos.length;
    return (
      <li className="portal-passo" data-testid="passo-pagar">
        <span className="portal-passo-numero">{n}</span>
        <div className="portal-passo-texto">
          <strong>
            {plural(n, "Pedido aguarda", "Pedidos aguardam")} pagamento para entrar em produção
          </strong>
          <span className="portal-meta">{pendencia.pedidos.join(", ")}</span>
        </div>
        <Link to="/portal/cobrancas" className="portal-link portal-passo-acao">
          Montar cobrança
        </Link>
      </li>
    );
  }
  if (pendencia.tipo === "coleta") {
    const n = pendencia.pedidos.length;
    return (
      <li className="portal-passo" data-testid="passo-coleta">
        <span className="portal-passo-numero">{n}</span>
        <div className="portal-passo-texto">
          <strong>{plural(n, "Pedido pronto", "Pedidos prontos")} para coleta</strong>
          <span className="portal-meta">
            Marque no quadro, na etapa de coleta, e agende o horário.
          </span>
        </div>
        <a href="#pedidos" className="portal-link portal-passo-acao">
          Ver no quadro
        </a>
      </li>
    );
  }
  return (
    <li className="portal-passo" data-testid={`passo-suspenso-${pendencia.pedido}`}>
      <span className="portal-passo-numero" aria-hidden="true">
        !
      </span>
      <div className="portal-passo-texto">
        <strong>Pedido {pendencia.pedido} suspenso</strong>
        <span className="portal-meta">Confira o andamento no detalhe do pedido.</span>
      </div>
      <Link
        to="/portal/pedido/$numero"
        params={{ numero: String(pendencia.pedido) }}
        className="portal-link portal-passo-acao"
      >
        Abrir pedido
      </Link>
    </li>
  );
}

export function ProximosPassos({ pendencias }: { pendencias: Pendencia[] }) {
  return (
    <section className="portal-secao" aria-labelledby="proximos-passos">
      <h2 id="proximos-passos" className="portal-secao-titulo">
        Próximos passos
      </h2>
      {pendencias.length === 0 ? (
        <p className="portal-passos-vazio">Nenhuma pendência no momento.</p>
      ) : (
        <ul className="portal-passos" data-testid="proximos-passos">
          {pendencias.map((p) => (
            <Item key={p.tipo === "suspenso" ? `s-${p.pedido}` : p.tipo} pendencia={p} />
          ))}
        </ul>
      )}
    </section>
  );
}
