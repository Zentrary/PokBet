/**
 * Friendly, high-level instructions for every game.
 *
 * The cover page (/account/game-guide) lists the games as cover cards. Each card links to a
 * detailed per-game guide (/account/game-guide/[gameId]) with a full explanation:
 * what the game is, how a round works, what the outcome depends on, and useful tips.
 * Games remain the source of truth for live prices and rules — this is guidance only.
 */
export type GuideEntry = {
  id: string;
  title: string;
  href: string;
  chapter: "cards" | "points" | "collection" | "lottery";
  cover: { image: string; focus: string };
  summary: [string, string];
  /** step-by-step playing instructions — rendered as a numbered list */
  steps: [string, string][];
  note: [string, string];
  /** long-form explanation — one string per paragraph */
  details: [string, string][];
  /** practical tips */
  tips: [string, string][];
};

const COVERS = {
  upgrade: { image: "/games/upgrade.webp", focus: "center 45%" },
  tradeup: { image: "/games/tradeup.webp", focus: "center 52%" },
  casebreak: { image: "/games/casebreak.webp", focus: "center 50%" },
  crash: { image: "/games/crash.webp", focus: "center 55%" },
  mines: { image: "/games/mines.png", focus: "center 50%" },
  plinko: { image: "/games/plinko.jpg", focus: "center 50%" },
  limbo: { image: "/games/limbo.jpg", focus: "center 50%" },
  dice: { image: "/games/dice.jpg", focus: "center 50%" },
  wheel: { image: "/games/wheel.jpg", focus: "center 50%" },
  roulette: { image: "/games/roulette.jpg", focus: "center 50%" },
  sicbo: { image: "/games/sicbo.jpg", focus: "center 50%" },
  updown: { image: "/games/updown.jpg", focus: "center 50%" },
  pokdeng: { image: "/games/pokdeng.jpg", focus: "center 50%" },
  videopoker: { image: "/games/videopoker.jpg", focus: "center 50%" },
  bingo: { image: "/games/bingo.jpg", focus: "center 50%" },
  fishing: { image: "/games/fishing.jpg", focus: "center 50%" },
  keno: { image: "/games/keno.jpg", focus: "center 50%" },
  hilo: { image: "/games/hilo.jpg", focus: "center 50%" },
  tower: { image: "/games/tower.jpg", focus: "center 50%" },
  blackjack: { image: "/games/blackjack.jpg", focus: "center 50%" },
  coinflip: { image: "/games/coinflip.jpg", focus: "center 50%" },
  chicken: { image: "/games/chicken.jpg", focus: "center 50%" },
  baccarat: { image: "/games/baccarat.jpg", focus: "center 50%" },
  lootbox: { image: "/games/lootbox.jpg", focus: "center 50%" },
  fantan: { image: "/games/fantan-v2.jpg", focus: "center" },
  horseracing: { image: "/games/horseracing-v2.jpg", focus: "center" },
  lottery: { image: "/games/lottery.jpg", focus: "center 50%" },
} as const;

