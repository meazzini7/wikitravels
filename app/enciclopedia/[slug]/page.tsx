import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ArticleView, { articleMetadata } from "@/components/ArticleView";
import { DEFAULT_LOCALE } from "@/lib/i18n/config";
import { getArticleCards } from "@/lib/server/article-list";
import { getLocalizedArticle } from "@/lib/server/get-localized-article";

// Versione italiana, STATICA: servita dalla CDN senza eseguire codice a ogni
// visita (prima leggeva il cookie della lingua, e Vercel la ricostruiva ogni
// volta, robot compresi). Si aggiorna quando un articolo viene pubblicato o
// rinnovato (tag "articles") e comunque una volta al giorno. Chi usa un'altra
// lingua viene portato a [lang]/page.tsx da middleware.ts.
export const revalidate = 86400;

export async function generateStaticParams() {
  return (await getArticleCards()).map(({ slug }) => ({ slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const article = await getLocalizedArticle(slug, DEFAULT_LOCALE);
  return article ? articleMetadata(article) : {};
}

export default async function ArticlePage({ params }: Props) {
  const { slug } = await params;
  const article = await getLocalizedArticle(slug, DEFAULT_LOCALE);
  if (!article) notFound();
  return <ArticleView article={article} locale={DEFAULT_LOCALE} />;
}
