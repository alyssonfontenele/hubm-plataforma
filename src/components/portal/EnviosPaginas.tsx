// Portal do Parceiro (J1308, CRG-3; J1364, contrato v2) — ENVIOS: registrar um projeto (um .promob = um pedido), receber o
// CÓDIGO DE ENVIO gerado pela API (VINC-2/3/4) para colar no Promob antes de exportar, informar o cabeçalho pelo portal
// (VINC-6) e declarar o PADRÃO de cada coringa (CRG-3.11 a 3.13). A API decide quem pode enviar, o catálogo, os padrões,
// a derivação e a validade; o navegador nunca gera código. O valor do pedido não muda (CRG-3.4): nada aqui lê ou mostra
// preço. O arquivo binário não trafega aqui (contrato §8). Rotas e corpos v2: `portal-api-v2.ts` (bloco provisório).
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { usePortalApi, usePortalMe } from "@/components/portal/PortalCasca";
import { Aviso, BotaoCopiar, Pilula } from "@/components/portal/ui";
import {
  dataHoraBr,
  mensagemDeErro,
  novaChaveIdempotencia,
  PortalApiErro,
  type CoringaCatalogo,
  type EnvioPortal,
} from "@/lib/portal-api";
import {
  instrucaoCodigoEnvio,
  pareceCodigoEnvio,
  TIPOS_ENVIO,
  type EmissorEnvio,
  type TipoEnvio,
} from "@/lib/portal-api-v2";
import {
  AVISO_CADASTRO_VAZIO,
  AVISO_OUTRO_PADRAO,
  AVISO_SEM_EQUIVALENTE,
  cabecalhoVazio,
  camposDoCabecalho,
  cnpjBr,
  ehMdf,
  LIMITE_OBSERVACAO,
  LIMITE_OUTRO_PADRAO,
  lerCabecalhoXml,
  linhaVazia,
  linhasDoEnvio,
  montarDeclaracao,
  OUTRO_PADRAO,
  pareceXmlPromob,
  pendenciasDoEnvio,
  problemasDaDeclaracao,
  problemasDoCabecalho,
  ROTULO_OUTRO_PADRAO,
  ROTULO_POR,
  ROTULO_SITUACAO_ENVIO,
  rotuloCoringa,
  rotuloDerivado,
  temSemEquivalente,
  textoDoPadrao,
  textoSemLiberacao,
  tomDoEnvio,
  type CabecalhoForm,
  type LinhaForm,
} from "@/lib/portal-envios";

function useSituacaoEnvios() {
  const api = usePortalApi();
  return useQuery({
    queryKey: ["portal", "envios", "situacao"],
    queryFn: () => api.situacaoEnvios(),
    retry: false,
    staleTime: 60_000,
  });
}

/** 404 = função desligada neste ambiente (chave ERP_CORINGA_PORTAL_ATIVA). */
function Desligado() {
  return (
    <Aviso tipo="info">
      O envio de projetos pelo portal ainda não está disponível. Continue enviando por e-mail à
      Mowig.
    </Aviso>
  );
}

const ROTULO_TIPO: Record<string, string> = Object.fromEntries(
  TIPOS_ENVIO.map((t) => [t.valor, t.rotulo]),
);

// ---------------------------------------------------------------------------------------------------------------------
// CÓDIGO DE ENVIO (VINC-2/3/4): só mostra e copia o que a API gerou.
// ---------------------------------------------------------------------------------------------------------------------
export function CodigoEnvio({
  codigo,
  compacto = false,
}: {
  codigo: string | null;
  compacto?: boolean;
}) {
  if (!pareceCodigoEnvio(codigo)) {
    return compacto ? null : (
      <p className="portal-meta" data-testid="codigo-envio-ausente">
        Este envio não tem código de envio (registrado antes da versão nova do portal). A Mowig
        confere o vínculo do projeto.
      </p>
    );
  }
  return (
    <div
      className={`portal-codigo-envio${compacto ? " portal-codigo-envio-compacto" : ""}`}
      data-testid="codigo-envio"
    >
      <span className="portal-rotulo">Código de envio</span>
      <div className="portal-codigo-envio-linha">
        <code className="portal-codigo-envio-valor" translate="no" data-testid="codigo-envio-valor">
          {codigo}
        </code>
        <BotaoCopiar
          texto={codigo}
          rotulo="Copiar"
          rotuloAcessivel={`Copiar código de envio ${codigo}`}
          secundario={compacto}
        />
      </div>
      <p className="portal-codigo-envio-instrucao" data-testid="codigo-envio-instrucao">
        {instrucaoCodigoEnvio()}
      </p>
    </div>
  );
}

