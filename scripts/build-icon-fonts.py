#!/usr/bin/env python3
"""
Cut the icon fonts down to the icons the app uses.

The full MaterialCommunityIcons and MaterialIcons fonts are 1.6 MB; the app
shows about 20 icons. To add an icon, put its name in ICONS and run:

    pip install fonttools && python3 scripts/build-icon-fonts.py

TypeScript rejects icon names that are not in the generated glyph map.
Icons: Material Design Icons (pictogrammers.com) and Material Icons (Google),
both Apache License 2.0.
"""
import json
from pathlib import Path

from fontTools import subset

ROOT = Path(__file__).resolve().parent.parent
VENDOR = ROOT / "node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons"
OUT = ROOT / "assets/fonts"

ICONS = {
    "MaterialCommunityIcons": [
        "barcode-scan", "camera-outline", "cart-outline", "chevron-right", "content-copy", "creation",
        "food-apple-outline", "lightbulb-on-outline", "plus", "shield-alert-outline", "star", "star-outline",
        "theme-light-dark", "trash-can-outline", "weather-night", "white-balance-sunny",
    ],
    "MaterialIcons": [
        "chevron-right", "code", "directions-run", "gps-fixed", "home", "restaurant", "send", "show-chart",
    ],
}

for family, names in ICONS.items():
    glyphs = json.loads((VENDOR / "glyphmaps" / f"{family}.json").read_text())
    picked = {name: glyphs[name] for name in sorted(names)}
    options = subset.Options(hinting=False, layout_features=[], notdef_outline=True)
    font = subset.load_font(str(VENDOR / "Fonts" / f"{family}.ttf"), options)
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=picked.values())
    subsetter.subset(font)
    target = OUT / f"{family}.subset.ttf"
    subset.save_font(font, str(target), options)
    (OUT / f"{family}.glyphs.json").write_text(json.dumps(picked, indent=2) + "\n")
    print(f"{family}: {len(picked)} icons, {target.stat().st_size} bytes")
