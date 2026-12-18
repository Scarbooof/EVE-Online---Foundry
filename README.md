# Foundry 1.1.1

An EVE Online industry planner for manufacturing, reactions, inventory, job scheduling and market comparisons between C-J6MT and Jita.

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

The second command requires Python 3. On Windows you can also use `py scripts/package.py`. This creates Foundry-1.1.1-Cloudflare.zip with index.html at the archive root. Use that generated archive for Pages Direct Upload. If you removed or renamed public assets, clear the generated dist folder before rebuilding.

For a Git-connected Pages build, use Node 24, build command `npm run build` and output directory `dist`. The build includes a Worker for /api/market. Static hosting alone, including GitHub Pages, cannot run that endpoint.

## Credits

EVE Online and associated game data and artwork belong to CCP Games. Foundry is an independent fan project. Jita 4-4 station quotes come from Fuzzwork. C-J6MT quotes and weekly movement come from Goonmetrics. Charts show the last three calendar months of completed daily highs in The Forge from CCP ESI. Missing trading days are left blank. Third-party dependencies retain their respective licenses.

## Version 1.1.1

Choose Industry config → Slot allocation → Scheduling priority. Prioritize batches is the default for new and existing settings. Prioritize time allows extra batches even when all jobs fit in one batch. Equal durations favor fewer batches. Both modes respect fixed blueprint copies and search contiguous groups in workload order within dependency layers.

The Products and Inventory panels now have matching heights. The direct upload archive skips _routes.json. The Worker forwards static requests to Pages assets.

## Version 1.0.6

Foundry uses lib/loadout.json on first visit and when restoring defaults. Only the exact 1.0.5 default layout is automatically corrected on upgrade. Custom layouts remain in place. To inspect the new defaults in a previously used browser, open Industry config and choose Reset config, then Restore defaults. Review the draft before submitting.

Sales estimates show gross line values and packaged volume. Total revenue deducts sales tax and any seller broker fee. Profit deducts material purchases including any buyer broker fee and job costs. Surplus uses the selected sale market and side at quoted prices, separately from profit. In a stage with over 20 full batches of one activity, the header groups identical full batches with a multiplier. Expand the stage for individual batches.

The comparison modifier switches between raw quotes and adding the configured broker fee to bids. Basket assignments include Jita freight. The shopping list shows total cargo volume and collapsible market lists. History snapshots for the new materials use The Forge daily highs from CCP ESI. Live prices depend on the market service.

The PI tab covers 8 Tier 4, 21 Tier 3 and 24 Tier 2 commodities.

Price comparison loads all built-in lists, saved categories and the saved basket once per page load. Select Refresh prices to include newly added items or update all quotes. Switching tabs uses the current quotes. Historical charts still load on expansion.

Sales estimates appear between the shopping list and surplus. Copy in the planner shopping list copies material names and purchase quantities. The other result tabs copy their table with column headings.

Move a production type by dragging its card or selecting it and then choosing Move here. Empty stages can be saved and are skipped in schedules. Move all cards out of a stage before deleting it. Drag its number to reorder stages.

## Scheduling and blueprint copies

In batch priority mode, when the minimum job count exceeds the slot limit, Foundry sorts workloads within dependency layers and searches for batch boundaries. Large searches can sample boundaries or use compact packing. Reaction and manufacturing slots remain separate.

A quantity alone gives one run per copy for fixed blueprints, including Navy, pirate, Triglavian, EDENCOM and CONCORD ships. For example, Worm,10 creates ten one-run jobs. Ishtar,2,Accelerant,5 preserves five two-run copies. Standard T1 hulls and automatic component orders can share spare slots. Drag a stage number to reorder stages or focus it and press Alt with the up or down arrow key.
