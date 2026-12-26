# efunda_style

The CatholicSA look as a package. The names are the same as in CatholicSA (`lib/theme/app_theme.dart`,
`lib/widgets/app_page_header.dart`,
`lib/widgets/super_admin_menu_widgets.dart`), so CatholicSA can later import this instead of its own copy.

| Piece | What it is |
| --- | --- |
| `AppColors`, `appSerif` | The palette and heading font |
| `efundaTheme()` | A full Material theme from that palette |
| `AppFrame`, `FrameTab` | The frame of the app: header, page, and the menu in a bar at the bottom |
| `AppPageHeader`, `AppLogo`, `AppBrand` | The stone header with the app name in the middle |
| `SectionLabel` | "I. Section title" with a rule |
| `Pill` | Small tag: `brass`, `sage`, `outline`, `red` |
| `AdminMenuCard`, `AdminSectionHost` | Admin menu row, and a page with the stone header |
| `WithFrameBar` | The same bar on a page opened on top. `AdminSectionHost` has it already |
| `SidePanels`, `HelpTopic`, `HelpLink`, `HelpView` | Help on the left and chat on the right of every page |
| `CenteredContent`, `PaperCard` | Page width and a parchment panel |

Another app can use it straight from this repo:

```yaml
efunda_style:
  git:
    url: https://github.com/TebohoTet/efundahr.git
    path: packages/efunda_style
```
