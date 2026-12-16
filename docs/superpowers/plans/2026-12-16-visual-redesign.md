# NexaPay v6 Visual Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the merchant app and the customer payment page a polished new look. The approved screens are:

- a green money card with a 7-day chart;
- a calculator keypad;
- a full-screen QR view with a green "Paiement reçu" moment;
- a history grouped by day;
- tiles in Plus;
- drawn empty states;
- a drawn TEST card.

Features and the database stay the same.

**Architecture:**

- The app stays single-file and vanilla: inline CSS and JS in `index.html` and `pay.html`.
- A new token block replaces the v4/v5 values. Shared components are restyled in place.
- The screens that change (home, Encaisser, QR, Historique, Plus, empty states) get rewritten templates and small pure helper functions.
- The browser test harness moves into the repo (`tests/e2e/`) so every task has a runnable test.

**Tech Stack:**

- Vanilla HTML/CSS/JS; supabase-js 2.45.4 (UMD) and qrcode-generator 1.4.4 from jsdelivr.
- Readex Pro variable font, now self-hosted. Axes: `wght` 160–700 and `HEXP` 0–100.
- Tests: Playwright + Chromium against a mocked Supabase.

**Spec:** `docs/superpowers/specs/2026-12-16-visual-redesign-design.md`

## Global Constraints

### Colour and type

- Brand green `#0B6B4D`; mint from the logo `#7FE3B6`.
- Token values, used everywhere:

  | Token | Value |
  |---|---|
  | pine (hero surfaces) | `#083B2C` |
  | paper | `#F1F5F2` |
  | ink | `#0F2A20` |
  | ink-2 | `#4A5C54` |
  | ok | `#0F7A4A` |
  | warn text | `#8A5300` |
  | warn edge | `#F0A43A` |
  | bad | `#B42318` |

- Corner radius by hierarchy:

  | Element | Radius |
  |---|---|
  | hero surfaces | 28px |
  | cards and lists | 20px |
  | controls | 14px |
  | chips and tags | 999px |

- One card shadow: `0 1px 2px rgba(15,42,32,.05), 0 6px 20px rgba(15,42,32,.07)`.
- One call-to-action shadow, used only on the home Encaisser button: `0 10px 24px rgba(11,107,77,.30)`.
- Amount figures use the class `.fig`: `font-weight:620; font-variation-settings:"HEXP" 55; letter-spacing:-.01em`.
  - Never put `wght` inside `font-variation-settings`.
- Type sizes:

  | Use | Size |
  |---|---|
  | base | 16/1.5 |
  | captions (minimum) | 14 |
  | h2 | 18 |
  | h1 | 26 |
  | home money figure | 46 |
  | keypad figure | 56 |
  | QR figure | 44 |
  | paid figure | 52 |

### Layout and controls

- 3 tabs only: Accueil, Encaisser, Historique. Everything else stays under Plus.
- The home screen shows only: money received (today, this week, 7-day chart), payments waiting, and the Encaisser button.
- Every button and link is at least 48px high, with an icon and a visible label. Keypad digits are their own label.
- Colours: green = paid, orange = waiting, red = failed or late.

### Language

- French + English: every new string goes into `DICT` with `[fr, en]`.
- Text stays right-to-left ready:
  - use logical CSS properties only (no left/right);
  - the keypad grid and the amount stay `direction:ltr`.
- No middle-dot meta strings, no ALL-CAPS labels, no `→` on buttons.

### Demo marks and branding

- `pay.html`:
  - keeps the sticky Démonstration banner and the Démonstration badge;
  - the card is a drawing that shows `4242 4242 4242 4242`, `12/30`, `123`;
  - no editable card input, no chip and no card-network logo on the drawing;
  - NexaPay branding only.
- The paid screen shows "Démonstration : aucun vrai paiement."

### Offline app and quality

- Service worker version `nexapay-v6-1`. The font file is precached. `admin.html` stays uncached and unchanged.
- At 390×844:
  - no browser errors or warnings;
  - no sideways scrolling.
  - The only exceptions are horizontally scrolling chip rows (`.chips`), which show a fade at their end.

## Review Focus

