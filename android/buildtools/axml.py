#!/usr/bin/env python3
"""Übersetzt eine (einfache) AndroidManifest.xml in das binäre AXML-Format.

Ersetzt aapt2 für dieses Projekt: Die App hat keine eigenen Ressourcen, darum
braucht es nur das binäre Manifest. Unterstützt genau die hier verwendeten Attribute.

Aufruf: axml.py <eingabe.xml> <ausgabe.bin>
"""
import struct
import sys
import xml.etree.ElementTree as ET

ANDROID_NS = 'http://schemas.android.com/apk/res/android'

# Attribut -> (Ressourcen-ID, Typ)  (IDs aus android.R$attr, API 34)
ATTRS = {
    'theme': (0x01010000, 'ref'),
    'label': (0x01010001, 'str'),
    'icon': (0x01010002, 'ref'),
    'name': (0x01010003, 'str'),
    'permission': (0x01010006, 'str'),
    'exported': (0x01010010, 'bool'),
    'taskAffinity': (0x01010012, 'str'),
    'excludeFromRecents': (0x01010017, 'bool'),
    'configChanges': (0x0101001F, 'flags'),
    'launchMode': (0x0101001D, 'enum'),
    'versionCode': (0x0101021B, 'int'),
    'versionName': (0x0101021C, 'str'),
    'minSdkVersion': (0x0101020C, 'int'),
    'targetSdkVersion': (0x01010270, 'int'),
    'allowBackup': (0x01010280, 'bool'),
    'hardwareAccelerated': (0x010102D3, 'bool'),
}
REFS = {
    '@android:style/Theme.Material.NoActionBar': 0x0103022E,
    '@android:drawable/star_big_on': 0x01080072,
}
ENUMS = {'launchMode': {'standard': 0, 'singleTop': 1, 'singleTask': 2, 'singleInstance': 3}}
FLAGS = {'configChanges': {'keyboardHidden': 0x20, 'orientation': 0x80, 'screenSize': 0x400, 'keyboard': 0x10}}

T_REF, T_STR, T_DEC, T_HEX, T_BOOL = 0x01, 0x03, 0x10, 0x11, 0x12


class Pool:
    def __init__(self):
        self.strings, self.index = [], {}

    def add(self, s):
        if s not in self.index:
            self.index[s] = len(self.strings)
            self.strings.append(s)
        return self.index[s]

    def chunk(self):
        data, offsets = b'', []
        for s in self.strings:
            offsets.append(len(data))
            u = s.encode('utf-16-le')
            data += struct.pack('<H', len(u) // 2) + u + b'\0\0'
        while len(data) % 4:
            data += b'\0'
        header = 28
        start = header + 4 * len(self.strings)
        body = b''.join(struct.pack('<I', o) for o in offsets) + data
        return struct.pack('<HHIIIIII', 0x0001, header, header + len(body),
                           len(self.strings), 0, 0, start, 0) + body


def main(src, dst):
    root = ET.parse(src).getroot()
    pool = Pool()

    # 1) Attributnamen mit Ressourcen-ID zuerst (Reihenfolge = Ressourcen-Map)
    used = []
    for el in root.iter():
        for k in el.attrib:
            if k.startswith('{%s}' % ANDROID_NS):
                n = k.split('}')[1]
                if n not in ATTRS:
                    sys.exit('Unbekanntes Attribut: ' + n)
                if n not in used:
                    used.append(n)
    used.sort(key=lambda n: ATTRS[n][0])
    for n in used:
        pool.add(n)
    resmap = [ATTRS[n][0] for n in used]
    pool.add('android')
    pool.add(ANDROID_NS)

    nodes = b''

    def node(typ, line, body):
        return struct.pack('<HHIIi', typ, 16, 16 + len(body), line, -1) + body

    nodes += node(0x0100, 1, struct.pack('<ii', pool.add('android'), pool.add(ANDROID_NS)))

    def encode_attr(el_key, value):
        if el_key.startswith('{'):
            ns, name = el_key[1:].split('}')
            assert ns == ANDROID_NS
            ns_idx = pool.add(ANDROID_NS)
            _, kind = ATTRS[name]
        else:
            ns_idx, name, kind = -1, el_key, 'str'
        name_idx = pool.add(name)
        raw = -1
        if kind == 'str':
            raw = pool.add(value)
            typ, data = T_STR, raw
        elif kind == 'bool':
            typ, data = T_BOOL, 0xFFFFFFFF if value == 'true' else 0
        elif kind == 'int':
            typ, data = T_DEC, int(value)
        elif kind == 'enum':
            typ, data = T_DEC, ENUMS[name][value]
        elif kind == 'flags':
            typ, data = T_HEX, 0
            for f in value.split('|'):
                data |= FLAGS[name][f]
        elif kind == 'ref':
            typ, data = T_REF, REFS[value]
        sort_key = ATTRS[name][0] if ns_idx != -1 else -1
        return sort_key, struct.pack('<iiiHBBI', ns_idx, name_idx, raw, 8, 0, typ, data)

    def walk(el, line=[2]):
        attrs = sorted(encode_attr(k, v) for k, v in el.attrib.items())
        ln = line[0]
        line[0] += 1
        body = struct.pack('<iiHHHHHH', -1, pool.add(el.tag), 20, 20, len(attrs), 0, 0, 0)
        body += b''.join(a for _, a in attrs)
        out = node(0x0102, ln, body)
        for child in el:
            out += walk(child)
        out += node(0x0103, line[0], struct.pack('<ii', -1, pool.add(el.tag)))
        line[0] += 1
        return out

    nodes += walk(root)
    nodes += node(0x0101, 999, struct.pack('<ii', pool.add('android'), pool.add(ANDROID_NS)))

    rm = struct.pack('<HHI', 0x0180, 8, 8 + 4 * len(resmap)) + b''.join(struct.pack('<I', r) for r in resmap)
    body = pool.chunk() + rm + nodes
    open(dst, 'wb').write(struct.pack('<HHI', 0x0003, 8, 8 + len(body)) + body)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
