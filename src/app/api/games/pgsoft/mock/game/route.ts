export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/games/pgsoft/mock/game — the SANDBOX provider client. A small
 * self-contained 3x3 slot (original art-free design, not a PG Soft game) that
 * speaks the exact seamless-wallet contract the real provider uses: in real
 * mode every spin debits and credits through /api/games/pgsoft/callback with
 * provider transaction ids; in demo mode it plays on local credits and never
 * touches the wallet. With live credentials configured, the launch route
 * serves the provider's own game URL instead of this page.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const session = searchParams.get("session") ?? "";
  const mode = searchParams.get("mode") === "real" ? "real" : "demo";
  const game = (searchParams.get("game") ?? "pgsoft").replace(/[^a-z0-9-]/gi, "");
  if (!/^[a-zA-Z0-9_-]{16,100}$/.test(session)) {
    return new Response("invalid session", { status: 400 });
  }
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sandbox provider · ${game}</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; margin: 0; }
  body { font-family: "Segoe UI", system-ui, sans-serif; background: radial-gradient(120% 80% at 50% -10%, #1c2c4e, #0a1122 70%); color: #f4efdd; min-height: 100vh; display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 14px; }
  .tag { font-size: 11px; letter-spacing: .12em; text-transform: uppercase; background: rgba(255,190,70,.16); border: 1px solid rgba(255,190,70,.45); color: #ffe1a0; padding: 5px 12px; border-radius: 999px; }
  h1 { font-size: 18px; color: #ffd75e; letter-spacing: .06em; }
  .machine { width: min(92vw, 330px); background: linear-gradient(165deg, #14223e, #0c1526); border: 1px solid rgba(212,175,55,.4); border-radius: 18px; padding: 12px; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .cell { aspect-ratio: 1; border-radius: 12px; background: linear-gradient(170deg, #0d1730, #091020); border: 1px solid rgba(122,150,210,.25); display: grid; place-items: center; font-size: 34px; font-weight: 900; }
  .cell.win { border-color: #ffd75e; box-shadow: 0 0 18px rgba(255,215,94,.55); color: #ffe9a8; }
  .bar { width: min(92vw, 330px); display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; }
  .stat { background: rgba(122,150,210,.12); border: 1px solid rgba(122,150,210,.28); border-radius: 12px; padding: 8px; text-align: center; font-size: 15px; font-variant-numeric: tabular-nums; }
  .stat small { display: block; font-size: 10px; letter-spacing: .08em; text-transform: uppercase; opacity: .65; }
  .betctl { display: flex; align-items: center; justify-content: center; gap: 10px; }
  .betctl button { width: 32px; height: 32px; border-radius: 9px; border: 1px solid rgba(212,175,55,.4); background: rgba(212,175,55,.14); color: #ffe9a8; font-size: 17px; cursor: pointer; }
  .spin { width: min(80vw, 260px); min-height: 54px; border: none; border-radius: 999px; background: linear-gradient(180deg, #ffd75e, #d9a52f); color: #211703; font-size: 19px; font-weight: 900; letter-spacing: .12em; cursor: pointer; }
  .spin:disabled { filter: grayscale(.6) brightness(.75); }
  .status { min-height: 20px; font-size: 13px; opacity: .85; text-align: center; max-width: 330px; }
  .reduced * { animation: none !important; }
</style>
</head>
<body>
<div class="tag">Sandbox provider mock — not a PG Soft game</div>
<h1 id="title">${game} · ${mode === "real" ? "real points" : "demo credits"}</h1>
<div class="machine"><div class="grid" id="grid"></div></div>
<div class="bar">
  <div class="stat"><small>Bet</small><div class="betctl"><button id="minus" type="button">&minus;</button><strong id="bet">10</strong><button id="plus" type="button">+</button></div></div>
  <div class="stat"><small>Win</small><strong id="win">0</strong></div>
  <div class="stat"><small>${mode === "real" ? "Points" : "Demo credits"}</small><strong id="balance">&mdash;</strong></div>
</div>
<button class="spin" id="spin" type="button">SPIN</button>
<p class="status" id="status"></p>
<script>
(function () {
  "use strict";
  var SESSION = ${JSON.stringify(session)};
  var MODE = ${JSON.stringify(mode)};
  var GAME = ${JSON.stringify(game)};
  var BETS = [10, 20, 50, 100, 200, 500];
  var SYMBOLS = ["A", "K", "Q", "J", "gem", "crown", "seven", "wild"];
  var WEIGHT = { A: 155, K: 175, Q: 200, J: 230, gem: 100, crown: 65, seven: 32, wild: 27 };
  var PAY = { J: 1.5396, Q: 2.3095, K: 3.8491, A: 6.1586, gem: 11.5473, crown: 26.9437, seven: 61.5857, wild: 384.9103 };
  var TOTAL = 1000;
  var betIndex = 0, credits = 10000, busy = false;
  var el = function (id) { return document.getElementById(id); };
  var uuid = function () {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "tx-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
  };
  var rand = function () {
    var v = new Uint32Array(1);
    crypto.getRandomValues(v);
    return v[0] / 4294967296;
  };
  var draw = function () {
    var grid = [[], [], []], r, c, draw, i, acc;
    for (c = 0; c < 3; c += 1) for (r = 0; r < 3; r += 1) {
      draw = rand() * TOTAL; acc = 0;
      for (i = 0; i < SYMBOLS.length; i += 1) {
        acc += WEIGHT[SYMBOLS[i]];
        if (draw < acc) { grid[c][r] = SYMBOLS[i]; break; }
      }
    }
    return grid;
  };
  var LINES = [[[0, 0], [1, 0], [2, 0]], [[0, 1], [1, 1], [2, 1]], [[0, 2], [1, 2], [2, 2]], [[0, 0], [1, 1], [2, 2]], [[0, 2], [1, 1], [2, 0]]];
  var evaluate = function (grid) {
    var wins = [], total = 0;
    for (var li = 0; li < LINES.length; li += 1) {
      var cells = LINES[li].map(function (p) { return grid[p[0]][p[1]]; });
      var symbol = null;
      if (cells.every(function (s) { return s === "wild"; })) symbol = "wild";
      else {
        for (var si = 0; si < SYMBOLS.length; si += 1) {
          var s = SYMBOLS[si];
          if (s === "wild") continue;
          if (cells.every(function (x) { return x === s || x === "wild"; }) && cells.indexOf(s) >= 0) { symbol = s; break; }
        }
      }
      if (symbol) { wins.push({ line: li, symbol: symbol, pay: PAY[symbol] }); total += PAY[symbol]; }
    }
    return { wins: wins, pay: Math.round(total * 1e6) / 1e6 };
  };
  var paint = function (grid, winCells) {
    var html = "";
    for (var r = 0; r < 3; r += 1) for (var c = 0; c < 3; c += 1) {
      var id = c * 3 + r;
      var glyph = { A: "A", K: "K", Q: "Q", J: "J", gem: "◆", crown: "♛", seven: "7", wild: "WILD" }[grid[c][r]];
      html += '<div class="cell' + (winCells && winCells.indexOf(id) >= 0 ? " win" : "") + '">' + glyph + "</div>";
    }
    el("grid").innerHTML = html;
  };
  var setStatus = function (t) { el("status").textContent = t; };
  var render = function () {
    el("bet").textContent = BETS[betIndex];
    el("balance").textContent = MODE === "real" ? Math.round(credits).toLocaleString() : Math.round(credits).toLocaleString();
    el("spin").disabled = busy;
    el("minus").disabled = busy || betIndex === 0;
    el("plus").disabled = busy || betIndex === BETS.length - 1;
  };
  var wallet = function (action, extra) {
    var body = Object.assign({ action: action, session: SESSION, game_id: GAME }, extra || {});
    return fetch("/api/games/pgsoft/callback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json(); });
  };
  var refreshBalance = function () {
    if (MODE !== "real") return Promise.resolve();
    return wallet("get_balance").then(function (res) {
      if (res && res.errorcode === 0) credits = res.balance;
      render();
    });
  };
  var spin = function () {
    if (busy) return;
    var bet = BETS[betIndex];
    if (MODE !== "real" && credits < bet) { setStatus("Demo credits empty — reload the page for more."); return; }
    busy = true; render();
    el("win").textContent = "0";
    setStatus(MODE === "real" ? "Debiting " + bet + " points…" : "Spinning (demo)…");
    var round = uuid(), debitTxn = uuid(), creditTxn = uuid();
    var begin = MODE === "real"
      ? wallet("debit", { round_id: round, txn_id: debitTxn, amount: bet })
      : Promise.resolve({ errorcode: 0 });
    begin.then(function (res) {
      if (!res || res.errorcode !== 0) {
        busy = false; render();
        setStatus("Bet refused: " + ((res && res.message) || "wallet error"));
        return refreshBalance();
      }
      if (MODE === "real") { credits = res.balance; render(); }
      else credits -= bet;
      var grid = draw();
      var result = evaluate(grid);
      var winCells = [];
      result.wins.forEach(function (w) {
        LINES[w.line].forEach(function (p) { winCells.push(p[0] * 3 + p[1]); });
      });
      paint(grid, winCells);
      var payout = Math.floor(bet * result.pay);
      if (MODE !== "real") credits += payout;
      el("win").textContent = payout.toLocaleString();
      if (MODE !== "real") {
        busy = false; render();
        setStatus(payout > 0 ? "Win " + payout + " demo credits." : "No win — spin again.");
        return null;
      }
      setStatus(payout > 0 ? "Crediting " + payout + " points…" : "Settling round…");
      return wallet("credit", { round_id: round, txn_id: creditTxn, amount: payout }).then(function (cres) {
        if (cres && cres.errorcode === 0) {
          credits = cres.balance;
          setStatus(payout > 0 ? "Win " + payout + " points!" : "Round settled.");
        } else {
          return wallet("rollback", { round_id: round, txn_id: uuid(), txn_ref: debitTxn }).then(function () {
            setStatus("Credit failed — stake rolled back.");
            return refreshBalance();
          });
        }
        return null;
      });
    }).catch(function () {
      setStatus("Network error — rolling the stake back if needed.");
      if (MODE === "real") return wallet("rollback", { round_id: round, txn_id: uuid(), txn_ref: debitTxn }).then(refreshBalance);
      return null;
    }).then(function () {
      busy = false; render();
    });
  };
  el("spin").addEventListener("click", spin);
  el("minus").addEventListener("click", function () { if (betIndex > 0) { betIndex -= 1; render(); } });
  el("plus").addEventListener("click", function () { if (betIndex < BETS.length - 1) { betIndex += 1; render(); } });
  paint(draw(), null);
  render();
  refreshBalance();
})();
</script>
</body>
</html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
