// Installation guidée : compile le serveur, demande les identifiants, écrit .env, l'enregistre dans Claude Code.
// Usage : node setup.mjs   (ou double-clic sur installer.bat). Option : --sans-claude (n'enregistre pas le serveur).
import { execSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const envFile = join(dir, ".env");
const entree = join(dir, "dist", "src", "index.js");

const run = (cmd) => execSync(cmd, { cwd: dir, stdio: "inherit" });

if (!existsSync(entree)) {
  console.log("Installation des composants (1 à 2 minutes)...");
  run("npm install");
  run("npm run build");
}

// Valeurs déjà saisies : Entrée les conserve.
const actuel = {};
if (existsSync(envFile)) {
  for (const l of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = /^([A-Z_]+)=(.*)$/.exec(l);
    if (m) actuel[m[1]] = m[2];
  }
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
const lignes = rl[Symbol.asyncIterator](); // garde aussi les lignes collées d'un coup
let muet = false;
// Masque la saisie des mots de passe et clés.
rl._writeToOutput = (s) => rl.output.write(muet ? (s.includes("\n") ? "\n" : "") : s);

async function demander(cle, question, secret = false) {
  const garde = actuel[cle] ? " (déjà renseigné, Entrée pour garder)" : " (Entrée pour ignorer)";
  process.stdout.write(`\n${question}${garde}\n> `);
  muet = secret;
  const r = ((await lignes.next()).value ?? "").trim();
  muet = false;
  return r || actuel[cle] || "";
}

console.log("=== Champollion : configuration ===");
console.log("Tes identifiants restent dans le fichier .env de ce dossier, sur ton ordinateur.");

const v = {
  ENT_USER: await demander("ENT_USER", "Identifiant de l'ENT (celui de la page de connexion de l'université) :"),
  ENT_PASSWORD: await demander("ENT_PASSWORD", "Mot de passe de l'ENT :", true),
  BM_API_KEY: await demander("BM_API_KEY", "Clé d'API de la messagerie Hexagone (BlueMind > Préférences > Clé d'API) :", true),
  EDT_ICS: await demander("EDT_ICS", "Emploi du temps : lien « Copier URL » d'ADE, ou chemin d'un fichier .ics :"),
};
rl.close();

const defauts = {
  CAS_URL: "https://auth.univ-jfc.fr/cas",
  MOODLE_URL: "https://moodle.univ-jfc.fr",
  BM_URL: "https://mail.univ-jfc.fr",
  ENT_URL: "https://ent.univ-jfc.fr",
};
const toutes = { ...defauts, ...Object.fromEntries(Object.keys(defauts).filter((k) => actuel[k]).map((k) => [k, actuel[k]])), ...v };
writeFileSync(envFile, Object.entries(toutes).map(([k, x]) => `${k}=${x}`).join("\n") + "\n");
console.log("\nFichier .env écrit.");

const cmd = `claude mcp add champollion --scope user -- node "${entree}"`;
if (process.argv.includes("--sans-claude")) {
  console.log(`Pour l'enregistrer dans Claude Code :\n${cmd}`);
} else {
  try {
    try { execSync("claude mcp remove champollion --scope user", { stdio: "ignore" }); } catch { /* pas encore enregistré */ }
    run(cmd);
    console.log("\nTerminé. Redémarre Claude Code, puis demande par exemple : « quels sont mes cours aujourd'hui ? »");
  } catch {
    console.log(`\nImpossible d'enregistrer automatiquement. Tape cette commande toi-même :\n${cmd}`);
  }
}