1. **Long amounts.** 9 digits must fit in the keypad figure and the QR figure at 390px, in both `1 234 567 890 DZD` and `DZD 1,234,567,890` formats.
   - The figure shrinks to fit; the keypad stops at 9 digits.
   - Test: Task 4 "long amount fits".
2. **Long shop and product names** in the money card, the QR view, the tiles and the chips. They wrap or ellipsize, never widen the page.
   - Test: Task 5 "long shop name fits", run with a 60-character shop name.
3. **A payment that arrives for an order that is not on screen**, or while on another tab.
   - Behaviour: a toast only, no full-screen takeover.
   - Test: Task 5 "no takeover for another order".
4. **Phones without `navigator.vibrate`** (iPhone) and reduced-motion settings.
   - Behaviour: the paid screen still appears, with no error and no animation under reduced motion.
   - Test: Task 5 "paid without vibrate API" and "reduced motion".
5. **Leaving the full-screen QR** with the back button (hash change).
   - Behaviour: the header and tabs come back.
   - Test: Task 5 "back from QR restores tabs".

---

### Task 1: Browser test harness in the repo

**Files:**
- Create: `tests/e2e/package.json`, `tests/e2e/server.js`, `tests/e2e/mock-backend.js`, `tests/e2e/journey.test.js`
- Modify: `.gitignore` (create if missing): `tests/e2e/node_modules/`, `tests/e2e/shots/`

**Interfaces:**
- Produces:
  - `server.js`: `startServer(root: string, port: number): http.Server`. A directory URL serves its `index.html`, like GitHub Pages.
  - `mock-backend.js`:
    - `makeDb(kind: 'shop'|'new'|'services'): Db`, with the same fixtures as the session scratchpad test;
    - `attachMocks(ctx: BrowserContext, db: Db): Promise<{ pushRealtime(table, type, record): void }>`;
    - CDN files are served from `node_modules/@supabase/supabase-js/dist/umd/supabase.js` and `node_modules/qrcode-generator/qrcode.js`;
    - other CDN URLs get a 404.
  - `journey.test.js`:
    - `node journey.test.js [scenario:lang ...]` runs all scenarios, or only the named ones (`shop:fr`, `shop:en`, `new:fr`, `services:en`);
    - prints `PASS …` / `FAIL …` lines, then `TOTAL problems: N`;
    - exits with code 1 when N > 0;
    - screenshots go to `tests/e2e/shots/`.
  - `package.json` devDependencies, pinned: `@supabase/supabase-js@2.45.4`, `qrcode-generator@1.4.4`. Playwright comes from the machine (not listed); a header comment in `journey.test.js` says so.

- [ ] **Step 1:** Port the 115 checks of the v5 scratchpad test (`test_app.js`) into the three files, unchanged in behaviour.
- [ ] **Step 2:** Run `cd tests/e2e && npm install && node journey.test.js`. Expected: `TOTAL problems: 0`, with 115 PASS lines.
- [ ] **Step 3:** Commit `tests/e2e/*.js tests/e2e/package.json tests/e2e/package-lock.json .gitignore`: "Move the browser journey test into the repo".

### Task 2: New design tokens, self-hosted font, shared components

**Files:**
- Create: `fonts/readex-pro-latin-full.woff2`, `fonts/readex-pro-arabic-full.woff2`, `fonts/OFL.txt` (from `@fontsource-variable/readex-pro@5.3.1`, files `*-full-normal.woff2` and `LICENSE`)
- Modify: `index.html` (the `@font-face` rule, `:root` tokens, and the frame, header, tabs, buttons, inputs, chips, tags, `.sheet`, `.list`, `.row`, modal and toast rules), `tests/e2e/journey.test.js`

**Interfaces:**
- Produces:
  - CSS custom properties `--pine --paper --ink --ink-2 --ok --warn --warn-edge --bad --r-hero --r-card --r-ctl --r-full --sh-card --sh-cta`;
  - classes `.fig` (amount figures) and `.card` (white, `--r-card`, `--sh-card`);
  - the tab bar: 3 equal items; the middle (Encaisser) icon always sits in a solid brand-green pill; the active tab gets `--brand` text.
  - `@font-face`:
    - `font-family "Readex Pro"`, `font-weight 160 700`;
    - `src url(fonts/readex-pro-latin-full.woff2) format("woff2-variations")`, with the latin `unicode-range` of today's rule;
    - a second rule for Arabic with the Arabic range from the font package's `full.css`.

