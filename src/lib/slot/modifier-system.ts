import { has } from "./features";
import { choose, REGULAR } from "./math-model";
import type { Config, Event, GameState, Grid, Random, SymbolId } from "./types";
export function applyModifiers(
  input: Grid,
  state: GameState,
  config: Config,
  rng: Random,
  events: Event[],
): Grid {
  const grid = structuredClone(input);
  const run = (id: number, mutate: () => void) => {
    if (has(config, id)) {
      mutate();
      events.push({ feature: id, text: `Modifier ${id} applied` });
    }
  };
  const cell = (): [number, number] => {
    const x = Math.floor(rng() * 5);
    return [x, Math.floor(rng() * grid[x].length)];
  };
  const fillLine = (s: SymbolId) =>
    grid.forEach((col) => {
      col[Math.min(1, col.length - 1)] = s;
    });
  // Megaways/multiway/cluster/dual conflict with fixed 20-line 5×3 rules.
  // Their explicit optional modes replace the base evaluator, never silently mix it.
  run(20, () => {
    if (grid.some((c) => c.includes("Sun")) || config.force === 20)
      grid.forEach((c) => {
        while (c.length < 4) c.push(choose(REGULAR, rng));
      });
  });
  run(40, () =>
    grid.forEach((c) => {
      while (c.length < 5) c.push(choose(REGULAR, rng));
    }),
  );
  run(21, () => grid.forEach((c) => c.push(choose(REGULAR, rng))));
  run(33, () => {
    const [x, y] = cell();
    grid[x].splice(y, 0, grid[x][y]);
  });
  run(42, () => grid.forEach((c) => c.splice(1, 0, c[1])));
  run(31, () => {
    const [x, y] = cell();
    grid[x][(y + 1) % grid[x].length] = grid[x][y];
  });
  run(32, () => {
    const target = grid[0][1];
    if (REGULAR.includes(target)) {
      grid[1][1] = target;
      grid[2][1] = target;
      grid[3][1] = target;
      grid[4].unshift(grid[4].pop()!);
      grid[4][1] = target;
    }
  });
  run(34, () => {
    const target = choose(REGULAR, rng);
    grid.forEach((c) =>
      c.forEach((s, y) => {
        if (s === target) c[y] = "Eagle";
      }),
    );
  });
  run(37, () => {
    for (let x = 1; x < 4; x++)
      for (let y = 0; y < Math.min(3, grid[x].length); y++)
        grid[x][y] = "Eagle";
  });
  run(43, () => {
    const target = choose(REGULAR.slice(0, -1), rng);
    const upgraded = REGULAR[REGULAR.indexOf(target) + 1];
    grid.forEach((c) =>
      c.forEach((s, y) => {
        if (s === target) c[y] = upgraded;
      }),
    );
  });
  run(44, () =>
    grid.forEach((c) =>
      c.forEach((s, y) => {
        if (s === "J") c[y] = "Jaguar";
      }),
    ),
  );
  run(47, () => {
    const [x, y] = cell();
    const s = grid[x][y];
    grid[x].fill(s);
  });
  run(15, () => {
    const symbol = choose(REGULAR, rng);
    for (let i = 0; i < 4; i++) {
      const [x, y] = cell();
      grid[x][y] = symbol;
    }
    events.push({ feature: 15, text: `Mystery tablets reveal ${symbol}` });
  });
  run(14, () => {
    for (let i = 0; i < 3; i++) {
      const [x, y] = cell();
      grid[x][y] = "Mask";
    }
  });
  if (
    (has(config, 11) && state.freeSpins > 0) ||
    has(config, 45) ||
    (has(config, 46) && state.respins > 0)
  )
    for (const [x, y] of state.sticky) if (grid[x]?.[y]) grid[x][y] = "Mask";
  if (has(config, 12)) {
    for (const [x, y] of state.walking)
      if (x > 0 && grid[x - 1]?.[y]) grid[x - 1][y] = "Mask";
    events.push({ feature: 12, text: "Walking Masks move one reel left" });
  }
  run(10, () => {
    if (config.force === 10) grid[2][1] = "Mask";
    grid.forEach((c) => {
      if (c.includes("Mask")) c.fill("Mask");
    });
  });
  run(59, () => {
    if (config.force === 59) grid[0][0] = "Sun";
    const x = grid.findIndex((c) => c.includes("Sun"));
    if (x >= 0) grid[x].fill("Sun");
  });
  run(38, () => {
    const choice = Math.floor(rng() * 3);
    if (choice === 0) {
      const [x, y] = cell();
      grid[x][y] = "Mask";
    } else if (choice === 1) {
      grid[4][1] = grid[0][1];
    } else
      grid.forEach((c) =>
        c.forEach((s, y) => {
          if (s === "10") c[y] = "Snake";
        }),
      );
  });
  if (has(config, 65) && (state.seq % 5 === 0 || config.force === 65)) {
    const [x, y] = cell();
    grid[x].fill("Mask");
    events.push({
      feature: 65,
      text: `Feature drop: reel ${x + 1} is wild (cell ${y + 1})`,
    });
  }
  // Server-only feature showcase makes rare mechanics inspectable without paid spins.
  if (config.force !== null) {
    const f = config.force;
    if ([8, 16, 57, 59].includes(f))
      for (let x = 0; x < 3; x++) grid[x][0] = "Sun";
    if ([18, 19, 24, 28, 29, 64].includes(f)) {
      for (let x = 0; x < 5; x++) grid[x][0] = "Coin";
      grid[0][1] = "Coin";
      if (f === 19) grid[2][1] = "Mask";
    }
    if (f === 17) {
      grid[0][0] = "Sun";
      grid[1][0] = "Sun";
      for (let x = 2; x < 5; x++)
        grid[x] = grid[x].map((s) => (s === "Sun" ? "J" : s));
    }
    if (f === 25) fillLine("Eagle");
    if ([11, 12, 45, 46].includes(f)) grid[2][1] = "Mask";
    if ([4, 13, 23, 30, 36, 41, 48, 49, 50, 51, 55, 70].includes(f)) {
      fillLine("Jaguar");
      if (f === 13) grid[2][1] = "Mask";
    }
    if (f === 5) {
      for (let x = 0; x < 3; x++)
        for (let y = 0; y < 2; y++) grid[x][y] = "Snake";
    }
    if (f === 7) {
      for (let x = 0; x < 4; x++)
        for (let y = 0; y < 2; y++) grid[x][y] = "Jaguar";
    }
    if (f === 9 || f === 6) fillLine("Snake");
    if (f === 22) {
      grid[4][0] = "Eagle";
      grid[3][0] = "Eagle";
      grid[2][0] = "Eagle";
    }
  }
  const wilds: [number, number][] = [];
  grid.forEach((c, x) =>
    c.forEach((s, y) => {
      if (s === "Mask") wilds.push([x, y]);
    }),
  );
  if (has(config, 11) || has(config, 45) || has(config, 46)) {
    state.sticky = wilds.slice(0, 8);
    for (const id of [11, 45, 46])
      if (has(config, id))
        events.push({
          feature: id,
          text: `${state.sticky.length} persistent Masks stored`,
        });
  }
  if (has(config, 12)) state.walking = wilds.slice(0, 6);
  return grid;
}
