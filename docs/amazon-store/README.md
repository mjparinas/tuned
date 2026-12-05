# Amazon Appstore listing assets

Built for the Amazon Developer Console from Tuned’s brand mark and sample-data screenshots (no real providers, networks or sports brands). [Fire TV](../decisions/tv.md#fire-tv), [premium](../decisions/premium.md).

App title, short description, full description and keywords: see [`listing.txt`](listing.txt) (paste into the Console; never name a provider, channel or sports brand).

## Upload map

### Tablet assets (required even for Fire TV)

| Console field                         | File                               |
| ------------------------------------- | ---------------------------------- |
| Large icon 512×512 PNG                | `assets/tablet-icon-512.png`       |
| Small icon 114×114 PNG                | `assets/tablet-icon-114.png`       |
| Screenshots (min 3)                   | `assets/tablet-shot-01-…` … `06`   |
| Promotional image 1024×500 (optional) | `assets/tablet-promo-1024x500.png` |
| Video                                 | skip unless you have a demo        |

### Fire TV assets

| Console field                 | File                                     |
| ----------------------------- | ---------------------------------------- |
| App icon 1280×720 PNG         | `assets/firetv-icon-1280x720.png`        |
| Screenshots 1920×1080 (min 3) | `assets/firetv-shot-01-…` … `08`         |
| Background image 1920×1080    | `assets/firetv-background-1920x1080.png` |

Upload at least **firetv-shot-01** through **03**, plus the icon and background.

## Rebuild

From the repo root (needs Pillow):

```bash
python3 docs/amazon-store/generate.py
```
