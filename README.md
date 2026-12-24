# LexGlobe

React + Vite. Run `npm install`, then `npm run dev`.

## Country guides

Every country on the globe opens a guide panel. Guides are plain data files, so writing one needs no API key:

- `src/data/guides/countries/PT.json`: everyday rules and living costs in Portugal
- `src/data/guides/routes/BR-PT.json`: visas and steps for a Brazilian moving to Portugal

To add one, open this repository in Claude Code and run `/build-guide Germany from Brazil`. It researches the guide on the web, saves the files and checks them. `npm run check:guides` checks every guide by hand. A country without a file still shows its flag and basic facts.

Guides are AI drafts, not legal advice, and the panel says so. Read a new guide and open its sources before you merge it.

## Flags

`npm run build:flags` redraws `public/textures/flags-4k.webp` (the globe) and `public/flags/all.webp` (the panel). Run it only when a flag or `src/data/world.json` changes.

## Data credits

- Country facts in `src/data/world.json`: [mledoze/countries](https://github.com/mledoze/countries), Open Database License (ODbL) 1.0. The file is an edited subset and stays under the same license.
- Borders: [world-atlas](https://github.com/topojson/world-atlas), from Natural Earth (public domain).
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
