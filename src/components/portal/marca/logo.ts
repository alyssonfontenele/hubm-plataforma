// Portal do Parceiro (J1364) — leitura do SVG oficial do logo (cópia fiel de `claude/referencia/marca/` do Project).
import logoSvgBruto from "./mowig-logo.svg?raw";

/** viewBox e traços do SVG oficial (só leitura do arquivo; nunca redesenhar). */
export function lerSvgOficial(bruto: string): { viewBox: string; tracos: string[] } {
  const viewBox = /viewBox="([^"]+)"/.exec(bruto)?.[1] ?? "0 0 0 0";
  const tracos = [...bruto.matchAll(/<path\s+d="([^"]+)"/g)].map((m) => m[1]);
  return { viewBox, tracos };
}

export const LOGO_OFICIAL = lerSvgOficial(logoSvgBruto);
