-- =====================================================================
-- Zoom Mini — กล่องสุ่มอัญมณีสำหรับผู้ที่มีพอยต์น้อย (low-budget mini jewel box)
--
-- กล่องเล็ก เปิด 10 พอยต์ต่อครั้ง สำหรับผู้เล่นที่พอยต์ไม่เยอะ · 15 ไอเทม · น้ำหนักรวม 373
-- EV ≈ 8.6 พอยต์ต่อการเปิด (RTP ≈ 86%) — ไอเทมทั่วไป-กลางคุ้มค่าแบบ gem-vault แต่ราถูกกว่ามาก
-- รูปชุดนี้สร้างขึ้นเอง (public/lootbox/zoom-mini.jpg ปก + public/lootbox/gems/{aurora,moonstone,star-ruby}.webp)
-- ส่วนอีก 12 ไอเทมใช้ภาพอัญมณีที่มีอยู่แล้วจาก public/games/gems/*.png
-- =====================================================================

insert into public.tcg_loot_boxes(slug, name, name_th, name_en, image_url, description, price_points, is_active, sort_order)
values (
  'zoom-mini', 'Zoom Mini', 'ซูมมินิ', 'Zoom Mini', '/lootbox/zoom-mini.jpg',
  'กล่องอัญมณีจิ๋ว ราคาเปิดแค่ 10 พอยต์ เปิดกี่ครั้งก็ได้ ไอเทมที่ได้แลกเป็นพอยต์เข้ากระเป๋าทันที — สำหรับผู้ที่มีพอยต์ไม่เยอะ',
  10, true, 2
)
on conflict (slug) do update set
  name = excluded.name,
  name_th = excluded.name_th,
  name_en = excluded.name_en,
  image_url = excluded.image_url,
  description = excluded.description,
  price_points = excluded.price_points,
  is_active = excluded.is_active,
  sort_order = excluded.sort_order;

insert into public.tcg_loot_items(box_id, name, image_url, rarity, weight, value_points, sort_order)
select b.id, v.name, v.img, v.rarity, v.weight, v.value, v.ord
  from public.tcg_loot_boxes b
  cross join (values
    ('เศษหินอ่อน', '/games/gems/shard.png',       'common',    58,  5,  0),
    ('ควอตซ์',    '/games/gems/quartz.png',       'common',    58,  6,  1),
    ('โกเมน',     '/games/gems/garnet.png',       'common',    58,  7,  2),
    ('อะความารีน', '/games/gems/aquamarine.png',  'common',    58,  8,  3),
    ('ซิทริน',    '/games/gems/citrine.png',      'common',    58,  9,  4),
    ('อเมทิสต์',  '/games/gems/amethyst.png',     'common',    58, 10,  5),
    ('โอปอล',     '/games/gems/opal.png',         'rare',       4, 12,  6),
    ('โทแพซ',     '/games/gems/topaz.png',        'rare',       4, 15,  7),
    ('ทับทิม',    '/games/gems/ruby.png',         'rare',       4, 17,  8),
    ('ไพลิน',     '/games/gems/sapphire.png',     'rare',       4, 20,  9),
    ('มรกต',      '/games/gems/emerald.png',      'epic',       2, 24, 10),
    ('อัญมณีสายรุ้ง', '/lootbox/gems/aurora.webp', 'epic',       2, 28, 11),
    ('เพชรจันทร์',   '/lootbox/gems/moonstone.webp', 'legendary', 2, 38, 12),
    ('เพชรวัยเงียบ',  '/lootbox/gems/star-ruby.webp', 'legendary', 2, 45, 13),
    ('ไดมอนด์มินิ',  '/games/gems/diamond.png',   'secret',     1, 70, 14)
  ) as v(name, img, rarity, weight, value, ord)
 where b.slug = 'zoom-mini'
   and not exists (
     select 1 from public.tcg_loot_items i where i.box_id = b.id and i.name = v.name
   );
