"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import ArticleCardLink from "@/components/ArticleCardLink";
import EmptyState from "@/components/ui/EmptyState";
import type { ArticleCard } from "@/lib/article-html";
import { searchArticles } from "@/lib/article-search";
import { themeLabel } from "@/lib/article-themes";

const PAGE_SIZE = 24;

// Ricerca e filtri dell'Enciclopedia: tutto nel browser, risultati immediati.
export default function ArticleExplorer({ articles }: { articles: ArticleCard[] }) {
  const [query, setQuery] = useState("");
  const [theme, setTheme] = useState<string | null>(null);
  const [visible, setVisible] = useState(PAGE_SIZE);
  const deferredQuery = useDeferredValue(query);

  // La ricerca sta anche nell'indirizzo (?q=...): si può condividere, e i motori
  // di ricerca possono aprirla direttamente (vedi SearchAction in app/page.tsx).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setQuery(params.get("q") ?? "");
    setTheme(params.get("tema"));
  }, []);

  function update(nextQuery: string, nextTheme: string | null) {
    setQuery(nextQuery);
    setTheme(nextTheme);
    setVisible(PAGE_SIZE);
    const params = new URLSearchParams();
    if (nextQuery.trim()) params.set("q", nextQuery.trim());
    if (nextTheme) params.set("tema", nextTheme);
    const search = params.toString();
    window.history.replaceState(null, "", search ? `?${search}` : window.location.pathname);
  }

  const themes = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of articles) if (a.vibe) counts.set(a.vibe, (counts.get(a.vibe) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1]);
  }, [articles]);
  const results = useMemo(() => searchArticles(articles, deferredQuery, theme), [articles, deferredQuery, theme]);
  const filtering = deferredQuery.trim() !== "" || theme !== null;

  return (
    <section aria-label="Cerca tra le guide" className="mb-10">
      <div role="search" className="card-surface mb-4 flex items-center gap-2 px-4">
        <span aria-hidden>🔎</span>
        <input
          type="search"
          value={query}
          onChange={(e) => update(e.target.value, theme)}
          placeholder="Cerca una meta o un tipo di viaggio…"
          aria-label="Cerca una meta o un tipo di viaggio"
          className="min-h-[52px] w-full bg-transparent text-gray-900 outline-none placeholder:text-gray-500"
        />
      </div>

      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-wrap lg:px-0">
        {[[null, articles.length] as const, ...themes].map(([value, count]) => (
          <button
            key={value ?? "tutte"}
            type="button"
            aria-pressed={theme === value}
            onClick={() => update(query, value)}
            className={`tap-scale min-h-[40px] shrink-0 rounded-full border px-4 text-sm font-bold ${
              theme === value ? "border-brand-600 bg-brand-600 text-white" : "border-gray-200 bg-white text-gray-700 hover:border-brand-200"
            }`}
          >
            {value ? themeLabel(value) : "Tutte"} <span className={theme === value ? "text-white/80" : "text-gray-500"}>{count}</span>
          </button>
        ))}
      </div>

      <p role="status" className="mb-3 text-sm text-gray-600">
        {filtering ? `${results.length} ${results.length === 1 ? "guida trovata" : "guide trovate"}` : `${articles.length} guide, dalla più recente`}
      </p>

      {results.length === 0 ? (
        <EmptyState title="Nessuna guida con questa ricerca" description="Prova con il nome di una città o di un Paese, oppure togli i filtri.">
          <button type="button" onClick={() => update("", null)} className="tap-scale mt-2 min-h-[44px] rounded-full bg-brand-600 px-5 font-bold text-white shadow-pop">
            Mostra tutte le guide
          </button>
        </EmptyState>
      ) : (
        <div className="auto-grid">
          {results.slice(0, visible).map((article, i) => (
            <ArticleCardLink key={article.slug} article={article} priority={i < 2} />
          ))}
        </div>
      )}

      {results.length > visible && (
        <div className="mt-6 text-center">
          <button
            type="button"
            onClick={() => setVisible((n) => n + PAGE_SIZE)}
            className="tap-scale min-h-[48px] rounded-full border-2 border-brand-200 bg-white px-6 font-heading font-bold text-brand-700 hover:border-brand-400"
          >
            Mostra altre {Math.min(PAGE_SIZE, results.length - visible)}
          </button>
        </div>
      )}
    </section>
  );
}
