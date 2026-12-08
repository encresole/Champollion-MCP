import { simpleParser } from "mailparser";

export interface MailConf {
  base: string; // ex. https://mail.univ-jfc.fr
  key: string; // API key BlueMind
}

async function api(c: MailConf, path: string, init: RequestInit = {}) {
  const r = await fetch(`${c.base}/api${path}`, {
    ...init,
    headers: { "X-BM-ApiKey": c.key, accept: "*/*", "content-type": "application/json" },
  });
  if (!r.ok) throw new Error(`BlueMind ${r.status} sur ${path}`);
  return r;
}

async function racine(c: MailConf) {
  const me = (await (await api(c, "/auth")).json()) as { uid: string; domainUid: string };
  return `${me.domainUid}/user.${me.uid}`;
}

async function dossierUid(c: MailConf, nom: string) {
  const f = (await (await api(c, `/mail_folders/${await racine(c)}/byName/${encodeURIComponent(nom)}`)).json()) as { uid: string };
  return f.uid;
}

interface Item {
  flags: string[];
  value: { imapUid: number; body: { subject?: string; date?: number; recipients?: { kind: string; address: string }[] } };
}

// _sorted sans critère : du plus récent au plus ancien ; le filtre mustNot exclut les mails lus.
const ids = async (c: MailConf, f: string, nonLus: boolean) =>
  (await (await api(c, `/mail_items/${f}/_sorted`, { method: "POST", body: JSON.stringify(nonLus ? { filter: { mustNot: ["Seen"] } } : {}) })).json()) as number[];

export interface ListeOpts {
  limite: number;
  nonLus?: boolean;
  dossier?: string;
  recherche?: string;
}

export async function mailLister(c: MailConf, o: ListeOpts) {
  const f = await dossierUid(c, o.dossier ?? "INBOX");
  const tous = await ids(c, f, !!o.nonLus);
  // shortcut: la recherche porte sur les 200 plus récents seulement, upgrade vers _search BlueMind si trop limité.
  const cible = tous.slice(0, o.recherche ? 200 : o.limite);
  if (!cible.length) return [];
  const items = (await (await api(c, `/mail_items/${f}/_mgetById`, { method: "POST", body: JSON.stringify(cible) })).json()) as Item[];
  const q = o.recherche?.toLowerCase();
  return items
    .map((it) => ({
      uid: it.value.imapUid,
      de: it.value.body.recipients?.find((r) => r.kind === "Originator")?.address ?? "",
      sujet: it.value.body.subject ?? "",
      date: it.value.body.date ? new Date(it.value.body.date).toISOString() : "",
      lu: it.flags.includes("Seen"),
    }))
    .filter((m) => !q || `${m.sujet} ${m.de}`.toLowerCase().includes(q))
    .slice(0, o.limite);
}

export async function mailCompter(c: MailConf) {
  const f = await dossierUid(c, "INBOX");
  const [total, nonLus] = await Promise.all([ids(c, f, false), ids(c, f, true)]);
  return { total: total.length, non_lus: nonLus.length };
}

export async function mailDossiers(c: MailConf) {
  const l = (await (await api(c, `/mail_folders/${await racine(c)}/_all`)).json()) as { value: { fullName: string } }[];
  return l.map((d) => d.value.fullName);
}

// Mails HTML seuls : mailparser ne fournit pas de texte, on retire les balises.
const htmlEnTexte = (h: string) =>
  h
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();

export async function mailLire(c: MailConf, uid: number, dossier = "INBOX") {
  const f = await dossierUid(c, dossier);
  const p = await simpleParser(Buffer.from(await (await api(c, `/mail_items/${f}/eml/${uid}`)).arrayBuffer()));
  return {
    de: p.from?.text ?? "",
    a: p.to ? [p.to].flat().map((t) => t.text).join(", ") : "",
    sujet: p.subject ?? "",
    date: p.date?.toISOString() ?? "",
    pieces_jointes: p.attachments.map((a) => ({ nom: a.filename ?? "", taille: a.size })),
    texte: (p.text ?? (p.html ? htmlEnTexte(p.html) : "")).slice(0, 20000),
  };
}
