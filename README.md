# LexGlobe

React + Vite. Run `npm install`, then `npm run dev`.

## Country guides

Every country on the globe opens a guide, for any passport. There are two levels:

- **Full guide:** researched on the web for that country and passport, and saved as data files.
- **Basic guide:** built in the browser from public data (`src/utils/basicGuide.js`) wherever a full one is missing, so no country is ever empty. It says if that passport needs a visa, for how long, what it costs and where to apply (`src/data/entry`). It also covers free-movement agreements, document rules, prices and the legal system. Ways to stay come from the guide written for Brazilians, without the entries marked `"brazilOnly": true`.

Full guides are plain data files, so writing one needs no API key:

- `src/data/guides/countries/PT.json`: everyday rules and living costs in Portugal
- `src/data/guides/routes/BR-PT.json`: visas and steps for a Brazilian moving to Portugal

To add one, open this repository in Claude Code and run `/build-guide Germany from Brazil`. It researches the guide on the web, saves the files and checks them. Run `npm run check:guides` yourself at any time. The country then moves to "Full guide" in the menus by itself.

To refresh the visit rules, clone [travel-requirements/entry-requirements](https://github.com/travel-requirements/entry-requirements) and run `npm run build:entry -- <that folder>`.

To refresh the other public data, clone [factbook/factbook.json](https://github.com/factbook/factbook.json) and run `npm run build:basics -- <that folder>`. The apostille list and driving sides are in `scripts/build-basics.mjs`, and the agreements between countries are in `src/data/agreements.json`.

Full guides are AI drafts, not legal advice, and the panel says so. Read a new guide and open its sources before you merge it.

## Flags

`npm run build:flags` redraws `public/flags/<CODE>.webp` (the globe) and `public/flags/all.webp` (the panel). Run it only when a flag or `src/data/world.json` changes.

## Data credits

- Country facts in `src/data/world.json`: [mledoze/countries](https://github.com/mledoze/countries), Open Database License (ODbL) 1.0. The file is an edited subset and stays under the same license.
- Basic guides: [The World Factbook](https://github.com/factbook/factbook.json) (public domain, closed in February 2026) and World Bank purchasing power parities through [datasets/ppp](https://github.com/datasets/ppp) (World Bank data, CC BY 4.0).
- Visit rules: adapted from the TravelRequirements.info [Entry Requirements Dataset](https://travelrequirements.info/data/), AXG Sp. z o.o., [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Shortened and grouped by `scripts/build-entry-rules.mjs`.
- Globe: country outlines from [world-atlas](https://github.com/topojson/world-atlas) (Natural Earth, public domain), relief from the [three-globe](https://github.com/vasturiano/three-globe) example images (NASA), clouds from [Natural Earth III](https://www.shadedrelief.com/natural3/) by Tom Patterson.
- Flags: [flag-icons](https://github.com/lipis/flag-icons), MIT.

---

# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
