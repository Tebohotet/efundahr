# Colours, type and widgets

eFundaHR uses the CatholicSA look. The values are in `packages/efunda_style/lib/src/theme.dart`; these sites repeat them in `docs-shared/theme/custom.css`. Change both together.

| Token | Hex | Used for |
| --- | --- | --- |
| `ink` | `#26241F` | Text |
| `paper` | `#E9E2D0` | Background |
| `paperDark` | `#DDD3BA` | Panels, side navigation |
| `paperLight` | `#F6F2E7` | Text fields and dialogs |
| `stone` | `#324054` | Title bar |
| `stoneDark` | `#232C3A` | Headings |
| `brass` | `#A9822F` | Main buttons, icons, "needs attention" |
| `sage` | `#4C7A5E` | "Good" |
| `red` | `#9B3B32` | "Stopped" and errors |

`paperLight` and `red` are new; the rest are CatholicSA's.

Headings use Times New Roman (`appSerif`). Body text uses the system font.

## Pills

<span class="ehr-pill">Waiting for a check</span> <span class="ehr-pill sage">Verified</span> <span class="ehr-pill outline">Draft</span> <span class="ehr-pill red">Suspended</span>

Use `StatusPill('employee', status)` for a status: the text, colour and explanation come from the status list. Use `Pill` only for other short tags.

## Sections

`SectionLabel(numeral: 'II', title: 'Papers')` gives the numbered heading with a rule. Put a button in `trailing`.

## Logo

There is no designed logo yet. The wordmark is `docs-shared/theme/logo.svg` (copied to each site's `public` folder).
