// Portal do Parceiro (J1308, CRG-3) — regras de apresentação do envio do projeto e do coringa declarado (puras, testáveis).
// Contrato: mowig-api docs/portal/CONTRATO-CORINGA.md (versão 1, J1307). A API decide liberação, catálogo, opções e validade;
// aqui só se lê o cabeçalho do XML, se monta o corpo e se escolhe o que mostrar.
import type {
  CoringaCatalogo,
  EnvioPortal,
  LinhaDeclaracao,
  SituacaoEnvios,
  TipoEventoEnvio,
  TomPilula,
} from "@/lib/portal-api";

/** Limite do contrato para `cabecalho_xml` (§3.4): só o início do XML trafega, onde fica a ImportKey. */
export const LIMITE_CABECALHO = 65_536;

/** Lê só o começo do arquivo XML (a ImportKey está no cabeçalho); o arquivo inteiro nunca sai do navegador. */
export async function lerCabecalhoXml(arquivo: Blob): Promise<string> {
  const pedaco = arquivo.slice(0, LIMITE_CABECALHO);
  const texto = await pedaco.text();
  return texto.slice(0, LIMITE_CABECALHO);
}

/** O XML parece do Promob? Só um filtro de tela para errar cedo; quem valida é a API. */
export function pareceXmlPromob(cabecalho: string): boolean {
  return /<\?xml|<PROMOB|<IMPORTKEY/i.test(cabecalho.slice(0, 4096));
}

export const ROTULO_SITUACAO_ENVIO: Record<EnvioPortal["situacao"], string> = {
  RASCUNHO: "Rascunho",
  CONFIRMADO: "Confirmado",
};

export function tomDoEnvio(e: Pick<EnvioPortal, "situacao" | "pedido">): TomPilula {
  if (e.situacao === "RASCUNHO") return "atencao";
  return e.pedido ? "ok" : "neutro";
}

/** Texto para quem não pode enviar (motivo vem da API). */
export function textoSemLiberacao(s: Pick<SituacaoEnvios, "motivo">): string {
  if (s.motivo === "PAPEL")
    return "Seu perfil só acompanha os envios. Para enviar projetos, peça ao gestor ou ao implantador da sua loja.";
  return "O envio de projetos pelo portal ainda não está liberado para a sua loja. Continue enviando por e-mail à Mowig.";
}

/** MDF coringa: é ele que o lojista escolhe; fita e tapa-furo saem da sugestão pela cor (CRG-1.2, contrato §3.3). */
export function ehMdf(c: Pick<CoringaCatalogo, "tipo">): boolean {
  return c.tipo.toUpperCase() === "MDF";
}

/** Rótulo do coringa na tela: "Coringa 2 · Grupo 1 · 18 mm". */
export function rotuloCoringa(
  c: Pick<CoringaCatalogo, "nome" | "grupo" | "espessura" | "descricao">,
): string {
  const nome = c.nome
    .replace(/\s*GRUPO\s*\d+\s*/i, " ")
    .trim()
    .toLowerCase()
    .replace(/(^|\s)\S/g, (l) => l.toUpperCase())
    .replace(/^Curinga/, "Coringa");
  const partes = [nome || c.descricao];
  if (c.grupo) partes.push(`Grupo ${c.grupo}`);
  if (c.espessura) partes.push(`${c.espessura} mm`);
  return partes.join(" · ");
}

/** Linha da tela (o que o lojista escolheu): coringa -> material real, ou vazio enquanto não escolhe. */
export interface LinhaForm {
  coringa: string;
  real: string;
}

/** Problemas da declaração antes de mandar (a API confere de novo): coringa repetido (CRG-3.2) e linha sem material. */
export function problemasDaDeclaracao(temCoringa: boolean, linhas: LinhaForm[]): string[] {
  if (!temCoringa) return [];
  const erros: string[] = [];
  if (linhas.length === 0)
    erros.push("Adicione ao menos um coringa ou marque que o projeto não tem coringa.");
  const vistos = new Set<string>();
  for (const l of linhas) {
    if (!l.coringa) erros.push("Escolha o coringa em todas as linhas.");
    else if (vistos.has(l.coringa)) erros.push("Cada coringa só pode ter um material por envio.");
    else vistos.add(l.coringa);
    if (l.coringa && !l.real) erros.push("Escolha o material real de cada coringa.");
  }
  return [...new Set(erros)];
}

/** Corpo do PUT /envios/:id/coringa (§3.7). Sem coringa = linhas vazias. */
export function montarDeclaracao(
  temCoringa: boolean,
  linhas: LinhaForm[],
  versao?: number,
): { tem_coringa: boolean; linhas: LinhaDeclaracao[]; versao?: number } {
  const corpo: { tem_coringa: boolean; linhas: LinhaDeclaracao[]; versao?: number } = {
    tem_coringa: temCoringa,
    linhas: temCoringa
      ? linhas.filter((l) => l.coringa && l.real).map((l) => ({ coringa: l.coringa, real: l.real }))
      : [],
  };
  if (versao !== undefined) corpo.versao = versao;
  return corpo;
}

/** A declaração salva (só MDF) vira as linhas da tela. */
export function linhasDoEnvio(e: Pick<EnvioPortal, "declaracao">): LinhaForm[] {
  return e.declaracao
    .filter((d) => d.tipo.toUpperCase() === "MDF")
    .map((d) => ({ coringa: d.coringa, real: d.real }));
}

/** Pendências que a Mowig sinaliza na trilha (CRG-3.8). */
export function pendenciasDoEnvio(
  e: Pick<EnvioPortal, "trilha" | "import_key" | "avisos">,
): string[] {
  const p: string[] = [];
  const tipos = new Set((e.trilha ?? []).map((t) => t.tipo as TipoEventoEnvio | string));
  if (tipos.has("PENDENCIA_CORINGA_SEM_DE_PARA"))
    p.push(
      "CORINGA SEM DE/PARA: há coringa no projeto sem material definido. A Mowig vai resolver e avisar aqui.",
    );
  if (!e.import_key || (e.avisos ?? []).includes("SEM_IMPORT_KEY"))
    p.push(
      "Não lemos a identificação do projeto (ImportKey) no XML. A Mowig confere o coringa manualmente.",
    );
  return p;
}

export const ROTULO_POR: Record<string, string> = {
  LOJISTA: "Loja",
  MOWIG: "Mowig",
  SISTEMA: "Sistema",
};
