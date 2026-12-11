#!/usr/bin/python3
import base64
import binascii
import json
import shutil
import struct
import sys
import tempfile
import zlib
from contextlib import ExitStack
from lxml import etree


MAX_COMPRESSED_LAYER_TILES = 1_000_000


def attributes(el):
    return {key: int(value) if value.isdigit() else value for key, value in el.attrib.items()}

def compressed_tiles(data, layer):
    label = f"Tile layer {layer.get('name', '<unnamed>')!r}"

    def invalid(reason):
        raise ValueError(f"{label}: {reason}")

    if data.get('encoding') != 'base64' or data.get('compression') != 'zlib':
        invalid("use XML, CSV, or base64 with zlib compression")

    try:
        width, height = (int(layer.get(key, '')) for key in ('width', 'height'))
    except ValueError:
        invalid("compressed data needs positive layer width and height")
    if width <= 0 or height <= 0 or len(data):
        invalid("compressed data needs a finite layer with positive dimensions and no chunks")
    if width * height > MAX_COMPRESSED_LAYER_TILES:
        invalid(f"compressed layer exceeds {MAX_COMPRESSED_LAYER_TILES:,} tiles")

    encoded = ''.join((data.text or '').split())
    try:
        packed = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError):
        invalid("invalid base64 tile data")

    size = width * height * 4
    decoder = zlib.decompressobj()
    try:
        raw = decoder.decompress(packed, size + 1)
    except zlib.error:
        invalid("invalid zlib tile data")

    if len(raw) > size:
        invalid(f"decompressed tile data exceeds the expected {size} bytes")
    if not decoder.eof:
        invalid("truncated zlib tile data")
    if decoder.unused_data or decoder.unconsumed_tail:
        invalid("trailing bytes after zlib tile data")
    if len(raw) != size:
        invalid(f"expected {size} decompressed tile bytes, got {len(raw)}")

    # Global tile IDs carry flip flags in their high bits. Keep all four bytes.
    return [{'gid': gid} for gid, in struct.iter_unpack('<I', raw)]


def process(el, tagname, parent=None):
    if el.tag == 'data':
        if el.get('encoding') == 'csv':
            tiles = [{'gid': int(gid.strip())} for gid in el.text.split(',') if gid.strip()]
        elif parent is not None and parent.tag == 'layer' and (
            el.get('encoding') is not None or el.get('compression') is not None
        ):
            tiles = compressed_tiles(el, parent)
        else:
            tiles = None
        if tiles is not None:
            data = {'tile': tiles}
            return {'data': data} if tagname else data
    attrs = attributes(el)
    
    children = [child for child in el if isinstance(child.tag, str)]
    
    if len(children) > 1:
        sibs = {}
        for c in children:
            if c.tag not in sibs:
                sibs[c.tag] = []
            sibs[c.tag].append(process(c, False, el))
        for k in sibs.keys():
            attrs.update({k: sibs[k]})
    else:
        for c in children:
            attrs.update(process(c, True, el))
    
    if tagname:
        return {el.tag: attrs}
    else:
        return attrs

def convert(source, destination):
    # A large TMX contains millions of tile nodes. Keep one direct map child
    # in memory, spool each tag's values, and preserve the legacy JSON shape
    # (a single child is an object; multiple children are grouped into lists).
    with ExitStack() as files:
        tmx = files.enter_context(open(source, 'rb'))
        groups, root, depth, count = {}, None, 0, 0
        for event, element in etree.iterparse(tmx, events=('start', 'end')):
            if event == 'start':
                depth += 1
                if root is None:
                    root = element
                continue
            if depth == 2:
                if element.tag not in groups:
                    groups[element.tag] = files.enter_context(tempfile.TemporaryFile(mode='w+', encoding='utf-8'))
                bucket = groups[element.tag]
                if bucket.tell():
                    bucket.write(', ')
                bucket.write(json.dumps(process(element, False)))
                count += 1
                root.remove(element)
                element.clear()
            depth -= 1

        dest = files.enter_context(open(destination, 'w', encoding='utf-8'))
        dest.write('{' + json.dumps(root.tag) + ': {')
        fields = [(key, value) for key, value in attributes(root).items() if key not in groups]
        for index, (key, value) in enumerate(fields):
            if index:
                dest.write(', ')
            dest.write(json.dumps(key) + ': ' + json.dumps(value))
        for index, (tag, bucket) in enumerate(groups.items()):
            if fields or index:
                dest.write(', ')
            dest.write(json.dumps(tag) + ': ' + ('[' if count > 1 else ''))
            bucket.seek(0)
            shutil.copyfileobj(bucket, dest)
            if count > 1:
                dest.write(']')
        dest.write('}}')


if __name__ == '__main__':
    try:
        convert(sys.argv[1], sys.argv[2])
    except ValueError as error:
        sys.exit(f"Could not convert TMX: {error}")
    print("Finished converting TMX to JSON.")
