# AlvaeraRouter PNG implementation

The implementation uses the existing React, Vite, Tailwind CSS, and Lucide stack. The PNGs in `export/` supply the layout and artwork references. The site renders HTML, CSS, and React components. Provider logos are individual image assets. Plus Jakarta Sans and JetBrains Mono are self-hosted with their OFL notices. [Plus Jakarta Sans](https://fonts.google.com/specimen/Plus%2BJakarta%2BSans) · [JetBrains Mono](https://fonts.google.com/specimen/JetBrains%2BMono) · [LobeHub logo assets](https://github.com/lobehub/lobe-icons)

The URLs below include a hash so a bookmarked route works with both the Vite server and the existing Go server's single HTML entry point. A production build with `VITE_DIRECT_API=true` calls `https://api.alvaerarouter.biz.id` for the dashboard, Playground, and System status. The default Vercel build uses relative paths and rewrites. [Vercel rewrites](https://vercel.com/docs/routing/rewrites)

## Screen inventory

A dash means the corresponding layout was derived from the other viewport. Identical page names across desktop and mobile refer to one responsive route.

| Route | Desktop reference | 390 px reference |
| --- | --- | --- |
| `#/` | Page Content | Page Content-3 |
| `#/models` | Public Website — AI Model Marketplace | Mobile — Public ! AI Model Marketplace |
| `#/models/deepseek-flash` | Public Website — Model Detail | Mobile — Public ! Model Detail |
| `#/pricing` | Page Content-1 | Mobile — Public ! Pricing |
| `#/providers` | Public Website — AI Providers | Mobile — Public ! AI Providers |
| `#/docs` | Public Website — API Documentation | Mobile — Public ! API Documentation |
| `#/playground` | Page Content-2 | Mobile — Public ! AI Playground |
| `#/status` | Public Website — System Status | Mobile — Public ! System Status |
| `#/login` | Authentication Body | Mobile — Auth ! Login |
| `#/register` | Authentication — Register | Mobile — Auth ! Register |
| `#/forgot-password` | Authentication — Forgot Password | Authentication Body-2 |
| `#/reset-password` | Authentication Body-1 | Mobile — Auth ! Reset Password |
| `#/verify-email` | Authentication — Email Verification | Mobile — Auth ! Email Verification |
| `#/workspace` | Workspace Shell | Mobile — Workspace ! Overview |
| `#/workspace/keys` | User Dashboard — API Key Management | Mobile — Workspace ! API Key Management |
| `#/workspace/usage` | User Dashboard — Token Usage Analytics | Mobile — Workspace ! Token Usage Analytics |
| `#/workspace/activity` | Workspace Shell-1 | Mobile — Workspace ! Request Activity Logs |
| `#/workspace/request-states` | User Dashboard — Request States | State Specimen Content |
| `#/workspace/credits` | User Dashboard — Credit Balance and Top Up | Mobile — Workspace ! Credit Balance and Top Up |
| `#/workspace/billing` | User Dashboard — Billing and Transactions | Mobile — Workspace ! Billing and Transactions |
| `#/workspace/settings` | Workspace Shell-2 | Mobile — Workspace ! Account Settings |
| `#/admin` | Workspace Shell-3 | Workspace Shell-7 |
| `#/admin/users` | Admin Dashboard — User Management | Mobile — Admin ! User Management |
| `#/admin/models` | Admin Dashboard — AI Model Management | Mobile — Admin ! AI Model Management |
| `#/admin/providers` | Workspace Shell-4 | Mobile — Admin ! AI Provider Management |
| `#/admin/routing` | Admin Dashboard — AI Routing Configuration | Mobile — Admin ! AI Routing Configuration |
| `#/admin/servers` | Admin Dashboard — Server Management | Mobile — Admin ! Server Management |
| `#/admin/containers` | Workspace Shell-5 | Mobile — Admin ! Container Management |
| `#/admin/monitoring` | Admin Dashboard — Infrastructure Monitoring | Mobile — Admin ! Infrastructure Monitoring |
| `#/admin/transactions` | Admin Dashboard — Transaction Management | Mobile — Admin ! Transaction Management |
| `#/admin/settings` | Workspace Shell-6 | Mobile — Admin ! Platform Settings |
| `#/workspace/containers`, `#/workspace/roadmap` | Existing product requirements | Existing product requirements |

The 62 screen and content references in the table pair with 31 component, token, and export-board fragments.

| Fragment family | Count | Implementation |
| --- | ---: | --- |
| AI Gateway — Design System | 1 | Theme variables, typography, controls, cards, tables, code, request states, and charts |
| AlvaeraRouter Public Navigation and Public Navigation Instance | 4 | Public header and mobile navigation dialog |
| Authentication Header and Footer | 6 | Authentication header, branding, help link, and footer |
| AlvaeraRouter App Header, Application Header Instance, Workspace Header Instance, Mobile Workspace Navigation | 10 | Workspace header, account menu, sidebar, mobile drawer, and mobile bottom navigation |
| Section Title and Section Count | 10 | Design board grouping labels. Their underlying screens appear in the inventory. |

## Implementation and visual differences

- Desktop uses the reference's dark canvas, lime actions, low-contrast borders, and mono metadata. The existing light theme remains available from the account menu. Shared page headings, metrics, controls, status styles, and record tables use the same tokens.
- Mobile uses the 390 px layouts as the reference. Search filters and pagination remain available within the narrow catalog and data tables. The workspace drawer exposes every route, and the bottom bar contains the four shortcuts indicated by the corresponding user and admin designs.
- Public catalog examples and USD rates come from the design fixtures. The live workspace uses backend amounts in IDR, actual request statuses, and token counts available in the API. Cache and latency show an unavailable value where the API does not return those metrics. Charts plot loaded records in UTC and show an empty state when no activity exists.
- The existing APIs serve sign-in, registration, session and role checks, API keys, usage, credits, billing, provider/model management, and customer containers. Admin screens outside the connected catalog use labeled sample data. Account settings support a local theme preference and show profile fields read-only. Password recovery and email verification layouts indicate that the corresponding services are unavailable.
- Registration follows the current 15-character minimum. The sign-in checkbox remembers the email on the device. Session duration remains controlled by the backend.
- Desktop details and docs use the exported panel layout. Mobile code blocks wrap long commands. The Playground includes a mode selector, and the live mode requires a customer API key and a configured model alias. Simulated model responses and payment operations are labeled.
- Full frames use their native viewport. Component-only exports were aligned below their corresponding header for comparison. Desktop authentication fragments that are 1 px wider than the composed screen were compared at the enclosing 1440 px width.

## Verification results

- Chromium covered 33 routes at 390, 768, 1024, 1440, and 1920 px. The 165 checks found no page-level horizontal overflow, failed font loads, or unexpected error states in the screenshot fixtures.
- Chromium captured 66 viewport screenshots. The 62 supplied screen references were compared side by side, including the mobile reset validation state. The main corrections were the mobile gutters, catalog card widths, provider marks, table row density, and provider priority panels on desktop.
- Browser interactions covered responsive navigation, model search, Playground sample and API modes, reset validation, the API key dialog, mobile table filters and expanded columns, local theme settings, and logout.
- A separate smoke test used the real Go application with isolated PostgreSQL and a Redis-compatible service. It covered admin catalog creation, price and model activation, customer registration and login, simulated top-up and credit, key creation and revocation, a stub gateway completion, usage and ledger display, CSV download, simulated container lifecycle and logs, and role checks.
- `npm run lint`, `npm run typecheck`, `npm run build`, and `git diff --check` passed.
- Production deployment, actual sandbox QRIS checkout, upstream inference, and the Docker adapter were outside the local verification. The design comparisons use synthetic responses to control the visual fixture data.

Local review artifacts are in `/tmp/alvaera-slicing`. Start with `visual-review.html` for the paired captures. `viewport-results.json` contains the breakpoint measurements.

## Orbital hero

The landing hero retains the two-column placement from `Page Content.png`. The right panel contains a procedural version of the navbar's Network mark, eight labeled model nodes, and an explicitly labeled request simulation. The original trace is available in the panel's expandable footer. The static illustration shares the same canvas dimensions as the WebGL view.

The frontend pins Three.js 0.187.0, React Three Fiber 9.8.2, Drei 10.7.9, Framer Motion 15.0.3, and Three.js types 0.187.0. The Fiber root registers only the scene's required Three.js constructors. Reflection lighting is generated locally from a small texture. The lazy scene is approximately 201 kB gzip, down from 267 kB for the first implementation. Vite reports the scene chunk above its 500 kB uncompressed size threshold. [React Three Fiber Canvas and custom roots](https://r3f.docs.pmnd.rs/api/canvas) · [Framer Motion and reduced motion](https://motion.dev/docs/react-use-reduced-motion)

Mobile and tablet lower pixel density and simulation detail. The canvas stops continuous draws offscreen, when the tab is hidden, or when playback is paused. Reduced-motion preferences select the static drawing without loading the 3D scene. The same drawing is used if WebGL initialization fails or the context is lost.

Chromium verified the production build at 390, 768, 1024, 1440, and 1920 px. All eight labels rendered at every width. The measured DPR stayed at or below 1.0, 1.15, and 1.4 for the mobile, tablet, and desktop tiers. The recorded layouts had zero horizontal overflow and zero measured layout shift. The WebGL draw count stayed constant during both manual pause and the offscreen observation windows.

The browser also verified mouse parallax, CTA navigation, the expandable trace, lazy loading, reduced motion, unavailable WebGL, and recovery to the static scene after a forced context loss. The run had no uncaught JavaScript errors. Fiber emitted an upstream Three.js Clock deprecation warning, and Chromium emitted a warning while tearing down the deliberately lost context. Verification used Chromium's software WebGL renderer. Physical-device GPU frame rates were outside this run.

The hero screenshots and measurements are in `/tmp/alvaera-orbit`.

## Integrated hero and brand mark

The landing composition now uses a transparent, full-height scene beside the headline and CTAs. The separate Live Route Trace includes the simulation disclosure and motion control. The count under the CTAs reflects the shipped sample catalog. Model badges reveal names on hover, focus, or selection. Their eight mesh bodies and rims are batched into two instanced draws.

The source used for the A symbol was the local `Dynamic Blue Geometric A Logo.png`. The vector traces its three opaque contours, preserving the negative space and curved crossbar. The vector overlapped 98.5% of the source silhouette by intersection-over-union at the 50% alpha threshold, after scaling the source and SVG to 1125 × 750 with matching coordinates. The alpha comparison isolates the silhouette from the raster illumination. The shared Logo component applies the design-system accent or current text color. The favicon and thin beveled 3D extrusion use the same SVG. [Three.js SVGLoader](https://threejs.org/docs/pages/SVGLoader.html) · [Three.js ExtrudeGeometry](https://threejs.org/docs/pages/ExtrudeGeometry.html)

The orbital marks reuse the OpenAI and DeepSeek artwork and use individually sized WebP masks for Claude, Gemini, Meta, Qwen, Mistral, and Grok. The frontend loads these from the same origin. [LobeHub provider mark assets](https://github.com/lobehub/lobe-icons)

The refined build was exercised in Chromium at 390, 768, 1024, 1440, and 1920 px with the Go server’s content security policy. Desktop hero heights measured 620–704 px. The browser recorded no horizontal overflow or uncaught errors and measured about 0.006 cumulative layout shift in the run. It verified the shared mark in the public header and footer, documentation, login, workspace and admin headers, and session loading. Dashboard branding was exercised with synthetic session responses.

A 900-second orbit sample across representative viewport aspect ratios and pointer extremes kept the provider discs inside the canvas. Browser checks also covered pointer parallax, model detail hover and selection, Escape, the CTA, trace expansion, pause and offscreen draw counts, reduced motion, and WebGL failure and loss. The current lazy 3D chunk is approximately 210 kB gzip. GPU verification used Chromium’s software renderer.

The final captures, vector comparison, and browser measurements are in `/tmp/alvaera-refinement`.
