import { NextRequest, NextResponse } from "next/server";
import { getAdminAuth, getAdminDb } from "@/lib/firebase-admin";
import { reserveEmailQuota, sendNotificationEmailByUid } from "@/lib/server/notification-email";
import type { Notification } from "@/lib/types";

// Solo le notifiche che nascono dall'azione di un utente ("dream_article" la
// invia direttamente il generatore di articoli, lato server).
const USER_NOTIFICATION_TYPES: Notification["type"][] = ["follow", "trip", "dream_trip", "trip_invite"];

// Il portale non è un'app e non può mandare push notification: ogni notifica
// in-app passa anche da qui per avvisare l'utente via email.
//
// Chi chiama può scegliere solo il destinatario e il tipo di notifica: mittente
// e nickname si ricavano dal suo account, il titolo del viaggio dal database, e
// un viaggio non suo viene rifiutato. Così nessuno può spedire messaggi a
// piacere, o a nome di altri, dall'indirizzo di WikiTravels.
export async function POST(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  let senderUid: string;
  try {
    senderUid = (await getAdminAuth().verifyIdToken(token)).uid;
  } catch {
    return NextResponse.json({ error: "Token non valido" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const targetUid = body?.targetUid;
  const type = body?.type as Notification["type"];
  if (typeof targetUid !== "string" || !/^[\w-]{1,128}$/.test(targetUid) || !USER_NOTIFICATION_TYPES.includes(type)) {
    return NextResponse.json({ error: "Richiesta non valida" }, { status: 400 });
  }
  if (targetUid === senderUid) return NextResponse.json({ ok: true, skipped: true });

  const db = getAdminDb();
  let trip: { id: string; title: string } | null = null;
  if (type !== "follow") {
    const tripId = body?.tripId;
    if (typeof tripId !== "string" || !/^[\w-]{1,128}$/.test(tripId)) {
      return NextResponse.json({ error: "Viaggio mancante" }, { status: 400 });
    }
    const snap = await db.collection("trips").doc(tripId).get();
    if (!snap.exists || snap.data()?.authorId !== senderUid) {
      return NextResponse.json({ error: "Viaggio non trovato" }, { status: 403 });
    }
    trip = { id: tripId, title: String(snap.data()?.title ?? "") };
  }

  if (!(await reserveEmailQuota(senderUid))) {
    return NextResponse.json({ error: "Troppe notifiche per oggi" }, { status: 429 });
  }

  const sender = (await db.collection("users").doc(senderUid).get()).data();
  await sendNotificationEmailByUid(targetUid, {
    type,
    fromUid: senderUid,
    fromNickname: typeof sender?.nickname === "string" ? sender.nickname : null,
    tripId: trip?.id ?? null,
    tripTitle: trip?.title ?? null,
    articleSlug: null,
    articleTitle: null,
    destinationName: typeof body?.destinationName === "string" ? body.destinationName : null,
  });
  return NextResponse.json({ ok: true });
}
