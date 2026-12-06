"""Find eight-connected changed regions in a native pixel mask."""

from heapq import heappush, heapreplace
import re


class _Region:
    def __init__(self, x0, x1, y):
        self.parent = self
        self.x0, self.x1, self.y0, self.y1 = x0, x1, y, y
        self.count = x1 - x0 + 1

    def root(self):
        region = self
        while region.parent is not region:
            region.parent = region.parent.parent
            region = region.parent
        return region

    def merge(self, other):
        self.x0 = min(self.x0, other.x0)
        self.x1 = max(self.x1, other.x1)
        self.y0 = min(self.y0, other.y0)
        self.y1 = max(self.y1, other.y1)
        self.count += other.count
        other.parent = self


def changed_regions(mask, origin=(0, 0), limit=100):
    width, height = mask.size
    rows = mask.tobytes()
    previous, active = [], set()
    largest, total = [], 0

    def finish(regions):
        nonlocal total
        for region in regions:
            total += 1
            ranked = (region.count, -region.y0, -region.x0, -region.y1, -region.x1)
            if len(largest) < limit:
                heappush(largest, ranked)
            elif ranked > largest[0]:
                heapreplace(largest, ranked)

    for y in range(height):
        current, start = [], 0
        for run in re.finditer(b"\\xff+", rows[y * width:(y + 1) * width]):
            x0, x1 = run.start(), run.end() - 1
            region = _Region(x0, x1, y)
            while start < len(previous) and previous[start][1] < x0 - 1:
                start += 1
            for index in range(start, len(previous)):
                left, _, upper = previous[index]
                if left > x1 + 1:
                    break
                other = upper.root()
                if other is not region:
                    region.merge(other)
            current.append((x0, x1, region))
        live = {item.root() for _, _, item in current}
        finish({item.root() for item in active} - live)
        previous, active = current, live
    finish(active)
    ox, oy = origin
    return dict(total=total, truncated=total > limit, items=[
        dict(bounds=[ox - x0, oy - y0, x0 - x1 + 1, y0 - y1 + 1], changed_pixels=count)
        for count, y0, x0, y1, x1 in sorted(largest, reverse=True)
    ])
