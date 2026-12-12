import { test, expect } from "@playwright/test";

test("la aplicación React se monta y conserva su estructura en móvil y escritorio", async ({ page }, testInfo) => {
  const uncaughtErrors = [];
  page.on("pageerror", error => uncaughtErrors.push(error.message));

  for (const viewport of [
    { width: 390, height: 844, name: "mobile" },
    { width: 1440, height: 900, name: "desktop" }
  ]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator("#root")).toBeVisible();
    await expect(page.locator("#root > *").first()).toBeVisible();
    await expect(page).toHaveTitle(/Refrigeración 360/i);
    await page.screenshot({
      path: testInfo.outputPath(`refrigeracion-360-${viewport.name}.png`),
      fullPage: true
    });
  }

  expect(uncaughtErrors, "La interfaz no debe lanzar excepciones JavaScript no controladas").toEqual([]);
});

test("la página declara viewport móvil", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /width=device-width/);
});
