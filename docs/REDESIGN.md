# NexaPay v8: a prototype you can show to anyone

Asked on 23 December 2026: "Improve the prototype. Take it as far as it can go." The database did not change. The colours, the five tabs, the bell and **Plus** stay where they were.
Design notes: `docs/superpowers/specs/2026-12-23-nexapay-v8-design.md`.
New logo since 24 December 2026: `docs/LOGO.md`.

## How to show it in two minutes

1. Open the app and tap **Voir la démo**. No account, no password. (`index.html#demo` opens it directly: handy for a link or a printed QR.)
2. Tap **Encaisser**, type an amount, tap **Afficher le QR**.
3. Tap **Côté client**: the customer's page opens on the same phone. Pay there, and the merchant's screen turns green. With a second phone, scan the QR instead.
4. Open **Chiffres** and tap a question, for example "Qui me doit de l'argent ?".

The demo lives in the phone's browser only. **Démo** at the top changes the activity (shop, services, freelance, digital), starts again, or leaves.

## What is new

| Part | What it does |
|---|---|
| **Demo without an account** | A shop with a full year of sales, credits and customers. It follows the same rules as the database (`demo.js`) and sends nothing to it. |
| **Welcome screen** | "Voir la démo", "Créer un compte", "Se connecter", instead of a bare e-mail form. |
| **Mes chiffres** | Two short pages. **Conseils**: a goal, a forecast, the first things to do, questions, a score. **Graphiques**: income, best days and hours, products, links. |
| **Questions** | Ready questions, answered by rules from the merchant's own payments. The app says so; it is not an AI. |
| **Carnet de crédit** | Who owes what and since when, late ones first, a WhatsApp reminder, payment in one go or in parts. It uses the invoices that already existed. |
| **Receipts** | A picture to send or save, for the merchant and for the customer, marked as a demonstration. |
| **Arabic** | The app and the customer page, from right to left, with Algerian month names. The bank PDF stays in French: its built-in font has no Arabic letters. |
| **Phone comforts** | An eye that hides the amounts, sheets that follow the finger, a screen that stays on while the QR is shown, a voice that announces payments, lists found again where you left them. |
| **Without internet** | Once opened, the app opens again without a connection, and its demo works from start to end. |
| **On the phone's home screen** | Three shortcuts on the icon: Encaisser, Carnet de crédit, Historique. |
| **Customer page** | One short screen in three languages, the receipt, and a clear message when a link is too old or already paid. |
| **Team console** | Rebuilt for phones and computers: see `docs/ADMIN_SETUP.md`. |

## What moved where

