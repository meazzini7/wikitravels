/**
 * Genera 1 articolo enciclopedia al giorno.
 * Porting/miglioramento dello script PHP originale:
 * - Rotazione a "tier" (mete popolari -> nicchia) per coprire più keyword nel tempo
 * - Salva su Firestore invece che MySQL
 * - Immagini caricate su Firebase Storage invece che su disco locale
 * - Aggiunge meta title/description SEO generati dall'AI
 *
 * Uso: eseguito da GitHub Actions (.github/workflows/cron.yml, tramite
 * scripts/run-cron.ts), oppure manualmente con `npm run generate:article`.
 * La route app/api/cron/generate-article resta solo per un avvio manuale.
 */

import { getAdminDb } from "../lib/firebase-admin";
import { INTEREST_KEYS } from "../lib/interests";
import { askGemini, askGeminiDetailed, WRITER_MODELS } from "../lib/server/gemini";
import { checkArticleQuality, findStyleProblem, findTitleProblem, MAX_TITLE_LENGTH, pickLayout } from "../lib/article-layouts";
import { themePhrase } from "../lib/article-themes";
import { fetchAndUploadImage } from "../lib/server/fetch-and-upload-image";
import { sendNotificationEmailByUid } from "../lib/server/notification-email";
import { postToFacebookPage, postToInstagram } from "../lib/server/social-post";
import { getSiteUrl } from "../lib/site-url";
import { withUtm } from "../lib/utm";
import {
  getLearningInsights,
  pickExamples,
  pickWeighted,
  shouldExplore,
  weightFor,
  type ArticleStat,
  type Insights,
} from "../lib/server/performance-insights";
import { destinationMatchKeys } from "../lib/dream-destinations";
import type { UserProfile } from "../lib/types";

