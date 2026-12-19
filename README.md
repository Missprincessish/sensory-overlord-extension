# Sensory Overlord

A browser extension that calms overstimulating web pages, built by a creator with C-PTSD and brain injuries.
It changes only the page, never your browser.

**Project page, demo video and screenshots:** https://sensory-overlord.synomize.io/
**Demo video:** https://youtu.be/1CO0glGn_QM

## What it does
- One big ON/OFF (double-click the toolbar shield) that puts every page back to normal
- Dark mode on every website: soft gray, never pitch black, pictures keep their colors, no white flash
- Hand-tuned Dark look for Google Docs (calibrated by hand), plus "Gentle gray" for any white page
- Stop flashing and motion, calm blocks over moving ads, bigger text, OpenDyslexic font
- Swap colors that bother you, color names with hex codes for color-blind users
- TLDR: explains any page at a 4th-grade reading level (Cloudflare Workers AI, Llama 3.3 70B)
- Read aloud, saved pages, Request A Website
- Settings are saved and sync across your signed-in browsers

## Try it (Chrome or Microsoft Edge, about a minute)
1. Download this repository (green **Code** button, then **Download ZIP**) and unzip it.
2. Open `chrome://extensions` or `edge://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick the `extension` folder.
4. Click the shield in your toolbar. A short guide shows every button.

No account or API key is needed. TLDR and Request A Website use our hosted server.

Firefox: [addons.mozilla.org/firefox/addon/sensory-overlord](https://addons.mozilla.org/en-US/firefox/addon/sensory-overlord/) (pending review). Chrome Web Store and Edge Add-ons: submitted.

## Build the store packages (optional)
Node.js 18+ and `zip`. No npm packages.
- `node tools/make-early-css.mjs` regenerates the no-flash CSS from `extension/src/modes.js`
- `node tools/make-chrome.mjs` builds the Chrome/Edge zip in `dist/`
- `node tools/make-firefox.mjs` builds the Firefox zip in `dist/`

## Tech
Plain JavaScript, HTML and CSS, Manifest V3. Backend (not in this repository): Cloudflare Workers, D1 and Workers AI.
Built with help from Claude (AI coding assistant); design, features and hand-tuned color work by Angie Wilkinson.

## License
All rights reserved. See [LICENSE](LICENSE). Public to read, not open source.
