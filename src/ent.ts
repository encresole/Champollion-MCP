import { Session } from "./cas.js";

export interface EntConf {
  base: string; // ex. https://ent.univ-jfc.fr
  cas: string;
  user: string;
  pass: string;
}

const ENTITES: Record<string, string> = { amp: "&", quot: '"', eacute: "é", egrave: "è", agrave: "à", ecirc: "ê", ocirc: "ô", ccedil: "ç", icirc: "î", ucirc: "û", ugrave: "ù", acirc: "â" };
const decoder = (t: string) =>
  t.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&([a-z]+);/g, (m, n) => ENTITES[n] ?? m);

// Liste les outils du menu de l'ENT (tuiles du portail uPortal).
export async function entServices(s: Session, c: EntConf) {
  const retour = "/uPortal/Login?refUrl=/uPortal/f/services-perso-tab/normal/render.uP";
  const page = await s.casLogin(`${c.cas}/login?service=${encodeURIComponent(c.base + retour)}`, c.user, c.pass);
  const vus = new Set<string>();
  const out: { nom: string; url: string }[] = [];
  for (const [tag] of page.text.matchAll(/<a\b[^>]*class="app-link"[^>]*>/g)) {
    const href = /href="([^"]+)"/.exec(tag)?.[1];
    const nom = /(?:aria-label|title)="([^"]+)"/.exec(tag)?.[1];
    if (!href || !nom || href.startsWith("javascript:") || /Logout/.test(href)) continue;
    const url = new URL(decoder(href), c.base).href;
    if (!vus.has(url)) { vus.add(url); out.push({ nom: decoder(nom), url }); }
  }
  if (!out.length) throw new Error("aucun service trouvé (connexion échouée ?)");
  return out;
}
