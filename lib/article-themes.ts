// I "temi" (tipi di viaggio) degli articoli e il modo corretto di nominarli in
// una frase italiana. Prima i titoli di sezione univano "per un" all'etichetta
// così com'è, con risultati come "per un fuga romantica" o "per un per famiglie".

const THEME_PHRASES: Record<string, string> = {
  "guida segreta": "un viaggio fuori dai soliti giri",
  "viaggio low cost": "un viaggio low cost",
  "itinerario di lusso": "un viaggio di lusso",
  "nomadi digitali": "lavorare da remoto",
  "per famiglie": "un viaggio in famiglia",
  "avventura on the road": "un viaggio on the road",
  "fuga romantica": "una fuga romantica",
  "viaggio in solitaria": "un viaggio in solitaria",
  "tour enogastronomico": "un viaggio enogastronomico",
  "trekking estremo": "un viaggio di trekking",
  "viaggio zaino in spalla": "un viaggio zaino in spalla",
  "luna di miele": "la luna di miele",
  ecoturismo: "un viaggio di ecoturismo",
  "weekend lungo": "un weekend lungo",
  "viaggio spirituale": "un viaggio spirituale",
};

// Etichette brevi mostrate ai lettori (filtri, schede).
const THEME_LABELS: Record<string, string> = {
  "guida segreta": "Fuori rotta",
  "viaggio low cost": "Low cost",
  "itinerario di lusso": "Lusso",
  "nomadi digitali": "Lavoro da remoto",
  "per famiglie": "In famiglia",
  "avventura on the road": "On the road",
  "fuga romantica": "Romantico",
  "viaggio in solitaria": "In solitaria",
  "tour enogastronomico": "Cibo e vino",
  "trekking estremo": "Trekking",
  "viaggio zaino in spalla": "Zaino in spalla",
  "luna di miele": "Luna di miele",
  ecoturismo: "Ecoturismo",
  "weekend lungo": "Weekend",
  "viaggio spirituale": "Spirituale",
};

export function themePhrase(theme: string): string {
  return THEME_PHRASES[theme] ?? `un viaggio (${theme})`;
}

export function themeLabel(theme: string): string {
  return THEME_LABELS[theme] ?? theme.charAt(0).toUpperCase() + theme.slice(1);
}

// Corregge al volo il titolo di sezione sgrammaticato negli articoli già
// pubblicati ("Perché scegliere Bali per un fuga romantica"), senza doverli
// riscrivere. Non tocca nient'altro.
export function fixLegacyHeading(html: string, theme: string): string {
  const phrase = THEME_PHRASES[theme];
  if (!phrase) return html;
  const escaped = theme.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return html.replace(new RegExp(`(<h2[^>]*>\\s*Perché scegliere [^<]*?) per un ${escaped}(\\s*</h2>)`, "i"), `$1 per ${phrase}$2`);
}
