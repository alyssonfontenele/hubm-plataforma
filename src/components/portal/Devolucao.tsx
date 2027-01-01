// Portal do Parceiro (J2049) — pedido devolvido pela fábrica (quadros D6 e F4 do canvas `devolver-loja-canvas`).
// Qualquer falha da leitura (API antiga, 404, 503) = nada aparece e a tela do pedido segue como sempre.
import { useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { usePortalApi, usePortalMe } from "@/components/portal/PortalCasca";
import { Aviso, Pilula } from "@/components/portal/ui";
import {
  brlDeTexto,
  mensagemDeErro,
  novaChaveIdempotencia,
  type DetalhePedido,
  type PedidoDevolvido,
} from "@/lib/portal-api";
import { textoSemLiberacao } from "@/lib/portal-envios";
import {
  creditoDaDevolucao,
  substituidoPeloEnvio,
  TEXTO_SEM_CREDITO,
  type DevolucaoPedido,
} from "@/lib/portal-devolucao";

/** A loja entra na chave: o que uma loja leu nunca é reaproveitado por outra. */
export function useDevolucao(numero: number): DevolucaoPedido | null {
  const api = usePortalApi();
  const loja = usePortalMe().cliente.numero;
  const q = useQuery({
    queryKey: ["portal", "devolucao", loja, numero],
    queryFn: () => api.devolucao(numero),
    retry: false,
  });
  return q.data ?? null;
}

function LinkPedido({ numero }: { numero: number }) {
  return (
    <Link to="/portal/pedido/$numero" params={{ numero: String(numero) }} className="portal-link">
      pedido {numero}
    </Link>
  );
}

function LinhaValor({ rotulo, valor }: { rotulo: string; valor: number | null }) {
  return (
    <div className="portal-linha-info">
      <dt>{rotulo}</dt>
      <dd className="portal-dinheiro">{brlDeTexto(valor === null ? null : String(valor))}</dd>
    </div>
  );
}

function BotaoCorrigir({ numero }: { numero: number }) {
  const api = usePortalApi();
  const qc = useQueryClient();
  const navigate = useNavigate();
  // trava na hora do clique (o `isPending` só vale no próximo desenho) e continua travado até sair da tela
  const enviado = useRef(false);
  const corrigir = useMutation({
    mutationFn: () => api.corrigirPedido(numero, novaChaveIdempotencia()),
    onSuccess: async (envio) => {
      void qc.invalidateQueries({ queryKey: ["portal", "envios"] });
      await navigate({ to: "/portal/envio/$id", params: { id: String(envio.id) } });
    },
    onError: () => {
      enviado.current = false;
    },
  });
  const ocupado = corrigir.isPending || corrigir.isSuccess;
  return (
    <>
      {corrigir.isError && <Aviso tipo="erro">{mensagemDeErro(corrigir.error)}</Aviso>}
      <button
        type="button"
        className="portal-botao portal-devolucao-botao"
        disabled={ocupado}
        onClick={() => {
          if (enviado.current) return;
          enviado.current = true;
          corrigir.mutate();
        }}
      >
        {ocupado ? "Abrindo o envio…" : "Enviar o projeto corrigido"}
      </button>
    </>
  );
}

export function FaixaDevolucao({ numero, d }: { numero: number; d: DevolucaoPedido }) {
  const me = usePortalMe();
  if (d.situacao === "DESFEITA")
    return (
      <div className="portal-devolucao" data-testid="devolucao-desfeita">
        <Aviso tipo="info">
          <strong>Devolução desfeita</strong>
          <p>A fábrica desfez a devolução deste pedido. Não é preciso corrigir o projeto.</p>
        </Aviso>
      </div>
    );

  const credito = creditoDaDevolucao(d, me.capacidades.verValores);
  const texto = credito?.texto ?? (d.pode_corrigir ? TEXTO_SEM_CREDITO : null);
  return (
    <div className="portal-devolucao" data-testid="devolucao">
      <Aviso tipo="info">
        <strong>A fábrica devolveu este pedido</strong>
        <p>Motivo: {d.motivo}</p>
      </Aviso>
      <section className="portal-painel" aria-labelledby="o-que-corrigir">
        <h2 id="o-que-corrigir">O que corrigir</h2>
        <p className="portal-devolucao-texto">{d.texto || d.motivo_texto}</p>
      </section>
      {credito && (
        <section
          className="portal-painel"
          aria-label="Pagamento e crédito"
          data-testid="devolucao-credito"
        >
          <dl className="portal-lista-info">
            <LinhaValor rotulo="Pago neste pedido" valor={d.pago} />
            {credito.mostraGerado && <LinhaValor rotulo="Virou crédito" valor={d.credito_gerado} />}
            <LinhaValor rotulo="Seu crédito agora" valor={d.credito_da_loja} />
          </dl>
        </section>
      )}
      {texto && <p>{texto}</p>}
      {d.pedido_novo !== null && (
        <p>
          O <LinkPedido numero={d.pedido_novo} /> entrou no lugar deste.
        </p>
      )}
      {d.pode_corrigir &&
        (me.capacidades.implantar ? (
          <BotaoCorrigir numero={numero} />
        ) : (
          !me.somenteLeitura && (
            <p className="portal-meta">
              {textoSemLiberacao({
                motivo: ["GESTOR", "IMPLANTADOR"].includes(me.usuario.papel)
                  ? "NAO_LIBERADO"
                  : "PAPEL",
              })}
            </p>
          )
        ))}
    </div>
  );
}

/** PEDIDO NOVO: "substitui o pedido X". A API pode dizer no detalhe; sem isso, vale o envio que o originou. */
export function SubstituiPedido({ pedido }: { pedido: DetalhePedido }) {
  const api = usePortalApi();
  const loja = usePortalMe().cliente.numero;
  const naApi = pedido.substituiPedido;
  const envios = useQuery({
    queryKey: ["portal", "envios", "substitui", loja],
    queryFn: async () => (await api.envios()).envios,
    enabled: naApi === undefined,
    retry: false,
    staleTime: 60_000,
  });
  const antigo = naApi ?? substituidoPeloEnvio(envios.data ?? [], pedido.cabecalho.numero);
  if (!antigo) return null;
  return (
    <p className="portal-substitui" data-testid="substitui-pedido">
      Substitui o <LinkPedido numero={antigo} />.
    </p>
  );
}

/** LISTA DE PEDIDOS: os devolvidos ficam fora das 7 colunas do quadro, então têm lugar próprio acima dele. */
export function PedidosDevolvidos({ pedidos }: { pedidos: PedidoDevolvido[] }) {
  if (pedidos.length === 0) return null;
  return (
    <ul
      className="portal-devolvidos"
      id="devolvidos"
      aria-label="Pedidos devolvidos pela fábrica"
      data-testid="devolvidos"
    >
      {pedidos.map((p) => (
        <li
          key={p.numero}
          className="portal-cartao-pedido"
          data-testid={`pedido-devolvido-${p.numero}`}
        >
          <div className="portal-cartao-linha">
            <Link
              to="/portal/pedido/$numero"
              params={{ numero: String(p.numero) }}
              className="portal-pedido-numero"
            >
              {p.numero}
            </Link>
            <Pilula tom="atencao">DEVOLVIDO</Pilula>
          </div>
          <dl className="portal-cartao-dados">
            <div>
              <dt>OC</dt>
              <dd className="portal-centro-num">{p.oc ?? "—"}</dd>
            </div>
          </dl>
          <div className="portal-cartao-acao">
            <Link
              to="/portal/pedido/$numero"
              params={{ numero: String(p.numero) }}
              className="portal-link"
            >
              Ver o que corrigir
            </Link>
          </div>
        </li>
      ))}
    </ul>
  );
}
