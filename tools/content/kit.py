"""Helpers for writing chapter content (missions, dialogue, cutscenes) as JSON under src/data.

Run a chapter script from this folder, e.g. `python3 ch02.py`. Each script calls write() for the
files it owns; re-running overwrites them.

Map legend: '_' concrete, '#' wall, '=' road, '.' sidewalk, ':' wood, '~' water, ',' carpet,
';' checker. Inline props: c crate, L lamp, R radio.
"""
import json
import os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'src', 'data')


class Map:
    def __init__(self, w, h, fill='_', border='#'):
        self.w, self.h = w, h
        self.g = [[fill] * w for _ in range(h)]
        if border:
            for x in range(w):
                self.g[0][x] = self.g[h - 1][x] = border
            for y in range(h):
                self.g[y][0] = self.g[y][w - 1] = border

    def fill(self, x, y, w, h, ch):
        for j in range(y, y + h):
            for i in range(x, x + w):
                self.g[j][i] = ch
        return self

    def room(self, x, y, w, h, floor, wall='#'):
        """Walled box; the outer ring is wall, the inside floor."""
        self.fill(x, y, w, h, wall)
        self.fill(x + 1, y + 1, w - 2, h - 2, floor)
        return self

    def put(self, x, y, ch):
        self.g[y][x] = ch
        return self

    def puts(self, ch, *pts):
        for x, y in pts:
            self.g[y][x] = ch
        return self

    def rows(self):
        return [''.join(r) for r in self.g]


def seq(*items, start=None):
    """Build a dialogue from a list of items.

    Each item is ("SPEAKER", "text") or a dict node; a dict may carry 'id'. Nodes without
    next / choices / branch / end fall through to the following item. Use 'end': True to stop.
    """
    nodes = {}
    ids = []
    for i, it in enumerate(items):
        node = {'speaker': it[0], 'text': it[1]} if isinstance(it, tuple) else dict(it)
        nid = node.pop('id', None) or f'n{i}'
        ids.append(nid)
        nodes[nid] = node
    for i, nid in enumerate(ids):
        node = nodes[nid]
        follow = ids[i + 1] if i + 1 < len(ids) else None
        if node.pop('end', False):
            follow = None
        if 'branch' in node:
            # A branch is a silent jump in the runner. When none of its conditions match it falls
            # through to the following item; a line with text is shown first, then the jump runs.
            jump = {'branch': node.pop('branch')}
            if follow and 'next' not in node:
                jump['next'] = follow
            elif 'next' in node:
                jump['next'] = node.pop('next')
            if 'text' in node:
                nodes[nid + '_b'] = jump
                node['next'] = nid + '_b'
            else:
                node.update(jump)
            continue
        if 'next' in node or 'choices' in node or not follow:
            continue
        node['next'] = follow
    return {'start': start or ids[0], 'nodes': nodes}


def say(speaker, text, **kw):
    n = {'speaker': speaker, 'text': text}
    n.update(kw)
    return n


def ch(text, nxt=None, **kw):
    c = {'text': text}
    if nxt:
        c['next'] = nxt
    c.update(kw)
    return c


def fx(flags=None, meters=None, **kw):
    e = {}
    if flags:
        e['flags'] = {f: True for f in flags} if isinstance(flags, (list, tuple)) else flags
    if meters:
        e['meters'] = meters
    e.update(kw)
    return e


def npc(id, speaker, x, y, cast=None, character=None, dialogue=None, once=False, face=None, **kw):
    n = {'id': id, 'speaker': speaker, 'x': x, 'y': y}
    if cast:
        n['cast'] = cast
    if character:
        n['character'] = character
    if dialogue:
        n['dialogue'] = dialogue
    if once:
        n['once'] = True
    if face is not None:
        n['face'] = face
    n.update(kw)
    return n


def enemy(type, x, y, **kw):
    e = {'type': type, 'x': x, 'y': y}
    e.update(kw)
    return e


def prop(key, x, y, solid=False):
    p = {'key': key, 'x': x, 'y': y}
    if solid:
        p['solid'] = True
    return p


def write(kind, name, data):
    path = os.path.join(ROOT, kind, name + '.json')
    with open(path, 'w') as f:
        json.dump(data, f, indent=1, ensure_ascii=False)
        f.write('\n')
    print('wrote', os.path.relpath(path, os.path.join(ROOT, '..', '..')))
