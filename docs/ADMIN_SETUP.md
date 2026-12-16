# NexaPay admin console: setup / mise en route

The admin console (`admin.html`) lets the NexaPay team read every merchant's
data. Only people in `private.admins` who have signed in with a password **and**
an authenticator code can open it.

All payments are simulated and all data is made up. The console says so on every screen.

| File | What it is |
|---|---|
| `sql/nexapay_admin.sql` | the database part: run once in the Supabase SQL Editor |
| `admin.html` | the console page, served by GitHub Pages next to the app |
| `tools/admin-csp.mjs` | updates the page's security header after an edit (see step 7) |

> **Status:** `sql/nexapay_admin.sql` has already been run on project
> `dolcwgdhmbnnulxfvxkd`. Running it again is safe: a second run changes nothing.
> Only steps 2 to 4 below are still for you to do.

---

## 1. (Only for a new project) Run the SQL

1. Open <https://supabase.com/dashboard> and sign in. Open the **NexaPay** project.
2. In the left menu, click **SQL Editor**, then **New query**.
3. Open `sql/nexapay_admin.sql` from this repository. Copy all of it and paste it into the editor.
4. Click **Run**.
5. The result table at the bottom must show **OK** on all 4 lines.

## 2. Create the account that will be admin

Use a separate account just for the team, not your shop account. It keeps the
audit log clear, and the console refuses to suspend an admin account.

1. Open the NexaPay app (`index.html` on your GitHub Pages address).
2. Tap **Créer un compte**.
3. Enter an email you control and a **long** password (12 or more characters).
   For the shop name, use something like `NexaPay équipe`.
4. If Supabase sends a confirmation email, click the link in it.
5. Tap **Plus → Se déconnecter**. You do not need the merchant app for this account.

> This account will also appear in the console's merchant list, with no data. That is normal.

## 3. Make that account an admin (Supabase dashboard)

1. Go to **Supabase → NexaPay project → SQL Editor → New query**.
2. Paste the query below. Replace the email with the one from step 2:

   ```sql
   insert into private.admins (user_id, note)
   select id, 'first admin'
   from auth.users
   where email = 'votre-email@exemple.com'
   on conflict (user_id) do nothing;

   -- check: one line with your email
   select a.user_id, u.email, a.added_at
   from private.admins a
   join auth.users u on u.id = a.user_id;
   ```

3. Click **Run**. The second query must show one line with your email.
   If it shows nothing, the email is spelled differently in **Authentication → Users**.

**Add another team member** later: run the same `insert` with their email.

**Remove an admin:**

```sql
delete from private.admins
where user_id = (select id from auth.users where email = 'ancien-admin@exemple.com');
```

Only the SQL Editor can change `private.admins`. Nothing in the browser can.

## 4. Turn on 2-factor sign-in (TOTP)

1. In Supabase, go to **Authentication → Multi-Factor**. Check that
   **App Authenticator (TOTP)** is enabled. It is on by default.
   - If verification is disabled there, nobody can open the console.
2. On your phone, install an authenticator app, for example Google Authenticator,
   Microsoft Authenticator, 2FAS or Aegis.
3. On a computer, open `https://<your GitHub Pages address>/admin.html`.
   - There is no link to it anywhere. Bookmark it.
4. Sign in with the email and password from step 2 and click **Se connecter**.
5. The screen **Activer la double vérification** appears the first time.
   - Scan the QR code with the authenticator app.
   - No camera? Type the key shown under **Pas de caméra ? Saisissez cette clé :**.
6. Type the 6-digit code from the app and click **Vérifier**.
7. The console opens. From now on, every sign-in asks for the email, the
   password, and then a new 6-digit code.

**Lost phone:** remove the old code app from the account in the SQL Editor:

```sql
delete from auth.mfa_factors
where user_id = (select id from auth.users where email = 'votre-email@exemple.com');
```

Then sign in again: the console shows a new QR code to scan.

## 5. What the console does, and what it enforces

These rules are checked by the database, not by the page, so changing the page cannot bypass them.

- **Who can read:** only accounts in `private.admins`.
  - The JWT must carry `aal = aal2` (password + code).
  - The session must still exist in `auth.sessions`.
  - The session must have been active in the last 15 minutes.
  - Everyone else, including anonymous visitors and normal merchants, gets an
    error and no data. This was tested for anon and for merchants at aal1 and aal2.
- **15-minute sign-out:** a warning appears after 14 minutes without activity,
  and you are signed out at 15. The database also refuses an idle session on its own.
  - The session is kept in the browser tab only (`sessionStorage`), so closing the tab signs you out.
- **Read-only by default.** The 3 actions that change data are in the merchant
  page, under the danger zone:

  | Action | Word to type |
  |---|---|
  | Suspend | `SUSPENDRE` |
  | Reactivate | `REACTIVER` |
  | Delete their data | `SUPPRIMER` |

  Each one needs a reason (5 characters or more) and the exact word.
- **Phone numbers** are masked (`+213 ••• ••• 56`). **Afficher** shows the full
  number and writes a line to the audit log.
- **Audit log** (`private.admin_audit`):
  - Every screen you open and every action you take writes one line: who, what,
    when, which merchant.
  - Nobody can edit or delete it, not even in the SQL Editor. Triggers block
    `UPDATE`, `DELETE` and `TRUNCATE`.
  - An action that fails (wrong word, missing reason) is cancelled entirely, so
    it leaves no line either.
- **Suspend** blocks sign-in and closes the merchant's open sessions. An access
  token that was already issued stays valid for at most 1 hour (the project's JWT expiry).

## 6. Keep it safe: never do these

1. **Never** add `private` or `nx_internal` under **Project Settings → Data API → Exposed schemas**.
   - `private` holds the admin list and the audit log.
   - `nx_internal` holds the real code of the app's functions. The app calls
     them through same-name functions in `public`.
2. **Never** put the `service_role` / secret key or the database password in any
   file of this repository. `admin.html` uses the same public key as the app.
3. **Never** grant admins through `user_metadata`: users can edit it themselves.
   Admin rights live only in `private.admins`.

## 7. Maintenance

- **Security Advisor** (Supabase → Advisors): after the script, the only warning
  left is **Leaked password protection is disabled**.
  - To turn it on: **Authentication → Providers → Email → Prevent use of leaked passwords**.
  - Supabase offers it on the Pro plan and above. On the Free plan it cannot be
    turned on; use long passwords plus the 2-factor code.
- **After editing `admin.html`**, run:

  ```sh
  node tools/admin-csp.mjs
  ```

  This updates the security header (Content-Security-Policy hashes). Without it,
  the browser blocks the page's own script and the console stays blank.
- **Remove the console completely:** see the commented **ANNULER / UNDO** block
  at the end of `sql/nexapay_admin.sql`.
  - Warning: removing it also deletes the audit log.
