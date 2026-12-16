#!/usr/bin/env python3
"""按 plan.json 把采集帧 + 字幕 + 结尾卡合成为连续 PNG 序列。"""
import json
import os
import sys
from PIL import Image

plan = json.load(open(sys.argv[1], encoding='utf-8'))
out_dir = plan['outDir']
os.makedirs(out_dir, exist_ok=True)
cap_cache = {}


def load_cap(path):
    img = cap_cache.get(path)
    if img is None:
        img = Image.open(path).convert('RGBA')
        cap_cache[path] = img
    return img


for i, frame in enumerate(plan['frames']):
    base = Image.open(frame['src']).convert('RGB')
    caps = frame.get('caps') or []
    if caps:
        base = base.convert('RGBA')
        for cap in caps:
            alpha = cap.get('alpha', 1.0)
            if alpha <= 0.001:
                continue
            overlay = load_cap(cap['file'])
            if alpha < 0.999:
                overlay = overlay.copy()
                overlay.putalpha(overlay.getchannel('A').point(lambda v: int(v * alpha)))
            base.alpha_composite(overlay, (0, int(cap.get('dy', 0))))
        base = base.convert('RGB')
    base.save(os.path.join(out_dir, '%05d.png' % (i + 1)), compress_level=1)
    if (i + 1) % 100 == 0:
        print('composed', i + 1, flush=True)

print('done', len(plan['frames']))
