# The presentation website

The website that explains NexaPay is in the folder `projet/`. It has three pages: French, English and Arabic.

| Page | Address once it is on `main` |
| --- | --- |
| French | https://nexapaydz.vercel.app/projet/ |
| English | https://nexapaydz.vercel.app/projet/en/ |
| Arabic | https://nexapaydz.vercel.app/projet/ar/ |

It uses no cookies, no tracking and no outside files. The app does not link to it and does not keep it offline.

## Change a text, a price or a link

1. Open `tools/site/content.js`. Every word is there, in the three languages. The fees are in `FEES`, the links in `LINKS`.
2. Change the text in French, English **and** Arabic. A `~` keeps two words on the same line.
3. Run `node tools/build-site.js`. It writes the pages again in `projet/`. Do not edit the files in `projet/` by hand: the next build replaces them.
4. Run `node --test tests/unit/site.test.js`.

To show a "write to us" button, put the public address in `LINKS.contact` (`mailto:…` or `https://wa.me/213…`).

## Files

- `tools/site/page.js`: the order of the sections. `site.css`: the look. `site.js`: the payment to try, the dots, the film, the fee calculator.
- `projet/assets/`: logo, font, film and subtitles, pictures of the app for each language, and the picture shown when the link is shared.

## Check it like a visitor

`cd tests/e2e && node site.test.js` opens the three languages on five screen sizes, with the keyboard and with reduced motion (Playwright needed).

## Give it its own address

In Vercel: **Add New > Project**, import this repository a second time, set **Root Directory** to `projet`, then **Deploy**. Then change `LINKS.site` in `content.js` to the new address and build again.

## Keep in mind

- The film: 2 min 28, 1920 x 1080, 60 frames a second, in `projet/assets/film/`. To change it, replace `nexapay.mp4`, `poster.webp` and the three `.vtt` files (same names), then build: the page asks for the new files by itself. Keep the film under 50 MB, with its index at the start (`ffmpeg -movflags +faststart`).
- The film's voice comes from a free ElevenLabs account: non-commercial use, with elevenlabs.io credited. Record it again before NexaPay sells anything.
- The numbers about Algeria have their sources at the bottom of the page. The 309 accounts are the team's own count.