- [ ] **Step 1: Write the failing tests** in `journey.test.js`, scenario shop:fr, on the home screen:
  - `font: Readex Pro loaded`: `document.fonts.check('600 16px "Readex Pro"') === true`, and the response for `fonts/readex-pro-latin-full.woff2` has status 200;
  - `tokens: paper background`: `getComputedStyle(document.body).backgroundColor === 'rgb(241, 245, 242)'`;
  - `tabs: Encaisser pill`: the computed background of `#tabs a[href="#new"] .pill` is `rgb(11, 107, 77)`.
- [ ] **Step 2:** Run `node journey.test.js shop:fr`. Expected: those 3 FAIL.
- [ ] **Step 3:** Implement the tokens, the font faces and the component restyle.
  - Remove the dashed `.opts-btn` border: it becomes a `.card` row.
  - Remove the raised `.fab .ring`: the middle tab uses `.pill`.
  - Update `<meta name="theme-color">` to `#F1F5F2`.
- [ ] **Step 4:** Run `node journey.test.js`. Expected: `TOTAL problems: 0`. Then look at the shots for home, history, more and analysis and fix anything that looks broken.
- [ ] **Step 5:** Commit: "New design tokens, self-hosted Readex Pro, restyled components".

### Task 3: Home screen (money card with 7-day chart, waiting card, thumb-zone button)

**Files:** Modify `index.html` (`VIEWS.home`, new helpers, CSS, `DICT`) and `tests/e2e/journey.test.js`.

**Interfaces:**
- Produces:
  - `weekBars(now = Date.now()): Array<{ day: Date, label: string, v: number, today: boolean, future: boolean }>`:
    - 7 entries, Monday to Sunday of the current week;
    - `v` = sum of paid `amount` where `resolved_at || created_at` falls on that day;
    - `label` = `fDate(day, { weekday: 'narrow' })`.
  - `moneyCard(): string`: a `<section class="money">` that contains:
    - `.money-k` "Reçu aujourd'hui";
    - `.money-v.fig`;
    - `<svg class="week" role="img">` with `<title>` and `<desc>` (one "jour : montant" item per day);
    - a row "Cette semaine" + `.fig` value;
    - `home.firstTip` when nothing has been paid yet.
  - `waitCard(): string`: an `<a class="wait-card card" href="#sales" data-act="go-sales" data-f="pending">` with a 6px `--warn-edge` bar on the inline start, the amount `.fig`, the count, and a red `.tag-late` when any invoice is late.
  - `VIEWS.home` returns: greeting line, `moneyCard()`, `waitCard()`, `a.getpaid` and `p.getpaid-hint`. Its layout is a flex column whose `min-height` fills the screen between header and tabs, with the button at the bottom (`margin-top:auto`).
- New `DICT` keys:

  | Key | French | English |
  |---|---|---|
  | `home.byDay` | Encaissé chaque jour cette semaine | Received each day this week |
  | `home.weekL` | Cette semaine | This week |

- [ ] **Step 1: Write the failing tests**:
  - shop:fr, `home: money card today`: the text of `.money .money-v` matches `/2[\s\u202f\u00a0,]?000/`.
  - shop:fr, `home: 7 bars, today highlighted`:
    - `.money svg.week rect.bar` has 7 elements;
    - exactly 1 has the class `today`;
    - the `<title>` text equals "Encaissé chaque jour cette semaine".
  - shop:fr, `home: week total`: `.money .week-total` matches the computed sum of paid amounts since Monday.
  - shop:fr, `home: waiting card`: `.wait-card` contains `8 400` and `2 paiements`; `.wait-card .tag-late` contains `1 en retard`.
  - shop:fr, `home: button in thumb zone`: the `getBoundingClientRect()` of `.getpaid` satisfies `top > 844 * 0.55` and `bottom <= 844 - tabsHeight`.
  - new:fr, `home: empty money card`: `.money-v` contains `0`, `.money` contains the first-payment tip, and the 7 bars all have height ≤ 4.
  - The existing "only 3 blocks" check: `#view > *` count stays 5.
