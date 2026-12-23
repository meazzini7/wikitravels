import "server-only";
import { loadCredential } from "../firebase-admin";

// Durante `next build` SENZA credenziali (CI, anteprime) una pagina vuota è
// l'unica possibile. Se invece le credenziali ci sono e il database non
// risponde, si lascia fallire la build: resta online la versione precedente del
// sito, invece di pubblicarne una vuota.
function isBuildWithoutCredentials(): boolean {
  if (process.env.NEXT_PHASE !== "phase-production-build") return false;
  try {
    return !loadCredential().privateKey;
  } catch {
    return true;
  }
}

// Il client di Firestore, in caso di rete lenta, può restare in attesa per
// minuti: meglio arrendersi e ritentare.
const READ_TIMEOUT_MS = 8_000;

function withTimeout<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Database troppo lento (oltre ${READ_TIMEOUT_MS / 1000}s)`)), READ_TIMEOUT_MS);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

// Lettura per pagine in cache: ritenta una volta e, se il database continua a
// non rispondere, LANCIA l'errore. È voluto: così Next.js tiene online l'ultima
// versione buona della pagina. Restituire un elenco vuoto, come si faceva prima,
// faceva salvare in cache per un'ora una home e un'Enciclopedia senza articoli.
export async function readForCachedPage<T>(label: string, read: () => Promise<T>, whenBuilding: T): Promise<T> {
  if (isBuildWithoutCredentials()) return whenBuilding;
  for (let attempt = 1; ; attempt++) {
    try {
      return await withTimeout(read());
    } catch (err) {
      if (attempt >= 2) {
        console.error(`${label}: lettura fallita, resta online la versione precedente.`, err);
        throw err;
      }
    }
  }
}
