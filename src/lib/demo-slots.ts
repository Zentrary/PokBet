/**
 * Third-party demo slot catalogue — 100 provider-hosted demo games.
 *
 * Source: the operator's launch-url export (`launch_urls.json`, captured 2026-12-11), transcribed
 * verbatim: every id, name, provider and launch url below is exactly as listed there. These games
 * are NOT part of the in-house slot shelf (`src/lib/games.ts`); they live on their own lobby
 * (`/games/demo-slots`) and opens in an in-site iframe by default. The player keeps an explicit
 * provider-tab link as an optional fallback when a provider refuses embedded launches.
 *
 * Cover art: one 440x330 webp per game in `public/games/demo-slots/<id>.webp`. The operator's
 * Google Drive folder stored every cover under a filename equal to the game id used here, so the
 * cover-to-game pairing is exact (filename == id), not inferred from artwork.
 *
 * All launches are demo/fun-mode sessions served by the provider; nothing here touches the site
 * points wallet.
 */

export type DemoSlotProvider = "PG Soft" | "Pragmatic Play" | "JILI" | "BGaming";

export type DemoSlot = {
  /** Stable catalogue id (also the cover filename and the route param). */
  id: string;
  /** Game title exactly as exported. */
  name: string;
  provider: DemoSlotProvider;
  /** Provider-hosted demo launch url, embedded in an iframe on the game page. */
  url: string;
  /** Local cover art, matched 1:1 by id. */
  image: string;
};

