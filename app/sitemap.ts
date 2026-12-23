import type { MetadataRoute } from "next";
import { getAdminDb } from "@/lib/firebase-admin";
import { getSiteUrl } from "@/lib/site-url";
import { isDemoTrip } from "@/lib/demo-trips";
import { getArticleCards } from "@/lib/server/article-list";
import { readForCachedPage } from "@/lib/server/safe-read";

const siteUrl = getSiteUrl();

// Senza questa, ogni visita a /sitemap.xml (anche dai crawler, che la
// rivisitano spesso) rileggeva TUTTI gli articoli e i viaggi pubblici da
// Firestore da zero. Un'ora di cache è più che sufficiente per una sitemap.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${siteUrl}/`, changeFrequency: "daily", priority: 1 },
    { url: `${siteUrl}/enciclopedia`, changeFrequency: "daily", priority: 0.9 },
    { url: `${siteUrl}/trova-meta`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${siteUrl}/info`, changeFrequency: "monthly", priority: 0.4 },
    { url: `${siteUrl}/chi-siamo`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${siteUrl}/contatti`, changeFrequency: "yearly", priority: 0.3 },
    { url: `${siteUrl}/privacy`, changeFrequency: "yearly", priority: 0.2 },
  ];

  const [articles, trips] = await Promise.all([
    getArticleCards(),
    readForCachedPage(
      "Sitemap, viaggi pubblici",
      async () => {
        const snap = await getAdminDb()
          .collection("trips")
          .where("status", "==", "published")
          .where("visibility", "==", "public")
          .select("updatedAt")
          .get();
        // I viaggi dimostrativi (autori fittizi, vedi demo-trips-data.ts) servono a
        // mostrare come funziona il portale: non vanno proposti ai motori di ricerca.
        return snap.docs.filter((d) => !isDemoTrip(d.id)).map((d) => ({ id: d.id, updatedAt: d.data().updatedAt as unknown }));
      },
      []
    ),
  ]);

  const articleRoutes: MetadataRoute.Sitemap = articles.map((article) => ({
    url: `${siteUrl}/enciclopedia/${article.slug}`,
    lastModified: article.updatedAt ? new Date(article.updatedAt) : undefined,
    changeFrequency: "monthly",
    priority: 0.7,
  }));
  // Anche i viaggi pubblici sono contenuto indicizzabile (itinerari reali
  // creati dagli utenti).
  const tripRoutes: MetadataRoute.Sitemap = trips.map((trip) => ({
    url: `${siteUrl}/viaggi/${trip.id}`,
    lastModified: typeof trip.updatedAt === "number" ? new Date(trip.updatedAt) : undefined,
    changeFrequency: "monthly",
    priority: 0.5,
  }));
  return [...staticRoutes, ...articleRoutes, ...tripRoutes];
}
