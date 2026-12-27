# The desk

A personal site set on a 3D desk. Scrolling moves the camera from the computer
(projects) to the notebook (posts), the bookshelf (languages) and the envelope
(contact). The lamp is the dark-mode switch. Everything on it is edited in a
private studio at `/admin`.

![The desk by day](public/desk/still-day.webp)

## Put it online

You need a hosting account and one database. Both have free plans.

> **Check the age rules first.** When this was written, Vercel's terms asked for
> account holders to be 16 or older, and DBByte's 18 or older. If you are
> younger, ask a parent to own the accounts. Vercel's free plan is for personal,
> non-commercial sites.

### 1. Pick a database

The site works with any of these. Fill in one, and it finds out which by itself.
On Vercel the quickest is Neon: after your first deploy, open the project's
**Storage** tab, create a Neon database and connect it. Vercel adds the setting
for you. Then deploy again.

| Database | Settings to add | Good to know |
| --- | --- | --- |
| **Supabase** | `DATABASE_URL` | Free projects pause after about a week without use, and this site asks its database for very little. If it pauses, press Restore in Supabase. Published pages stay up meanwhile. |
| **Neon** | `DATABASE_URL` | Postgres that sleeps and wakes by itself. |
| **Firebase** | `FIREBASE_SERVICE_ACCOUNT` | Free plan needs no card. |
| **DBByte** | `DBBYTE_API_KEY`, `DBBYTE_BUCKET` | Free plan allows 10,000 requests in 30 days. The site is built to stay well under that. |

<details><summary><b>Supabase</b>: where to find the setting</summary>

1. Make a project. Choose a long database password of letters and numbers only (symbols can break the link in step 3), and save it.
2. Press **Connect** and copy the **Transaction pooler** link. It has port `6543` in it.
3. Replace `[YOUR-PASSWORD]` in the link with the password. That whole link is `DATABASE_URL`.

There is no table to create. The site makes its own on first use and locks it, so
Supabase's public API cannot read it.
</details>

<details><summary><b>Neon</b>: where to find the setting</summary>

Make a project, press **Connect** and copy the pooled link. That is `DATABASE_URL`.
</details>

<details><summary><b>Firebase</b>: where to find the setting</summary>

1. Make a project. Open **Firestore Database** and create a database in **production mode**, with the name `(default)`.
2. Open **Project settings > Service accounts > Generate new private key**. A `.json` file downloads.
3. Open the file and paste everything in it as `FIREBASE_SERVICE_ACCOUNT`.

Treat that file like a password, and never add it to GitHub.
</details>

<details><summary><b>DBByte</b>: where to find the settings</summary>

Make one bucket and keep it **private**. Its name is `DBBYTE_BUCKET`. Make an API
key that can read and write. That is `DBBYTE_API_KEY`.
</details>

### 2. Put it on Vercel

1. In Vercel choose **Add New > Project** and pick this repository. The preset should say **Next.js**. Leave the other build settings as they are. The project name can only use small letters, digits, `.`, `_` and `-`.
2. Under **Environment Variables** add:

   | Name | Value |
   | --- | --- |
   | `ADMIN_PASSWORD` | The password for `/admin`. Use 14 characters or more. |
   | `CONTACT_EMAIL` | The address visitors can reveal. You can also set it later in the studio. |
   | your database's settings | From step 1. Skip this if you will use the Storage tab. |

3. Press **Deploy**. Every push to `main` puts the new version online.

If you change a setting later, deploy again so the site picks it up.

### 3. Add your domain

In the Vercel project open **Settings > Domains**, add your domain and copy the
records it shows you to the place where you bought the domain. Then add
`SITE_URL` with the full address (`https://yourname.com`) and deploy again, so
share links and the RSS feed use it.

### 4. Fill it in

Open `/admin` and sign in. The overview lists what is left to do.

- **Projects** reads your public GitHub repositories. *Make a page* turns one into a draft with its README, description and languages filled in. Nothing is public until you press **Publish**.
- **Posts** has an editor, and takes Blogger links: paste one post, or the blog's address to choose from all of them.
- **Letters** is where the contact form arrives.
- **Settings** has your name, introduction, the lines the computer types, and milestones.
- **Overview** also has *Download a backup*. The site keeps a daily copy of its index too.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install
npm run preview
```

It asks you to choose a password for `/admin` the first time, builds the
site and runs it at <http://localhost:4000>. Use `npm run dev` instead while
changing the code; that one is at <http://localhost:3000> and is slower.

With no database filled in, everything is saved in a folder called `.data` on
your computer. To use a real one, copy the settings you need from `.env.example`
into `.env.local`. What you add then shows on the live site too, because both
read the same database.

Your GitHub repositories need [Go](https://go.dev), and Blogger links need
Python. The rest works without them, and the live site needs neither.

## How it is made

| Language | Where | What it does |
| --- | --- | --- |
| TypeScript | `app`, `components`, `lib` | The site, the studio and the 3D engine |
| GLSL | `components/desk/shaders.ts` | Draws the desk, with day, lamp and night light mixed live |
| Python | `studio` | Models the desk in Blender and works out its lighting |
| Python | `api/link.py` | Reads Blogger posts and link previews |
| Go | `api/github.go`, `pkg` | Reads GitHub, eight requests at a time |
| Rust | `wasm` | Search ranking, and the cover art for projects with no picture |
| SQL | `lib/store/postgres.ts` | Storage on Supabase and Neon |
| CSS | `app/globals.css` | Everything else you see |

**The desk.** `studio/desk.py` builds every object from code. `studio/bake.py`
works out how light falls on them three times (sun, lamp, moonlight) and saves
the result as pictures, so the browser only has to blend them. The whole scene is
about 1.3 MB and needs no 3D library.

**Storage.** Content is a handful of small documents behind five functions
(`lib/store/types.ts`): get, put, create, remove and list. Each database has one
adapter that keeps the same promises, and one shared test checks all of them.
Pages are cached until something changes, so visitors rarely touch the database.

**Privacy.** No cookies for visitors, no trackers. Views and likes are counted
with a scrambled code; a visitor's address is never stored.

### Change the desk

```bash
pip install -r studio/packages.txt
cd studio
python desk.py preview /tmp/preview
python desk.py build
```

`preview` renders quick pictures. `build` takes 15 to 30 minutes and rewrites
`public/desk`. After changing `wasm/src`, run `npm run wasm`.

### Tests

```bash
npm run typecheck
npm test
go test ./pkg/...
python3 tests/link_test.py
```

`npm test` also checks a real Postgres and the Firestore emulator when
`TEST_DATABASE_URL` and `FIRESTORE_EMULATOR_HOST` are set.

## Keyboard

`Ctrl K` or `/` opens search. `L` lamp, `S` sound, `M` animation, `C` copy link.
`G` then `H`, `W`, `B` or `C` goes home, to work, to the blog or to contact.