/** CNPJ e razão social do emissor logado: somente leitura (VINC-6). */
function EmissorLeitura({ emissor }: { emissor: EmissorEnvio }) {
  return (
    <div className="portal-emissor" data-testid="emissor">
      <label className="portal-campo">
        <span>CNPJ do emissor</span>
        <input value={cnpjBr(emissor.cnpj)} readOnly aria-readonly="true" tabIndex={-1} />
      </label>
      <label className="portal-campo">
        <span>Razão social</span>
        <input value={emissor.razao_social ?? "—"} readOnly aria-readonly="true" tabIndex={-1} />
      </label>
      <p className="portal-meta">
        Vêm do cadastro da sua loja na Mowig. Para mudar, fale com o Comercial.
      </p>
    </div>
  );
}

function useEmissorLogado(): EmissorEnvio {
  const me = usePortalMe();
  return { cnpj: me.cliente.cnpj, razao_social: me.cliente.razaoSocial };
}

// ---------------------------------------------------------------------------------------------------------------------
// ENVIOS (lista + novo envio)
// ---------------------------------------------------------------------------------------------------------------------
export function EnviosPagina() {
  const api = usePortalApi();
  const situacao = useSituacaoEnvios();
  const lista = useQuery({
    queryKey: ["portal", "envios", "lista"],
    queryFn: () => api.envios(),
    enabled: situacao.data?.liberado === true,
    retry: false,
  });

  const desligado = situacao.error instanceof PortalApiErro && situacao.error.status === 404;

  return (
    <>
      <h1 className="portal-titulo">Envios de projeto</h1>
      {situacao.isPending && <p className="portal-meta">Carregando…</p>}
      {desligado && <Desligado />}
      {situacao.isError && !desligado && (
        <Aviso tipo="erro">{mensagemDeErro(situacao.error)}</Aviso>
      )}
      {situacao.data && !situacao.data.liberado && (
        <Aviso tipo="info">{textoSemLiberacao(situacao.data)}</Aviso>
      )}
      {situacao.data?.liberado && (
        <>
          <NovoEnvio />
          <section className="portal-painel" aria-labelledby="envios-lista">
            <h2 id="envios-lista">Envios da loja</h2>
            {lista.isPending && <p className="portal-meta">Carregando envios…</p>}
            {lista.isError && <Aviso tipo="erro">{mensagemDeErro(lista.error)}</Aviso>}
            {lista.data && lista.data.envios.length === 0 && (
              <p className="portal-meta">Nenhum envio ainda.</p>
            )}
            {lista.data && lista.data.envios.length > 0 && (
              <ul className="portal-lista-envios" data-testid="lista-envios">
                {lista.data.envios.map((e) => (
                  <li key={e.id} className="portal-envio-linha" data-testid={`envio-${e.id}`}>
                    <div className="portal-envio-ident">
                      <Link
                        to="/portal/envio/$id"
                        params={{ id: String(e.id) }}
                        className="portal-link"
                      >
                        {e.nome_arquivo}
                      </Link>
                      <span className="portal-meta">
                        {e.cabecalho.ordem_compra ? `OC ${e.cabecalho.ordem_compra} · ` : ""}
                        {dataHoraBr(e.criado_em)}
                        {e.pedido ? ` · pedido ${e.pedido}` : ""}
                      </span>
                    </div>
                    <CodigoEnvio codigo={e.codigo_envio} compacto />
                    <Pilula tom={tomDoEnvio(e)}>{ROTULO_SITUACAO_ENVIO[e.situacao]}</Pilula>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </>
  );
}

function NovoEnvio() {
  const api = usePortalApi();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const emissor = useEmissorLogado();
  const [promob, setPromob] = useState<File | null>(null);
  const [xml, setXml] = useState<File | null>(null);
  const [cab, setCab] = useState<CabecalhoForm>(cabecalhoVazio);
  const [temCoringa, setTemCoringa] = useState<boolean | null>(null);
  const [erroLocal, setErroLocal] = useState<string | null>(null);
  const mudar = (p: Partial<CabecalhoForm>) => setCab((c) => ({ ...c, ...p }));

  const criar = useMutation({
    mutationFn: async () => {
      if (!promob || temCoringa === null || !cab.tipo)
        throw new PortalApiErro(0, null, "Escolha o projeto, o tipo e diga se há coringa.");
      let cabecalho: string | undefined;
      if (xml) {
        cabecalho = await lerCabecalhoXml(xml);
        if (!pareceXmlPromob(cabecalho))
          throw new PortalApiErro(
            0,
            null,
            "Este arquivo não parece o XML do Promob. Escolha o XML do projeto.",
          );
      }
      return api.criarEnvio(
        {
          nome_arquivo: promob.name.slice(0, 200),
          tem_coringa: temCoringa,
          ...camposDoCabecalho(cab),
          ...(cabecalho ? { cabecalho_xml: cabecalho } : {}),
        },
        novaChaveIdempotencia(),
      );
    },
    onSuccess: async (envio) => {
      await qc.invalidateQueries({ queryKey: ["portal", "envios"] });
      await navigate({ to: "/portal/envio/$id", params: { id: String(envio.id) } });
    },
  });

  const problemasCab = problemasDoCabecalho(cab);

  return (
    <form
      className="portal-painel portal-form-envio"
      aria-labelledby="novo-envio"
      onSubmit={(ev) => {
        ev.preventDefault();
        setErroLocal(null);
        if (!promob || temCoringa === null || problemasCab.length > 0) {
          setErroLocal(
            [
              !promob ? "Escolha o projeto (.promob)." : null,
              temCoringa === null ? "Diga se o projeto tem coringa." : null,
              ...problemasCab,
            ]
              .filter(Boolean)
              .join(" "),
          );
          return;
        }
        if (!criar.isPending) criar.mutate();
      }}
    >
      <h2 id="novo-envio">Novo envio</h2>
      <p className="portal-meta">
        Registre o projeto aqui primeiro: o portal gera o código de envio, que você cola no Promob
        antes de exportar.
      </p>
      <EmissorLeitura emissor={emissor} />
      <label className="portal-campo">
        <span>Projeto (.promob)</span>
        <input
          type="file"
          accept=".promob"
          onChange={(e) => setPromob(e.target.files?.[0] ?? null)}
        />
        <span className="portal-meta">
          Um arquivo = um pedido. Por enquanto o arquivo segue também por e-mail à Mowig.
        </span>
      </label>
      <label className="portal-campo">
        <span>Tipo do envio</span>
        <select value={cab.tipo} onChange={(e) => mudar({ tipo: e.target.value as TipoEnvio })}>
          <option value="">Escolha o tipo…</option>
          {TIPOS_ENVIO.map((t) => (
            <option key={t.valor} value={t.valor}>
              {t.rotulo}
            </option>
          ))}
        </select>
      </label>
      <label className="portal-campo">
        <span>Ordem de compra (opcional)</span>
        <input
          value={cab.oc}
          maxLength={60}
          autoComplete="off"
          onChange={(e) => mudar({ oc: e.target.value })}
        />
      </label>
      <label className="portal-campo">
        <span>Observação (opcional)</span>
        <textarea
          value={cab.observacao}
          maxLength={LIMITE_OBSERVACAO}
          rows={3}
          onChange={(e) => mudar({ observacao: e.target.value })}
        />
        <span className="portal-meta">
          Recado para a Mowig. Instruções de produção vão no próprio projeto.
        </span>
      </label>
      <label className="portal-opcao">
        <input
          type="checkbox"
          checked={cab.temConsumidor}
          onChange={(e) => mudar({ temConsumidor: e.target.checked })}
        />
        <span>Tem consumidor final (financiamento ou faturamento direto)</span>
      </label>
      {cab.temConsumidor && (
        <div className="portal-consumidor">
          <label className="portal-campo">
            <span>Nome do consumidor final</span>
            <input
              value={cab.consumidorNome}
              maxLength={120}
              autoComplete="off"
              onChange={(e) => mudar({ consumidorNome: e.target.value })}
            />
          </label>
          <label className="portal-campo">
            <span>CPF ou CNPJ do consumidor final (opcional)</span>
            <input
              value={cab.consumidorDocumento}
              maxLength={18}
              inputMode="numeric"
              autoComplete="off"
              onChange={(e) => mudar({ consumidorDocumento: e.target.value })}
            />
          </label>
        </div>
      )}
      <label className="portal-campo">
        <span>XML do projeto (opcional)</span>
        <input
          type="file"
          accept=".xml,text/xml"
          onChange={(e) => setXml(e.target.files?.[0] ?? null)}
        />
        <span className="portal-meta">
          Se já exportou, usamos só a identificação do início do XML. O vínculo com o pedido é pelo
          código de envio.
        </span>
      </label>
      <fieldset className="portal-opcoes" aria-label="O projeto tem coringa?">
        <legend className="portal-rotulo">O projeto tem coringa?</legend>
        <label className="portal-opcao">
          <input
            type="radio"
            name="tem-coringa"
            checked={temCoringa === true}
            onChange={() => setTemCoringa(true)}
          />
          <span>Sim, tem coringa</span>
        </label>
        <label className="portal-opcao">
          <input
            type="radio"
            name="tem-coringa"
            checked={temCoringa === false}
            onChange={() => setTemCoringa(false)}
          />
          <span>Não tem coringa</span>
        </label>
      </fieldset>
      {erroLocal && <Aviso tipo="erro">{erroLocal}</Aviso>}
      {criar.isError && <Aviso tipo="erro">{mensagemDeErro(criar.error)}</Aviso>}
      <div className="portal-acoes">
        <button type="submit" className="portal-botao" disabled={criar.isPending}>
          {criar.isPending ? "Enviando…" : "Registrar envio"}
        </button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// ENVIO (código, cabeçalho, declaração dos coringas, confirmar, trilha)
// ---------------------------------------------------------------------------------------------------------------------
export function EnvioPagina({ id }: { id: number }) {
  const api = usePortalApi();
  const consulta = useQuery({
    queryKey: ["portal", "envios", id],
    queryFn: () => api.envio(id),
    retry: false,
  });

  return (
    <>
      <p className="portal-migalha">
        <Link to="/portal/envios" className="portal-link">
          Envios
        </Link>
      </p>
      {consulta.isPending && <p className="portal-meta">Carregando…</p>}
      {consulta.isError &&
        (consulta.error instanceof PortalApiErro && consulta.error.status === 404 ? (
          <Aviso tipo="info">Envio não encontrado.</Aviso>
        ) : (
          <Aviso tipo="erro">{mensagemDeErro(consulta.error)}</Aviso>
        ))}
      {consulta.data && <DetalheEnvio envio={consulta.data} />}
    </>
  );
}

/** CRG-1.3: o lojista altera até confirmar; depois, só leitura (mesmo que a API devolva `editavel` por engano). */
function podeEditar(e: Pick<EnvioPortal, "editavel" | "situacao">): boolean {
  return e.editavel && e.situacao === "RASCUNHO";
}

function DetalheEnvio({ envio }: { envio: EnvioPortal }) {
  const pendencias = pendenciasDoEnvio(envio);
  return (
    <>
      <div className="portal-titulo-linha">
        <h1 className="portal-titulo">{envio.nome_arquivo}</h1>
        <Pilula tom={tomDoEnvio(envio)}>{ROTULO_SITUACAO_ENVIO[envio.situacao]}</Pilula>
      </div>
      <p className="portal-meta">
        Registrado em {dataHoraBr(envio.criado_em)}
        {envio.confirmado_em ? ` · confirmado em ${dataHoraBr(envio.confirmado_em)}` : ""}
        {envio.pedido ? ` · pedido ${envio.pedido}` : " · pedido ainda não vinculado"}
      </p>
      <section className="portal-painel" aria-label="Código de envio">
        <CodigoEnvio codigo={envio.codigo_envio} />
      </section>
      {pendencias.map((p) => (
        <Aviso key={p} tipo="info">
          {p}
        </Aviso>
      ))}
      <CabecalhoLeitura envio={envio} />
      {podeEditar(envio) ? (
        <DeclaracaoEditavel envio={envio} />
      ) : (
        <DeclaracaoLeitura envio={envio} />
      )}
      <Trilha envio={envio} />
    </>
  );
}

function CabecalhoLeitura({ envio }: { envio: EnvioPortal }) {
  const logado = useEmissorLogado();
  const emissor = envio.emissor ?? logado;
  const c = envio.cabecalho;
  return (
    <section className="portal-painel" aria-labelledby="cab-envio">
      <h2 id="cab-envio">Dados do pedido</h2>
      <EmissorLeitura emissor={emissor} />
      <dl className="portal-dados" data-testid="cabecalho-envio">
        <dt>Tipo</dt>
        <dd>{c.tipo ? (ROTULO_TIPO[c.tipo] ?? c.tipo) : "—"}</dd>
        <dt>Ordem de compra</dt>
        <dd>{c.ordem_compra ?? "—"}</dd>
        <dt>Observação</dt>
        <dd>{c.observacao ?? "—"}</dd>
        <dt>Consumidor final</dt>
        <dd>{c.consumidor_final ? c.consumidor_final.nome : "—"}</dd>
      </dl>
    </section>
  );
}

function DeclaracaoLeitura({ envio }: { envio: EnvioPortal }) {
  return (
    <section className="portal-painel" aria-labelledby="dec-leitura">
      <h2 id="dec-leitura">Coringas declarados</h2>
      {!envio.tem_coringa && <p className="portal-meta">Projeto sem coringa.</p>}
      {envio.tem_coringa && envio.declaracao.length === 0 && (
        <p className="portal-meta">Nenhum coringa declarado.</p>
      )}
      {envio.declaracao.length > 0 && (
        <ul className="portal-lista-info" data-testid="declaracao-leitura">
          {envio.declaracao.map((d) => (
            <li key={d.coringa}>
              <span className="portal-rotulo">{d.coringa_descricao ?? d.coringa}</span>
              <span>→ {textoDoPadrao(d)}</span>
              {d.origem && d.origem !== "LOJISTA" && (
                <span className="portal-meta">
                  {" "}
                  · definido pela {ROTULO_POR[d.origem] ?? d.origem}
                </span>
              )}
              {d.derivados.length > 0 && <ListaDerivados itens={d.derivados} />}
            </li>
          ))}
        </ul>
      )}
      {envio.situacao === "CONFIRMADO" && (
        <p className="portal-meta">
          Envio confirmado: alteração só pelo Comercial ou PCP da Mowig.
        </p>
      )}
    </section>
  );
}

function DeclaracaoEditavel({ envio }: { envio: EnvioPortal }) {
  const api = usePortalApi();
  const qc = useQueryClient();
  const catalogo = useQuery({
    queryKey: ["portal", "envios", "catalogo"],
    queryFn: () => api.catalogoCoringa(),
    retry: false,
    staleTime: 5 * 60_000,
  });
  const mdfs = useMemo(() => (catalogo.data?.coringas ?? []).filter(ehMdf), [catalogo.data]);
  const catalogoAviso =
    catalogo.data && !catalogo.data.disponivel
      ? (catalogo.data.aviso ??
        "A lista de coringas está indisponível no momento. Tente mais tarde.")
      : null;

  const [temCoringa, setTemCoringa] = useState(envio.tem_coringa);
  const [linhas, setLinhas] = useState<LinhaForm[]>(() => {
    const salvas = linhasDoEnvio(envio);
    return salvas.length > 0 ? salvas : envio.tem_coringa ? [linhaVazia()] : [];
  });
  const [confirmando, setConfirmando] = useState(false);
  const problemas = problemasDaDeclaracao(temCoringa, linhas);

  const salvar = useMutation({
    mutationFn: () =>
      api.salvarDeclaracao(envio.id, montarDeclaracao(temCoringa, linhas, envio.versao)),
    onSuccess: (novo) => qc.setQueryData(["portal", "envios", envio.id], novo),
  });
  const confirmar = useMutation({
    mutationFn: async () => {
      const salvo = await api.salvarDeclaracao(
        envio.id,
        montarDeclaracao(temCoringa, linhas, envio.versao),
      );
      return api.confirmarEnvio(salvo.id, novaChaveIdempotencia());
    },
    onSuccess: async (novo) => {
      qc.setQueryData(["portal", "envios", envio.id], novo);
      await qc.invalidateQueries({ queryKey: ["portal", "envios", "lista"] });
      setConfirmando(false);
    },
  });

  const mudarLinha = (i: number, l: Partial<LinhaForm>) =>
    setLinhas((atual) => atual.map((x, k) => (k === i ? { ...x, ...l } : x)));

  return (
    <section className="portal-painel" aria-labelledby="dec">
      <h2 id="dec">Coringas do projeto</h2>
      <fieldset className="portal-opcoes" aria-label="O projeto tem coringa?">
        <legend className="portal-rotulo">O projeto tem coringa?</legend>
        <label className="portal-opcao">
          <input
            type="radio"
            name="dec-tem"
            checked={temCoringa}
            onChange={() => {
              setTemCoringa(true);
              if (linhas.length === 0) setLinhas([linhaVazia()]);
            }}
          />
          <span>Sim</span>
        </label>
        <label className="portal-opcao">
          <input
            type="radio"
            name="dec-tem"
            checked={!temCoringa}
            onChange={() => setTemCoringa(false)}
          />
          <span>Não</span>
        </label>
      </fieldset>

      {temCoringa && (
        <>
          <p className="portal-meta">
            Para cada coringa do projeto, escolha o padrão uma vez. O sistema mostra a chapa de cada
            espessura, a fita e o tapa-furo que seguem o padrão; você só confere. O valor do pedido
            não muda.
          </p>
          {catalogo.isPending && <p className="portal-meta">Carregando coringas…</p>}
          {catalogo.isError && <Aviso tipo="erro">{mensagemDeErro(catalogo.error)}</Aviso>}
          {catalogoAviso && <Aviso tipo="info">{catalogoAviso}</Aviso>}
          <ul className="portal-lista-coringas" data-testid="linhas-coringa">
            {linhas.map((l, i) => (
              <LinhaCoringa
                key={i}
                indice={i}
                linha={l}
                mdfs={mdfs}
                usados={linhas.filter((_, k) => k !== i).map((x) => x.coringa)}
                aoMudar={(p) => mudarLinha(i, p)}
                aoRemover={() => setLinhas((a) => a.filter((_, k) => k !== i))}
              />
            ))}
          </ul>
          <button
            type="button"
            className="portal-botao portal-botao-secundario"
            onClick={() => setLinhas((a) => [...a, linhaVazia()])}
            disabled={linhas.length >= mdfs.length && mdfs.length > 0}
          >
            Adicionar coringa
          </button>
        </>
      )}

      {problemas.length > 0 && (
        <ul className="portal-lista-info" data-testid="problemas">
          {problemas.map((p) => (
            <li key={p} className="portal-meta">
              {p}
            </li>
          ))}
        </ul>
      )}
      {salvar.isError && <Aviso tipo="erro">{mensagemDeErro(salvar.error)}</Aviso>}
      {confirmar.isError && <Aviso tipo="erro">{mensagemDeErro(confirmar.error)}</Aviso>}
      {salvar.isSuccess && !salvar.isPending && <Aviso tipo="ok">Declaração salva.</Aviso>}

      {!confirmando ? (
        <div className="portal-acoes">
          <button
            type="button"
            className="portal-botao portal-botao-secundario"
            disabled={problemas.length > 0 || salvar.isPending}
            onClick={() => salvar.mutate()}
          >
            {salvar.isPending ? "Salvando…" : "Salvar rascunho"}
          </button>
          <button
            type="button"
            className="portal-botao"
            disabled={problemas.length > 0}
            onClick={() => setConfirmando(true)}
          >
            Confirmar envio
          </button>
        </div>
      ) : (
        <div className="portal-confirmar" role="group" aria-label="Confirmar envio">
          <p>
            Depois de confirmar, a loja não altera mais os coringas. Mudanças só pelo Comercial ou
            PCP da Mowig.
          </p>
          <div className="portal-acoes">
            <button
              type="button"
              className="portal-botao"
              disabled={confirmar.isPending}
              onClick={() => confirmar.mutate()}
            >
              {confirmar.isPending ? "Confirmando…" : "Confirmar envio de " + envio.nome_arquivo}
            </button>
            <button
              type="button"
              className="portal-botao portal-botao-secundario"
              onClick={() => setConfirmando(false)}
            >
              Voltar e revisar
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function LinhaCoringa({
  indice,
  linha,
  mdfs,
  usados,
  aoMudar,
  aoRemover,
}: {
  indice: number;
  linha: LinhaForm;
  mdfs: CoringaCatalogo[];
  usados: string[];
  aoMudar: (l: Partial<LinhaForm>) => void;
  aoRemover: () => void;
}) {
  const api = usePortalApi();
  const [busca, setBusca] = useState("");
  const [buscaAplicada, setBuscaAplicada] = useState("");
  useEffect(() => {
    const t = window.setTimeout(() => setBuscaAplicada(busca), 300);
    return () => window.clearTimeout(t);
  }, [busca]);
  const opcoes = useQuery({
    queryKey: ["portal", "envios", "opcoes", linha.coringa, buscaAplicada],
    queryFn: () => api.opcoesCoringa(linha.coringa, buscaAplicada),
    enabled: linha.coringa !== "",
    retry: false,
    staleTime: 60_000,
  });
  const lista = opcoes.data?.opcoes ?? [];
  const opcoesIndisponiveis = opcoes.data?.disponivel === false;
  // CRG-3.12a: cadastro vazio (sem busca) = só OUTRO PADRÃO, como estado tratado.
  const cadastroVazio =
    opcoes.data !== undefined && !opcoesIndisponiveis && lista.length === 0 && !buscaAplicada;
  const ehOutro = linha.padrao === OUTRO_PADRAO;
  const padraoFora = linha.padrao && !ehOutro && !lista.some((o) => o.valor === linha.padrao);
  const n = indice + 1;

  return (
    <li className="portal-coringa-linha" data-testid={`linha-coringa-${n}`}>
      <label className="portal-campo">
        <span>Coringa {n}</span>
        <select
          value={linha.coringa}
          onChange={(e) => aoMudar({ coringa: e.target.value, padrao: "", outro: "" })}
        >
          <option value="">Escolha o coringa…</option>
          {mdfs
            .filter((c) => c.codigo === linha.coringa || !usados.includes(c.codigo))
            .map((c) => (
              <option key={c.codigo} value={c.codigo}>
                {rotuloCoringa(c)}
              </option>
            ))}
        </select>
      </label>
      {linha.coringa && (
        <>
          {!cadastroVazio && (
            <label className="portal-campo">
              <span>Buscar padrão (opcional)</span>
              <input
                value={busca}
                maxLength={80}
                autoComplete="off"
                onChange={(e) => setBusca(e.target.value)}
              />
            </label>
          )}
          <label className="portal-campo">
            <span>Padrão</span>
            <select value={linha.padrao} onChange={(e) => aoMudar({ padrao: e.target.value })}>
              <option value="">Escolha o padrão…</option>
              {padraoFora && <option value={linha.padrao}>{linha.padrao}</option>}
              {lista.map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.nome}
                </option>
              ))}
              <option value={OUTRO_PADRAO}>{ROTULO_OUTRO_PADRAO}</option>
            </select>
            {opcoes.isPending && <span className="portal-meta">Carregando padrões…</span>}
            {opcoes.isError && <span className="portal-meta">{mensagemDeErro(opcoes.error)}</span>}
            {opcoesIndisponiveis && (
              <span className="portal-meta">
                {opcoes.data?.aviso ??
                  "Lista de padrões indisponível no momento. Tente mais tarde."}
              </span>
            )}
            {cadastroVazio && <span className="portal-meta">{AVISO_CADASTRO_VAZIO}</span>}
            {opcoes.data && !opcoesIndisponiveis && lista.length === 0 && buscaAplicada && (
              <span className="portal-meta">Nenhum padrão encontrado para esta busca.</span>
            )}
          </label>
          {ehOutro && (
            <label className="portal-campo portal-campo-largo">
              <span>Descreva o outro padrão</span>
              <input
                value={linha.outro}
                maxLength={LIMITE_OUTRO_PADRAO}
                autoComplete="off"
                placeholder="Fabricante, nome e cor"
                onChange={(e) => aoMudar({ outro: e.target.value })}
              />
              <span className="portal-meta">{AVISO_OUTRO_PADRAO}</span>
            </label>
          )}
          {linha.padrao && !ehOutro && <Derivacao coringa={linha.coringa} padrao={linha.padrao} />}
        </>
      )}
      <button type="button" className="portal-botao-link" onClick={aoRemover}>
        Remover coringa {n}
      </button>
    </li>
  );
}

/** CRG-3.11: o que o sistema derivou do padrão (chapa por espessura, fita, tapa-furo). Só mostra; quem grava é a API. */
function Derivacao({ coringa, padrao }: { coringa: string; padrao: string }) {
  const api = usePortalApi();
  const q = useQuery({
    queryKey: ["portal", "envios", "derivacao", coringa, padrao],
    queryFn: () => api.derivacaoCoringa(coringa, padrao),
    retry: false,
    staleTime: 60_000,
  });
  return (
    <div className="portal-derivados portal-campo-largo" aria-live="polite">
      <h3 className="portal-rotulo">O sistema vai usar</h3>
      {q.isPending && <p className="portal-meta">Calculando…</p>}
      {q.isError && <p className="portal-meta">{mensagemDeErro(q.error)}</p>}
      {q.data && q.data.itens.length === 0 && (
        <p className="portal-meta">Nada a derivar; a Mowig confere fita e tapa-furo.</p>
      )}
      {q.data && q.data.itens.length > 0 && <ListaDerivados itens={q.data.itens} />}
    </div>
  );
}

function ListaDerivados({ itens }: { itens: EnvioPortal["declaracao"][number]["derivados"] }) {
  return (
    <>
      <ul className="portal-lista-info" data-testid="derivados">
        {itens.map((i) => (
          <li key={`${i.tipo}-${i.medida ?? ""}-${i.de}`}>
            <span className="portal-rotulo">{rotuloDerivado(i)}</span>{" "}
            {i.sem_equivalente ? (
              <span className="portal-sem-equivalente">SEM EQUIVALENTE</span>
            ) : (
              <span>→ {i.para_descricao ?? i.para}</span>
            )}
          </li>
        ))}
      </ul>
      {temSemEquivalente(itens) && <Aviso tipo="info">{AVISO_SEM_EQUIVALENTE}</Aviso>}
    </>
  );
}

function Trilha({ envio }: { envio: EnvioPortal }) {
  const trilha = envio.trilha ?? [];
  if (trilha.length === 0) return null;
  return (
    <section className="portal-painel" aria-labelledby="trilha">
      <h2 id="trilha">Histórico</h2>
      <ol className="portal-tempo" data-testid="trilha">
        {trilha.map((t, i) => (
          <li key={`${t.tipo}-${i}`}>
            <span className="portal-meta">
              {dataHoraBr(t.em)} · {ROTULO_POR[t.por] ?? t.por}
            </span>
            <span>{t.texto}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
