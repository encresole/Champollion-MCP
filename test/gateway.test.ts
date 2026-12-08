import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { after, before, test } from "node:test";
import { Session } from "../src/cas.js";
import { moodleCours } from "../src/moodle.js";

// Faux CAS + faux Moodle sur le même hôte.
let srv: Server;
let base = "";
before(async () => {
  srv = createServer(async (req, res) => {
    const u = new URL(req.url!, base);
    const cookie = req.headers.cookie ?? "";
    if (u.pathname === "/cas/login" && req.method === "GET") {
      res.setHeader("content-type", "text/html");
      return void res.end(`<form><input value="E1S1" type="hidden" name="execution"></form>`);
    }
    if (u.pathname === "/cas/login" && req.method === "POST") {
      let body = "";
      for await (const c of req) body += c;
      const f = new URLSearchParams(body);
      if (f.get("password") !== "ok" || f.get("execution") !== "E1S1") return void res.writeHead(200).end("<form>refus</form>");
      res.writeHead(302, { location: `${base}/moodle/login/index.php?ticket=ST-1`, "set-cookie": "TGC=1; Path=/" }).end();
      return;
    }
    if (u.pathname === "/moodle/login/index.php") {
      res.writeHead(302, { location: `${base}/moodle/my/`, "set-cookie": "MoodleSession=m1; Path=/" }).end();
      return;
    }
    if (u.pathname === "/moodle/my/" && cookie.includes("MoodleSession=m1")) {
      return void res.end(`<script>M.cfg = {"sesskey":"abc123"}</script>`);
    }
    if (u.pathname === "/moodle/lib/ajax/service.php" && u.searchParams.get("sesskey") === "abc123" && cookie.includes("MoodleSession=m1")) {
      return void res.end(JSON.stringify([{ error: false, data: { courses: [{ id: 7, fullname: "Réseaux", viewurl: "http://x/course/view.php?id=7" }] } }]));
    }
    res.writeHead(403).end();
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
});
after(() => srv.close());

test("moodleCours : login CAS puis liste des cours", async () => {
  const cours = await moodleCours(new Session(), { base: `${base}/moodle`, cas: `${base}/cas`, user: "u", pass: "ok" });
  assert.deepEqual(cours, [{ id: 7, nom: "Réseaux", url: "http://x/course/view.php?id=7" }]);
});

test("moodleCours : mauvais mot de passe refusé", async () => {
  await assert.rejects(moodleCours(new Session(), { base: `${base}/moodle`, cas: `${base}/cas`, user: "u", pass: "non" }), /identifiants CAS refusés/);
});

test("mail : liste et lecture via l'API BlueMind", async () => {
  const { mailCompter, mailLire, mailLister } = await import("../src/mail.js");
  const bm = createServer(async (req, res) => {
    const p = req.url!.split("?")[0];
    if (req.headers["x-bm-apikey"] !== "k") return void res.writeHead(401).end();
    if (p === "/api/auth") return void res.end(JSON.stringify({ uid: "U", domainUid: "d.internal" }));
    if (p === "/api/mail_folders/d.internal/user.U/byName/INBOX") return void res.end(JSON.stringify({ uid: "F" }));
    if (p === "/api/mail_items/F/_sorted") {
      let b = "";
      for await (const c of req) b += c;
      return void res.end(JSON.parse(b).filter?.mustNot?.includes("Seen") ? "[2,1]" : "[3,2,1]");
    }
    if (p === "/api/mail_items/F/_mgetById") {
      let b = "";
      for await (const c of req) b += c;
      const ids = JSON.parse(b) as number[];
      return void res.end(JSON.stringify(ids.map((i) => ({ flags: i === 3 ? ["Seen"] : [], value: { imapUid: 100 + i, body: { subject: `s${i}`, date: 0, recipients: [{ kind: "Originator", address: "a@b.fr" }] } } }))));
    }
    if (p === "/api/mail_items/F/eml/103") return void res.end("From: A <a@b.fr>\r\nSubject: Salut\r\nDate: Thu, 01 Jan 1970 00:00:00 +0000\r\n\r\nCorps du mail");
    res.writeHead(404).end();
  });
  await new Promise<void>((r) => bm.listen(0, "127.0.0.1", r));
  const c = { base: `http://127.0.0.1:${(bm.address() as { port: number }).port}`, key: "k" };
  try {
    const l = await mailLister(c, { limite: 2 });
    assert.deepEqual(l.map((m) => [m.uid, m.sujet, m.lu]), [[103, "s3", true], [102, "s2", false]]);
    assert.equal((await mailLire(c, 103)).texte.trim(), "Corps du mail");
    assert.deepEqual((await mailLister(c, { limite: 5, nonLus: true })).map((m) => m.uid), [102, 101]);
    assert.deepEqual((await mailLister(c, { limite: 5, recherche: "s1" })).map((m) => m.uid), [101]);
    assert.deepEqual(await mailCompter(c), { total: 3, non_lus: 2 });
    await assert.rejects(mailLister({ ...c, key: "mauvaise" }, { limite: 1 }), /BlueMind 401/);
  } finally {
    bm.close();
  }
});

test("edt : lecture iCal, repliement de lignes, filtre de dates", async () => {
  const { writeFileSync, mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const ev = (d: string, titre: string) => `BEGIN:VEVENT\nUID:${d}\nDTSTART:${d}T091500Z\nDTEND:${d}T111500Z\nSUMMARY:${titre}\nLOCATION:A1\\,A2\nDESCRIPTION:\\nGraphes\\nDUPONT\n  Jean\\n(Exporté le:08/12/2026 17:13)\\n\nEND:VEVENT\n`;
  const f = `${mkdtempSync(`${tmpdir()}/edt`)}/c.ics`;
  writeFileSync(f, `BEGIN:VCALENDAR\n${ev("20261207", "Passé")}${ev("20261209", "TD")}${ev("20270101", "Loin")}END:VCALENDAR\n`);
  const { edt } = await import("../src/edt.js");
  const r = await edt([f], 7, new Date("2026-12-08T10:00:00Z"));
  assert.equal(r.length, 1);
  assert.deepEqual(r[0], { debut: "2026-12-09 10:15", fin: "2026-12-09 12:15", titre: "TD", lieu: "A1,A2", details: "Graphes | DUPONT Jean" });
});
