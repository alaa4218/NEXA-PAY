# NexaPay v7: premium look, dark mode, 5 tabs, sounds, simple admin login

Date: 2026-12-17. Source: the owner's message of 2026-12-17 ("change all the theme… more premium… modern fintech app… add dark mode… five options on the bottom… keep the notification on the top… sound effects… keep the week chart… remove the numbers on Encaisser… products/services clear and easy, not hidden, no scrolling… more fluid… don't abuse… admin: no Google Authenticator, just email and code… tell me what it is"). The owner said "You can start working now", so the calls below were made without a question round and are listed at the end for review.

## Why

The app works, and the owner wants it to look and feel like a premium modern phone app. The admin console must be easy for the team to open. It is a prototype: every payment is simulated and the data is fictional.

## Look

> Update (same day): the owner chose the "Bleu nuit & Ciel" palette instead of indigo and mint. The token values now live in `docs/REDESIGN.md` (v7.1); the table below is the first version.

One signature surface: the deep indigo "money slab" on Home. It recalls indigo-dyed cloth from the Sahara. Today's bar and the money in it are in mint, because green means "money received" everywhere in the app. Everything else stays quiet: soft white or night surfaces, hairline borders, restrained shadows. There are no decorative gradient washes. The only gradient is a subtle top-to-bottom depth on the slab and the logo. No blue-and-yellow pairing anywhere (Algérie Poste colours).

| Token | Light | Dark |
|---|---|---|
| `--bg` | `#F5F5FA` | `#0F0E20` |
| `--surface` | `#FFFFFF` | `#17162B` |
| `--surface-2` | `#EFEFF6` | `#1F1E36` |
| `--ink` | `#0E1020` | `#F2F3F9` |
| `--ink-2` | `#575C76` | `#A9AEC6` |
| `--ink-3` (icons only) | `#8C91AB` | `#737994` |
| `--line` / `--line-2` | `#E2E3EE` / `#ECEDF4` | `#2A2945` / `#22213A` |
| `--brand` (fills, white text on it) | `#5143E0` | `#6455EE` |
| `--brand-press` | `#4336C9` | `#5446E0` |
| `--link` (brand-coloured text) | `#5143E0` | `#8E80FF` |
| `--brand-ink` / `--brand-tint` | `#2A1F8F` / `#EFEBFF` | `#DCD5FF` / `#262158` |
| `--indigo` / `--indigo-2` (slab, logo) | `#1C1847` / `#2E2780` | `#1F1A4F` / `#2B2470` |
| `--mint` | `#8BEFC4` | `#8BEFC4` |
| `--ok` / `--ok-bg` | `#06734F` / `#E3F7EE` | `#3DD68C` / `rgba(61,214,140,.14)` |
| `--warn` / `--warn-edge` / `--warn-bg` | `#8A5300` / `#F5A524` / `#FFF3DC` | `#F7B955` / `#F5A524` / `rgba(247,185,85,.14)` |
| `--bad` / `--bad-bg` | `#B42318` / `#FDECEA` | `#FF7A6E` / `rgba(255,122,110,.14)` |
| paid screen | `#087F5B` | `#087F5B` |

All text pairs were checked: they reach at least 4.5:1, and `--ink-3` is used only for icons.

**Type.** Readex Pro stays (self-hosted, Arabic-ready). Money figures use its wide cut (HEXP 55) with the currency set smaller and lighter: the app's typographic signature.

**Logo.** A rounded indigo square (`#2E2780` to `#1A1645`, top to bottom). On it, the left leg and diagonal of an "N" are white, and the right leg is a mint arrow pointing up. The same mark is used for the favicon, the PWA icons (192, 512, maskable 512, apple-touch 180), all three pages and the manifest.

**Dark mode.** There is a setting in Plus → Apparence with three choices: Clair, Sombre, Auto. The default is Auto, which follows the phone. The choice is saved on the device (`nx_theme`) and applied before the first paint. `meta[name=theme-color]` follows the theme. pay.html and admin.html follow the phone's setting automatically. QR codes always stay black on white.

## Navigation

- **Bottom bar, 5 tabs:**
  - Accueil (first, on the left)
  - Clients
  - **Encaisser**: a raised round button in the middle with its label under it
  - Produits (shops and digital sellers) or Services (freelancers, services)
  - Chiffres ("Mes chiffres et conseils": the analysis and advice screen)
- **Top bar:** logo + NexaPay + Démo pill, then a bell button with the unread count, then the "Plus" button.
- **Plus:**
  - profile card;
  - tiles for Historique, Notifications, Messages WhatsApp and Dossier de revenus;
  - settings for Apparence, Sons and Langue;
  - sign out.
