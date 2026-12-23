import assert from "node:assert/strict";
import { test } from "node:test";
import { ARTICLE_LAYOUTS, checkArticleQuality, findStyleProblem, findTitleProblem } from "../lib/article-layouts";
import { fixLegacyHeading, themePhrase } from "../lib/article-themes";
import { enhanceArticleHtml, jsonLdString, pickRelated, type ArticleCard } from "../lib/article-html";
import { defaultInterestScores } from "../lib/interests";

const words = (n: number) => `<p>${"parola ".repeat(n)}</p>`;
const goodArticle = Array.from({ length: 7 }, (_, i) => `<h2>Sezione ${i}</h2>${words(200)}`).join("") + "<h3>A?</h3><p>r</p><h3>B?</h3><p>r</p><h3>C?</h3><p>r</p>";

test("controllo di qualità: accetta un testo completo e scarta quelli difettosi", () => {
  assert.equal(checkArticleQuality(goodArticle), null);
  assert.match(checkArticleQuality(`<h2>a</h2>${words(100)}`)!, /troppo corto/);
  assert.match(checkArticleQuality(goodArticle.replace(/<h3>.*$/, ""))!, /domande frequenti/);
  assert.match(checkArticleQuality(`${goodArticle}<p>Ci sono stato due volte.</p>`)!, /finta esperienza/);
});

test("stile: riconosce le aperture stereotipate", () => {
  assert.match(findStyleProblem("<h2>x</h2><p>Immaginate un cielo blu</p>")!, /apertura/);
  assert.match(findStyleProblem("<p>Chiudi gli occhi e...</p>")!, /apertura/);
  assert.equal(findStyleProblem("<p>Il Bhutan misura la felicità dal 1972.</p>"), null);
});

test("titoli: devono nominare la meta ed essere scritti in italiano corretto", () => {
  // Titoli realmente pubblicati nel dicembre 2026.
  assert.match(findTitleProblem("Il silenzio che misura lo spazio: traversata nomade tra steppe", "Mongolia")!, /non nomina/);
  assert.match(findTitleProblem("Bhutan: Il Regno Sospeso Tra Nuvole e Opulenza", "Bhutan")!, /Destinazione: frase/);
  assert.match(findTitleProblem("Oltre il Neon: Viaggio Esclusivo nel Cuore Sofisticato di Tokyo", "Tokyo")!, /Maiuscole/);
  assert.match(findTitleProblem("Tra la giurisdizione del *Pura Vida* in Costa Rica", "Costa Rica")!, /simboli/);
  // Titoli buoni.
  for (const [title, dest] of [
    ["Tre giorni a Lisbona spendendo poco: cosa vedere e dove risparmiare", "Lisbona"],
    ["Quanto costa davvero una settimana in Islanda?", "Islanda"],
    ["In Slovenia con i bambini: laghi, grotte e castelli", "Slovenia"],
    ["Petra oltre il Tesoro: cosa vedere in Giordania in una settimana", "Petra e Giordania"],
    ["Perché andare in Perù fuori stagione conviene", "Perù"],
  ]) {
    assert.equal(findTitleProblem(title, dest), null, title);
  }
});

test("ogni struttura contiene i blocchi utili e titoli grammaticali", () => {
  for (const layout of ARTICLE_LAYOUTS) {
    const skeleton = layout.skeleton("Parigi", "fuga romantica");
    for (const block of ["IMG_LANDMARK", "IMG_ACTIVITY", "IMG_FOOD", "Informazioni pratiche", "Errori da evitare", "Domande frequenti"]) {
      assert.ok(skeleton.includes(block), `${layout.key}: manca ${block}`);
    }
    assert.ok(!skeleton.includes("per un fuga"), layout.key);
  }
});

test("corregge i titoli di sezione sgrammaticati già pubblicati, e solo quelli", () => {
  assert.equal(fixLegacyHeading("<h2>Perché scegliere Bali per un ecoturismo</h2><p>per un ecoturismo</p>", "ecoturismo"), "<h2>Perché scegliere Bali per un viaggio di ecoturismo</h2><p>per un ecoturismo</p>");
  assert.equal(fixLegacyHeading("<h2>Perché scegliere Londra per un per famiglie</h2>", "per famiglie"), "<h2>Perché scegliere Londra per un viaggio in famiglia</h2>");
  assert.equal(fixLegacyHeading("<h2>Quando andare</h2>", "ecoturismo"), "<h2>Quando andare</h2>");
  assert.equal(themePhrase("tema nuovo"), "un viaggio (tema nuovo)");
});

test("indice e domande frequenti", () => {
  const result = enhanceArticleHtml("<h2>Quando andare</h2><h2>Quando andare</h2><h3>Quanti giorni a <em>Roma</em>?</h3><p>Tre &amp; mezzo.</p><h3>Giorno 1</h3><p>x</p>");
  assert.deepEqual(result.toc.map((t) => t.id), ["s-quando-andare", "s-quando-andare-2"]);
  assert.deepEqual(result.faq, [{ question: "Quanti giorni a Roma?", answer: "Tre & mezzo." }]);
  assert.equal(enhanceArticleHtml(result.html).html, result.html, "riapplicarla non cambia nulla");
});

test("i dati per Google non possono chiudere il tag script", () => {
  const out = jsonLdString({ name: "</script><script>alert(1)</script>" });
  assert.ok(!out.includes("<"));
  assert.equal(JSON.parse(out).name, "</script><script>alert(1)</script>");
});

test("correlati: stessa meta, poi stesso tema, poi i più recenti", () => {
  const card = (slug: string, destination: string, vibe: string): ArticleCard => ({
    slug, destination, vibe, title: slug, coverImageUrl: null, description: "", scores: defaultInterestScores(), publishedAt: 0, updatedAt: 0,
  });
  const cards = [card("a", "Oslo", "lusso"), card("b", "Roma", "weekend"), card("me", "Parigi", "weekend"), card("c", "Parigi", "lusso")];
  assert.deepEqual(pickRelated(cards, cards[2]).map((c) => c.slug), ["c", "b", "a"]);
});
