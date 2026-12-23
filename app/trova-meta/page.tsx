import type { Metadata } from "next";
import Link from "next/link";
import DestinationFinder from "@/components/DestinationFinder";
import { getArticleCards } from "@/lib/server/article-list";
import { getSiteUrl } from "@/lib/site-url";

export const revalidate = 3600;

export const metadata: Metadata = {
  title: "Trova la tua meta: dove andare in vacanza",
  description: "Rispondi a 4 domande (interessi, compagnia, budget, tempo) e scopri quale destinazione fa per te, con la guida pronta da leggere. Gratis e senza registrazione.",
  alternates: { canonical: "/trova-meta" },
};

export default async function FindDestinationPage() {
  const articles = await getArticleCards();
  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:py-10">
      <div className="mb-8 text-center">
        <h1 className="font-heading text-3xl font-extrabold text-gray-900 sm:text-4xl">Trova la tua meta</h1>
        <p className="mx-auto mt-2 max-w-xl text-gray-600">Quattro domande, un minuto, nessuna registrazione. Le tue risposte restano sul tuo dispositivo.</p>
      </div>
      {articles.length > 0 ? (
        <DestinationFinder articles={articles} siteUrl={getSiteUrl()} />
      ) : (
        <p className="text-center text-gray-600">
          Le guide non sono disponibili in questo momento. <Link href="/enciclopedia" className="font-bold text-brand-700 underline">Vai all&apos;Enciclopedia</Link>
        </p>
      )}
      <section className="mt-12 text-sm text-gray-600">
        <h2 className="mb-1 font-heading text-base font-bold text-gray-900">Come funziona</h2>
        <p>
          Ogni guida dell&apos;Enciclopedia ha un punteggio da 0 a 10 per sei interessi e un tipo di viaggio. Confrontiamo le tue risposte con questi dati: gli interessi pesano per il
          60%, il resto dipende soprattutto da con chi parti, poi da budget e tempo. È un suggerimento per iniziare, non una classifica delle mete.
        </p>
      </section>
    </main>
  );
}
