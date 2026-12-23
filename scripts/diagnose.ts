/**
 * Diagnosi in sola lettura dei servizi esterni, lanciabile a mano da GitHub
 * Actions (job "diagnosi"). Non scrive nulla e, dato che i log sono pubblici,
 * stampa solo conteggi ed esiti: mai dati personali, chiavi o testi privati.
 */

import { getAdminDb } from "../lib/firebase-admin";
import { listTextModels, probeModel } from "../lib/server/gemini";
import { getInstagramCredentials } from "../lib/server/instagram-token";
import { isGaConfigured, runGaReport } from "../lib/server/ga-data";

async function section(title: string, run: () => Promise<string[]>) {
  let lines: string[];
  try {
    lines = await run();
  } catch (err) {
    lines = [`❌ ${(err instanceof Error ? err.message : String(err)).slice(0, 200)}`];
  }
  console.log(`\n## ${title}\n${lines.map((l) => `- ${l}`).join("\n")}`);
}

export async function diagnose(): Promise<void> {
  await section("Modelli Gemini disponibili (flash)", async () => (await listTextModels()).filter((m) => m.includes("flash")));

  await section("Prova dei modelli usati dal sito", async () => {
    const lines: string[] = [];
    for (const model of ["gemini-flash-latest", "gemini-2.5-flash", "gemini-flash-lite-latest", "gemini-2.5-flash-lite"]) {
      lines.push(`${model}: ${await probeModel(model)}`);
    }
    return lines;
  });

  await section("Articoli", async () => {
    const snap = await getAdminDb().collection("articles").select("status", "layout", "rewriteAttempts", "rewrittenAt", "destination", "vibe").get();
    const docs = snap.docs.map((d) => d.data());
    const published = docs.filter((d) => d.status === "published");
    return [
      `pubblicati: ${published.length}`,
      `con la nuova struttura: ${published.filter((d) => d.layout).length} (di cui rinnovati: ${published.filter((d) => d.rewrittenAt).length})`,
      `da rinnovare: ${published.filter((d) => !d.layout).length} (con tentativi falliti: ${published.filter((d) => !d.layout && d.rewriteAttempts).length})`,
      `destinazioni diverse: ${new Set(published.map((d) => d.destination)).size}`,
    ];
  });

  await section("Utenti", async () => {
    const snap = await getAdminDb().collection("users").select("email").get();
    return [`profili: ${snap.size}`, `con l'email nel profilo pubblico: ${snap.docs.filter((d) => d.data().email).length}`];
  });

  await section("Instagram", async () => {
    const creds = await getInstagramCredentials({ refresh: false });
    if (!creds) return ["non collegato"];
    return [`collegato (${creds.source})`, creds.expiresAt ? `valido fino al ${new Date(creds.expiresAt).toISOString().slice(0, 10)}` : "scadenza sconosciuta"];
  });

  await section("Google Analytics", async () => {
    if (!isGaConfigured()) return ["GA4_PROPERTY_ID non impostata"];
    await runGaReport({ dateRanges: [{ startDate: "7daysAgo", endDate: "today" }], metrics: [{ name: "activeUsers" }] });
    return ["accesso ok"];
  });

  await section("Configurazione", async () =>
    ["FACEBOOK_PAGE_ID", "FACEBOOK_PAGE_ACCESS_TOKEN", "RESEND_API_KEY", "ADMIN_REPORT_EMAIL", "CRON_SECRET", "UNSPLASH_ACCESS_KEY"].map(
      (name) => `${name}: ${process.env[name] ? "presente" : "manca"}`
    )
  );
}
