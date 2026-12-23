import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { askGemini, askGeminiDetailed, extractGeminiText } from "../lib/server/gemini";

const reply = (parts: object[], finishReason = "STOP") => ({ candidates: [{ content: { parts }, finishReason }] });
const realFetch = globalThis.fetch;
let calls: string[] = [];

function mockGemini(byModel: Record<string, { status?: number; body: object }>) {
  globalThis.fetch = (async (url: string) => {
    const model = /models\/([^:]+):/.exec(String(url))![1];
    calls.push(model);
    const { status = 200, body } = byModel[model] ?? { status: 404, body: { error: { message: "model not found" } } };
    return { ok: status < 400, status, json: async () => body };
  }) as unknown as typeof fetch;
}

beforeEach(() => {
  calls = [];
  process.env.GEMINI_API_KEY = "chiave-finta";
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

test("ricompone una risposta divisa in più parti", () => {
  // È il guasto di dicembre 2026: si leggeva solo la prima parte ("<title").
  assert.equal(extractGeminiText(reply([{ text: "<title" }, { text: ">Bali</title>" }, { text: "<p>ciao</p>" }])), "<title>Bali</title><p>ciao</p>");
});

test("ignora le parti di ragionamento", () => {
  assert.equal(extractGeminiText(reply([{ text: "penso...", thought: true }, { text: "risposta" }])), "risposta");
});

test("rifiuta un testo interrotto a metà", () => {
  assert.throws(() => extractGeminiText(reply([{ text: "<h2>Quando" }], "MAX_TOKENS")), /interrotta/);
  assert.throws(() => extractGeminiText(reply([])), /senza testo/);
  assert.throws(() => extractGeminiText({ promptFeedback: { blockReason: "SAFETY" } }), /bloccato/);
});

test("se un modello è stato ritirato passa al successivo", async () => {
  mockGemini({ nuovo: { body: reply([{ text: "ok" }]) } });
  assert.deepEqual(await askGeminiDetailed("x", { models: ["ritirato", "nuovo"], retryOn429: false }), { text: "ok", model: "nuovo" });
  assert.deepEqual(calls, ["ritirato", "nuovo"]);
});

test("se nessun modello risponde lancia l'ultimo errore, senza giri inutili", async () => {
  mockGemini({});
  await assert.rejects(askGemini("x", { models: ["a", "b"] }), /not found/);
  assert.deepEqual(calls, ["a", "b"]);
});
