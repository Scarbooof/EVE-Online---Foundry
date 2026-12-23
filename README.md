# Foundry 1.3.4 (THE GREAT RELEASE)
https://www.youtube.com/watch?v=HTuE0Lcb74E

An EVE Online industry planner for manufacturing, reactions, invention, copying, material trees market comparisons between C-J6MT and Jita.

https://foundry-boh.pages.dev/

Ideation by Scarbooof. Made by G (chatGPT).

# Features #
My bitchass is too lazy to write, probably will be a guide soon.

Foundry v1.3.4

This update focuses on improving invention and copying accuracy, making job queues easier to follow in-game, and refining the planner interface.

Invention & Copying

- Reworked copying and invention scheduling to account for the maximum licensed runs per BPC.
- Copy jobs now produce maximum-run BPCs, with all newly copied runs used for invention.
- Material requirements, installation costs and durations now account for the additional invention attempts.
- Added BPO availability settings with a default of one original per blueprint and individual overrides.
- Existing T1 BPC inventory now directly reduces copying requirements.
- Identical copying requirements are consolidated across orders.
- T2 invention and T3 reverse engineering are scheduled separately.
- Uneven job allocations are displayed as separate rows for easier installation in-game.

Invention Planner

- Added column sorting to Job queue, Shopping list and Surplus.
- Added a sales market selector for surplus valuation.
- Added unit price, total price, volume and total volume to Surplus.
- Reordered and renamed the five summary statistics.
- Simplified job queue columns and rebalanced column widths.
- Simplified batch headers and slot indicators.
- Updated copied results to match the revised tables.

Production Planner
- Removed the redundant expandable inventory usage section beneath the shopping list.