- [ ] **Step 2:** Run `node journey.test.js shop:fr new:fr`. Expected: the new checks FAIL.
- [ ] **Step 3:** Implement `weekBars`, `moneyCard`, `waitCard`, the new `VIEWS.home` and their CSS:
  - pine surface with `--r-hero`;
  - mint bars: days before today in 45% mint, today in full mint, future days as outlined empty bars;
  - day initials in 14px `#A9CBBE`.
- [ ] **Step 4:** Run `node journey.test.js`. Expected: `TOTAL problems: 0`. Review `shop-fr home` and `new-fr home` shots.
- [ ] **Step 5:** Commit: "Home: green money card with a 7-day chart, waiting card, thumb-zone button".

### Task 4: Encaisser keypad

**Files:** Modify `index.html` (`VIEWS.new`, the click and input handlers, a new product-picker sheet, CSS, `DICT`) and `tests/e2e/journey.test.js`.

**Interfaces:**
- Consumes: `S.draft` (fields `amount: string` of digits, `touched`, `pid`, `qty`), `freshDraft`, `createOrder()` (unchanged).
- Produces:
  - `const MAX_DIGITS = 9`.
  - `pressKey(k: '0'…'9' | '00' | 'del'): void`:
    - updates `S.draft.amount`: no leading zeros, at most `MAX_DIGITS`, `del` removes the last digit;
    - sets `touched = true`;
    - repaints only the figure (`#d-amount` value + `fitFigure()`), without a full render.
  - `fmtDigits(digits: string): string`: groups by locale via `nf(Number(digits))`. Empty input gives `''`.
  - `fitFigure(el: HTMLElement): void`: lowers the font-size from 56 down to 32 until `scrollWidth <= clientWidth`.
  - The amount input `#d-amount`:
    - `type="text"`, `inputmode="none"`, `autocomplete="off"`, `dir="ltr"`, class `fig`, label "Montant";
    - typing on a hardware keyboard keeps digits only (other keys are ignored) and reformats.
  - The keypad: `<div class="keypad" role="group" aria-label="Clavier" dir="ltr">` with 12 `button.key[data-act="key"][data-k]`. The `del` key shows an icon and the label "Effacer".
  - Product chips:
    - at most 6 `.pchip`;
    - then `button.pchip.all[data-act="pick-all"]` "Tous ({n})" when there are more than 6 products;
    - `openProductPicker()` opens a sheet with search; picking a product runs the existing `pick` logic.
  - `.opts-btn` becomes a plain `.card` row (48px+). Everything under Plus d'options is unchanged.
- New `DICT` keys:

  | Key | French | English |
  |---|---|---|
  | `get.keys` | Clavier | Keypad |
  | `get.del` | Effacer | Delete |
  | `get.all` | Tous ({n}) | All ({n}) |
  | `get.pickTitle` | Choisir un produit | Choose a product |

- [ ] **Step 1: Write the failing tests** (shop:fr unless noted):
  - `keypad: 1,5,0,0 → 1 500`: click keys `1`,`5`,`0`,`0`; `#d-amount` value matches `/^1[\s\u202f\u00a0]?500$/`.
  - `keypad: 00 and erase`: then `00` gives `150 000`; `del` gives `15 000`.
  - `keypad: no leading zero`: starting from an empty amount, `0` then `00` leaves the value `''`.
  - `long amount fits`: press `9` ten times. The value has 9 digits, and `#d-amount` has `scrollWidth <= clientWidth`. Run in shop:en too.
  - `hardware keyboard`: focus `#d-amount`, type `25a00`; the value shows `2 500` (fr) and `2,500` (en).
  - `no phone keyboard`: `#d-amount` has `inputmode === 'none'`.
  - `product then keypad`: tap the "Huile" chip, so the value is `1 200`; tap `+` qty, so it is `2 400`; press `del`, so it is `240`.
  - `keypad rtl order`: with `dir=rtl` forced on `<html>`, the first `.key` has `left <` the second `.key`'s `left`.
  - The existing create/QR/invoice/out-of-stock checks still pass, using keypad clicks instead of `fill('#d-amount')`.
- [ ] **Step 2:** Run `node journey.test.js shop:fr shop:en`. Expected: the new checks FAIL.
- [ ] **Step 3:** Implement the keypad, `pressKey`, `fmtDigits`, `fitFigure`, the chips limit, `openProductPicker` and the CSS:
  - keys are 64px tall in a 3-column grid, white `.card` style, digits in 28px `.fig`.
  - `createOrder` reads `Number(S.draft.amount)` as before.
