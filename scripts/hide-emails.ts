/**
 * Toglie l'email dai profili pubblici (users/{uid}), dove le prime versioni del
 * portale la salvavano: quei documenti sono leggibili da chiunque.
 *
 * Non si perde nulla: l'indirizzo resta in Firebase Authentication (da cui il
 * sito lo legge per le notifiche) e, per sicurezza, ne viene conservata una
 * copia in users/{uid}/private/account, che le regole del database rendono
 * illeggibile a tutti tranne che al server. Si può rieseguire senza danni.
 *
 * Uso: a mano da GitHub Actions, job "nascondi-email".
 */

import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "../lib/firebase-admin";

export async function hidePublicEmails(): Promise<number> {
  const db = getAdminDb();
  const snap = await db.collection("users").select("email").get();
  const exposed = snap.docs.filter((d) => typeof d.data().email === "string");
  for (const user of exposed) {
    const batch = db.batch();
    if (user.data().email) batch.set(user.ref.collection("private").doc("account"), { email: user.data().email }, { merge: true });
    batch.update(user.ref, { email: FieldValue.delete() });
    await batch.commit();
  }
  return exposed.length;
}
