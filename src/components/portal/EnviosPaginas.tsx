// Portal do Parceiro (J1308, CRG-3) — ENVIOS: enviar um projeto (rótulo + cabeçalho do XML com a ImportKey) e declarar os
// coringas (qual material real cada MDF coringa vira). Contrato: mowig-api docs/portal/CONTRATO-CORINGA.md (versão 1, J1307).
// A API decide quem pode enviar (papel + loja piloto), o catálogo, as opções (só ativos do mesmo tipo e espessura) e a validade.
// O valor do pedido não muda (CRG-3.4): nada aqui lê ou mostra preço. O arquivo binário não trafega aqui (contrato §8).
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { usePortalApi } from "@/components/portal/PortalCasca";
import { Aviso, Pilula } from "@/components/portal/ui";
import {
  dataHoraBr,
  mensagemDeErro,
  novaChaveIdempotencia,
  PortalApiErro,
  type CoringaCatalogo,
  type EnvioPortal,
} from "@/lib/portal-api";
import {
  ehMdf,
  lerCabecalhoXml,
  linhasDoEnvio,
  montarDeclaracao,
  pareceXmlPromob,
  pendenciasDoEnvio,
  problemasDaDeclaracao,
  ROTULO_POR,
  ROTULO_SITUACAO_ENVIO,
  rotuloCoringa,
  textoSemLiberacao,
  tomDoEnvio,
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
                  <li key={e.id} className="portal-envio-linha">
                    <Link
                      to="/portal/envio/$id"
                      params={{ id: String(e.id) }}
                      className="portal-link"
                    >
                      {e.nome_arquivo}
                    </Link>
                    <span className="portal-meta">
                      {e.ordem_compra ? `${e.ordem_compra} · ` : ""}
                      {dataHoraBr(e.criado_em)}
                      {e.pedido ? ` · pedido ${e.pedido}` : ""}
                    </span>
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
  const [promob, setPromob] = useState<File | null>(null);
  const [xml, setXml] = useState<File | null>(null);
  const [oc, setOc] = useState("");
  const [temCoringa, setTemCoringa] = useState<boolean | null>(null);
  const [erroLocal, setErroLocal] = useState<string | null>(null);

  const criar = useMutation({
    mutationFn: async () => {
      if (!promob || !xml || temCoringa === null)
        throw new PortalApiErro(0, null, "Escolha o projeto, o XML e diga se há coringa.");
      const cabecalho = await lerCabecalhoXml(xml);
      if (!pareceXmlPromob(cabecalho))
        throw new PortalApiErro(
          0,
          null,
          "Este arquivo não parece o XML do Promob. Escolha o XML do projeto.",
        );
      return api.criarEnvio(
        {
          nome_arquivo: promob.name.slice(0, 200),
          cabecalho_xml: cabecalho,
          tem_coringa: temCoringa,
          ...(oc.trim() ? { ordem_compra: oc.trim().slice(0, 60) } : {}),
        },
        novaChaveIdempotencia(),
      );
    },
    onSuccess: async (envio) => {
      await qc.invalidateQueries({ queryKey: ["portal", "envios"] });
      await navigate({ to: "/portal/envio/$id", params: { id: String(envio.id) } });
    },
  });

  const pronto = promob !== null && xml !== null && temCoringa !== null;

  return (
    <form
      className="portal-painel portal-form-envio"
      aria-labelledby="novo-envio"
      onSubmit={(ev) => {
        ev.preventDefault();
        setErroLocal(null);
        if (!pronto) {
          setErroLocal("Escolha o projeto, o XML e diga se há coringa.");
          return;
        }
        if (!criar.isPending) criar.mutate();
      }}
    >
      <h2 id="novo-envio">Novo envio</h2>
      <label className="portal-campo">
        <span>Projeto (.promob)</span>
        <input
          type="file"
          accept=".promob"
          onChange={(e) => setPromob(e.target.files?.[0] ?? null)}
        />
        <span className="portal-meta">
          Por enquanto o arquivo segue também por e-mail à Mowig; aqui registramos o projeto e os
          coringas.
        </span>
      </label>
      <label className="portal-campo">
        <span>XML do projeto</span>
        <input
          type="file"
          accept=".xml,text/xml"
          onChange={(e) => setXml(e.target.files?.[0] ?? null)}
        />
        <span className="portal-meta">
          Usamos só a identificação do projeto que está no início do XML.
        </span>
      </label>
      <label className="portal-campo">
        <span>Ordem de compra (opcional)</span>
        <input
          value={oc}
          maxLength={60}
          autoComplete="off"
          onChange={(e) => setOc(e.target.value)}
        />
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
// ENVIO (declaração dos coringas, confirmar, trilha)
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

function DetalheEnvio({ envio }: { envio: EnvioPortal }) {
  const pendencias = pendenciasDoEnvio(envio);
  return (
    <>
      <div className="portal-titulo-linha">
        <h1 className="portal-titulo">{envio.nome_arquivo}</h1>
        <Pilula tom={tomDoEnvio(envio)}>{ROTULO_SITUACAO_ENVIO[envio.situacao]}</Pilula>
      </div>
      <p className="portal-meta">
        {envio.ordem_compra ? `${envio.ordem_compra} · ` : ""}
        Registrado em {dataHoraBr(envio.criado_em)}
        {envio.confirmado_em ? ` · confirmado em ${dataHoraBr(envio.confirmado_em)}` : ""}
        {envio.pedido ? ` · pedido ${envio.pedido}` : " · pedido ainda não vinculado"}
      </p>
      {pendencias.map((p) => (
        <Aviso key={p} tipo="info">
          {p}
        </Aviso>
      ))}
      {envio.editavel ? <DeclaracaoEditavel envio={envio} /> : <DeclaracaoLeitura envio={envio} />}
      <Trilha envio={envio} />
    </>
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
              <span className="portal-rotulo">{d.coringa}</span>
              <span>→ {d.real_descricao ?? d.real}</span>
              {d.origem && d.origem !== "LOJISTA" && (
                <span className="portal-meta">
                  {" "}
                  · definido pela {ROTULO_POR[d.origem] ?? d.origem}
                </span>
              )}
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
    return salvas.length > 0 ? salvas : envio.tem_coringa ? [{ coringa: "", real: "" }] : [];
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
              if (linhas.length === 0) setLinhas([{ coringa: "", real: "" }]);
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
            Para cada MDF coringa do projeto, escolha o material real. Fita e tapa-furo seguem a cor
            do MDF escolhido. O valor do pedido não muda.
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
            onClick={() => setLinhas((a) => [...a, { coringa: "", real: "" }])}
            disabled={linhas.length >= mdfs.length && mdfs.length > 0}
          >
            Adicionar coringa
          </button>
          <Derivados linhas={linhas} />
          <p className="portal-meta">
            Não achou o padrão na lista? Fale com o Comercial da Mowig antes de confirmar.
          </p>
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
  const realFora = linha.real && !lista.some((o) => o.valor === linha.real);
  const n = indice + 1;

  return (
    <li className="portal-coringa-linha" data-testid={`linha-coringa-${n}`}>
      <label className="portal-campo">
        <span>Coringa {n}</span>
        <select
          value={linha.coringa}
          onChange={(e) => aoMudar({ coringa: e.target.value, real: "" })}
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
          <label className="portal-campo">
            <span>Buscar padrão (opcional)</span>
            <input
              value={busca}
              maxLength={80}
              autoComplete="off"
              onChange={(e) => setBusca(e.target.value)}
            />
          </label>
          <label className="portal-campo">
            <span>Material real</span>
            <select value={linha.real} onChange={(e) => aoMudar({ real: e.target.value })}>
              <option value="">Escolha o material…</option>
              {realFora && <option value={linha.real}>{linha.real}</option>}
              {lista.map((o) => (
                <option key={o.valor} value={o.valor}>
                  {o.nome}
                </option>
              ))}
            </select>
            {opcoes.isPending && <span className="portal-meta">Carregando padrões…</span>}
            {opcoes.isError && <span className="portal-meta">{mensagemDeErro(opcoes.error)}</span>}
            {opcoesIndisponiveis && (
              <span className="portal-meta">
                {opcoes.data?.aviso ??
                  "Lista de padrões indisponível no momento. Tente mais tarde."}
              </span>
            )}
            {opcoes.data && !opcoesIndisponiveis && lista.length === 0 && (
              <span className="portal-meta">Nenhum padrão encontrado para este coringa.</span>
            )}
          </label>
        </>
      )}
      <button type="button" className="portal-botao-link" onClick={aoRemover}>
        Remover coringa {n}
      </button>
    </li>
  );
}

/** Fita e tapa-furo que o sistema deriva pela cor do MDF escolhido (contrato §3.3): só mostra, não grava. */
function Derivados({ linhas }: { linhas: LinhaForm[] }) {
  const api = usePortalApi();
  const completas = linhas.filter((l) => l.coringa && l.real);
  const chave = completas.map((l) => `${l.coringa}=${l.real}`).join("|");
  const sugestoes = useQuery({
    queryKey: ["portal", "envios", "sugestoes", chave],
    queryFn: () =>
      api.sugestoesCoringa(completas.map((l) => ({ coringa: l.coringa, real: l.real }))),
    enabled: completas.length > 0,
    retry: false,
  });
  if (completas.length === 0) return null;
  const pares = Object.entries(sugestoes.data ?? {});
  return (
    <div className="portal-derivados" aria-live="polite">
      <h3 className="portal-rotulo">Fita e tapa-furo que seguem a cor</h3>
      {sugestoes.isPending && <p className="portal-meta">Calculando…</p>}
      {sugestoes.isError && <p className="portal-meta">{mensagemDeErro(sugestoes.error)}</p>}
      {sugestoes.data && pares.length === 0 && (
        <p className="portal-meta">Nenhuma troca automática; a Mowig confere fita e tapa-furo.</p>
      )}
      {pares.length > 0 && (
        <ul className="portal-lista-info" data-testid="derivados">
          {pares.map(([de, para]) => (
            <li key={de}>
              <span className="portal-rotulo">{de}</span> → {para}
            </li>
          ))}
        </ul>
      )}
    </div>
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
