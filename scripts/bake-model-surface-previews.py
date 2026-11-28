#!/usr/bin/env python3
"""Repack the startup GLBs with smaller material previews and untouched mesh buffers."""
import gzip
import json
from pathlib import Path
import struct
import subprocess
import sys
import tempfile

if len(sys.argv) not in (2, 3):
    raise SystemExit(f'Usage: {sys.argv[0]} ORIGINAL_MODELS_DIR [OUTPUT_MODELS_DIR]')

source_models = Path(sys.argv[1])
models = Path(sys.argv[2]) if len(sys.argv) > 2 else Path('public/models')
props = ('street_lamp_01', 'painted_wooden_bench', 'outdoor_table_chair_set_01', 'metal_trash_can',
         'planter_box_01', 'water_manhole_cover', 'tree_small_02')
actors = ('Female_Adult_03', 'Female_Adult_14', 'Male_Adult_01', 'Male_Adult_06', 'Male_Adult_07')
detail_dir = models / 'surface-detail'
detail_dir.mkdir(parents=True, exist_ok=True)
total = [0, 0, 0]
detail_names = set()
for folder, names, resolution in [('street', props, 256), ('people', actors, 512)]:
    for name in names:
        destination = models / folder
        destination.mkdir(parents=True, exist_ok=True)
        path = next((source_models / folder).glob(name + '.glb*'))
        source = path.read_bytes()
        data = gzip.decompress(source) if source.startswith(b'\x1f\x8b') else source
        length, kind = struct.unpack_from('<I4s', data, 12)
        assert kind == b'JSON'
        gltf = json.loads(data[20:20 + length])
        size, kind = struct.unpack_from('<I4s', data, 20 + length)
        assert kind == b'BIN\0'
        binary = data[28 + length:28 + length + size]
        replacements = []
        full_size = 0
        for image in gltf['images']:
            view = gltf['bufferViews'][image['bufferView']]
            image_name = image['name']
            # Keep cutout edges and the texture used to generate the police uniform at source resolution.
            if any(qualifier in image_name for qualifier in ('opacity', 'alpha', 'm013_body_color')):
                continue
            if view['byteLength'] < 14_000:
                continue
            assert image['mimeType'] == 'image/webp' and view['buffer'] == 0
            start, count = view['byteOffset'], view['byteLength']
            original = binary[start:start + count]
            full_name = image_name + '.webp'
            with tempfile.TemporaryDirectory() as tmp:
                original_path = Path(tmp) / 'original.webp'
                preview_path = Path(tmp) / 'preview.webp'
                original_path.write_bytes(original)
                subprocess.run(['cwebp', '-quiet', '-noalpha', '-q', '83', '-resize', str(resolution), '0',
                                original_path, '-o', preview_path], check=True)
                preview = preview_path.read_bytes()
            if len(preview) >= count * .72:
                continue
            assert full_name not in detail_names
            detail_names.add(full_name)
            (detail_dir / full_name).write_bytes(original)
            image.setdefault('extras', {})['detailImage'] = 'surface-detail/' + full_name
            replacements.append((start, count, preview, view))
            full_size += count
        result = bytearray()
        cursor = 0
        shifts = []
        new_views = set()
        for start, count, preview, view in sorted(replacements):
            assert start >= cursor and start % 4 == 0
            result.extend(binary[cursor:start])
            view.update(byteOffset=len(result), byteLength=len(preview))
            new_views.add(id(view))
            result.extend(preview)
            result.extend(bytes(-len(result) % 4))
            cursor = (start + count + 3) // 4 * 4
            shifts.append((cursor, cursor - len(result)))
        result.extend(binary[cursor:])

        def shift_view(view):
            if view['buffer'] != 0:
                return
            offset = view.get('byteOffset', 0)
            shift = next((delta for end, delta in reversed(shifts) if offset >= end), 0)
            view['byteOffset'] = offset - shift
            count = view['byteLength']
            assert binary[offset:offset + count] == result[offset - shift:offset - shift + count]

        for view in gltf['bufferViews']:
            if id(view) not in new_views:
                shift_view(view)
            compression = view.get('extensions', {}).get('EXT_meshopt_compression')
            if compression:
                shift_view(compression)
        gltf['buffers'][0]['byteLength'] = len(result)
        header = json.dumps(gltf, separators=(',', ':')).encode()
        header += b' ' * (-len(header) % 4)
        packed = struct.pack('<4sII', b'glTF', 2, 28 + len(header) + len(result))
        packed += struct.pack('<I4s', len(header), b'JSON') + header
        packed += struct.pack('<I4s', len(result), b'BIN\0') + result
        packed = gzip.compress(packed, 9, mtime=0)
        (destination / (name + '.preview.glb.gz')).write_bytes(packed)
        print(name, len(source), len(packed), full_size, len(replacements))
        for i, n in enumerate((len(source), len(packed), full_size)):
            total[i] += n
print('total', *total)
