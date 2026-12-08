"""Prepare USER-SUPPLIED images for the demo; does not download or grant rights.
Usage: python scripts/prepare-aztec-assets.py /path/to/original/files
Requires Pillow. Optimized output is bundled with the website at the owner's request.
"""
from pathlib import Path
from PIL import Image
import sys, json
source = Path(sys.argv[1])
out = Path('public/games/aztec/media'); out.mkdir(parents=True, exist_ok=True)
mapping = {
 'background': 'background-landscape-1.jpg', 'bonus-background': 'background-landscape-2.jpg',
 'portrait': 'background-portrait-1.jpg', 'logo': 'logo_th.png', 'character': 'lady1.png',
 'mask': 'h_brown_mask_a.png', 'gold': 'h_red_mask_a.png', 'bird': 'h_redviolet_mask_a.png',
 'serpent': 'h_purple_mask_a.png', 'jade': 'h_grass_a.png', 'flower': 'h_flower_a.png',
 'A': 'l_a.png', 'K': 'l_k.png', 'Q': 'l_q.png', 'J': 'l_j.png', '10': 'l_10.png',
 'wild': 's_wild_a_en.png', 'scatter': 's_scatter_a_en.png', 'frame': 's_gold_frame.png',
 'block1': 'h_block_back_a.png', 'block2': 'h_block_back_b.png',
 'block3': 'h_block_back_c.png', 'block4': 'h_block_back_d.png',
}
for name, original in mapping.items():
    im=Image.open(source / ('treasures-of-aztec_' + original)).convert('RGBA')
    if name in ('gold','mask','bird','serpent','jade','flower','A','K','Q','J','10','wild','scatter'):
        bbox=im.getbbox()
        if bbox:
            im=im.crop(bbox)
            side=max(im.size); square=Image.new('RGBA',(side+12,side+12));square.alpha_composite(im,((side+12-im.width)//2,(side+12-im.height)//2));im=square
    limit = (1600,1100) if name in ('background','bonus-background') else (720,1560) if name=='portrait' else (580,1000) if name=='character' else (680,510) if name=='logo' else (256,512)
    im.thumbnail(limit, Image.Resampling.LANCZOS)
    im.save(out/(name+'.webp'),quality=90,method=6)
# Only ornamental cabinet areas; never use a screenshot of the reels as a game.
screen=Image.open(source/'treasure-of-aztec_maingame_en.jpg')
for name, box in {'header':(0,0,1080,150),'left-corner':(0,150,170,300),'right-corner':(910,150,1080,300),'chassis':(0,1200,1080,1450),'controls':(0,1840,1080,1920)}.items():
    screen.crop(box).resize((box[2]-box[0],box[3]-box[1])).save(out/(name+'.webp'),quality=91)
(out/'manifest.json').write_text(json.dumps({'version':1,'source':"User-supplied Treasures of Aztec artwork; integrated at the site owner's request. No provider authorization or license is implied.",'assets':sorted(x.stem for x in out.glob('*.webp'))}))
print('Prepared',len(list(out.iterdir())),'local files,',sum(p.stat().st_size for p in out.iterdir()),'bytes')
