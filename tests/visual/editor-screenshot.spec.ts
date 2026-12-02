import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { countDistinctColors, decodePng, getPixel } from "./png-pixels.ts";

/**
 * Captura visual REAL (F-18): screenshots do bundle de produção em Chromium
 * headless (SwiftShader). Artefatos commitados como evidência; asserções de
 * pixels sobre o PNG decodificado, não sobre Promessas de render.
 */
const ARTIFACTS_DIRECTORY = join(import.meta.dirname, "artifacts");

test("captura real: editor com cubo renderizado e transformado", async ({ page }) => {
  await page.addInitScript(`
    delete window.showSaveFilePicker;
    delete window.showOpenFilePicker;
  `);
  await page.goto("/");
  await page.getByRole("button", { name: "Novo projeto…" }).click();
  await page.getByLabel("Nome do projeto").fill("Projeto Visual");
  await page.getByRole("button", { name: "Criar projeto" }).click();
  await page.getByRole("button", { name: "Criar cubo" }).click();
  await page.getByRole("button", { name: /Cubo/ }).click();
  await page.waitForTimeout(400);

  mkdirSync(ARTIFACTS_DIRECTORY, { recursive: true });
  const canvasShot = await page.locator("canvas").screenshot();
  writeFileSync(join(ARTIFACTS_DIRECTORY, "mix010-cube.png"), canvasShot);
  const image = decodePng(canvasShot);

  // Cubo real: centro com múltiplas cores; canto superior esquerdo é fundo da cena.
  expect(countDistinctColors(image, 48)).toBeGreaterThan(2);
  const corner = getPixel(image, 2, 2);
  const center = getPixel(image, Math.floor(image.width / 2), Math.floor(image.height / 2));
  expect(center.join(",")).not.toBe(corner.join(","));

  await page.getByLabel("Translação X").fill("2");
  await page.getByLabel("Translação X").press("Enter");
  await page.waitForTimeout(400);
  const movedShot = await page.locator("canvas").screenshot();
  writeFileSync(join(ARTIFACTS_DIRECTORY, "mix010-cube-translated.png"), movedShot);
  expect(movedShot.equals(canvasShot)).toBe(false);

  const fullPage = await page.screenshot({ fullPage: true });
  writeFileSync(join(ARTIFACTS_DIRECTORY, "mix010-editor-full.png"), fullPage);
  expect(fullPage.length).toBeGreaterThan(10_000);
});
