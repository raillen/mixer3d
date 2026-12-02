import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * F-19 automatizado: axe-core (MPL-2.0, dev-only, exceção D-M10-2) nos estados
 * reais do shell + asserções manuais complementares em tests/e2e. Resultados
 * completos gravados como evidência; zero violações serious/critical é o gate.
 */
const ARTIFACTS_DIRECTORY = join(import.meta.dirname, "artifacts");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function analyze(page: Page, label: string): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  mkdirSync(ARTIFACTS_DIRECTORY, { recursive: true });
  writeFileSync(
    join(ARTIFACTS_DIRECTORY, `axe-${label}.json`),
    JSON.stringify(
      {
        label,
        url: results.url,
        violations: results.violations,
        passes: results.passes.map((rule) => rule.id),
        incomplete: results.incomplete.map((rule) => rule.id),
      },
      null,
      2,
    ),
  );
  const blocking = results.violations.filter(
    (violation) => violation.impact === "serious" || violation.impact === "critical",
  );
  expect(blocking, `axe serious/critical em ${label}`).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(`
    delete window.showSaveFilePicker;
    delete window.showOpenFilePicker;
  `);
});

test("axe: estado inicial, editor com cubo selecionado e dialog aberto", async ({ page }) => {
  await page.goto("/");
  await analyze(page, "initial");

  await page.getByRole("button", { name: "Novo projeto…" }).click();
  await analyze(page, "dialog-open");
  await page.getByLabel("Nome do projeto").fill("Projeto A11y");
  await page.getByRole("button", { name: "Criar projeto" }).click();
  await page.getByRole("button", { name: "Criar cubo" }).click();
  await page.getByRole("button", { name: /Cubo/ }).click();
  await page.waitForTimeout(300);
  await analyze(page, "editor-cube-selected");

  // Diagnóstico visível (rejeição real) também passa no axe.
  await page.getByLabel("Escala X").fill("0");
  await page.getByLabel("Escala X").press("Enter");
  await expect(page.getByRole("status")).toContainText("rejeitada");
  await analyze(page, "editor-diagnostics");
});