export const DEMO_SLOTS: readonly DemoSlot[] = [
  {
    id: "c021fe3fdbe",
    name: "Treasures of Aztec",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=87&lang=th",
    image: "/games/demo-slots/c021fe3fdbe.webp",
  },
  {
    id: "ccc0da9e4d7",
    name: "Mahjong Ways 2",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=74&lang=th",
    image: "/games/demo-slots/ccc0da9e4d7.webp",
  },
  {
    id: "c50beb1b8f5",
    name: "Mahjong Ways",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=65&lang=th",
    image: "/games/demo-slots/c50beb1b8f5.webp",
  },
  {
    id: "c60549327d4",
    name: "Lucky Neko",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=89&lang=th",
    image: "/games/demo-slots/c60549327d4.webp",
  },
  {
    id: "c1d59c4f4ea",
    name: "Wild Bandito",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=104&lang=th",
    image: "/games/demo-slots/c1d59c4f4ea.webp",
  },
  {
    id: "c4e92ac0f1f",
    name: "Fortune Tiger",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=126&lang=th",
    image: "/games/demo-slots/c4e92ac0f1f.webp",
  },
  {
    id: "c7406166abb",
    name: "Fortune Ox",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=98&lang=th",
    image: "/games/demo-slots/c7406166abb.webp",
  },
  {
    id: "c0bde57e8c3",
    name: "Fortune Mouse",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=68&lang=th",
    image: "/games/demo-slots/c0bde57e8c3.webp",
  },
  {
    id: "ca06ffaab33",
    name: "Fortune Rabbit",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=1543462&lang=th",
    image: "/games/demo-slots/ca06ffaab33.webp",
  },
  {
    id: "ca53eb21402",
    name: "Fortune Dragon",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=1695365&lang=th",
    image: "/games/demo-slots/ca53eb21402.webp",
  },
  {
    id: "cf23a85842f",
    name: "Caishen Wins",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=71&lang=th",
    image: "/games/demo-slots/cf23a85842f.webp",
  },
  {
    id: "c5148c67c09",
    name: "Ganesha Fortune",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=75&lang=th",
    image: "/games/demo-slots/c5148c67c09.webp",
  },
  {
    id: "c298d0b7955",
    name: "Lucky Mischief",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=2175036&lang=th",
    image: "/games/demo-slots/c298d0b7955.webp",
  },
  {
    id: "c053e8f88b3",
    name: "Grimms\u2019 Bounty Princess & the Frog",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=2140622&lang=th",
    image: "/games/demo-slots/c053e8f88b3.webp",
  },
  {
    id: "c85b85a8e17",
    name: "Prosperity Lanterns",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=2061925&lang=th",
    image: "/games/demo-slots/c85b85a8e17.webp",
  },
  {
    id: "cc3ec7c05cd",
    name: "Fortune Snake",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=1879752&lang=th",
    image: "/games/demo-slots/cc3ec7c05cd.webp",
  },
  {
    id: "c2c6e8d07ac",
    name: "Monkeys Wild Party",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=2090174&lang=th",
    image: "/games/demo-slots/c2c6e8d07ac.webp",
  },
  {
    id: "c359cb2d901",
    name: "Touchdown Wins",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=2152563&lang=th",
    image: "/games/demo-slots/c359cb2d901.webp",
  },
  {
    id: "c544010b2f8",
    name: "Mr Treasures Fortune",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=1799745&lang=th",
    image: "/games/demo-slots/c544010b2f8.webp",
  },
  {
    id: "c1bce5e41c9",
    name: "Shaolin Soccer",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=67&lang=th",
    image: "/games/demo-slots/c1bce5e41c9.webp",
  },
  {
    id: "cddbf2ce391",
    name: "Fortune Horse",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=2100928&lang=th",
    image: "/games/demo-slots/cddbf2ce391.webp",
  },
  {
    id: "c69b982f407",
    name: "Tornado Rampage",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=2126622&lang=th",
    image: "/games/demo-slots/c69b982f407.webp",
  },
  {
    id: "c9b5c360779",
    name: "Farmstead Fortune",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=2118946&lang=th",
    image: "/games/demo-slots/c9b5c360779.webp",
  },
  {
    id: "c1a27a059f0",
    name: "Dragon Hatch 2",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=1451122&lang=th",
    image: "/games/demo-slots/c1a27a059f0.webp",
  },
  {
    id: "c745a1d2b84",
    name: "Wild Ape #3258",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=1508783&lang=th",
    image: "/games/demo-slots/c745a1d2b84.webp",
  },
  {
    id: "cd01f9620b2",
    name: "Midas Fortune",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=1402846&lang=th",
    image: "/games/demo-slots/cd01f9620b2.webp",
  },
  {
    id: "c0df30e7753",
    name: "Poker Kingdom Win",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=2009635&lang=th",
    image: "/games/demo-slots/c0df30e7753.webp",
  },
  {
    id: "c159047abe5",
    name: "Anubis Wrath",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=1623475&lang=th",
    image: "/games/demo-slots/c159047abe5.webp",
  },
  {
    id: "c9d0ba62452",
    name: "Geisha\u2019s Revenge",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=1702123&lang=th",
    image: "/games/demo-slots/c9d0ba62452.webp",
  },
  {
    id: "ccbce923613",
    name: "Supermarket Spree",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=115&lang=th",
    image: "/games/demo-slots/ccbce923613.webp",
  },
  {
    id: "c674a541256",
    name: "Mayan Destiny",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=1997301&lang=th",
    image: "/games/demo-slots/c674a541256.webp",
  },
  {
    id: "cd19afe4db0",
    name: "Mythical Guardians",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=1849515&lang=th",
    image: "/games/demo-slots/cd19afe4db0.webp",
  },
  {
    id: "ce51bf35cf5",
    name: "Mighty Mania",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=2081892&lang=th",
    image: "/games/demo-slots/ce51bf35cf5.webp",
  },
  {
    id: "c4c628b0b95",
    name: "Thai River Wonders",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=92&lang=th",
    image: "/games/demo-slots/c4c628b0b95.webp",
  },
  {
    id: "cdb430838b7",
    name: "Inferno Mayhem",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=1950910&lang=th",
    image: "/games/demo-slots/cdb430838b7.webp",
  },
  {
    id: "ce34839a91c",
    name: "Zombie Blasters",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=2075272&lang=th",
    image: "/games/demo-slots/ce34839a91c.webp",
  },
  {
    id: "c49242dfa9c",
    name: "Super Wildrix",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=2040102&lang=th",
    image: "/games/demo-slots/c49242dfa9c.webp",
  },
  {
    id: "cfc78ac95ec",
    name: "Reel Royale Showdown",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=2058347&lang=th",
    image: "/games/demo-slots/cfc78ac95ec.webp",
  },
  {
    id: "c3e364930f7",
    name: "Speed Winner",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=127&lang=th",
    image: "/games/demo-slots/c3e364930f7.webp",
  },
  {
    id: "c449ac5c717",
    name: "Cash Mania",
    provider: "PG Soft",
    url: "https://public.pg-demo.com/demo/?gi=1682240&lang=th",
    image: "/games/demo-slots/c449ac5c717.webp",
  },
  {
    id: "c3fbb79db75",
    name: "Gates of Olympus",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/gs2c/openGame.do?gameSymbol=vs20olympgate&lang=th&cur=USD&jurisdiction=99",
    image: "/games/demo-slots/c3fbb79db75.webp",
  },
  {
    id: "cccba61b4d4",
    name: "Gates of Olympus 1000",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/gs2c/openGame.do?lang=th&cur=USD&websiteUrl=https%3A%2F%2Fclienthub.pragmaticplay.com%2F&gcpif=2273&gameSymbol=vs20olympx&jurisdiction=99&lobbyUrl=https://clienthub.pragmaticplay.com/slots/game-library/",
    image: "/games/demo-slots/cccba61b4d4.webp",
  },
  {
    id: "c59b9f87be2",
    name: "Sweet Bonanza",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/gs2c/openGame.do?gameSymbol=vs20fruitsw&lang=th&cur=USD&jurisdiction=99",
    image: "/games/demo-slots/c59b9f87be2.webp",
  },
  {
    id: "c6eef4554f8",
    name: "Sweet Bonanza 1000",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/gs2c/openGame.do?lang=th&cur=USD&gcpif=2273&gameSymbol=vs20fruitswx&jurisdiction=99",
    image: "/games/demo-slots/c6eef4554f8.webp",
  },
  {
    id: "cf7edff2817",
    name: "Starlight Princess",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/gs2c/openGame.do?lang=th&cur=EUR&gameSymbol=vs20starlight",
    image: "/games/demo-slots/cf7edff2817.webp",
  },
  {
    id: "c7d755f5171",
    name: "Starlight Princess 1000",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/gs2c/openGame.do?lang=th&cur=USD&jurisdiction=99&gameSymbol=vs20starlightx",
    image: "/games/demo-slots/c7d755f5171.webp",
  },
  {
    id: "cd8752fd029",
    name: "Sugar Rush",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/hub-demo/openGame.do?lang=th&cur=USD&gcpif=2264&gameSymbol=vs20sugarrush&jurisdiction=99",
    image: "/games/demo-slots/cd8752fd029.webp",
  },
  {
    id: "cfe68c9b1b9",
    name: "Sugar Rush 1000",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/gs2c/openGame.do?gameSymbol=vs20sugarrushx&lang=th&cur=USD&jurisdiction=99",
    image: "/games/demo-slots/cfe68c9b1b9.webp",
  },
  {
    id: "cd3cbf11ef6",
    name: "Big Bass Bonanza",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/gs2c/openGame.do?gameSymbol=vs10bbbonanza&lang=th&cur=USD&jurisdiction=99",
    image: "/games/demo-slots/cd3cbf11ef6.webp",
  },
  {
    id: "cde22e558e9",
    name: "Big Bass Cluster Catch",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/hub-demo/openGame.do?lang=th&cur=USD&jurisdiction=99&gameSymbol=vs10bbcluster",
    image: "/games/demo-slots/cde22e558e9.webp",
  },
  {
    id: "c6010f99d0b",
    name: "Sweet Bonanza Xmas 2500",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/hub-demo/openGame.do?lang=th&cur=USD&jurisdiction=99&gameSymbol=vs20swbxms2500",
    image: "/games/demo-slots/c6010f99d0b.webp",
  },
  {
    id: "cb1c757a622",
    name: "Gates of Olympus 2500",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/gs2c/openGame.do?jurisdiction=99&lang=th&cur=EUR&gameSymbol=vs20olympmmd",
    image: "/games/demo-slots/cb1c757a622.webp",
  },
  {
    id: "ce159645c35",
    name: "Sweet Bonanza 2500",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/gs2c/openGame.do?jurisdiction=99&lang=th&cur=EUR&gameSymbol=vs20swbon2500",
    image: "/games/demo-slots/ce159645c35.webp",
  },
  {
    id: "c59817c5b24",
    name: "Wild West Standoff",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/gs2c/openGame.do?lang=th&cur=USD&jurisdiction=99&gameSymbol=vswayswilddoff",
    image: "/games/demo-slots/c59817c5b24.webp",
  },
  {
    id: "cc81f896667",
    name: "Gates of Olympus Super Scatter Dice",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/gs2c/openGame.do?jurisdiction=99&lang=th&cur=EUR&gameSymbol=vs20olymssd",
    image: "/games/demo-slots/cc81f896667.webp",
  },
  {
    id: "cdd4aaf62c4",
    name: "Starlight Princess Oranje Jackpot",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/gs2c/openGame.do?lang=th&cur=USD&jurisdiction=99&gameSymbol=vsprg20stprjp",
    image: "/games/demo-slots/cdd4aaf62c4.webp",
  },
  {
    id: "cc637a746ba",
    name: "Wonders of Aztec",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/gs2c/openGame.do?lang=th&cur=USD&jurisdiction=99&gameSymbol=vs20gtsparta",
    image: "/games/demo-slots/cc637a746ba.webp",
  },
  {
    id: "c3e422c7a1c",
    name: "Forever Split Megaways",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/gs2c/openGame.do?jurisdiction=99&lang=th&cur=EUR&gameSymbol=vswaysmgrmgw",
    image: "/games/demo-slots/c3e422c7a1c.webp",
  },
  {
    id: "cc756bff788",
    name: "Sweet Rush Fiesta",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/gs2c/openGame.do?jurisdiction=99&lang=th&cur=EUR&gameSymbol=vsrar20swfies",
    image: "/games/demo-slots/cc756bff788.webp",
  },
  {
    id: "ca43d10a16a",
    name: "Freya 1000",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/gs2c/openGame.do?jurisdiction=99&lang=th&cur=EUR&gameSymbol=vs10freya",
    image: "/games/demo-slots/ca43d10a16a.webp",
  },
  {
    id: "cc7ed92f071",
    name: "Sugar Megarush",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/gs2c/openGame.do?lang=th&cur=USD&jurisdiction=99&gameSymbol=vs20mgsugarush",
    image: "/games/demo-slots/cc7ed92f071.webp",
  },
  {
    id: "c0057b6a0ba",
    name: "Ra vs Osiris",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/gs2c/openGame.do?jurisdiction=99&lang=th&cur=EUR&gameSymbol=vs15raos",
    image: "/games/demo-slots/c0057b6a0ba.webp",
  },
  {
    id: "cd9ce210f15",
    name: "The Dog Mansion Royal Hunt",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/gs2c/openGame.do?lang=th&cur=USD&jurisdiction=99&gameSymbol=vsrar20dogmrh",
    image: "/games/demo-slots/cd9ce210f15.webp",
  },
  {
    id: "c09cfff9a9d",
    name: "Sweet Fiesta Super Scatter",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/gs2c/openGame.do?lang=th&cur=USD&jurisdiction=99&gameSymbol=vsrar20fiesup",
    image: "/games/demo-slots/c09cfff9a9d.webp",
  },
  {
    id: "cc83d0df044",
    name: "Chronos Sands of Eternity",
    provider: "Pragmatic Play",
    url: "https://d3pvfi6m7bxu71.cloudfront.net/gs2c/openGame.do?lang=th&cur=USD&jurisdiction=99&gameSymbol=vs20clock",
    image: "/games/demo-slots/cc83d0df044.webp",
  },
  {
    id: "c97348ca5aa",
    name: "Roma X",
    provider: "JILI",
    url: "https://jiligames.com/PlusTrial/102/th-TH",
    image: "/games/demo-slots/c97348ca5aa.webp",
  },
  {
    id: "cbec0570fec",
    name: "Super Ace",
    provider: "JILI",
    url: "https://jiligames.com/PlusTrial/49/th-TH",
    image: "/games/demo-slots/cbec0570fec.webp",
  },
  {
    id: "ca655c99cac",
    name: "Golden Empire",
    provider: "JILI",
    url: "https://jiligames.com/PlusTrial/103/th-TH",
    image: "/games/demo-slots/ca655c99cac.webp",
  },
  {
    id: "c60da6b543d",
    name: "Boxing King",
    provider: "JILI",
    url: "https://jiligames.com/PlusTrial/77/th-TH",
    image: "/games/demo-slots/c60da6b543d.webp",
  },
  {
    id: "cf14a811fd8",
    name: "Money Coming",
    provider: "JILI",
    url: "https://jiligames.com/PlusTrial/51/th-TH",
    image: "/games/demo-slots/cf14a811fd8.webp",
  },
  {
    id: "c80b7b553a6",
    name: "Crazy 777",
    provider: "JILI",
    url: "https://jiligames.com/PlusTrial/81/th-TH",
    image: "/games/demo-slots/c80b7b553a6.webp",
  },
  {
    id: "c93b72d81fa",
    name: "Fortune Gems",
    provider: "JILI",
    url: "https://jiligames.com/PlusTrial/109/th-TH",
    image: "/games/demo-slots/c93b72d81fa.webp",
  },
  {
    id: "c7c346906ab",
    name: "Fortune Gems 2",
    provider: "JILI",
    url: "https://jiligames.com/PlusTrial/223/th-TH",
    image: "/games/demo-slots/c7c346906ab.webp",
  },
  {
    id: "cd9ee7c0bc0",
    name: "Fortune Garuda 1000",
    provider: "JILI",
    url: "https://jiligames.com/PlusTrial/807/th-TH",
    image: "/games/demo-slots/cd9ee7c0bc0.webp",
  },
  {
    id: "c1a66b32fbc",
    name: "Charge Buffalo",
    provider: "JILI",
    url: "https://jiligames.com/PlusTrial/47/th-TH",
    image: "/games/demo-slots/c1a66b32fbc.webp",
  },
  {
    id: "c57f988a357",
    name: "Jungle King",
    provider: "JILI",
    url: "https://jiligames.com/PlusTrial/16/th-TH",
    image: "/games/demo-slots/c57f988a357.webp",
  },
  {
    id: "cfdbf622ea8",
    name: "Mega Ace",
    provider: "JILI",
    url: "https://jiligames.com/PlusTrial/134/th-TH",
    image: "/games/demo-slots/cfdbf622ea8.webp",
  },
  {
    id: "c0ab8de5872",
    name: "Coin Shift",
    provider: "JILI",
    url: "https://jiligames.com/PlusTrial/889/th-TH",
    image: "/games/demo-slots/c0ab8de5872.webp",
  },
  {
    id: "c759c4ca18e",
    name: "Fortune Skull 500",
    provider: "JILI",
    url: "https://jiligames.com/PlusTrial/882/th-TH",
    image: "/games/demo-slots/c759c4ca18e.webp",
  },
  {
    id: "c8d7a56c9ff",
    name: "3 Crown Frogs",
    provider: "JILI",
    url: "https://jiligames.com/PlusTrial/791/th-TH",
    image: "/games/demo-slots/c8d7a56c9ff.webp",
  },
  {
    id: "c6fa0a6f2e6",
    name: "Eye Strike 2",
    provider: "JILI",
    url: "https://jiligames.com/PlusTrial/872/th-TH",
    image: "/games/demo-slots/c6fa0a6f2e6.webp",
  },
  {
    id: "cac8b216aa8",
    name: "Fortune Coins Mystery Door",
    provider: "JILI",
    url: "https://jiligames.com/PlusTrial/808/th-TH",
    image: "/games/demo-slots/cac8b216aa8.webp",
  },
  {
    id: "c9efaf13b38",
    name: "X500 Hot",
    provider: "JILI",
    url: "https://jiligames.com/PlusTrial/877/th-TH",
    image: "/games/demo-slots/c9efaf13b38.webp",
  },
  {
    id: "cc2caa33724",
    name: "Croesus Curse",
    provider: "JILI",
    url: "https://jiligames.com/PlusTrial/787/th-TH",
    image: "/games/demo-slots/cc2caa33724.webp",
  },
  {
    id: "cb4488afb55",
    name: "Fortune Zombie Dark City Demo",
    provider: "JILI",
    url: "https://jiligames.com/PlusTrial/831/th-TH",
    image: "/games/demo-slots/cb4488afb55.webp",
  },
  {
    id: "cd86664fb0c",
    name: "Luxury Feast Hold and Win",
    provider: "BGaming",
    url: "https://demo.bgaming-network.com/play/LuxuryFeastHoldAndWin/FUN?server=demo&locale=th",
    image: "/games/demo-slots/cd86664fb0c.webp",
  },
  {
    id: "c7b83af4305",
    name: "Wild in the Box",
    provider: "BGaming",
    url: "https://demo.bgaming-network.com/play/WildInTheBox/FUN?server=demo&locale=th",
    image: "/games/demo-slots/c7b83af4305.webp",
  },
  {
    id: "ceb5b5aea01",
    name: "Wild Cash Gold",
    provider: "BGaming",
    url: "https://demo.bgaming-network.com/play/WildCashGold/FUN?server=demo&locale=th",
    image: "/games/demo-slots/ceb5b5aea01.webp",
  },
  {
    id: "c3d1d781459",
    name: "Wheel of Power",
    provider: "BGaming",
    url: "https://demo.bgaming-network.com/play/WheelOfPower/FUN?server=demo&locale=th",
    image: "/games/demo-slots/c3d1d781459.webp",
  },
  {
    id: "c2beef0d2e2",
    name: "Khonsu Merge Up",
    provider: "BGaming",
    url: "https://demo.bgaming-network.com/play/KhonsuMergeUp/FUN?server=demo&locale=th",
    image: "/games/demo-slots/c2beef0d2e2.webp",
  },
  {
    id: "ce4982cc036",
    name: "Joker Mask",
    provider: "BGaming",
    url: "https://demo.bgaming-network.com/play/JokerMask/FUN?server=demo&locale=th",
    image: "/games/demo-slots/ce4982cc036.webp",
  },
  {
    id: "cfe533e5534",
    name: "Gift Rush Merge Up",
    provider: "BGaming",
    url: "https://demo.bgaming-network.com/play/GiftRushMergeUp/FUN?server=demo&locale=th",
    image: "/games/demo-slots/cfe533e5534.webp",
  },
  {
    id: "c02842b828b",
    name: "Formula X10000",
    provider: "BGaming",
    url: "https://demo.bgaming-network.com/play/FormulaX10000/FUN?server=demo&locale=th",
    image: "/games/demo-slots/c02842b828b.webp",
  },
  {
    id: "c91ee43b8d9",
    name: "El Frog X-Mas Cruise",
    provider: "BGaming",
    url: "https://demo.bgaming-network.com/play/ElFrogXmasCruise/FUN?server=demo&locale=th",
    image: "/games/demo-slots/c91ee43b8d9.webp",
  },
  {
    id: "ccd3edd14f3",
    name: "Bling Blitz Power Nudge",
    provider: "BGaming",
    url: "https://demo.bgaming-network.com/play/BlingBlitzPowerNudge/FUN?server=demo&locale=th",
    image: "/games/demo-slots/ccd3edd14f3.webp",
  },
  {
    id: "c4c1e0e8039",
    name: "Black Friday Madness",
    provider: "BGaming",
    url: "https://demo.bgaming-network.com/play/BlackFridayMadness/FUN?server=demo&locale=th",
    image: "/games/demo-slots/c4c1e0e8039.webp",
  },
  {
    id: "c1a7e8e692e",
    name: "Witchcraft Riches",
    provider: "BGaming",
    url: "https://demo.bgaming-network.com/play/WitchcraftRiches/FUN?server=demo&locale=th",
    image: "/games/demo-slots/c1a7e8e692e.webp",
  },
  {
    id: "cf12f3ae0fa",
    name: "Book of Hidden Tombs",
    provider: "BGaming",
    url: "https://demo.bgaming-network.com/play/BookOfHiddenTombs/FUN?server=demo&locale=th",
    image: "/games/demo-slots/cf12f3ae0fa.webp",
  },
  {
    id: "cd2dd2ce61d",
    name: "Stars & Stripes Hold and Win",
    provider: "BGaming",
    url: "https://demo.bgaming-network.com/play/StarsAndStripesHoldAndWin/FUN?server=demo&locale=th",
    image: "/games/demo-slots/cd2dd2ce61d.webp",
  },
  {
    id: "cff3edd27ba",
    name: "Yokai",
    provider: "BGaming",
    url: "https://demo.bgaming-network.com/play/Yokai/FUN?server=demo&locale=th",
    image: "/games/demo-slots/cff3edd27ba.webp",
  },
];

export const DEMO_SLOT_PROVIDERS: readonly DemoSlotProvider[] = [
  "PG Soft",
  "Pragmatic Play",
  "JILI",
  "BGaming",
];

const byId = new Map(DEMO_SLOTS.map((slot) => [slot.id, slot]));

/** Route lookup for `/games/demo-slots/[gameId]`; unknown ids render the 404 page. */
export function getDemoSlot(id: string): DemoSlot | undefined {
  return byId.get(id);
}

/** How many games each provider contributes — shown on the lobby filter chips. */
export function demoSlotCounts(): Record<DemoSlotProvider, number> {
  const counts: Record<DemoSlotProvider, number> = {
    "PG Soft": 0,
    "Pragmatic Play": 0,
    JILI: 0,
    BGaming: 0,
  };
  for (const slot of DEMO_SLOTS) counts[slot.provider] += 1;
  return counts;
}
