# CPA Console

The sidebar groups tasks by object. Access controls client keys. Upstream holds provider accounts and credentials. Routing assigns requests. Activity shows traffic and logs. System holds server and plugin settings. The command palette (Ctrl or ⌘ K) uses the same destinations and the form's YAML paths.

## Layout

The shadcn-svelte Sidebar is 16 rem wide, fixed to the viewport height, and collapses with Ctrl or ⌘ B. Below 768 px it becomes a sheet. A sticky 56 px toolbar holds search, the server and version, theme, reload and log out. The main column stops at 72 rem with 32 px gutters (16 px on phones).

Every page opens with the same header: the title on the left and the page's own actions on the right (`pageActions` in `src/lib/ui.svelte.ts`). A toolbar of search, filters and a cards/list toggle follows where the page lists records.

Records sit on cards (`bg-card`, a 1 px ring, 14 px radius). Lists of settings sit on one card with hairline rows, label left and control right above 720 px. Account and quota cards wrap in a grid of 330 px minimum columns. Editors for one record (key policy, account settings, provider, plugin) open in a right-hand sheet with a fixed footer. Page-wide drafts (settings, routing, rules) end in a sticky save bar. Confirmations use an alert dialog whose action names the consequence.

## Quota and health

`Meter` draws every quota window the same way in Accounts, Account quota and key policies: label, percent used, time until reset, and a 6 px bar. A key cap shows as a tick on the bar. `RequestStrip` shows the last 20 ten-minute blocks of an account's requests, colored by that block's success rate. `ProviderBadge` gives each provider a stable hue, so the same provider reads the same on every page.

## Type and controls

The system font, 14 px body with 1.5 line spacing, tabular figures. Page titles are 24 px, section headings 16 px. Keys, models, YAML and logs use the monospace stack. Controls are the shadcn-svelte nova set at 32 px high; phone inputs use 16 px text to avoid zoom. Selects, switches, checkboxes, toggle groups, collapsibles, dropdown menus, dialogs, sheets, tooltips, the command palette and toasts all come from shadcn-svelte.

## Color

[Layout CSS](src/routes/layout.css) defines the color roles. Teal (`primary`) marks the current destination, the primary action, healthy request blocks and quota in normal use; `accent` is its tint for selected items. Amber (`warning`) marks quota at 80 % or more and degraded request blocks. Red (`destructive`) marks errors, exhausted quota and destructive actions. Numbers and labels always carry the same information as the color.

The theme menu offers Match device, Light, White and Dark. Light tints the page gray behind white cards, White removes the tint, Dark uses charcoal surfaces. The page resolves Match device to Light or Dark before first paint. Reduced motion removes animation and transitions.
