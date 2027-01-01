// Portal do Parceiro (J1308, CRG-3; J1364, contrato v2 da J1363) — ENVIOS: registrar um projeto (um envio = um .promob = um
// pedido), receber o CÓDIGO DE ENVIO gerado pela API (VINC-2/3/4) para colar no Promob antes de exportar, informar o
// cabeçalho pelo portal (VINC-6), anexar o .promob e o XML, e escolher o PADRÃO de cada coringa (CRG-3.11 a 3.13).
// A API decide quem pode enviar, os padrões, a derivação e a validade; o navegador nunca gera código. O valor do pedido não
// muda (CRG-3.4): nada aqui lê ou mostra preço. Rotas e corpos v2: `portal-api-v2.ts`.
import { useState, type ChangeEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { usePortalApi, usePortalMe } from "@/components/portal/PortalCasca";
import { Aviso, BotaoCopiar, Pilula } from "@/components/portal/ui";
import {
  dataHoraBr,
  mensagemDeErro,
  novaChaveIdempotencia,
  PortalApiErro,
  type EnvioPortal,
} from "@/lib/portal-api";
import {
  exigePorConta,
  instrucaoCodigoEnvio,
  LIMITE_ARQUIVO_BYTES,
  LIMITE_OBSERVACAO,
  pareceCodigoEnvio,
  POR_CONTA,
  TIPOS_ENVIO,
  type CoringaComPadroes,
  type EmissorEnvio,
  type ItemDerivacao,
  type PorConta,
  type TipoArquivo,
  type TipoEnvio,
} from "@/lib/portal-api-v2";
import {
  AVISO_CADASTRO_VAZIO,
  AVISO_OUTRO_PADRAO,
  AVISO_SEM_EQUIVALENTE,
  cabecalhoDoEnvio,
  cabecalhoParaSalvar,
  cabecalhoVazio,
  camposDoCabecalho,
  cnpjBr,
  derivacaoDoCoringa,
  LIMITE_OUTRO_PADRAO,
  lerCabecalhoXml,
  linhaPadraoVazia,
  linhasDosPadroes,
  montarPadroes,
  OUTRO_PADRAO,
  padroesMudaram,
  pareceXmlPromob,
  pendenciasDoEnvio,
  problemasDoCabecalho,
  problemasDosPadroes,
  ROTULO_OUTRO_PADRAO,
  ROTULO_POR,
  ROTULO_SITUACAO_ENVIO,
  rotuloCoringaV2,
  rotuloItemDerivado,
  tamanhoArquivo,
  textoDoPadrao,
  textoSemLiberacao,
  tomDoEnvio,
  type CabecalhoForm,
  type LinhaPadrao,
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
const ROTULO_POR_CONTA: Record<string, string> = Object.fromEntries(
  POR_CONTA.map((t) => [t.valor, t.rotulo]),
);

/** CRG-1.3: o lojista altera até confirmar; depois, só leitura (mesmo que a API devolva `editavel` por engano). */
function podeEditar(e: Pick<EnvioPortal, "editavel" | "situacao">): boolean {
  return e.editavel && e.situacao === "RASCUNHO";
}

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

// ---------------------------------------------------------------------------------------------------------------------
// Emissor e cabeçalho (VINC-6)
// ---------------------------------------------------------------------------------------------------------------------
function useEmissorLogado(): EmissorEnvio {
  const me = usePortalMe();
  return { cnpj: me.cliente.cnpj, razao_social: me.cliente.razaoSocial };
}

/** CNPJ e razão social do emissor logado: somente leitura. */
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

/** Campos editáveis do cabeçalho (novo envio e envio em RASCUNHO). */
function CamposCabecalhoForm({
  valor,
  aoMudar,
}: {
  valor: CabecalhoForm;
  aoMudar: (p: Partial<CabecalhoForm>) => void;
}) {
  return (
    <>
      <label className="portal-campo">
        <span>Tipo do envio</span>
        <select
          value={valor.tipo}
          onChange={(e) => aoMudar({ tipo: e.target.value as TipoEnvio | "" })}
        >
          <option value="">Escolha o tipo…</option>
          {TIPOS_ENVIO.map((t) => (
            <option key={t.valor} value={t.valor}>
              {t.rotulo}
            </option>
          ))}
        </select>
      </label>
      {exigePorConta(valor.tipo) && (
        <label className="portal-campo">
          <span>Por conta de</span>
          <select
            value={valor.porConta}
            onChange={(e) => aoMudar({ porConta: e.target.value as PorConta | "" })}
          >
            <option value="">Escolha quem paga…</option>
            {POR_CONTA.map((t) => (
              <option key={t.valor} value={t.valor}>
                {t.rotulo}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="portal-campo">
        <span>Ordem de compra (opcional)</span>
        <input
          value={valor.oc}
          maxLength={60}
          autoComplete="off"
          onChange={(e) => aoMudar({ oc: e.target.value })}
        />
      </label>
      <label className="portal-campo">
        <span>Observação (opcional)</span>
        <textarea
          value={valor.observacao}
          maxLength={LIMITE_OBSERVACAO}
          rows={3}
          aria-describedby="obs-ajuda"
          onChange={(e) => aoMudar({ observacao: e.target.value })}
        />
      </label>
      <p className="portal-meta" id="obs-ajuda">
        Recado para a Mowig. Instruções de produção vão no próprio projeto.
      </p>
      <label className="portal-opcao">
        <input
          type="checkbox"
          checked={valor.consumidorFinal}
          onChange={(e) => aoMudar({ consumidorFinal: e.target.checked })}
        />
        <span>Tem consumidor final (financiamento ou faturamento direto)</span>
      </label>
    </>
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
                        {e.ordem_compra ? `${e.ordem_compra} · ` : ""}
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
  const [nome, setNome] = useState("");
  const [cab, setCab] = useState<CabecalhoForm>(cabecalhoVazio);
  const [temCoringa, setTemCoringa] = useState<boolean | null>(null);
  const [erroLocal, setErroLocal] = useState<string | null>(null);

  const criar = useMutation({
    mutationFn: () =>
      api.criarEnvio(
        {
          nome_arquivo: nome.trim().slice(0, 200),
          tem_coringa: temCoringa === true,
          ...camposDoCabecalho(cab),
        },
        novaChaveIdempotencia(),
      ),
    onSuccess: async (envio) => {
      await qc.invalidateQueries({ queryKey: ["portal", "envios"] });
      await navigate({ to: "/portal/envio/$id", params: { id: String(envio.id) } });
    },
  });

  return (
    <form
      className="portal-painel portal-form-envio"
      aria-labelledby="novo-envio"
      onSubmit={(ev) => {
        ev.preventDefault();
        setErroLocal(null);
        const problemas = [
          !nome.trim() ? "Informe o nome do projeto." : null,
          ...problemasDoCabecalho(cab),
          temCoringa === null ? "Diga se o projeto tem coringa." : null,
        ].filter((p): p is string => p !== null);
        if (problemas.length > 0) {
          setErroLocal(problemas.join(" "));
          return;
        }
        if (!criar.isPending) criar.mutate();
      }}
    >
      <h2 id="novo-envio">Novo envio</h2>
      <p className="portal-meta">
        Registre o projeto aqui primeiro. O portal gera o código de envio: cole no Promob, exporte e
        depois anexe o .promob e o XML no envio.
      </p>
      <EmissorLeitura emissor={emissor} />
      <label className="portal-campo">
        <span>Nome do projeto</span>
        <input
          value={nome}
          maxLength={200}
          autoComplete="off"
          aria-describedby="nome-ajuda"
          onChange={(e) => setNome(e.target.value)}
        />
      </label>
      <p className="portal-meta" id="nome-ajuda">
        Um envio = um arquivo .promob = um pedido. Use o nome do ambiente ou do arquivo.
      </p>
      <CamposCabecalhoForm valor={cab} aoMudar={(p) => setCab((c) => ({ ...c, ...p }))} />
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
// ENVIO (código, cabeçalho, arquivos, padrões dos coringas, confirmar, trilha)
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
  const editavel = podeEditar(envio);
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
        {envio.substitui_pedido && (
          <>
            {" · substitui o "}
            <Link
              to="/portal/pedido/$numero"
              params={{ numero: String(envio.substitui_pedido) }}
              className="portal-link"
            >
              pedido {envio.substitui_pedido}
            </Link>
          </>
        )}
      </p>
      <section className="portal-painel" aria-label="Código de envio">
        <CodigoEnvio codigo={envio.codigo_envio} />
      </section>
      {pendencias.map((p) => (
        <Aviso key={p} tipo="info">
          {p}
        </Aviso>
      ))}
      {editavel ? <CabecalhoEditavel envio={envio} /> : <CabecalhoLeitura envio={envio} />}
      <Arquivos envio={envio} editavel={editavel} />
      {editavel ? <PadroesEditaveis envio={envio} /> : <CoringasLeitura envio={envio} />}
      <Trilha envio={envio} />
    </>
  );
}

function CabecalhoLeitura({ envio }: { envio: EnvioPortal }) {
  const logado = useEmissorLogado();
  return (
    <section className="portal-painel" aria-labelledby="cab-envio">
      <h2 id="cab-envio">Dados do pedido</h2>
      <EmissorLeitura emissor={envio.emissor ?? logado} />
      <dl className="portal-dados" data-testid="cabecalho-envio">
        <dt>Tipo</dt>
        <dd>
          {envio.tipo ? (ROTULO_TIPO[envio.tipo] ?? envio.tipo) : "—"}
          {envio.por_conta
            ? ` · por conta da ${ROTULO_POR_CONTA[envio.por_conta] ?? envio.por_conta}`
            : ""}
        </dd>
        <dt>Ordem de compra</dt>
        <dd>{envio.ordem_compra ?? "—"}</dd>
        <dt>Observação</dt>
        <dd>{envio.observacao ?? "—"}</dd>
        <dt>Consumidor final</dt>
        <dd>{envio.consumidor_final ? "Sim" : "Não"}</dd>
      </dl>
    </section>
  );
}

function CabecalhoEditavel({ envio }: { envio: EnvioPortal }) {
  const api = usePortalApi();
  const qc = useQueryClient();
  const logado = useEmissorLogado();
  const [cab, setCab] = useState<CabecalhoForm>(() => cabecalhoDoEnvio(envio));
  const problemas = problemasDoCabecalho(cab);
  const salvar = useMutation({
    mutationFn: () => api.salvarCabecalho(envio.id, cabecalhoParaSalvar(cab)),
    onSuccess: async (novo) => {
      qc.setQueryData(["portal", "envios", envio.id], novo);
      await qc.invalidateQueries({ queryKey: ["portal", "envios", "lista"] });
    },
  });
  return (
    <section className="portal-painel portal-form-envio" aria-labelledby="cab-envio">
      <h2 id="cab-envio">Dados do pedido</h2>
      <EmissorLeitura emissor={envio.emissor ?? logado} />
      <CamposCabecalhoForm valor={cab} aoMudar={(p) => setCab((c) => ({ ...c, ...p }))} />
      {problemas.length > 0 && (
        <ul className="portal-lista-info">
          {problemas.map((p) => (
            <li key={p} className="portal-meta">
              {p}
            </li>
          ))}
        </ul>
      )}
      {salvar.isError && <Aviso tipo="erro">{mensagemDeErro(salvar.error)}</Aviso>}
      {salvar.isSuccess && <Aviso tipo="ok">Dados do pedido salvos.</Aviso>}
      <div className="portal-acoes">
        <button
          type="button"
          className="portal-botao portal-botao-secundario"
          disabled={problemas.length > 0 || salvar.isPending}
          onClick={() => salvar.mutate()}
        >
          {salvar.isPending ? "Salvando…" : "Salvar dados do pedido"}
        </button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Arquivos (.promob e XML) — PUT cru, bucket privado
// ---------------------------------------------------------------------------------------------------------------------
const ROTULO_ARQUIVO: Record<string, string> = { PROMOB: "Projeto (.promob)", XML: "XML" };

function Arquivos({ envio, editavel }: { envio: EnvioPortal; editavel: boolean }) {
  const api = usePortalApi();
  const qc = useQueryClient();
  const [erroLocal, setErroLocal] = useState<string | null>(null);
  const enviar = useMutation({
    mutationFn: async ({ tipo, arquivo }: { tipo: TipoArquivo; arquivo: File }) => {
      if (arquivo.size > LIMITE_ARQUIVO_BYTES)
        throw new PortalApiErro(0, null, "Arquivo maior que 20 MB. Fale com a Mowig.");
      if (tipo === "XML" && !pareceXmlPromob(await lerCabecalhoXml(arquivo)))
        throw new PortalApiErro(
          0,
          null,
          "Este arquivo não parece o XML do Promob. Escolha o XML do projeto.",
        );
      return api.enviarArquivo(envio.id, tipo, arquivo);
    },
    onSuccess: (novo) => qc.setQueryData(["portal", "envios", envio.id], novo),
  });
  const escolher = (tipo: TipoArquivo) => (e: ChangeEvent<HTMLInputElement>) => {
    setErroLocal(null);
    const arquivo = e.target.files?.[0];
    e.target.value = "";
    if (!arquivo) return;
    if (tipo === "PROMOB" && !/\.promob$/i.test(arquivo.name)) {
      setErroLocal("Escolha o arquivo .promob do projeto.");
      return;
    }
    enviar.mutate({ tipo, arquivo });
  };
  const erroEnvio =
    enviar.error instanceof PortalApiErro && enviar.error.status === 413
      ? "Arquivo maior que 20 MB. Fale com a Mowig."
      : enviar.error
        ? enviar.error instanceof PortalApiErro && enviar.error.status === 0
          ? enviar.error.message
          : mensagemDeErro(enviar.error)
        : null;
  return (
    <section className="portal-painel" aria-labelledby="arquivos-envio">
      <h2 id="arquivos-envio">Arquivos do projeto</h2>
      {envio.arquivos.length === 0 ? (
        <p className="portal-meta">Nenhum arquivo anexado.</p>
      ) : (
        <ul className="portal-lista-info" data-testid="arquivos">
          {envio.arquivos.map((a) => (
            <li key={`${a.tipo}-${a.sha256}`}>
              <span className="portal-rotulo">{ROTULO_ARQUIVO[a.tipo] ?? a.tipo}</span>{" "}
              <span>{a.nome}</span>{" "}
              <span className="portal-meta">
                · {tamanhoArquivo(a.tamanho)} · {dataHoraBr(a.em)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {editavel && (
        <>
          <p className="portal-meta">
            Depois de colar o código no Promob e exportar, anexe os dois arquivos. Até 20 MB cada.
            Reenviar substitui o anterior.
          </p>
          <div className="portal-arquivos-acoes">
            <label className="portal-campo">
              <span>Anexar projeto (.promob)</span>
              <input
                type="file"
                accept=".promob"
                disabled={enviar.isPending}
                onChange={escolher("PROMOB")}
              />
            </label>
            <label className="portal-campo">
              <span>Anexar XML do projeto</span>
              <input
                type="file"
                accept=".xml,text/xml"
                disabled={enviar.isPending}
                onChange={escolher("XML")}
              />
            </label>
          </div>
          {enviar.isPending && <p className="portal-meta">Enviando arquivo…</p>}
          {enviar.isSuccess && !enviar.isPending && <Aviso tipo="ok">Arquivo anexado.</Aviso>}
          {(erroLocal ?? erroEnvio) && <Aviso tipo="erro">{erroLocal ?? erroEnvio}</Aviso>}
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Coringas v2: padrão uma vez por coringa (CRG-3.11), OUTRO PADRÃO (CRG-3.13), cadastro vazio (CRG-3.12a)
// ---------------------------------------------------------------------------------------------------------------------
function CoringasLeitura({ envio }: { envio: EnvioPortal }) {
  const api = usePortalApi();
  const catalogo = useQuery({
    queryKey: ["portal", "envios", "padroes"],
    queryFn: () => api.padroesCoringa(),
    enabled: envio.padroes.length > 0,
    retry: false,
    staleTime: 5 * 60_000,
  });
  const coringas = catalogo.data?.coringas ?? [];
  return (
    <section className="portal-painel" aria-labelledby="dec-leitura">
      <h2 id="dec-leitura">Coringas declarados</h2>
      {!envio.tem_coringa && <p className="portal-meta">Projeto sem coringa.</p>}
      {envio.tem_coringa && envio.padroes.length === 0 && envio.declaracao.length === 0 && (
        <p className="portal-meta">Nenhum coringa declarado.</p>
      )}
      {envio.padroes.length > 0 && (
        <ul className="portal-lista-info" data-testid="padroes-leitura">
          {envio.padroes.map((p) => {
            const c = coringas.find((x) => x.coringa === p.coringa);
            return (
              <li key={p.coringa}>
                <span className="portal-rotulo">{c ? rotuloCoringaV2(c) : p.coringa}</span>
                <span> → {textoDoPadrao(p, coringas)}</span>
                <ListaDerivacao itens={derivacaoDoCoringa(envio, p.coringa)} />
              </li>
            );
          })}
        </ul>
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

function PadroesEditaveis({ envio }: { envio: EnvioPortal }) {
  const api = usePortalApi();
  const qc = useQueryClient();
  const catalogo = useQuery({
    queryKey: ["portal", "envios", "padroes"],
    queryFn: () => api.padroesCoringa(),
    retry: false,
    staleTime: 5 * 60_000,
  });
  const coringas = catalogo.data?.coringas ?? [];
  const catalogoAviso =
    catalogo.data && !catalogo.data.disponivel
      ? (catalogo.data.aviso ??
        "A lista de coringas está indisponível no momento. Tente mais tarde.")
      : null;

  const salvos = linhasDosPadroes(envio);
  const [temCoringa, setTemCoringa] = useState(envio.tem_coringa);
  const [linhas, setLinhas] = useState<LinhaPadrao[]>(() =>
    salvos.length > 0 ? salvos : envio.tem_coringa ? [linhaPadraoVazia()] : [],
  );
  const [confirmando, setConfirmando] = useState(false);
  const problemas = problemasDosPadroes(temCoringa, linhas);
  const mudou = padroesMudaram(envio.tem_coringa, salvos, temCoringa, linhas);

  const salvar = useMutation({
    mutationFn: () => api.salvarPadroes(envio.id, montarPadroes(temCoringa, linhas, envio.versao)),
    onSuccess: (novo) => qc.setQueryData(["portal", "envios", envio.id], novo),
  });
  const confirmar = useMutation({
    mutationFn: () => api.confirmarEnvio(envio.id, novaChaveIdempotencia()),
    onSuccess: async (novo) => {
      qc.setQueryData(["portal", "envios", envio.id], novo);
      await qc.invalidateQueries({ queryKey: ["portal", "envios", "lista"] });
      setConfirmando(false);
    },
  });

  const mudarLinha = (i: number, l: Partial<LinhaPadrao>) =>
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
              if (linhas.length === 0) setLinhas([linhaPadraoVazia()]);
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
            Escolha o padrão uma vez por coringa e salve. O sistema mostra a chapa de cada
            espessura, a fita e o tapa-furo que vai usar; você confere e confirma. O valor do pedido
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
                coringas={coringas}
                usados={linhas.filter((_, k) => k !== i).map((x) => x.coringa)}
                derivacao={mudou ? null : derivacaoDoCoringa(envio, l.coringa)}
                aoMudar={(p) => mudarLinha(i, p)}
                aoRemover={() => setLinhas((a) => a.filter((_, k) => k !== i))}
              />
            ))}
          </ul>
          <button
            type="button"
            className="portal-botao portal-botao-secundario"
            onClick={() => setLinhas((a) => [...a, linhaPadraoVazia()])}
            disabled={linhas.length >= coringas.length && coringas.length > 0}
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
      {problemas.length === 0 && mudou && (
        <p className="portal-meta" data-testid="salvar-antes">
          Salve para ver o que o sistema vai usar antes de confirmar.
        </p>
      )}
      {salvar.isError && <Aviso tipo="erro">{mensagemDeErro(salvar.error)}</Aviso>}
      {confirmar.isError && <Aviso tipo="erro">{mensagemDeErro(confirmar.error)}</Aviso>}
      {salvar.isSuccess && !salvar.isPending && <Aviso tipo="ok">Padrões salvos.</Aviso>}

      {!confirmando ? (
        <div className="portal-acoes">
          <button
            type="button"
            className="portal-botao portal-botao-secundario"
            disabled={problemas.length > 0 || salvar.isPending}
            onClick={() => salvar.mutate()}
          >
            {salvar.isPending ? "Salvando…" : "Salvar e ver derivação"}
          </button>
          <button
            type="button"
            className="portal-botao"
            disabled={problemas.length > 0 || mudou}
            onClick={() => setConfirmando(true)}
          >
            Confirmar envio
          </button>
        </div>
      ) : (
        <div className="portal-confirmar" role="group" aria-label="Confirmar envio">
          <p>
            Depois de confirmar, a loja não altera mais o envio. Mudanças só pelo Comercial ou PCP
            da Mowig.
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
  coringas,
  usados,
  derivacao,
  aoMudar,
  aoRemover,
}: {
  indice: number;
  linha: LinhaPadrao;
  coringas: CoringaComPadroes[];
  usados: string[];
  /** Derivação salva desta linha; nulo quando a tela tem mudança não salva. */
  derivacao: ItemDerivacao[] | null;
  aoMudar: (l: Partial<LinhaPadrao>) => void;
  aoRemover: () => void;
}) {
  const atual = coringas.find((c) => c.coringa === linha.coringa);
  const padroes = atual?.padroes ?? [];
  // CRG-3.12a: cadastro vazio = só OUTRO PADRÃO, como estado tratado.
  const cadastroVazio = atual !== undefined && padroes.length === 0;
  const ehOutro = linha.padrao === OUTRO_PADRAO;
  const padraoFora = linha.padrao && !ehOutro && !padroes.some((p) => p.padrao === linha.padrao);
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
          {linha.coringa && !atual && <option value={linha.coringa}>{linha.coringa}</option>}
          {coringas
            .filter((c) => c.coringa === linha.coringa || !usados.includes(c.coringa))
            .map((c) => (
              <option key={c.coringa} value={c.coringa}>
                {rotuloCoringaV2(c)}
              </option>
            ))}
        </select>
      </label>
      {linha.coringa && (
        <>
          <label className="portal-campo">
            <span>Padrão</span>
            <select
              value={linha.padrao}
              aria-describedby={cadastroVazio ? `vazio-${n}` : undefined}
              onChange={(e) => aoMudar({ padrao: e.target.value })}
            >
              <option value="">Escolha o padrão…</option>
              {padraoFora && <option value={linha.padrao}>{linha.padrao}</option>}
              {padroes.map((p) => (
                <option key={p.padrao} value={p.padrao}>
                  {p.nome}
                </option>
              ))}
              {(atual?.outro_padrao ?? true) && (
                <option value={OUTRO_PADRAO}>{ROTULO_OUTRO_PADRAO}</option>
              )}
            </select>
          </label>
          {cadastroVazio && (
            <p className="portal-meta portal-campo-largo" id={`vazio-${n}`}>
              {AVISO_CADASTRO_VAZIO}
            </p>
          )}
          {ehOutro && (
            <>
              <label className="portal-campo portal-campo-largo">
                <span>Descreva o outro padrão</span>
                <input
                  value={linha.outro}
                  maxLength={LIMITE_OUTRO_PADRAO}
                  autoComplete="off"
                  placeholder="Fabricante, nome e cor"
                  aria-describedby={`outro-${n}`}
                  onChange={(e) => aoMudar({ outro: e.target.value })}
                />
              </label>
              <p className="portal-meta portal-campo-largo" id={`outro-${n}`}>
                {AVISO_OUTRO_PADRAO}
              </p>
            </>
          )}
          {derivacao && derivacao.length > 0 && (
            <div className="portal-derivados portal-campo-largo" aria-live="polite">
              <h3 className="portal-rotulo">O sistema vai usar</h3>
              <ListaDerivacao itens={derivacao} />
            </div>
          )}
        </>
      )}
      <button type="button" className="portal-botao-link" onClick={aoRemover}>
        Remover coringa {n}
      </button>
    </li>
  );
}

/** CRG-3.11: o que a API derivou do padrão (chapa por espessura, fita, tapa-furo). SEM EQUIVALENTE = aviso. */
function ListaDerivacao({ itens }: { itens: ItemDerivacao[] }) {
  if (itens.length === 0) return null;
  const semEquivalente = itens.some((i) => i.situacao === "SEM_EQUIVALENTE");
  return (
    <>
      <ul className="portal-lista-info" data-testid="derivacao">
        {itens.map((i) => (
          <li key={`${i.coringa}-${i.item}`}>
            <span className="portal-rotulo">{rotuloItemDerivado(i)}</span>{" "}
            {i.situacao === "SEM_EQUIVALENTE" ? (
              <span className="portal-sem-equivalente">SEM EQUIVALENTE</span>
            ) : i.situacao === "OUTRO_PADRAO" ? (
              <span className="portal-meta">aguarda cadastro do OUTRO PADRÃO</span>
            ) : (
              <span>→ {i.real_descricao ?? i.real}</span>
            )}
          </li>
        ))}
      </ul>
      {semEquivalente && <p className="portal-meta">{AVISO_SEM_EQUIVALENTE}</p>}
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