| Before (v7) | Now (v8) |
|---|---|
| "Mes chiffres" was one long page | Two pages, **Conseils** and **Graphiques**, with a switch at the top |
| Invoices not paid yet were only in Historique | Also in the **Carnet de crédit** (Plus, Clients, and each customer's page) |
| All customers in one list | Thirty at a time, then **Voir plus** |
| A customer's page listed every payment | The ten latest, then **Voir les … opérations** |
| Language: Français, English | Français, English, **العربية** (Plus, the welcome screen, the customer page) |

## Good to know

- Payments are simulated and all data is made up. Every page says so.
- Two phones in the demo: the order travels inside the QR, and the answer comes back through a temporary message of Supabase Realtime. Nothing is stored. If the merchant's phone sleeps or loses its network, the customer's page says so, and the payment arrives by itself when that phone is back.
- With an account too: when the phone wakes up or finds its network again, the app reads what it missed. A QR that was paid meanwhile turns green.
- The Arabic texts should be read by a native speaker before a public launch.
- After changing a file of the app, change `VERSION` in `sw.js` (and in `tests/e2e/journey.test.js`), so phones that installed the app get the new one.

## Files

| File | What it is |
|---|---|
| `demo.js` | the demo's backend, in the browser; the tests use the same one |
| `insights.js` | the arithmetic of "Mes chiffres": goal, forecast, best hours, answers, who owes what |
| `receipt.js` | draws the receipt |
| `lang-ar.js` | the Arabic texts, loaded only when needed |
| `sw.js`, `manifest.webmanifest`, `icons/` | the installed app: offline copy, shortcuts, pictures |
| `tools/make-icons.js`, `tools/make-screens.js` | redraw the shortcut icons and retake the install pictures |

## Tests

- `node --test tests/unit/*.test.js`: the rules of the demo, the arithmetic, and that every text exists in the three languages.
- `cd tests/e2e && npm install && node journey.test.js`: 16 journeys on a 390×844 phone (and the console from 320 to 1440 px), in French, English and Arabic. One of them: `node journey.test.js demo:fr`.
- They also check readable text in light and dark, 44 px touch targets, an icon on every button, very large amounts, a phone without internet, and that the app does not redraw itself for nothing.
- Checked on the real Supabase on 23 December 2026: two phones (payment, cancellation, cash, a phone that sleeps, a network cut), the team console, and every write of the app inside a cancelled transaction.

---

# NexaPay v7.1: colours "Bleu nuit & Ciel"

Chosen on 17 December 2026 from six options (`docs/color-options/`). Deep navy replaces indigo, royal blue replaces violet for what you can tap, and sky blue replaces mint for today's money. Green, orange and red still mean paid, waiting and failed. Every text colour reaches at least 4.5:1, in light and in dark. The logo is the same mark recoloured, until a new one is chosen (`docs/logo-options/`).

| Token | Light | Dark |
|---|---|---|
| background | `#F3F6FB` | `#07101E` |
| cards | `#FFFFFF` | `#101B2E` |
| text / secondary text | `#0B1B33` / `#5B6880` | `#EEF3FB` / `#9AA8BE` |
| buttons (white text) | `#1546C8` | `#2B5FE8` |
| links and active tab | `#1546C8` | `#7DB4FF` |
| money card (top → bottom) | `#13305F` → `#081430` | `#163463` → `#0C1A36` |
| today, accent | `#6FD3FF` | `#6FD3FF` |

---

# NexaPay v7: premium look, dark mode, 5 tabs, sounds, simple admin login

Asked on 17 December 2026. The database for the merchant app did not change; the admin console's database checks did (see the last row).
Design and plan: `docs/superpowers/specs/2026-12-17-premium-v7-design.md` and `docs/superpowers/plans/2026-12-17-premium-v7.md`.

## What moved where

| Before (v6) | Now (v7) |
|---|---|
| 3 tabs: Accueil, Encaisser, Historique | **5 tabs**: Accueil, Clients, **Encaisser** (a raised round button in the middle), Produits (Services for service businesses), Chiffres |
| Historique was a tab | **Plus → Historique** (also "Voir tout l'historique" on Accueil, and the waiting card) |
| Clients, Stock, Mes chiffres were tiles under Plus | They are **tabs** now (no back button) |
| The unread count sat on the Plus button; alerts were a tile | A **bell** at the top with the count; it opens the notifications (also a tile in Plus) |
| Language was the only setting in Plus | Plus → **Réglages**: Apparence (Clair, Sombre, Auto), **Sons**, Langue |
| Big Encaisser button on Accueil | The middle tab is that button; Accueil shows the **3 latest payments** instead |
| A calculator keypad on Encaisser | **The phone's own number keyboard**; Enter shows the QR |
| Products in a row that scrolled sideways | An **even grid**, 3 per row, all visible (up to 9, then 8 + "Tous") |
| Admin: password + authenticator app, sign-out after 15 minutes, masked phones | **Email + access code**, stays signed in on the device, phones in full; still only for accounts in `private.admins`, every view logged |

## Look and feel

- **Colours.** Deep indigo for the money card and the logo, iris for what you can tap, mint for money received. Green, orange and red still mean paid, waiting and failed. Contrast was checked in both themes.
- **Logo.** A white "N" whose right leg is a mint arrow pointing up, on an indigo square. It appears in the app, the favicon, the installed-app icons, the customer page, the admin console and the income PDF.
- **Dark mode.** Auto by default, so it follows the phone. It is applied before the first paint so the screen doesn't flash. The QR always stays black on white.
- **Motion.** Movement only answers what you do:
  - screens rise in when you change screen, never on live updates;
  - Home's figure counts up and its bars grow;
  - sheets slide up and away;
  - the bell rings when a notification arrives;
  - the paid check bursts with mint sparks.

  Nothing moves when the phone asks for reduced motion.
- **Sounds.** Tones are made in the browser, so there are no audio files:
  - a rising chime when money arrives;
  - a ping for other notifications;
  - a pop when a QR is created.

  Sounds start after the first tap and can be turned off in Plus → Sons.

## Also fixed

- **Startup on reload.** Reopening the app started it twice, so it joined its live channel twice, and a live payment could be missed. It now starts once per signed-in user.

## Tests

`cd tests/e2e && node journey.test.js` covers the merchant app in French and English, a new account, a services business, the customer page and now the admin console. It also checks:

- every screen for readable text in light and dark;
- a 360 px phone;
- that no sound plays before the first tap;
- that a reload starts the app only once.

---

# NexaPay v6: new look

v5 (below) simplified the screens, but it kept the old look. v6 redesigns the look itself, so NexaPay looks like a polished, modern payment app.

- The database did not change. Features did not change.
- The v5 rules still hold:
  - 3 tabs, and only 3 things on the home screen;
  - buttons of 48 px or more, each with an icon and a label;
  - French + English, ready for Arabic;
  - the Démonstration marks.
- Design and plan: `docs/superpowers/specs/2026-12-16-visual-redesign-design.md` and `docs/superpowers/plans/2026-12-16-visual-redesign.md`.

## What changed on each screen

| Screen | v6 |
|---|---|
| Everywhere | - The **Readex Pro** font is now served from `fonts/`, which also works offline. Its wide setting is used for every amount.<br>- Deep green and mint come from the logo.<br>- White cards with one soft shadow.<br>- The middle tab, **Encaisser**, is always a solid green button. |
| Accueil | - A **deep-green money card** shows today's total in big wide figures, this week as **7 bars** (today in mint), and the week's total.<br>- A white **En attente** card with an orange edge and a red **en retard** tag.<br>- The big **Encaisser** button sits low, near the thumb. |
| Encaisser | - A **calculator keypad** (1–9, 00, 0, Effacer) instead of the phone keyboard.<br>- The amount shows like a calculator display, and long amounts shrink to fit (9 digits at most).<br>- Products are one-tap shortcuts in a row that scrolls sideways. **Tous (n)** opens every product, with a search.<br>- **Plus d'options** is unchanged. |
| QR | - **Full screen**, with no header or tabs: shop name, amount, and a big QR on a white card, ready to turn towards the customer.<br>- When the customer pays, or you mark it paid, **the whole screen turns green**: a check mark draws itself, the amount shows, and the phone vibrates.<br>- A payment for another order only shows a small message at the bottom of the screen. |
| Historique | - Grouped by **day**, each day with what was received in green.<br>- A payment sits on the day the money arrived, so "Aujourd'hui" matches "Reçu aujourd'hui" on the home screen. Waiting orders sit on the day they were created.<br>- Empty filters are hidden; a long day heading wraps instead of running off the screen. |
| Plus | - Your **profile card** on top, then the other tools as **big tiles**, two per row.<br>- The alerts tile shows the unread count. |
| Empty screens | - A **small drawing**, one sentence, and the button to press next. |
| Customer page (`pay.html`) | - The same font and colours, and the amount in big figures.<br>- The test card is now a **drawing** (NexaPay, TEST watermark, 4242 4242 4242 4242), with no fields to type into.<br>- **Paiement reçu** shows a big green check.<br>- The Démonstration banner and badge stay. |
| Offline app | - Cache version `nexapay-v6-1`, and the font is stored for offline use.<br>- Splash colour `#F1F5F2`. |

## Tests

The browser test now lives in the repository: `cd tests/e2e && npm install && node journey.test.js`. It needs Playwright with Chromium on the machine.

It runs four scenarios on a 390×844 phone:

- a shop in French;
- a shop in English (no vibration and reduced motion, like an iPhone with that setting);
- a brand-new account;
- a services business.

The backend is an in-memory copy of the real data shapes.

**Result: 187 / 187 checks passed, with 0 browser errors or warnings.**

---

# NexaPay v5: simpler merchant app

Goal: a shop owner with little tech experience understands the app in 30 seconds.

- The database did not change at all.
- Every existing feature still works. Some features moved under **Plus**.
- Files changed: `index.html`, `pay.html`, `sw.js` (cache version `nexapay-v4-1` → `nexapay-v5-1`).

## What moved where

### Navigation

| Before (v4) | After (v5) |
|---|---|
| 5 tabs, shop: Accueil · Ventes · **+ Encaisser** · Stock · Clients | **3 tabs:** Accueil · **Encaisser** · Historique |
| 5 tabs, services: Accueil · Paiements · **+** · Services/Produits · Clients | Same 3 tabs for every business type |
| Bell icon (alerts) at the top | **Plus → Alertes**. The **Plus** button shows the number of unread alerts |
| Round avatar at the top → Profil | **Plus → Mon profil** |
| Stock tab (shops) | **Plus → Stock** (with a back button to Plus) |
| Services / Produits tab (services, digital) | **Plus → Services / Produits** |
| Clients tab | **Plus → Clients** (client page, notes and WhatsApp unchanged) |
| "Ventes" / "Paiements" tab | **Historique** tab: same list, filters, search, order page, cancel, copy, mark paid |
| — | **Plus → Messages WhatsApp**: pick a customer, then a ready-made message (or write without a customer) |
| Language switch only in Profil | Also at the bottom of **Plus**. Still in Profil |
| Sign out only in Profil | Also at the bottom of **Plus**. Still in Profil |

### Home screen (Accueil)

| Before | After |
|---|---|
| Greeting + date | Greeting only |
| Weekly summary panel + "Voir les conseils" | Moved to **Plus → Mes chiffres et conseils** (top of the page) |
| 4 KPI tiles (sales, success rate, average basket, waiting) | Moved to **Mes chiffres et conseils** |
| Business score card | Moved to **Mes chiffres et conseils** |
| "Dossier de revenus" teaser card | Removed from home; the file itself is in **Plus → Dossier de revenus** |
| 3 advice cards | Already in **Mes chiffres et conseils** (all advice) |
| Last 5 sales | **Historique** tab |
| Empty account: "load demo data" button | Home shows a tip: "Pas encore de paiement. Touchez « Encaisser » pour commencer." Demo data: **Plus → Mon profil** |

The home screen now shows exactly 3 things:

1. **Reçu aujourd'hui** (green), with **Cette semaine** under it. The week starts on Monday.
2. **Paiements en attente** (orange): total, count, and a red **en retard** line
   when an invoice is past its due date. Tapping it opens Historique, filtered on waiting.
3. One big green **Encaisser** button (80 px high).

### Getting paid (Encaisser): 2 steps

| Before | After |
|---|---|
| First choose a type: Vente / Paiement rapide / Facture | **Step 1 – Montant:** type the amount. A product is optional: tap a product chip, tap it again to remove it |
| Product list with radio buttons + "Autre" | Product chips under the amount, with price and stock. A sold-out product shows a red alert and a **Réapprovisionner** button |
| Quantity, description, customer, validity always shown | Under **Plus d'options** (closed by default) |
| Invoice = separate form | **Plus d'options → Comment le client paie ?** offers 3 choices (2 for services): "Maintenant, devant moi" · "Plus tard, avec un lien" · "Facture" |
| Buttons "Créer la demande" / "Créer le paiement" / "Créer la facture" | **Afficher le QR** (default) · **Créer le lien** · **Créer la facture** |
| QR page | **Step 2 – QR:** "Montrez ce QR au client". When the customer pays, the screen turns green live |

How the 3 choices behave:

- **Default** ("Maintenant, devant moi"): an on-the-spot payment, QR valid for 30 minutes.
  This is the old "Paiement rapide", and it can now carry a product and a quantity.
- **"Plus tard, avec un lien"**: the old "Vente" link. Validity is still 15 min / 1 h / 24 h / 7 days / no limit.
- **Facture**: still needs a customer and a due date. If either is missing, the
  app opens the options and says what is missing.
- Links that point straight to `#new/invoice` or `#new/order` (duplicate, "new one" buttons)
  still open the right type with the options already open.

### Wording (plain words, no jargon)

- "Charge" → **Get paid**.
- "Ventes / Paiements" → **Historique / History**.
- "Exporter (CSV)" → **Télécharger** ("Liste téléchargée (s'ouvre avec Excel)").
- pay.html:

  | Before | After |
  |---|---|
  | "Paiement accepté" | **Paiement reçu** |
  | "Vos coordonnées" | **Qui paie ?** |
  | "Carte bancaire" | **Carte de test** |
  | "Titulaire" | **Nom sur la carte** |
  | "CVV2" | **Code (CVV)** |
  | "Simuler un refus de la banque" | **Tester un paiement refusé** |
  | "Annuler la commande" | **Je ne veux plus payer** |

- Colours used everywhere:
  - **green** = paid / received
  - **orange** = waiting
  - **red** = failed or late
- Every button has an icon and a label. Every tap target is at least 48 px. The base text size is 16 px.
- Empty screens say what to do next. Examples:
  - empty Historique has an **Encaisser** button;
  - empty Stock has **Ajouter un produit**.

## pay.html (customer page)

- The **Démonstration** banner is kept. It is now bigger, stays at the top while
  scrolling, and reads "Démonstration : aucun vrai paiement. N'utilisez jamais une vraie carte."
- The header showed a lock and "Paiement sécurisé", which looks like a real bank.
  It is replaced by an orange **Démonstration** badge.
- The test card is still prefilled and locked: `4242 4242 4242 4242`, `12/30`, `123`.
  It cannot be typed over.
- NexaPay branding only. No bank, CIB, Edahabia or Algérie Poste wording or look.
- Bigger text and buttons: language buttons are 48 px, the pay button is 56 px,
  and each button has an icon. The result title is green for "Paiement reçu" and red for "Paiement refusé".
- The income-file check page (`pay.html?r=…`) is unchanged, apart from the larger text.

## Ready for Arabic (right-to-left)

Both pages use start/end CSS properties instead of left/right. The page mirrors
itself when `dir="rtl"`. This was checked by forcing `dir=rtl` at 390 px wide:
no sideways scrolling, and the header, cards and tabs flip correctly.

Steps to add Arabic:

1. **index.html:**
   - In `LANGS`, add `ar: { i: 2, loc: 'ar-DZ', dir: 'rtl' }`.
   - Add a third text to each `DICT` entry. A missing one falls back to French.
   - Plurals (`['un', 'plusieurs']` pairs) need a plural rule for `ar` in `t()`. There is a comment there.
   - Add an `<button data-act="lang" data-l="ar">العربية</button>` next to Français / English:
     in **Plus**, in **Mon profil**, and on the sign-in screen.
2. **pay.html:**
   - Same `LANGS` line.
   - A third text in each `D` entry.
   - A `<button data-lang="ar">ع</button>` in the header.
3. Numbers, phone numbers and the test card already stay left-to-right (`dir="ltr"`).

## Tests run (390 × 844 phone screen)

Playwright with Chromium. The Supabase API, Auth and Realtime were replaced by an
in-memory copy with the same table shapes. The real database was not touched.

| Run | What was checked |
|---|---|
| Shop account, French | sign in → home (today, this week, waiting, late) → Encaisser (amount → QR) → customer opens `pay.html` on a second phone and pays with the test card → merchant screen turns "paid" live → product + quantity → sold-out alert → Plus d'options → invoice without customer (error) → with customer → mark paid by hand → Historique → every Plus item (alerts, stock, clients, WhatsApp, chiffres, dossier de revenus, profil) → language switch → right-to-left preview → sign out |
| Shop account, English | same journey |
| Brand-new account | business type choice, empty home, empty Historique / Stock / Clients |
| Services account | 3 tabs, 2 ways to get paid, hourly service, catalogue in Plus, monthly analysis |

On every screen the test also checked:

- no sideways scrolling and nothing cut off;
- every tap target is at least 44 px;
- every button has an icon.

Result: **115 / 115 checks passed, 0 browser errors, 0 warnings.**

The service worker `nexapay-v5-1` installed and cached the app. `admin.html` is never cached.
