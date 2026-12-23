import { NextResponse, type NextRequest } from "next/server";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, pickLocale } from "./lib/i18n/config";

// Mostra gli articoli nella lingua del visitatore senza cambiare indirizzo: per
// l'italiano (quasi tutto il traffico, e i motori di ricerca, che non indicano
// una lingua) non fa nulla e la pagina arriva già pronta dalla CDN.
//
// Resta un "middleware" Edge e non un "proxy" di Next 16 di proposito: il proxy
// gira nel runtime Node e consumerebbe la CPU inclusa nel piano di Vercel a
// ogni visita. Per lo stesso motivo riguarda SOLO le pagine degli articoli:
// altrove la lingua la rileva il browser (vedi lib/i18n/i18n-context.tsx).
export function middleware(req: NextRequest) {
  const saved = req.cookies.get(LOCALE_COOKIE)?.value;
  const locale = saved && isLocale(saved) ? saved : pickLocale(parseAcceptLanguage(req.headers.get("accept-language")));
  if (locale === DEFAULT_LOCALE) return NextResponse.next();

  const url = req.nextUrl.clone();
  url.pathname = `${url.pathname.replace(/\/$/, "")}/${locale}`;
  return NextResponse.rewrite(url);
}

// "en-US,en;q=0.9,it;q=0.8" -> ["en-US", "en", "it"], dalla più gradita.
function parseAcceptLanguage(header: string | null): string[] {
  return (header ?? "")
    .split(",")
    .map((part) => {
      const [tag, q] = part.trim().split(";q=");
      return { tag, q: q ? parseFloat(q) : 1 };
    })
    .sort((a, b) => b.q - a.q)
    .map(({ tag }) => tag);
}

export const config = { matcher: "/enciclopedia/:slug" };
