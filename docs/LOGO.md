# The NexaPay logo (24 December 2026)

Model 1 of seven, chosen on 24 December 2026: an **N** whose second half is a **check mark**. "Know who has paid." It replaces the "Facettes" mark everywhere: app, customer page, team console, receipt, income file (PDF), installed icons and website.

| Use | First half and name | Check |
| --- | --- | --- |
| On a light ground | `#0B1B33` | `#1D55E6` |
| On a dark ground | `#FFFFFF` | `#6FD3FF` |
| App icon, on `#1546C8` | `#FFFFFF` | `#6FD3FF` |
| One colour | black or white | same colour |

- Files: `docs/logo/` (SVG).
- In the pages: `LOGO(height)` draws the mark, `WORDMARK(height of the N)` draws the name in the logo's own letters. The first half takes the text colour around it, the check takes `--logo`.
- The mark is 1.38 times as high as the N of the name; the space between them is 0.3 times the height of the mark.
- Icons: change `tools/make-icons.js`, then run `node tools/make-icons.js`. Copy `apple-touch-icon.png` to `projet/assets/icon-180.png`.
- The website's film still shows the former logo. It changes with the final version of the film.
- Never stretch it, turn it, add a gradient or a shadow, or draw the check in another colour.
