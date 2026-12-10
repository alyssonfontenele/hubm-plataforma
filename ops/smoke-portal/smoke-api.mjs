#!/usr/bin/env node
// J1371 · Smoke do Portal do Parceiro v2 contra o TESTE do Cerne (API direta, sem navegador: sem CORS/CSP no caminho).
// Fases: criar | rodar | limpar. Nada de segredo em arquivo do repo: chaves só por variável de ambiente;
// o estado (id, e-mail e senha do lojista DESCARTÁVEL) vai para o diretório temporário do sistema e some no `limpar`.
//
// Variáveis: SMOKE_SUPABASE_URL (branch portal-mowig), SMOKE_SUPABASE_ANON_KEY, SMOKE_SUPABASE_SERVICE_ROLE_KEY,
//            SMOKE_CERNE_URL (API de TESTE do Cerne).
// Regras HubM: usuário criado pela Admin API (service role), nunca por Edge Function nova; só o descartável é apagado.
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ESTADO = join(tmpdir(), "hubm-smoke-portal-j1371.json");
const env = (n) => {
  const v = process.env[n];
  if (!v) throw new Error(`Falta a variável ${n}`);
  return v.replace(/\/$/, "");
};
const fase = process.argv[2];

async function admin(caminho, init = {}) {
  const k = env("SMOKE_SUPABASE_SERVICE_ROLE_KEY");
  const r = await fetch(`${env("SMOKE_SUPABASE_URL")}/auth/v1/admin${caminho}`, {
    ...init,
    headers: { apikey: k, Authorization: `Bearer ${k}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`Admin API ${caminho}: HTTP ${r.status} ${JSON.stringify(j)}`);
  return j;
}

async function criar() {
  if (existsSync(ESTADO)) throw new Error(`Já existe um lojista de smoke (${ESTADO}). Rode "limpar" antes.`);
  const email = `smoke-lojista-${Date.now()}@example.com`;
  const senha = randomBytes(18).toString("base64url");
  const u = await admin("/users", {
    method: "POST",
    body: JSON.stringify({ email, password: senha, email_confirm: true, app_metadata: { tipo: "lojista" } }),
  });
  writeFileSync(ESTADO, JSON.stringify({ id: u.id, email, senha }), { mode: 0o600 });
  console.log("LOJISTA DESCARTÁVEL CRIADO (passar à Torre do Cerne para o vínculo GESTOR com o cliente de teste):");
  console.log(`  sub:   ${u.id}`);
  console.log(`  email: ${email}`);
}

async function token(est) {
  const r = await fetch(`${env("SMOKE_SUPABASE_URL")}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: env("SMOKE_SUPABASE_ANON_KEY"), "Content-Type": "application/json" },
    body: JSON.stringify({ email: est.email, password: est.senha }),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.access_token) throw new Error(`login do lojista falhou: HTTP ${r.status}`);
  return j.access_token;
}

async function rodar() {
  const est = JSON.parse(readFileSync(ESTADO, "utf8"));
  const tk = await token(est);
  const base = `${env("SMOKE_CERNE_URL")}/v1/portal`;
  const res = [];
  const call = async (metodo, caminho, corpo, { semToken = false } = {}) => {
    const h = {};
    if (!semToken) h.Authorization = `Bearer ${tk}`;
    if (corpo !== undefined) h["Content-Type"] = "application/json";
    if (metodo !== "GET") h["Idempotency-Key"] = `smoke-${randomUUID()}`;
    const r = await fetch(base + caminho, { method: metodo, headers: h, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
    const j = await r.json().catch(() => null);
    return { status: r.status, j };
  };
  const conferir = async (nome, metodo, caminho, corpo, esperado, opc) => {
    const r = await call(metodo, caminho, corpo, opc);
    const ok = Array.isArray(esperado) ? esperado.includes(r.status) : r.status === esperado;
    res.push({ nome, esperado: String(esperado), obtido: r.status, ok, codigo: r.j?.codigo ?? "" });
    return r;
  };

  await conferir("sem token = 401", "GET", "/me", undefined, 401, { semToken: true });
  const me = await conferir("Início (/me)", "GET", "/me", undefined, 200);
  const ped = await conferir("Pedidos (/pedidos)", "GET", "/pedidos", undefined, 200);
  const numeros = JSON.stringify(ped.j ?? {}).match(/"numero":(\d+)/);
  if (numeros) await conferir(`Pedido ${numeros[1]}`, "GET", `/pedidos/${numeros[1]}`, undefined, 200);
  else res.push({ nome: "Pedido (detalhe)", esperado: "200", obtido: "sem pedido no cliente de teste", ok: false, codigo: "" });
  await conferir("Cobranças (/cobrancas)", "GET", "/cobrancas", undefined, 200);
  await conferir("Cobrável (/cobravel)", "GET", "/cobravel", undefined, [200, 403]);
  await conferir("Coletas (/coletas)", "GET", "/coletas", undefined, 200);
  await conferir("Slots (/slots)", "GET", "/slots", undefined, 200);
  await conferir("Transportadoras", "GET", "/transportadoras", undefined, 200);
  const sit = await conferir("Envios liberados (/envios/situacao)", "GET", "/envios/situacao", undefined, 200);
  if (sit.j && sit.j.liberado !== true) res.push({ nome: "envios liberado para a loja", esperado: "true", obtido: String(sit.j.liberado), ok: false, codigo: sit.j.motivo ?? "" });
  const pad = await conferir("Padrões do coringa (v2)", "GET", "/envios/coringa/padroes", undefined, 200);

  // envio de projeto com coringa declarado (v2)
  const novo = await conferir("Criar envio (POST /envios)", "POST", "/envios",
    { nome_arquivo: "SMOKE-J1371.promob", tem_coringa: true, tipo: "VENDA", consumidor_final: false, observacao: "smoke J1371 - descartar" }, 201);
  const envio = novo.j?.envio ?? novo.j;
  const id = envio?.id;
  const codigo = envio?.codigo_envio ?? null;
  res.push({ nome: "código de envio gerado no servidor", esperado: "9 caracteres", obtido: codigo ?? "null", ok: typeof codigo === "string" && /^[0-9A-HJKMNP-TV-Z]{9}$/.test(codigo), codigo: "" });
  if (id) {
    const b64 = Buffer.from('<?xml version="1.0"?><PROMOB><SMOKE>J1371</SMOKE></PROMOB>').toString("base64");
    await conferir("Arquivo (PUT …/arquivo)", "PUT", `/envios/${id}/arquivo`, { tipo: "PROMOB", nome: "SMOKE-J1371.promob", conteudo_base64: b64 }, 201);
    const c = pad.j?.coringas?.[0];
    if (c) {
      const linha = c.padroes?.length ? { coringa: c.coringa, padrao: c.padroes[0].padrao } : { coringa: c.coringa, outro_padrao: "SMOKE J1371 TESTE" };
      await conferir(`Coringa declarado (${c.coringa})`, "PUT", `/envios/${id}/padroes`, { tem_coringa: true, padroes: [linha] }, 200);
    } else res.push({ nome: "Coringa declarado", esperado: "catálogo com coringa", obtido: "padroes vazio/indisponível", ok: false, codigo: "" });
    // campos proibidos mandados à mão (POR-SEG-1/2): o servidor tem de recusar com 400
    await conferir("PROIBIDO: valor no cabeçalho", "PUT", `/envios/${id}/cabecalho`, { valor: 1 }, 400);
    await conferir("PROIBIDO: cnpj no cabeçalho", "PUT", `/envios/${id}/cabecalho`, { cnpj: "00000000000000" }, 400);
    await conferir("PROIBIDO: codigo_envio no cabeçalho", "PUT", `/envios/${id}/cabecalho`, { codigo_envio: "AAAAAAAAA" }, 400);
    await conferir("Confirmar envio", "POST", `/envios/${id}/confirmar`, {}, 200);
  }
  await conferir("PROIBIDO: valor ao criar envio", "POST", "/envios", { nome_arquivo: "X.promob", tem_coringa: false, valor: 1 }, 400);
  await conferir("PROIBIDO: valorCentavos na cobrança", "POST", "/cobrancas", { pedidos: [1], valorCentavos: 100 }, 400);
  await conferir("PROIBIDO: cliente na cobrança", "POST", "/cobrancas", { pedidos: [1], cliente: 1 }, 400);
  await conferir("PROIBIDO: prazo na coleta", "POST", "/coletas", { slotId: 1, pedidos: [1], quemBusca: { transportadoraCodigo: "1" }, prazo: "2027-01-01" }, 400);

  console.log(`\nSMOKE API · lojista ${est.email} · papel ${me.j?.usuario?.papel ?? "?"} · envio ${id ?? "-"} · código ${codigo ?? "-"}`);
  for (const r of res) console.log(`${r.ok ? "VERDE   " : "VERMELHO"} ${r.nome} — esperado ${r.esperado}, obtido ${r.obtido}${r.codigo ? ` (${r.codigo})` : ""}`);
  const falhas = res.filter((r) => !r.ok).length;
  console.log(`\n${falhas === 0 ? "RESULTADO: VERDE" : `RESULTADO: VERMELHO (${falhas} falha(s))`} · ${res.length} verificações`);
  process.exitCode = falhas === 0 ? 0 : 1;
}

async function limpar() {
  if (!existsSync(ESTADO)) return console.log("Nada a limpar.");
  const est = JSON.parse(readFileSync(ESTADO, "utf8"));
  if (!/^smoke-lojista-\d+@example\.com$/.test(est.email)) throw new Error("Recusado: só apago o lojista descartável do smoke.");
  await admin(`/users/${est.id}`, { method: "DELETE" });
  rmSync(ESTADO);
  console.log(`Lojista descartável ${est.email} apagado (sub ${est.id}). Peça à Torre do Cerne para revogar o vínculo no TESTE.`);
}

const fases = { criar, rodar, limpar };
if (!fases[fase]) {
  console.error("uso: node ops/smoke-portal/smoke-api.mjs criar|rodar|limpar");
  process.exit(2);
}
fases[fase]().catch((e) => {
  console.error(`ERRO: ${e.message}`);
  process.exit(1);
});
