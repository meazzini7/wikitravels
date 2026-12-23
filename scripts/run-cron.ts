/**
 * Runner per GitHub Actions: esegue uno dei job che prima giravano come
 * Vercel Cron (app/api/cron/*), senza passare da Vercel.
 *
 * Uso: tsx --conditions=react-server scripts/run-cron.ts <article|promo|report|rewrite|diagnosi|prova|nascondi-email>
 * (--conditions=react-server serve perché lib/ importa "server-only").
 *
 * Il repository è pubblico, quindi anche i log della Action lo sono: qui si
 * stampa solo l'esito (titolo e indirizzo di un articolo sono già pubblici),
 * mai i dati del report né valori di variabili d'ambiente.
 *
 * Codice di uscita: 0 = tutto riuscito; 1 = qualcosa non è andato (il job
 * risulta "failed" in Actions e GitHub manda l'email di avviso); 2 = job
 * sconosciuto. Un canale mai configurato non è un fallimento: viene solo
 * segnalato. Un fallimento dei social NON annulla l'articolo, che a quel
 * punto è già online: il job però risulta fallito, così si nota subito (per
 * esempio un token Instagram scaduto) invece di restare un errore nascosto
 * nel testo del log.
 */

import { appendFileSync } from "node:fs";
import { generateArticle, writeArticleContent } from "./generate-article";
import { generatePromoPost } from "./generate-promo-post";
import { sendDailyReportEmail } from "./daily-report";
import { diagnose } from "./diagnose";
import { hidePublicEmails } from "./hide-emails";
import { rewriteNextOldArticle } from "./rewrite-article";
import { getSiteUrl } from "../lib/site-url";

type SocialResult = { ok: boolean; skipped?: boolean; error?: string };
type SocialOutcome = { facebook: SocialResult; instagram: SocialResult };
// failures: guasti veri (il job risulta fallito). notices: cose non configurate,
// segnalate senza far scattare l'allarme: se ogni corsa è rossa per una chiave
// mai inserita, un guasto vero passa inosservato.
type Outcome = { summary: string; failures: string[]; notices?: string[] };

const MAX_ERROR_LENGTH = 300;
const CHANNELS = { facebook: "Facebook", instagram: "Instagram" } as const;

function describeSocial(social: SocialOutcome): { text: string; failures: string[]; notices: string[] } {
  const failures: string[] = [];
  const notices: string[] = [];
  const parts = (Object.keys(CHANNELS) as (keyof typeof CHANNELS)[]).map((channel) => {
    const result = social[channel];
    if (result.ok) return `${CHANNELS[channel]}: ok`;
    const detail = `${CHANNELS[channel]}: ${String(result.error ?? "errore sconosciuto").slice(0, MAX_ERROR_LENGTH)}`;
    (result.skipped ? notices : failures).push(detail);
    return `${CHANNELS[channel]}: ${result.skipped ? "non configurato" : "NO"}`;
  });
  return { text: parts.join(", "), failures, notices };
}

