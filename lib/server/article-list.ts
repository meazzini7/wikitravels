import "server-only";
import { unstable_cache } from "next/cache";
import { getAdminDb } from "../firebase-admin";
import { defaultInterestScores, INTEREST_KEYS, type InterestScores } from "../interests";
import { readForCachedPage } from "./safe-read";
import type { ArticleCard } from "../article-html";

function toMillis(value: unknown): number {
  return value && typeof value === "object" && "toMillis" in value ? (value as { toMillis: () => number }).toMillis() : 0;
}

function readScores(value: unknown): InterestScores {
  const scores = defaultInterestScores();
  if (value && typeof value === "object") {
    for (const key of INTEREST_KEYS) {
      const score = (value as Record<string, unknown>)[key];
      if (typeof score === "number") scores[key] = score;
    }
  }
  return scores;
}

// Elenco leggero di TUTTI gli articoli pubblicati (solo i campi delle card, mai
// il testo), dal più recente. Condiviso in Data Cache tra home, Enciclopedia,
// destinazioni e pagine articolo: una sola lettura di Firestore all'ora, a
// prescindere dalle visite. Un nuovo articolo la invalida subito (tag
// "articles", vedi app/api/revalidate).
export const getArticleCards = unstable_cache(
  (): Promise<ArticleCard[]> =>
    readForCachedPage(
      "Elenco articoli",
      async () => {
        const snap = await getAdminDb()
          .collection("articles")
          .where("status", "==", "published")
          .orderBy("createdAt", "desc")
          .select("title", "destination", "vibe", "coverImageUrl", "seo", "scores", "createdAt", "rewrittenAt")
          .limit(1000)
          .get();
        return snap.docs.map((d) => {
          const a = d.data();
          const publishedAt = toMillis(a.createdAt);
          return {
            slug: d.id,
            title: a.title ?? "",
            destination: a.destination ?? "",
            vibe: a.vibe ?? "",
            coverImageUrl: a.coverImageUrl ?? null,
            description: a.seo?.metaDescription ?? "",
            scores: readScores(a.scores),
            publishedAt,
            updatedAt: toMillis(a.rewrittenAt) || publishedAt,
          };
        });
      },
      []
    ),
  ["article-cards-v3"],
  { revalidate: 3600, tags: ["articles"] }
);
