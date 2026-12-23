import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// Con due copie di @firebase/app l'accesso smette di funzionare ("Component auth
// has not been registered yet") senza che la build segnali nulla. Succede
// aggiornando solo uno tra `firebase` e `firebase-admin`.
test("una sola copia dei pacchetti interni di Firebase", () => {
  const lock = JSON.parse(readFileSync("package-lock.json", "utf8")) as { packages: Record<string, unknown> };
  for (const name of ["@firebase/app", "@firebase/component"]) {
    const copies = Object.keys(lock.packages).filter((path) => path.endsWith(`node_modules/${name}`));
    assert.deepEqual(copies, [`node_modules/${name}`]);
  }
});