// Dopo la pubblicazione chiede al sito di rigenerare subito home, enciclopedia
// e sitemap (vedi app/api/revalidate/route.ts); altrimenti il nuovo articolo
// comparirebbe negli elenchi solo alla rigenerazione oraria. Non è mai un
// errore del job: se manca il segreto o il sito non risponde, gli elenchi si
// aggiornano comunque entro un'ora.
async function refreshSiteLists(): Promise<string> {
  const secret = process.env.CRON_SECRET;
  if (!secret) return "elenchi del sito: aggiornamento immediato non attivo (manca CRON_SECRET tra i secrets), si aggiornano entro un'ora";
  try {
    const res = await fetch(`${getSiteUrl()}/api/revalidate`, {
      headers: { authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(15_000),
    });
    // La prima visita dopo l'invalidazione avvia la rigenerazione: la facciamo
    // noi, così nessun visitatore trova l'elenco vecchio.
    if (res.ok) await Promise.allSettled(["/", "/enciclopedia"].map((path) => fetch(`${getSiteUrl()}${path}`, { signal: AbortSignal.timeout(15_000) })));
    return res.ok ? "elenchi del sito aggiornati subito" : `elenchi del sito: aggiornamento immediato rifiutato (${res.status}), si aggiornano entro un'ora`;
  } catch {
    return "elenchi del sito: aggiornamento immediato non riuscito, si aggiornano entro un'ora";
  }
}

async function runArticle(): Promise<Outcome> {
  const result = await generateArticle();
  if (!result) return { summary: "Nessuna combinazione di meta e tema ancora da scrivere.", failures: [] };
  const refreshed = await refreshSiteLists();
  const social = describeSocial(result.social);
  return {
    summary: `Articolo pubblicato: "${result.title}" (/enciclopedia/${result.slug}). ${social.text}. ${refreshed[0].toUpperCase()}${refreshed.slice(1)}.`,
    failures: social.failures,
    notices: social.notices,
  };
}

async function runPromo(): Promise<Outcome> {
  const result = await generatePromoPost();
  const social = describeSocial(result.social);
  return { summary: `Post promozionale "${result.angle}". ${social.text}.`, failures: social.failures, notices: social.notices };
}

async function runReport(): Promise<Outcome> {
  const missing = ["RESEND_API_KEY", "ADMIN_REPORT_EMAIL"].filter((name) => !process.env[name]);
  if (missing.length > 0) {
    return { summary: "Report giornaliero non configurato.", failures: [], notices: [`Per ricevere il report aggiungi tra i secrets: ${missing.join(", ")}`] };
  }
  const result = await sendDailyReportEmail();
  return result.sent
    ? { summary: "Report giornaliero inviato.", failures: [] }
    : { summary: "Report giornaliero NON inviato.", failures: ["Resend ha rifiutato l'email: controlla RESEND_API_KEY e RESEND_FROM_EMAIL"] };
}

// Ogni giorno rinnova qualche articolo scritto con le vecchie regole, finché
// non ce ne sono più: prima serviva tenere aperta la pagina /admin/riscrivi.
async function runRewrite(): Promise<Outcome> {
  const limit = Math.max(1, Math.min(10, Number(process.env.REWRITE_LIMIT) || 6));
  const renewed: string[] = [];
  const problems: string[] = [];
  let remaining = 0;
  for (let i = 0; i < limit; i++) {
    const result = await rewriteNextOldArticle();
    remaining = result.remaining;
    if (result.ok && !result.slug) break;
    if (result.ok) renewed.push(`"${result.title}" (/enciclopedia/${result.slug})`);
    else problems.push(`${result.slug}: ${String(result.error).slice(0, MAX_ERROR_LENGTH)}`);
  }
  if (renewed.length === 0 && problems.length === 0) return { summary: "Tutti gli articoli sono già aggiornati.", failures: [] };
  const refreshed = renewed.length > 0 ? ` ${await refreshSiteLists()}.` : "";
  return {
    summary: `Articoli rinnovati: ${renewed.length}. Ancora da rinnovare: ${remaining}.${refreshed}${renewed.map((r) => `\n- ${r}`).join("")}`,
    // Un singolo articolo che non riesce viene ritentato nei giorni dopo: è un
    // guasto solo se non ne è riuscito nemmeno uno.
    failures: renewed.length === 0 ? problems : [],
    notices: renewed.length === 0 ? [] : problems,
  };
}

async function runDiagnosis(): Promise<Outcome> {
  await diagnose();
  return { summary: "Diagnosi completata: i risultati sono nel log qui sotto.", failures: [] };
}

async function runHideEmails(): Promise<Outcome> {
  return { summary: `Email tolte dai profili pubblici: ${await hidePublicEmails()}.`, failures: [] };
}

// Scrive un articolo di prova SENZA pubblicarlo: verifica che il generatore
// funzioni con i servizi veri.
async function runTrial(): Promise<Outcome> {
  const draft = await writeArticleContent({ destName: "Perù", vibeLabel: "tour enogastronomico", insights: null });
  const words = draft.content.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
  const headings = [...draft.content.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)].map((m) => m[1].trim());
  console.log(`Titolo: ${draft.title}\nModello: ${draft.aiModel} | struttura: ${draft.layout} | parole: ${words}\nSezioni:\n- ${headings.join("\n- ")}\nInizio: ${draft.content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 700)}`);
  return { summary: `Prova riuscita, nulla è stato pubblicato (${words} parole, modello ${draft.aiModel}).`, failures: [] };
}

const jobs: Record<string, () => Promise<Outcome>> = {
  article: runArticle,
  promo: runPromo,
  report: runReport,
  rewrite: runRewrite,
  diagnosi: runDiagnosis,
  prova: runTrial,
  "nascondi-email": runHideEmails,
};

// Annotazioni di GitHub Actions: compaiono in evidenza nella pagina della
// corsa. I caratteri speciali vanno protetti, altrimenti spezzano il comando.
function annotate(level: "error" | "warning", message: string) {
  if (!process.env.GITHUB_ACTIONS) return;
  const safe = message.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
  console.log(`::${level}::${safe}`);
}

// Riepilogo mostrato in cima alla pagina della corsa, senza aprire il log.
function writeStepSummary(name: string, outcome: Outcome) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (!file) return;
  const lines = [`### ${outcome.failures.length === 0 ? "✅" : "❌"} ${name}`, "", outcome.summary];
  if (outcome.failures.length > 0) lines.push("", ...outcome.failures.map((f) => `- ❌ ${f}`));
  if (outcome.notices?.length) lines.push("", ...outcome.notices.map((n) => `- ℹ️ ${n}`));
  appendFileSync(file, `${lines.join("\n")}\n`);
}

async function main() {
  const name = process.argv[2];
  const job = jobs[name];
  if (!job) {
    console.error(`Job sconosciuto "${name}". Validi: ${Object.keys(jobs).join(", ")}`);
    process.exit(2);
  }

  const outcome = await job();
  const ok = outcome.failures.length === 0;
  console.log(`${ok ? "✅" : "❌"} [${name}] ${outcome.summary}`);
  for (const notice of outcome.notices ?? []) {
    console.log(`   ℹ️ ${notice}`);
    annotate("warning", `[${name}] ${notice}`);
  }
  for (const failure of outcome.failures) {
    console.error(`   - ${failure}`);
    annotate("error", `[${name}] ${failure}`);
  }
  writeStepSummary(name, outcome);

  // Esce esplicitamente: firebase-admin può lasciare connessioni aperte.
  process.exit(ok ? 0 : 1);
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error("Job fallito:", message);
  annotate("error", `[${process.argv[2]}] Job fallito: ${message.slice(0, MAX_ERROR_LENGTH)}`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### ❌ ${process.argv[2]}\n\nJob fallito: ${message.slice(0, MAX_ERROR_LENGTH)}\n`);
  }
  process.exit(1);
});
