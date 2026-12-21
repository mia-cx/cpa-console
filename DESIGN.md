# CPA Console

The sidebar groups tasks by object. Access controls client keys. Upstream holds provider accounts and credentials. Routing assigns requests. Activity shows traffic and logs. System holds server and plugin settings. The command palette uses the same destinations and the form's YAML paths.

## Layout

A 230 px sidebar and sticky 60 px toolbar keep navigation and connection controls visible. At 860 px the sidebar becomes a drawer. The main column stops at 1120 px. Rows use hairline dividers, with a 16 px gap between form groups. Account and quota cards wrap as space allows. Wide tables and timelines scroll locally.

## Type and controls

The system font loads with the page. Tabular figures align counts. Body text is 14 px with 1.5 line spacing and headings step from 15 to 18 to 28 px. YAML, keys and logs use monospace. Rounded buttons and inputs share borders and a visible focus outline. Phone controls use 16 px input text. Nested settings expand in place and save actions stay within reach at the bottom.

## Color

[Layout CSS](src/routes/layout.css) defines the Tailwind and shadcn-svelte color roles. Teal marks the current destination, primary action and quota progress. Red marks errors and destructive actions. Labels and numbers carry the same information as the chart colors. White keeps navigation white, Light adds a gray tint, Dark uses charcoal surfaces, and Automatic follows the device. Dialogs use a dim backdrop. Reduced motion disables transitions.
