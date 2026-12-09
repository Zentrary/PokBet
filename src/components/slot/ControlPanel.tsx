"use client";
import { has } from "@/lib/slot/features";
import { useSlotStore } from "@/lib/slot/state-store";
export function ControlPanel() {
  const s = useSlotStore(),
    active = !!s.state.bonus || s.state.freeSpins > 0 || s.state.respins > 0;
  const locked = s.busy || !!s.pending;
  const baseCost = s.bet * (has(s.config, 35) ? 2 : 1);
  const cost = active
    ? 0
    : baseCost *
      (1 +
        (s.config.ante || has(s.config, 3) ? 0.25 : 0) +
        (has(s.config, 56) ? 0.5 : 0));
  return (
    <aside className="ag-controls" aria-label="Game controls">
      <div className="ag-section-label">
        YOUR WAGER <span>20 FIXED LINES · BASE MODE</span>
      </div>
      <label htmlFor="ag-bet">
        Total bet <span>1–1,000 credits</span>
      </label>
      <div className="ag-bet-input">
        <button
          disabled={locked || active}
          onClick={() => s.setBet(s.bet / 2)}
          aria-label="Halve bet"
        >
          ½
        </button>
        <input
          id="ag-bet"
          type="number"
          min="1"
          max="1000"
          step="1"
          value={s.bet}
          disabled={locked || active}
          onChange={(e) => s.setBet(Number(e.target.value))}
        />
        <button
          disabled={locked || active}
          onClick={() => s.setBet(s.bet * 2)}
          aria-label="Double bet"
        >
          2×
        </button>
      </div>
      <div className="ag-presets">
        {[1, 10, 25, 100].map((n) => (
          <button
            key={n}
            disabled={locked || active}
            onClick={() => s.setBet(n)}
            aria-pressed={s.bet === n}
          >
            {n}
          </button>
        ))}
      </div>
      <label className="ag-check">
        <input
          type="checkbox"
          checked={s.config.ante}
          disabled={locked || active || !s.demo}
          onChange={(e) => s.setConfig({ ante: e.target.checked })}
        />
        <span>
          Ante bet <small>+25% cost · enhanced scatters</small>
        </span>
      </label>
      <button
        className="ag-spin"
        disabled={locked || !!s.state.bonus}
        onClick={() =>
          void s.run(
            s.state.respins > 0 && !s.state.freeSpins ? "respin" : "spin",
          )
        }
      >
        {s.busy
          ? "CONFIRMING…"
          : s.state.freeSpins
            ? `FREE SPIN · ${s.state.freeSpins} LEFT`
            : s.state.respins
              ? `RESPIN · ${s.state.respins} LEFT`
              : "SPIN"}
        <small>
          {active
            ? "NO ADDITIONAL STAKE"
            : `${cost.toFixed(2)} ${s.demo ? "DEMO CREDITS" : "POINTS"}`}
        </small>
      </button>
      {s.pending && !s.busy && (
        <button
          className="ag-button"
          onClick={() => void s.run(s.pending!.action, s.pending!.choice)}
        >
          Retry unconfirmed request · no new wager
        </button>
      )}
      <div className="ag-buy-row">
        <button
          disabled={
            locked || active || !(has(s.config, 1) || has(s.config, 58))
          }
          onClick={() => void s.run("feature-buy")}
        >
          <span>{has(s.config, 58) ? "SUPER SPINS" : "FREE SPINS"}</span>
          <strong>{s.bet * (has(s.config, 58) ? 150 : 100)}</strong>
          <small>BUY FEATURE</small>
        </button>
        <button
          disabled={locked || active || !has(s.config, 2)}
          onClick={() => void s.run("bonus-buy")}
        >
          <span>HOLD & WIN</span>
          <strong>{s.bet * 80}</strong>
          <small>BUY BONUS</small>
        </button>
      </div>
      {has(s.config, 23) && s.state.lastWin > 0 && !active && (
        <div className="ag-gamble">
          <span>Risk last win: {s.state.lastWin.toFixed(2)}</span>
          <button
            disabled={locked || s.state.gambleCount >= 3}
            onClick={() => void s.run("gamble", 0)}
          >
            Red · double
          </button>
          <button
            disabled={locked || s.state.gambleCount >= 3}
            onClick={() => void s.run("gamble", 1)}
          >
            Black · double
          </button>
        </div>
      )}
      {has(s.config, 63) && (
        <button
          className="ag-button"
          disabled={
            locked ||
            s.state.mission.spins < 10 ||
            s.state.mission.claimed ||
            active
          }
          onClick={() => void s.run("mission")}
        >
          {s.state.mission.claimed
            ? "Daily reward collected"
            : `Quest ${Math.min(10, s.state.mission.spins)}/10 · claim 25`}
        </button>
      )}
      <button
        className="ag-button"
        onClick={() => useSlotStore.setState({ featureOpen: true })}
      >
        Features, rules & paytable
      </button>
      <div className="ag-safety">
        Demo results come from the server. Targets are unverified; no return is
        guaranteed. Only wager what you can afford to lose.
      </div>
    </aside>
  );
}
