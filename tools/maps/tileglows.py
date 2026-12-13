"""Collect inline terrain tile emissions without opening another TMX parser."""


TILE_GLOW_PROPERTIES = {'glowIntensity', 'glowRadius', 'glowColor', 'glowTexture', 'glowOffsetX', 'glowOffsetY'}


class TileGlows:
    def __init__(self):
        self.rows = []
        self.inline_terrain = False
        self.tile = self.prop = None

    def start(self, tag, attrs, stack, offset=None):
        if len(stack) == 1 and tag == 'tileset':
            # Matches the exporter: the first GID of the inline "tilesheet" is 1.
            self.inline_terrain = attrs.get('name') == 'tilesheet' and not attrs.get('source') and attrs.get('firstgid') == '1'
        elif len(stack) == 2 and self.inline_terrain and tag == 'tile':
            self.tile = {'id': int(attrs['id']) + 1, 'properties': {}, 'light': False}
            if offset is not None:
                self.tile['start'] = offset
        elif self.tile is not None and len(stack) == 4 and stack[-1][0] == 'properties' and tag == 'property':
            name = attrs.get('name')
            if name in TILE_GLOW_PROPERTIES or name == 'light':
                self.prop = {'name': name, 'value': attrs.get('value'), 'text': ''}

    def end(self, tag, stack, offset=None):
        if tag == 'property' and self.prop is not None:
            name = self.prop['name']
            if name == 'light':
                self.tile['light'] = True
            else:
                value = self.prop['value']
                self.tile['properties'][name] = self.prop['text'] if value is None else value
            self.prop = None
        elif tag == 'tile' and self.tile is not None and len(stack) == 3:
            if self.tile['light'] or self.tile['properties']:
                if offset is not None:
                    self.tile['end'] = offset
                self.rows.append(self.tile)
            self.tile = None
        elif len(stack) == 2 and tag == 'tileset':
            self.inline_terrain = False

    def text(self, value):
        if self.prop is not None:
            self.prop['text'] += value
