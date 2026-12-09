"use client";
import { useState } from "react";
import { Modal } from "@/components/ui";
import { FEATURES } from "@/lib/slot/features";
import { useSlotStore } from "@/lib/slot/state-store";
import { MODEL_SCALE, SYMBOLS, type Action } from "@/lib/slot/types";
import { COLOURS, GLYPHS } from "./art";
const paytable = [
  [3, 8, 20],
  [4, 10, 25],
  [5, 12, 30],
  [6, 15, 40],
  [8, 20, 60],
  [12, 40, 120],
  [20, 80, 300],
  [30, 150, 800],
  [30, 150, 800],
];
export function FeatureModal() {
  const s = useSlotStore(),
    [query, setQuery] = useState(""),
    [tab, setTab] = useState<"features" | "rules" | "paytable">("features");
  const [hiddenBonus, setHiddenBonus] = useState(false);
  const bonus = s.state.bonus,
    locked =
      s.busy ||
      !!s.pending ||
      !!bonus ||
      s.state.freeSpins > 0 ||
      s.state.respins > 0;
  const act = (action: Action, choice?: number) => {
    setHiddenBonus(false);
    void s.run(action, choice);
  };
  return (
    <>
      {bonus && hiddenBonus && (
        <button
          className="ag-return-bonus ag-button"
          onClick={() => setHiddenBonus(false)}
        >
          Return to {bonus.type} bonus
        </button>
      )}
      <Modal
        wide
        label={bonus ? `${bonus.type} bonus` : "Aztec Gold feature guide"}
        open={(!!bonus && !hiddenBonus) || s.featureOpen}
        onClose={() => {
          if (bonus) setHiddenBonus(true);
          useSlotStore.setState({ featureOpen: false });
        }}
      >
        <div className="ag-modal">
          {bonus && !hiddenBonus ? (
            <>
              <p className="ag-eyebrow">THE TEMPLE VAULT</p>
              <h2>{bonus.type.toUpperCase()} BONUS</h2>
              <div className="ag-bonus-stats">
                <span>Level {bonus.level}</span>
                <strong>{bonus.total.toFixed(2)} unbanked</strong>
                <span>{bonus.remaining} remaining</span>
              </div>
              {bonus.type === "pick" && (
                <div className="ag-pick-grid">
                  {Array.from({ length: 9 }, (_, i) => {
                    const selected = bonus.picked.indexOf(i);
                    return (
                      <button
                        key={i}
                        disabled={s.busy || !!s.pending || selected >= 0}
                        onClick={() => act("pick", i)}
                        aria-label={`Pick tablet ${i + 1}`}
                      >
                        {selected >= 0
                          ? bonus.prizes[selected].toFixed(0)
                          : "◆"}
                      </button>
                    );
                  })}
                </div>
              )}
              {bonus.type === "hold" && (
                <>
                  <div className="ag-hold-grid">
                    {Array.from({ length: 15 }, (_, i) => {
                      const c = bonus.held.find(
                        (v) => v.reel === i % 5 && v.row === Math.floor(i / 5),
                      );
                      return (
                        <div key={i} className={c ? "held" : ""}>
                          {c ? c.value.toFixed(0) : "·"}
                        </div>
                      );
                    })}
                  </div>
                  <button
                    className="ag-spin"
                    disabled={s.busy || !!s.pending}
                    onClick={() => act("respin")}
                  >
                    RESPIN LOCKED COINS
                  </button>
                </>
              )}
              {bonus.type === "wheel" && (
                <>
                  <div className="ag-wheel" aria-hidden="true">
                    <span>☀</span>
                  </div>
                  <p>Wheel: 1× · 2× · 3× · 5× · 8× · 10× · 25× · 100×</p>
                  <button
                    className="ag-spin"
                    disabled={s.busy || !!s.pending}
                    onClick={() => act("wheel")}
                  >
                    SPIN BONUS WHEEL
                  </button>
                </>
              )}
              {bonus.type === "ladder" && (
                <>
                  <div className="ag-ladder">
                    {[5, 4, 3, 2, 1].map((n) => (
                      <div
                        key={n}
                        className={bonus.level === n ? "active" : ""}
                      >
                        RUNG {n} · {(bonus.stake * 2 ** n).toFixed(0)}
                      </div>
                    ))}
                  </div>
                  <p>72% chance to climb. A trap loses the unbanked bonus.</p>
                  <button
                    className="ag-spin"
                    disabled={s.busy || !!s.pending}
                    onClick={() => act("climb")}
                  >
                    CLIMB NEXT RUNG
                  </button>
                </>
              )}
              {(bonus.type === "hold" || bonus.type === "ladder") &&
                (s.config.enabled.includes(55) || s.config.force === 55) && (
                  <button
                    className="ag-button"
                    disabled={s.busy || !!s.pending}
                    onClick={() => act("cashout")}
                  >
                    Bank {bonus.total.toFixed(2)} now
                  </button>
                )}
              {s.error && <p role="alert">{s.error}</p>}
              {s.pending && !s.busy && (
                <button
                  className="ag-button"
                  onClick={() =>
                    void s.run(s.pending!.action, s.pending!.choice)
                  }
                >
                  Retry same bonus action
                </button>
              )}
            </>
          ) : (
            <>
              <p className="ag-eyebrow">AZTEC GOLD · FIELD GUIDE</p>
              <h2>Inside the temple</h2>
              <div className="ag-tabs">
                {(["features", "rules", "paytable"] as const).map((t) => (
                  <button
                    key={t}
                    aria-pressed={tab === t}
                    onClick={() => setTab(t)}
                  >
                    {t}
                  </button>
                ))}
              </div>
              {tab === "features" && (
                <>
                  <p>
                    Every system below is functional in demo. Enable a mechanic,
                    or select it in the laboratory showcase. Purchased and
                    active features must finish before rules can change.
                  </p>
                  <input
                    className="ag-search"
                    placeholder="Find one of 70 systems…"
                    aria-label="Search slot features"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  <div className="ag-feature-list">
                    {FEATURES.filter((f) =>
                      `${f.id} ${f.name}`
                        .toLowerCase()
                        .includes(query.toLowerCase()),
                    ).map((f) => (
                      <label key={f.id}>
                        <input
                          type="checkbox"
                          disabled={locked || !s.demo}
                          checked={s.config.enabled.includes(f.id)}
                          onChange={(e) =>
                            s.setConfig({
                              enabled: e.target.checked
                                ? [...s.config.enabled, f.id]
                                : s.config.enabled.filter((id) => id !== f.id),
                            })
                          }
                        />
                        <span>
                          <strong>
                            {f.id}. {f.name}
                          </strong>
                          <small>{f.description}</small>
                        </span>
                      </label>
                    ))}
                  </div>
                </>
              )}
              {tab === "rules" && (
                <div className="ag-rule-copy">
                  <p>
                    Base rules: five reels, three rows, twenty fixed paylines.
                    Three or more consecutive regular symbols from the left pay
                    the listed line multiplier times total bet / 20. A Mask
                    substitutes for regular symbols only. Sun Stones and Coins
                    never substitute.
                  </p>
                  <p>
                    Alternative evaluators replace fixed paylines: clusters need
                    five orthogonally connected cells; pay-anywhere needs eight
                    matches; ways count all matching combinations on consecutive
                    reels. Megaways uses two to six rows per reel. Dual Reels
                    evaluates two independent boards. Expanded boards retain
                    twenty base row-paths unless a ways mode is selected.
                  </p>
                  <p>
                    Local wild and spotlight multipliers apply first, then
                    cascade, random, global, free-spin, ladder and xPayout. At
                    most {s.config.tuning?.cascadeDepth ?? 6} evaluations per
                    board. Gross awards across a paid round and its free
                    spins/bonuses are capped at{" "}
                    {s.config.tuning?.maxWin ?? 25000}× the unit stake.
                    Development combinations are experimental, not approved
                    real-money models.
                  </p>
                  <p>
                    Feature buy costs {s.config.tuning?.featureBuy ?? 100}× for{" "}
                    {s.config.tuning?.freeSpins ?? 10} spins; super spins cost{" "}
                    {s.config.tuning?.superBuy ?? 150}× for{" "}
                    {s.config.tuning?.superSpins ?? 8} enhanced spins; Hold &
                    Win costs {s.config.tuning?.bonusBuy ?? 80}×. Ante adds
                    {s.config.tuning?.antePercent ?? 25}%; Double Chance adds{" "}
                    {s.config.tuning?.doubleChancePercent ?? 50}%; xBet doubles
                    the unit stake and cost. Purchases can return less than
                    their price, including zero.
                  </p>
                  <p>
                    96.50% STANDARD and 97.00% BONUS_BUY are design targets, NOT
                    measured or certified RTP. Optional mechanics, volatility
                    tiers and hit tuning change the model. Real play stays
                    closed pending independent math validation, database setup
                    and explicit operator activation. Demo jackpots and
                    tournament scores are not redeemable.
                  </p>
                  <p>
                    Network errors retain the same request identifier. Use Retry
                    to recover the existing result; never place a second wager
                    to resolve an unknown first result. Daily quests and
                    tournaments reset at midnight UTC.
                  </p>
                </div>
              )}
              {tab === "paytable" && (
                <>
                  <p>
                    Variant-normalised line multipliers (total bet ÷ 20).
                    Scatters, Coins and modifiers use their separate rules.
                  </p>
                  <table className="ag-paytable">
                    <thead>
                      <tr>
                        <th>Symbol</th>
                        <th>3</th>
                        <th>4</th>
                        <th>5</th>
                      </tr>
                    </thead>
                    <tbody>
                      {SYMBOLS.slice(0, 9).map((symbol, i) => (
                        <tr key={symbol}>
                          <th style={{ color: COLOURS[symbol] }}>
                            {GLYPHS[symbol]} {symbol}
                          </th>
                          {(
                            s.config.tuning?.paytable[symbol] ?? paytable[i]
                          ).map((n, j) => (
                            <td key={j}>
                              {(
                                n *
                                (s.config.tuning?.scale ?? MODEL_SCALE)[
                                  s.config.variant
                                ]
                              ).toFixed(3)}
                              ×
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </>
          )}
        </div>
      </Modal>
    </>
  );
}
