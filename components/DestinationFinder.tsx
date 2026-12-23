"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import ShareButtons from "@/components/ShareButtons";
import FlamingoMascot from "@/components/FlamingoMascot";
import type { ArticleCard } from "@/lib/article-html";
import {
  answersFromQuery,
  answersToQuery,
  BUDGETS,
  COMPANIONS,
  DURATIONS,
  findDestinations,
  MAX_INTERESTS,
  type Budget,
  type Companion,
  type Duration,
  type FinderAnswers,
} from "@/lib/destination-finder";
import { INTEREST_ICONS, INTEREST_KEYS, INTEREST_LABELS, type InterestKey } from "@/lib/interests";

const STEPS = ["Che cosa cerchi in un viaggio?", "Con chi parti?", "Quanto vuoi spendere?", "Quanto tempo hai?"];

function Option({ icon, label, selected, onClick }: { icon: string; label: string; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`tap-scale flex min-h-[88px] flex-col items-center justify-center gap-1 rounded-3xl border-2 bg-white px-3 py-4 font-heading font-bold shadow-soft ${
        selected ? "border-brand-600 text-brand-700" : "border-transparent text-gray-800 hover:border-brand-200"
      }`}
    >
      <span className="text-3xl" aria-hidden>
        {icon}
      </span>
      {label}
    </button>
  );
}

