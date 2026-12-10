// J1371 · Smoke de telas: login do lojista descartável (criado por smoke-api.mjs criar), Início, Pedidos, Pedido,
// Cobranças, Coletas e Envios contra o TESTE do Cerne. Capturas em test-results/smoke-portal (fora do git).
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

const est = JSON.parse(readFileSync(join(tmpdir(), "hubm-smoke-portal-j1371.json"), "utf8")) as {
  email: string;
  senha: string;
};

test("smoke de telas do Portal v2 contra o TESTE do Cerne", async ({ page }, info) => {
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(e.message));
  const foto = async (nome: string) =>
    info.attach(nome, { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });

  await page.goto("/portal/entrar");
  await page.getByLabel("E-mail").fill(est.email);
  await page.getByLabel("Senha").fill(est.senha);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/portal\/?$/);
  await expect(page.getByText(/em preparação|sem acesso/i)).toHaveCount(0);
  await foto("01-inicio");

  const menu = page.getByRole("navigation").first();
  await expect(menu.getByRole("link", { name: "Início" })).toBeVisible();

  const ver = page.getByRole("link", { name: "Ver" }).first();
  if (await ver.count()) {
    await ver.click();
    await expect(page).toHaveURL(/\/portal\/pedido\//);
    await foto("02-pedido");
    await page.goBack();
  } else {
    test.info().annotations.push({ type: "aviso", description: "cliente de teste sem pedido no quadro" });
  }

  await page.goto("/portal/cobrancas");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await foto("03-cobrancas");

  await page.goto("/portal/envios");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByTestId("codigo-envio").first()).toBeVisible(); // envio criado pelo smoke-api
  await foto("04-envios");
  await page.getByTestId("codigo-envio").first().locator("xpath=ancestor::*[self::li or self::tr][1]").getByRole("link").first().click();
  await expect(page).toHaveURL(/\/portal\/envio\//);
  await expect(page.getByTestId("codigo-envio-valor")).toHaveText(/^[0-9A-HJKMNP-TV-Z]{9}$/);
  await foto("05-envio-detalhe");

  await page.goto("/portal/usuario");
  await expect(page.getByText(est.email)).toBeVisible();
  await foto("06-usuario");

  expect(erros, `erros de JavaScript: ${erros.join(" | ")}`).toEqual([]);
});
