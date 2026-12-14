#!/usr/bin/env python3
"""Slice a packed sprite atlas into per-frame rects.

Approach that actually survives these atlases:
  1. binarise the alpha channel (alpha > 24)
  2. erode it a little so glow halos / soft shadows that bridge two
     neighbouring frames get cut apart
  3. run-length connected-component labelling (union-find)
  4. keep components big enough to be a frame, expand each bbox back by
     the eroded margin, then clip to the real (uneroded) ink
  5. write rects.json + a numbered overlay png for eyeballing

usage: python3 scripts/dump-probe/atlas-slice.py <atlas.png> <outdir>
"""
import json
import os
import sys
from collections import defaultdict

from PIL import Image, ImageDraw, ImageFilter

ALPHA_MIN = 24
ERODE = 1


def label(mask_img):
    w, h = mask_img.size
    px = mask_img.load()
    parent = {}
    boxes = {}

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    def union(a, b):
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[max(ra, rb)] = min(ra, rb)

    runs = []  # (y, x0, x1, label)
    next_label = 0
    prev = []
    for y in range(h):
        cur = []
        x = 0
        while x < w:
            if px[x, y]:
                x0 = x
                while x < w and px[x, y]:
                    x += 1
                x1 = x - 1
                lab = None
                for (py, p0, p1, pl) in prev:
                    if p1 >= x0 and p0 <= x1:  # 8-connectivity via +/-1 overlap
                        if lab is None:
                            lab = pl
                        else:
                            union(lab, pl)
                if lab is None:
                    lab = next_label
                    parent[lab] = lab
                    next_label += 1
                cur.append((y, x0, x1, lab))
                runs.append((y, x0, x1, lab))
            else:
                x += 1
        prev = cur

    for (y, x0, x1, lab) in runs:
        r = find(lab)
        b = boxes.get(r)
        if b is None:
            boxes[r] = [x0, y, x1, y]
        else:
            b[0] = min(b[0], x0)
            b[1] = min(b[1], y)
            b[2] = max(b[2], x1)
            b[3] = max(b[3], y)
    return list(boxes.values())


def main():
    src, outdir = sys.argv[1], sys.argv[2]
    os.makedirs(outdir, exist_ok=True)
    im = Image.open(src).convert('RGBA')
    w, h = im.size
    alpha = im.getchannel('A')
    mask = alpha.point(lambda v: 255 if v > ALPHA_MIN else 0)
    if ERODE:
        mask = mask.filter(ImageFilter.MinFilter(ERODE * 2 + 1))

    boxes = label(mask)
    boxes = [b for b in boxes if (b[2] - b[0] + 1) >= 12 and (b[3] - b[1] + 1) >= 12]
    # expand back over the erosion margin
    grown = []
    for (x0, y0, x1, y1) in boxes:
        grown.append([max(0, x0 - ERODE - 1), max(0, y0 - ERODE - 1),
                      min(w - 1, x1 + ERODE + 1), min(h - 1, y1 + ERODE + 1)])
    # sort reading order
    grown.sort(key=lambda b: (round(b[1] / 40), b[0]))

    rects = []
    for i, (x0, y0, x1, y1) in enumerate(grown):
        rects.append({'i': i, 'x': x0, 'y': y0, 'w': x1 - x0 + 1, 'h': y1 - y0 + 1})

    with open(os.path.join(outdir, 'rects.json'), 'w') as f:
        json.dump({'source': os.path.basename(src), 'w': w, 'h': h, 'rects': rects}, f, indent=1)

    ov = im.copy()
    bg = Image.new('RGBA', (w, h), (255, 0, 255, 255))
    bg.alpha_composite(ov)
    ov = bg.convert('RGB')
    d = ImageDraw.Draw(ov)
    for r in rects:
        d.rectangle([r['x'], r['y'], r['x'] + r['w'] - 1, r['y'] + r['h'] - 1],
                    outline=(0, 255, 0))
        d.rectangle([r['x'], r['y'], r['x'] + 15, r['y'] + 10], fill=(0, 0, 0))
        d.text((r['x'] + 1, r['y'] - 1), str(r['i']), fill=(0, 255, 0))
    ov.save(os.path.join(outdir, 'overlay.png'))

    print(f'{len(rects)} frames from {w}x{h}')
    sizes = defaultdict(int)
    for r in rects:
        sizes[(r['w'], r['h'])] += 1
    for (sx, sy), n in sorted(sizes.items(), key=lambda kv: -kv[1])[:20]:
        print(f'  {sx}x{sy}  x{n}')


if __name__ == '__main__':
    main()