- Screens that live under Plus (history, order detail, income file, profile) keep a "back to Plus" button. The tab screens have none.

## Home

1. Greeting with the shop name, plus today's date.
2. The indigo slab:
   - "Reçu aujourd'hui", shown as a figure that counts up when Home opens;
   - the week, Monday to Sunday, as 7 bars: today's bar is mint with its amount above it, and future days are faint tracks;
   - "Cette semaine" with its total, plus a plain comparison with last week when last week had sales.
3. The waiting card (orange edge, red late tag), which opens History filtered on waiting.
4. "Derniers paiements": the 3 latest payments, then "Voir tout l'historique".

Home no longer has its own big Encaisser button, because the middle tab is that button.

## Encaisser (2 steps, unchanged order)

- **Amount:** the on-screen keypad is removed. The amount field is a big figure that uses the phone's own number keyboard (`inputmode="numeric"`). The field is not focused automatically on touch screens, so the products stay visible. Enter creates the QR.
- **Products or services:** shown as an even grid of 3 columns, each tile with its name on 2 lines at most and its price. The grid holds up to 9 tiles, so all of them are shown when there are 9 or fewer. With more, 8 tiles plus a "Tous (n)" tile that opens the searchable list. Most sold come first.
  - Tap a tile to choose it, and tap again to clear it.
  - A chosen tile shows a check.
  - Sold-out tiles are dimmed and labelled.
  - The quantity stepper sits inside the amount card.
- **Plus d'options** (invoice, customer, link validity) stays folded. The QR screen and the paid screen keep their flow.

## Motion (answers to actions, nothing on a loop)

- **Screen changes:** a short rise-and-fade of the new screen. It plays only when the screen changes, never on a live refresh.
- **Home:** one orchestrated moment when it opens. The figure counts up and the bars grow.
- **Presses:** buttons, tiles and tabs scale slightly when pressed.
- **Sheets:** slide up, and slide down when closed.
- **Toasts:** slide in and fade out.
- **Bell:** rings and its count pops when a notification arrives.
- **Paid screen:** check pop, ring, and a small burst of mint sparks.
- **Reduced motion:** nothing moves. The figure shows its final value at once.

## Sound

Short tones are made in the browser with Web Audio, so no sound files are needed:

- "paid": a rising three-note chime, played on the paid screen and for a "paid" notification;
- "ping": for other notifications;
- "pop": when a QR is created;
- "error": for a refused payment.

The setting is in Plus → Sons, on by default and saved per device (`nx_sound`). The audio engine starts only after the first tap or key press, so the browser never warns. Before that, sounds stay silent.

## Customer page (pay.html)

- New palette, logo and test card: indigo, with the TEST watermark and 4242 4242 4242 4242.
- The "Démonstration" banner and pill stay, and nothing on the page looks like a bank or Algérie Poste.
- Dark mode is automatic.

## Admin console (admin.html + SQL)

- **Sign-in:** email + "Code d'accès" (the account's password). No authenticator app and no 15-minute auto sign-out. The session stays on the device until "Se déconnecter".
- **Phone numbers:** shown in full.
- **Kept:** the admin list in `private.admins` (non-exposed schema), every check in the database, no service_role key in the browser, the audit log (append-only) and the confirmation for suspend and delete.
- **Database:** `private.assert_admin()` keeps "listed admin" and "session still exists". It drops the `aal2` and 15-minute checks, and `admin_end_session` drops its `aal2` check. Orders and customers return `phone` in full.
- **Team account:** a dedicated team account, `equipe@nexapay.test`, is created in the live project with a random access code. Its password is hashed on this machine, so the code itself never goes to the database or the repository. It is given to the owner in chat only. `.test` can never receive mail, so no one can take the account over through a password-reset email. The docs explain how to add teammates' own accounts and how to change the code.
- **Look:** new palette and logo, with automatic dark mode. The CSP hashes are recomputed.

## Not in scope

- Arabic texts.
- New database tables for the merchant app.
- Changes to how payments are simulated.

## Calls made without asking (for review)

1. Tab order: Accueil, Clients, Encaisser (middle), Produits/Services, Chiffres. History moves to Plus.
2. Home drops its big button (the middle tab replaces it) and gains "Derniers paiements".
3. The amount field is not auto-focused on touch screens, so the product grid stays visible.
4. The grid shows up to 9 tiles; past that, 8 tiles + "Tous".
5. Dark mode defaults to Auto (follows the phone).
6. Sounds are on by default; one switch in Plus turns them off.
7. Admin: a shared team account on an address that cannot receive mail. Each teammate's own account can also be added.
8. Admin phones are shown in full, and the auto sign-out is removed (both were "higher security" steps).
