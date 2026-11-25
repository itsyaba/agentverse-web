# AgentVerse visual system

## Direction

Mission control is a working operations screen. Its distinctive move is a **mission route**: a clear, transit-like sequence of task stops with service handoffs, approvals and payment state. A later 3D city can use the same event data. The route remains a conventional, accessible UI rather than a decorative map.

The supplied plan pins a premium dark sci-fi operations center. The first screen expresses that through a deep blue-violet shell, crisp typography, disciplined density and a restrained luminous route. Navigation and controls use familiar web patterns.

## Tokens

| Token | Value | Use |
| --- | --- | --- |
| Night | `#080A12` | page ground |
| Slate | `#111827` | work surfaces |
| Raised | `#182234` | selected surface |
| Text | `#E8EDF5` | primary copy |
| Muted | `#A9B8CC` | secondary copy |
| Violet | `#9945FF` | active route and selection |
| Mint | `#14F195` | completed work |
| Cyan | `#38BDF8` | information artifacts |
| Amber | `#FBBF24` | pending payment or approval |
| Rose | `#FB7185` | failure |

Typography: Lexend for display and UI, with system fallbacks. Small measurement and sequence labels use tabular numerals. Body text aims for a 65–75 character measure. Headings are sentence case; data labels may be uppercase only where they function as compact table headers.

Spacing follows an 8px rhythm, with denser grouping inside mission details and more room between major work areas. Borders encode surface boundaries; glow is reserved for the active mission route.

## First screen

```text
┌ navigation ┬──────────────── mission title, status, fixture mode ────────────────┐
│            │ objective and budget controls                                         │
│ AgentVerse ├──────────────── mission route ────────────────┬── mission activity ┤
│ Mission    │ ATLAS → SCOUT → analysis → ECHO               │ ordered events    │
│ Agents     ├────────────────────────────────────────────────┴───────────────────┤
│ Receipts   │ report and service details / payment state                         │
└────────────┴──────────────────────────────────────────────────────────────────────┘
```

On narrow screens, navigation becomes a compact header, the mission route stays above the event feed, and controls remain full-width and keyboard reachable. The map has an equivalent ordered task list. Reduced-motion users see state changes without moving particles.

## Content rules

- Fixture events are labeled **Simulated** at the screen and individual payment state. Never show a transaction hash or Explorer link for fixture data.
- Actual outputs, source URLs, audio and receipts appear only after a provider or devnet integration returns verified evidence.
- A pending payment is amber and says pending. A confirmed payment is mint only after reconciliation.
- Errors name the failed step and recovery action.

## Decision record

The founder delegated design decisions and asked for no further questions. The design exercise considered city map, transaction statement, arrivals board, architectural plan, expedition chart, transit route and radar. The seeded direction selected the transit route; the external roll service was unavailable, so no challenger boards were returned. The brief's dark operations aesthetic remains binding.
