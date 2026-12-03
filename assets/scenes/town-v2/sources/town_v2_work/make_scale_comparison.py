"""Draw all 17 measured building and outdoor footprints from the V2 manifests."""

import argparse
import json
from dataclasses import dataclass
from decimal import Decimal
from pathlib import Path
from tempfile import TemporaryDirectory

import matplotlib

matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.font_manager import FontProperties, findSystemFonts
from matplotlib.patches import Rectangle
from fontTools.ttLib import TTCollection


W, H = 1520, 990
INSIDE_SCALE, OUTSIDE_SCALE = 5.8, 2.04
GROUPS = ('residential', 'school', 'commercial', 'leisure')
OUTSIDE = {'street', 'field', 'rooftop', 'park', 'river'}
ROOT = Path(__file__).resolve().parent.parent

PAPER = '#FAF9F5'
INK = '#243630'
MUTED = '#53645C'
HAIR = '#D6DCD2'
INDOOR_PALE = '#C9DDD1'
INDOOR_LINE = '#648673'
OUTDOOR_PALE = '#CFDFE4'
OUTDOOR_LINE = '#64838D'
CLASS_PALE = '#E8BEA7'
CLASS_LINE = '#995B3F'


@dataclass(frozen=True)
class Footprint:
    key: str
    name: str
    width: Decimal
    depth: Decimal
    area: Decimal


def number(value):
    return format(value, ',f').rstrip('0').rstrip('.') if value != value.to_integral_value() else format(int(value), ',d')


def measures(record):
    return f'{number(record.width)} × {number(record.depth)} m   ·   {number(record.area)} m²'


def load_manifest(town, room):
    entries = []
    for group in GROUPS:
        entries.extend(json.loads((town / f'{group}_manifest.json').read_text(encoding='utf-8'), parse_float=Decimal, parse_int=Decimal))
    mio = json.loads(room.read_text(encoding='utf-8'), parse_float=Decimal, parse_int=Decimal)
    entries.append({'location_id': mio['location_id'], 'title_zh': '澪的公寓',
                    'dimensions_m': mio['interior_dimensions_m'], 'area_m2': mio['interior_area_m2']})
    records = {}
    for e in entries:
        key = e['location_id']
        width, depth = e['dimensions_m'][:2]
        item = Footprint(key, e['title_zh'], width, depth, e['area_m2'])
        if key in records or width * depth != item.area:
            raise ValueError(f'Duplicate ID or inconsistent dimensions in {key}')
        records[key] = item
    if len(records) != 17 or OUTSIDE.difference(records) or records['room'].area != 30:
        raise ValueError('Expected all 17 locations, the five outdoor IDs and Mio’s 30 m².')
    return records


def cjk_font(weight, directory):
    suffix = 'Bold' if weight == 'bold' else 'Regular'
    preferred = Path('/usr/share/fonts/opentype/noto') / f'NotoSansCJK-{suffix}.ttc'
    all_fonts = [preferred] if preferred.is_file() else sorted(Path(p) for p in findSystemFonts())
    for file in all_fonts:
        if file.suffix.lower() == '.ttc' and 'NotoSansCJK' in file.stem and suffix in file.stem:
            collection = TTCollection(file, lazy=True)
            try:
                for face in collection.fonts:
                    family = face['name'].getDebugName(1) or ''
                    if family == 'Noto Sans CJK SC':
                        target = directory / (suffix + '.otf')
                        face.save(target)
                        return FontProperties(fname=str(target))
            finally:
                collection.close()
        if file.suffix.lower() in ('.otf', '.ttf') and 'NotoSansCJKsc' in file.stem and suffix in file.stem:
            return FontProperties(fname=str(file))
    raise RuntimeError('Install Noto Sans CJK SC Regular and Bold to regenerate the chart.')


