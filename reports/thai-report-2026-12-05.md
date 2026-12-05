# รายงานราคาการ์ด PokBet (Thai Report) — อัปเดต 5 ธ.ค. 2569 (Batch 29–48)

อ้างอิง: ฐานข้อมูล Supabase `tcg_cards` (project mzspbgebttteegyvztmf) · อัตราแลกเปลี่ยน ฿33.98 ต่อ USD · buyback: 80% Secret Rare (Secret/Rare Secret/Rare Rainbow) / 70% Illustration Rare / Special Illustration Rare / Hyper Rare / Ultra Rare / Mega Attack Rare / Shiny Rare / Full Art / Crown (SIR·HR·UR·MB·MHR·Shiny·Crown ฯลฯ = 70%) · Override ทุกแถวที่เขียนใหม่ = buyback_override = true

## สรุปภาพรวม (ณ 5 ธ.ค. 2569)

| ช่วงราคา (฿) | จำนวนการ์ด |
|---|---|
| ≥ ฿10,000 | 55 แถว (ทั้งหมดเป็นราคาตลาดจริง — แจ้งในหัวข้อ flag) |
| ฿1,000 – ฿9,999 | ส่วนใหญ่ผ่าน override แล้ว |
| < ฿1,000 | ส่วนใหญ่ยังไม่ override |
| **รวมในฐานข้อมูล** | **23,912** |

- แถวที่ override เรียบร้อย (buyback_override = true): **1,518 แถว**
- มูลค่าฐานราคาตลาดจริงในแถว override: รวม **฿2,546,821.57** · เฉลี่ย **฿1,677.75** ต่อแถว · คะแนน buyback รวม **1,955,372**
- แถวที่เหลือ ≥ ฿1,000 ยังไม่ override (ไม่ใช่ A/B-prefix + ไม่ใช่บล็อก + ไม่ใช่แถวสงสัย 30th-*/P-A-065/me03-120/g1-46): **0 แถว** (Batch 47: 194 แถว ฿179,757.59 · Batch 48: 71 แถว ฿82,246.20 ราคาตลาดจริง 71/71 — เขียนครั้งแรกวันที่ 5 ธ.ค. 2569 · มูลค่า flat ฿177,500.00 ในฐานข้อมูล (71 แถว) ลดลงเหลือ ฿0 — ยังเหลือ 4 แถว Four-Diamond A/B-prefix (A2b-035, A1-036, A4-112, B1-174) ตามกฎ A/B-exclude)

## แถวที่บล็อก — ไม่ควรเขียน (ยังไม่มีราคาตลาดจริง หรือข้อมูลไม่เสถียร)

**≥ ฿10,000 (flat/ไม่มีราคา — ไม่เขียน):**
- A2-206 Palkia ex · A2-207 Dialga ex · B1-284 Mega Blaziken ex · A4a-105 Mantyke · A1-285 Pikachu ex · A3b-087 · A4-233 · A3-194 · A4a-088 · A4a-105 · A3a-088 Buzzwole ex · A3-195 Sophocles · B1a-098 Buzzwole ex · A1-281 Pikachu ex · A2-201 Weavile ex · B2-201 Mega Mawile ex · A2a-092 Glaceon ex · B2-181 Blacephalon ex · B1-322 Tapu Koko ex · A1-280 Charizard ex · me03-120 · swsh11tg-TG29/TG30 · swsh12tg-TG29/TG30 · 30th-c-027 (Arceus VSTAR) · g1-46 (Golem EX) · P-A-065 (Rayquaza ex)

**A/B-prefix thin rows — ไม่เขียนทั้งหมด (A*, B*):** A1a-085 · B1-329 · B1-268 · A2-183 · A3a-101 · B1-261 · B2a-111 · B1-267 · B1-286 · B2a-107 · A1-261 · A3-188 · A4-189 · A2a-095 · A1a-081 · A2-184 · A1a-086 · A1a-280 · A2b-111 · A1-286 · A1a-280 · A2b-111

