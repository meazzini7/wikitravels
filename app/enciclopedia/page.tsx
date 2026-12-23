import type { Metadata } from "next";
import Link from "next/link";
import { getArticleCards } from "@/lib/server/article-list";
import { groupByDestination } from "@/lib/article-search";
import { themeLabel } from "@/lib/article-themes";
import { DEFAULT_LOCALE } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n/dictionary";
import FlamingoMascot from "@/components/FlamingoMascot";
import ArticleExplorer from "@/components/ArticleExplorer";
import RecommendedArticles from "@/components/RecommendedArticles";

// Si aggiorna quando esce o viene rinnovato un articolo (tag "articles") e
// comunque ogni ora.
export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Enciclopedia dei viaggi",
  description:
    "Guide di viaggio su destinazioni di tutto il mondo: cosa vedere, quando andare, budget indicativo e informazioni pratiche per chi parte dall'Italia.",
  alternates: { canonical: "/enciclopedia" },
};

export default async function EnciclopediaPage() {
  const articles = await getArticleCards();
  const destinations = groupByDestination(articles);
  // Lingua predefinita invece del cookie: leggerlo qui impedirebbe alla pagina
  // di essere servita dalla cache (vedi app/layout.tsx).
  const dict = getDictionary(DEFAULT_LOCALE).enciclopedia;

  return (
    <main className="wrap py-6 sm:py-10">
      <div className="relative mb-8 overflow-hidden rounded-4xl bg-gradient-to-br from-lagoon-700 via-lagoon-600 to-brand-600 px-6 py-8 text-center text-white shadow-pop sm:px-10 sm:py-10">
        <h1 className="font-heading text-2xl font-extrabold sm:text-4xl">{dict.heroTitle}</h1>
        <p className="mx-auto mt-2 max-w-xl text-sm text-white sm:text-base">{dict.heroSubtitle}</p>
        <Link
          href="/trova-meta"
          className="tap-scale mt-5 inline-flex min-h-[48px] items-center rounded-full bg-white px-6 font-heading font-bold text-brand-700 shadow-lg"
        >
          🎯 Trova la tua meta
        </Link>
      </div>

      {articles.length === 0 ? (
        <div className="card-surface flex flex-col items-center gap-2 p-10 text-center">
          <FlamingoMascot className="h-14 w-14 opacity-70" />
          <p className="font-heading font-bold text-gray-900">{dict.firstArticleSoon}</p>
        </div>
      ) : (
        <>
          <RecommendedArticles articles={articles} />
          <ArticleExplorer articles={articles} />

          {/* Ogni guida è raggiungibile con un link già presente nella pagina,
              anche da chi non esegue JavaScript (come alcuni motori di ricerca). */}
          <section aria-labelledby="tutte-le-mete">
            <h2 id="tutte-le-mete" className="mb-4 font-heading text-xl font-bold text-gray-900">
              Tutte le mete dalla A alla Z
            </h2>
            <ul className="card-surface gap-x-8 p-5 sm:columns-2 sm:p-6 lg:columns-3 xl:columns-4">
              {destinations.map(({ destination, guides }) => (
                <li key={destination} className="mb-3 break-inside-avoid text-sm">
                  <span className="font-heading font-bold text-gray-900">{destination}</span>
                  <span className="mt-0.5 flex flex-wrap gap-x-3 gap-y-1">
                    {guides.map((guide) => (
                      <Link key={guide.slug} href={`/enciclopedia/${guide.slug}`} prefetch={false} title={guide.title} className="py-1 text-brand-700 hover:underline">
                        {themeLabel(guide.vibe)}
                      </Link>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </main>
  );
}
