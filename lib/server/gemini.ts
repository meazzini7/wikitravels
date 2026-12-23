import "server-only";

// ------------------------------------------------------------------
// Modelli
// ------------------------------------------------------------------
// Google ritira o sostituisce i modelli con poco preavviso (il 1° dicembre 2026
// "gemini-2.5-flash" ha iniziato a essere servito da un modello diverso, con
// risposte in un formato che qui non veniva letto per intero). Per questo non
// si dipende mai da un solo nome: ogni uso ha un elenco in ordine di
// preferenza, e se un modello non risponde si passa al successivo. Gli alias
// "-latest" puntano sempre al modello stabile più recente.
export const WRITER_MODELS = ["gemini-flash-latest", "gemini-2.5-flash", "gemini-flash-lite-latest", "gemini-2.5-flash-lite"] as const;
export const LIGHT_MODELS = ["gemini-2.5-flash-lite", "gemini-flash-lite-latest", "gemini-flash-latest"] as const;

const API = "https://generativelanguage.googleapis.com/v1beta";

interface AskGeminiOptions {
  // Le chiamate secondarie (punteggi, meta SEO) degradano comunque a default
  // in caso di errore: aspettare per ritentarle sprecherebbe solo tempo e
  // quota. Il testo principale di un articolo, invece, può aspettare.
  retryOn429?: boolean;
  // Modelli da provare in ordine. Default: quelli leggeri e veloci.
  models?: readonly string[];
  // Interrompe ogni singola chiamata dopo questo tempo e passa al modello
  // successivo (utile nelle route di Vercel, che durano al massimo 60s).
  timeoutMs?: number;
  // Ragionamento breve sui modelli che lo prevedono: per scrivere una guida
  // basta, e senza questo limite i più recenti impiegano minuti.
  quickThinking?: boolean;
}

export interface GeminiResult {
  text: string;
  model: string;
}

type GeminiPart = { text?: string; thought?: boolean };
type GeminiResponse = {
  candidates?: { content?: { parts?: GeminiPart[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  error?: { message?: string };
};

export class GeminiError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly waitSeconds: number | null = null
  ) {
    super(message);
    this.name = "GeminiError";
  }
}

// Ricompone il testo di una risposta. Un modello può spezzarlo in PIÙ parti
// (e aggiungere parti di "ragionamento" da ignorare): leggere solo la prima,
// come si faceva prima, restituiva a volte il solo titolo dell'articolo.
export function extractGeminiText(data: GeminiResponse): string {
  const blockReason = data.promptFeedback?.blockReason;
  if (blockReason) throw new GeminiError(`Contenuto bloccato dai filtri Gemini: ${blockReason}`, false);

  const candidate = data.candidates?.[0];
  const text = (candidate?.content?.parts ?? [])
    .filter((part) => !part.thought)
    .map((part) => part.text ?? "")
    .join("");
  const finish = candidate?.finishReason;

  if (!text.trim()) throw new GeminiError(`Risposta Gemini senza testo (motivo: ${finish ?? "sconosciuto"})`, true);
  // STOP = finita normalmente. Con qualsiasi altro motivo (limite di token,
  // filtri...) il testo è monco e non va usato come se fosse completo.
  if (finish && finish !== "STOP") throw new GeminiError(`Risposta Gemini interrotta (motivo: ${finish})`, true);
  return text;
}

function apiKey(): string {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new GeminiError("GEMINI_API_KEY non impostata", false);
  return key;
}

// I modelli 2.5 non accettano questo parametro.
const supportsThinkingLevel = (model: string) => !model.includes("2.5");

async function callModel(model: string, prompt: string, timeoutMs?: number, quickThinking = false): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${API}/models/${model}:generateContent`, {
      method: "POST",
      // Chiave nell'intestazione e non nell'indirizzo: gli URL finiscono più
      // facilmente nei log.
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey() },
      signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        ...(quickThinking && supportsThinkingLevel(model) ? { generationConfig: { thinkingConfig: { thinkingLevel: "low" } } } : {}),
        safetySettings: ["HARASSMENT", "HATE_SPEECH", "SEXUALLY_EXPLICIT", "DANGEROUS_CONTENT"].map((c) => ({
          category: `HARM_CATEGORY_${c}`,
          threshold: "BLOCK_NONE",
        })),
      }),
    });
  } catch (err) {
    if (err instanceof GeminiError) throw err;
    throw new GeminiError(`Gemini non raggiungibile o troppo lento (${err instanceof Error ? err.name : "errore"})`, true);
  }

  const data = (await res.json().catch(() => ({}))) as GeminiResponse;
  if (!res.ok) {
    const message = data.error?.message ?? `stato ${res.status}`;
    const wait = message.match(/retry in ([\d.]+)s/i);
    throw new GeminiError(`Chiamata Gemini fallita: ${message}`, res.status === 429 || res.status >= 500, wait ? parseFloat(wait[1]) : null);
  }
  return extractGeminiText(data);
}

const sleep = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

// Prova i modelli in ordine; se tutti falliscono per motivi temporanei e
// `retryOn429` è attivo, aspetta e rifà un solo giro.
export async function askGeminiDetailed(
  prompt: string,
  { retryOn429 = true, models = LIGHT_MODELS, timeoutMs, quickThinking }: AskGeminiOptions = {}
): Promise<GeminiResult> {
  let lastError: GeminiError = new GeminiError("Nessun modello Gemini configurato", false);

  for (let round = 0; round < (retryOn429 ? 2 : 1); round++) {
    if (round > 0) await sleep(Math.min(45, (lastError.waitSeconds ?? 12) + 3));
    let anyRetryable = false;
    for (const model of models) {
      try {
        return { text: await callModel(model, prompt, timeoutMs, quickThinking), model };
      } catch (err) {
        lastError = err instanceof GeminiError ? err : new GeminiError(String(err), false);
        anyRetryable ||= lastError.retryable;
        console.warn(`Gemini ${model}: ${lastError.message.slice(0, 200)}`);
      }
    }
    if (!anyRetryable) break;
  }
  throw lastError;
}

export async function askGemini(prompt: string, options?: AskGeminiOptions): Promise<string> {
  return (await askGeminiDetailed(prompt, options)).text;
}

// ------------------------------------------------------------------
// Diagnosi (scripts/diagnose.ts)
// ------------------------------------------------------------------
export async function listTextModels(): Promise<string[]> {
  const res = await fetch(`${API}/models?pageSize=200`, { headers: { "x-goog-api-key": apiKey() } });
  const data = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[]; error?: { message?: string } };
  if (!res.ok) throw new GeminiError(data.error?.message ?? `stato ${res.status}`, false);
  return (data.models ?? [])
    .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
    .map((m) => m.name.replace(/^models\//, ""));
}

export async function probeModel(model: string): Promise<string> {
  const start = Date.now();
  try {
    const text = await callModel(model, "Rispondi solo con la parola: pronto", 30_000);
    return `ok in ${((Date.now() - start) / 1000).toFixed(1)}s ("${text.trim().slice(0, 20)}")`;
  } catch (err) {
    return `NO - ${(err instanceof Error ? err.message : String(err)).replace(/\s+/g, " ").slice(0, 160)}`;
  }
}
