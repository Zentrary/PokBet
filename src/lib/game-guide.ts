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
  fantan: { image: "/games/fantan-v2.jpg", focus: "center 50%" },
  horseracing: { image: "/games/horseracing-v2.jpg", focus: "center 50%" },
  lootbox: { image: "/games/lootbox.jpg", focus: "center 50%" },
  craps: { image: "/games/craps.jpg", focus: "center 55%" },
  crazytime: { image: "/games/crazytime.jpg", focus: "center 45%" },
  bigsix: { image: "/games/bigsix.jpg", focus: "center 50%" },
  slots: { image: "/games/slots.jpg", focus: "center 55%" },
  jetx: { image: "/games/jetx.jpg", focus: "center 50%" },
  pump: { image: "/games/pump.jpg", focus: "center 50%" },
  spaceman: { image: "/games/spaceman.jpg", focus: "center 45%" },
  goal: { image: "/games/goal.jpg", focus: "center 50%" },
  lottery: { image: "/games/lottery.jpg", focus: "center 50%" },
} as const;

export const gameGuide: GuideEntry[] = [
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
      ["เลือกระดับเป้าหมาย แล้วดูอัตราสำเร็จ", "Pick a target tier, then check its success rate"],
      ["ตรวจความเสี่ยงและยืนยันการเสี่ยง", "Review the risk and confirm the attempt"],
      ["อย่ากลับก่อนผลรอบเสร็จ", "Do not leave before the round resolves"],
    ],
    note: ["สำเร็จได้การ์ดใหม่ · ไม่สำเร็จเสียการ์ดต้นทาง", "A win awards a new card; a loss may consume the source card."],
    details: [
      ["Card Upgrade ดีไซน์ให้ผู้เล่นเสี่ยงการ์ดเดิมที่เป็นของตน แลกกับการ์ดที่มีศักยภาพสูงขึ้น ผลลัพธ์เป็นไปตามโอกาสที่ถูกกำหนดไว้สำหรับแต่ละระดับ", "Card Upgrade risks one of your cards for a card of higher value. The tier sets the chance."],
      ["คำถามสำคัญอยู่ที่การเลือกการ์ดต้นทางและระดับเป้าหมาย การ์ดที่ถูกใช้ไปจะไม่ถูกคืนกลับถ้าล้มเหลว ควรเลือกการ์ดราคาต่ำ หรือระดับเป้าหมายที่โอกาสเข้าเป้าดีกว่า", "The key is which source card and target tier you pick. The source card is not returned if you fail — start with low-value cards or tiers with better odds."],
      ["อัตราสำเร็จขึ้นกับสัดส่วนมูลค่าที่ส่งเข้าต่อมูลค่าเป้าหมาย — ยิ่งส่งใกล้เป้ายิ่งมีโอกาสสำเร็จสูงขึ้น ตรวจสัดส่วนนี้ในคู่มือนี้ก่อนเสี่ยง", "The success rate follows the ratio of value submitted to target value — the closer your submission, the better the odds. Check that ratio in this guide before risking anything."],
    ],
    tips: [
      ["ตรวจอัตราสำเร็จก่อนยืนยันเสมอ", "Always check the success rate before confirming"],
      ["เริ่มจากการ์ดต่ำหรือระดับเป้าหมายที่ใกล้ที่สุด", "Start with low-value cards or the nearest target tier"],
      ["อย่าเสี่ยงการ์ดที่อยากเก็บ", "Never risk a card you want to keep for another game"],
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
      ["Trade-Up ใช้การ์ดในคอลเลกชันเพื่อลุ้นผลลัพธ์ที่แตกต่าง ผลลัพธ์ขึ้นอยู่กับรายการการ์ดที่คุณเลือกและโอกาสที่กำหนดไว้", "Trade-Up swaps cards from your collection. The outcome depends on what you submit."],
      ["การ์ดที่ใช้จะหายจากคลัง — ตรวจก่อนยืนยัน", "Used cards leave your collection — check before confirming."],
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
    summary: ["เปิดซองการ์ดเพื่อรับผลสุ่มจากรายการซองนั้น", "Open a card pack for a randomized result."],
    steps: [
      ["เลือกซองหรือรูปแบบเปิด", "Choose a pack or opening mode"],
      ["ตรวจรายการของซองและราคา", "Review the pack's pool and price"],
      ["กดยืนยันเปิดและรอผลลัพธ์", "Confirm and wait for the result"],
    ],
    note: ["ผลขึ้นกับรายการของซองนั้น — ไม่มีการคืน", "Results come from that pack's pool — nothing is refunded."],
    details: [
      ["Case Break เป็นรูปแบบกล่องสุ่ม — ผู้เล่นเปิดซองเพื่อรับผลตอบแทนที่สุ่มมาจากรายการซอง", "Case Break opens a pack for a random reward from its pool."],
      ["แต่ละซองต่างกัน — ตรวจรายการก่อนยืนยัน", "Each pack has its own price and pool — review before confirming."],
    ],
    tips: [
      ["ตรวจรายการของซองก่อนกดยืนยัน", "Review the pack's pool before confirming"],
      ["เลือกซองที่อยู่ในงบ", "Stick to packs that fit your budget"],
      ["ไม่ผลักซองที่ไม่มีประโยชน์มาหา", "Do not force packs you do not want"],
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
      ["รอดูผล — ถ้ารอบจบก่อนถอน เดิมพันเสีย", "Wait for the outcome — busting before cash-out loses the stake"],
    ],
    note: ["ถ้ารอบจบก่อนถอน เดิมพันรอบนั้นเสีย", "If the round ends before you cash out, that stake is lost."],
    details: [
      ["Crash เป็นเกมเดิมพันบนตัวคูณ — กราฟเพิ่มขึ้นต่อเนื่อง คุณสามารถถอนได้ก่อนที่รอบจะจบ", "Crash climbs and you cash out before the round ends."],
      ["ถอนเร็วปลอดภัย ถอนช้าเสี่ยง ตัวคูณที่ถอนคือผลตอบแทน", "Cash out early for safety, late for more risk. The multiplier at cash-out is your return."],
      ["ทำนายไม่ได้ — ตั้งเป้าไว้ก่อนเริ่ม", "You can't predict the end — set a target first."],
      ["ถอนที่ ×N ได้ N เท่า (กำไร N−1 เท่า) · แตกก่อนถอนเสียเดิมพัน", "Cash out at ×N for N times your stake (N−1 profit). Bust first and you lose the stake."],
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
      ["Mines ดีไซน์ให้ผู้เล่นเลือกจำนวนระเบิด วางเดิมพัน เปิดช่องทีละช่อง ทุกช่องปลอดภัยเพิ่มตัวคูณ", "Mines: pick a mine count and stake, then reveal tiles. Each safe tile raises the multiplier."],
      ["ถอนได้ทุกช่อง แต่ไม่รู้ช่องต่อไป", "You can cash out after any safe tile."],
      ["ยิ่งเปิด ยิ่งเสี่ยง · เริ่มจากเปิดน้อย ๆ", "The more you reveal, the fewer safe tiles remain."],
      ["อัตราจ่าย: ตัวคูณโตขึ้นตามจำนวนช่องปลอดภัยที่เปิด และสูงขึ้นอีกตามจำนวนระเบิดที่เลือก — เปิดช่องแรกโดนระเบิดคือเสียเดิมพันทันที", "Payouts: the multiplier grows with every safe tile you reveal and rises further with more mines — hitting a mine on the first tile loses the stake instantly."],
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
      ["Plinko เป็นเกมปล่อยลูกบอลผ่านหมุดหลายชั้น — ตำแหน่งที่บอลตกกำหนดผลตอบแทนที่คุณได้รับ", "Plinko drops a ball through pegs — where it lands sets the reward."],
      ["ความเสี่ยงกำหนดช่องที่บอลตก", "The risk level sets the payout layout."],
    ],
    tips: [
      ["ช่องกลางออกบ่อยกว่าช่องข้าง", "The middle slots fill up more often than the edges"],
      ["ไม่ตั้งเป้าก่อนตกลง — ปล่อยตามโชค", "Do not fix a target before the ball drops"],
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
      ["ผลสูงกว่าเป้าชนะ ต่ำกว่าเสีย", "Above your target wins, below loses"],
    ],
    note: ["ตัวคูณเป้าหมายสูงขึ้นหมายถึงโอกาสเข้าเป้าลดลง", "Higher targets are harder to hit."],
    details: [
      ["Limbo ดีไซน์ให้ผู้เล่นเลือกตัวคูณเป้าหมาย — ระบบสุ่มตัวคูณให้อยู่ในช่วงที่กำหนด", "Limbo: pick a target multiplier, then the system draws one."],
      ["เป้าสูง = โอกาสต่ำ", "Higher target, lower chance."],
      ["เข้าเป้าได้ ×N · ไม่ถึงเป้าเสียเดิมพัน", "Hit the target and you get ×N. Miss and you lose the stake."],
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
    note: ["ตรวจอัตราจ่ายในคู่มือนี้ก่อนเริ่ม", "Check the payouts in this guide before playing."],
    details: [
      ["Dice ดีไซน์ให้ผู้เล่นเลือกเส้นหรือจุดเป้าที่ต้องการ — ผลสุ่มตามระยะของเส้น", "Dice: set a line, then roll. The roll is random."],
      ["เส้นต่ำจ่ายน้อย เส้นสูงจ่ายมาก", "A low line is safer and pays less; a high line pays more and risks more."],
      ["ตัวคูณตามเส้น · ต่ำกว่าเส้นได้ ยิ่งเส้นสูงยิ่งจ่ายมาก", "The multiplier follows your line. Above the line wins, below loses."],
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
      ["เลือกระดับความเสี่ยง", "Choose the risk level"],
      ["หมุนวงล้อและรอผล", "Spin and wait for the outcome"],
      ["ช่องที่วงล้อหยุดกำหนดผลรอบ", "The segment where the wheel stops determines the result"],
    ],
    note: ["ช่องที่วงล้อหยุดกำหนดผลรอบ", "The segment where the wheel stops determines the round."],
    details: [
      ["Wheel ดีไซน์ให้ผู้เล่นหมุนวงล้อเพื่อลุ้นผลรางวัล", "Wheel lets you spin the wheel for a reward."],
      ["เลือกความเสี่ยงให้ตรงงบ", "Pick a risk level that matches your budget."],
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
      ["Roulette ดีไซน์ให้ผู้เล่นวางชิปบนหมายเลขหรือกลุ่มเดิมพัน — รอวงล้อ", "Roulette: place chips, then the wheel decides."],
      ["ผลสุ่มตามวงล้อ — ดูอัตราจ่ายก่อนแทง", "The wheel is random — the bet type sets your chance."],
      ["เลขเดียว ×36 · โหล/คอลัมน์ ×3 · คู่/คี่ แดง/ดำ ×2", "Straight ×36 · dozen/column ×3 · red/black, odd/even, high/low ×2"],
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
      ["มีหลายแบบให้เลือก — ดูอัตราจ่ายก่อน", "Bets cover totals, combos and small/big."],
      ["อัตราจ่าย: เล็ก/ใหญ่ ×1 · ผลรวม 4 และ 17 ×60 · ผลรวม 5 และ 16 ×30 · ผลรวม 6 และ 15 ×17 · ผลรวม 7 และ 14 ×11 · ผลรวม 8 และ 13 ×8 · ผลรวม 9–12 ×5 · ตองใดก็ได้ ×30 · ตองเฉพาะ ×180 · คู่เหมือน ×10 · คอมโบ ×5 · เลขเดี่ยว 1/2/3 ลูก ×1/×2/×3", "Payouts: small/big ×1 · totals 4 and 17 ×60 · 5 and 16 ×30 · 6 and 15 ×17 · 7 and 14 ×11 · 8 and 13 ×8 · 9–12 ×5 · any triple ×30 · specific triple ×180 · double ×10 · combo ×5 · single digit hitting 1/2/3 times ×1/×2/×3"],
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
      ["เลือก ต่ำกว่า / 7 / สูงกว่า", "Place a bet on the outcome: below / exactly / above 7"],
      ["ทอยลูกเต๋าสองลูก", "Roll the two dice"],
      ["รอบจบ — ผลสุ่มตามผลรวม", "The round ends — the outcome is random based on the total"],
    ],
    note: ["เลือก Keep bets หากต้องการคงเดิมพันเดิม", "Enable Keep bets to retain the same wagers."],
    details: [
      ["7 Up–7 Down ดีไซน์ให้ผู้เล่นเลือกผลที่คาด แล้วทอยลูกเต๋าสองลูก", "7 Up–7 Down lets you pick the outcome you expect, then roll two dice."],
      ["แต่ละผลโอกาสไม่เท่ากัน", "Outcomes aren't equally likely — 'exactly 7' has its own odds."],
      ["ต่ำ ×2.3 · เจ็ด ×5.7 · สูง ×2.3", "Payouts: down (2–6) ×2.3 · seven (7) ×5.7 · up (8–12) ×2.3"],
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
      ["นับหลักหน่วย ใกล้ 9 สุดชนะ", "Count the last digit — closest to 9 wins."],
      ["ไม่สามารถหักแต้มเกิน — แต้มเกิน 9 เท่ากับเสียรอบ", "Over 9 means losing the round."],
      ["อัตราจ่าย: ชนะธรรมดาจ่ายกำไรตามที่ร้านตั้งค่า (ค่าเริ่มต้น 60% ของเดิมพัน) · ป๊อก 8/9, คู่, เด้ง ×2 · สเตรท, ฟลัช, ไพ่รูป 3 ใบ ×3 · สเตรทฟลัช ×8 · ตอง ×15", "Payouts: a normal win pays the shop-configured profit (default 60% of the stake) · pok 8/9, pair and deng ×2 · straight, flush and three pictures ×3 · straight flush ×8 · three of a kind ×15"],
    ],
    tips: [
      ["รักษาแต้มใกล้ 9", "Keep your hand close to 9"],
      ["จั่วให้ใกล้ 9 สุด ถ้าไม่เกิน", "Draw to get as close to 9 as possible"],
      ["อย่าจั่วให้เกิน 9", "Never go over 9"],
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
      ["ดูตารางจ่ายก่อนเริ่ม", "Payouts follow your hand — check the table first."],
      ["อัตราจ่าย: แจ็คส์หรือสูงกว่า ×1 · สองคู่ ×2 · สามใบ ×3 · สเตรท ×4 · ฟลัช ×5 · โฮล์เฮาส์ ×7 · โฟร์คาร์ด ×25 · สเตรทฟลัช ×50 · รอยัลฟลัช ×250", "Payouts: jacks or better ×1 · two pair ×2 · three of a kind ×3 · straight ×4 · flush ×5 · full house ×7 · four of a kind ×25 · straight flush ×50 · royal flush ×250"],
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
      ["Bingo ดีไซน์ให้ผู้เล่นวางการ์ดแล้วรอให้ระบบเลือกหมายเลขและตรวจเส้น", "Bingo: pick cards, then numbers are called."],
      ["เพิ่มการ์ด = เส้นชนะมากขึ้น แต่เดิมพันแพงขึ้น", "More cards means more winning lines but a bigger stake."],
      ["อัตราจ่าย: ยิ่งเส้นแรกเสร็จเร็วยิ่งจ่ายหนัก — 20 ลูก ×17, 25 ลูก ×5, 30 ลูก ×2, 35 ลูก ×1, 40 ลูก ×0.5 ของเดิมพันต่อใบ", "First line sooner pays more: 20 balls ×17 · 25 ×5 · 30 ×2 · 35 ×1 · 40 ×0.5"],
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
      ["รอผลจับ — เก็บแจกตามชนิดปลา", "Wait for the catch — the payout follows the species"],
    ],
    note: ["ผลจับเป็นไปตามชนิดปลาที่เป้าหมาย", "Catch results follow the species you target."],
    details: [
      ["Fish Hunter ดีไซน์ให้ผู้เล่นวางเดิมพันต่อการยิงแล้วเลือกปลาเป้าหมาย", "Fish Hunter lets you stake per shot and pick a fish target."],
      ["อัตราจ่าย: ปลาซาร์ดีน ×2 · ปลาการ์ตูน ×3 · ปลาปักเป้า ×5 · เต่าทะเล ×8 · ปลากระเบน ×12 · ฉลาม ×25 · วาฬทอง ×50 · พญามังกรน้ำ ×100", "Sardine ×2 · clownfish ×3 · pufferfish ×5 · turtle ×8 · ray ×12 · shark ×25 · whale ×50 · dragon ×100"],
      ["ปลาหายากจ่ายมากแต่จับยาก", "Rarer fish pay more and are harder to catch."],
    ],
    tips: [
      ["ดูอัตราจ่ายของแต่ละชนิดก่อนยิง", "Check the payout of each species before firing"],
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
      ["เลือกมากจ่ายมาก แต่ตรงยากขึ้น", "More numbers means a higher stake."],
      ["จ่ายตามจำนวนที่ตรง · ยิ่งตรงเยอะยิ่งได้มาก", "Pays by how many match. More picks pay more but are harder to match."],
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
      ["Hi-Lo ดีไซน์ให้ผู้เล่นทายว่าไพ่ใบถัดไปสูงหรือต่ำกว่า และทำต่อหรือถอน", "Hi-Lo: call the next card higher or lower, then continue or cash out."],
      ["ทายต่อเพื่อเพิ่มตัวคูณ · ทายผิดจบรอบ", "Keep calling to raise the multiplier. A wrong call ends the round."],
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
      ["เปิดทีละช่อง · ถอนได้ทุกเมื่อ", "Reveal one tile at a time — the multiplier rises."],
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
      ["ใกล้ 21 สุดชนะ · เกิน 21 แตก", "Get close to 21 without going over. Closest hand wins."],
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
      ["Chicken ดีไซน์ให้ผู้เล่นนำไก่ไปทางเสี่ยงและถอนก่อนพลาด", "Guide the chicken along a risky path and cash out before a mistake."],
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
    note: ["แต้มไพ่รวมใช้หลักหน่วย — ดูกติกาหน้าเกมสำหรับการจั่ว", "Count the last digit to compare hands."],
    details: [
      ["Baccarat ดีไซน์ให้ผู้เล่นเลือกฝั่ง (Player, Banker, Tie)", "Baccarat lets you choose Player, Banker, or Tie."],
      ["แต้มไพ่รวมใช้หลักหน่วย — ดูหน้าเกมสำหรับกฎดึงไพ่", "Count the last digit to compare hands."],
      ["การจ่ายตามฝั่ง — Banker มีค่าธรรมเนียม — ตรวจก่อนเริ่ม", "Payouts follow the side — Banker has a commission — check before playing."],
    ],
    tips: [
      ["ตรวจค่าเดิมพัน", "Check the stake"],
      ["เริ่มจาก Player หรือ Banker", "Start with Player or Banker"],
      ["Tie ค่าจ่ายต่ำ", "Tie pays lower"],
    ],
  },
  {
    id: "fantan",
    title: "Fan Tan",
    href: "/games/fantan",
    chapter: "points",
    cover: COVERS.fantan,
    summary: ["ทายเศษลูกปัดที่เหลือหลังแบ่งครั้งละ 4 เม็ด", "Predict the beads left over after removing groups of four."],
    steps: [
      ["เลือกเศษ 1–4 และจำนวนเดิมพัน", "Pick a remainder 1–4 and your stake"],
      ["ยืนยันเดิมพัน", "Confirm the bet"],
      ["ดูการนับลูกปัดและรับผล", "Watch the count and see the result"],
    ],
    note: ["ผลคือเศษลูกปัดที่เหลือจริงจากการแบ่งครั้งละ 4", "The result is the true remainder after removing groups of four."],
    details: [
      ["แบ่งเม็ดออกครั้งละ 4 เศษที่เหลือคือผล", "Count beads four at a time — the leftover 1–4 is the result."],
      ["สุ่มใหม่ทุกรอบ ทำนายไม่ได้", "The pile size is random each round — there is no pattern to read."],
    ],
    tips: [
      ["ทายเศษใดก็ได้ 1–4", "Any remainder 1–4 is a valid pick"],
      ["ตรวจเดิมพันก่อนยืนยัน", "Check the stake before confirming"],
    ],
  },
  {
    id: "horseracing",
    title: "Horse Racing",
    href: "/games/horseracing",
    chapter: "points",
    cover: COVERS.horseracing,
    summary: ["เลือกม้าที่จะเข้าเส้นชัยเป็นอันดับแรก", "Pick the horse that will cross the finish line first."],
    steps: [
      ["เลือกม้า 1–6 และจำนวนเดิมพัน", "Pick a horse 1–6 and your stake"],
      ["ยืนยันเดิมพัน", "Confirm the bet"],
      ["ดูการแข่งขันและรับผล", "Watch the race and see the finish order"],
    ],
    note: ["ม้าที่เข้าเส้นชัยก่อนชนะ", "The first horse home wins."],
    details: [
      ["สุ่มอันดับทุกรอบ โอกาสเท่ากัน", "All six horses are shuffled each round — equal odds."],
      ["นับเฉพาะอันดับ 1", "Places 2–6 only show the finish order; the bet depends on first place."],
    ],
    tips: [
      ["เลือกม้าตัวใดก็ได้ 1–6", "Any horse 1–6 can be picked"],
      ["ตรวจเดิมพันก่อนยืนยัน", "Check the stake before confirming"],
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
      ["Loot Boxes ดีไซน์ให้ผู้ใช้เลือกกล่องที่ถูกเปิดขายในขณะ — เปิดเพื่อสุ่มรับผลจากรายการรางวัลของกล่องนั้น", "Pick a box, open it for a random reward from its pool."],
      ["ดูรายการรางวัลก่อนเปิด", "Rewards are fixed in advance — check the list first."],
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
    summary: ["ซื้อสลากล่วงหน้า — เลือกเลขเองหรือให้ระบบสุ่ม", "Pick your own digits or let the system pick."],
    steps: [
      ["เข้าหน้าหวย TCGBet", "Open the TCGBet Lottery page"],
      ["เลือก “ระบบสุ่ม” หรือ “เลือกเลขเอง”", "Choose “System pick” or “My digits”"],
      ["ยืนยันซื้อก่อนเวลาปิดรับซื้อ", "Confirm the purchase before the window closes"],
      ["รับรางวัลหลังหวยออก (เวลากรุงเทพ)", "Claim prizes after the draw (Bangkok time)"],
    ],
    note: ["ออกรอบละหลายครั้ง · ปิดรับก่อน 30 นาที", "Draws run several times a day — sales close 30 minutes before."],
    details: [
      ["เป็นหวยจำลองเพื่อความสนุก ไม่ใช่หวยจริง", "A simulated lottery for fun — no real draws, no cash."],
      ["4 รอบ/วัน = ทุก 6 ชั่วโมง · สลากไม่ซ้ำ", "4 draws a day = every 6 hours. Each number set is bought once per draw."],
      ["รางวัลแต่ละระดับ: ที่ 1 6,000,000, ที่ 2 200,000, ที่ 3 80,000, ที่ 4 40,000, ที่ 5 20,000, ที่ 6 2,000, ที่ 7 2,000 จุด", "Prizes: 6,000,000 · 200,000 · 80,000 · 40,000 · 20,000 · 2,000 · 2,000 points."],
    ],
    tips: [
      ["ซื้อก่อนเวลาปิดรับซื้อ (30 นาทีก่อนหวยออก)", "Buy before the window closes (30 minutes before the draw)"],
      ["สุ่มให้ หรือเลือกเลขเอง", "You can pick 2 ways — system or your own digits — then choose one"],
      ["ตรวจรางวัลและเวลาของรอบก่อน", "Check the prize tiers and draw time before buying"],
    ],
  },
  // CHANGED: second wave — Craps, Crazy Time, Big Six, Slots, JetX, Pump, Spaceman and Goal.
  {
    id: "craps",
    title: "Craps",
    href: "/games/craps",
    chapter: "points",
    cover: COVERS.craps,
    summary: ["ทายผลลูกเต๋าสองลูก", "Call the two-dice roll — pass line or don't pass."],
    steps: [
      ["เลือกฝั่ง: ผ่าน หรือ ไม่ผ่าน", "Pick a side: Pass line or Don't pass"],
      ["กำหนดเดิมพัน", "Set the stake for the round"],
      ["กดยืนยัน ทอยจนรู้ผล", "Confirm — the system rolls until the bet is decided"],
      ["ทอยแรก: 7/11 ชนะ · 2/3/12 แพ้", "7 or 11 wins at once; 2, 3 or 12 loses at once"],
      ["แต้มอื่นคือพอยต์ · ทอยจนออกพอยต์ซ้ำหรือเจ็ด", "Any other total is the point — roll until it repeats or a seven lands"],
    ],
    note: [
      "ฝั่งไม่ผ่าน: 12 ทอยแรกคืนทุน · เจ็ดชนะ",
      "Don't pass: first-roll 12 pushes, and a seven wins after a point.",
    ],
    details: [
      [
        "ทอยแรกออก 7 หรือ 11 ฝั่งผ่านชนะ · 2, 3, 12 แพ้ · แต้มอื่นกลายเป็นพอยต์ แล้วทอยจนออกพอยต์ซ้ำ (ชนะ) หรือเจ็ด (แพ้)",
        "7/11 wins, 2/3/12 loses. Anything else is the point — roll until it repeats (win) or seven lands (lose).",
      ],
      [
        "สองฝั่งโอกาสใกล้กัน ฝั่งผ่านได้เปรียบเล็กน้อยจาก 7/11 ทอยแรก เลือกฝั่งไหนอัตราจ่ายเท่ากัน: ชนะ ×2 · ฝั่งไม่ผ่านออก 12 ทอยแรกคืนทุน",
        "Both sides are close; the pass line gains a little from the 7/11 come-out. Payout is the same either way: a win pays ×2, and a don't-pass first-roll 12 returns the stake.",
      ],
      [
        "อัตราจ่าย: ชนะ ×2 · เสมอคืน ×1 · แพ้เสียเดิมพัน",
        "Payouts: win ×2 · push returns ×1 · loss costs the stake.",
      ],
    ],
    tips: [
      ["เริ่มเดิมพันเล็กก่อน", "Start small — a point round can take several rolls"],
      ["ฝั่งไม่ผ่านรอเจ็ด แต่แพ้ 7/11 ทอยแรกบ่อย", "Don't pass wins on a seven, loses to 7/11"],
      ["รอบพอยต์อาจใช้หลายทอย", "Check the recent rounds to see how often points repeat at this table"],
    ],
  },
  {
    id: "crazytime",
    title: "Crazy Time",
    href: "/games/crazytime",
    chapter: "points",
    cover: COVERS.crazytime,
    summary: ["เดิมพันหมายเลขหรือรอบโบนัสบนวงล้อ 54 ช่อง", "Bet a number or a bonus round on the 54-stop wheel."],
    steps: [
      ["เลือกช่อง: 1, 2, 5, 10 หรือโบนัส", "Pick a spot — 1, 2, 5, 10 or one of the four bonus rounds"],
      ["กำหนดเดิมพันต่อช่อง (วางได้หลายช่องในรอบเดียว)", "Set the stake per spot (several spots can be backed in one spin)"],
      ["กดยืนยัน — วงล้อหมุนและหยุดที่ช่องที่ระบบเลือกไว้", "Confirm — the wheel spins and stops on the committed segment"],
      ["ถ้าช่องโบนัสออก ระบบจะจับรางวัลโบนัสให้อัตโนมัติ", "A bonus segment draws its payout automatically"],
    ],
    note: [
      "โบนัส 4 แบบ: Coin Flip, Cash Hunt, Pachinko, Crazy Time",
      "Four bonus rounds: Coin Flip, Cash Hunt, Pachinko and Crazy Time.",
    ],
    details: [
      [
        "Crazy Time ใช้วงล้อ 54 ช่อง: เลข 1 มี 21 ช่อง, เลข 2 มี 13 ช่อง, เลข 5 มี 7 ช่อง, เลข 10 มี 4 ช่อง และช่องโบนัสอีก 9 ช่อง — Coin Flip 4 ช่อง, Cash Hunt 2, Pachinko 2 และ Crazy Time 1 ช่อง",
        "Crazy Time runs a 54-stop wheel: 21 stops of 1, 13 of 2, 7 of 5, 4 of 10 and nine bonus stops — four Coin Flip, two Cash Hunt, two Pachinko and one Crazy Time.",
      ],
      [
        "ทุกหมุนมีตัวคูณ Top Slot เสริม (ส่วนใหญ่ ×1 สูงสุด ×10) คูณกับรางวัลของช่องที่ออก ช่องโบนัสได้ตัวคูณเพิ่มอีกชั้น",
        "Every spin draws a Top Slot multiplier (usually ×1, up to ×10). Bonuses draw their own too.",
      ],
      [
        "อัตราจ่าย: 1 ×2 · 2 ×3.4 · 5 ×6 · 10 ×11 · Coin Flip ×2–50 · Cash Hunt ×5–100 · Pachinko ×5–100 · Crazy Time ×10–200",
        "Payouts: 1 ×2 · 2 ×3.4 · 5 ×6 · 10 ×11 · Coin Flip ×2–50 · Cash Hunt ×5–100 · Pachinko ×5–100 · Crazy Time ×10–200",
      ],
    ],
    tips: [
      ["ช่องหมายเลขให้ผลบ่อยกว่า — โบนัสออกไม่ถึง 1 ใน 6 ของรอบ", "Numbers land far more often than bonuses"],
      ["แบ่งเดิมพันหลายช่องเพื่อกระจายความเสี่ยงในรอบเดียว", "Spread the stake over several spots to cover more of the wheel"],
      ["Top Slot ทำรอบเล็กกลายเป็นรอบใหญ่ได้", "Remember the Top Slot can turn a small hit into a big one"],
    ],
  },
  {
    id: "bigsix",
    title: "Big Six",
    href: "/games/bigsix",
    chapter: "points",
    cover: COVERS.bigsix,
    summary: ["เดาว่าวงล้อเงินจะหยุดที่หน้าใด", "Call the segment the money wheel stops on."],
    steps: [
      ["เลือกหน้าเดิมพัน: 1, 2, 5, 10, 20, J หรือ L", "Pick a segment: 1, 2, 5, 10, 20, J or L"],
      ["กำหนดเดิมพันต่อช่อง (วางหลายช่องได้)", "Set the stake per spot (several spots allowed)"],
      ["กดยืนยัน — วงล้อหมุนและหยุดที่ช่องที่ระบบเลือก", "Confirm — the wheel spins and stops on the committed segment"],
      ["ตรงช่องที่เลือก = รับผลตอบแทนตามตาราง", "Landing on your spot pays that segment's table"],
    ],
    note: ["J และ L จ่ายสูงสุด ×41 แต่มีเพียงช่องละ 1 ช่องจาก 54", "J and L pay ×41 but each is a single stop out of 54."],
    details: [
      [
        "Big Six เป็นวงล้อเงินแบบคลาสสิก 54 ช่อง: หน้า 1 มี 24 ช่อง (จ่าย ×2), หน้า 2 มี 15 ช่อง (×3), หน้า 5 มี 7 ช่อง (×6), หน้า 10 มี 4 ช่อง (×11), หน้า 20 มี 2 ช่อง (×21) และ J กับ L หน้าละ 1 ช่อง (×41)",
        "Classic 54-stop wheel: 24×1 (×2), 15×2 (×3), 7×5 (×6), 4×10 (×11), 2×20 (×21), one J and one L (×41).",
      ],
      [
        "ยิ่งจ่ายสูง ยิ่งออกยาก: ช่อง 1 ออกเกือบครึ่ง แต่ J/L รวมกันไม่ถึง 4% ลงหลายช่องช่วยจับรางวัลใหญ่ แต่จ่ายเพิ่มทุกช่อง",
        "Bigger pays are rarer: 1 lands nearly half the time, J and L together under 4%.",
      ],
      [
        "อัตราจ่าย: 1 ×2 · 2 ×3 · 5 ×6 · 10 ×11 · 20 ×21 · J ×41 · L ×41",
        "Payouts: 1 ×2 · 2 ×3 · 5 ×6 · 10 ×11 · 20 ×21 · J ×41 · L ×41",
      ],
    ],
    tips: [
      ["ช่อง 1 และ 2 ออกบ่อยที่สุด เหมาะกับการเล่นระยะสั้น", "The 1 and 2 land most often — good for short sessions"],
      ["J/L ออกยาก อย่าแทงทุกครั้ง", "Do not bet J/L every spin — the odds are far longer than the price"],
      ["ตั้งงบต่อรอบก่อนหมุนเสมอ", "Fix a per-spin budget before the wheel turns"],
    ],
  },
  {
    id: "slots",
    title: "Slots",
    href: "/games/slots",
    chapter: "points",
    cover: COVERS.slots,
    summary: ["เรียงสัญลักษณ์เดียวกัน 3–5 ตัวบนเส้นจ่ายจากซ้าย", "Line up three to five matching symbols from the left."],
    steps: [
      ["กำหนดเดิมพัน — แบ่งเท่ากัน 20 เส้นจ่าย", "Set the stake per spin — it splits evenly across 20 paylines"],
      ["กดยืนยันให้วงรีลหมุน", "Confirm and let the reels spin"],
      ["ระบบหยุดวงรีลตามผลที่ตัดสินไว้แล้ว", "The reels stop on the committed result"],
      ["3 ตัวขึ้นไปเรียงจากรีลซ้ายสุด = รับรางวัล", "Three or more matching from reel one = a win"],
    ],
    note: ["เรียงยาว+หายาก = จ่ายสูง สุด ×5,280/เส้น", "Longer runs of rarer symbols pay more — up to ×5,280 per line."],
    details: [
      [
        "สล็อต 5 รีล 3 แถว 20 เส้นจ่ายคงที่ เดิมพันแบ่งเท่ากันทุกเส้น เล่นทุกเส้นอัตโนมัติ",
        "Five reels, three rows, 20 fixed paylines. The stake splits evenly and all 20 lines are always live.",
      ],
      [
        "จ่ายจากซ้ายเท่านั้น เรียงต้องเริ่มที่รีลซ้ายสุด สัญลักษณ์หายาก (เพชร ดาว เซเว่น) จ่ายสูงกว่าผลไม้มาก",
        "Wins start on reel one and read right. Rare symbols pay more but line up less.",
      ],
      [
        "จ่ายต่อเส้น (3/4/5): เชอร์รี่/เลมอน 12/38/132 · พลัม 14/53/192 · กระดิ่ง 22/67/264 · บาร์ 26/108/396 · เซเว่น 53/216/1,080 · เพชร 108/408/2,640 · ดาว 264/1,080/5,280",
        "Per line (3/4/5): cherry/lemon 12/38/132 · plum 14/53/192 · bell 22/67/264 · bar 26/108/396 · seven 53/216/1,080 · diamond 108/408/2,640 · star 264/1,080/5,280",
      ],
    ],
    tips: [
      ["เดิมพันเท่าเดิมทุกครั้ง", "Keep the per-spin stake constant — the line split is fixed"],
      ["รอบไม่ตรงเป็นเรื่องปกติ อย่าไล่เดิมพัน", "A losing spin is normal — don't chase it"],
      ["เส้นซิกแซกจับสัญลักษณ์คนละแถวได้", "Watch the zigzag lines — they pair symbols across different rows"],
    ],
  },
  {
    id: "jetx",
    title: "JetX",
    href: "/games/jetx",
    chapter: "points",
    cover: COVERS.jetx,
    summary: ["ไต่ตัวคูณขึ้นทีละจังหวะแล้วถอนก่อนเครื่องบินหายไป", "Climb the multiplier rung by rung and cash out before the jet is gone."],
    steps: [
      ["กำหนดเดิมพันแล้วกดเริ่มรอบ", "Set the stake and start the round"],
      ["ตัวคูณไต่ขึ้นทุกจังหวะพร้อมแถบความคืบหน้า", "The multiplier climbs every tick along the progress bar"],
      ["กดถอนเมื่อพึงพอใจ — ระบบจ่ายตามตัวคูณที่บันทึกไว้", "Cash out when happy — the server pays the recorded multiplier"],
      ["ถ้าตัวคูณแตกก่อนถอน เดิมพันรอบนั้นเสียทั้งหมด", "If the ladder breaks first, the whole stake is gone"],
    ],
    note: ["เพดานตัวคูณของโต๊ะคือ ×50 — ถึงเพดานแล้วถือว่าเป็นการถอนอัตโนมัติ", "This table caps at ×50 — reaching the ceiling settles as a win."],
    details: [
      [
        "JetX คือเกมแครชแบบไต่ขั้น เซิร์ฟเวอร์ล็อกขั้นที่แตกไว้ตั้งแต่เริ่มรอบ บราวเซอร์แค่ไต่ขึ้นทีละขั้น แก้ฝั่งเครื่องให้รอดเองไม่ได้",
        "JetX is a rung-by-rung crash game: the bust rung is locked in server-side at the start. The browser only climbs, so editing the client can't fake a survivor.",
      ],
      [
        "ตัวคูณขั้น k = (1/0.975)^k แต่ละขั้นรอด 97.5% ถอนขั้นไหนก็คาดหวังได้ 97.5% ของเดิมพัน",
        "Rung k pays (1/0.975)^k — each rung survives 97.5%, so any cash-out expects ~97.5%.",
      ],
      [
        "ถอนขั้น k ได้ ×(1/0.975)^k · ยิ่งรอยิ่งสูง แต่โอกาสแตกสะสมขึ้นทุกขั้น",
        "Cash out at rung k for ×(1/0.975)^k. Longer waits mean bigger multipliers and bigger bust risk.",
      ],
    ],
    tips: [
      ["ตั้งเป้าถอนก่อนเริ่ม เช่น ×1.5 หรือ ×2 แล้วยึดตามนั้น", "Set a cash-out target first — say ×1.5 — and stick to it"],
      ["ไม่ไต่ตามอารมณ์หลังจากพลาด — รอบหน้าเริ่มใหม่เสมอ", "Do not chase after a bust — the next round starts fresh"],
      ["ถ้าหลุดการเชื่อมต่อ รอบจะค้างและกด 'ปิดรอบค้าง' เพื่อเก็บเงินได้เมื่อกลับมา", "If the connection drops, finish the round from the pending card"],
    ],
  },
  {
    id: "pump",
    title: "Pump",
    href: "/games/pump",
    chapter: "points",
    cover: COVERS.pump,
    summary: ["สูบลูกโป่งให้ตัวคูณโตถึง ×100 แล้วถอนก่อนแตก", "Inflate the balloon up to ×100 and cash out before it pops."],
    steps: [
      ["กำหนดเดิมพันแล้วกดเริ่มรอบ", "Set the stake and start the round"],
      ["ลูกโป่งพองขึ้นพร้อมตัวคูณทุกจังหวะ", "The balloon grows with the multiplier each tick"],
      ["กดถอนเมื่อได้ตัวคูณที่ต้องการ", "Cash out at the multiplier you want"],
      ["ถ้าลูกโป่งแตกก่อน เดิมพันเสียทั้งหมด", "If it pops first, the stake is gone"],
    ],
    note: ["โต๊ะนี้มี house edge ต่ำกว่าเกมอื่นเล็กน้อย (1%) — เพดานอยู่ที่ ×100", "This table runs a slightly smaller edge (1%) — the ceiling is ×100."],
    details: [
      [
        "Pump ใช้กลไกเดียวกับ JetX แต่ edge 1% ทำให้รอดบ่อยขึ้น ตัวคูณโตช้า เพดาน ×100",
        "Same ladder as JetX with a 1% edge: rungs survive more, the multiplier climbs slower, ceiling ×100.",
      ],
      [
        "ตัวคูณโตช้า จึงไต่ได้หลายขั้นกว่าตัวอื่น แต่ถึงเพดาน ×100 ต้องหลายร้อยขั้น",
        "Slow growth means long rounds — the ×100 ceiling takes hundreds of rungs.",
      ],
      [
        "ถอนขั้น k ได้ ×(1/0.99)^k · เพดาน ×100 · เฉลี่ยคืน 99%",
        "Rung k pays ×(1/0.99)^k · ceiling ×100 · any cash-out averages about 99%.",
      ],
    ],
    tips: [
      ["ตัวคูณโตช้ากว่า JetX — อย่ารอ ×10 ทุกครั้งเพราะใช้เวลาหลายสิบขั้น", "It climbs slower than JetX — ×10 can take dozens of rungs"],
      ["ตั้งเป้าต่ำและถอนบ่อยมักให้ผลลัพธ์ที่นิ่งกว่า", "Low targets cashed out often tend to be steadier"],
      ["หยุดเมื่อขาดทุนถึงเพดานที่ตั้งไว้ ไม่ใช่เมื่อรู้สึกอยากเล่นต่อ", "Set a loss limit beforehand and stop there"],
    ],
  },
  {
    id: "spaceman",
    title: "Spaceman",
    href: "/games/spaceman",
    chapter: "points",
    cover: COVERS.spaceman,
    summary: ["นักบินอวกาศลอยขึ้นพร้อมตัวคูณ ถอนก่อนระเบิด", "The astronaut drifts up with the multiplier — cash out before the blast."],
    steps: [
      ["กำหนดเดิมพันแล้วกดเริ่มรอบ", "Set the stake and start the round"],
      ["ตัวคูณไต่ขึ้นทุกจังหวะตามแถบเชื้อเพลิง", "The multiplier climbs each tick along the fuel bar"],
      ["กดถอนก่อนนักบินอวกาศระเบิด", "Cash out before the astronaut blows up"],
      ["ถ้าระเบิดก่อน เดิมพันรอบนั้นเสีย", "A blast first costs the round's stake"],
    ],
    note: ["โต๊ะนี้มี edge 3% และเพดาน ×25 — เหมาะกับการเล่นรอบสั้น", "This table runs a 3% edge with a ×25 ceiling — built for short rounds."],
    details: [
      [
        "Spaceman กลไกเดียวกับ JetX และ Pump แต่ edge 3% ทำให้ตัวคูณโตเร็ว เพดาน ×25 รอบจึงจบไวกว่าและใช้เวลาน้อยลงต่อรอบ",
        "Same ladder with a 3% edge: the multiplier climbs fast, so the ×25 ceiling comes quickly.",
      ],
      [
        "ทุกขั้นรอด 97% ถอนขั้นไหนก็คาดหวังคืน 97% เหมือนเกมในตระกูลนี้",
        "Each rung survives 97%, so any cash-out expects 97% back.",
      ],
      [
        "อัตราจ่าย: ถอนที่ขั้น k ได้ ×(1/0.97)^k ของเดิมพัน · เพดาน ×25 · ถ้าระเบิดก่อนถอนเสียเดิมพันทั้งหมด",
        "Rung k pays ×(1/0.97)^k · ceiling ×25 · busting first loses the stake.",
      ],
    ],
    tips: [
      ["รอบสั้น — เหมาะกับผู้เล่นที่ชอบตัดสินใจไว", "Short rounds — suits players who like quick decisions"],
      ["ตั้งเป้าถอนต่ำกว่า ×2 เพื่อความปลอดภัย", "Targets under ×2 are the safer side"],
      ["อย่าไต่หลังขาดทุนติดกัน — พักก่อน", "Do not chase after back-to-back busts — take a break"],
    ],
  },
  {
    id: "goal",
    title: "Goal",
    href: "/games/goal",
    chapter: "points",
    cover: COVERS.goal,
    summary: ["ลูกบอลไต่ขึ้นทีละจังหวะพร้อมตัวคูณ ถอนก่อนเกมจบ", "The ball climbs step by step with the multiplier — cash out before the whistle."],
    steps: [
      ["กำหนดเดิมพันแล้วกดเริ่มรอบ", "Set the stake and start the round"],
      ["ลูกบอลไต่ขึ้นทีละขั้นพร้อมตัวคูณ", "The ball climbs a rung at a time with the multiplier"],
      ["กดถอนเมื่อพอใจ — ระบบจ่ายตามตัวคูณที่บันทึกไว้", "Cash out when happy — the server pays the recorded multiplier"],
      ["ถ้าลูกบอลหยุดกลางทางก่อนถอน เดิมพันเสีย", "If the ball stalls before you cash out, the stake is lost"],
    ],
    note: ["โต๊ะนี้มี edge 2% และเพดาน ×40", "This table runs a 2% edge with a ×40 ceiling."],
    details: [
      [
        "Goal ใช้กลไกเดียวกับตระกูลแครช: ตัวคูณขั้น k = (1/0.98)^k · edge 2% · เพดาน ×40 จังหวะอยู่ระหว่าง JetX กับ Pump",
        "Rung k pays (1/0.98)^k · 2% edge · ×40 ceiling — pace between JetX and Pump.",
      ],
      [
        "ทุกเกมในตระกูลนี้คืนทุนเฉลี่ยเท่ากัน (100% ลบ edge) ต่างกันแค่ความเร็วและความผันผวน",
        "Every game here averages 100% minus the edge. Pace and variance are what differ.",
      ],
      [
        "อัตราจ่าย: ถอนที่ขั้น k ได้ ×(1/0.98)^k ของเดิมพัน · เพดาน ×40 · ถ้าหยุดก่อนถอนเสียเดิมพันทั้งหมด",
        "Rung k pays ×(1/0.98)^k · ceiling ×40 · stalling first loses the stake.",
      ],
    ],
    tips: [
      ["ตั้งเป้าถอนที่ ×1.3–×2 สำหรับรอบสั้นที่ผันผวนต่ำ", "Aim for ×1.3–×2 on short, low-variance rounds"],
      ["ถ้าอยากเล่นนาน ให้ใช้เดิมพันเล็กและเป้าต่ำ", "To play longer, use a small stake and a low target"],
      ["จำว่าเพดาน ×40 ใช้หลายสิบขั้น — ไม่ใช่เป้าที่สมจริง", "The ×40 ceiling takes dozens of rungs — not a realistic target"],
    ],
  },
];

/** Look up a guide entry by id (used by the detail page). */
export function guideEntryById(id: string): GuideEntry | undefined {
  return gameGuide.find((entry) => entry.id === id);
}
