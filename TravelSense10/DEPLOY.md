# TravelSense — deployment guide

An AI travel advisor prototype. Static front end plus one Netlify serverless
function that talks to the Anthropic API with a server-side key.

---

## The files

All six files sit at the **root** of the repository. There are no folders.
This is deliberate: GitHub's browser and mobile uploaders cannot create
folders, and a missing folder is what causes a 404.

| File           | Purpose                                                    |
|----------------|------------------------------------------------------------|
| `index.html`   | The entire app. Served at `/`                              |
| `netlify.toml` | Netlify configuration. Must be at the repo root            |
| `chat.js`      | Serverless function → `/.netlify/functions/chat`           |
| `hello.js`     | Diagnostic function → `/.netlify/functions/hello`          |
| `health.txt`   | Diagnostic file → `/health.txt`                            |
| `DEPLOY.md`    | This guide                                                 |

Your repository file list should look exactly like that — six files, no
folders to click into.

---

## Step 1 — Create the repository

1. Go to **github.com** → **New repository**
2. Name it (e.g. `travelsense`)
3. **Do not** add a README, .gitignore, or license — start completely empty
4. **Create repository**

---

## Step 2 — Upload the files

On the empty repo page, choose **uploading an existing file**, then select
all six files at once and commit.

Confirm afterwards that the repo shows six files and no folders.

---

## Step 3 — Connect Netlify

1. Netlify → **Add new site** → **Import an existing project**
2. Choose **GitHub**, authorise, pick your repository
3. **Leave every build setting blank.** `netlify.toml` supplies them all.
   In particular, **Base directory must be empty** — anything there shifts
   every path and breaks the deploy.
4. **Deploy**

---

## Step 4 — Add the API key

Site configuration → Environment variables → **Add a variable**

| Key                 | Value                    |
|---------------------|--------------------------|
| `ANTHROPIC_API_KEY` | your Anthropic API key   |

Then **trigger a new deploy** (Deploys → Trigger deploy → Deploy site).
Netlify does not apply new environment variables to an existing deploy.

---

## Step 5 — Verify

Check these in order. Each one isolates a different layer, so the first
failure tells you exactly what's wrong.

**1. The deploy log**
Should NOT contain "non-existing directory". Should mention functions being
bundled or uploaded.

**2. `https://YOUR-SITE.netlify.app/health.txt`**
- Plain text → the site is publishing correctly
- 404 → Netlify is serving the wrong folder; check Base directory is empty

**3. `https://YOUR-SITE.netlify.app/.netlify/functions/hello`**
- JSON → functions are deploying. It also reports whether
  `ANTHROPIC_API_KEY` is set (length only — never the key itself)
- 404 → functions are not deploying

**4. `https://YOUR-SITE.netlify.app/.netlify/functions/chat`**
- **405 Method Not Allowed is the correct answer.** It means the function is
  live and correctly refusing a GET request
- 404 → not deployed

**5. `https://YOUR-SITE.netlify.app/`**
The app itself.

---

## Making the site public

A new Netlify site may be private, showing "This project is private. Only
project members can view this site." That is not a 404, but it will block
testers. Use **Go live or manage access** in Netlify to open it up.

---

## Cleanup once it works

Delete these two diagnostic files from the repo:

- `health.txt`
- `hello.js`

Nothing else depends on them.

---

## How the API key stays safe

The browser never sees the key. It posts to `/.netlify/functions/chat`, and
the function attaches the key from the `ANTHROPIC_API_KEY` environment
variable on Netlify's servers. No key appears in the HTML, the JavaScript,
or the browser's network tab.

Because the whole repo root is published in this flat layout, `chat.js` is
readable at `/chat.js`. It contains no secrets — only the code that reads the
environment variable — so this is fine for a prototype. For production, move
functions into a folder outside the publish directory.

---

## Running locally (laptop only)

```bash
npm install -g netlify-cli
netlify login
ANTHROPIC_API_KEY=sk-ant-... netlify dev
```

To deploy from the command line instead of GitHub:

```bash
netlify deploy --prod
```

Note: Netlify **Drop** (drag-and-drop) cannot deploy this app. Drop skips the
build step, and functions are bundled during the build, so the site would
load but `/.netlify/functions/chat` would 404. Use GitHub or the CLI.
