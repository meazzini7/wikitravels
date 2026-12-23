import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import ArticleView, { articleMetadata } from "@/components/ArticleView";
import { DEFAULT_LOCALE, isLocale } from "@/lib/i18n/config";
import { getLocalizedArticle } from "@/lib/server/get-localized-article";

// Versione tradotta di un articolo. Il visitatore continua a vedere l'indirizzo
// /enciclopedia/[slug]: è middleware.ts a portarlo qui in base alla sua lingua.
// Resta dinamica: la prima visita in una lingua può richiedere la traduzione, e
// se non riesce si mostra l'italiano senza che quel ripiego finisca in cache.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Props = { params: Promise<{ slug: string; lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, lang } = await params;
  const article = isLocale(lang) ? await getLocalizedArticle(slug, lang) : null;
  return article ? articleMetadata(article) : {};
}

export default async function TranslatedArticlePage({ params }: Props) {
  const { slug, lang } = await params;
  if (!isLocale(lang)) notFound();
  if (lang === DEFAULT_LOCALE) redirect(`/enciclopedia/${slug}`);
  const article = await getLocalizedArticle(slug, lang);
  if (!article) notFound();
  return <ArticleView article={article} locale={article.isMachineTranslated ? lang : DEFAULT_LOCALE} />;
}
