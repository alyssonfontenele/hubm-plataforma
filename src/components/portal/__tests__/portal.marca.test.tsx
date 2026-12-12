// Portal do Parceiro (J1364) — marca só pelo SVG oficial (uma cor, traços lidos do arquivo), nunca o nome digitado no lugar.
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { LogoMowig } from "@/components/portal/Marca";
import { lerSvgOficial } from "@/components/portal/marca/logo";
import logoBruto from "@/components/portal/marca/mowig-logo.svg?raw";

describe("logo oficial", () => {
  it("o arquivo é o SVG oficial: viewBox, uma cor (currentColor) e 6 traços", () => {
    const { viewBox, tracos } = lerSvgOficial(logoBruto);
    expect(viewBox).toBe("10 511 1397 396");
    expect(logoBruto).toContain('fill="currentColor"');
    expect(tracos).toHaveLength(6);
  });
  it("LogoMowig desenha os traços do arquivo, sem texto no lugar do logo", () => {
    const { container } = render(<LogoMowig />);
    const svg = screen.getByRole("img", { name: "Mowig" });
    expect(svg.tagName.toLowerCase()).toBe("svg");
    expect(svg.getAttribute("fill")).toBe("currentColor");
    const ds = [...container.querySelectorAll("path")].map((p) => p.getAttribute("d"));
    expect(ds).toEqual(lerSvgOficial(logoBruto).tracos);
    expect(container.textContent).toBe("");
  });
});
