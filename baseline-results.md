# Phase 1 baseline (pre-restructure)

Environment: Windows, Node v24.22.3, off Replit.

| Step | Result | Notes |
|------|--------|-------|
| `npm ci` | **FAIL** | `ENOTFOUND package-firewall.replit.local` — `package-lock.json` `resolved` URLs point at Replit package firewall |
| `npm run check` | **FAIL** | Incomplete `node_modules`; `tsc: command not found` (script runs via bash on this machine) |
| `npm run build` | **NOT RUN** | Blocked by failed install |

Post-restructure bar: same outcomes or better from `site/` (Replit deployment is the authoritative environment for green `npm ci`).

## Post-restructure (`site/`)

| Step | Result | Notes |
|------|--------|-------|
| `npm run check` (from `site/`) | **FAIL** | Same as pre-move: `tsc: command not found` (incomplete install off Replit) |