# AlertaAnimal — first design briefs

Mobile-first (390×844) screens plus one desktop layout (1280×800), designed for use on the street: one-handed, large tap targets (≥48 px), high contrast, primary action always visible.

| File | Screen | Intent |
| --- | --- | --- |
| `01-mapa` | Live map | Full-screen map with real-time pins, filters, "En vivo" indicator, locate button, floating "Reportar" action and a bottom sheet with nearby reports. |
| `02-reportar` | New sighting | Location from GPS by default, manual address as fallback; photos from camera or gallery; status (lost / injured / I have it); description; sticky publish button. |
| `03-detalle-hilo` | Detail + thread | Photo carousel, status and address, comment thread with one level of replies, composer with "replying to" state. |
| `04-ingreso` | Sign in | Name-only entry, Google as an option, and browsing the map without an account. |
| `05-desktop` | Desktop | Side list + map with popup; same components, wider layout. |

Palette: orange `#e8590c` (alert, primary action), teal `#0b7285` (secondary, "seen"), green `#2b8a3e` (rescued), warm background `#fffaf5`.

## Workflow

- Source: `briefs/*.html` + `briefs/base.css` (tokens).
- OpenPencil documents: `fig/*.fig` — open them in the OpenPencil app to iterate.
- Previews: `png/*.png`.

Regenerate after editing the HTML:

```bash
openpencil import briefs/01-mapa.html --css briefs/base.css --pageName 01-mapa -o fig/01-mapa.fig
openpencil export fig/01-mapa.fig -o png/01-mapa.png
```

Note: re-importing overwrites edits made inside the app. Once you start iterating in OpenPencil, treat the `.fig` as the source.
