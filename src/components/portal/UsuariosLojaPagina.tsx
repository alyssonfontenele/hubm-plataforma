// Portal do Parceiro — J1430 (POR-SEG-2): USUÁRIOS DA LOJA, só para o GESTOR (capacidade gerirLoja).
// Tudo pelo contrato /v1/portal/usuarios (mowig-api #1372 + J1430): a loja é sempre a do token; nada vai direto ao banco do Cerne.
// O gestor não bloqueia nem muda a própria alçada: a API responde 409 PROPRIO_USUARIO e a tela mostra a mensagem dela.
// Vendo como a loja (equipe da Mowig): a lista aparece, os botões de ação não (a API também recusa com 403).
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { usePortalApi, usePortalMe, useSomenteLeitura } from "@/components/portal/PortalCasca";
import { Aviso, Pilula } from "@/components/portal/ui";
import {
  ALCADAS,
  mensagemDeErro,
  ROTULO_PAPEL,
  usuariosVigentes,
  type PapelPortal,
  type UsuarioLoja,
} from "@/lib/portal-api";

const QUERY = ["portal", "usuarios-loja"] as const;

function dataHoraBr(iso: string | null | undefined): string {
  if (!iso) return "Nunca entrou";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function rotuloSituacao(u: UsuarioLoja): { texto: string; tom: "ok" | "atencao" | "critico" } {
  if (u.situacao === "BLOQUEADO") return { texto: "Bloqueado", tom: "critico" };
  if (u.contaHubm === "CONVITE_ENVIADO") return { texto: "Convite enviado", tom: "atencao" };
  return { texto: "Ativo", tom: "ok" };
}

type Retorno = { tipo: "ok" | "erro"; texto: string } | null;

export function UsuariosLojaPagina() {
  const api = usePortalApi();
  const me = usePortalMe();
  const leitura = useSomenteLeitura();
  const qc = useQueryClient();
  const [retorno, setRetorno] = useState<Retorno>(null);
  const [convidando, setConvidando] = useState(false);
  const pode = me.capacidades.gerirLoja;

  const lista = useQuery({
    queryKey: QUERY,
    queryFn: () => api.usuarios(),
    enabled: pode,
    retry: false,
  });

  const acao = useMutation({
    mutationFn: async (a: { tipo: string; u: UsuarioLoja; alcada?: PapelPortal }) => {
      switch (a.tipo) {
        case "bloquear":
          await api.bloquearUsuario(a.u.id);
          return `Acesso de ${a.u.email} bloqueado.`;
        case "desbloquear":
          await api.desbloquearUsuario(a.u.id);
          return `Acesso de ${a.u.email} desbloqueado.`;
        case "alcada":
          await api.mudarAlcada(a.u.id, a.alcada!);
          return `Alçada de ${a.u.email} mudou para ${ROTULO_PAPEL[a.alcada!]}. Enviamos a troca de senha para o e-mail dele.`;
        default:
          await api.redefinirSenha(a.u.id);
          return `Enviamos o link para redefinir a senha para ${a.u.email}.`;
      }
    },
    onSuccess: (texto) => setRetorno({ tipo: "ok", texto }),
    onError: (e) => setRetorno({ tipo: "erro", texto: mensagemDeErro(e) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: QUERY }),
  });

  if (!pode) {
    return (
      <>
        <h1 className="portal-titulo">Usuários da loja</h1>
        <Aviso tipo="info">Só o gestor da loja gerencia os acessos.</Aviso>
      </>
    );
  }

  const usuarios = usuariosVigentes(lista.data ?? []);

  return (
    <>
      <div className="portal-titulo-linha">
        <h1 className="portal-titulo">Usuários da loja</h1>
        {!leitura && !convidando && (
          <button
            type="button"
            className="portal-botao portal-botao-pequeno"
            onClick={() => {
              setRetorno(null);
              setConvidando(true);
            }}
          >
            Convidar novo usuário
          </button>
        )}
      </div>

      {retorno && <Aviso tipo={retorno.tipo}>{retorno.texto}</Aviso>}

      {!leitura && convidando && (
        <ConvidarUsuario
          aoFechar={() => setConvidando(false)}
          aoConvidar={(email) => {
            setConvidando(false);
            setRetorno({ tipo: "ok", texto: `Convite enviado para ${email}.` });
            void qc.invalidateQueries({ queryKey: QUERY });
          }}
        />
      )}

      <section className="portal-painel" aria-labelledby="usuarios-loja">
        <h2 id="usuarios-loja">Acessos ao portal</h2>
        {lista.isPending && <p className="portal-meta">Carregando…</p>}
        {lista.isError && <Aviso tipo="erro">{mensagemDeErro(lista.error)}</Aviso>}
        {lista.isSuccess && usuarios.length === 0 && (
          <p className="portal-meta">Nenhum usuário. Convide o primeiro acesso da loja.</p>
        )}
        {usuarios.length > 0 && (
          <ul className="portal-usuarios" aria-label="Usuários da loja">
            <li className="portal-usuario portal-usuario-cabecalho" aria-hidden="true">
              <span>Nome / e-mail</span>
              <span>Alçada</span>
              <span>Situação</span>
              <span>Último acesso</span>
              <span />
            </li>
            {usuarios.map((u) => (
              <LinhaUsuario
                key={u.id}
                u={u}
                leitura={leitura}
                ocupado={acao.isPending}
                aoAgir={(tipo, alcada) => {
                  setRetorno(null);
                  acao.mutate({ tipo, u, alcada });
                }}
              />
            ))}
          </ul>
        )}
        {!leitura && (
          <p className="portal-meta">
            Você não pode bloquear nem mudar a alçada do seu próprio acesso: peça a outro gestor da
            loja ou à Mowig.
          </p>
        )}
      </section>
    </>
  );
}

function LinhaUsuario({
  u,
  leitura,
  ocupado,
  aoAgir,
}: {
  u: UsuarioLoja;
  leitura: boolean;
  ocupado: boolean;
  aoAgir: (tipo: "bloquear" | "desbloquear" | "alcada" | "senha", alcada?: PapelPortal) => void;
}) {
  const [confirmar, setConfirmar] = useState(false);
  const [alcada, setAlcada] = useState<PapelPortal>(u.alcada);
  const sit = rotuloSituacao(u);
  const ativo = u.situacao === "ATIVO";

  return (
    <li className="portal-usuario" data-testid={`usuario-${u.id}`}>
      <span className="portal-usuario-nome">
        <strong>{u.nome ?? u.email}</strong>
        {u.voce && <span className="portal-meta"> (você)</span>}
        <span className="portal-meta portal-usuario-email">{u.email}</span>
      </span>
      <span className="portal-usuario-alcada">
        {leitura || !ativo ? (
          ROTULO_PAPEL[u.alcada]
        ) : (
          <select
            className="portal-usuario-select"
            aria-label={`Alçada de ${u.email}`}
            value={alcada}
            disabled={ocupado}
            onChange={(e) => setAlcada(e.target.value as PapelPortal)}
          >
            {ALCADAS.map((a) => (
              <option key={a} value={a}>
                {ROTULO_PAPEL[a]}
              </option>
            ))}
          </select>
        )}
        {!leitura && ativo && alcada !== u.alcada && (
          <button
            type="button"
            className="portal-botao portal-botao-pequeno"
            disabled={ocupado}
            onClick={() => aoAgir("alcada", alcada)}
          >
            Mudar alçada
          </button>
        )}
      </span>
      <span>
        <Pilula tom={sit.tom}>{sit.texto}</Pilula>
      </span>
      <span className="portal-centro-num">{dataHoraBr(u.ultimoAcesso)}</span>
      <span className="portal-cobranca-acoes">
        {!leitura && ativo && !confirmar && (
          <>
            <button
              type="button"
              className="portal-botao portal-botao-secundario portal-botao-pequeno"
              disabled={ocupado}
              onClick={() => aoAgir("senha")}
            >
              Redefinir senha
            </button>
            <button
              type="button"
              className="portal-botao portal-botao-secundario portal-botao-pequeno"
              disabled={ocupado}
              onClick={() => setConfirmar(true)}
            >
              Bloquear
            </button>
          </>
        )}
        {!leitura && ativo && confirmar && (
          <span role="group" aria-label={`Bloquear ${u.email}`} className="portal-cobranca-acoes">
            <span className="portal-meta">Bloquear {u.email}?</span>
            <button
              type="button"
              className="portal-botao portal-botao-pequeno"
              disabled={ocupado}
              onClick={() => {
                setConfirmar(false);
                aoAgir("bloquear");
              }}
            >
              Confirmar bloqueio
            </button>
            <button type="button" className="portal-link" onClick={() => setConfirmar(false)}>
              Manter acesso
            </button>
          </span>
        )}
        {!leitura && !ativo && (
          <button
            type="button"
            className="portal-botao portal-botao-secundario portal-botao-pequeno"
            disabled={ocupado}
            onClick={() => aoAgir("desbloquear")}
          >
            Desbloquear
          </button>
        )}
      </span>
    </li>
  );
}

function ConvidarUsuario({
  aoFechar,
  aoConvidar,
}: {
  aoFechar: () => void;
  aoConvidar: (email: string) => void;
}) {
  const api = usePortalApi();
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [alcada, setAlcada] = useState<PapelPortal>("CONSULTA");
  const convidar = useMutation({
    mutationFn: () =>
      api.convidarUsuario({ nome: nome.trim(), email: email.trim().toLowerCase(), alcada }),
    onSuccess: (u) => aoConvidar(u.email),
  });
  const pronto = nome.trim().length >= 2 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (pronto) convidar.mutate();
  }

  return (
    <section className="portal-painel" aria-labelledby="convidar">
      <h2 id="convidar">Convidar novo usuário</h2>
      <form className="portal-form-convite" onSubmit={enviar}>
        <label className="portal-campo">
          <span>Nome</span>
          <input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={120} required />
        </label>
        <label className="portal-campo">
          <span>E-mail</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            maxLength={254}
            autoComplete="off"
            required
          />
        </label>
        <label className="portal-campo">
          <span>Alçada</span>
          <select value={alcada} onChange={(e) => setAlcada(e.target.value as PapelPortal)}>
            {ALCADAS.map((a) => (
              <option key={a} value={a}>
                {ROTULO_PAPEL[a]}
              </option>
            ))}
          </select>
        </label>
        {convidar.isError && <Aviso tipo="erro">{mensagemDeErro(convidar.error)}</Aviso>}
        <div className="portal-acoes">
          <button type="submit" className="portal-botao" disabled={!pronto || convidar.isPending}>
            {convidar.isPending ? "Enviando…" : "Enviar convite"}
          </button>
          <button type="button" className="portal-botao portal-botao-secundario" onClick={aoFechar}>
            Cancelar
          </button>
        </div>
      </form>
    </section>
  );
}