// Rimuove un eventuale blocco di codice markdown (```html o ```json) che
// avvolge l'intera risposta. Ancorato solo a inizio/fine dell'intera
// stringa (niente flag "m"): con ^/$ multiline stripperebbe qualsiasi riga
// che inizia/finisce con ```, cancellando di fatto interi paragrafi se il
// contenuto generato contenesse ``` internamente.
function stripCodeFence(text: string): string {
  return text
    .trim()
    .replace(/^```(?:html|json)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
}

// ------------------------------------------------------------------
// 1. DESTINAZIONI con "tier" — tier 1 = mete più cercate, si esauriscono
//    prima; poi si passa a tier 2, poi tier 3 (nicchia). Copre più
//    long-tail keyword nel tempo invece di ripetere sempre le stesse mete.
// ------------------------------------------------------------------
type Dest = { name: string; keyword: string; tier: 1 | 2 | 3 };

const DESTINATIONS: Dest[] = [
  // Tier 1: mete di altissima notorietà, le prime a esaurirsi nel ciclo.
  { name: "Roma", keyword: "Rome Italy colosseum", tier: 1 },
  { name: "Parigi", keyword: "Paris France Eiffel Tower", tier: 1 },
  { name: "Bali", keyword: "Bali Indonesia temple rice", tier: 1 },
  { name: "Tokyo", keyword: "Tokyo Japan cityscape", tier: 1 },
  { name: "New York", keyword: "New York City skyline", tier: 1 },
  { name: "Barcellona", keyword: "Barcelona Spain Sagrada Familia", tier: 1 },
  { name: "Londra", keyword: "London Big Ben Thames", tier: 1 },
  { name: "Amsterdam", keyword: "Amsterdam canals bicycles", tier: 1 },
  { name: "Venezia", keyword: "Venice Italy canals gondola", tier: 1 },
  { name: "Firenze", keyword: "Florence Italy Duomo renaissance", tier: 1 },
  { name: "Lisbona", keyword: "Lisbon Portugal tram tiles", tier: 1 },
  { name: "Santorini", keyword: "Santorini Greece white houses sunset", tier: 1 },
  { name: "Istanbul", keyword: "Istanbul Turkey mosque Bosphorus", tier: 1 },
  { name: "Dubai", keyword: "Dubai skyline desert luxury", tier: 1 },
  { name: "Bangkok", keyword: "Bangkok Thailand temple street food", tier: 1 },
  { name: "Singapore", keyword: "Singapore skyline gardens", tier: 1 },
  { name: "Sydney", keyword: "Sydney Australia opera house harbour", tier: 1 },
  { name: "Los Angeles", keyword: "Los Angeles California beach skyline", tier: 1 },
  { name: "Rio de Janeiro", keyword: "Rio de Janeiro Brazil beach mountain", tier: 1 },
  { name: "Cancún", keyword: "Cancun Mexico beach turquoise", tier: 1 },
  { name: "Costiera Amalfitana", keyword: "Amalfi Coast Italy cliffs colorful", tier: 1 },
  { name: "Dublino", keyword: "Dublin Ireland pub green", tier: 1 },

  // Tier 2: mete molto conosciute, buona domanda di ricerca ma meno affollate del tier 1.
  { name: "Praga", keyword: "Prague Czech Republic castle", tier: 2 },
  { name: "Islanda", keyword: "Iceland landscape northern lights", tier: 2 },
  { name: "Sicilia", keyword: "Sicily Italy landscape", tier: 2 },
  { name: "Marrakech", keyword: "Marrakech Morocco medina", tier: 2 },
  { name: "Vietnam", keyword: "Vietnam landscape Ha Long Bay", tier: 2 },
  { name: "Perù", keyword: "Peru Machu Picchu mountains", tier: 2 },
  { name: "Budapest", keyword: "Budapest Hungary parliament Danube", tier: 2 },
  { name: "Vienna", keyword: "Vienna Austria palace classical", tier: 2 },
  { name: "Cracovia", keyword: "Krakow Poland old town square", tier: 2 },
  { name: "Copenaghen", keyword: "Copenhagen Denmark colorful harbour", tier: 2 },
  { name: "Stoccolma", keyword: "Stockholm Sweden old town archipelago", tier: 2 },
  { name: "Edimburgo", keyword: "Edinburgh Scotland castle highlands", tier: 2 },
  { name: "Berlino", keyword: "Berlin Germany wall history", tier: 2 },
  { name: "Malta", keyword: "Malta island fortress sea", tier: 2 },
  { name: "Petra e Giordania", keyword: "Petra Jordan ancient ruins desert", tier: 2 },
  { name: "Egitto", keyword: "Egypt pyramids Cairo desert", tier: 2 },
  { name: "Cape Town", keyword: "Cape Town South Africa table mountain", tier: 2 },
  { name: "Costa Rica", keyword: "Costa Rica rainforest wildlife", tier: 2 },
  { name: "Nuova Zelanda", keyword: "New Zealand mountains landscape", tier: 2 },
  { name: "Kyoto", keyword: "Kyoto Japan temple autumn", tier: 2 },
  { name: "Rajasthan", keyword: "Rajasthan India palace colorful", tier: 2 },

  // Tier 3: mete di nicchia, coprono keyword di coda lunga con meno concorrenza.
  { name: "Isole Faroe", keyword: "Faroe Islands dramatic cliffs", tier: 3 },
  { name: "Madagascar", keyword: "Madagascar nature wildlife", tier: 3 },
  { name: "Transilvania", keyword: "Transylvania Romania castle", tier: 3 },
  { name: "Lofoten", keyword: "Lofoten Norway fjord", tier: 3 },
  { name: "Georgia", keyword: "Tbilisi Georgia old town mountains", tier: 3 },
  { name: "Uzbekistan", keyword: "Samarkand Uzbekistan silk road architecture", tier: 3 },
  { name: "Bhutan", keyword: "Bhutan Himalaya monastery", tier: 3 },
  { name: "Groenlandia", keyword: "Greenland ice glacier arctic", tier: 3 },
  { name: "Namibia", keyword: "Namibia desert dunes wildlife", tier: 3 },
  { name: "Sri Lanka", keyword: "Sri Lanka tea plantation beach", tier: 3 },
  { name: "Azzorre", keyword: "Azores Portugal volcanic islands", tier: 3 },
  { name: "Patagonia", keyword: "Patagonia mountains glacier trekking", tier: 3 },
  { name: "Mongolia", keyword: "Mongolia steppe yurt nomad", tier: 3 },
  { name: "Slovenia", keyword: "Slovenia lake Bled mountains", tier: 3 },
  { name: "Albania", keyword: "Albania coast mountains", tier: 3 },
  { name: "Mostar", keyword: "Mostar Bosnia bridge old town", tier: 3 },
  { name: "Laos", keyword: "Laos temple river jungle", tier: 3 },
  { name: "Palawan", keyword: "Palawan Philippines lagoon islands", tier: 3 },
  { name: "Kirghizistan", keyword: "Kyrgyzstan mountains nomad yurt", tier: 3 },
];

// imageHint: parole chiave IN INGLESE aggiunte alla ricerca della copertina
// su Unsplash, per evitare foto scollegate dal tema (es. un cucciolo di
// lemure su un articolo di "trekking estremo"): la destinazione da sola
// non basta a garantire coerenza con il tipo di viaggio.
type Vibe = { label: string; imageHint: string };

const VIBES: Vibe[] = [
  { label: "guida segreta", imageHint: "hidden gem secret spot" },
  { label: "viaggio low cost", imageHint: "budget backpacker travel" },
  { label: "itinerario di lusso", imageHint: "luxury travel resort" },
  { label: "nomadi digitali", imageHint: "digital nomad laptop cafe" },
  { label: "per famiglie", imageHint: "family travel kids" },
  { label: "avventura on the road", imageHint: "road trip adventure car" },
  { label: "fuga romantica", imageHint: "romantic couple travel" },
  { label: "viaggio in solitaria", imageHint: "solo traveler" },
  { label: "tour enogastronomico", imageHint: "food wine tasting" },
  { label: "trekking estremo", imageHint: "extreme trekking mountain hiking" },
  { label: "viaggio zaino in spalla", imageHint: "backpacking hiking trail" },
  { label: "luna di miele", imageHint: "honeymoon couple sunset" },
  { label: "ecoturismo", imageHint: "ecotourism nature conservation" },
  { label: "weekend lungo", imageHint: "city weekend getaway" },
  { label: "viaggio spirituale", imageHint: "spiritual temple meditation" },
];

// Mete dove ha senso un viaggio di trekking: per le altre (quasi tutte città) il
// tema viene escluso, per non produrre guide insensate come "trekking estremo a
// New York".
const TREKKING_DESTINATIONS = new Set([
  "Bali", "Costiera Amalfitana", "Islanda", "Sicilia", "Vietnam", "Perù", "Petra e Giordania", "Cape Town", "Costa Rica", "Nuova Zelanda",
  "Isole Faroe", "Madagascar", "Transilvania", "Lofoten", "Georgia", "Bhutan", "Groenlandia", "Namibia", "Sri Lanka", "Azzorre", "Patagonia",
  "Mongolia", "Slovenia", "Albania", "Laos", "Kirghizistan",
]);

export function isSensibleCombination(destName: string, vibeLabel: string): boolean {
  return vibeLabel !== "trekking estremo" || TREKKING_DESTINATIONS.has(destName);
}

export function articleSlug(destName: string, vibeLabel: string): string {
  return `${destName}: ${vibeLabel}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

// ------------------------------------------------------------------
// 2. Sceglie meta e tema del prossimo articolo tra le combinazioni non ancora
//    pubblicate (e sensate). Prima le mete mai trattate, dalla fascia 1 alla 3;
//    quando sono tutte coperte, quelle con meno guide. Con dati di traffico
//    sufficienti (vedi performance-insights) fascia e tema sono pesati su ciò
//    che rende, lasciando sempre una quota di scelte libere.
// ------------------------------------------------------------------
async function pickNextArticle(insights: Insights | null): Promise<{ dest: Dest; vibe: Vibe; slug: string } | null> {
  const snap = await getAdminDb().collection("articles").select("destination").get();
  const usedSlugs = new Set(snap.docs.map((d) => d.id));
  const guidesPerDest = new Map<string, number>();
  for (const d of snap.docs) guidesPerDest.set(d.data().destination, (guidesPerDest.get(d.data().destination) ?? 0) + 1);

  const freeVibes = (dest: Dest) =>
    VIBES.filter((v) => isSensibleCombination(dest.name, v.label) && !usedSlugs.has(articleSlug(dest.name, v.label)));
  const available = DESTINATIONS.filter((d) => freeVibes(d).length > 0);
  if (available.length === 0) return null;

  const fewest = Math.min(...available.map((d) => guidesPerDest.get(d.name) ?? 0));
  const leastCovered = available.filter((d) => (guidesPerDest.get(d.name) ?? 0) === fewest);
  const tiers = ([1, 2, 3] as const)
    .map((tier) => ({ tier, candidates: leastCovered.filter((d) => d.tier === tier) }))
    .filter((t) => t.candidates.length > 0);

  const chosen = insights && !shouldExplore() ? pickWeighted(tiers, (t) => weightFor(insights.byTier, String(t.tier))) : tiers[0];
  const dest = chosen.candidates[Math.floor(Math.random() * chosen.candidates.length)];
  const vibe = pickVibe(insights, freeVibes(dest));
  return { dest, vibe, slug: articleSlug(dest.name, vibe.label) };
}

// Il tema (tipo di viaggio) con cui scrivere: pesato sui risultati quando
// i dati bastano, altrimenti uniforme come prima.
function pickVibe(insights: Insights | null, options: Vibe[]): Vibe {
  if (!insights || shouldExplore()) return options[Math.floor(Math.random() * options.length)];
  return pickWeighted(options, (v) => weightFor(insights.byVibe, v.label));
}

// Blocco per il prompt: gli articoli che i lettori hanno premiato di più e
// quelli meno, perché il modello capisca il livello da raggiungere senza
// copiarli. Vuoto quando non ci sono ancora dati sufficienti.
function buildLearningBlock(insights: Insights | null): string {
  if (!insights) return "";
  const { best, weakest } = pickExamples(insights);
  if (best.length === 0) return "";
  const line = (a: ArticleStat) => `- "${a.title}" (${a.destination}, tema: ${a.vibe})`;
  let block = `APPRENDIMENTO DAI LETTORI (riservato, non citarlo mai nell'articolo): questi sono gli articoli che i lettori del nostro sito hanno premiato di più finora, per visite e tempo di lettura:\n${best.map(line).join("\n")}\nNon copiarli: capisci cosa li rende efficaci (concretezza dei dettagli, tono, forza del titolo, struttura) e raggiungi almeno quel livello.`;
  if (weakest.length > 0) {
    block += `\nQuesti invece hanno funzionato meno:\n${weakest.map(line).join("\n")}\nEvita gli stessi difetti probabili: genericità, titoli poco incisivi, dettagli vaghi.`;
  }
  return `\n\n${block}`;
}

// ------------------------------------------------------------------
// 3. Genera punteggi interesse + meta SEO in UNA sola chiamata Gemini
//    (erano due chiamate separate: unite per consumare meno quota sul
//    piano gratuito). Sono metadati secondari rispetto al contenuto
//    principale: un fallimento qui degrada a valori di default invece di
//    far fallire l'intera generazione.
// ------------------------------------------------------------------
export async function generateMetadata(title: string, dest: string, vibe: string, articleExcerpt: string) {
  const prompt = `Sei un esperto di viaggi, SEO e social media. Per il viaggio "${title}" (destinazione: ${dest}, tipo: ${vibe}):
1. Assegna un punteggio da 0 a 10 per ciascuno di questi interessi: ${INTEREST_KEYS.join(", ")}.
2. Scrivi un meta title SEO accattivante, MAX 60 caratteri.
3. Scrivi una meta description SEO persuasiva, MAX 155 caratteri.
4. Scrivi una didascalia BREVE per un post Facebook che invogli a leggere l'articolo su ${dest}: massimo 4-5 frasi brevi, MA formattata per essere leggera da leggere a colpo d'occhio, non un blocco compatto: ogni frase o mini-pensiero va A CAPO con una riga vuota prima del successivo, con qualche emoji pertinente sparsa nel testo (non solo una alla fine) per dare respiro visivo, tono caldo ed entusiasta da vero appassionato di viaggi (non da ufficio marketing), SENZA hashtag e SENZA link (il link viene aggiunto separatamente dal codice, e su Facebook funziona quindi non serve invogliare a cercarlo).
5. Scrivi ANCHE una didascalia LUNGA per Instagram (dove i link non sono cliccabili, quindi deve dare valore già di suo): circa 1200-1600 caratteri, che racconti in modo coinvolgente una parte sostanziosa e concreta del contenuto dell'articolo qui sotto (aneddoti, luoghi, dettagli veri — non solo l'introduzione generica), come un piccolo racconto autonomo. FORMATO (fondamentale, è più importante del contenuto stesso): scrivila come i migliori post di viaggio su Instagram, MAI un blocco di testo fitto. Paragrafi cortissimi, 1-3 frasi ciascuno, separati SEMPRE da una riga vuota. Usa spesso le emoji come piccoli punti di riferimento visivo, per esempio a inizio riga quando introduci un luogo, un'esperienza o un dettaglio (es. "📍 Un luogo:", "🍝 Un sapore:"), non solo 1-2 emoji buttate lì. Deve leggersi comodamente scorrendo veloce col pollice, con lo sguardo che si riposa tra un pensiero e l'altro. SENZA hashtag, SENZA menzionare link o "link in bio" (li aggiunge il codice).
6. Scrivi una lista di 15-20 hashtag pertinenti per Instagram, mescolando hashtag di nicchia (specifici sulla destinazione "${dest}" e sul tema "${vibe}") e hashtag ampi/popolari sul viaggio, per massimizzare la visibilità. Formato: stringa unica con gli hashtag separati da spazio, ciascuno che inizia per # e senza spazi interni.

IMPORTANTE per il formato dei punti 4 e 5: gli a capo e le righe vuote vanno scritti come normali "\n" dentro le stringhe del JSON (JSON valido correttamente escapato), non descritti a parole.

Ecco un estratto del contenuto dell'articolo da cui attingere per i punti 5 e 6:
"""
${articleExcerpt}
"""

Rispondi SOLO con un oggetto JSON puro, senza markdown, con ESATTAMENTE questa struttura:
{"scores": {${INTEREST_KEYS.map((k) => `"${k}": 0`).join(", ")}}, "seo": {"metaTitle": "...", "metaDescription": "..."}, "socialCaption": "...", "instagramCaption": "...", "instagramHashtags": "..."}`;

  const fallback = {
    scores: Object.fromEntries(INTEREST_KEYS.map((k) => [k, 5])),
    seo: { metaTitle: title.slice(0, 60), metaDescription: title.slice(0, 155) },
    socialCaption: `Nuovo articolo su ${dest}! 🌍 Scoprilo sull'Enciclopedia di WikiTravels.`,
    instagramCaption: `Nuovo articolo su ${dest}! 🌍 Scoprilo sull'Enciclopedia di WikiTravels.`,
    instagramHashtags: "#viaggi #travel #wikitravels #viaggiare #turismo #vacanze #wanderlust #travelgram #instatravel #viaggiareitaliani",
  };

  try {
    const raw = await askGemini(prompt, { retryOn429: false });
    const parsed = JSON.parse(stripCodeFence(raw));
    const scores: Record<string, number> = {};
    for (const k of INTEREST_KEYS) {
      scores[k] = Math.min(10, Math.max(0, Number(parsed?.scores?.[k] ?? 5)));
    }
    return {
      scores,
      seo: {
        metaTitle: parsed?.seo?.metaTitle ?? fallback.seo.metaTitle,
        metaDescription: parsed?.seo?.metaDescription ?? fallback.seo.metaDescription,
      },
      socialCaption:
        typeof parsed?.socialCaption === "string" && parsed.socialCaption.trim()
          ? parsed.socialCaption.trim()
          : fallback.socialCaption,
      instagramCaption:
        typeof parsed?.instagramCaption === "string" && parsed.instagramCaption.trim()
          ? parsed.instagramCaption.trim()
          : fallback.instagramCaption,
      instagramHashtags:
        typeof parsed?.instagramHashtags === "string" && parsed.instagramHashtags.trim()
          ? parsed.instagramHashtags.trim()
          : fallback.instagramHashtags,
    };
  } catch (err) {
    console.error("Impossibile generare punteggi/meta SEO/didascalie social, uso i default:", err);
    return fallback;
  }
}

// ------------------------------------------------------------------
// 4. Avvisa chi ha salvato questa destinazione tra le proprie mete dei
//    sogni (lato Admin SDK, non passa dalle regole Firestore lato client).
//    Un fallimento qui non deve mai far fallire la pubblicazione dell'articolo.
// ------------------------------------------------------------------
async function notifyDreamDestinationMatches(destinationName: string, article: { slug: string; title: string }) {
  const key = destinationMatchKeys(destinationName)[0];
  if (!key) return;
  try {
    const snap = await getAdminDb().collection("users").where("dreamDestinationKeys", "array-contains", key).get();
    await Promise.all(
      snap.docs.map(async (d) => {
        const target = d.data() as UserProfile;
        const matched = target.dreamDestinations?.find((dream) =>
          destinationMatchKeys(dream.name, dream.countryCode).includes(key)
        );
        const matchedName = matched?.name ?? destinationName;
        await getAdminDb().collection("users").doc(d.id).collection("notifications").add({
          type: "dream_article",
          fromUid: null,
          fromDisplayName: null,
          fromPhotoURL: null,
          tripId: null,
          tripTitle: null,
          articleSlug: article.slug,
          articleTitle: article.title,
          destinationName: matchedName,
          createdAt: Date.now(),
          read: false,
        });
        await sendNotificationEmailByUid(d.id, {
          type: "dream_article",
          fromUid: null,
          articleSlug: article.slug,
          articleTitle: article.title,
          destinationName: matchedName,
          tripId: null,
          tripTitle: null,
        });
      })
    );
  } catch (err) {
    console.error("Impossibile notificare le mete dei sogni per l'articolo:", err);
  }
}

// Su GitHub Actions c'è tempo per ritentare con calma; nelle route di Vercel
// (che durano al massimo 60s, es. /admin/riscrivi) si fa un solo tentativo.
const ON_VERCEL = Boolean(process.env.VERCEL);
const MAX_ATTEMPTS = ON_VERCEL ? 1 : 4;
const MODEL_TIMEOUT_MS = ON_VERCEL ? 28_000 : 150_000;
const MODELS = ON_VERCEL ? WRITER_MODELS.slice(2) : WRITER_MODELS;

// Aggiunto dal codice (non dall'AI) in fondo a ogni articolo, così c'è sempre.
const ARTICLE_FOOTER_HTML = `<p><em>⚠️ Prezzi, orari e periodi sono indicativi e possono cambiare. Per documenti, requisiti d'ingresso e sicurezza del Paese consulta sempre il sito ufficiale <a href="https://www.viaggiaresicuri.it" target="_blank" rel="noopener noreferrer">Viaggiare Sicuri</a> del Ministero degli Esteri e le fonti ufficiali dei luoghi da visitare. Se trovi un errore in questa guida, scrivici dalla pagina Contatti.</em></p>`;

type Draft = { title: string; content: string; layout: string; aiModel: string };

// Un singolo tentativo: lancia un errore se il testo non è pubblicabile.
async function draftArticle(destName: string, vibeLabel: string, insights: Insights | null): Promise<Draft> {
  const layout = pickLayout();

  const masterPrompt = `Agisci come il caporedattore di una rivista di viaggi seria, affiancato da uno specialista SEO. Scrivi una guida enciclopedica approfondita, utile e ben scritta su ${destName} per ${themePhrase(vibeLabel)}. Lunghezza: almeno 1400 parole di testo.

TITOLO: deve far capire subito a chi cerca su Google di che destinazione e di che tipo di viaggio si parla, e perché vale la pena leggere. Regole: contiene il nome "${destName}"; massimo ${MAX_TITLE_LENGTH} caratteri; maiuscola solo a inizio frase e nei nomi propri (MAI Le Maiuscole In Ogni Parola); NON iniziare con "${destName}:" seguito da una frase; niente metafore vaghe ("sinfonia di", "sussurri", "l'anima di", "tra X e Y"); meglio una promessa concreta, una domanda reale o un dettaglio specifico. Esempi di tono (da non copiare): "Tre giorni a Lisbona spendendo poco: cosa vedere e dove risparmiare", "Quanto costa davvero una settimana in Islanda?", "In Slovenia con i bambini: laghi, grotte e castelli a misura di famiglia". Scrivilo racchiuso ESATTAMENTE così, come primissima riga di output: <title>Il tuo titolo qui</title>

VERIDICITÀ E VOCE (fondamentale, più importante dello stile): scrivi come una redazione che ha fatto ricerca su fonti, NON come qualcuno che è stato sul posto. Mai la prima persona singolare, mai "ci sono stato", "ho provato", "durante il mio viaggio", aneddoti personali o testimonianze inventate: usa la seconda persona ("potrai", "ti conviene") o un tono impersonale. Cita SOLO luoghi, quartieri, piatti, eventi e festival realmente esistenti e noti. Se non sei sicuro di un nome, di un orario, di un prezzo o di un requisito, NON inventarlo: resta generale o dai un intervallo con "circa". Non inventare mai nomi di ristoranti, hotel, guide, compagnie o locali. Preferisci fatti verificabili (storia, geografia, clima, cucina tradizionale, periodi dei festival) a descrizioni vaghe.

STILE: lessico ricco e preciso, frasi di lunghezza varia (alterna brevi e incisive a più ampie, non ripetere la stessa struttura per più di due paragrafi di fila), immagini concrete (luce, suoni, profumi, sapori) ma sempre ancorate a fatti. Evita frasi fatte e aggettivi vuoti ("bellissimo", "imperdibile", "meraviglioso"), sostituendoli con dettagli specifici e verificabili. Evita i tic da testo generato: non aprire MAI con "Immagina", "Immaginate", "Chiudi gli occhi" o una scena all'alba (parti da un fatto), non chiudere le sezioni con frasi motivazionali generiche, non usare più di una volta formule tipo "sia che tu stia cercando X, sia che tu preferisca Y".

PUBBLICO: il pezzo deve parlare a lettori diversi (coppie, famiglie con bambini, chi viaggia da solo, chi cerca lusso, chi ha un budget ridotto, chi cerca adrenalina o relax) intrecciando naturalmente gli spunti senza sezioni separate. Chi legge parte dall'Italia: tienilo presente nei consigli pratici.${buildLearningBlock(insights)}

Scrivi in italiano, paragrafi scorrevoli ma sostanziosi, senza ripetizioni.

Dopo il tag <title>, restituisci SOLO HTML puro (nessun markdown, nessun blocco \`\`\`), seguendo ESATTAMENTE questa struttura, in questo ordine. Nei titoli di sezione metti l'articolo davanti al nome della destinazione quando in italiano serve ("scegliere il Perù", "che raccontano la Slovenia"). Le indicazioni tra parentesi o in corsivo descrivono cosa scrivere e NON vanno riportate nel testo:

${layout.skeleton(destName, vibeLabel)}`;

  const { text, model } = await askGeminiDetailed(masterPrompt, {
    models: MODELS,
    timeoutMs: MODEL_TIMEOUT_MS,
    retryOn429: !ON_VERCEL,
    quickThinking: true,
  });
  const raw = stripCodeFence(text);
  const title = (raw.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ").trim();
  const content = raw.replace(/<title>[\s\S]*?<\/title>\s*/i, "").trim();

  const problem = checkArticleQuality(content);
  if (problem) throw new Error(`testo scartato (${layout.key}, ${model}): ${problem}`);
  return { title, content, layout: layout.key, aiModel: model };
}

// Il titolo decide se l'articolo verrà trovato e aperto: se quello proposto non
// rispetta le regole se ne chiedono altri, senza riscrivere tutto l'articolo.
async function ensureGoodTitle(title: string, destName: string, vibeLabel: string, content: string): Promise<string> {
  if (title && !findTitleProblem(title, destName)) return title;

  const excerpt = content.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 1500);
  try {
    const raw = await askGemini(
      `Proponi 6 titoli in italiano per una guida di viaggio su ${destName} per ${themePhrase(vibeLabel)}. Regole tassative per ognuno: contiene il nome "${destName}"; tra 30 e ${MAX_TITLE_LENGTH} caratteri; maiuscola solo a inizio frase e nei nomi propri; NON inizia con "${destName}:"; concreto e chiaro per chi cerca su Google, niente metafore vaghe. Usa costruzioni diverse tra loro. Rispondi SOLO con i 6 titoli, uno per riga, senza numeri né virgolette.\n\nInizio della guida:\n${excerpt}`,
      { retryOn429: !ON_VERCEL, timeoutMs: MODEL_TIMEOUT_MS }
    );
    const candidates = raw
      .split("\n")
      .map((line) => line.replace(/^[\s\d.)\-•*"«]+|["»\s]+$/g, "").trim())
      .filter((line) => line && !findTitleProblem(line, destName));
    if (candidates.length > 0) return candidates[0];
  } catch (err) {
    console.warn("Titoli alternativi non disponibili:", err instanceof Error ? err.message : err);
  }
  // Nessuna proposta valida: un titolo semplice ma corretto batte uno oscuro.
  const fallback = `Guida a ${destName} per ${themePhrase(vibeLabel)}`;
  return title && findTitleProblem(title, destName) === 'ha la forma "Destinazione: frase"' ? title : fallback;
}

// Scrive il testo di un articolo (titolo + HTML con i segnaposto [IMG_...]
// ancora da sostituire), ritentando se l'AI consegna un testo incompleto o
// scadente. Usata sia per i nuovi articoli sia per la riscrittura di quelli
// vecchi (scripts/rewrite-article.ts). Lancia un errore solo se nessun
// tentativo è pubblicabile.
export async function writeArticleContent({
  destName,
  vibeLabel,
  insights,
}: {
  destName: string;
  vibeLabel: string;
  insights: Insights | null;
}): Promise<Draft> {
  let best: Draft | null = null;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const draft = await draftArticle(destName, vibeLabel, insights);
      const style = findStyleProblem(draft.content);
      best ??= draft;
      if (!style) {
        best = draft;
        break;
      }
      // Pubblicabile ma migliorabile: un solo nuovo tentativo, poi va bene così.
      console.log(`Tentativo ${attempt}/${MAX_ATTEMPTS}: ${style}`);
      if (attempt >= 2) break;
    } catch (err) {
      lastError = err;
      console.warn(`Tentativo ${attempt}/${MAX_ATTEMPTS} non riuscito: ${err instanceof Error ? err.message : err}`);
      if (best) break;
    }
  }

  if (!best) throw lastError instanceof Error ? lastError : new Error("Nessun testo pubblicabile");
  const title = await ensureGoodTitle(best.title, destName, vibeLabel, best.content);
  return { ...best, title, content: `${best.content}\n${ARTICLE_FOOTER_HTML}` };
}