- [ ] **Step 4:** Run `node journey.test.js`. Expected: `TOTAL problems: 0`. Review the getpaid shots.
- [ ] **Step 5:** Commit: "Encaisser: calculator keypad, product shortcuts".

### Task 5: Full-screen QR and the "Paiement reçu" moment

**Files:** Modify `index.html` (`VIEWS.qr`, `render()`, realtime `onRow`, `openMarkPaid`, CSS, `DICT`) and `tests/e2e/journey.test.js`.

**Interfaces:**
- Consumes: `liveBox`, `qrSvg`, `payURL`, `haptic` (existing).
- Produces:
  - `render()` toggles `document.body.classList` `immersive` when `route().name === 'qr'`. In CSS, `.immersive .top` and `.immersive .tabs` are hidden.
  - `qrScreen(o): string`, for a pending order, centred:
    - close link `#home` with `x` icon + "Fermer";
    - ref tag, shop name, `.fig` amount;
    - a white card (`--r-hero`) with the QR at 280px and "Scannez pour payer";
    - the live status;
    - the actions:
      - quick: mark cash, copy, open customer page, cancel;
      - order and invoice: WhatsApp share first;
    - the demo note.
  - `paidScreen(o, celebrate: boolean): string`: a full-screen `section.paid-screen` on `--ok`, white text:
    - a 96px check circle;
    - "Paiement reçu" (or `qr.paidDecl` when not paid by card), the `.fig` amount, the payer line;
    - `paid.demo`;
    - buttons: `home.newSale` (`#new`, `data-act="new-charge"`), WhatsApp thanks when a phone is known, and the details link;
    - `celebrate` adds the class `celebrate`, which plays a check draw and one ring pulse (none under reduced motion).
  - Failed, canceled or expired orders keep the immersive layout, with the status box instead of the QR.
  - `S.celebrate: string|null`:
    - set to the order id when Realtime, or `mark-paid` success, turns a pending order paid while `location.hash === '#qr/' + id`;
    - `VIEWS.qr` consumes it once, calls `haptic()` and clears it.
  - `haptic()` keeps its guard for a missing `navigator.vibrate`.
  - The QR and paid amounts use `fitFigure()` from Task 4 after each render, so 9-digit amounts fit.
- New `DICT` keys:

  | Key | French | English |
  |---|---|---|
  | `qr.scanToPay` | Scannez pour payer | Scan to pay |
  | `paid.title` | Paiement reçu | Payment received |
  | `paid.demo` | Démonstration : aucun vrai paiement. | Demo: no real money moved. |

- [ ] **Step 1: Write the failing tests:**
  - shop:fr, `QR is full screen`: on `#qr/…`, `.top` and `#tabs` are not visible; the shop name and `1 500` are visible; `.qr-card svg` exists.
  - shop:fr, `paid moment`:
    - after the customer pays on `pay.html`, `.paid-screen.celebrate` becomes visible within 6 s;
    - it contains "Paiement reçu" and `1 500`;
    - `window.__vibrated === true`. The test stubs `navigator.vibrate` before the app loads, via `addInitScript`.
  - shop:fr, `no takeover for another order`: while on `#sales`, `pushRealtime('orders','UPDATE', {...pendingOrder, status:'paid'})` shows a toast and no `.paid-screen`.
  - shop:en, `paid without vibrate API`: `addInitScript` deletes `navigator.vibrate`. The paid moment still shows, with no `pageerror`.
  - shop:en, `reduced motion`: the context uses `reducedMotion:'reduce'`; the computed `animation-name` of `.paid-screen .check path` is `none`.
  - shop:fr, `back from QR restores tabs`: `page.goBack()` from `#qr/…` makes `#tabs` visible again.
  - new:fr, `long shop name fits`: set the profile name to 60 characters, create a quick payment, and check no horizontal overflow on `#qr/…`.
  - shop:en, `long amount fits on QR`: create a quick payment of `999999999`. The QR figure has `scrollWidth <= clientWidth`, and the page does not overflow.
