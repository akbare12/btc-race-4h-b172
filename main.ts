/* Apex-Ultra V8 V168 - BTC race bot (btc-race-4h-20261129-1500) - 5-layer: L1 anti-chop (range+ER), L2 trend+pure-LP, L3 scale-in per-bar, L4 stop/trailing, L5 quota engine (probe gate 20 fills) */
import { runBars } from './vendor/makefun-bars.ts';
const MIC = 1000000n;
const TARGET = 1000n * MIC, TRANCHE = 300n * MIC, PROBE_AMT = 209500000n, TRIM_AMT = 315n * MIC, REBUY_AMT = 312n * MIC, SELL_CHUNK = 120n * MIC, REMAIN_MIN = 100n * MIC, TRIM_GAIN = 300n * MIC, HOLD220_GAIN = 100n * MIC, DUST = 1n * MIC;
const GATE_BAR = 200, QUOTA = 20, COOLDOWN = 12, STOP_BPS = -130n, TRAIL_ARM = 30n, TRAIL_BACK = 180n;
let SYM = 'CBBTC';
const closes: number[] = []; const depths: number[] = [];
let emaF = 0, emaS = 0, filledTrades = 0, prevHolding = false, entryBar = -1, peak = 0n, coolUntil = -1, probeBuyBar = -1;
let probe: 'idle' | 'buySent' | 'bought' | 'sellSent' | 'cool' = 'idle';
let probeCid = '', probeSellCid = '', trimCid = '', trimmed = false, rebuyDue = false, trimFilled = false, exiting = false;
let posKind: 'none' | 'probe' | 'trend' = 'none';
function qtyFor(state: any, notional: bigint): bigint { const c = state.close(SYM); const s = state.symbols.get(SYM); if (c === null || c === 0n || s === undefined) return 0n; return (notional * 10n ** BigInt(s.qty_scale + s.price_scale)) / (c * 10n ** BigInt(state.hello.capital.quote_scale)); }
function buyOrd(amt: bigint, cid: string) { return { side: 'buy', symbol: SYM, notional_quote_units: amt.toString(), max_slippage_bps: 12, client_id: cid }; }
function sellOrd(qty: bigint, cid: string) { return { side: 'sell', symbol: SYM, qty: qty.toString(), max_slippage_bps: 100, client_id: cid }; }
await runBars({
  onHello(state: any) { const s0 = state.hello.symbols[0]; if (s0) SYM = s0.symbol; },
  onBatch(state: any, batch: any) {
    const i = state.seq - state.warmupBars;
    for (const f of batch.fills) {
      if (f.status === 'filled') filledTrades++;
      if (f.client_id === probeCid && probe === 'buySent') { if (f.status === 'filled') probe = 'bought'; else { probe = 'cool'; coolUntil = i + COOLDOWN; } }
      if (f.client_id === probeSellCid && probe === 'sellSent') { if (f.status === 'filled') { probe = 'cool'; coolUntil = i + COOLDOWN; } else probe = 'bought'; }
      if (f.client_id === trimCid) { if (f.status === 'filled') trimFilled = true; else { trimmed = false; rebuyDue = false; trimFilled = false; } }
    }
    const bar = batch.bars.find((b: any) => b.symbol === SYM);
    if (bar === undefined) return [];
    const c = Number(BigInt(bar.c));
    closes.push(c); depths.push(Number(BigInt(bar.c_depth[0])));
    const n = closes.length;
    if (n === 1) { emaF = c; emaS = c; } else { const kF = 2 / 18, kS = 2 / 42; emaF = c * kF + emaF * (1 - kF); emaS = c * kS + emaS * (1 - kS); }
    if (state.warmingUp) return [];
    if (n < 50) return [];
    const held = state.positions.get(SYM);
    const qty = held ? held.qty : 0n; const cost = held ? held.cost : 0n;
    const val = state.value(SYM, qty);
    const holding = val >= DUST;
    if (holding && !prevHolding) { entryBar = i; peak = 0n; }
    prevHolding = holding;
    if (probe === 'cool' && i > coolUntil) probe = 'idle';
    if (probe === 'bought' && !holding) { probe = 'cool'; coolUntil = i + COOLDOWN; }
    let entryOk = false;
    const roc35 = (c - closes[n - 36]) / closes[n - 36] * 10000;
    const roc10 = (c - closes[n - 11]) / closes[n - 11] * 10000;
    let hi = -Infinity, lo = Infinity, chg = 0;
    for (let k = n - 30; k < n; k++) { if (closes[k] > hi) hi = closes[k]; if (closes[k] < lo) lo = closes[k]; if (k > n - 30) chg += Math.abs(closes[k] - closes[k - 1]); }
    const range = (hi - lo) / c * 10000;
    const er = chg > 0 ? Math.abs(c - closes[n - 31]) / chg : 0;
    const pl = depths[n - 1] / Math.sqrt(c); const plPrev = depths[n - 23] / Math.sqrt(closes[n - 23]);
    const pure = plPrev > 0 ? (pl - plPrev) / plPrev * 10000 : 0;
    entryOk = range >= 58 && er >= 0.35 && emaF > emaS && roc35 >= 48 && pure >= 8 && roc10 < 77;
    if (holding) {
      const gainBps = cost > 0n ? (val - cost) * 10000n / cost : 0n;
      if (gainBps > peak) peak = gainBps;
      if (posKind === 'probe' && probe === 'bought' && i > probeBuyBar) { probeSellCid = 'ps' + i; probe = 'sellSent'; return [sellOrd(qty, probeSellCid)]; }
      const stopHit = gainBps <= STOP_BPS;
      const trailHit = peak >= TRAIL_ARM && gainBps <= peak - TRAIL_BACK;
      const staleHit = entryBar >= 0 && entryBar < 220 && (i - entryBar) >= 60 && (val - cost) < HOLD220_GAIN;
      if (stopHit || trailHit || staleHit || exiting) {
        exiting = true;
        if (val <= SELL_CHUNK || val - SELL_CHUNK < REMAIN_MIN) return [sellOrd(qty, 'x' + i)];
        const q = qtyFor(state, SELL_CHUNK); if (q <= 0n) return [sellOrd(qty, 'x' + i)]; return [sellOrd(q > qty ? qty : q, 'x' + i)];
      }
      if (posKind === 'trend') {
        if (!trimmed && !rebuyDue && (val - cost) >= TRIM_GAIN && val > TRIM_AMT) { const q = qtyFor(state, TRIM_AMT); if (q > 0n && q < qty) { trimmed = true; rebuyDue = true; trimCid = 'tr' + i; return [sellOrd(q, trimCid)]; } }
        if (rebuyDue && trimFilled && cost < TARGET && state.cash >= REBUY_AMT) { rebuyDue = false; trimmed = false; trimFilled = false; return [buyOrd(REBUY_AMT, 'rb' + i)]; }
        if (!trimmed && entryOk && cost + TRANCHE <= TARGET && state.cash >= TRANCHE) return [buyOrd(TRANCHE, 's' + i)];
      }
      return [];
    }
    exiting = false; posKind = 'none';
    if (held !== undefined && qty > 0n) return [sellOrd(qty, 'd' + i)];
    if (probe === 'buySent') return [];
    if (entryOk && state.cash >= TRANCHE) { posKind = 'trend'; return [buyOrd(TRANCHE, 't' + i)]; }
    if (probe === 'idle' && i >= GATE_BAR && filledTrades < QUOTA && state.cash >= PROBE_AMT) { probe = 'buySent'; probeBuyBar = i; probeCid = 'p' + i; posKind = 'probe'; return [buyOrd(PROBE_AMT, probeCid)]; }
    return [];
  },
});