export default function DestinationFinder({ articles, siteUrl }: { articles: ArticleCard[]; siteUrl: string }) {
  const [step, setStep] = useState(0);
  const [interests, setInterests] = useState<InterestKey[]>([]);
  const [companion, setCompanion] = useState<Companion | null>(null);
  const [budget, setBudget] = useState<Budget | null>(null);
  const [answers, setAnswers] = useState<FinderAnswers | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const started = useRef(false);

  // Un risultato condiviso si apre direttamente dal suo indirizzo.
  useEffect(() => {
    const shared = answersFromQuery(window.location.search);
    if (shared) setAnswers(shared);
  }, []);

  // A ogni passaggio il titolo riceve il focus: chi usa un lettore di schermo
  // sente la nuova domanda, e su telefono la pagina torna in alto.
  useEffect(() => {
    if (started.current) headingRef.current?.focus();
  }, [step, answers]);

  const matches = useMemo(() => (answers ? findDestinations(articles, answers) : []), [articles, answers]);

  function go(next: number) {
    started.current = true;
    setStep(next);
  }

  function finish(duration: Duration) {
    if (!companion || !budget) return;
    const result = { interests, companion, budget, duration };
    started.current = true;
    setAnswers(result);
    window.history.replaceState(null, "", `?${answersToQuery(result)}`);
  }

  function restart() {
    setAnswers(null);
    setInterests([]);
    setCompanion(null);
    setBudget(null);
    go(0);
    window.history.replaceState(null, "", window.location.pathname);
  }

  if (answers && matches.length > 0) {
    const [best, ...others] = matches;
    return (
      <section>
        <h2 ref={headingRef} tabIndex={-1} className="mb-4 text-center font-heading text-2xl font-extrabold text-gray-900 outline-none sm:text-3xl">
          La tua meta è {best.card.destination}!
        </h2>
        <Link href={`/enciclopedia/${best.card.slug}`} className="tap-scale card-surface mb-6 block overflow-hidden lg:flex">
          <div className="relative h-56 bg-gradient-to-br from-brand-100 to-lagoon-100 lg:h-auto lg:min-h-[280px] lg:w-1/2">
            {best.card.coverImageUrl ? (
              <Image src={best.card.coverImageUrl} alt="" fill priority className="object-cover" sizes="(min-width: 1024px) 500px, 100vw" />
            ) : (
              <div className="flex h-full items-center justify-center text-brand-300">
                <FlamingoMascot className="h-20 w-20" />
              </div>
            )}
            <span className="absolute right-3 top-3 rounded-full bg-white px-3 py-1 font-heading font-extrabold text-brand-700 shadow">
              {best.score}% adatta a te
            </span>
          </div>
          <div className="p-5 lg:w-1/2 lg:self-center lg:p-8">
            <h3 className="font-heading text-xl font-bold text-gray-900">{best.card.title}</h3>
            <p className="mt-2 text-gray-600">{best.card.description}</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {best.reasons.map((reason) => (
                <li key={reason} className="rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-700">
                  {reason}
                </li>
              ))}
            </ul>
            <span className="mt-5 inline-flex min-h-[48px] items-center rounded-full bg-brand-600 px-6 font-heading font-bold text-white shadow-pop">
              Leggi la guida →
            </span>
          </div>
        </Link>

        {others.length > 0 && (
          <>
            <h3 className="mb-3 font-heading text-lg font-bold text-gray-900">Potrebbero piacerti anche</h3>
            <ul className="mb-6 grid gap-3 sm:grid-cols-2">
              {others.map(({ card, score }) => (
                <li key={card.slug}>
                  <Link href={`/enciclopedia/${card.slug}`} className="tap-scale card-surface flex h-full items-center gap-3 p-3 hover:border-brand-200">
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-brand-50 font-heading font-extrabold text-brand-700">{score}%</span>
                    <span className="min-w-0">
                      <span className="block text-xs font-bold uppercase tracking-wide text-brand-600">{card.destination}</span>
                      <span className="line-clamp-2 font-heading font-bold text-gray-900">{card.title}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="card-surface flex flex-col items-center gap-3 p-5 text-center">
          <p className="font-bold text-gray-900">Condividi il risultato con chi parte con te</p>
          <ShareButtons url={`${siteUrl}/trova-meta?${answersToQuery(answers)}`} title={`La mia prossima meta è ${best.card.destination}! E la tua?`} />
          <button type="button" onClick={restart} className="min-h-[44px] px-4 font-bold text-brand-700 underline">
            Rifai il test
          </button>
        </div>
      </section>
    );
  }

  return (
    <section>
      <div className="mb-6 flex gap-2" role="progressbar" aria-label="Avanzamento" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={step + 1}>
        {STEPS.map((label, i) => (
          <span key={label} className={`h-2 flex-1 rounded-full ${i <= step ? "bg-brand-600" : "bg-brand-100"}`} />
        ))}
      </div>
      <h2 ref={headingRef} tabIndex={-1} className="text-center font-heading text-2xl font-extrabold text-gray-900 outline-none">
        {STEPS[step]}
      </h2>
      <p className="mb-5 mt-1 min-h-[1.5rem] text-center text-sm text-gray-600">{step === 0 ? `Scegline da 1 a ${MAX_INTERESTS}` : ""}</p>

      {step === 0 && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {INTEREST_KEYS.map((key) => {
              const selected = interests.includes(key);
              return (
                <Option
                  key={key}
                  icon={INTEREST_ICONS[key]}
                  label={INTEREST_LABELS[key]}
                  selected={selected}
                  onClick={() =>
                    setInterests((prev) => (selected ? prev.filter((k) => k !== key) : prev.length < MAX_INTERESTS ? [...prev, key] : prev))
                  }
                />
              );
            })}
          </div>
          <button
            type="button"
            disabled={interests.length === 0}
            onClick={() => go(1)}
            className="tap-scale mt-6 min-h-[52px] w-full rounded-full bg-brand-600 font-heading font-bold text-white shadow-pop disabled:cursor-not-allowed disabled:bg-gray-300 disabled:text-gray-600 disabled:shadow-none"
          >
            Avanti
          </button>
        </>
      )}
      {step === 1 && (
        <div className="grid grid-cols-2 gap-3">
          {(Object.keys(COMPANIONS) as Companion[]).map((key) => (
            <Option key={key} {...COMPANIONS[key]} selected={companion === key} onClick={() => (setCompanion(key), go(2))} />
          ))}
        </div>
      )}
      {step === 2 && (
        <div className="grid gap-3 sm:grid-cols-3">
          {(Object.keys(BUDGETS) as Budget[]).map((key) => (
            <Option key={key} {...BUDGETS[key]} selected={budget === key} onClick={() => (setBudget(key), go(3))} />
          ))}
        </div>
      )}
      {step === 3 && (
        <div className="grid gap-3 sm:grid-cols-3">
          {(Object.keys(DURATIONS) as Duration[]).map((key) => (
            <Option key={key} {...DURATIONS[key]} selected={false} onClick={() => finish(key)} />
          ))}
        </div>
      )}
      {step > 0 && (
        <button type="button" onClick={() => go(step - 1)} className="mx-auto mt-6 block min-h-[44px] px-4 font-bold text-gray-600">
          ← Indietro
        </button>
      )}
    </section>
  );
}