- [ ] **Step 2:** Run `node journey.test.js shop:fr shop:en new:fr`. Expected: the new checks FAIL.
- [ ] **Step 3:** Implement `immersive`, `qrScreen`, `paidScreen`, the `S.celebrate` wiring and the CSS.
- [ ] **Step 4:** Run `node journey.test.js`. Expected: `TOTAL problems: 0`. Review the QR and paid shots.
- [ ] **Step 5:** Commit: "Full-screen QR and a green 'Paiement reçu' moment".

### Task 6: Historique grouped by day, with day totals

**Files:** Modify `index.html` (`VIEWS.sales`, `orderRow` markup, the chips CSS, `DICT`) and `tests/e2e/journey.test.js`.

**Interfaces:**
- Produces:
  - `groupByDay(list: Order[]): Array<{ label: string, rows: Order[], paid: number }>`:
    - keeps the current order;
    - `label` from `dayLabel(created_at)`;
    - `paid` = sum of `amount` of paid rows in the group.
  - Markup: each group is a `section.day` with a `.day-head` (label + `.fig` "{a} reçus" when `paid > 0`), then a `.list.card` of rows.
  - Filter chips: only show filters whose count is above 0, plus "all" and the active filter. The `.chips` row gets an end fade (`mask-image`) and stays horizontally scrollable.
- New `DICT` key:

  | Key | French | English |
  |---|---|---|
  | `sales.dayTotal` | {a} reçus | {a} received |

- [ ] **Step 1: Write the failing tests** (shop:fr):
  - `history: day totals`: the first `.day-head` contains "Aujourd'hui", and its total equals the sum of today's paid rows in the fixture.
  - `history: hides empty filters`: there is no chip with a count of 0, except an active one.
  - `history: status tags colours`: `.st.paid` text is `rgb(15, 122, 74)`, and `.st.pending` text is the warn colour.
- [ ] **Step 2:** Run `node journey.test.js shop:fr`. Expected: FAIL.
- [ ] **Step 3:** Implement `groupByDay`, the new `VIEWS.sales` markup and the CSS.
- [ ] **Step 4:** Run `node journey.test.js`. Expected: `TOTAL problems: 0`. Review the history shots.
- [ ] **Step 5:** Commit: "Historique: grouped by day with daily totals".

### Task 7: Plus as tiles with a profile card

**Files:** Modify `index.html` (`VIEWS.more`, CSS, `DICT`) and `tests/e2e/journey.test.js`.

**Interfaces:**
- Produces:
  - `VIEWS.more`:
    - `a.profile-card.card[href="#profile"]` with an initials avatar, the shop name, the city and "Modifier";
    - `nav.tiles` (`grid-template-columns:1fr 1fr`) with 6 tiles, each `a.tile` or `button.tile`. Each tile has an icon in a tinted circle, a title, a subtitle, and an optional `.badge`. The tiles are: alerts (`data-act="notifs"`), stock or catalogue, clients, WhatsApp (`data-act="wa-tool"`), analysis, income;
    - then the language buttons, logout and the about note, as in v5.
- New `DICT` key:

  | Key | French | English |
  |---|---|---|
  | `more.edit` | Modifier | Edit |

- [ ] **Step 1: Write the failing tests**:
  - shop:fr, `plus: tiles 2 per row`:
    - `nav.tiles .tile` has 6 elements;
    - the tops of the first 2 are equal;
    - each tile height ≥ 96.
  - shop:fr, `plus: profile card`: `.profile-card` contains "Épicerie Amel" and goes to `#profile`.
  - The existing per-item navigation checks are updated to the new selectors (`nav.tiles a[href="#stock"]` and so on).
- [ ] **Step 2:** Run `node journey.test.js shop:fr services:en`. Expected: FAIL.
- [ ] **Step 3:** Implement the tiles and the profile card.
- [ ] **Step 4:** Run `node journey.test.js`. Expected: `TOTAL problems: 0`. Review the more shots.
- [ ] **Step 5:** Commit: "Plus: tiles and profile card".

### Task 8: Drawn empty states

**Files:** Modify `index.html` (the `ILLU` constant, `emptyState`, its callers, CSS) and `tests/e2e/journey.test.js`.

