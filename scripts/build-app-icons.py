from pathlib import Path
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[1]
canvas = Image.new('RGB', (1024, 1024), '#153f37')
draw = ImageDraw.Draw(canvas)
cream = '#f8f6ed'
draw.rounded_rectangle((0, 0, 1023, 1023), radius=224, fill='#153f37')
draw.line([(174, 496), (512, 208), (850, 496)], fill=cream, width=66, joint='curve')
draw.line([(250, 468), (250, 824), (774, 824), (774, 468)], fill=cream, width=62, joint='curve')
draw.line([(442, 824), (442, 588), (582, 588), (582, 824)], fill=cream, width=54, joint='curve')
draw.polygon([(628, 582), (714, 534), (714, 678), (628, 726)], fill='#c7d5ca')

for size, name in [(512, 'app-icon-512.png'), (192, 'app-icon-192.png'), (180, 'apple-touch-icon.png')]:
    image = canvas.resize((size, size), Image.Resampling.LANCZOS)
    image.save(root / name, optimize=True)
    print(name, image.size)
