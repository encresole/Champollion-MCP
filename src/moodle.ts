import { Session } from "./cas.js";

export interface MoodleConf {
  base: string; // ex. https://moodle.univ-jfc.fr
  cas: string; // ex. https://auth.univ-jfc.fr/cas
  user: string;
  pass: string;
}

const sesskeys = new WeakMap<Session, string>();
const SK = /"sesskey":"([^"]+)"/;

async function ouvrir(s: Session, c: MoodleConf, force = false) {
  const cache = sesskeys.get(s);
  if (cache && !force) return cache;
  const start = `${c.cas}/login?service=${encodeURIComponent(`${c.base}/login/index.php?authCAS=CAS`)}`;
  let page = await s.casLogin(start, c.user, c.pass);
  let sesskey = SK.exec(page.text)?.[1];
  if (!sesskey) sesskey = SK.exec((page = await s.request(`${c.base}/my/`)).text)?.[1];
  if (!sesskey) throw new Error("sesskey Moodle introuvable (connexion échouée ?)");
  sesskeys.set(s, sesskey);
  return sesskey;
}

async function ajax<T>(s: Session, c: MoodleConf, methodname: string, args: object, retry = true): Promise<T> {
  const sesskey = await ouvrir(s, c);
  const res = await s.request(`${c.base}/lib/ajax/service.php?sesskey=${sesskey}&info=${methodname}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify([{ index: 0, methodname, args }]),
  });
  let r: { error: boolean; data?: T } | undefined;
  try { r = JSON.parse(res.text)?.[0]; } catch { /* réponse non JSON : session expirée */ }
  if (!r || r.error || r.data === undefined) {
    if (retry) { await ouvrir(s, c, true); return ajax(s, c, methodname, args, false); }
    throw new Error(`réponse Moodle invalide pour ${methodname}`);
  }
  return r.data;
}

export async function moodleCours(s: Session, c: MoodleConf) {
  const d = await ajax<{ courses: { id: number; fullname: string; viewurl: string }[] }>(s, c, "core_course_get_enrolled_courses_by_timeline_classification", {
    offset: 0, limit: 0, classification: "all", sort: "fullname", customfieldname: "", customfieldvalue: "",
  });
  return d.courses.map((k) => ({ id: k.id, nom: k.fullname, url: k.viewurl }));
}

export async function moodleDevoirs(s: Session, c: MoodleConf, jours: number) {
  const now = Math.floor(Date.now() / 1000);
  const d = await ajax<{ events: { name: string; timesort: number; url: string; course?: { fullname: string }; action?: { name: string; actionable: boolean } }[] }>(
    s, c, "core_calendar_get_action_events_by_timesort", { timesortfrom: now - 86400, timesortto: now + jours * 86400, limitnum: 50 },
  );
  return d.events.map((e) => ({
    nom: e.name,
    cours: e.course?.fullname.trim() ?? "",
    echeance: new Date(e.timesort * 1000).toISOString(),
    action: e.action?.name ?? "",
    url: e.url,
  }));
}

export async function moodleContenu(s: Session, c: MoodleConf, coursId: number) {
  const d = JSON.parse(await ajax<string>(s, c, "core_courseformat_get_state", { courseid: coursId })) as {
    section: { id: string; number: number; title: string; visible: boolean }[];
    cm: { name: string; modname: string; url?: string; sectionid: string; uservisible: boolean }[];
  };
  return d.section
    .filter((sec) => sec.visible)
    .map((sec) => ({
      section: sec.title,
      activites: d.cm.filter((m) => m.sectionid === sec.id && m.uservisible).map((m) => ({ nom: m.name, type: m.modname, url: m.url ?? "" })),
    }));
}

export async function moodleMessagesNonLus(s: Session, c: MoodleConf) {
  const d = await ajax<{ favourites: number; types: Record<string, number> }>(s, c, "core_message_get_unread_conversation_counts", {});
  return { total: d.favourites + Object.values(d.types).reduce((a, b) => a + b, 0), detail: d };
}

const texte = (h: string) => h.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

export async function moodleNotes(s: Session, c: MoodleConf) {
  await ouvrir(s, c);
  const page = await s.request(`${c.base}/grade/report/overview/index.php`);
  const table = /<table[^>]*id="overview-grade"[\s\S]*?<\/table>/.exec(page.text)?.[0];
  if (!table) throw new Error("tableau des notes introuvable");
  return [...table.matchAll(/<tr[\s\S]*?<\/tr>/g)]
    .map((r) => [...r[0].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((m) => texte(m[1])))
    .filter((cells) => cells.length >= 2 && cells[0] !== "Nom du cours")
    .map(([cours, note]) => ({ cours, note }));
}
