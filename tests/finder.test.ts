import assert from "node:assert/strict";
import { test } from "node:test";
import type { ArticleCard } from "../lib/article-html";
import { groupByDestination, searchArticles } from "../lib/article-search";
import { answersFromQuery, answersToQuery, findDestinations, type FinderAnswers } from "../lib/destination-finder";
import { defaultInterestScores, type InterestScores } from "../lib/interests";
import { pickLocale } from "../lib/i18n/config";

const card = (destination: string, vibe: string, scores: Partial<InterestScores> = {}, title = `Guida a ${destination}`): ArticleCard => ({
  slug: `${destination}-${vibe}`.toLowerCase().replace(/\s/g, "-"), destination, vibe, title, coverImageUrl: null, description: "",
  scores: { ...defaultInterestScores(3), ...scores }, publishedAt: 0, updatedAt: 0,
});
const cards = [
  card("Islanda", "viaggio low cost", { natura: 10, avventura: 9 }),
  card("Islanda", "itinerario di lusso", { natura: 10, avventura: 8 }),
  card("Roma", "tour enogastronomico", { cultura: 10, divertimento: 7 }),
  card("Slovenia", "per famiglie", { natura: 9, avventura: 6 }),
  card("Bali", "luna di miele", { natura: 8, religione: 8 }),
  card("Perù", "viaggio low cost", { cultura: 9, avventura: 9, natura: 8 }),
];
const answers: FinderAnswers = { interests: ["natura", "avventura"], companion: "solo", budget: "basso", duration: "lungo" };

test("trova la meta: rispetta interessi, budget e compagnia", () => {
  const [best, ...rest] = findDestinations(cards, answers);
  assert.equal(best.card.slug, "islanda-viaggio-low-cost");
  assert.ok(best.score > rest[0].score && best.score <= 100);
  assert.ok(best.reasons.includes("Natura 10/10"));
  assert.equal(findDestinations(cards, { ...answers, companion: "famiglia" })[0].card.destination, "Slovenia");
  assert.notEqual(findDestinations(cards, answers).at(-1)!.card.vibe, "itinerario di lusso");
});

test("trova la meta: propone destinazioni diverse e regge pochi dati", () => {
  const found = findDestinations(cards, answers, 5).map((m) => m.card.destination);
  assert.equal(new Set(found).size, found.length);
  assert.deepEqual(findDestinations([], answers), []);
});

test("il risultato condiviso si riapre identico, e un indirizzo manomesso viene ignorato", () => {
  assert.deepEqual(answersFromQuery(answersToQuery(answers)), answers);
  assert.equal(answersFromQuery("i=natura&con=toString&budget=basso&durata=lungo"), null);
  assert.equal(answersFromQuery("i=inesistente&con=solo&budget=basso&durata=lungo"), null);
  assert.equal(answersFromQuery(""), null);
});

test("ricerca: ignora accenti e maiuscole, combina parole e tema", () => {
  assert.deepEqual(searchArticles(cards, "PERU", null).map((c) => c.destination), ["Perù"]);
  assert.deepEqual(searchArticles(cards, "islanda lusso", null).map((c) => c.vibe), ["itinerario di lusso"]);
  assert.equal(searchArticles(cards, "", "viaggio low cost").length, 2);
  assert.equal(searchArticles(cards, "marte", null).length, 0);
});

test("indice delle mete: alfabetico, con tutte le guide", () => {
  const groups = groupByDestination(cards);
  assert.deepEqual(groups.map((g) => g.destination), ["Bali", "Islanda", "Perù", "Roma", "Slovenia"]);
  assert.equal(groups.flatMap((g) => g.guides).length, cards.length);
});

test("lingua: prima preferenza supportata, altrimenti italiano", () => {
  assert.equal(pickLocale(["en-US", "it"]), "en");
  assert.equal(pickLocale(["ja", "pt-BR"]), "pt");
  assert.equal(pickLocale([]), "it");
  assert.equal(pickLocale([""]), "it");
});
