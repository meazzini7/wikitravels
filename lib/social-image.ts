// Instagram accetta solo immagini JPEG con proporzioni tra 4:5 e 1.91:1. Le foto
// di Unsplash possono essere più larghe, o arrivare in un formato che Instagram
// non legge ("The aspect ratio is not supported"): si chiede a Unsplash, con i
// parametri del suo indirizzo, un ritaglio 4:5 in JPEG. È anche il formato che
// occupa più schermo nel feed.
export function toInstagramImageUrl(imageUrl: string): string {
  let url: URL;
  try {
    url = new URL(imageUrl);
  } catch {
    return imageUrl;
  }
  if (url.hostname !== "images.unsplash.com") return imageUrl;
  url.searchParams.delete("auto");
  url.searchParams.set("fm", "jpg");
  url.searchParams.set("q", "85");
  url.searchParams.set("w", "1080");
  url.searchParams.set("h", "1350");
  url.searchParams.set("fit", "crop");
  url.searchParams.set("crop", "entropy");
  return url.toString();
}
