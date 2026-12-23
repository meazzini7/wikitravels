import type { ArticleCard } from "./article-html";
import { themeLabel } from "./article-themes";

const normalize = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

// Ricerca per parole, senza badare ad accenti e maiuscole: devono comparire
// tutte ("bali romantico"). Prima le guide la cui meta inizia con la ricerca.
export function searchArticles(cards: ArticleCard[], query: string, theme: string | null): ArticleCard[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const inTheme = theme ? cards.filter((c) => c.vibe === theme) : cards;
  if (words.length === 0) return inTheme;

  return inTheme
    .map((card) => {
      const destination = normalize(card.destination);
      const text = normalize(`${card.destination} ${card.title} ${themeLabel(card.vibe)} ${card.vibe} ${card.description}`);
      if (!words.every((w) => text.includes(w))) return null;
      return { card, rank: words.some((w) => destination.startsWith(w)) ? 0 : words.some((w) => destination.includes(w)) ? 1 : 2 };
    })
    .filter((r) => r !== null)
    .sort((a, b) => a.rank - b.rank)
    .map((r) => r.card);
}

// Tutte le mete in ordine alfabetico, ognuna con le sue guide.
export function groupByDestination(cards: ArticleCard[]): { destination: string; guides: ArticleCard[] }[] {
  const groups = new Map<string, ArticleCard[]>();
  for (const card of cards) groups.set(card.destination, [...(groups.get(card.destination) ?? []), card]);
  return [...groups].map(([destination, guides]) => ({ destination, guides })).sort((a, b) => a.destination.localeCompare(b.destination, "it"));
}