def draw(records, out, fonts):
    plt.rcParams.update({'svg.fonttype': 'path', 'axes.unicode_minus': False})
    fig = plt.figure(figsize=(W/100, H/100), dpi=100, facecolor=PAPER)
    ax = fig.add_axes([0, 0, 1, 1]); ax.set_xlim(0, W); ax.set_ylim(H, 0)
    ax.set_aspect('equal', adjustable='box'); ax.axis('off')
    all_labels = []; all_sizes = []

    def label(x, y, value, size, bold=False, color=INK, align='left', middle=False):
        art = ax.text(x, y, value, va='center' if middle else 'top', ha=align, color=color,
                      fontproperties=fonts[int(bold)], fontsize=size, linespacing=1.22)
        all_labels.append(art)
        return art

    def rule(x1, y1, x2, y2, color=HAIR, width=.8):
        ax.plot([x1, x2], [y1, y2], color=color, lw=width, solid_capstyle='butt')

    def scale_bar(x, y, metres, ratio, color):
        end = x + metres * ratio
        rule(x, y, end, y, color, 1.25)
        for tick, height in ((x, 4.6), ((x+end)/2, 2.7), (end, 4.6)):
            rule(tick, y-height, tick, y+height, color, 1.0)
        label(end+11, y+.2, f'{metres} m', 11.0, color=color, middle=True)

    def footprint(item, x, bottom, ratio, nested=False):
        w, d = float(item.width)*ratio, float(item.depth)*ratio
        if item.key == 'classroom': fill, stroke = CLASS_PALE, CLASS_LINE
        elif item.key in OUTSIDE: fill, stroke = OUTDOOR_PALE, OUTDOOR_LINE
        else: fill, stroke = INDOOR_PALE, INDOOR_LINE
        patch = Rectangle((x, bottom-d), w, d, facecolor=fill, edgecolor=stroke,
                          lw=1.20 if item.key in ('classroom','field') else .90, joinstyle='miter')
        patch.set_gid(('reference-' if nested else 'footprint-') + item.key)
        ax.add_patch(patch); all_sizes.append((item, patch, ratio, nested))
        return x+w, bottom-d

    label(54, 31, '少女计划｜场景尺寸对照', 29.5, True)
    label(55, 92, '17 处场景按模型宽深绘制。矩形横向为宽、纵向为深，摆放位置仅用于比较尺寸。', 13.2, color=MUTED)
    rule(55, 139, 1465, 139, '#83938B', 1)
    rule(815, 165, 815, 870)
    label(55, 162, '室内', 21.5, True); label(137, 174, '12 处', 12.0, color=MUTED)
    label(852, 162, '户外', 21.5, True); label(934, 174, '5 处', 12.0, color=MUTED)
    scale_bar(657, 183, 10, INSIDE_SCALE, MUTED)
    scale_bar(1292, 183, 50, OUTSIDE_SCALE, MUTED)
    rule(55, 215, 776, 215); rule(852, 215, 1465, 215)

    indoors = sorted((r for r in records.values() if r.key not in OUTSIDE), key=lambda r: (r.area, r.key))
    cols = (57, 307, 557)
    for index, item in enumerate(indoors):
        row, col = divmod(index, 3); x = cols[col]; top = 223 + 162*row; base = top+(107 if row==3 else 97)
        footprint(item, x, base, INSIDE_SCALE)
        label(x, base+8, item.name, 14.7, True, CLASS_LINE if item.key=='classroom' else INK)
        label(x, base+38, measures(item), 11.0, color=MUTED)
        if row<3 and col==0: rule(55, top+158, 776, top+158, '#E1E3DC', .65)

    field, schoolroom = records['field'], records['classroom']
    field_x, field_top = 854, 239
    field_bottom = field_top+float(field.depth)*OUTSIDE_SCALE
    footprint(field, field_x, field_bottom, OUTSIDE_SCALE)
    mark_x, mark_y = field_x+18, field_top+40
    mark_end, _ = footprint(schoolroom, mark_x, mark_y, OUTSIDE_SCALE, True)
    rule(mark_end+3, mark_y-8, mark_end+23, mark_y-8, CLASS_LINE, .9)
    label(mark_end+29, mark_y-8, '高二教室（同尺度）', 10.0, True, CLASS_LINE, middle=True)
    label(field_x+18, field_bottom-102, '操场面积约为教室的', 12.2, color=INK)
    ratio = field.area / schoolroom.area
    label(field_x+17, field_bottom-75, f'{ratio:.1f} 倍', 25.5, True, INK)
    label(field_x, field_bottom+12, field.name, 16, True)
    label(field_x, field_bottom+47, measures(field), 11.4, color=MUTED)

    small_outside = [('park', 341), ('river', 511), ('street', 656), ('rooftop', 792)]
    for key, base in small_outside:
        item=records[key]; x=1166
        footprint(item, x, base, OUTSIDE_SCALE)
        label(x, base+7, item.name, 14.7, True)
        label(x, base+37, measures(item), 11.0, color=MUTED)

    rule(55, 889, 1465, 889, '#83938B', 1)
    label(55, 903, '读图', 12.4, True)
    label(131, 903, '两栏使用不同比例，每栏内的米尺统一。户外取景段按清单标注的主体范围计算。', 12.4, color=MUTED)
    label(55, 939, '设定', 12.4, True)
    label(131, 939, '澪的公寓已确认室内 30 m²，阳台另计。其 5 × 6 m 宽深及其他场景的尺寸、面积均为本轮美术方案。', 12.4, color=MUTED)

    fig.canvas.draw()
    renderer=fig.canvas.get_renderer(); bounds=fig.bbox
    for i, a in enumerate(all_labels):
        ab=a.get_window_extent(renderer).expanded(1.005,1.012)
        if not bounds.contains(ab.x0,ab.y0) or not bounds.contains(ab.x1,ab.y1):
            raise ValueError('Label leaves the canvas: '+a.get_text())
        for b in all_labels[:i]:
            if ab.overlaps(b.get_window_extent(renderer)):
                raise ValueError(f'Overlapping labels: {a.get_text()} / {b.get_text()}')
    if {item.key for item,_,_,nested in all_sizes if not nested} != set(records):
        raise ValueError('A footprint is missing.')
    for item,patch,ratio,nested in all_sizes:
        bbox=patch.get_window_extent(renderer)
        if abs(bbox.width/float(item.width)-ratio)>1e-6 or abs(bbox.height/float(item.depth)-ratio)>1e-6:
            raise ValueError('Distorted footprint: '+item.key)

    description = '。'.join(f'{r.name} {measures(r)}' for r in records.values())
    metadata={'Title':'少女计划｜17处场景尺寸对照', 'Description':description}
    out.mkdir(parents=True,exist_ok=True)
    fig.savefig(out/'scale_comparison.svg', metadata=metadata, facecolor=PAPER)
    fig.savefig(out/'scale_comparison.png', dpi=150, metadata=metadata, facecolor=PAPER)
    plt.close(fig)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--town-data-dir',type=Path,default=ROOT/'town_scenes_v2')
    parser.add_argument('--room-manifest',type=Path,default=ROOT/'room_v2'/'asset_manifest.json')
    parser.add_argument('--output-dir',type=Path,default=None)
    args=parser.parse_args();records=load_manifest(args.town_data_dir,args.room_manifest)
    with TemporaryDirectory(prefix='town-scale-fonts-') as temp:
        fonts=(cjk_font('regular',Path(temp)),cjk_font('bold',Path(temp)))
        draw(records,args.output_dir or args.town_data_dir,fonts)


if __name__=='__main__':
    main()
