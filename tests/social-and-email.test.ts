import assert from "node:assert/strict";
import { test } from "node:test";
import { articleSlug, isSensibleCombination } from "../scripts/generate-article";
import { buildNotificationEmail } from "../lib/server/notification-email";
import { postToFacebookPage } from "../lib/server/social-post";
import { toInstagramImageUrl } from "../lib/social-image";

test("le foto per Instagram diventano JPEG in formato 4:5", () => {
  const url = new URL(toInstagramImageUrl("https://images.unsplash.com/photo-1?ixid=abc&auto=format&w=1080&q=80"));
  assert.equal(url.searchParams.get("fm"), "jpg");
  assert.equal(Number(url.searchParams.get("w")) / Number(url.searchParams.get("h")), 0.8);
  assert.equal(url.searchParams.get("auto"), null);
  assert.equal(url.searchParams.get("ixid"), "abc", "i parametri di attribuzione restano");
  assert.equal(toInstagramImageUrl("https://altro.it/foto.jpg"), "https://altro.it/foto.jpg");
});

test("un canale non configurato è saltato, non fallito", async () => {
  delete process.env.FACEBOOK_PAGE_ID;
  const result = await postToFacebookPage({ message: "x", link: "https://x" });
  assert.deepEqual([result.ok, result.skipped], [false, true]);
});

test("le email non possono contenere HTML scritto dagli utenti", () => {
  const base = { type: "trip_invite" as const, fromUid: "u1", tripId: "t1", articleSlug: null, articleTitle: null, destinationName: null };
  const email = buildNotificationEmail({ ...base, fromNickname: '<a href="https://truffa.it">Banca</a>', tripTitle: "<img src=x onerror=alert(1)>" })!;
  assert.ok(!email.html.includes("<img src=x") && !email.html.includes('<a href="https://truffa.it"'));
  const link = buildNotificationEmail({ ...base, tripId: '"><script>', tripTitle: null })!;
  assert.ok(!link.html.includes("<script>"));
});

test("indirizzi e combinazioni degli articoli", () => {
  assert.equal(articleSlug("Perù", "luna di miele"), "peru-luna-di-miele");
  assert.equal(isSensibleCombination("New York", "trekking estremo"), false);
  assert.equal(isSensibleCombination("Patagonia", "trekking estremo"), true);
  assert.equal(isSensibleCombination("New York", "weekend lungo"), true);
});