// ------------------------------------------------------------------
// 5. MAIN
// ------------------------------------------------------------------
export async function generateArticle() {
  // Dati di resa dei contenuti passati (null finché sono troppo pochi per
  // fidarsene): orientano scelta di fascia/tema ed esempi nel prompt.
  const insights = await getLearningInsights();
  const next = await pickNextArticle(insights);
  if (!next) {
    console.log("Tutte le combinazioni di meta e tema sono già state scritte.");
    return null;
  }
  const { dest, vibe, slug } = next;

  const {
    title,
    content: writtenContent,
    layout: layoutKey,
    aiModel,
  } = await writeArticleContent({ destName: dest.name, vibeLabel: vibe.label, insights });
  let content = writtenContent;

  // Nonostante l'istruzione di usare SOLO i segnaposto [IMG_...], a volte il
  // modello inventa comunque un proprio tag <img>/<figure> con un src finto
  // (es. "eiffel-tower.jpg"): risultato, un'icona di immagine rotta in
  // pagina. Li rimuoviamo prima di inserire le nostre immagini reali, così
  // l'unico <img> possibile è quello con URL Unsplash valido inserito sotto.
  content = content.replace(/<figure[\s\S]*?<\/figure>/gi, "").replace(/<img[^>]*>/gi, "");

  // Estratto testuale (senza tag HTML né segnaposto immagine) da dare in
  // pasto all'AI come contesto reale per la didascalia lunga di Instagram.
  const plainTextExcerpt = content
    .replace(/\[(IMG_LANDMARK|IMG_ACTIVITY|IMG_FOOD):[^\]]*\]/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 6000);

  const { scores, seo, socialCaption, instagramCaption, instagramHashtags } = await generateMetadata(
    title,
    dest.name,
    vibe.label,
    plainTextExcerpt
  );

  // Copertina: destinazione + tema del viaggio, per evitare foto generiche
  // scollegate dal tipo di articolo (vedi commento su VIBES sopra).
  const cover = await fetchAndUploadImage(`${dest.keyword} ${vibe.imageHint}`);

  // Immagini interne: sostituisce i placeholder [IMG_...] con <figure>
  const matches = [...content.matchAll(/\[(IMG_LANDMARK|IMG_ACTIVITY|IMG_FOOD):\s*(.+?)\]/gi)];
  for (const m of matches) {
    const keyword = m[2].trim();
    const query = keyword.length < 10 ? `${dest.keyword} ${keyword}` : keyword;
    const img = await fetchAndUploadImage(query);
    const replacement = img
      ? `<figure><img src="${img.url}" alt="${img.alt}" loading="lazy" />
         <figcaption>Foto di <a href="${img.link}" target="_blank">${img.author}</a> su Unsplash</figcaption></figure>`
      : "";
    content = content.replace(m[0], replacement);
  }

  await getAdminDb().collection("articles").doc(slug).set({
    title,
    slug,
    destination: dest.name,
    vibe: vibe.label,
    layout: layoutKey,
    aiModel,
    contentHtml: content,
    coverImageUrl: cover?.url ?? null,
    coverImageCredit: cover ? { author: cover.author, link: cover.link } : null,
    scores,
    tier: dest.tier,
    seo,
    status: "published",
    views: 0,
    createdAt: new Date(),
  });

  await notifyDreamDestinationMatches(dest.name, { slug, title });

  // Pubblicazione sui social: un fallimento qui (chiavi non configurate,
  // token scaduto...) non deve mai far fallire la generazione dell'articolo,
  // che a questo punto è già salvato e online. L'esito viene comunque
  // restituito (non solo loggato) così da poterlo controllare direttamente
  // nella risposta JSON del cron, senza dover aprire i log di Vercel.
  const articleUrl = withUtm(`${getSiteUrl()}/enciclopedia/${slug}`, "article-post");

  // Instagram taglia le didascalie a 2200 caratteri: corpo + CTA + hashtag
  // devono starci per intero, quindi se serve si accorcia solo il corpo
  // (mai gli hashtag, che sono la parte pensata per la visibilità).
  const instagramCta = "\n\n🔗 Articolo completo nel link in bio";
  const instagramHashtagsBlock = `\n\n${instagramHashtags}`;
  const instagramCaptionBudget = 2200 - instagramCta.length - instagramHashtagsBlock.length;
  const instagramCaptionBody =
    instagramCaption.length > instagramCaptionBudget
      ? `${instagramCaption.slice(0, Math.max(0, instagramCaptionBudget - 1))}…`
      : instagramCaption;
  const fullInstagramCaption = `${instagramCaptionBody}${instagramCta}${instagramHashtagsBlock}`;

  const facebookErrorFallback = { ok: false, error: "Errore imprevisto durante la pubblicazione." };
  const instagramNoCoverResult = { ok: false, error: "Nessuna immagine di copertina disponibile." };
  const [facebook, instagram] = await Promise.all([
    postToFacebookPage({ message: socialCaption, link: articleUrl }).catch((err) => {
      console.error("Post Facebook fallito:", err);
      return facebookErrorFallback;
    }),
    cover
      ? postToInstagram({ imageUrl: cover.url, caption: fullInstagramCaption }).catch((err) => {
          console.error("Post Instagram fallito:", err);
          return facebookErrorFallback;
        })
      : Promise.resolve(instagramNoCoverResult),
  ]);

  console.log(`✅ Articolo pubblicato: ${title} (${slug})`);
  return { title, slug, social: { facebook, instagram } };
}
