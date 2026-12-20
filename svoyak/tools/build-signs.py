#!/usr/bin/env python3
"""Рисует «нечитаемые вывески» для рубрики «Прочитай вывеску» -> media/signs/*.jpg

Шрифты (OFL, Google Fonts) берутся из папки, переданной первым аргументом:
  python3 tools/build-signs.py /путь/к/шрифтам
Нужны: MarckScript.ttf, RuslanDisplay.ttf, StalinistOne.ttf, RubikGlitch.ttf, RubikWetPaint.ttf, Lobster.ttf
и системный DejaVuSans-Bold.ttf.
"""
import math
import os
import random
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONTS = sys.argv[1] if len(sys.argv) > 1 else 'fonts'
OUT = os.path.join(os.path.dirname(__file__), '..', 'media', 'signs')
os.makedirs(OUT, exist_ok=True)
W, H = 960, 600
BOLD = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'


def font(name, size):
    return ImageFont.truetype(name if name.startswith('/') else os.path.join(FONTS, name), size)


def wall(seed, base=(170, 160, 150)):
    """Кирпичная/штукатурная стена — фон, на котором висит вывеска."""
    rnd = random.Random(seed)
    im = Image.new('RGB', (W, H), base)
    d = ImageDraw.Draw(im)
    for y in range(0, H, 34):
        off = 0 if (y // 34) % 2 else 40
        for x in range(-80 + off, W, 80):
            k = rnd.randint(-16, 16)  # кирпичи чуть светлее/темнее, без пёстрых цветов
            c = tuple(max(0, min(255, v + k)) for v in base)
            d.rectangle([x + 2, y + 2, x + 78, y + 32], fill=c)
    return im.filter(ImageFilter.GaussianBlur(0.6))


def board(im, box, color, border=(40, 40, 40)):
    d = ImageDraw.Draw(im)
    x0, y0, x1, y1 = box
    d.rectangle([x0 + 8, y0 + 10, x1 + 8, y1 + 10], fill=(60, 55, 50))  # тень
    d.rectangle(box, fill=color, outline=border, width=6)
    return d


def text_c(d, xy, s, f, fill, shadow=(0, 0, 0), anchor='mm'):
    x, y = xy
    if shadow:
        d.text((x + 3, y + 3), s, font=f, fill=shadow, anchor=anchor)
    d.text((x, y), s, font=f, fill=fill, anchor=anchor)


def save(im, name):
    im.save(os.path.join(OUT, name + '.jpg'), quality=86)
    print('ok', name)


# 1. «ГОТОВ А Я ЕДА» — неудачные пробелы
im = wall(1)
d = board(im, (60, 150, 900, 450), (250, 240, 220))
text_c(d, (480, 300), 'ГОТОВ А Я ЕДА', font(BOLD, 96), (200, 30, 30), shadow=(120, 120, 120))
save(im, 'gotovaya_eda')

# 2. ПАРИК / МАХЕР / СКАЯ — перенос строк
im = wall(2, (150, 165, 175))
d = board(im, (250, 40, 710, 560), (30, 60, 120))
f = font(BOLD, 110)
for i, s in enumerate(['ПАРИК', 'МАХЕР', 'СКАЯ']):
    text_c(d, (480, 140 + i * 160), s, f, (255, 220, 90))
save(im, 'parikmaher')

# 3. ШИНОМОНТАЖ по кругу вокруг шины, начинается не сверху
im = wall(3, (120, 120, 125))
d = ImageDraw.Draw(im)
cx, cy = 480, 300
d.ellipse([cx - 230, cy - 230, cx + 230, cy + 230], fill=(25, 25, 25))
d.ellipse([cx - 120, cy - 120, cx + 120, cy + 120], fill=(150, 150, 155))
d.ellipse([cx - 40, cy - 40, cx + 40, cy + 40], fill=(90, 90, 95))
word = 'ШИНОМОНТАЖ   '
f = font(BOLD, 58)
start = 140  # градусов — начало слова снизу слева
for i, ch in enumerate(word):
    a = math.radians(start + i * (360 / len(word)))
    r = 178
    x, y = cx + r * math.cos(a), cy + r * math.sin(a)
    g = Image.new('RGBA', (90, 90), (0, 0, 0, 0))
    ImageDraw.Draw(g).text((45, 45), ch, font=f, fill=(255, 210, 0), anchor='mm')
    g = g.rotate(-math.degrees(a) - 90, resample=Image.BICUBIC)
    im.paste(g, (int(x - 45), int(y - 45)), g)
save(im, 'shinomontazh')

# 4. ПРОДУКТЫ в два столбика — читается «ПУ РК ОТ ДЫ»
im = wall(4, (185, 175, 160))
d = board(im, (300, 30, 660, 570), (20, 110, 60))
f = font(BOLD, 100)
for i, ch in enumerate('ПРОДУКТЫ'):
    col, row = i // 4, i % 4
    text_c(d, (400 + col * 160, 100 + row * 130), ch, f, (255, 255, 255))
save(im, 'produkty')

# 5. КАФЕ-БАР столбиком на колонне, буквы повёрнуты кто куда
im = wall(5, (140, 120, 110))
d = board(im, (400, 10, 560, 590), (110, 20, 30))
f = font(BOLD, 64)
rnd = random.Random(5)
for i, ch in enumerate('КАФЕ-БАР'):
    g = Image.new('RGBA', (100, 100), (0, 0, 0, 0))
    ImageDraw.Draw(g).text((50, 50), ch, font=f, fill=(255, 240, 200), anchor='mm')
    g = g.rotate(rnd.choice([0, 90, -90, 180, 25, -30]), resample=Image.BICUBIC)
    im.paste(g, (430, 20 + i * 70), g)
save(im, 'kafe_bar')

# 6. «Цветы» рукописным шрифтом
im = wall(6, (200, 190, 185))
d = board(im, (90, 160, 870, 440), (245, 210, 225))
text_c(d, (480, 300), 'Цветы', font('MarckScript.ttf', 190), (160, 20, 90), shadow=None)
save(im, 'cvety')

# 7. ПЕЛЬМЕННАЯ «древнерусским» шрифтом
im = wall(7, (160, 150, 130))
d = board(im, (40, 190, 920, 410), (90, 40, 20))
text_c(d, (480, 300), 'ПЕЛЬМЕННАЯ', font('RuslanDisplay.ttf', 110), (240, 200, 80))
save(im, 'pelmennaya')

# 8. ШАУРМА очень широким квадратным шрифтом
im = wall(8, (110, 110, 120))
d = board(im, (30, 180, 930, 420), (10, 10, 10))
text_c(d, (480, 300), 'ШАУРМА', font('StalinistOne.ttf', 120), (255, 60, 60), shadow=(255, 160, 0))
save(im, 'shaurma')

# 9. «Хозтовары» прописью, слитно, мелко и наклонно
im = wall(9, (175, 180, 170))
d = board(im, (60, 170, 900, 430), (230, 230, 210))
g = Image.new('RGBA', (840, 260), (0, 0, 0, 0))
ImageDraw.Draw(g).text((420, 130), 'Хозяйственные товары', font=font('MarckScript.ttf', 76), fill=(30, 60, 140), anchor='mm')
g = g.rotate(7, resample=Image.BICUBIC)
im.paste(g, (60, 170), g)
save(im, 'hoztovary')

# 10. СТОМАТОЛОГИЯ «сломанным» шрифтом и с выпавшими буквами
im = wall(10, (150, 160, 170))
d = board(im, (20, 200, 940, 400), (240, 245, 250))
f = font('RubikGlitch.ttf', 92)
word = 'СТОМАТОЛОГИЯ'
x = 50
for i, ch in enumerate(word):
    w = d.textlength(ch, font=f)
    if i in (3, 8):  # эти буквы «отвалились» и висят ниже
        g = Image.new('RGBA', (120, 120), (0, 0, 0, 0))
        ImageDraw.Draw(g).text((60, 60), ch, font=f, fill=(0, 120, 200), anchor='mm')
        g = g.rotate(160 if i == 3 else -120, resample=Image.BICUBIC)
        im.paste(g, (int(x + w / 2 - 60), 430), g)
    else:
        d.text((x, 300), ch, font=f, fill=(0, 120, 200), anchor='lm')
    x += w
save(im, 'stomatologiya')

# 11. АПТЕКА зеркально (как изнутри стекла)
im = wall(11, (190, 200, 200))
d = board(im, (140, 180, 820, 420), (255, 255, 255))
g = Image.new('RGBA', (680, 240), (0, 0, 0, 0))
ImageDraw.Draw(g).text((340, 120), 'АПТЕКА', font=font(BOLD, 140), fill=(0, 150, 70), anchor='mm')
g = g.transpose(Image.FLIP_LEFT_RIGHT)
im.paste(g, (140, 180), g)
save(im, 'apteka')

# 12. МЯСО РЫБА в стиле «потёкшей краски»
im = wall(12, (150, 140, 140))
d = board(im, (60, 170, 900, 430), (250, 250, 240))
text_c(d, (480, 300), 'МЯСО РЫБА', font('RubikWetPaint.ttf', 130), (170, 0, 0), shadow=None)
save(im, 'myaso_ryba')
