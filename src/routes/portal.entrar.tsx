import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { isLojistaUser, mensagemErroAuth } from "@/lib/portal";
import { CascaPublica } from "@/components/portal/Marca";

export const Route = createFileRoute("/portal/entrar")({
  ssr: false,
  head: () => ({ meta: [{ title: "Entrar — Portal do Parceiro" }] }),
  component: PortalEntrar,
});

function PortalEntrar() {
  const { session, loading } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && isLojistaUser(session?.user)) void navigate({ to: "/portal", replace: true });
  }, [loading, session, navigate]);

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password: senha,
    });
    if (error) {
      setErro(mensagemErroAuth(error));
      setEnviando(false);
      return;
    }
    if (!isLojistaUser(data.user)) {
      // esta porta é só do lojista: mesma mensagem de credencial inválida, sem revelar que a conta existe
      await supabase.auth.signOut();
      setErro("E-mail ou senha incorretos.");
      setEnviando(false);
      return;
    }
    void navigate({ to: "/portal", replace: true });
  }

  return (
    <CascaPublica larga>
      <section className="portal-entrada-texto" aria-labelledby="entrada-titulo">
        <p className="portal-rotulo">Parceiro Mowig</p>
        <h1 id="entrada-titulo" className="portal-entrada-titulo">
          Seus pedidos, da fábrica até a sua loja.
        </h1>
        <ul className="portal-entrada-itens">
          <li>Acompanhe cada pedido nas 7 etapas.</li>
          <li>Monte e pague cobranças por PIX ou boleto.</li>
          <li>Agende coletas e baixe os documentos.</li>
        </ul>
      </section>

      <div className="portal-cartao portal-cartao-entrada">
        <form onSubmit={entrar} noValidate aria-labelledby="acesso-titulo">
          <h2 id="acesso-titulo" className="portal-secao-titulo">
            Acesso do parceiro
          </h2>

          {erro && (
            <div className="portal-aviso portal-aviso-erro" role="alert">
              {erro}
            </div>
          )}

          <label className="portal-campo">
            <span>E-mail</span>
            <input
              type="email"
              autoComplete="username"
              inputMode="email"
              required
              value={email}
              onChange={(ev) => setEmail(ev.target.value)}
            />
          </label>
          <label className="portal-campo">
            <span>Senha</span>
            <input
              type="password"
              autoComplete="current-password"
              required
              value={senha}
              onChange={(ev) => setSenha(ev.target.value)}
            />
          </label>

          <button className="portal-botao" type="submit" disabled={enviando || !email || !senha}>
            {enviando ? "Entrando…" : "Entrar no portal"}
          </button>

          <p className="portal-rodape-cartao">
            <Link to="/portal/esqueci" className="portal-link">
              Esqueci a senha
            </Link>
          </p>
        </form>

        <section className="portal-primeiro-acesso" aria-labelledby="primeiro-acesso">
          <h3 id="primeiro-acesso" className="portal-secao-titulo">
            Primeiro acesso
          </h3>
          <p>
            O acesso é por convite: a Mowig envia o link para o e-mail do parceiro. Abra o convite
            para criar a sua senha.
          </p>
          <p className="portal-meta">Não recebeu? Confira o spam ou fale com a Mowig.</p>
        </section>
      </div>
    </CascaPublica>
  );
}
