# NexaPay v8: take the prototype as far as it can go

Request (2026-12-23): "Improve the prototype. Take it as far as it can go. For prototype, of course."
The request leaves the choices open, so this page records what was chosen and why.

## Why

A prototype exists to be shown. Today, whoever opens NexaPay sees an e-mail form, needs an account, and gets an empty shop.
The paid moment needs two phones. "Mes chiffres", the main option, is a 4,000-pixel page with nine tips stacked before the first chart.

## Goals

1. Anyone can see the whole product in one minute, on one phone, without an account.
2. "Mes chiffres et conseils" becomes the best screen of the app.
3. It feels made for Algeria: Arabic, the credit book ("kridi"), a voice that announces payments.
4. The customer page and the team console are as good as the merchant app.

## Not changing

- The database (nothing is added or altered), the colours "Bleu nuit & Ciel", the Facettes logo, the five tabs, the bell and "Plus" on top.
- Payments stay simulated, "Démonstration" stays visible, and nothing looks like a real bank.
- Encaisser stays one short screen, without a keypad and without hidden products.

## What is built

| Part | What it does |
|---|---|
| Demo without an account | "Voir la démo" opens a filled shop kept in the browser (`demo.js`), with the same rules as the database. Nothing is sent to the server. Four activities to choose from. |
| Customer on the same phone | "Côté client" opens the real customer page in a sheet; paying there turns the merchant screen green. |
| Two phones | The demo QR carries the order. The second phone tells the first one through a temporary Supabase Realtime message (nothing stored). If that message does not arrive, the page says so and the same-phone way still works. |
| Welcome screen | Logo, one drawing, one sentence, "Voir la démo", "Créer un compte", "Se connecter". |
| Mes chiffres | Two short pages: "Conseils" (goal, forecast, three things to do first, questions, score) and "Graphiques" (period, income, days × hours, products, links). |
| Questions | Ready questions answered by rules from the merchant's own payments. The app says so; it is never called AI. |
| Credit book | Who owes what, since when, with a reminder on WhatsApp and "Payé". Uses the existing invoices. |
| Receipts | An image to send or save, for the merchant and the customer, marked as a demonstration. |
| Phone comfort | Hide amounts, pull a sheet down to close it, screen stays on while the QR is shown, voice announcement, offline message, badge and shortcuts on the app icon. |
| Arabic | Merchant app and customer page, right to left, Algerian month names, "دج". The PDF stays in French because its built-in font cannot draw Arabic. |
| Team console | A real phone layout, export to CSV, best merchants and success rate. |

## Approaches considered

- **Demo data:** (a) a shared demo account in Supabase: simple, but visitors would change each other's data and anyone could read what others type;
  (b) screenshots or a video: not usable; (c) a small copy of the backend in the browser. Chosen: (c). Private, instant, works offline.
- **Two phones without an account:** the order travels inside the QR, the answer through Realtime broadcast. Storing demo orders in the database was rejected: it needs a schema change and lets anonymous visitors write.
- **Questions:** a language model would need a server, a key and a budget, and could invent numbers. Rules are exact and free.

## How it is checked

- `node --test tests/unit/*.test.js` for the rules of the demo backend.
- `tests/e2e` on a 390×844 phone: no failed check and no browser error, in French, English and Arabic, light and dark.
