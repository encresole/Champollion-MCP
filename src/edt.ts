import { readFile } from "node:fs/promises";

export interface Cours {
  uid: string;
  debut: Date;
  fin: Date;
  titre: string;
  lieu: string;
  details: string;
}

const unesc = (s: string) => s.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1");

function date(v?: string) {
  const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(v ?? "");
  if (!m) throw new Error(`date iCal non gérée : ${v} (seul le format UTC « Z » est supporté)`);
  return new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`);
}

export function parseIcs(text: string): Cours[] {
  const out: Cours[] = [];
  for (const [, bloc] of text.replace(/\r?\n[ \t]/g, "").matchAll(/BEGIN:VEVENT\r?\n([\s\S]*?)END:VEVENT/g)) {
    const f: Record<string, string> = {};
    for (const l of bloc.split(/\r?\n/)) {
      const i = l.indexOf(":");
      if (i > 0) f[l.slice(0, i).split(";")[0]] = l.slice(i + 1);
    }
    out.push({
      uid: f.UID ?? "",
      debut: date(f.DTSTART),
      fin: date(f.DTEND),
      titre: unesc(f.SUMMARY ?? "").trim(),
      lieu: unesc(f.LOCATION ?? "").trim(),
      details: unesc(f.DESCRIPTION ?? "").replace(/\(Exporté le:[^)]*\)/, "").split("\n").map((x) => x.trim()).filter(Boolean).join(" | "),
    });
  }
  return out;
}

const local = (d: Date) => d.toLocaleString("sv-SE", { timeZone: "Europe/Paris" }).slice(0, 16);

async function lireUrl(url: string) {
  const r = await fetch(url);
  const t = await r.text();
  // Le message d'erreur ne cite pas l'URL : elle contient un jeton secret.
  if (!r.ok || !t.includes("BEGIN:VCALENDAR")) throw new Error(`lien d'emploi du temps invalide ou expiré (HTTP ${r.status}) : refais « Copier URL » dans ADE`);
  return t;
}

// sources : chemins de fichiers .ics ou URLs. shortcut: un fichier exporté est un instantané, à ré-exporter pour le mettre à jour.
export async function edt(sources: string[], jours: number, now = new Date()) {
  const parUid = new Map<string, Cours>();
  for (const s of sources) {
    const txt = /^https?:\/\//.test(s) ? await lireUrl(s) : await readFile(s, "utf8");
    for (const c of parseIcs(txt)) parUid.set(c.uid || `${s}${c.debut.toISOString()}`, c);
  }
  // shortcut: début de journée en UTC (jusqu'à 1 h d'écart avec Paris).
  const debut = new Date(`${now.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" })}T00:00:00Z`);
  const fin = new Date(now.getTime() + jours * 86400000);
  return [...parUid.values()]
    .filter((c) => c.fin >= debut && c.debut < fin)
    .sort((a, b) => a.debut.getTime() - b.debut.getTime())
    .map((c) => ({ debut: local(c.debut), fin: local(c.fin), titre: c.titre, lieu: c.lieu, details: c.details }));
}
