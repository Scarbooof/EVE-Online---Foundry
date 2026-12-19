# Foundry 1.3.3

An EVE Online industry planner for manufacturing, reactions, invention, copying, material trees, inventory, job scheduling and market comparisons between C-J6MT and Jita.

Written by G, ideation by Scarbooof.

## Start locally

Install Node.js 24 with npm. In a terminal in the folder containing this README, run

```sh
npm ci
npm test
npm run dev
```

Open http://127.0.0.1:8788 in your browser. Stop with Ctrl+C and restart after editing the code. The preview builds once per start. No Cloudflare account or API key is required for local development.

## Put the project on GitHub

1. Create an empty local repository with GitHub Desktop.
2. Extract the source archive and copy its contents into the repository folder. Keep README.md, package.json and .gitignore at the top level.
3. Review the changes and commit them. Use Publish repository and choose the visibility you want.

The private flag in package.json prevents npm package publication. GitHub visibility is controlled separately. The ignore file keeps installed dependencies, generated builds and local environment files out of Git.

## Where to edit

| Path | Contents |
| --- | --- |
| app/page.jsx | Planner, navigation and application state |
| app/invention.jsx, lib/invention.mjs, lib/science.mjs | Invention and copying |
| app/tree-view.jsx, lib/tree.mjs | Interactive material trees |
| app/globals.css | Layout and themes |
| app/industry.jsx, app/stage-editor.jsx, app/item-lists.jsx | Configuration, production stages and list controls |
| app/comparison.jsx, app/trends.jsx | Market comparisons and charts |
| lib/plan.mjs, lib/industry.mjs, lib/stages.mjs | Production calculations, job allocation and types |
| lib/settings.mjs, lib/pricing.mjs | Settings and pricing logic |
| app/api/market/route.ts | Station prices and regional market history |
| lib/*.json, public/ | Bundled data, price snapshots and icons |
| scripts/ | Build, preview, packaging and optional catalog preparation |
| tests/ | Node tests and reference data |

The included catalogs are ready to use. The optional Python catalog tools require external data in the formats specified in their source. Browser settings are local to each site origin. Live updates require internet access and the upstream market service. Bundled prices are snapshots.

## Build for Cloudflare Pages

After installing dependencies, run

```sh
npm run build
python scripts/package.py
```

The second command requires Python 3. On Windows you can also use `py scripts/package.py`. This creates Foundry-1.3.3-Cloudflare.zip with index.html at the archive root. Use that generated archive for Pages Direct Upload. If you removed or renamed public assets, clear the generated dist folder before rebuilding.

For a Git-connected Pages build, use Node 24, build command `npm run build` and output directory `dist`. The build includes a Worker for /api/market. Static hosting alone, including GitHub Pages, cannot run that endpoint.

## Credits

EVE Online and associated game data and artwork belong to CCP Games. Foundry is an independent fan project. Jita 4-4 station quotes come from Fuzzwork. C-J6MT quotes and weekly movement come from Goonmetrics. Charts show the last three calendar months of completed daily highs in The Forge from CCP ESI. Missing trading days are left blank. Third-party dependencies retain their respective licenses.

## Version 1.3.3

Production inventory now uses all available stock. Existing On hand entries carry over. Reserve entries are discarded. Manufacturing sits beside Reaction, and Invention sits beside Market. The science fields are now labelled Invention index and Copying index.

Industry config now includes credits, separate Scheduling and Market cards and a Capital fee selector. Normal uses the configured market fees. Zero waives sales tax and broker fees for capital hulls, including freighters and supercapitals. Components and job costs retain their usual fees.

Tree view shows Steps and Types beside zoom after selection. Types balances groups across columns to make the fitted diagram larger.


Category actions and Tree view controls now sit beside their page titles. Structure editors group the delete icon with the move arrows. Planner widths and main tabs stay stable when results appear.

Production scheduling priority in Industry config applies to manufacturing and reactions. Time priority may use extra batches. Batch priority minimizes the number of batches first. Both search sorted, contiguous partitions. Very large batch searches may sample boundaries. Fixed BPCs keep their runs. Automatic jobs round runs per slot up to a whole number and include all extra production in material demand and fees.

Copy and invention always minimize batch count. Enter Cerberus,2,Accelerant,10 or Tengu,27,Optimized Augmentation,Intact,5 in the invention planner. Owned BPCs reduce demand before the safety multiplier. Attempts are probabilistic. Each slot gets the same number of attempts within a job.

The supplied defaults use time priority for production and 10 slots in each pool. The defaults include a Sotiyo research lab and a dedicated Supercapital structure. Existing settings are retained. To load the bundled defaults, use Industry config → Reset config → Restore defaults → Submit.

Tree view opens with the whole graph fitted to the viewport and displays base recipe quantities and volumes. Drag a node to reposition it, pan on the background and scroll to zoom. Steps and Types are independent of production stages. Switching tabs keeps the tree until page refresh.

Price comparison uses a one-hour shared quote cache. Refresh prices requests fresh quotes. The Cloudflare direct upload package omits _routes.json.
