"""Tiny deterministic RGBA pixel canvas for the project art generators."""
from functools import lru_cache
from math import sqrt
from pathlib import Path
from struct import pack
from zlib import compress, crc32


@lru_cache(None)
def rgba(color):
    if isinstance(color, str):
        color = color.lstrip("#")
        if len(color) in (3, 4):
            color = "".join(c * 2 for c in color)
        color = bytes.fromhex(color)
    return bytes(color) + (b"\xff" if len(color) == 3 else b"")


def chunk(tag, data):
    return pack(">I", len(data)) + tag + data + pack(">I", crc32(tag + data))


class Canvas:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.data = bytearray(w * h * 4)

    def dot(self, x, y, color):
        x, y = round(x), round(y)
        if 0 <= x < self.w and 0 <= y < self.h:
            i = 4 * (y * self.w + x)
            self.data[i:i+4] = rgba(color)

    def rect(self, x, y, w, h, color):
        left, right = max(0, round(x)), min(self.w, round(x+w))
        if right <= left:
            return
        row = rgba(color) * (right - left)
        for j in range(max(0, round(y)), min(self.h, round(y+h))):
            i = 4 * (j * self.w + left)
            self.data[i:i+len(row)] = row

    def line(self, x1, y1, x2, y2, color):
        dx, dy = x2 - x1, y2 - y1
        steps = max(1, round(max(abs(dx), abs(dy))))
        for i in range(steps + 1):
            self.dot(x1 + dx*i/steps, y1 + dy*i/steps, color)

    def ellipse(self, cx, cy, rx, ry, color):
        for y in range(-round(ry), round(ry)+1):
            dx = round(rx * sqrt(max(0, 1 - (y/(ry or 1))**2)))
            self.rect(cx-dx, cy+y, 2*dx+1, 1, color)

    def save(self, path):
        stride = 4 * self.w
        raw = b"".join(b"\0" + self.data[i:i+stride] for i in range(0, len(self.data), stride))
        hdr = pack(">IIBBBBB", self.w, self.h, 8, 6, 0, 0, 0)
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", hdr) +
                         chunk(b"IDAT", compress(raw, 9)) + chunk(b"IEND", b""))
