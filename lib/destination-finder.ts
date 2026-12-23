// "Trova la tua meta": abbina le risposte del visitatore alle guide pubblicate.
// Solo calcolo locale sui punteggi già assegnati a ogni guida: nessuna chiamata
// all'AI, nessun dato inviato. Funzioni pure, provate in tests/finder.test.ts.

import type { ArticleCard } from "./article-html";
import { INTEREST_KEYS, INTEREST_LABELS, type InterestKey } from "./interests";
import { themeLabel } from "./article-themes";

export const COMPANIONS = {
  coppia: { label: "In coppia", icon: "💞", themes: ["fuga romantica", "luna di miele"] },
  famiglia: { label: "In famiglia", icon: "👨‍👩‍👧", themes: ["per famiglie"] },
  solo: { label: "Da solo/a", icon: "🧍", themes: ["viaggio in solitaria", "viaggio zaino in spalla"] },
  amici: { label: "Con amici", icon: "🥳", themes: ["avventura on the road", "tour enogastronomico", "weekend lungo"] },
} as const;

export const BUDGETS = {
  basso: { label: "Spendere poco", icon: "🪙", themes: ["viaggio low cost", "viaggio zaino in spalla"] },
  medio: { label: "Una via di mezzo", icon: "⚖️", themes: [] },
  alto: { label: "Trattarmi bene", icon: "✨", themes: ["itinerario di lusso", "luna di miele"] },
} as const;

export const DURATIONS = {
  weekend: { label: "Un weekend", icon: "⏱️", themes: ["weekend lungo"] },
  settimana: { label: "Una settimana", icon: "🗓️", themes: [] },
  lungo: { label: "Di più", icon: "🌍", themes: ["avventura on the road", "viaggio zaino in spalla", "nomadi digitali", "viaggio in solitaria"] },
} as const;

export type Companion = keyof typeof COMPANIONS;
export type Budget = keyof typeof BUDGETS;
export type Duration = keyof typeof DURATIONS;

export interface FinderAnswers {
  interests: InterestKey[];
  companion: Companion;
  budget: Budget;
  duration: Duration;
}

export interface FinderMatch {
  card: ArticleCard;
  score: number;
  reasons: string[];
}

export const MAX_INTERESTS = 3;

// Quanto la guida offre negli interessi scelti (0-1). Conta anche il meno
// soddisfatto dei tre, così non vince chi eccelle in uno ignorando gli altri.
function interestFit(card: ArticleCard, interests: InterestKey[]): number {
  const values = interests.map((key) => card.scores[key] / 10);
  const average = values.reduce((sum, v) => sum + v, 0) / values.length;
  return 0.7 * average + 0.3 * Math.min(...values);
}

export function findDestinations(cards: ArticleCard[], answers: FinderAnswers, count = 3): FinderMatch[] {
  // Con chi si parte vincola più del budget, e il budget più del tempo. Una guida
  // ha un solo tema: conta la corrispondenza più importante, le altre aiutano.
  const wanted = [
    { option: COMPANIONS[answers.companion], weight: 1 },
    { option: BUDGETS[answers.budget], weight: 0.6 },
    { option: DURATIONS[answers.duration], weight: 0.4 },
  ];

  const ranked = cards
    .map((card) => {
      const matching = wanted.filter(({ option }) => (option.themes as readonly string[]).includes(card.vibe));
      const themeFit = matching.length > 0 ? Math.min(1, Math.max(...matching.map((m) => m.weight)) + 0.2 * (matching.length - 1)) : 0;
      // Chi vuole spendere poco non deve vedersi proporre un viaggio di lusso.
      const clash =
        (answers.budget === "basso" && card.vibe === "itinerario di lusso") ||
        (answers.budget === "alto" && card.vibe === "viaggio low cost") ||
        (answers.companion !== "coppia" && ["fuga romantica", "luna di miele"].includes(card.vibe)) ||
        (answers.companion !== "famiglia" && card.vibe === "per famiglie");
      const score = Math.round(100 * Math.max(0, 0.6 * interestFit(card, answers.interests) + 0.4 * themeFit - (clash ? 0.35 : 0)));

      const reasons = [...answers.interests]
        .filter((key) => card.scores[key] >= 7)
        .sort((a, b) => card.scores[b] - card.scores[a])
        .map((key) => `${INTEREST_LABELS[key]} ${card.scores[key]}/10`);
      if (matching.length > 0) reasons.push(`Guida pensata per: ${themeLabel(card.vibe).toLowerCase()}`);
      return { card, score, reasons };
    })
    .sort((a, b) => b.score - a.score || b.card.updatedAt - a.card.updatedAt);

  // Mete diverse tra loro: tre guide su Bali non sarebbero una scelta.
  const matches: FinderMatch[] = [];
  for (const match of ranked) {
    if (matches.length >= count) break;
    if (!matches.some((m) => m.card.destination === match.card.destination)) matches.push(match);
  }
  return matches;
}

// Le risposte viaggiano nell'indirizzo, così un risultato si può condividere.
export function answersToQuery(a: FinderAnswers): string {
  return new URLSearchParams({ i: a.interests.join("."), con: a.companion, budget: a.budget, durata: a.duration }).toString();
}

export function answersFromQuery(query: string): FinderAnswers | null {
  const params = new URLSearchParams(query);
  const interests = (params.get("i") ?? "").split(".").filter((k): k is InterestKey => (INTEREST_KEYS as readonly string[]).includes(k));
  const pick = <T extends object>(options: T, value: string | null) => (value && Object.hasOwn(options, value) ? (value as keyof T) : null);
  const companion = pick(COMPANIONS, params.get("con"));
  const budget = pick(BUDGETS, params.get("budget"));
  const duration = pick(DURATIONS, params.get("durata"));
  if (interests.length === 0 || !companion || !budget || !duration) return null;
  return { interests: [...new Set(interests)].slice(0, MAX_INTERESTS), companion, budget, duration };
}
