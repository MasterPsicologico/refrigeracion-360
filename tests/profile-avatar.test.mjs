import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const css = await readFile(new URL("../src/style.css", import.meta.url), "utf8");
const app = await readFile(new URL("../src/components/profile/MyProfile.jsx", import.meta.url), "utf8");

test("el avatar del perfil recorta cualquier desbordamiento en un círculo", () => {
  const avatarRule = css.match(/\.profile-avatar\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(avatarRule, /overflow\s*:\s*hidden/);
  assert.match(avatarRule, /border-radius\s*:\s*50%/);
  assert.match(avatarRule, /width\s*:\s*108px/);
  assert.match(avatarRule, /height\s*:\s*108px/);
});

test("la fotografía del perfil ocupa el contenedor sin deformarse", () => {
  const imageRule = css.match(/\.profile-avatar\s+img\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(imageRule, /width\s*:\s*100%/);
  assert.match(imageRule, /height\s*:\s*100%/);
  assert.match(imageRule, /object-fit\s*:\s*cover/);
  assert.match(imageRule, /border-radius\s*:\s*50%/);
});

test("Mi perfil utiliza la fotografía guardada del mismo usuario", () => {
  assert.match(app, /user\.profile_image_updated_at\s*\?\s*<img/);
  assert.match(app, /\/api\/users\/avatar\?v=/);
  assert.match(app, /uploadOwnPhoto\(file\)/);
});