**Interfaces:**
- Produces:
  - `const ILLU: Record<'sales'|'stock'|'clients'|'catalog'|'notifs'|'search', string>`: inline SVG drawings in a `0 0 120 96` viewBox, stroke `--brand`, fills mint and tint, `aria-hidden="true"`.
  - `emptyState(art: string, title: string, text: string, actions?: string): string`: uses `ILLU[art]` when it exists, else the `ic(art)` badge as today.
  - Callers:

    | Screen | Drawing |
    |---|---|
    | Historique | `'sales'` |
    | Historique with no matches | `'search'` (new) |
    | Stock | `'stock'` |
    | Clients | `'clients'` |
    | Catalogue | `'catalog'` |
    | Alerts sheet | `'notifs'` |

- [ ] **Step 1: Write the failing test** (new:fr): `empty: drawings`. Each of Historique, Stock and Clients shows `.empty svg.illu`, one `h2`, one `p`, and a `.btn` with an icon.
- [ ] **Step 2:** Run `node journey.test.js new:fr`. Expected: FAIL.
- [ ] **Step 3:** Draw the 6 illustrations and wire them in.
- [ ] **Step 4:** Run `node journey.test.js`. Expected: `TOTAL problems: 0`. Review the empty shots.
- [ ] **Step 5:** Commit: "Drawn empty states".

### Task 9: Customer payment page in the new style with a drawn TEST card

**Files:** Modify `pay.html` (the font, tokens, summary card, the card section, the result screen) and `tests/e2e/journey.test.js`.

**Interfaces:**
- Produces:
  - `pay.html` uses the same `@font-face` (`fonts/…`), the same tokens, `.fig` and the same radii as Task 2.
  - `testCard(holder: string): string`:
    - a `div.test-card` (aspect ratio 1.586) on mint-to-white, with a repeated diagonal "TEST" watermark;
    - the NexaPay logo and "Carte de test";
    - `4242 4242 4242 4242`, `12/30`, `123`, and the holder name, live from the name field;
    - `dir="ltr"`, no chip, no network logo.
  - The amount hero (`.fig`, 44px) sits inside the merchant card. The paid result shows a green 96px check with "Paiement reçu".
  - The Démonstration banner, badge, demo options and every v5 wording stay.
- [ ] **Step 1: Write the failing tests** (shop:fr customer page):
  - `pay: drawn test card`: `.test-card` contains `4242 4242 4242 4242`, `12/30` and "TEST".
  - `pay: no card inputs`: `document.querySelectorAll('input[id^="c-"], input[autocomplete^="cc-"]').length === 0`.
  - `pay: holder follows name`: after `fill('#f-name','Samir Kaci')`, `.test-card .holder` contains "Samir Kaci".
  - `pay: font`: `document.fonts.check('600 16px "Readex Pro"')`.
  - The existing banner, badge, bank-words, targets and overflow checks are kept.
- [ ] **Step 2:** Run `node journey.test.js shop:fr`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `node journey.test.js`. Expected: `TOTAL problems: 0`. Review the pay shots.
- [ ] **Step 5:** Commit: "Customer page: new style and a drawn test card".

### Task 10: Service worker, docs, full run, screenshots to the owner

**Files:** Modify `sw.js`, `docs/REDESIGN.md` and `tests/e2e/journey.test.js`.

**Interfaces:**
- Produces:
  - `VERSION = 'nexapay-v6-1'`;
  - `SHELL` gains `./fonts/readex-pro-latin-full.woff2`;
  - `docs/REDESIGN.md` gets a "v6: new look" section.
- [ ] **Step 1: Write the failing test**: `service worker v6 active`. `caches.keys()` contains `nexapay-v6-1`, and that cache holds `fonts/readex-pro-latin-full.woff2`.
- [ ] **Step 2:** Run `node journey.test.js shop:fr`. Expected: FAIL.
- [ ] **Step 3:** Bump the version, precache the font, write the docs section.
- [ ] **Step 4:** Run `node journey.test.js` twice. Expected: `TOTAL problems: 0` both times, with no warnings.
- [ ] **Step 5:** Commit and push `claude/bold-volta-kylj8n`. Send the owner the screenshots:
  - home, Encaisser, QR, paid, history, Plus, empty, pay page;
  - French at 390×844.

  Do not open a pull request until they approve.