export const gameGuide: GuideEntry[] = [
  {
    id: "fantan", title: "Fan Tan · ฟานถัน", href: "/games/fantan", chapter: "points", cover: COVERS.fantan,
    summary: ["ทายเศษลูกปัดหลังนับออกทีละสี่", "Predict the remaining beads after removing groups of four."],
    steps: [["เลือกเศษ 1–4 และจำนวนเดิมพัน", "Choose a remainder from 1–4 and a stake"], ["ยืนยันเดิมพันและรอดูผล", "Place the bet and wait for the result"]],
    note: ["ผลสุ่มโดยระบบ เดิมพันอาจเสียทั้งหมด", "Results are random; you may lose your entire stake."],
    details: [["ระบบสุ่มลูกปัด 36–99 เม็ดอย่างสม่ำเสมอ แล้วนับออกทีละ 4 หากหารลงตัวผลคือ 4 มิฉะนั้นคือเศษ 1–3 แต่ละผลมีโอกาส 25%", "The system draws 36–99 beads uniformly and removes groups of four. A multiple of four yields 4; otherwise the remainder is 1–3. Each result has a 25% chance."], ["เมื่อทายถูก จ่ายรวมทุน 3.8 เท่า ปัดลงเป็นพอยต์เต็ม หากทายผิดเสียเดิมพัน RTP ทฤษฎี 95% ก่อนปัดเศษ", "A correct choice returns 3.8 times the stake, rounded down to whole points; a loss forfeits the stake. Theoretical RTP is 95% before rounding."]],
    tips: [["ตรวจยอดและเดิมพันก่อนยืนยัน", "Check your balance and stake before playing"]],
  },
  {
    id: "horseracing", title: "Simulated Horse Racing · แข่งม้าจำลอง", href: "/games/horseracing", chapter: "points", cover: COVERS.horseracing,
    summary: ["เลือกม้าที่จะเข้าเส้นชัยเป็นอันดับหนึ่ง", "Choose the horse that finishes first."],
    steps: [["เลือกม้าหนึ่งในหกตัวและจำนวนเดิมพัน", "Choose one of six horses and a stake"], ["ยืนยันเดิมพันและรอดูผล", "Place the bet and wait for the result"]],
    note: ["เป็นการแข่งขันจำลอง ผลสุ่มโดยระบบ ไม่ใช่การแข่งขันจริง และเดิมพันอาจเสียทั้งหมด", "This is a simulated race with a random system-generated result, not a real-world race. You may lose your stake."],
    details: [["ม้าทั้งหกตัวมีโอกาสชนะเท่ากันคือ 1 ใน 6 ระบบสุ่มลำดับก่อนแสดงภาพการแข่งขัน", "Each of the six horses has an equal 1 in 6 chance. The system draws the finishing order before the animation."], ["เมื่อทายถูก จ่ายรวมทุน 5.7 เท่า ปัดลงเป็นพอยต์เต็ม หากทายผิดเสียเดิมพัน RTP ทฤษฎี 95% ก่อนปัดเศษ", "A correct choice returns 5.7 times the stake, rounded down to whole points; a loss forfeits the stake. Theoretical RTP is 95% before rounding."]],
    tips: [["ตรวจยอดและเดิมพันก่อนยืนยัน", "Check your balance and stake before playing"]],
  },
  {
    id: "upgrade",
    title: "Card Upgrade",
    href: "/games/upgrade",
    chapter: "cards",
    cover: COVERS.upgrade,
    summary: ["ใช้การ์ดที่มีลุ้นอัปเกรดเพื่อรับการ์ดใบใหม่", "Risk a card you hold to try upgrading it into another."],
    steps: [
      ["เข้าหน้าเกม Card Upgrade", "Open the Card Upgrade page"],
      ["เลือกการ์ดต้นทางจากปลอกคอลเลกชันของคุณ", "Pick the source card from your collection"],
      ["เลือกการ์ดเป้าหมายและอ่านโอกาสในคู่มือ", "Pick a target card and review the odds in the guide"],
      ["ตรวจความเสี่ยงและยืนยันการเสี่ยง", "Review the risk and confirm the attempt"],
      ["อย่ากลับก่อนผลรอบเสร็จ", "Do not leave before the round resolves"],
    ],
    note: ["ถ้าสำเร็จจะได้การ์ดใหม่ ถ้าไม่สำเร็จการ์ดต้นทางอาจถูกใช้ไป", "A win awards a new card; a loss may consume the source card."],
    details: [
      ["Card Upgrade ดีไซน์ให้ผู้เล่นเสี่ยงการ์ดเดิมที่เป็นของตน แลกกับการ์ดที่มีศักยภาพสูงขึ้น ผลลัพธ์เป็นไปตามโอกาสที่ถูกกำหนดไว้สำหรับแต่ละระดับ", "Card Upgrade lets you risk a card you already own in exchange for a card of higher potential. The outcome follows the chance set for each tier."],
      ["คำถามสำคัญอยู่ที่การเลือกการ์ดต้นทางและระดับเป้าหมาย การ์ดที่ถูกใช้ไปจะไม่ถูกคืนกลับถ้าล้มเหลว ควรเลือกการ์ดราคาต่ำ หรือระดับเป้าหมายที่โอกาสเข้าเป้าดีกว่า", "The key is which source card and target tier you pick. The source card is not returned if you fail — start with low-value cards or tiers with better odds."],
      ["อ่านวิธีคำนวณโอกาสในคู่มือและตรวจการ์ดในคลังก่อนตัดสินใจ", "Review the odds calculation in this guide and your collection before deciding."],
    ],
    tips: [
      ["อ่านวิธีคำนวณโอกาสก่อนยืนยัน", "Review the odds calculation before confirming"],
      ["เริ่มจากการ์ดต่ำหรือระดับเป้าหมายที่ใกล้ที่สุด", "Start with low-value cards or the nearest target tier"],
      ["ห้ามเสี่ยงการ์ดสำคัญที่ใช้เก็บ — เผื่อไว้สำหรับเกมอื่นเผื่อไว้", "Never risk a card you want to keep for another game"],
    ],
  },
  {
    id: "tradeup",
    title: "Trade-Up",
    href: "/games/tradeup",
    chapter: "cards",
    cover: COVERS.tradeup,
    summary: ["รวมการ์ดหลายใบเพื่อเสี่ยงรับการ์ดใบใหม่", "Combine cards to risk a new one."],
    steps: [
      ["เข้าหน้าเกม Trade-Up", "Open the Trade-Up page"],
      ["เลือกการ์ดที่ต้องการใช้ในรอบนี้", "Select the cards to use in this round"],
      ["ตรวจรายการที่เลือกและผลลัพธ์ที่เป็นไปได้", "Review the selection and the possible outcomes"],
      ["ยืนยันและรอผลรอบ", "Confirm and wait for the result"],
    ],
    note: ["การ์ดที่ใช้ไปจะไม่ถูกคืน", "Used cards are not returned."],
    details: [
      ["Trade-Up ใช้การ์ดในคอลเลกชันเพื่อลุ้นผลลัพธ์ที่แตกต่าง ผลลัพธ์ขึ้นอยู่กับรายการการ์ดที่คุณเลือกและโอกาสที่กำหนดไว้", "Trade-Up lets you use cards from your collection to risk a different result. The outcome depends on your selection and the chance set for it."],
      ["การ์ดที่ใช้ไปจะไม่อยู่ในปลอกของคุณอีก — ตรวจสอบรายการก่อนยืนยันเสมอ", "Used cards leave your collection — always check your selection before confirming."],
    ],
    tips: [
      ["ตรวจรายการก่อนยืนยัน", "Review the selection before confirming"],
      ["ใช้การ์ดที่ไม่ใช่การ์ดเก็บไว้", "Use cards you no longer want to keep"],
      ["รักษาการ์ดราคาสูงของคุณไว้", "Protect your high-value cards"],
    ],
  },
  {
    id: "casebreak",
    title: "Case Break",
    href: "/games/casebreak",
    chapter: "cards",
    cover: COVERS.casebreak,
    summary: ["รวมการ์ดเป็นกองเพื่อแลกรับการ์ดหนึ่งใบ", "Combine cards into a case for one reward card."],
    steps: [
      ["เลือกการ์ดที่ต้องการใช้", "Select the cards to use"],
      ["ตรวจมูลค่ากองก่อนยืนยัน", "Review the case value before confirming"],
      ["ยืนยันทุบกองและรอผล", "Confirm the break and wait for the result"],
    ],
    note: ["การ์ดที่ใช้จะถูกนำออกจากคลังและไม่สามารถคืนได้", "Submitted cards are consumed and cannot be returned."],
    details: [
      ["ระบบเลือกการ์ดรางวัลหนึ่งใบโดยอิงมูลค่ากองหลังหักค่าธรรมเนียม การ์ดจริงที่ได้รับและมูลค่าอาจต่างจากค่าประมาณ", "The system chooses one reward card based on the case value after the fee. The actual card and its value can differ from the estimate."],
      ["โหมดเดโม่ใช้พอยต์จำลองและไม่เพิ่มการ์ดเข้าคลังจริง", "Demo uses simulated points and does not add a card to your vault."],
    ],
    tips: [
      ["ตรวจการ์ดที่เลือกก่อนยืนยัน", "Review selected cards before confirming"],
      ["อย่าใช้การ์ดที่ต้องการเก็บ", "Do not use cards you want to keep"],
    ],
  },
  {
    id: "crash",
    title: "Crash",
    href: "/games/crash",
    chapter: "points",
    cover: COVERS.crash,
    summary: ["ถอนเดิมพันก่อนกราฟจบรอบ", "Cash out before the round ends."],
    steps: [
      ["วางเดิมพันก่อนเริ่มรอบ", "Place a stake before the round starts"],
      ["สังเกตตัวคูณที่เพิ่มขึ้นต่อเนื่อง", "Watch the multiplier climb"],
      ["กดถอนเมื่อตัวคูณถึงระดับที่ต้องการ", "Cash out at your target multiplier"],
      ["รอดูผล — ถ้ารอบจบก่อนถอน เดิมพันเสีย", "Wait for the outcome — if the round ends before you cash out, the stake is lost"],
    ],
    note: ["ถ้ารอบจบก่อนถอน เดิมพันรอบนั้นเสีย", "If the round ends before you cash out, that stake is lost."],
    details: [
      ["Crash เป็นเกมเดิมพันบนตัวคูณ — กราฟเพิ่มขึ้นต่อเนื่อง คุณสามารถถอนได้ก่อนที่รอบจะจบ", "Crash is a multiplier-stake game — the graph climbs and you can cash out before the round ends."],
      ["ถอนเร็วเพื่อความปลอดภัยหรือถอนช้าเพื่อความเสี่ยงสูงขึ้น — ตัวคูณที่ถอนกำหนดผลตอบแทน", "Cash out early for safety or late for a bigger risk — the multiplier at cash-out determines the return."],
      ["ไม่มีวิธีทำนายรอบจบ ควรตั้งเป้าก่อนเริ่มและยึดกับเป้าที่ตั้งไว้เสมอ", "There is no way to predict when a round ends — set a target beforehand and stick to it."],
    ],
    tips: [
      ["กำหนดเป้าตัวคูณก่อนเริ่มรอบ", "Set a target multiplier before the round"],
      ["ไม่ตั้งเป้าสูงเกินความเสี่ยงที่คุณรับได้", "Do not set a target beyond your risk appetite"],
      ["ในรอบแรกลองเดิมพันเล็กๆ", "Start with small stakes in your first rounds"],
    ],
  },
  {
    id: "mines",
    title: "Mines",
    href: "/games/mines",
    chapter: "points",
    cover: COVERS.mines,
    summary: ["เปิดช่องปลอดภัยและถอนก่อนเจอระเบิด", "Reveal safe tiles and cash out before a mine."],
    steps: [
      ["เลือกจำนวนระเบิด", "Choose the mine count"],
      ["วางเดิมพัน", "Place the stake"],
      ["เปิดช่องทีละช่อง — ทุกช่องปลอดภัยเพิ่มตัวคูณ", "Reveal tiles one by one — every safe tile raises the multiplier"],
      ["ถอนก่อนเจอระเบิด", "Cash out before a mine"],
      ["ถ้าเจอระเบิด เดิมพันเสียรอบนี้", "If you hit a mine, the stake is lost for the round"],
    ],
    note: ["เจอระเบิดหมายถึงเดิมพันทั้งหมดเสีย", "Hitting a mine loses the whole stake."],
    details: [
      ["Mines ดีไซน์ให้ผู้เล่นเลือกจำนวนระเบิด วางเดิมพัน เปิดช่องทีละช่อง ทุกช่องปลอดภัยเพิ่มตัวคูณ", "Mines lets you choose the mine count, stake, and reveal tiles one by one — every safe tile raises the multiplier."],
      ["ถอนได้เสมอหลังช่องปลอดภัย — แต่ไม่รู้ว่าช่องต่อไปคือระเบิดหรือปลอดภัย", "You can cash out after any safe tile — but you never know whether the next is a mine."],
      ["ช่องเปิดมากขึ้น = ช่องปลอดภัยเท่าที่คุณรู้มีโอกาสสมบูรณ์ลดลง — ผู้เล่นระดับเริ่มต้นมักไต่ทีละขั้น", "The more you reveal, the fewer safe tiles remain — beginners usually take one step at a time."],
    ],
    tips: [
      ["เริ่มจากระเบิดไม่เกิน 3–5", "Start with at most 3–5 mines"],
      ["ตั้งเป้าถอนก่อนเริ่ม", "Set a cash-out target before you start"],
      ["ไม่ขยับเดิมพันระหว่างรอบ", "Never change the stake mid-round"],
    ],
  },
  {
    id: "plinko",
    title: "Plinko",
    href: "/games/plinko",
    chapter: "points",
    cover: COVERS.plinko,
    summary: ["ปล่อยลูกบอลผ่านหมุดเพื่อลุ้นช่องรางวัล", "Drop a ball through pegs toward a payout slot."],
    steps: [
      ["กำหนดเดิมพันและความเสี่ยง", "Set the stake and risk level"],
      ["ปล่อยลูกบอล", "Drop the ball"],
      ["รอให้บอลตกช่องรางวัล", "Wait for the ball to land"],
      ["รับผลตามช่องที่บอลข้าม", "Receive the reward according to the landing slot"],
    ],
    note: ["ช่องปลายทางกำหนดผลตอบแทน", "The landing slot determines the return."],
    details: [
      ["Plinko เป็นเกมปล่อยลูกบอลผ่านหมุดหลายชั้น — ตำแหน่งที่บอลตกกำหนดผลตอบแทนที่คุณได้รับ", "Plinko is a ball-drops-through-pegs game — where the ball lands determines the reward you get."],
      ["ความเสี่ยงที่เลือกกำหนดรูปแบบช่องที่บอลข้าม — ตั้งความเสี่ยงให้สอดคล้องกับงบของคุณ", "The risk level you choose shapes the payout layout — set it to match your budget."],
    ],
    tips: [
      ["ตรวจช่องที่บอลมีโอกาสตก — ไม่ใช่ทุกช่องเท่ากัน", "Check the slots the ball can actually land in"],
      ["ไม่ตั้งเป้าก่อนตกลง — ปล่อยตามโอกาส", "Do not fix a target before the ball drops"],
    ],
  },
  {
    id: "limbo",
    title: "Limbo",
    href: "/games/limbo",
    chapter: "points",
    cover: COVERS.limbo,
    summary: ["ตั้งตัวคูณเป้าหมายแล้วลุ้นผลรอบเดียว", "Choose a target multiplier and resolve one round."],
    steps: [
      ["วางเดิมพัน", "Place the stake"],
      ["ตั้งตัวคูณเป้าหมาย", "Set a target multiplier"],
      ["เริ่มรอบและรอให้ระบบตัดสิน", "Start the round and wait for the outcome"],
      ["ถ้าระบบตัดสินสูงกว่าเป้า — คุณชนะ / ถ้าไม่สำเร็จ — เดิมพันเสีย", "If the system exceeds your target you win — otherwise the stake is lost"],
    ],
    note: ["ตัวคูณเป้าหมายสูงขึ้นหมายถึงโอกาสเข้าเป้าลดลง", "Higher targets are harder to hit."],
    details: [
      ["Limbo ดีไซน์ให้ผู้เล่นเลือกตัวคูณเป้าหมาย — ระบบสุ่มตัวคูณให้อยู่ในช่วงที่กำหนด", "Limbo lets you choose a target multiplier — the system draws a multiplier in the set range."],
      ["การตั้งตัวคูณเป้าหมายสูงหมายถึงโอกาสเข้าเป้าต่ำ — ตรวจโอกาสที่แสดงก่อนเริ่ม", "A higher target means a lower chance of hitting — check the displayed odds before playing."],
    ],
    tips: [
      ["ตั้งเป้าให้สอดคล้องกับความเสี่ยงที่ใจจะรับ", "Set targets in line with your risk appetite"],
      ["ไม่ตั้งเป้าสูงเกินความต้องการ", "Do not set a target beyond what you want"],
    ],
  },
  {
    id: "dice",
    title: "Dice",
    href: "/games/dice",
    chapter: "points",
    cover: COVERS.dice,
    summary: ["ทายว่าผลลูกเต๋าจะอยู่เหนือหรือต่ำกว่าเส้นที่เลือก", "Predict whether the roll lands above or below your line."],
    steps: [
      ["กำหนดเส้นเป้าหมาย (เช่น 50% หรือจุดที่คุณเลือก)", "Choose a line or target point"],
      ["วางเดิมพัน", "Place the stake"],
      ["ทอยลูกเต๋า", "Roll the dice"],
      ["ถ้าผลอยู่เหนือ/ต่ำในพื้นที่ที่เลือก — คุณชนะ", "If the roll lands in the chosen area — you win"],
    ],
    note: ["ตรวจโอกาสและผลตอบแทนที่แสดงก่อนเริ่ม", "Review the displayed chance and return before playing."],
    details: [
      ["Dice ดีไซน์ให้ผู้เล่นเลือกเส้นหรือจุดเป้าที่ต้องการ — ผลสุ่มตามระยะของเส้น", "Dice lets you choose a line or target — the outcome is random over that distance."],
      ["โอกาสขึ้นกับระยะเส้น — ตรวจโอกาสที่แสดงในหน้าจอเสมอก่อนเริ่ม", "Chance depends on the line distance — always check the displayed chance."],
    ],
    tips: [
      ["เลือกเส้นที่เข้าใจ", "Choose a line you understand"],
      ["เริ่มจากเดิมพันเล็กๆ", "Start with small stakes"],
      ["ไม่เร่งเดิมพันหลังผลลัพธ์", "Do not raise the stake after the result"],
    ],
  },
  {
    id: "wheel",
    title: "Wheel",
    href: "/games/wheel",
    chapter: "points",
    cover: COVERS.wheel,
    summary: ["เลือกความเสี่ยงและหมุนวงล้อ", "Choose a risk level and spin the wheel."],
    steps: [
      ["วางเดิมพัน", "Place the stake"],
      ["เลือกสี แดง ดำ หรือเขียว", "Choose red, black, or green"],
      ["หมุนวงล้อและรอผล", "Spin and wait for the outcome"],
      ["ช่องที่วงล้อหยุดกำหนดผลรอบ", "The segment where the wheel stops determines the result"],
    ],
    note: ["ช่องที่วงล้อหยุดกำหนดผลรอบ", "The segment where the wheel stops determines the round."],
    details: [
      ["Wheel ดีไซน์ให้ผู้เล่นหมุนวงล้อเพื่อลุ้นผลรางวัล", "Wheel lets you spin the wheel for a reward."],
      ["วงล้อมี 15 ช่อง: แดง 7 ดำ 7 และเขียว 1 ช่อง แดงหรือดำคืนรวมทุน 2 เท่า เขียวคืนรวมทุน 14 เท่า โอกาสเท่ากับ 7/15, 7/15 และ 1/15 ตามลำดับ", "The wheel has 15 segments: 7 red, 7 black and 1 green. Total return is 2× for red or black and 14× for green; the respective chances are 7/15, 7/15 and 1/15."],
    ],
    tips: [
      ["ตรวจค่าตอบแทนของแต่ละระดับก่อนหมุน", "Review the payout of each level before spinning"],
      ["ไม่ขยับเดิมพันระหว่างรอบ", "Do not change the stake mid-round"],
    ],
  },
  {
    id: "roulette",
    title: "Roulette",
    href: "/games/roulette",
    chapter: "points",
    cover: COVERS.roulette,
    summary: ["วางชิปบนหมายเลขหรือกลุ่มเดิมพัน แล้วรอวงล้อ", "Place chips on numbers or bet groups, then spin."],
    steps: [
      ["เลือกมูลค่าชิป", "Choose a chip value"],
      ["วางบนหมายเลขหรือกลุ่มเดิมพันบนกระดาน", "Place chips on the board"],
      ["กดหมุนและรอผลลัพธ์", "Spin and wait for the outcome"],
      ["ถ้า Keep bets อยู่ เดิมพันจะค้างสำหรับรอบถัดไป", "If Keep bets is on, the bets carry to the next round"],
    ],
    note: ["เลือก Keep bets หากต้องการใช้กระดานเดิมในรอบถัดไป", "Enable Keep bets to reuse the board next round."],
    details: [
      ["Roulette ดีไซน์ให้ผู้เล่นวางชิปบนหมายเลขหรือกลุ่มเดิมพัน — รอวงล้อ", "Roulette lets you place chips on numbers or bet groups — and wait for the wheel."],
      ["ผลลัพธ์สุ่มตามวงล้อ — ประเภทเดิมพันที่เลือกกำหนดโอกาสรับ — ตรวจรายละเอียดก่อน", "Outcomes are random per the wheel — the type of bet you place sets the chance of hitting — check the details before."],
      ["รับความเสี่ยงตามจำนวนชิปที่วาง — เริ่มด้วยจำนวนต่ำ", "Manage the risk by the number of chips you place — start low."],
    ],
    tips: [
      ["ตั้งเดิมพันต่ำ ๆ ก่อน", "Start with low stakes"],
      ["ใช้ Keep bets สำหรับเดิมพันระหว่างรอบ", "Use Keep bets for wagers between rounds"],
    ],
  },
  {
    id: "sicbo",
    title: "Sic Bo",
    href: "/games/sicbo",
    chapter: "points",
    cover: COVERS.sicbo,
    summary: ["เดิมพันผลรวม รูปแบบ หรือแต้มของลูกเต๋าสามลูก", "Bet on totals, combinations, or faces of three dice."],
    steps: [
      ["เลือกมูลค่าชิป", "Choose a chip value"],
      ["วางเดิมพันบนกระดาน Sic Bo", "Place bets on the Sic Bo board"],
      ["ทอยลูกเต๋าสามลูก", "Roll the three dice"],
      ["รอระบบตรวจรายการและรับผล", "Wait for the system to check the bets and pay"],
    ],
    note: ["เลือก Keep bets เพื่อคงรายการเดิมพันหลังจบรอบ", "Enable Keep bets to retain wagers after a round."],
    details: [
      ["Sic Bo ใช้ลูกเต๋าสามลูก — ผู้เล่นวางเดิมพันตามรูปแบบต่าง ๆ", "Sic Bo uses three dice — players place bets on different patterns."],
      ["รูปแบบเดิมพันมีหลายประเภท (ผลรวม, สมุด, Small, Big) แล้วแต่โอกาส — ตรวจโอกาสก่อนวางเดิมพัน", "Bet patterns cover totals, combinations, and small/big — check the chances before placing."],
    ],
    tips: [
      ["เริ่มด้วยรูปแบบเดิมพันที่ง่าย", "Start with simple bet patterns"],
      ["เลือก 1–2 จุดเดิมพัน", "Place 1–2 bets, not more"],
      ["ไม่ใช้ Keep bets โดยไม่ได้คิด", "Do not enable Keep bets without thinking"],
    ],
  },
  {
    id: "updown",
    title: "7 Up–7 Down",
    href: "/games/updown",
    chapter: "points",
    cover: COVERS.updown,
    summary: ["ทายว่าผลรวมลูกเต๋าสองลูกจะต่ำกว่า เจ็ด หรือสูงกว่า", "Predict whether two dice total below, exactly, or above seven."],
    steps: [
      ["วางเดิมพันบนผลที่ต้องการ (ต่ำกว่า / เท่ากับ / สูงกว่า 7)", "Place a bet on the outcome: below / exactly / above 7"],
      ["ทอยลูกเต๋าสองลูก", "Roll the two dice"],
      ["รอบจบ — ผลสุ่มตามผลรวม", "The round ends — the outcome is random based on the total"],
    ],
    note: ["เลือก Keep bets หากต้องการคงเดิมพันเดิม", "Enable Keep bets to retain the same wagers."],
    details: [
      ["7 Up–7 Down ดีไซน์ให้ผู้เล่นเลือกผลที่คาด แล้วทอยลูกเต๋าสองลูก", "7 Up–7 Down lets you pick the outcome you expect, then roll two dice."],
      ["โอกาสแต่ละผลไม่เท่ากัน — ค่า 'เท่ากับ 7' มีโอกาสต่างกัน — ตรวจโอกาสที่แสดงก่อน", "Outcomes are not equally likely — the 'exactly 7' slot has its own chance — check the displayed chance."],
    ],
    tips: [
      ["เลือกผลที่เข้าใจโอกาส", "Choose the outcome whose chance you understand"],
      ["ไม่ตั้งเป้าสูงเกินความเสี่ยง", "Do not set the target beyond your risk appetite"],
    ],
  },
  {
    id: "pokdeng",
    title: "Pok Deng",
    href: "/games/pokdeng",
    chapter: "points",
    cover: COVERS.pokdeng,
    summary: ["เทียบแต้มไพ่กับดีลเลอร์และเลือกจั่วหรือหยุด", "Compare your hand with the dealer and draw or stand."],
    steps: [
      ["ตั้งเดิมพัน", "Set the stake"],
      ["รับไพ่สองใบ", "Receive two cards"],
      ["เลือกจั่วเพิ่ม (Draw) หรือหยุด (Stand)", "Choose to draw (Draw) or stand (Stand)"],
      ["ดีลเลอร์จั่วตามกฎ — สรุปผล", "The dealer draws per the rules — the result is settled"],
    ],
    note: ["แต้มสูงสุดคือ 9 — ดูหน้าเกมสำหรับลำดับไพ่พิเศษ", "Nine is the highest total — see the game page for special hands."],
    details: [
      ["Pok Deng ดีไซน์ให้ผู้เล่นเทียบแต้มกับดีลเลอร์ และเลือกจั่วไพ่เพิ่มหรือหยุด", "Pok Deng lets you compare your hand with the dealer and draw or stand."],
      ["แต้มใช้เลขหลักหน่วยของผลรวมไพ่ เช่น 7 + 8 เท่ากับ 5 แต้ม แล้วนำไปเทียบกับดีลเลอร์", "The hand total is the last digit of the sum: for example 7 + 8 gives 5. Compare it with the dealer."],
      ["ผู้เล่นชนะเมื่อแต้มสูงกว่าดีลเลอร์ เสมอเมื่อแต้มเท่ากัน รูปแบบไพ่พิเศษมีผลต่อตัวคูณเมื่อชนะตามการตั้งค่า", "A higher total wins; equal totals tie. Special hands affect the winning multiplier according to the configured rules."],
    ],
    tips: [
      ["พิจารณาแต้มและความเสี่ยงก่อนจั่ว", "Consider your total and the risk before drawing"],
      ["แต้มใช้หลักหน่วย ไม่ใช่กฎแต้มเกิน", "Totals use the last digit, not a bust rule"],
      ["ตรวจอัตราจ่ายปัจจุบันก่อนเล่น", "Check current payout rates before playing"],
    ],
  },
  {
    id: "videopoker",
    title: "Video Poker",
    href: "/games/videopoker",
    chapter: "points",
    cover: COVERS.videopoker,
    summary: ["เลือกเก็บไพ่บางใบแล้วจั่วแทนใบที่เหลือ", "Hold selected cards and draw replacements."],
    steps: [
      ["วางเดิมพัน", "Place the stake"],
      ["รับไพ่ห้าใบ", "Receive five cards"],
      ["แตะไพ่ที่ต้องการเก็บ", "Tap the cards you want to hold"],
      ["จั่วแทนใบที่เหลือ", "Draw replacements for the rest"],
      ["รอบจบ — ตรวจการจ่ายตามตาราง", "The round ends — check the paytable"],
    ],
    note: ["ตรวจตารางจ่ายก่อนเล่นเพื่อดูมือที่ได้รับรางวัล", "Review the paytable to see which hands pay."],
    details: [
      ["Video Poker ดีไซน์ให้ผู้เล่นเลือกเก็บไพ่ที่ชนะและจั่วแทนใบที่ไม่ใช่", "Video Poker lets you hold the cards that win and draw replacements."],
      ["ผลพิสูจน์โดยการจ่ายตามมือที่เลือก — ตรวจตารางจ่ายก่อนเริ่ม", "Winnings follow the hand you select — check the paytable before playing."],
    ],
    tips: [
      ["ตรวจตารางก่อนเล่น", "Check the paytable before playing"],
      ["ไม่ปรับตั้งระหว่างรอบ", "Never adjust the hold mid-round"],
      ["เลือกเก็บอย่างมีเหตุผลตามมือที่มองหา", "Hold for the hand you want"],
    ],
  },
  {
    id: "bingo",
    title: "Bingo",
    href: "/games/bingo",
    chapter: "points",
    cover: COVERS.bingo,
    summary: ["เล่นการ์ดบิงโกและรอหมายเลขที่ประกาศ", "Play a bingo card as numbers are drawn."],
    steps: [
      ["เลือกจำนวนการ์ดและเดิมพัน", "Choose the card count and stake"],
      ["เริ่มรอบ", "Start the round"],
      ["รอหมายเลขถูกประกาศทีละหมายเลข", "Wait for numbers to be called one at a time"],
      ["รอระบบตรวจเส้นที่เข้าเงื่อนไข — ชนะตามเงื่อนไข", "Wait for the system to check the qualifying lines"],
    ],
    note: ["หมายเลขจะเปิดทีละหมายเลข", "Numbers reveal one at a time."],
    details: [
      ["Bingo ดีไซน์ให้ผู้เล่นวางการ์ดแล้วรอให้ระบบเลือกหมายเลขและตรวจเส้น", "Bingo lets you place cards and wait for the system to call numbers and check lines."],
      ["คุมความเสี่ยงด้วยจำนวนการ์ด — เพิ่มการ์ดเพื่อเพิ่มเส้นชนะ ลดโอกาสเสีย แต่เพิ่มต้นทุนเดิมพัน", "Manage risk with the card count — more cards means more winning lines but also more stake."],
    ],
    tips: [
      ["เลือกจำนวนการ์ดที่สอดคล้องกับงบ", "Choose a card count that fits your budget"],
      ["ไม่เปลี่ยนการ์ดระหว่างรอบ", "Do not change cards mid-round"],
      ["ตรวจค่าของแต่ละการ์ดก่อนเริ่ม", "Check the stake for each card before starting"],
    ],
  },
  {
    id: "fishing",
    title: "Fish Hunter",
    href: "/games/fishing",
    chapter: "points",
    cover: COVERS.fishing,
    summary: ["เลือกปลาเป็นเป้าแล้วยิงเพื่อลุ้นจับ", "Choose a fish target and fire for a chance to catch it."],
    steps: [
      ["ตั้งเดิมพันต่อการยิง", "Set the stake per shot"],
      ["แตะปลาเป้าหมาย", "Tap the target fish"],
      ["รอผลจับ — เก็บแจกตามโอกาส", "Wait for the catch — the payout follows the odds"],
    ],
    note: ["ผลจับเป็นไปตามโอกาสของปลาแต่ละชนิดที่แสดง", "Catch results follow the displayed odds for each species."],
    details: [
      ["Fish Hunter ดีไซน์ให้ผู้เล่นวางเดิมพันต่อการยิงแล้วเลือกปลาเป้าหมาย", "Fish Hunter lets you stake per shot and pick a fish target."],
      ["ผลของแต่ละชนิดแสดงแผนภูมิโอกาสไว้หน้าเกม — เลือกปลาตามโอกาสที่รับได้", "The catch odds for each species are shown on the page — pick the fish whose odds you accept."],
    ],
    tips: [
      ["ดูโอกาสของแต่ละชนิดก่อนยิง", "Check the chance of each species before firing"],
      ["ตั้งเดิมพันเล็ก ๆ — ไม่เร่ง", "Stake small and do not rush"],
    ],
  },
  {
    id: "keno",
    title: "Keno",
    href: "/games/keno",
    chapter: "points",
    cover: COVERS.keno,
    summary: ["เลือกหมายเลขและลุ้นให้ตรงกับหมายเลขที่สุ่ม", "Pick numbers and match the draw."],
    steps: [
      ["เลือกหมายเลข (1–10)", "Choose numbers (1–10)"],
      ["กำหนดเดิมพัน", "Set the stake"],
      ["เริ่มจับหมายเลข", "Start the draw"],
      ["รอคำนวณผลตามจำนวนที่ตรง", "Wait for the result — it pays per matches"],
    ],
    note: ["จำนวนที่ตรงและตารางจ่ายกำหนดผลตอบแทน", "Matches and the paytable determine the return."],
    details: [
      ["Keno ดีไซน์ให้ผู้เล่นเลือกหมายเลข แล้วระบบสุ่มหมายเลข — คืนตามจำนวนที่ตรง", "Keno lets you pick numbers and the system draws — it pays per matches."],
      ["หมายเลขเพิ่ม = ต้นทุนเพิ่ม — ตารางจ่ายกำหนดผลตอบแทนตามจำนวนที่ตรง", "More numbers = higher stake — the paytable sets the payout per matches."],
    ],
    tips: [
      ["เริ่มด้วยหมายเลขต่ำ ๆ", "Start with a low number of picks"],
      ["ตรวจตารางก่อนเริ่ม", "Check the paytable before starting"],
      ["ไม่ขยับหมายเลขระหว่างรอบ", "Do not change picks mid-round"],
    ],
  },
  {
    id: "hilo",
    title: "Hi-Lo",
    href: "/games/hilo",
    chapter: "points",
    cover: COVERS.hilo,
    summary: ["ทายว่าไพ่ใบถัดไปสูงหรือต่ำกว่า", "Predict whether the next card is higher or lower."],
    steps: [
      ["เริ่มรอบ — ดูไพ่แรก", "Start a round — see the first card"],
      ["เลือก High หรือ Low ก่อนเปิดไพ่ถัดไป", "Choose High or Low before the next card"],
      ["ถ้าตอบถูก ทำต่อ / ถอน — ตัวคูณเพิ่มขึ้น", "If correct, continue — the multiplier rises"],
      ["ถ้าผิด รอบจบและเดิมพันเสีย", "If wrong, the round ends and the stake is lost"],
    ],
    note: ["ทำต่อเพื่อเพิ่มตัวคูณ หรือถอนเพื่อรับยอดปัจจุบัน", "Continue to build the multiplier or cash out the current amount."],
    details: [
      ["Hi-Lo ดีไซน์ให้ผู้เล่นทายว่าไพ่ใบถัดไปสูงหรือต่ำกว่า และทำต่อหรือถอน", "Hi-Lo lets you predict whether the next card is higher or lower, then continue or cash out."],
      ["ทำต่อเพื่อเพิ่มตัวคูณ — ถ้ามั่นใจต่ำ ให้ถอนก่อน — ทุกครั้งที่ทำผิด รอบจบและเดิมพันเสีย", "Continue to raise the multiplier — but if you are unsure, cash out first — a wrong guess ends the round."],
    ],
    tips: [
      ["ตั้งเป้าถอนก่อนเริ่ม", "Set a cash-out target before starting"],
      ["ไม่ขยับหลังเริ่มรอบ", "Do not change your mind mid-round"],
    ],
  },
  {
    id: "tower",
    title: "Tower",
    href: "/games/tower",
    chapter: "points",
    cover: COVERS.tower,
    summary: ["เลือกช่องปลอดภัยเพื่อไต่ระดับ แล้วถอนเมื่อพร้อม", "Pick safe tiles to climb, then cash out when ready."],
    steps: [
      ["เลือกความยากและเดิมพัน", "Choose difficulty and stake"],
      ["เปิดช่องทีละชั้น", "Reveal one tile per level"],
      ["ทุกชั้นที่ปลอดภัย = เพิ่มตัวคูณ", "Every safe level raises the multiplier"],
      ["ถอนเมื่อพร้อม — ถ้าเจอช่องพลาด เสียเดิมพัน", "Cash out when ready — a wrong tile ends the round"],
    ],
    note: ["ถอนก่อนเลือกช่องพลาด — เก็บผลในรอบ", "Cash out before a wrong tile — secure the round."],
    details: [
      ["Tower ดีไซน์ให้ผู้เล่นไต่ระดับทีละชั้น", "Tower lets you climb level by level."],
      ["เปิดช่องปลอดภัยทีละช่อง เพิ่มตัวคูณ — ถอนได้ก่อนช่องถัดไป", "Reveal safe tiles one at a time — the multiplier rises — cash out before the next."],
    ],
    tips: [
      ["เลือกความยากที่สอดคล้องกับงบ", "Choose difficulty in line with your budget"],
      ["ตั้งเป้าถอน", "Set a cash-out target"],
    ],
  },
  {
    id: "blackjack",
    title: "Blackjack",
    href: "/games/blackjack",
    chapter: "points",
    cover: COVERS.blackjack,
    summary: ["ทำแต้มให้ใกล้ 21 กว่าดีลเลอร์โดยไม่เกิน", "Get closer to 21 than the dealer without going over."],
    steps: [
      ["วางเดิมพัน", "Place the bet"],
      ["รับไพ่สองใบ", "Receive two cards"],
      ["เลือกจั่ว (Hit) หรือหยุด (Stand)", "Choose hit (Hit) or stand (Stand)"],
      ["ดีลเลอร์จั่วตามกฎ — พิสูจน์แต้ม", "The dealer draws per the rules — hands are compared"],
    ],
    note: ["ไพ่หน้ามีค่า 10 และเอซมีค่าได้ 1 หรือ 11", "Face cards count as 10; an ace can count as 1 or 11."],
    details: [
      ["Blackjack ดีไซน์ให้ผู้เล่นจั่วให้ใกล้ 21 โดยไม่เกิน", "Blackjack lets you get close to 21 without going over."],
      ["เจ้ามือจั่วจนถึง 17 แต้ม ชนะปกติคืนรวมทุน 2 เท่า แบล็คแจ็คคืนรวมทุน 2.5 เท่า ปัดลงเป็นพอยต์เต็ม เสมอคืนทุน", "The dealer draws to 17. A normal win returns 2× stake, blackjack returns 2.5× rounded down to whole points, and a push returns the stake."],
    ],
    tips: [
      ["ไม่จั่วเกิน 21", "Never draw past 21"],
      ["ตั้งเดิมพันต่ำ ๆ", "Stake small"],
      ["ตรวจกฎก่อนเริ่ม", "Check the rules before starting"],
    ],
  },
  {
    id: "coinflip",
    title: "Coin Flip",
    href: "/games/coinflip",
    chapter: "points",
    cover: COVERS.coinflip,
    summary: ["เลือกด้านของเหรียญก่อนโยน", "Pick a side before the coin flips."],
    steps: [
      ["กำหนดเดิมพัน", "Set the stake"],
      ["เลือกหัวหรือก้อย", "Pick heads or tails"],
      ["เริ่มรอบ — ระบบโยนเหรียญ", "Start the round — the system flips the coin"],
      ["ผลของเหรียญกำหนดชนะ/เสีย", "The coin outcome determines the result"],
    ],
    note: ["ผลของเหรียญกำหนดว่าชนะหรือเสียเดิมพัน", "The coin result determines the outcome."],
    details: [
      ["Coin Flip ดีไซน์ให้ผู้เล่นเลือกด้านของเหรียญ — โอกาสเท่ากันสำหรับหัวและก้อย", "Coin Flip lets you pick a side — heads and tails are equally likely."],
      ["ผลไม่มีวิธีทำนาย — มองผลจริงที่ระบบโยน", "There is no way to predict the result — watch the real flip."],
    ],
    tips: [
      ["จับตาผลจริง", "Watch the real result"],
      ["ไม่พยายามคาดในลำดับ", "Do not try to guess the sequence"],
      ["เริ่มด้วยเดิมพันเล็ก", "Start with a small stake"],
    ],
  },
  {
    id: "chicken",
    title: "Chicken",
    href: "/games/chicken",
    chapter: "points",
    cover: COVERS.chicken,
    summary: ["พาไก่เดินผ่านทางเสี่ยงและถอนก่อนพลาด", "Guide the chicken along a risky path and cash out in time."],
    steps: [
      ["เริ่มด้วยเดิมพัน", "Start with a stake"],
      ["เลือกเดินทีละก้าว", "Choose each step"],
      ["ทุกก้าวที่ปลอดภัย = เพิ่มตัวคูณ", "Every safe step raises the multiplier"],
      ["ถอนเมื่อพร้อม — ถ้าผิด เดิมพันเสีย", "Cash out when ready — a wrong step ends the round"],
    ],
    note: ["ทุกก้าวเพิ่มผลตอบแทนที่อาจได้ แต่เสี่ยงจบรอบ", "Each step can increase the return but risks ending the round."],
    details: [
      ["Chicken ดีไซน์ให้ผู้เล่นนำไก่ไปทางเสี่ยงและถอนก่อนพลาด", "Chicken lets you guide the chicken along a risky path and cash out before a mistake."],
      ["แต่ละก้าวเพิ่มตัวคูณ — แต่เสี่ยงให้เสร็จรอบ", "Each step raises the multiplier — but risks ending the round."],
    ],
    tips: [
      ["ตั้งเป้าถอน", "Set a cash-out target"],
      ["ไม่ขยับเดิมพันระหว่างรอบ", "Do not change the stake mid-round"],
    ],
  },
  {
    id: "baccarat",
    title: "Baccarat",
    href: "/games/baccarat",
    chapter: "points",
    cover: COVERS.baccarat,
    summary: ["เดิมพันฝั่งผู้เล่น เจ้ามือ หรือเสมอ", "Bet on Player, Banker, or Tie."],
    steps: [
      ["เลือกฝั่งและจำนวนเดิมพัน", "Choose a side and stake"],
      ["เริ่มแจกไพ่", "Begin the deal"],
      ["รอผลและรับการจ่ายตามฝั่งที่เลือก", "Wait for the outcome — the selected side pays"],
    ],
    note: ["แต้มไพ่รวมใช้หลักหน่วย — ดูกติกาหน้าเกมสำหรับการจั่ว", "Hand totals use the last digit — the game page explains the draw rules."],
    details: [
      ["Baccarat ดีไซน์ให้ผู้เล่นเลือกฝั่ง (Player, Banker, Tie)", "Baccarat lets you choose Player, Banker, or Tie."],
      ["แต้มไพ่รวมใช้หลักหน่วย — ดูหน้าเกมสำหรับกฎดึงไพ่", "Hand totals use the last digit — the game page explains the draw rules."],
      ["เมื่อชนะ ผู้เล่นคืนรวมทุน 2 เท่า เจ้ามือคืนทุนบวกกำไร 95% ปัดลง และเสมอคืนรวมทุน 9 เท่า หากผลเสมอและแทงผู้เล่นหรือเจ้ามือจะคืนทุน", "On a win, Player returns 2× stake, Banker returns stake plus 95% profit rounded down, and Tie returns 9× stake. A tie refunds Player or Banker bets."],
    ],
    tips: [
      ["ตรวจค่าเดิมพัน", "Check the stake"],
      ["เริ่มจาก Player หรือ Banker", "Start with Player or Banker"],
      ["ตรวจอัตราจ่ายในคู่มือก่อนเล่น", "Review the payout rules before playing"],
    ],
  },
  {
    id: "lootbox",
    title: "Loot Boxes",
    href: "/games/lootbox",
    chapter: "collection",
    cover: COVERS.lootbox,
    summary: ["เลือกกล่องที่เปิดขายเพื่อสุ่มรับรางวัล", "Choose an available box for a randomized reward."],
    steps: [
      ["เปิดหน้ากล่อง", "Open the box page"],
      ["ตรวจราคาและรายการรางวัล", "Review the price and the reward pool"],
      ["กดยืนยันเปิด", "Confirm the open"],
      ["รับรางวัลและตรวจผล", "Receive the reward and review it"],
    ],
    note: ["กล่องแต่ละใบมีราคาและรายการรางวัลต่างกัน", "Each box has its own price and reward pool."],
    details: [
      ["Loot Boxes ดีไซน์ให้ผู้ใช้เลือกกล่องที่ถูกเปิดขายในขณะ — เปิดเพื่อสุ่มรับผลจากรายการรางวัลของกล่องนั้น", "Loot Boxes lets you pick a box that is on sale — open it to receive a randomized reward from that box's pool."],
      ["รายการรางวัลของแต่ละกล่องถูกกำหนดไว้ล่วงหน้า — ตรวจรายการก่อนกดยืนยัน", "Each box's rewards are fixed in advance — review the list before confirming."],
    ],
    tips: [
      ["ตรวจรายการรางวัลก่อนกดยืนยัน", "Check the reward pool before confirming"],
      ["อย่าเลือกกล่องที่ไม่อยู่ในงบ", "Do not pick a box outside your budget"],
    ],
  },
  {
    id: "lottery",
    title: "หวย TCGBet",
    href: "/lottery",
    chapter: "lottery",
    cover: COVERS.lottery,
    summary: ["ซื้อสลากล่วงหน้า — เลือกเลขเองหรือให้ระบบสุ่ม", "Buy a slip ahead — pick your own digits or let the system randomize them."],
    steps: [
      ["เข้าหน้าหวย TCGBet", "Open the TCGBet Lottery page"],
      ["เลือก “ระบบสุ่ม” หรือ “เลือกเลขเอง”", "Choose “System pick” or “My digits”"],
      ["ยืนยันซื้อก่อนเวลาปิดรับซื้อ", "Confirm the purchase before the window closes"],
      ["รับรางวัลหลังหวยออก (เวลากรุงเทพ)", "Claim prizes after the draw (Bangkok time)"],
    ],
    note: ["หวยออกหลายรอบต่อวัน ตามรอบที่ตั้งค่าไว้ — ปิดรับซื้อก่อนหวย 30 นาที", "Draws run several times a day, per the configured schedule — purchases close 30 minutes before."],
    details: [
      ["หวยในระบบนี้สุ่มเองโดยระบบ — จุดประสงค์เพื่อความสนุกและฝึกจากระบบ — ไม่ใช่หวยจริงและไม่มีเงินจริง", "This lottery draws itself — it is for fun, not a real lottery, and no cash is involved."],
      ["ออกหลายรอบต่อวัน — เช่น 4 รอบ = ออกทุก 6 ชั่วโมง — สลากแต่ละชุดไม่ซ้ำกันในแต่ละรอบ", "Draws run several times a day — e.g. 4 draws = every 6 hours — each digit set can only be bought once per draw."],
      ["รางวัลแต่ละระดับ: ที่ 1 6,000,000, ที่ 2 200,000, ที่ 3 80,000, ที่ 4 40,000, ที่ 5 20,000, ที่ 6 2,000, ที่ 7 2,000 จุด", "The prize tiers: 1 — 6,000,000, 2 — 200,000, 3 — 80,000, 4 — 40,000, 5 — 20,000, 6 — 2,000, 7 — 2,000 points."],
    ],
    tips: [
      ["ซื้อก่อนเวลาปิดรับซื้อ (30 นาทีก่อนหวยออก)", "Buy before the window closes (30 minutes before the draw)"],
      ["เลือกได้ 2 วิธี — ระบบสุ่มหรือเลขเอง — แล้วเลือกหนึ่งวิธี", "You can pick 2 ways — system or your own digits — then choose one"],
      ["ตรวจรางวัลและเวลาของรอบก่อน", "Check the prize tiers and draw time before buying"],
    ],
  },
];

/** Look up a guide entry by id (used by the detail page). */
export function guideEntryById(id: string): GuideEntry | undefined {
  return gameGuide.find((entry) => entry.id === id);
}
