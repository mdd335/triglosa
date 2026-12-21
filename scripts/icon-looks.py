"""Makes the app icon's other looks out of the dark one the app ships with,
into src-tauri/icons/looks/<look>/:

    python scripts/icon-looks.py            # every look
    python scripts/icon-looks.py light-warm # one

Wants numpy, scipy and Pillow. Nothing here is part of the app's build: the files it
writes are kept in the repository.

The dark icon (icons/source.png, ios-source.png) is
recoloured, not drawn again, so every look keeps its shapes, shading,
highlights and shadows exactly. Each pixel is split into its ground and,
near a row, its row:

  - the three rows are found by their colour, ordered top to bottom, and a
    pixel at a row's edge is a share of the row and a share of the ground,
    measured along the line between their two colours;
  - a row keeps its own shading: its lightness is moved and its chroma
    scaled so that its middle lands on the look's colour, its hue turned to
    the look's hue (OKLCH, as the window's colours are given);
  - the ground keeps its gradient and its shadows, laid onto the look's
    ground: the gradient's top and bottom mapped onto the look's, a shadow
    the same step darker (a little more on a light ground, where it reads
    less), the light rim dropped. A look on the dark ground keeps it as it
    is.

The rows' colours are the reading window's underlines (src/ui/style.css,
--wmark* the terms, cold; --vmark* the verbs, warm) in the scheme of the
look's ground, made stronger for an icon as the dark one's were: lighter
and more saturated, the reddest a little towards red.

Only the iPhone offers the looks. Each gets ios-source.png, its Home Screen
icon, and flat.png, the settings' picture (the squircle at 128 px without
its shadow, as icons/flat.png is cut, made from the look's source.png).
"""

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "src-tauri" / "icons"

# The light ground, the same under both light looks (author 2026-12-19):
# lightness at the top and the bottom, chroma, hue (OKLCH), and how much
# deeper a shadow falls than on the dark ground. None keeps the dark icon's
# own slate, the same under both dark looks.
LIGHT_GROUND = {"L_top": 0.975, "L_bottom": 0.905, "C": 0.014, "h": 75, "shadow": 1.3}

# Each row's middle (OKLCH), top to bottom.
LOOKS = {
    # The light scheme's verb underlines (oklch .66 .15 95, .62 .17 58,
    # .53 .2 8) made stronger (author 2026-12-19, "optimiert-warm").
    "light-warm": {
        "ground": LIGHT_GROUND,
        "rows": [(0.80, 0.17, 88), (0.70, 0.19, 55), (0.58, 0.21, 18)],
    },
    # The light scheme's term underlines (.6 .14 148, .57 .14 205,
    # .53 .15 262) made stronger alike.
    "light-cool": {
        "ground": LIGHT_GROUND,
        "rows": [(0.72, 0.18, 148), (0.68, 0.13, 205), (0.58, 0.18, 262)],
    },
    # The dark scheme's verb underlines (.84 .12 95, .76 .14 58, .68 .16 8)
    # on the dark icon's slate, made stronger as its term rows were.
    "dark-warm": {
        "ground": None,
        "rows": [(0.83, 0.17, 90), (0.74, 0.18, 57), (0.64, 0.2, 15)],
    },
}

SOURCES = ["source.png", "ios-source.png"]


# ---- OKLab ----

M1 = np.array([[0.4122214708, 0.5363325363, 0.0514459929],
               [0.2119034982, 0.6806995451, 0.1073969566],
               [0.0883024619, 0.2817188376, 0.6299787005]])
M2 = np.array([[0.2104542553, 0.7936177850, -0.0040720468],
               [1.9779984951, -2.4285922050, 0.4505937099],
               [0.0259040371, 0.7827717662, -0.8086757660]])


def srgb_to_linear(c):
    c = np.asarray(c, float) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055) * 255


def linear_to_oklab(c):
    return np.cbrt(c @ M1.T) @ M2.T


def oklab_to_linear(lab):
    return ((lab @ np.linalg.inv(M2).T) ** 3) @ np.linalg.inv(M1).T


def oklch_to_linear(L, C, h):
    h = np.radians(h)
    return oklab_to_linear(np.stack([L, C * np.cos(h), C * np.sin(h)], -1))


def in_gamut(L, C, h):
    rgb = oklch_to_linear(L, C, h)
    return np.all((rgb >= -1e-4) & (rgb <= 1 + 1e-4), -1)


def fit_chroma(L, C, h):
    """The chroma lowered, where it must be, until the colour is in sRGB."""
    fits = in_gamut(L, C, h)
    if fits.all():
        return C
    low, high = np.zeros_like(C), C.copy()
    for _ in range(18):
        middle = (low + high) / 2
        good = in_gamut(L, middle, h)
        low, high = np.where(good, middle, low), np.where(good, high, middle)
    return np.where(fits, C, low)


