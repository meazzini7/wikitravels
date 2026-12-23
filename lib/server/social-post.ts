import "server-only";
import { getInstagramCredentials } from "./instagram-token";
import { toInstagramImageUrl } from "../social-image";

const GRAPH_VERSION = "v21.0";

// `skipped`: canale non configurato. Non è un guasto (non si può sistemare
// ritentando), quindi non deve far risultare fallito il job.
export type SocialPostResult = { ok: boolean; skipped?: boolean; error?: string };

// Pubblica un post sulla Pagina Facebook. Richiede FACEBOOK_PAGE_ID e un
// token della Pagina di lunga durata (generato una tantum da Graph API
// Explorer, vedi .env.example). Un fallimento qui non deve mai bloccare la
// generazione dell'articolo: il chiamante logga/espone l'errore ma l'esito
// dell'articolo resta comunque positivo. Il motivo del fallimento viene
// restituito (non solo loggato) così da poterlo vedere anche solo aprendo
// la risposta JSON del cron nel browser, senza dover aprire i log di Vercel.
export async function postToFacebookPage({ message, link }: { message: string; link: string }): Promise<SocialPostResult> {
  const pageId = process.env.FACEBOOK_PAGE_ID;
  const token = process.env.FACEBOOK_PAGE_ACCESS_TOKEN;
  if (!pageId || !token) {
    const error = "FACEBOOK_PAGE_ID o FACEBOOK_PAGE_ACCESS_TOKEN non configurate (variabili su Vercel / secrets su GitHub).";
    console.warn(error);
    return { ok: false, skipped: true, error };
  }

  try {
    const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${pageId}/feed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, link, access_token: token }),
    });
    if (!res.ok) {
      const text = await res.text();
      console.error("Pubblicazione su Facebook fallita:", text);
      return { ok: false, error: text };
    }
    return { ok: true };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    console.error("Errore durante la pubblicazione su Facebook:", err);
    return { ok: false, error };
  }
}

// Pubblica una foto (con didascalia) sull'account Instagram collegato,
// via "Instagram API with Instagram Login" (non richiede una Pagina
// Facebook collegata). Richiede il collegamento fatto da
// /admin/instagram-connect (vedi instagram-token.ts). Due passaggi: crea il
// "contenitore" media, poi lo pubblica.
export async function postToInstagram({ imageUrl, caption }: { imageUrl: string; caption: string }): Promise<SocialPostResult> {
  // Collegamento salvato da /admin/instagram-connect (rinnovato in automatico
  // ogni mese), oppure le variabili d'ambiente come ripiego manuale.
  const creds = await getInstagramCredentials({ refresh: true });
  if (!creds) {
    const error = "Instagram non collegato: apri /admin/instagram-connect per collegarlo.";
    console.warn(error);
    return { ok: false, skipped: true, error };
  }
  const { userId, token } = creds;

  try {
    const createRes = await fetch(`https://graph.instagram.com/${GRAPH_VERSION}/${userId}/media`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image_url: toInstagramImageUrl(imageUrl), caption, access_token: token }),
    });
    const createData = await createRes.json();
    if (!createRes.ok || !createData.id) {
      console.error("Creazione contenitore media Instagram fallita:", createData);
      return { ok: false, error: JSON.stringify(createData) };
    }

    // Instagram scarica ed elabora l'immagine in background: pubblicare
    // subito dopo la creazione del contenitore spesso fallisce con "Media
    // ID is not available" perché non è ancora pronto. Si attende che
    // status_code diventi FINISHED (poll ogni 2s, max ~16s: la route del
    // cron ha un limite di 60s totali, quindi non si può aspettare troppo)
    // prima di procedere alla pubblicazione.
    let ready = false;
    for (let attempt = 0; attempt < 8; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      const statusRes = await fetch(
        `https://graph.instagram.com/${GRAPH_VERSION}/${createData.id}?fields=status_code&access_token=${token}`
      );
      const statusData = await statusRes.json();
      if (statusData.status_code === "FINISHED") {
        ready = true;
        break;
      }
      if (statusData.status_code === "ERROR") {
        console.error("Elaborazione media Instagram fallita:", statusData);
        return { ok: false, error: JSON.stringify(statusData) };
      }
    }
    if (!ready) {
      const error = "Il media Instagram non è risultato pronto (status FINISHED) entro il tempo massimo di attesa.";
      console.error(error);
      return { ok: false, error };
    }

    const publishRes = await fetch(`https://graph.instagram.com/${GRAPH_VERSION}/${userId}/media_publish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ creation_id: createData.id, access_token: token }),
    });
    if (!publishRes.ok) {
      const text = await publishRes.text();
      console.error("Pubblicazione su Instagram fallita:", text);
      return { ok: false, error: text };
    }
    return { ok: true };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    console.error("Errore durante la pubblicazione su Instagram:", err);
    return { ok: false, error };
  }
}
