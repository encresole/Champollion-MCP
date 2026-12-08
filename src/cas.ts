// Client HTTP avec cookies et connexion CAS (formulaire Apereo standard).
export class Session {
  // shortcut: cookies rangés par hôte seulement (ni path ni expiration), suffisant pour un CAS + un Moodle.
  private cookies = new Map<string, Map<string, string>>();

  private store(host: string, setCookies: string[]) {
    const jar = this.cookies.get(host) ?? new Map<string, string>();
    for (const c of setCookies) {
      const [pair, ...attrs] = c.split(";");
      const i = pair.indexOf("=");
      const name = pair.slice(0, i).trim();
      const value = pair.slice(i + 1).trim();
      const expired = attrs.some((a) => /^\s*max-age=0\s*$/i.test(a));
      if (expired || value === "") jar.delete(name);
      else jar.set(name, value);
    }
    this.cookies.set(host, jar);
  }

  private header(host: string) {
    return [...(this.cookies.get(host) ?? [])].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  async request(url: string, init: RequestInit = {}) {
    for (let i = 0; i < 15; i++) {
      const u = new URL(url);
      const res = await fetch(u, {
        ...init,
        redirect: "manual",
        headers: { ...(init.headers as Record<string, string>), cookie: this.header(u.host) },
      });
      this.store(u.host, res.headers.getSetCookie());
      const loc = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && loc) {
        url = new URL(loc, u).href;
        init = { method: "GET" };
        continue;
      }
      return { url: u.href, status: res.status, text: await res.text() };
    }
    throw new Error("trop de redirections");
  }

  // Ouvre startUrl ; si un login CAS s'interpose, soumet le formulaire. Renvoie la page finale.
  async casLogin(startUrl: string, user: string, pass: string) {
    const page = await this.request(startUrl);
    if (!/\/cas\/login/.test(page.url)) return page; // session CAS déjà ouverte
    const input = /<input[^>]*name="execution"[^>]*>/.exec(page.text)?.[0];
    const execution = input && /value="([^"]*)"/.exec(input)?.[1];
    if (!execution) throw new Error("formulaire CAS introuvable");
    const out = await this.request(page.url, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ username: user, password: pass, execution, _eventId: "submit", geolocation: "" }),
    });
    if (/\/cas\/login/.test(out.url)) throw new Error("identifiants CAS refusés");
    return out;
  }
}
