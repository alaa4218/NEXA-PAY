# NexaPay admin console: setup / mise en route

The admin console (`admin.html`) lets the NexaPay team read every merchant's data.
Since 17 December 2026 it opens with **an email and an access code**: no authenticator
app, and no automatic sign-out. Only accounts listed in `private.admins` get any data:
a merchant or a visitor who opens the page gets nothing.

All payments are simulated and all data is made up. The console says so on every screen.

| File | What it is |
|---|---|
| `sql/nexapay_admin.sql` | the database part (admins, audit log, admin functions): run first |
| `sql/nexapay_admin_v2_simple.sql` | the simple sign-in (email + access code, phones in full): run after it |
| `admin.html` | the console page, served by GitHub Pages next to the app |
| `tools/admin-csp.mjs` | updates the page's security header after an edit |

> **Status:** both SQL files have already been run on project `dolcwgdhmbnnulxfvxkd`,
> and a team account exists. Running them again is safe.

---

## 1. Open the console

1. On a computer or a phone, open `https://<your GitHub Pages address>/admin.html`.
   There is no link to it in the merchant app.
2. Type the team **e-mail** and the **access code** you were given (they were sent in
   the conversation, never written in this repository).
3. Click **Se connecter**. The overview opens, and the page keeps you signed in on that
   device until you click **Se déconnecter**.

Every screen you open is written to the **Journal** (audit log), which nobody can edit
or delete. Suspending a merchant or deleting their data still asks for a reason and a
confirmation word.

### What is on each page

| Page | What you find |
|---|---|
| **Aperçu** | The money, the merchants and the payments of the platform; the sign-ups of each week; from sign-up to first payment; the best merchants; **À suivre** (late invoices, merchants never paid yet or gone quiet, suspended accounts). Tap a figure to open its list. |
| **Marchands** | Search (with or without accents), sort, filter. Tap one for its products, customers, payments and income files, and to suspend or reactivate it, or erase its data. |
| **Paiements** | Every payment, by period, status, merchant or text. Tap one to see it from start to end. |
| **Journal** | Who did what, in plain words, day by day. |

**Exporter** makes a file that opens in Excel. On a phone, the tables become cards.

Two limits, because the database did not change:

- the Journal shows that the list of merchants was opened, but not the words typed in its search;
- exporting the list of merchants is not written as an export (exporting payments reads them again, so that reading is written).

## 2. Give a teammate access with their own account

1. The teammate creates an account in the NexaPay app (email + password).
2. In Supabase, open the project, then **SQL Editor** → **New query**, paste this
   with their email, and click **Run**:

   ```sql
   insert into private.admins (user_id, note)
   select id, 'Équipe' from auth.users where email = 'votre-email@exemple.com'
   on conflict do nothing;
   ```

3. They open `admin.html` and sign in with their own email and password.

## 3. Change an access code

In **SQL Editor**, replace both values and run. The new code works at once; the old one stops.
Choose something long (12 characters or more).

```sql
update auth.users
   set encrypted_password = extensions.crypt('NOUVEAU-CODE-LONG', extensions.gen_salt('bf')),
       updated_at = now()
 where email = 'votre-email@exemple.com';
```

## 4. Remove someone's access

```sql
delete from private.admins
 where user_id = (select id from auth.users where email = 'votre-email@exemple.com');
```

## 5. What still protects the data

- The page only holds the public (anon) key. There is no service_role key and no
  database password in any browser file; every check happens in the database.
- `private.admins` lives in a schema the API does not expose. Never add `private`
  or `nx_internal` under **Settings → Data API → Exposed schemas**.
- A signed-out session stops working at once (the database checks that it still exists).
- The team account uses an address ending in `.test`, which can never receive mail,
  so nobody can take it over with a "forgot password" email.

To bring back the authenticator-app step and the 15-minute sign-out, run
`sql/nexapay_admin.sql` again, then restore the previous `admin.html` from git history.

## 6. After editing admin.html

The page refuses to run edited code until its security header is updated. Run:

```bash
node tools/admin-csp.mjs
```

then commit `admin.html`.
