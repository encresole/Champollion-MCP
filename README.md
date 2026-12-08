# Champollion-MCP

Serveur MCP (TypeScript, `@modelcontextprotocol/sdk`) qui rassemble l'ENT, Moodle, la messagerie Hexagone et l'emploi du temps de l'Institut National Universitaire Champollion derrière une seule passerelle. Une IA compatible MCP peut ainsi lire ces informations pour toi.

Tous les outils sont en **lecture seule** : rien n'est envoyé, supprimé ni modifié.

## Outils

| Outil | Rôle |
|---|---|
| `mail_lister` | Mails Hexagone, du plus récent au plus ancien. Filtres : `non_lus`, `dossier`, `recherche` (sujet ou expéditeur, sur les 200 plus récents) |
| `mail_compter` | Nombre de mails et de non lus |
| `mail_dossiers` | Dossiers de la messagerie |
| `mail_lire` | Lit un mail (expéditeur, texte, pièces jointes) |
| `moodle_cours` | Cours Moodle |
| `moodle_devoirs` | Devoirs et échéances à venir |
| `moodle_contenu` | Sections et activités d'un cours |
| `moodle_notes` | Notes affichées dans Moodle |
| `moodle_messages_non_lus` | Messages Moodle non lus |
| `edt` | Emploi du temps (lien ou fichier iCal d'ADE) |
| `ent_services` | Services du menu de l'ENT, avec leurs liens |

## Installation guidée (pour tout le monde)

Prérequis : [Node.js](https://nodejs.org) (version « LTS ») et Claude Code.

1. Télécharge ce dossier sur ton ordinateur.
2. Double-clique sur **`installer.bat`**. Il installe, puis pose 4 questions.
3. Réponds-y :
   - **Identifiant et mot de passe de l'ENT** : ceux de la page de connexion de l'université.
   - **Clé d'API Hexagone** : clique sur ton nom en haut à droite > Préférences > Mon compte > Sécurité > « Générer une clé d'API ». Donne un libellé (par exemple `MCP_Server`), clique « Générer » et copie la clé tout de suite : elle ne sera plus affichable ensuite.

     ![Menu utilisateur](docs/2-hexagone-menu.png)
     ![Sécurité](docs/3-hexagone-securite.png)
     ![Libellé](docs/4-hexagone-cle-libelle.png)
     ![Clé générée](docs/5-hexagone-cle-valeur.png)
   - **Emploi du temps** : dans l'ENT, ouvre « Mon emploi du temps », clique sur l'icône d'export (dossier avec une flèche), mets une **date de fin lointaine** (par exemple dans 6 mois), clique « Générer URL », copie le lien affiché et colle-le. Il est relu à chaque demande : l'emploi du temps reste à jour.

     ![Emploi du temps](docs/6-edt-semaine.png)
     ![Export](docs/7-edt-export.png)
     ![URL générée](docs/8-edt-url.png)
4. Redémarre Claude Code et demande par exemple : « quels sont mes cours aujourd'hui ? » ou « mes mails non lus ».

Tes réponses restent dans le fichier `.env` de ce dossier, sur ton ordinateur. Pour les modifier, relance `installer.bat` : Entrée garde les valeurs actuelles. Après un changement du `.env`, reconnecte le serveur (`/mcp` dans Claude Code).

## Installation manuelle

1. `npm install && npm run build`
2. Copie `.env.example` vers `.env` et remplis-le (le fichier est ignoré par Git) :

   | Variable | Contenu |
   |---|---|
   | `ENT_USER`, `ENT_PASSWORD` | identifiants de l'ENT (connexion CAS, aussi utilisée pour Moodle) |
   | `BM_API_KEY` | clé d'API Hexagone |
   | `EDT_ICS` | lien ou chemin d'un fichier `.ics` d'ADE ; plusieurs séparés par `;` |
   | `CAS_URL`, `MOODLE_URL`, `BM_URL`, `ENT_URL` | adresses des services (valeurs par défaut dans `.env.example`) |

3. Enregistre le serveur : `claude mcp add champollion --scope user -- node "<chemin du dossier>\dist\src\index.js"`

### Autres clients MCP

Le serveur parle en stdio : Claude Desktop, Cursor, VS Code, Gemini CLI et d'autres clients locaux peuvent le lancer avec cette configuration (non testé hors Claude Code) :

```json
{ "mcpServers": { "champollion": {
  "command": "node",
  "args": ["<chemin du dossier>\\dist\\src\\index.js"]
} } }
```

Les applications web et mobiles (Claude, ChatGPT) demandent un serveur distant : ce mode n'existe pas encore.

## Développement

- `npm test` : tests avec de faux serveurs CAS, Moodle et BlueMind.
- `npm run build` : compile vers `dist/`.
- `src/` : `index.ts` (outils), `cas.ts` (connexion CAS et cookies), `mail.ts`, `moodle.ts`, `ent.ts`, `edt.ts`.

## Fonctionnement et limites

- **Mail** : API REST BlueMind avec la clé d'API (l'IMAP du port 993 est écarté : son certificat ne correspond pas au nom `mail.univ-jfc.fr`).
- **Moodle et ENT** : le serveur ouvre elle-même la session CAS, puis utilise les services internes de Moodle ou lit le menu de l'ENT. Moodle ne propose pas de token d'API aux étudiants.
- **Emploi du temps** : le lien « Copier URL » d'ADE fonctionne sans connexion. Sa date de fin est fixée à la création : refais « Copier URL » avant cette date. Un fichier `.ics` exporté reste un instantané.
- **« Tous les EDT »** : la page est en lecture seule, sans export. Un lien `anonymous_cal.jsp` serait possible avec l'identifiant de ressource ADE de la promo et le numéro de projet, qui restent à obtenir (DSIUN).
- **Agenda Hexagone** : il existe mais il est vide.
- **Pas fait** : actualités de l'ENT, mode serveur distant (téléphone), envoi ou suppression de mails.
- **Sécurité** : les résultats sont signalés à l'IA comme des données externes non fiables. Les identifiants ne quittent pas ton ordinateur, sauf vers l'ENT, Moodle et Hexagone.
- **Vérification** : tout a été testé en réel le 2026-12-08 par appel direct du code, sauf `mail_lire` avec pièces jointes et les dossiers autres que INBOX.
