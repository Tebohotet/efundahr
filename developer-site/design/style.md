# Colors, type & widgets

eFundaHR looks the same as CatholicSA on purpose, so that people who use both feel at home. The values are in `packages/efunda_style/lib/src/theme.dart`; these sites repeat them in `docs-shared/theme/custom.css`. The build stops when the two differ.

When CatholicSA's design changes, make the same change here.

| Token | Hex | Used for |
| --- | --- | --- |
| `ink` | `#26241F` | Text |
| `paper` | `#E9E2D0` | Background |
| `paperDark` | `#DDD3BA` | Panels, side navigation |
| `stone` | `#324054` | Title bar |
| `stoneDark` | `#232C3A` | Headings |
| `brass` | `#A9822F` | Main buttons, icons, "needs attention" |
| `sage` | `#4C7A5E` | "Good" |
| `red` | `#9B3B32` | "Stopped" and errors |

`red` is new; the rest are CatholicSA's.

Headings use Times New Roman (`appSerif`). Body text uses the system font.

## Pills

<span class="csa-pill">Waiting for a check</span> <span class="csa-pill sage">Verified</span> <span class="csa-pill outline">Draft</span> <span class="csa-pill red">Suspended</span>

Use `StatusPill('employee', status)` for a status: the text, colour and explanation come from the status list. Use `Pill` only for other short tags.

## Sections

`SectionLabel(numeral: 'II', title: 'Papers')` gives the numbered heading with a rule. Put a button in `trailing`.

## The frame of the app

`AppFrame` gives every page CatholicSA's frame: a stone header over the full width with the app name in the middle, the page title and account menu below it, and the menu in a bar at the bottom. The header text and the page content share one centered column of at most 1200 pixels.

`AppPageHeader` is that header by itself, for pages opened on top. It shows a back arrow when there is somewhere to go back to.

`AdminSectionHost` is the page on top, with everything in it: the header, the person icon (`AppBrand.account`, set once in `main()`), Help, Chat, and the bar of the frame it was opened from. A page with a `Scaffold` of its own goes in `WithFrameBar`. `AppFrame.open('people')` goes to the tab with that help.

## Help and chat at the sides

`SidePanels` puts Help on the left and Chat on the right of every page. `AppFrame` and `AdminSectionHost` have it inside. See [Help and chat in another app](/plug-and-play/help-and-chat).

Two things differ from CatholicSA on purpose. An open panel lies over the page, so nothing moves. On a phone there is a thin bar at the bottom instead of two round buttons, because those cover what is under them.

## Workflows on these sites

`<ol class="flow"><li><b>Payroll</b>Prepares it</li>...</ol>` shows steps next to each other with an arrow, and below each other on a phone. The style is at the end of `docs-shared/theme/custom.css`.

## These sites

`custom.css` is CatholicSA's file with one extra block, "Top bar": the links are centered, the bar runs to the right edge and its text is light enough to read. CatholicSA's own sites do not have that block yet.

## Logo

There is no designed logo yet. The wordmark has the same size and lettering as CatholicSA's, with a person instead of the church: `docs-shared/theme/logo-light.svg` and `logo-dark.svg` (copied to each site's `public` folder), and `AppLogo` in the app.
