# NexaPay visual redesign (v6): design

Approved in conversation on 2026-12-16. The owner said: "yes go ahead, run with it".

## Intent

The v5 redesign made the merchant app simpler, but the owner found the look "so bad". v5 kept the old v4 visual style: pale cards, flat colours, thin buttons, a dashed "options" box.

This round redesigns the **look itself**. The goal is for NexaPay to look like a polished, modern payment app:

- a shop owner trusts it at first glance;
- it looks good when it is shown to people.

This is my reading. The owner did not correct it.

## Goals

- **One strong style**:
  - deep NexaPay green (`#0B6B4D`) with the mint from the logo (`#7FE3B6`);
  - white cards with soft shadows and rounder corners;
  - big, bold numbers.
- **Home**:
  - a green "money" card at the top: today's total in large white numbers, this week below it, and a small 7-day bar chart;
  - a white "En attente" card with an orange edge and a red "en retard" tag;
  - a big Encaisser button near the thumb.
- **Encaisser**:
  - a calculator keypad with big keys, like a cash register, instead of the phone keyboard;
  - the amount shows huge at the top;
  - products are one-tap buttons;
  - then "Afficher le QR".
- **QR screen**:
  - a full-screen view to turn towards the customer: amount, shop name, big QR;
  - when the customer pays, the whole screen turns green with a big check mark, "Paiement reçu", and a vibration.
- **Historique**: grouped by day, with a total for each day and coloured status tags.
- **Plus**: big tiles, two per row, like the icons on a phone.
- **Customer payment page** (`pay.html`):
  - the same new style, with a drawn "TEST" card;
  - the Démonstration banner stays.
- **Empty screens**: a small drawing and one sentence on what to do.
- **Screenshots of every screen** go to the owner before anything goes live (merged to `main`).

## Non-goals

- No database change. The backend stays exactly as it is.
- No new features, and no removed features.
- The admin console (`admin.html`) is unchanged, unless the owner asks later.

## Anti-goals: a failure even if it "works"

- Looking like a real bank, CIB, Edahabia or Algérie Poste on `pay.html`, or hiding the "Démonstration" marks.
- Losing any v5 rule:
  - 3 tabs (Accueil, Encaisser, Historique);
  - only 3 things on the home screen;
  - tap targets of 48 px or more;
  - an icon and a label on every button;
  - plain words;
  - green = paid, orange = waiting, red = failed or late;
  - French + English;
  - ready for right-to-left (Arabic).
- Breaking the offline app (PWA), or keeping old cached files. The service worker version must be bumped.
- Browser errors, or sideways scrolling on a 390 px phone.

## Constraints

- **Static files on GitHub Pages:**
  - `index.html` and `pay.html` are single files with inline CSS and JS;
  - supabase-js 2.45.4 and qrcode-generator 1.4.4 come from jsdelivr;
  - the font is Readex Pro, which also covers Arabic.
- **The money card's 7-day chart** must stay part of "money received this week". It is not a fourth home item:
  - it is small and has no axes;
  - it has an accessible label and a text alternative.
- **The keypad** must not be the only way to enter an amount:
  - it must keep working with a hardware keyboard and screen readers;
  - the amount field stays a real input, read-only on touch, driven by the keypad.
- **Every feature reachable in v5 stays reachable:**
  - options: link, invoice, customer, validity, due date;
  - stock, catalogue, clients, WhatsApp, analysis, income file, profile, alerts, CSV, demo data, wipe, install.

## Approaches

1. **Restyle in place (chosen; my call, because the owner handed me the how).**
   - Keep the single-file vanilla HTML/JS app.
   - Replace the design layer: CSS tokens and components.
   - Rewrite the templates of the screens that change: home, Encaisser, QR, Historique, Plus, empty states, `pay.html`.
   - Trade-off: a large CSS rewrite inside a 3,400-line file.
   - Benefits: no build step, the same hosting, the same tests, and no risk to the data code.
2. **Rebuild with a framework and a build step** (React/Tailwind). Rejected:
   - it adds tooling to a static GitHub Pages site;
   - it rewrites working data and Realtime code;
   - it makes the offline app harder;
   - it delivers nothing the owner asked for that option 1 cannot.
3. **Re-skin colours and fonts only.** Rejected: it cannot deliver the keypad, the full-screen QR with the "paid" moment, the day groups or the tile menu, which are what the owner approved.

## Decided

- Everything under Goals, as listed. That is the design as approved.

## Left to the builder

These are my calls, inside the constraints above:

- exact spacing, shadow, radius and type scale;
- the drawing style of the empty-state illustrations;
- the keypad layout (`1–9`, `00`, `0`, erase) and how products appear next to it;
- how the "paid" celebration animates, respecting reduced-motion settings;
- how the full-screen QR view is laid out;
- tile icons and colours in Plus.