**30th-* ที่ระบุสงสัย — ระวังพิจารณาราคาใหม่:**
- 30th-040 / 30th-050 (otakura $0.37/$0.42) · 30th-140 Scraggy (pricecharting NM $1.38 vs pokellector $0.49) · 30th-029 (pullnomics $2.07) · 30th-027/045/025/031/155/152/c-027 (verify ก่อนถือว่า resolved) · sm6-140 ($27.36, คนบอก #127/#140 ไม่ชัด)
- xy5-163 (mapping unverified)

**แถวที่ข้ามจากรอบนี้ (ไม่เขียน):**
- swsh12tg-TG29 (เกรดพิเศษสไตล์ TG — ไม่เขียน)
- แถวที่ราคาในแถว = ฿2,500.00 ทุกจุด (ราคา placeholder/flat เทียบกับจริง—เช่น swsh11-130 Giratina V, swsh7-186 Medicham V, swsh10-094 Hisuian Sneasler V, sm7-163 Copycat, xy5-146 Camerupt EX, sv10-217/218/220, swsh9-096 Aggron V, swsh12-190 Furisode Girl, xy9-118 Darkrai EX, swsh9-159 Granbull V, sm11-218 Slowpoke & Psyduck GX, g1-11 Charizard EX, swsh10-176 Hisuian Samurott V, swsh1-195 Zacian V, swsh9-057 Granbull V, swsh6-80 Galarian Zapdos V, swsh7-92 Lycanroc VMAX, xy12-100 M Venusaur EX, swsh8-217 Greedent V, swsh11tg-TG25 Cook, swsh4.5sv-SV117 Grimmsnarl VMAX, sv10-031 Team Rocket's Moltres ex, swsh4.5sv-SV078 Galarian Zigzagoon, hgss3-88 Kyogre & Groudon LEGEND, swsh7-111 Rayquaza VMAX, sv08.5-006 Leafeon ex, xy12-100)

## แถว ≥ ฿10,000 ที่เขียนแล้ว (ราคาตลาดจริง — ต้องเปิดเผย)

32 แถวก่อน Batch 21–23:
- xy7-98 M Rayquaza EX ฿38,984.23 / 31,187 · bw8-137 Blastoise ฿37,377.32 / 29,902 · base1-4 Charizard (Rare) ฿31,267.38 / 17,197 · sv04.5-232 Mew ex ฿29,350.22 / 23,480 · sm3-150 Charizard GX ฿28,568.68 / 22,855 · sm3.5-78 Mewtwo GX ฿26,915.00 / 21,532 · me02-125 Mega Charizard X ex ฿26,747.02 / 21,398 · bw8-136 Charizard ฿26,742.26 / 21,394 · swsh8-271 Gengar VMAX ฿25,485.00 / 20,388 · me02.5-276 Pikachu ex ฿24,620.21 / 19,696 · sv10.5b-171 Victini ฿21,187.21 / 16,950**FLAG** · xy4-122 Dialga EX ฿19,854.51 / 15,884 · sv10.5b-172 Zekrom ex ฿18,858.90 / 15,087**FLAG** · sm9-186 Gengar & Mimikyu GX ฿18,763.76 / 15,011 · me02.5-284 Mega Gengar ex ฿17,634.94 / 14,108 · xy4-121 M Gengar EX ฿17,111.65 / 13,689 · bw9-120 Garchomp ฿16,956.02 / 13,565 · sv10.5w-172 Victini ฿16,781.02 / 13,425 · bw9-117 Empoleon ฿14,890.72 / 11,913 · bw4-102 Zoroark ฿13,591.66 / 10,873 · me02.5-290 Mega Dragonite ex ฿13,488.36 / 10,791 · sm9-191 Eevee & Snorlax GX ฿13,278.02 / 10,622 · sm11-242 Mewtwo & Mew GX ฿13,168.95 / 10,535 · sv08.5-156 Sylveon ex ฿12,909.00 / 10,327 · swsh6-201 Blaziken VMAX ฿11,893.00 / 9,514 · xy7-97 Primal Groudon EX ฿11,035.68 / 8,829 · swsh8-270 Espeon VMAX ฿10,736.66 / 8,589 · sm8-226 Mimikyu GX ฿10,589.87 / 8,472 · sm11-226 Mega Sableye & Tyranitar GX ฿10,363.90 / 7,255 · xy2-107 M Charizard EX ฿10,362.54 / 8,290 · me02.5-277 Pikachu ex ฿10,245.31 / 8,196 · swsh7-205 Leafeon VMAX ฿10,160.02 / 8,128

4 แถวใหม่ (Batch 21–23):
- bw5-109 Gardevoir ฿32,156.29 / 25,725.03 (Secret Rare 80%) — ราคา market จริงจาก cardcodex / cardtrack 80%
- bw6-128 Rayquaza ฿22,425.10 / 17,940.08 (Secret Rare 80%) — pricecharting / cardtrack ราคาจริง
- bw9-122 Ultra Ball ฿19,793.35 / 15,834.68 (Secret Rare 80%) — pricecharting ungraded $582.50
- sv10-231 Team Rocket's Mewtwo ex ฿13,271.91 / 9,290.34 (SIR 70%) — ราคา tcgplayer NM $390.58

3 แถวใหม่ (Batch 24–28):
- bw5-107 Darkrai-EX ฿27,934.96 / 19,554.47 (Ultra Rare 70%) — ราคา tcgplayer holofoil market $822.10
- swsh7-212 Sylveon VMAX (Alternate Art Secret) ฿11,727.86 / 9,382.29 (Secret Rare 80%) — ราคา tcgplayer market $345.14
- swsh7-215 Umbreon VMAX (Alternate Art Secret) ฿80,496.58 / 64,397.26 (Secret Rare 80%) — ราคา tcgplayer market $2,368.94

**รวม ≥฿10k ที่เขียนทั้งหมด: 48 แถว** (เพิ่ม Batch 44: sv10.5w-173 Reshiram ex ฿13,879.47 · bw7-152 Altaria ฿10,192.30 · Batch 46: swsh7-218 Rayquaza VMAX ฿35,543.76 · sv08.5-161 Umbreon ex ฿35,346.68 · dp5-99 Leafeon LV.X ฿12,041.83 · swsh7-204 Leafeon VMAX ฿11,179.42 · sm7-177 Rayquaza GX ฿11,162.43)

## แถวที่เขียนในรอบล่าสุด (Batch 21–23 รวม — ทั้งหมด 100 แถว, 5 ธ.ค. 2569)

ตัวอย่างสรุป (rates ตาม rarity):
- swsh10-213 Path to the Peak ฿445.48 (Secret Rare 80%) · sm12-245 Mimikyu ฿1,887.93 (Secret Rare 80%) · bw9-121 Max Potion ฿1,325.90 (Secret Rare 80%) · sv06.5-092 Fezandipiti ex ฿939.21 (SIR 70%) · sv10.5b-133 Whirlipede ฿256.55 (IR 70%) · sm1-152 Espeon GX ฿1,871.96 (Secret Rare 80%) · sv04-245 Garchomp ex ฿1,192.70 (SIR 70%) · sv10.5b-136 Krokorok ฿248.73 (IR 70%) - me02-128 Mega Lopunny ex ฿392.81 (SIR 70%) · cel25cc-CC024 M Rayquaza EX ฿1,932.10 (Classic Collection 80%) · swsh4-186 Orbeetle VMAX ฿192.67 (Secret Rare 80%) · sv03.5-204 Giovanni's Charisma ฿486.59 (SIR 70%) · 30th-049 Pikachu ฿22.43 (Pikachu Rare 70%) · 30th-043 Pikachu ฿74.42 (Pikachu Rare 70%) · 30th-026 Pikachu ฿29.90 (Pikachu Rare 70%) · sm7.5-75 Dragon Talon ฿276.94 (Secret Rare 80%)
- sv04-250 Sandy Shocks ex ฿271.84 (SIR 70%) · swsh7-221 Aroma Lady ฿218.83 (Secret Rare 80%) · swsh7-235 Lightning Energy ฿286.45 (Secret Rare 80%) · sv10-199 Team Rocket's Weezing ฿182.13 (IR 70%) · me04-119 Cinccino ex ฿1,170.95 (SIR 70%) · 30th-148 Greninja ex ฿723.43 (SIR 70%) · sm5-168 Missing Clover ฿259.95 (Secret Rare 80%) · cel25-25 Mew ฿1,561.72 (Secret Rare 80%)
- sm10-227 Persian GX ฿706.10 (Secret Rare 80%) · sv10.5b-145 Axew ฿754.02 (IR 70%) · swsh7-225 Zinnia's Resolve ฿219.17 (Secret Rare 80%) · swsh6-216 Karen's Conviction ฿318.39 (Secret Rare 80%) · bw6-128 Rayquaza ฿22,425.10 (Secret Rare 80% ≥฿10k FLAG) · sv06-176 Cramorant ฿140.34 (IR 70%) · me02.5-248 Drakloak ฿135.58 (IR 70%) · sv07-167 Hydrapple ex ฿1,430.90 (SIR 70%)
- sm1-153 Lunala GX ฿608.92 (Secret Rare 80%) · sv06-212 Hearthflame Mask Ogerpon ex ฿361.89 (SIR 70%) · sm11-239 Slowpoke & Psyduck GX ฿6,652.26 (Secret Rare 80%) · 30th-136 Drifloon ฿53.01 (IR 70%) · swsh7-223 Gordie ฿74.42 (Secret Rare 80%) · swsh3-199 Big Parasol ฿74.42 (Secret Rare 80%) · sv04-260 Garchomp ex ฿518.87 (Hyper Rare 70%) · swsh10-190 Hisuian Lilligant VSTAR ฿277.62 (Secret Rare 80%)
- bw4-100 Emboar ฿5,818.74 (Secret Rare 80%) · sm12-239 Piplup ฿1,842.74 (Secret Rare 80%) · swsh2-193 Rillaboom VMAX ฿409.12 (Secret Rare 80%) · sv06-171 Poltchageist ฿169.22 (IR 70%) · me03-123 Rosa's Encouragement ฿1,108.77 (SIR 70%) · sv02-227 Flamigo ฿435.62 (IR 70%) · xy8-164 Mewtwo EX ฿7,204.44 (Secret Rare 80%) · swsh7-228 Cresselia ฿431.89 (Secret Rare 80%)
- sv08.5-155 Espeon ex ฿7,294.49 (SIR 70%) · cel25cc-CC012 Rocket's Admin. ฿33.98 (Classic Collection 80%) · swsh12-198 Regieleki VMAX ฿256.21 (Secret Rare 80%) · bw5-109 Gardevoir ฿32,156.29 (Secret Rare 80% ≥฿10k FLAG) · sm11-249 Naganadel GX ฿410.14 (Secret Rare 80%) · swsh4-202 Memory Capsule ฿63.54 (Secret Rare 80%) · bw9-122 Ultra Ball ฿19,793.35 (Secret Rare 80% ≥฿10k FLAG) · xy6-109 Energy Switch ฿849.50 (Secret Rare 80%)
- sv04.5-237 Iono ฿854.60 (SIR 70%) · sv06.5-096 Earthen Vessel ฿488.29 (Hyper Rare 70%) · sv04.5-235 Arven ฿288.49 (SIR 70%) · swsh5-179 Houndoom ฿927.31 (Secret Rare 80%) · sm10-222 Greninja & Zoroark GX ฿3,729.64 (Secret Rare 80%) · sv10.5w-167 Keldeo ex ฿2,024.87 (SIR 70%) · sm2-155 Tapu Lele GX ฿611.30 (Secret Rare 80%) · sv03-206 Varoom ฿77.13 (IR 70%)
- sm3-158 Darkrai GX ฿1,890.99 (Secret Rare 80%) · swsh12-208 Wallace ฿151.55 (Secret Rare 80%) · sv10.5w-093 Shelmet ฿263.68 (IR 70%) · sv04-204 Garbodor ฿618.78 (IR 70%) · me01-178 Mega Gardevoir ex ฿4,677.35 (SIR 70%) · sv10.5w-090 Cottonee ฿350.67 (IR 70%) · me02.5-271 Mega Dragonite ex ฿694.55 (Mega Attack Rare 70%) · sv01-254 Koraidon ex ฿198.44 (Hyper Rare 70%)
- swsh11-210 Thorton ฿109.42 (Secret Rare 80%) · me01-138 Vulpix ฿525.33 (IR 70%) · me05-116 Mega Darkrai ex ฿4,651.52 (SIR 70%) · me05-115 Mega Chandelure ex ฿890.96 (SIR 70%) · me02.5-291 Canari ฿484.89 (SIR 70%) · swsh7-224 Raihan ฿190.63 (Secret Rare 80%) · cel25cc-CC007 Rocket's Zapdos ฿115.87 (Classic Collection 80%) · swsh2-198 Malamar VMAX ฿286.45 (Secret Rare 80%)
- sv10-231 Team Rocket's Mewtwo ex ฿13,271.91 (SIR 70% ≥฿10k FLAG) · sm10-233 Pokégear 3.0 ฿1,517.89 (Secret Rare 80%) · sv04-251 Roaring Moon ex ฿971.15 (SIR 70%) · sv06.5-094 Cassiopeia ฿1,400.66 (SIR 70%) · 30th-151 Mewtwo ex ฿1,277.65 (SIR 70%) · me05-087 Goldeen ฿118.93 (IR 70%) · sm2-164 Max Potion ฿230.72 (Secret Rare 80%) · sv08-251 Night Stretcher ฿308.88 (Hyper Rare 70%)
- sm10-215 Pheromosa & Buzzwole GX ฿1,398.28 (Secret Rare 80%) · sm2-156 Lycanroc GX ฿725.81 (Secret Rare 80%)

## แถวที่เขียนใน Batch 37–38 (24 แถว, 5 ธ.ค. 2569)

- sv10.5w-095 Virizion IR ฿948.04 (SIR 70%) · sv02-275 Ting-Lu ex ฿132.18 (Hyper Rare 70%) · sv03-222 Eiscue ex SIR ฿187.23 (SIR 70%) · sm12-240 Wishiwashi Secret ฿611.98 (Secret Rare 80%) · sm10-234 Triple Acceleration Energy Secret ฿219.17 (Secret Rare 80%) · sv02-257 Wo-Chien ex SIR ฿506.30 (SIR 70%) · **xy2-108 M Charizard EX (X) Secret ฿17,456.89 (Secret Rare 80% ≥฿10k FLAG)** · sv01-248 Iron Treads ex SIR ฿154.27 (SIR 70%) · sm12-260 Naganadel & Guzzlord GX Secret ฿1,224.30 (Secret Rare 80%) · sv03.5-168 Charmander IR ฿2,559.71 (IR 70%) · sm5-162 Celesteela GX Secret ฿802.95 (Secret Rare 80%) · sv02-204 Marill IR ฿1,200.85 (IR 70%)
- xy3-112 M Heracross EX ฿1,832.20 (Secret Rare 80%) · sm12-250 Vileplume GX ฿2,207.68 (Secret Rare 80%) · sv10-236 Ethan's Adventure ฿935.13 (SIR 70%) · sm12-241 Pikachu Secret ฿7,172.16 (Secret Rare 80%) · sv05-182 Minccino ฿606.20 (IR 70%) · sv04-241 Rika ฿69.66 (Ultra Rare 70%) · sm6-142 Eneporter ฿185.19 (Secret Rare 80%) · cel25cc-CC023 Xerneas EX ฿164.80 (Classic Collection 80%) · sm7.5-74 White Kyurem GX ฿1,752.35 (Secret Rare 80%) · swsh7-230 Crystal Cave ฿164.80 (Secret Rare 80%) · swsh11-197 Kyurem VMAX ฿297.66 (Secret Rare 80%) · sm7-176 Stakataka GX ฿838.29 (Secret Rare 80%) · xy9-26 Gyarados EX ฿3,058.20 (Ultra Rare 70%) · swsh6-204 Shadow Rider Calyrex VMAX ฿2,222.63 (Secret Rare 80%) · bw7-150 Golurk ฿6,973.38 (Secret Rare 80%) · swsh4-194 Beauty ฿173.98 (Secret Rare 80%) · swsh7-237 Metal Energy ฿393.83 (Secret Rare 80%) · sm10-230 Electromagnetic Radar ฿120.29 (Secret Rare 80%) · sm7-175 Scizor GX ฿3,279.07 (Secret Rare 80%) · sv04-254 Mela ฿291.21 (Special Illustration Rare 80%) · sm6-132 Palkia GX ฿1,416.63 (Secret Rare 80%) · dp6-143 Mesprit LV.X ฿2,508.06 (Rare Holo LV.X 70%) · sm2-169 Fighting Energy ฿870.57 (Secret Rare 80%) · cel25cc-CC002 Charizard ฿4,364.05 (Classic Collection 80%)

## แถวที่เขียนใน Batch 39–40 (24 แถว, 5 ธ.ค. 2569)

- sv03-208 Pidgeotto ฿365.28 (IR 70%) · me05-120 Mega Darkrai ex ฿3,983.14 (Mega Hyper Rare 70%) · cel25cc-CC018 Garchomp C LV.X ฿175.68 (Classic Collection 80%) · bw7-153 Rocky Helmet ฿987.12 (Secret Rare 80%) · sv05-153 Master Ball ฿53.35 (ACE SPEC Rare 70%) · sv06-220 Perrin ฿4,923.36 (Special Illustration Rare 80%) · sv02-265 Boss's Orders ฿559.31 (Special Illustration Rare 80%) · sm7-174 Banette GX ฿1,675.55 (Secret Rare 80%) · me02.5-275 Mega Froslass ex ฿1,343.23 (Special Illustration Rare 80%) · sm10-225 Gardevoir & Sylveon GX ฿6,293.44 (Secret Rare 80%) · sv09-188 Iono's Bellibolt ex ฿376.84 (Hyper Rare 70%) · sv04-108 Sandy Shocks ex ฿19.37 (Double Rare 70%)
- sv01-045 Gyarados ex ฿68.30 (Double Rare 70%) · hgss4-102 Palkia & Dialga LEGEND ฿5,702.52 (LEGEND 70%) · swsh6-231 Water Energy ฿382.61 (Secret Rare 80%) · sm3-160 Noivern GX ฿992.90 (Secret Rare 80%) · sm1-146 Ilima ฿90.73 (Ultra Rare 70%) · sv05-176 Arbok ฿820.28 (IR 70%) · sm5-171 Unit Energy LPM ฿390.43 (Secret Rare 80%) · sv04-206 Morpeko ฿2,026.57 (IR 70%) · sv06.5-071 Cresselia ฿862.41 (IR 70%) · me01-187 Mega Gardevoir ex ฿5,153.41 (Mega Hyper Rare 70%) · 30th-028 Pikachu ฿18.35 (Pikachu Rare 70%) · me05-088 Primarina ฿65.58 (IR 70%)

## แถวที่เขียนใน Batch 41 (12 แถว, 5 ธ.ค. 2569)

- swsh3-200 Turbo Patch ฿84.61 (Secret Rare 80%) · sv10.5b-087 Snivy ฿640.86 (IR 70%) · me03-124 Mega Zygarde ex ฿3,238.97 (Mega Hyper Rare 70%) · sm5-167 Escape Board ฿245.34 (Secret Rare 80%) · sv02-261 Chien-Pao ex ฿824.35 (SIR 80%) · sv10.5b-095 Foongus ฿501.88 (IR 70%) · sm1-156 Tauros GX ฿705.42 (Secret Rare 80%) · sv08-247 Pikachu ex ฿2,368.07 (Hyper Rare 70%) · me01-180 Mega Absol ex ฿1,489.34 (SIR 80%) · 30th-143 Kommo-o ฿32.96 (IR 70%) · sv10.5b-164 Serperior ex ฿1,334.73 (SIR 80%) · sv06-211 Teal Mask Ogerpon ex ฿674.84 (SIR 80%)

## แถวที่เขียนใน Batch 42 (12 แถว, 5 ธ.ค. 2569)

- 30th-157 Mewtwo ex ฿753.68 (Futuristic Rare 70%) · sm12-268 Martial Arts Dojo ฿419.65 (Secret Rare 80%) · sv08-240 Hydreigon ex ฿951.44 (SIR 80%) · sm7-178 Acro Bike ฿535.86 (Secret Rare 80%) · sv10.5w-170 Bouffalant ex ฿554.55 (SIR 80%) · sv04-200 Mienshao ฿326.21 (IR 70%) · sv08.5-144 Leafeon ex ฿8,033.55 (SIR 80%) · sm1-150 Lurantis GX ฿335.72 (Secret Rare 80%) · me06-106 Growlithe ฿487.61 (IR 70%) · sm1-154 Umbreon GX ฿4,398.03 (Secret Rare 80%) · me03-094 Clefairy ฿429.17 (IR 70%) · sm12-244 Gallade ฿404.70 (Secret Rare 80%)

## แถวที่เขียนใน Batch 43 (12 แถว, 5 ธ.ค. 2569)

- sm7.5-73 Salamence GX ฿1,553.23 (Secret Rare 80%) · swsh1-214 Metal Saucer ฿84.61 (Secret Rare 80%) · sv06.5-099 Basic Metal Energy ฿959.26 (Hyper Rare 70%) · swsh11-202 Hisuian Goodra VSTAR ฿364.61 (Secret Rare 80%) · swsh3.5-79 Charizard V ฿7,779.04 (Secret Rare 80%) · sm2-150 Alolan Ninetales GX ฿3,044.95 (Secret Rare 80%) · sv01-249 Arven ฿124.71 (SIR 80%) · sm12-259 Reshiram & Zekrom GX ฿8,751.21 (Secret Rare 80%) · sv08-226 Tatsugiri ex ฿64.90 (Ultra Rare 70%) · cel25cc-CC014 Gardevoir ex ฿305.14 (Classic Collection 80%) · bw8-131 Victini ex ฿4,672.25 (Ultra Rare 70%) · swsh12-008 Serperior VSTAR ฿38.74 (Holo Rare VSTAR 70%)

## แถวที่เขียนใน Batch 44 (12 แถว, 5 ธ.ค. 2569)

- sv10.5w-173 Reshiram ex ฿13,879.47 (Black White Rare 80% ≥฿10k FLAG) · xy3-113 M Lucario EX ฿5,528.55 (Secret Rare 80%) · sm2-160 Drampa GX ฿407.42 (Secret Rare 80%) · sv04-264 Counter Catcher ฿64.56 (Hyper Rare 70%) · sv10.5b-121 Beheeyem ฿180.09 (IR 70%) · sm3-155 Lycanroc GX ฿359.85 (Secret Rare 80%) · sv02-273 Quaquaval ex ฿186.21 (Hyper Rare 70%) · bw7-152 Altaria ฿10,192.30 (Secret Rare 80% ≥฿10k FLAG) · xy11-116 Gardevoir EX ฿3,663.72 (Secret Rare 80%) · sm9-187 Hoopa GX ฿1,553.57 (Secret Rare 80%) · swsh10-098 Darkrai V ฿56.41 (Holo Rare V 70%) · swsh9-175 Whimsicott VSTAR ฿190.97 (Secret Rare 80%)

## แถวที่เขียนใน Batch 45 (12 แถว, 5 ธ.ค. 2569)

- sm11-238 Heatran GX ฿344.90 (Secret Rare 80%) · sv04.5-239 Penny ฿399.26 (SIR 70%) · sm9-195 Metal Goggles ฿151.21 (Secret Rare 80%) · sv10.5w-096 Tepig ฿1,126.10 (IR 70%) · sm8-234 Net Ball ฿941.59 (Secret Rare 80%) · sv02-263 Ting-Lu ex ฿361.55 (SIR 70%) · sv04.5-240 Wo-Chien ex ฿233.10 (Hyper Rare 70%) · swsh6-220 Peony ฿134.90 (Secret Rare 80%) · sv10.5b-168 Excadrill ex ฿636.45 (SIR 70%) · sv06-224 Enhanced Hammer ฿222.91 (Hyper Rare 70%) · sv04.5-238 Nemona ฿182.81 (SIR 70%) · me06-139 Aarune ฿606.88 (SIR 70%)

## แถวที่เขียนใน Batch 46 (100 แถว, 5 ธ.ค. 2569)

- swsh4-191 Togekiss VMAX ฿457.37 (Secret Rare 80%) · xy9-123 Gyarados EX ฿7,251.67 (Secret Rare 80%) · sv10.5w-126 Frillish ฿441.74 (IR 70%) · me06-135 Mega Golisopod ex ฿830.81 (SIR 70%) · sv08-241 Archaludon ex ฿333.00 (SIR 70%) · me06-115 Azurill ฿231.40 (IR 70%) · swsh2-196 Toxtricity VMAX ฿843.72 (Secret Rare 80%) · swsh7-218 Rayquaza VMAX ฿35,543.76 (Secret Rare 80% ≥฿10k FLAG) · swsh7-204 Leafeon VMAX ฿11,179.42 (Secret Rare 80% ≥฿10k FLAG) · sv04-256 Professor Sada's Vitality ฿285.09 (SIR 70%)
- me05-118 Gladion's Final Battle ฿519.55 (SIR 70%) · bw9-118 Sigilyph ฿2,888.30 (Secret Rare 80%) · sv04-249 Iron Valiant ex ฿659.21 (SIR 70%) · me02.5-089 Mega Gardevoir ex ฿23.45 (Double Rare 70%) · sv08.5-161 Umbreon ex ฿35,346.68 (SIR 70% ≥฿10k FLAG) · sm9-188 Incineroar GX ฿849.50 (Secret Rare 80%) · sv08.5-164 Gholdengo ex ฿1,432.26 (SIR 70%) · me02.5-293 Surfer ฿539.94 (SIR 70%) · swsh3.5-74 Charizard VMAX ฿6,344.07 (Secret Rare 80%) · sm4-124 Water Energy ฿606.88 (Secret Rare 80%)
- sm12-95 Oricorio GX ฿33.64 (Ultra Rare 70%) · 30th-038 Pikachu ฿14.95 (Pikachu Rare 70%) · sv07-174 Area Zero Underdepths ฿278.98 (Hyper Rare 70%) · sv02-213 Gothorita ฿433.92 (IR 70%) · sm6-146 Unit Energy FightingDarknessFairy ฿743.14 (Secret Rare 80%) · swsh12.5-060 Mew V ฿222.23 (Holo Rare V 70%) · sv09-184 Lillie's Clefairy ex ฿2,559.71 (SIR 70%) · sv10-241 Cynthia's Garchomp ex ฿846.44 (Hyper Rare 70%) · swsh4.5sv-SV116 Grimmsnarl V ฿59.46 (Shiny Rare V 70%) · swsh10-193 Hisuian Typhlosion VSTAR ฿555.91 (Secret Rare 80%)
- sma-SV89 Mt. Coronet ฿394.51 (Secret Rare 80%) · sv08.5-170 Amarys ฿365.28 (SIR 70%) · sm2-162 Enhanced Hammer ฿254.85 (Secret Rare 80%) · sv08.5-154 Iron Hands ex ฿1,101.97 (SIR 70%) · sv10.5w-168 Jellicent ex ฿688.09 (SIR 70%) · sv08-236 Durant ex ฿1,063.57 (SIR 70%) · me03-119 Mega Clefable ex ฿1,167.21 (SIR 70%) · sm8-230 Counter Gain ฿297.32 (Secret Rare 80%) · swsh3.5-76 Gardevoir VMAX ฿589.89 (Secret Rare 80%) · xy7-87 Ampharos EX ฿2,762.23 (Ultra Rare 70%)
- me02.5-269 Mega Gengar ex ฿1,220.22 (Mega Attack Rare 70%) · sm11-240 Keldeo GX ฿785.96 (Secret Rare 80%) · me01-142 Inteleon ฿78.49 (IR 70%) · 30th-047 Pikachu ฿14.95 (Pikachu Rare 70%) · dp5-99 Leafeon ฿12,041.83 (Rare Holo LV.X 70% ≥฿10k FLAG) · sv02-260 Quaquaval ex ฿447.18 (SIR 70%) · swsh5-21 Victini V ฿35.68 (Holo Rare V 70%) · sm9-182 Celebi & Venusaur GX ฿5,265.54 (Secret Rare 80%) · sm7-177 Rayquaza GX ฿11,162.43 (Secret Rare 80% ≥฿10k FLAG) · sv04.5-226 Pawmi ฿85.97 (IR 70%)
- sv06.5-069 Dusclops ฿983.72 (IR 70%) · sv04.5-218 Glimmora ex ฿36.36 (Shiny Ultra Rare 70%) · me03-097 Drapion ฿38.06 (IR 70%) · sv02-086 Slowking ex ฿41.80 (Double Rare 70%) · swsh4-184 Opal ฿50.97 (Ultra Rare 70%) · sv01-202 Scovillain ฿177.04 (IR 70%) · sv04-214 Porygon-Z ฿511.06 (IR 70%) · sv04.5-134 Electrode ฿134.90 (Shiny Rare 70%) · sv03-205 Scizor ฿328.93 (IR 70%) · 30th-145 Hisuian Zorua ฿76.12 (IR 70%)
- sv02-245 Copperajah ex ฿48.25 (Ultra Rare 70%) · sv10.5b-118 Solosis ฿820.62 (IR 70%) · sv01-032 Arcanine ex ฿48.93 (Double Rare 70%) · me04-109 Jumbo Ice Cream ฿103.64 (Ultra Rare 70%) · sv05-167 Litten ฿1,291.58 (IR 70%) · me02.5-026 Ethan's Ho-Oh ex ฿36.70 (Double Rare 70%) · sv10.5w-143 Zoroark ฿2,378.26 (IR 70%) · xy12-65 M Pidgeot EX ฿132.18 (Ultra Rare 70%) · sv06.5-076 Cufant ฿514.46 (IR 70%) · me05-113 Tremendous Bomb ฿55.05 (Ultra Rare 70%)
- sv03.5-003 Venusaur ex ฿37.38 (Double Rare 70%) · sv07-146 Turtonator ฿140.00 (IR 70%) · me02.5-234 Banette ฿367.32 (IR 70%) · sv09-164 Lillie's Ribombee ฿145.43 (IR 70%) · 30th-133 Zapdos ฿112.47 (IR 70%) · me02.5-223 Numel ฿196.06 (IR 70%) · sv04-227 Toxtricity ex ฿113.83 (Ultra Rare 70%) · sv04-195 Blitzle ฿355.09 (IR 70%) · sv10.5w-136 Purrloin ฿562.71 (IR 70%) · sv06-180 Enamorus ฿293.25 (IR 70%)
- swsh6-46 Ice Rider Calyrex VMAX ฿46.55 (Holo Rare VMAX 70%) · 30th-134 Toxtricity ฿45.19 (IR 70%) · me01-150 Steelix ฿199.80 (IR 70%) · sv10-194 Misty's Lapras ฿727.17 (IR 70%) · xy2-13 M Charizard EX ฿2,253.55 (Ultra Rare 70%) · me03-092 Aurorus ฿67.96 (IR 70%) · sv08-203 Latios ฿851.20 (IR 70%) · sv07-143 Bulbasaur ฿3,285.19 (IR 70%) · sv02-208 Frigibax ฿710.52 (IR 70%) · me01-153 Gumshoos ฿90.05 (IR 70%)
- me06-108 Electivire ฿111.45 (IR 70%) · sv01-222 Skwovet ฿277.62 (IR 70%) · swsh2-17 Rillaboom V ฿30.58 (Holo Rare V 70%) · swsh7-198 Duraludon V ฿586.49 (Ultra Rare 70%) · sv10.5b-130 Crustle ฿180.77 (IR 70%) · swsh12-194 Wallace ฿215.09 (Ultra Rare 70%) · swsh12.5-105 Radiant Eternatus ฿23.11 (Radiant Rare 70%) · swsh4-168 Talonflame V ฿120.29 (Ultra Rare 70%) · me02-084 Mega Lopunny ex ฿24.13 (Double Rare 70%) · sv10.5w-137 Liepard ฿1,284.10 (IR 70%)

**รวม Batch 46: 100 แถว · ฿173,442.35 · buyback points 130,019** (เฉลี่ย ฿1,734.42 ต่อแถว)

## แก้เฉพาะคะแนน buyback (points) ที่ผิดอัตรา SIR/HR — ไม่แก้ราคา market

ตั้งแต่ Batch 39–43 มีแถว Special Illustration Rare ที่ถูกเขียน buyback 80% ซึ่งควรเป็น 70% — แก้เฉพาะ buyback_points (ราคาตลาดไม่เปลี่ยน): sv02-261 Chien-Pao ex ฿577 · me01-180 Mega Absol ex ฿1,043 · sv10.5b-164 Serperior ex ฿934 · sv06-211 Teal Mask Ogerpon ex ฿472 · sv08-240 Hydreigon ex ฿666 · sv10.5w-170 Bouffalant ex ฿388 · sv08.5-144 Leafeon ex ฿5,623 · sv06-220 Perrin ฿3,446 · sv02-265 Boss's Orders ฿392 · me02.5-275 Mega Froslass ex ฿940 · sv01-249 Arven ฿87 · sv04-254 Mela ฿204 (ทั้งหมดเป็น SIR — tier ใน DB เป็น secret แต่ rarity จริงคือ Special Illustration Rare = 70%)


## Batch 47 (5 ธ.ค. 2569) — 194 แถว REAL-PRICED ≥ ฿1,000 (ทุกแถวเขียน buyback_override = true + ราคาตลาดจริงจาก web research)

ผลลัพธ์: **194 แถว · มูลค่า ฿179,757.59 · buyback points 125,855** · เฉลี่ย ฿927.20 ต่อแถว · FX ฿33.98/USD

⚑ = แถว ≥ ฿10,000 (ใหม่ใน Batch 47):
- bw7-145 Black Kyurem-EX ฿30,614.62 / 21,430 pts (Ultra Rare 70%) — thepricedex/pokemoncard.io market $900.96 — **⚑ ≥฿10k**
- swsh7-192 Dragonite V (Alternate Full Art #192) ฿15,937.64 / 11,156 pts (Ultra Rare 70%) — TCGplayer NM holofoil $469.03 — **⚑ ≥฿10k**
- bw6-120 Mew-EX (Dragons Exalted #120 Full Art) ฿14,390.87 / 10,074 pts (Ultra Rare 70%) — TCGplayer NM holofoil $423.51 — **⚑ ≥฿10k**
- sv02-203 Magikarp ฿12,626.29 / 8,838 pts (Illustration Rare 70%) — TCGplayer NM holofoil $371.58 — **⚑ ≥฿10k**

รวม 4 แถว ≥ ฿10k ใหม่ใน Batch 47 (เพิ่มเป็น 52 แถว ≥฿10k override แล้ว)

รายการทั้งหมด (เรียงตามราคา ฿ จากสูงสุด):

bw7-145 ฿30,614.62 / 21,430 pts (UR 70%) ⚑ · swsh7-192 ฿15,937.64 / 11,156 pts (UR 70%) ⚑ · bw6-120 ฿14,390.87 / 10,074 pts (UR 70%) ⚑ · sv02-203 ฿12,626.29 / 8,838 pts (IR 70%) ⚑
sm12-236 ฿7,694.09 / 5,386 pts (UR 70%) · hgss3-87 ฿7,099.44 / 4,970 pts (LEGEND 70%) · hgss1-112 ฿6,717.17 / 4,702 pts (LEGEND 70%) · sv10.5b-105 ฿6,669.25 / 4,668 pts (IR 70%)
sv04-199 ฿4,046.34 / 2,832 pts (IR 70%) · bw9-110 ฿3,889.35 / 2,723 pts (UR 70%) · g1-RC21 ฿2,903.93 / 2,033 pts (UR 70%) · sv10.5w-105 ฿2,609.66 / 1,827 pts (IR 70%)
sv05-177 ฿2,496.85 / 1,748 pts (IR 70%) · sv02-222 ฿2,103.70 / 1,473 pts (IR 70%) · swsh9-165 ฿2,020.11 / 1,414 pts (UR 70%) · dp7-98 ฿1,962.01 / 1,373 pts (HRLVX 70%)
xy9-27 ฿1,775.45 / 1,243 pts (UR 70%) · sm7-165 ฿1,589.58 / 1,113 pts (UR 70%) · sm7.5-69 ฿1,560.70 / 1,092 pts (UR 70%) · sv10.5w-107 ฿1,558.66 / 1,091 pts (IR 70%)
swsh12.5gg-GG46 ฿1,522.98 / 1,066 pts (UR 70%) · sv06-187 ฿1,443.81 / 1,011 pts (IR 70%) · pl1-125 ฿1,427.16 / 999 pts (HRLVX 70%) · swsh8-157 ฿1,350.70 / 945 pts (HRVMAX 70%)
sv02-201 ฿1,324.88 / 927 pts (IR 70%) · xy12-103 ฿1,157.02 / 810 pts (UR 70%) · sv10.5w-113 ฿1,138.33 / 797 pts (IR 70%) · 30th-158 ฿1,058.48 / 741 pts (Fut 70%)
sv05-183 ฿974.21 / 682 pts (IR 70%) · sv04-189 ฿934.45 / 654 pts (IR 70%) · sv04-211 ฿918.82 / 643 pts (IR 70%) · sv06-181 ฿900.47 / 630 pts (IR 70%)
sv04-201 ฿862.75 / 604 pts (IR 70%) · sv10.5w-109 ฿836.59 / 586 pts (IR 70%) · g1-28 ฿780.86 / 547 pts (UR 70%) · me06-117 ฿752.32 / 527 pts (IR 70%)
me06-114 ฿736.01 / 515 pts (IR 70%) · sv06.5-075 ฿714.60 / 500 pts (IR 70%) · sv10.5w-139 ฿670.43 / 469 pts (IR 70%) · sv10.5w-141 ฿619.12 / 433 pts (IR 70%)
sv10.5b-113 ฿607.56 / 425 pts (IR 70%) · sv01-206 ฿598.39 / 419 pts (IR 70%) · sv02-221 ฿592.27 / 415 pts (IR 70%) · sv10-190 ฿573.58 / 402 pts (IR 70%)
sv02-218 ฿569.84 / 399 pts (IR 70%) · swsh4.5sv-SV047 ฿562.71 / 394 pts (SHN 70%) · sv10.5b-097 ฿553.53 / 387 pts (IR 70%) · sv10.5w-149 ฿539.26 / 377 pts (IR 70%)
swsh10.5-076 ฿513.78 / 360 pts (UR 70%) · sv10.5b-134 ฿509.70 / 357 pts (IR 70%) · sv06.5-073 ฿473.68 / 332 pts (IR 70%) · sv02-228 ฿462.13 / 323 pts (IR 70%)
swsh8-114 ฿450.23 / 315 pts (HRVMAX 70%) · sv10.5w-138 ฿445.82 / 312 pts (IR 70%) · swsh9-069 ฿445.48 / 312 pts (HRVMAX 70%) · swsh1-190 ฿439.70 / 308 pts (UR 70%)
sv03.5-179 ฿424.75 / 297 pts (IR 70%) · swsh6-169 ฿424.41 / 297 pts (UR 70%) · sv10.5w-115 ฿424.07 / 297 pts (IR 70%) · sv03-207 ฿410.82 / 288 pts (IR 70%)
sv10.5w-110 ฿404.70 / 283 pts (IR 70%) · sv10.5b-099 ฿387.37 / 271 pts (IR 70%) · sv04-198 ฿375.14 / 263 pts (IR 70%) · sv10.5w-130 ฿373.44 / 261 pts (IR 70%)
sv05-175 ฿373.10 / 261 pts (IR 70%) · sv10.5b-094 ฿369.70 / 259 pts (IR 70%) · sv06-173 ฿369.36 / 259 pts (IR 70%) · sv10-185 ฿364.61 / 255 pts (IR 70%)
sv10.5b-120 ฿361.89 / 253 pts (IR 70%) · sv10.5b-112 ฿359.17 / 251 pts (IR 70%) · sv06-175 ฿352.03 / 246 pts (IR 70%) · sv10.5b-138 ฿335.72 / 235 pts (IR 70%)
sv01-199 ฿322.81 / 226 pts (IR 70%) · sv10.5w-131 ฿314.99 / 220 pts (IR 70%) · sv10.5w-164 ฿311.26 / 218 pts (UR 70%) · sv02-207 ฿294.61 / 206 pts (IR 70%)
sv04-197 ฿291.55 / 204 pts (IR 70%) · sv08-198 ฿290.53 / 203 pts (IR 70%) · sm8-86 ฿290.53 / 203 pts (UR 70%) · sv08-205 ฿274.22 / 192 pts (IR 70%)
sv10.5w-134 ฿272.52 / 191 pts (IR 70%) · sv10.5w-122 ฿271.84 / 190 pts (IR 70%) · sv01-205 ฿270.14 / 189 pts (IR 70%) · sv10.5w-150 ฿268.10 / 188 pts (IR 70%)
xy6-58 ฿262.33 / 184 pts (UR 70%) · 30th-c-022 ฿258.59 / 207 pts (CC 80%) · swsh7-94 ฿258.25 / 181 pts (HRV 70%) · sv04-219 ฿241.60 / 169 pts (UR 70%)
sm6-95 ฿233.10 / 163 pts (UR 70%) · sv10-189 ฿232.76 / 163 pts (IR 70%) · sv01-200 ฿225.97 / 158 pts (IR 70%) · sv05-179 ฿225.29 / 158 pts (IR 70%)
sv10.5b-154 ฿220.87 / 155 pts (IR 70%) · me02.5-244 ฿214.07 / 150 pts (IR 70%) · me02.5-022 ฿212.04 / 148 pts (DR 70%) · sv10.5w-104 ฿211.02 / 148 pts (IR 70%)
me02.5-221 ฿204.56 / 143 pts (IR 70%) · me05-090 ฿202.18 / 142 pts (IR 70%) · g1-13 ฿200.48 / 140 pts (UR 70%) · swsh4.5sv-SV086 ฿199.12 / 139 pts (SHN 70%)
sv10.5b-140 ฿191.65 / 134 pts (IR 70%) · sm5-13 ฿191.65 / 134 pts (UR 70%) · sv06-184 ฿191.31 / 134 pts (IR 70%) · sv10.5b-149 ฿183.15 / 128 pts (IR 70%)
sv06-207 ฿181.79 / 127 pts (UR 70%) · sv01-201 ฿175.68 / 123 pts (IR 70%) · me01-139 ฿173.30 / 121 pts (IR 70%) · sv10-200 ฿172.28 / 121 pts (IR 70%)
30th-131 ฿168.54 / 118 pts (IR 70%) · sm3-138 ฿152.57 / 107 pts (UR 70%) · sm4-108 ฿148.49 / 104 pts (UR 70%) · me02-097 ฿140.34 / 98 pts (IR 70%)
sv08-211 ฿135.92 / 95 pts (IR 70%) · sv10-187 ฿134.22 / 94 pts (IR 70%) · me06-121 ฿133.88 / 94 pts (UR 70%) · sv04.5-128 ฿131.50 / 92 pts (SHN 70%)
30th-144 ฿130.82 / 92 pts (IR 70%) · me02.5-239 ฿130.14 / 91 pts (IR 70%) · sv10-202 ฿130.14 / 91 pts (IR 70%) · me01-151 ฿129.46 / 91 pts (IR 70%)
me02.5-233 ฿123.35 / 86 pts (IR 70%) · swsh4.5-21 ฿123.01 / 86 pts (Amaz 70%) · me01-137 ฿122.33 / 86 pts (IR 70%) · me04-089 ฿121.65 / 85 pts (IR 70%)
swsh1-49 ฿119.95 / 84 pts (HRV 70%) · sm2-100 ฿118.59 / 83 pts (UR 70%) · me02-099 ฿118.25 / 83 pts (IR 70%) · sv09-163 ฿111.11 / 78 pts (IR 70%)
me02.5-235 ฿111.11 / 78 pts (IR 70%) · me02-102 ฿110.77 / 78 pts (IR 70%) · xy5-19 ฿109.76 / 77 pts (UR 70%) · sv03-159 ฿107.38 / 75 pts (DR 70%)
me05-102 ฿103.98 / 73 pts (UR 70%) · sv08-196 ฿101.60 / 71 pts (IR 70%) · sv06.5-082 ฿100.58 / 70 pts (UR 70%) · me06-110 ฿99.22 / 69 pts (IR 70%)
sv10-196 ฿97.18 / 68 pts (IR 70%) · me01-145 ฿95.14 / 67 pts (IR 70%) · xy4-58 ฿92.43 / 65 pts (UR 70%) · sv03-015 ฿88.01 / 62 pts (DR 70%)
swsh12.5-152 ฿88.01 / 62 pts (UR 70%) · sv09-166 ฿86.31 / 60 pts (IR 70%) · sv04.5-099 ฿86.31 / 60 pts (SHN 70%) · sv08-201 ฿85.29 / 60 pts (IR 70%)
sv03-201 ฿84.61 / 59 pts (IR 70%) · me02.5-257 ฿81.89 / 57 pts (UR 70%) · sma-SV15 ฿80.19 / 56 pts (SHN 70%) · swsh4.5sv-SV098 ฿68.98 / 48 pts (SHN 70%)
sv04-218 ฿68.30 / 48 pts (UR 70%) · sm115-14 ฿67.62 / 47 pts (UR 70%) · me02.5-250 ฿66.94 / 47 pts (IR 70%) · swsh3.5-16 ฿66.60 / 47 pts (HRV 70%)
swsh4.5sv-SV007 ฿66.26 / 46 pts (SHN 70%) · me02.5-252 ฿65.24 / 46 pts (UR 70%) · me01-152 ฿65.24 / 46 pts (IR 70%) · sv09-160 ฿62.18 / 44 pts (IR 70%)
me06-109 ฿61.84 / 43 pts (IR 70%) · swsh4.5sv-SV068 ฿60.48 / 42 pts (SHN 70%) · swsh6-90 ฿58.11 / 41 pts (HRVMAX 70%) · swsh6-188 ฿57.43 / 40 pts (UR 70%)
me01-141 ฿56.75 / 40 pts (IR 70%) · me05-091 ฿53.69 / 38 pts (IR 70%) · sv09-179 ฿52.67 / 37 pts (UR 70%) · swsh8-258 ฿50.63 / 35 pts (UR 70%)
xy12-64 ฿50.29 / 35 pts (UR 70%) · me05-094 ฿47.91 / 34 pts (IR 70%) · me05-095 ฿47.57 / 33 pts (IR 70%) · sv04.5-228 ฿41.80 / 29 pts (UR 70%)
swsh9-114 ฿40.10 / 28 pts (HRV 70%) · sv03-220 ฿38.06 / 27 pts (UR 70%) · 30th-129 ฿37.72 / 26 pts (IR 70%) · sv01-223 ฿36.02 / 25 pts (UR 70%)
swsh6-112 ฿35.00 / 24 pts (HRV 70%) · swsh10-049 ฿34.32 / 24 pts (HRV 70%) · me01-170 ฿33.98 / 24 pts (UR 70%) · swsh8-22 ฿31.60 / 22 pts (HRV 70%)
sv07-165 ฿31.26 / 22 pts (UR 70%) · sv08-232 ฿29.90 / 21 pts (UR 70%) · swsh9-128 ฿28.88 / 20 pts (HRV 70%) · swsh2-153 ฿28.54 / 20 pts (HRV 70%)
sv06.5-012 ฿27.86 / 20 pts (DR 70%) · me02.5-135 ฿26.16 / 18 pts (DR 70%) · swsh3.5-32 ฿25.82 / 18 pts (HRV 70%) · sv09-094 ฿25.15 / 18 pts (DR 70%)
sv04.5-230 ฿23.79 / 17 pts (UR 70%) · swsh11-056 ฿23.45 / 16 pts (HRV 70%) · swsh4.5-53 ฿23.45 / 16 pts (HRV 70%) · me02-070 ฿22.77 / 16 pts (DR 70%)
sv06.5-037 ฿21.41 / 15 pts (DR 70%) · me04-035 ฿20.39 / 14 pts (DR 70%) · me01-060 ฿19.71 / 14 pts (DR 70%) · sv08-160 ฿19.37 / 14 pts (DR 70%)
sv10.5b-028 ฿18.69 / 13 pts (DR 70%) · swsh4-106 ฿9.85 / 7 pts (HRV 70%)

---


## Batch 48 (5 ธ.ค. 2569) — 71 แถว flat ฿2,500 placeholder เปลี่ยนเป็นราคาตลาดจริง (ALL 71 แถว = buyback_override = true)

ผลลัพธ์: **71 แถว · มูลค่า ฿82,246.20 · buyback points 57,573** · เฉลี่ย ฿1,158.40 ต่อแถว · FX ฿33.98/USD · buyback 70% ทั้งหมด (Secret/BW-Rare = 0.8 ไม่มีใน batch)

⚑ = แถว ≥ ฿10,000 (ใหม่ใน Batch 48):
- dc1-6 Team Aqua's Kyogre EX ฿15,291.00 / 10,704 pts (Ultra Rare 70%) — Double Holo NM $450.00 — **⚑ ≥฿10k**
- sm12-222 Reshiram & Zekrom GX (Full Art) ฿14,425.19 / 10,098 pts (Ultra Rare 70%) — TCGplayer Market $424.52 — **⚑ ≥฿10k**
- hgss3-88 Kyogre & Groudon LEGEND ฿14,346.36 / 10,042 pts (LEGEND 70%) — TCGStacked market $422.20 — **⚑ ≥฿10k**

รวม 3 แถว ≥ ฿10k ใหม่ใน Batch 48 (เพิ่มเป็น 55 แถว ≥฿10k override แล้ว)

รวมมูลค่าของ 71 แถว: ฿82,246.20 (DB verified) · คะแนน buyback 57,573 pts · ราคาเฉลี่ยต่อแถว ฿1,158.40 · คะแนนเฉลี่ยต่อแถว 810 pts

กลุ่มแถวราคาสูงสุด (≥ ฿1,000):
- dc1-6 Team Aqua's Kyogre EX ฿15,291.00 · sm12-222 Reshiram & Zekrom GX (Full Art) ฿14,425.19 · hgss3-88 Kyogre & Groudon LEGEND ฿14,346.36 · sm11-218 Slowpoke & Psyduck GX ฿7,225.17 · bw9-114 Tornadus-EX ฿4,213.52 · sm11-71 Mewtwo & Mew GX ฿4,021.19 · sm10-204 Gardevoir & Sylveon GX ฿3,999.11 · bw1-113 Reshiram ฿3,344.99 · swsh12.5gg-GG35 Leafeon VSTAR ฿2,389.47 · xy9-118 Darkrai EX ฿1,704.10 · sm7-163 Copycat ฿1,328.96 · xy12-100 M Venusaur EX (Full Art) ฿1,154.64 · g1-11 Charizard EX ฿985.08 · xy6-35 M Gallade EX ฿544.36 · swsh7-111 Rayquaza VMAX ฿543.68 · swsh7-186 Medicham V (Full Art) ฿441.40

รายการทั้งหมด (เรียงตามราคา ฿ จากสูงสุด):

dc1-6 ฿15,291.00 / 10,704 pts ⚑ · sm12-222 ฿14,425.19 / 10,098 pts ⚑ · hgss3-88 ฿14,346.36 / 10,042 pts ⚑ · sm11-218 ฿7,225.17 / 5,058 pts
bw9-114 ฿4,213.52 / 2,949 pts · sm11-71 ฿4,021.19 / 2,815 pts · sm10-204 ฿3,999.11 / 2,799 pts · bw1-113 ฿3,344.99 / 2,341 pts
swsh12.5gg-GG35 ฿2,389.47 / 1,673 pts · xy9-118 ฿1,704.10 / 1,193 pts · sm7-163 ฿1,328.96 / 930 pts · xy12-100 ฿1,154.64 / 808 pts
g1-11 ฿985.08 / 690 pts · xy6-35 ฿544.36 / 381 pts · swsh7-111 ฿543.68 / 381 pts · swsh7-186 ฿441.40 / 309 pts
xy5-146 ฿412.52 / 289 pts · swsh8-257 ฿403.00 / 282 pts · xy4-62 ฿352.37 / 247 pts · sma-SV1 ฿339.80 / 238 pts
xy1-46 ฿285.43 / 200 pts · sma-SV37 ฿259.61 / 182 pts · xy7-36 ฿258.93 / 181 pts · g1-37 ฿254.85 / 178 pts
xy3-4 ฿226.31 / 158 pts · sv08.5-060 ฿219.17 / 153 pts · swsh1-195 ฿205.24 / 144 pts · sv04.5-143 ฿195.38 / 137 pts
sm12-184 ฿169.90 / 119 pts · swsh12-190 ฿157.67 / 110 pts · sv08.5-006 ฿128.44 / 90 pts · swsh4.5sv-SV117 ฿125.39 / 88 pts
sv07-157 ฿124.03 / 87 pts · sv09-175 ฿119.95 / 84 pts · sv04.5-093 ฿118.59 / 83 pts · xy11-67 ฿115.53 / 81 pts
sv04.5-205 ฿111.11 / 78 pts · sm7-56 ฿94.80 / 66 pts · xy10-73 ฿93.11 / 65 pts · swsh10-176 ฿87.33 / 61 pts
swsh7-92 ฿81.89 / 57 pts · sv02-236 ฿79.85 / 56 pts · sv10-217 ฿78.83 / 55 pts · swsh11-130 ฿77.13 / 54 pts
swsh4.5sv-SV078 ฿77.13 / 54 pts · sv04.5-189 ฿75.44 / 53 pts · swsh3.5-22 ฿74.42 / 52 pts · sv10-220 ฿70.68 / 49 pts
me04-111 ฿62.52 / 44 pts · sv10-218 ฿60.82 / 43 pts · sv03.5-065 ฿55.39 / 39 pts · sv07-032 ฿50.63 / 35 pts
swsh5-163 ฿49.61 / 35 pts · me04-110 ฿47.57 / 33 pts · me02.5-253 ฿45.87 / 32 pts · swsh4.5sv-SV008 ฿44.17 / 31 pts
swsh6-80 ฿38.40 / 27 pts · sv02-015 ฿34.32 / 24 pts · swsh9-159 ฿31.60 / 22 pts · swsh10-094 ฿30.58 / 21 pts
swsh9-096 ฿29.56 / 21 pts · swsh9-057 ฿28.88 / 20 pts · swsh8-217 ฿27.18 / 19 pts · me04-073 ฿25.48 / 18 pts
me02.5-058 ฿23.45 / 16 pts · sv01-131 ฿22.77 / 16 pts · sv10-031 ฿22.43 / 16 pts · sv04-068 ฿21.07 / 15 pts
me03-055 ฿20.73 / 15 pts · sv08-159 ฿20.73 / 15 pts · sv10-023 ฿20.39 / 14 pts

---

## ข้อควรทำต่อ (Remaining Backlog)

1. ≥ ฿10k ที่บล็อก 18 แถว + A/B/thin rows ไม่เขียน — ไม่ทำในสถานะปัจจุบัน
2. **0 แถว** ≥ ฿1,000 ที่ฝั่งไม่-A/B-blocked เหลือ — Batch 47 ปิดครบทุกแถวจริงราคา 194 แถว · Batch 48 ปิดครบทุกแถว flat ฿2,500 (71 แถว) — เหลือเฉพาะ 4 แถว Four-Diamond A/B-prefix (A2b-035, A1-036, A4-112, B1-174) ตามกฎ A/B-exclude
3. ตรวจสอบราคา 30th-040/050/029/140 ก่อนถือว่า resolved
4. ยึด FX ฿33.98/USD และไม่ override flat ≥฿10k rows
5. **แถวที่ราคาใน DB = ฿2,500.00 (placeholder) — เขียนครั้งแรกใน Batch 48** (71 แถว = ราคาตลาดจริง) — ยังเหลือ 4 แถว Four-Diamond A/B-prefix (A2b-035, A1-036, A4-112, B1-174) ตามกฎ A/B-exclude — ตรวจราคาอีกครั้งก่อนเขียน

---
*Thai report อัปเดตจริง 5 ธ.ค. 2569 — Batch 29–48 (Batch 21–46 เดิม + 194 แถว Batch 47 + 71 แถว Batch 48) — แถวที่ไม่มีราคาตลาดจริงไม่ควรถือว่าเป็นมูลค่าตลาดที่แน่นอน*
