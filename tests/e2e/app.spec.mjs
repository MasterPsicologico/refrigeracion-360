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

test("el acceso administrativo abre el formulario y aplica validación de campos", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: /Iniciar sesión/i }).click();
  await expect(page.getByRole("heading", { name: "Acceso administrativo" })).toBeVisible();

  const username = page.getByLabel("Nombre de usuario");
  const password = page.getByLabel("Contraseña");
  await expect(username).toBeVisible();
  await expect(password).toBeVisible();
  await expect(password).toHaveAttribute("minlength", "10");

  await username.fill("prueba-ci");
  await page.getByRole("button", { name: "Ingresar" }).click();
  const passwordValidity = await password.evaluate(element => element.validity.valueMissing);
  expect(passwordValidity, "El navegador debe impedir el envío si falta la contraseña").toBe(true);
});
