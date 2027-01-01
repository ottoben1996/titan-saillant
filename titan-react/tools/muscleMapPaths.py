"""Extract and simplify the GymMane body outline for TITAN's mobile preview."""

from pathlib import Path
import json
import math
import re

project = Path(__file__).resolve().parents[1]
source = project.parent / 'gymmane-fork/lib/catalog'
coordinate = re.compile(r'-?\d+(?:\.\d+)?')
path_expr = re.compile(r"r'([^']+)'")
tolerance = .65


def midpoint(a, b):
    return ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)


def distance_from_line(point, a, b):
    length = math.hypot(b[0] - a[0], b[1] - a[1])
    if not length:
        return math.dist(a, point)
    return abs((b[0] - a[0]) * (a[1] - point[1]) - (a[0] - point[0]) * (b[1] - a[1])) / length


def flatten(points, depth=0):
    a, b, c, d = points
    if depth >= 9 or max(distance_from_line(b, a, d), distance_from_line(c, a, d)) < tolerance:
        yield d
        return
    ab, bc, cd = midpoint(a, b), midpoint(b, c), midpoint(c, d)
    left, right = midpoint(ab, bc), midpoint(bc, cd)
    middle = midpoint(left, right)
    yield from flatten((a, ab, left, middle), depth+1)
    yield from flatten((middle, right, cd, d), depth+1)


def simplify(points):
    remaining = [points[0]]
    for point in points[1:]:
        if math.dist(remaining[-1], point) <= .51:
            continue
        if len(remaining) > 1:
            a = remaining[-2]
            b = remaining[-1]
            goes_forward = (b[0]-a[0])*(point[0]-b[0]) + (b[1]-a[1])*(point[1]-b[1]) > 0
            if goes_forward and distance_from_line(b, a, point) < .24:
                remaining[-1] = point
                continue
        remaining.append(point)
    return remaining


def shorten(path):
    pts = []
    for kind, args in re.findall(r'([A-Za-z])([^A-Za-z]*)', path):
        assert kind in {'M', 'L', 'C', 'Z'}
        values = list(map(float, coordinate.findall(args)))
        pairs = list(zip(values[::2], values[1::2]))
        if kind in {'M', 'L'}:
            pts.extend(pairs)
        if kind == 'C':
            for i in range(0, len(pairs), 3):
                pts.extend(flatten((pts[-1], *pairs[i:i+3])))
    encoded = ' '.join(f'{round(x)},{round(y)}' for x, y in simplify(pts))
    return 'M' + encoded + 'Z'


def section(file, key):
    return re.search(r'\b' + key + r' = [\[{](.*?)(?:\n\];|\n\};)', file, re.S)[1]


def paths(file, key):
    return [shorten(value) for value in path_expr.findall(section(file, key))]


def make(file, women=False):
    base = 'female' if women else 'body'
    muscle_key = 'femaleFills' if women else 'muscleFills'
    return {
        'base': paths(file, base + 'BaseMain'),
        'lite': paths(file, base + 'BaseLite'),
        'head': paths(file, 'femaleHead') if women else [],
        'headInner': paths(file, 'femaleHeadInner') if women else [],
        'groups': {key: [shorten(path) for path in path_expr.findall(value)] for key, value in
                   re.findall(r"'(\w+)':\s*\[(.*?)\n  \]", section(file, muscle_key), re.S)},
    }


art = {'male': make((source / 'body_svg.dart').read_text('utf8')),
       'female': make((source / 'body_svg_female.dart').read_text('utf8'), women=True)}
assert len(art['male']['groups']) == len(art['female']['groups']) == 14
(project / 'src/muscleMapPaths.json').write_text(json.dumps(art, separators=(',', ':')) + '\n', 'utf8')
