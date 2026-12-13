// Portal do Parceiro — J1430 (POR-ALC-1): seletor do VER COMO A LOJA para a equipe da Mowig (login de equipe no HubM).
// A busca (nome ou CNPJ) e o recorte (todas as lojas, ou só as do representante) vêm do servidor; cada busca entra na trilha.
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Aviso } from "@/components/portal/ui";
import {
  buscarLojasVerComo,
  guardarLojaVerComo,
  nomeDaLojaResumo,
  ROTULO_PERFIL_VER_COMO,
  type LojaResumo,
  type ResultadoLojas,
} from "@/lib/portal-ver-como";

export function VerComoSeletor({
  buscar,
  aoEscolher,
}: {
  /** Testes injetam um dublê; o app usa buscarLojasVerComo com o token do HubM. */
  buscar: (q: string) => Promise<ResultadoLojas>;
  aoEscolher?: (loja: LojaResumo) => void;
}) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [texto, setTexto] = useState("");
  const [busca, setBusca] = useState("");

  const consulta = useQuery({
    queryKey: ["ver-como", "lojas", busca],
    queryFn: () => buscar(busca),
    retry: false,
    staleTime: 30_000,
  });

  function enviar(e: FormEvent) {
    e.preventDefault();
    setBusca(texto.trim());
  }

  function escolher(l: LojaResumo) {
    guardarLojaVerComo({ numero: l.numero, nome: nomeDaLojaResumo(l) });
    // nada do portal de uma loja anterior pode reaparecer na próxima
    qc.removeQueries({ queryKey: ["portal"] });
    if (aoEscolher) aoEscolher(l);
    else void navigate({ to: "/portal" });
  }

  const perfis = consulta.data?.perfis ?? [];
  const lojas = consulta.data?.lojas ?? [];

  return (
    <>
      <h1 className="portal-titulo">Ver como a loja</h1>
      <p className="portal-meta">
        Você vê o portal exatamente como a loja vê, <strong>só leitura</strong>. Cada acesso fica
        registrado (quem, quando, qual loja, o que abriu).
      </p>
      {perfis.length > 0 && (
        <p className="portal-meta" data-testid="perfis-ver-como">
          Seu perfil: {perfis.map((p) => ROTULO_PERFIL_VER_COMO[p]).join(" · ")}
        </p>
      )}

      <section className="portal-painel" aria-labelledby="buscar-loja">
        <h2 id="buscar-loja">Escolher a loja</h2>
        <form className="portal-busca-loja" role="search" onSubmit={enviar}>
          <label className="portal-campo">
            <span>Nome ou CNPJ</span>
            <input
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              maxLength={80}
              placeholder="Ex.: Alfa ou 11.222.333"
            />
          </label>
          <button type="submit" className="portal-botao portal-botao-pequeno">
            Buscar loja
          </button>
        </form>

        {consulta.isPending && <p className="portal-meta">Carregando…</p>}
        {consulta.isError && (
          <Aviso tipo="erro">
            {consulta.error instanceof Error ? consulta.error.message : "Falha ao buscar lojas."}
          </Aviso>
        )}
        {consulta.isSuccess && lojas.length === 0 && (
          <p className="portal-meta">
            Nenhuma loja encontrada no seu escopo. Tente outro nome ou CNPJ.
          </p>
        )}
        {lojas.length > 0 && (
          <ul className="portal-lojas" aria-label="Lojas">
            {lojas.map((l) => (
              <li key={l.numero} className="portal-loja-item">
                <span>
                  <strong>{nomeDaLojaResumo(l)}</strong>
                  <span className="portal-meta">
                    {" "}
                    · {l.razaoSocial ?? "—"} · {l.cnpj ?? "sem CNPJ"} · código {l.numero}
                  </span>
                </span>
                <button
                  type="button"
                  className="portal-botao portal-botao-secundario portal-botao-pequeno"
                  aria-label={`Ver como ${nomeDaLojaResumo(l)}`}
                  onClick={() => escolher(l)}
                >
                  Ver como esta loja
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

/** Sem login de equipe (Google) não há ver-como: a porta do lojista nunca abre outra loja. */
export function VerComoSemEquipe() {
  return (
    <section className="portal-painel" aria-live="polite">
      <h2>Ver como a loja</h2>
      <p className="portal-meta">
        Entre com o login de equipe da Mowig (Google) no HubM para ver o portal como uma loja.
      </p>
      <Link to="/login" className="portal-link">
        Entrar no HubM
      </Link>
    </section>
  );
}
