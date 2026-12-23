import Link from "next/link";
import Image from "next/image";
import FlamingoMascot from "@/components/FlamingoMascot";
import type { ArticleCard } from "@/lib/article-html";
import { themeLabel } from "@/lib/article-themes";

// Scheda di una guida, uguale ovunque (Enciclopedia, risultati di ricerca).
export default function ArticleCardLink({ article, priority = false }: { article: ArticleCard; priority?: boolean }) {
  return (
    <Link
      href={`/enciclopedia/${article.slug}`}
      className="tap-scale card-surface group flex h-full flex-col overflow-hidden hover:border-brand-200"
    >
      <div className="relative h-40 w-full overflow-hidden bg-gradient-to-br from-brand-100 to-lagoon-100">
        {article.coverImageUrl ? (
          <Image
            src={article.coverImageUrl}
            alt=""
            fill
            priority={priority}
            className="object-cover transition duration-500 group-hover:scale-105 motion-reduce:transition-none"
            sizes="(min-width: 1536px) 300px, (min-width: 1024px) 350px, (min-width: 640px) 50vw, 100vw"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-brand-300">
            <FlamingoMascot className="h-12 w-12" />
          </div>
        )}
        <span className="absolute left-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-bold text-brand-700">
          📍 {article.destination}
        </span>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="font-heading font-bold text-gray-900">{article.title}</h3>
        <p className="mt-1 line-clamp-2 text-sm text-gray-600">{article.description}</p>
        {article.vibe && (
          <p className="mt-auto pt-2">
            <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-700">{themeLabel(article.vibe)}</span>
          </p>
        )}
      </div>
    </Link>
  );
}