# ---- the recolouring ----

def recolour(source, target, look):
    picture = Image.open(source)
    pixels = np.array(picture.convert("RGBA")).astype(float)
    height, width = pixels.shape[:2]
    rgb, alpha = pixels[..., :3], pixels[..., 3]
    linear = srgb_to_linear(rgb)
    lab = linear_to_oklab(linear)
    L, A, B = lab[..., 0], lab[..., 1], lab[..., 2]
    C = np.hypot(A, B)
    h = np.degrees(np.arctan2(B, A)) % 360

    # The three rows: the saturated, opaque parts, the three largest, top
    # to bottom; every pixel near one belongs to the nearest.
    core = ndimage.binary_opening((C > 0.09) & (alpha > 250), iterations=2)
    labelled, count = ndimage.label(core)
    sizes = ndimage.sum(core, labelled, range(1, count + 1))
    biggest = [int(i) + 1 for i in np.argsort(sizes)[::-1][:3]]
    biggest.sort(key=lambda i: np.argwhere(labelled == i)[:, 0].mean())
    rows = np.zeros((height, width), int)
    for number, i in enumerate(biggest, 1):
        rows[labelled == i] = number
    distance, (near_y, near_x) = ndimage.distance_transform_edt(rows == 0, return_indices=True)
    nearest = rows[near_y, near_x]

    # The ground's own gradient, as a smooth surface fitted to the ground
    # away from the rows and their shadows.
    ground = (distance > 40) & (alpha > 250) & (C < 0.07)
    y, x = np.mgrid[0:height, 0:width] / max(height, width)
    terms = np.stack([np.ones_like(x), x, y, x * x, y * y, x * y], -1)
    fitted = np.linalg.lstsq(terms[ground], L[ground], rcond=None)[0]
    gradient = terms @ fitted
    ground_ab = np.array([np.median(A[ground]), np.median(B[ground])])

    spec = look["ground"]
    if spec is None:
        ground_out = linear
    else:
        top, bottom = np.percentile(gradient[ground], 99), np.percentile(gradient[ground], 1)
        scale = (spec["L_top"] - spec["L_bottom"]) / (top - bottom)
        step = L - gradient
        lightness = spec["L_top"] - (top - gradient) * scale + np.where(step < 0, step * spec["shadow"], 0)
        ground_out = oklch_to_linear(lightness, np.full_like(L, spec["C"]), np.full_like(L, spec["h"]))

    share = np.zeros((height, width))
    rows_out = np.zeros_like(linear)
    for number, (L_new, C_new, h_new) in enumerate(look["rows"], 1):
        inside = core & (rows == number)
        L_old, C_old, h_old = np.median(L[inside]), np.median(C[inside]), np.median(h[inside])
        towards = np.array([np.median(A[inside]), np.median(B[inside])]) - ground_ab
        along = ((A - ground_ab[0]) * towards[0] + (B - ground_ab[1]) * towards[1]) / (towards @ towards)
        near = (nearest == number) & (distance < 8)
        share[near] = np.clip(along[near], 0, 1)
        lightness = L + (L_new - L_old)
        hue = h + (h_new - h_old)
        chroma = fit_chroma(lightness, C * (C_new / C_old), hue)
        rows_out[near] = oklch_to_linear(lightness, chroma, hue)[near]
    share[core] = 1

    mixed = share[..., None] * np.clip(rows_out, 0, 1) + (1 - share[..., None]) * np.clip(ground_out, 0, 1)
    out = np.where((alpha > 0)[..., None], np.clip(np.round(linear_to_srgb(mixed)), 0, 255), rgb)
    result = Image.fromarray(np.concatenate([out, alpha[..., None]], -1).astype(np.uint8), "RGBA")
    result.convert(picture.mode).save(target, optimize=True)


def flat(source, target):
    """The squircle alone, at 128 px, as icons/flat.png is cut."""
    picture = Image.open(source).convert("RGBA")
    ys, xs = np.nonzero(np.array(picture)[..., 3] > 200)
    box = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)
    picture.crop(box).resize((128, 128), Image.LANCZOS).save(target, optimize=True)


def make(name):
    folder = ICONS / "looks" / name
    folder.mkdir(parents=True, exist_ok=True)
    for source in SOURCES:
        recolour(ICONS / source, folder / source, LOOKS[name])
    flat(folder / "source.png", folder / "flat.png")
    (folder / "look.json").write_text(json.dumps(LOOKS[name], indent=2) + "\n")
    print(f"made {folder.relative_to(ROOT)}")


if __name__ == "__main__":
    for name in sys.argv[1:] or LOOKS:
        if name not in LOOKS:
            sys.exit(f"No look named {name}; there are {', '.join(LOOKS)}.")
        make(name)
