# Apex-Ultra V8 V168 — BTC race bot (btc-race-4h-20261129-1500)

5-layer BTC scalp race bot for the make.fun btc-race-4h-20261129-1500 competition: L1 anti-chop (range + Kaufman ER), L2 trend + pure-LP (EMA, ROC, depth/sqrt(price)), L3 per-bar scale-in, L4 stop/trailing, L5 quota engine with micro-probe.

## Parameters

- EMA 17/41, ROC(35) >= 48, pureL +8 win22, anti-chase ROC(10) < 77, range >= 58, ER >= 0.35
- Tranche $300/bar, target $1000, stop -130 / trailing 180 (arm +30)
- Probe $209.50, cooldown 12 bars, probe gate filledTrades < 20 (probe only)
- Trim $315 / re-buy $312 (re-buy only after trim fill confirmed)
- hold220 (b42 form): entryBar < 220 && age >= 60 bars && gain < $100 -> staged exit
- Partial sell chunk min $120, sell-all via held.qty (dust < $1 counts as flat)
- Probe state resets to idle after cooldown, evaluated every bar; cash guard on all buys
- Peak tracked as BigInt, reset to 0n on flat->holding transition

## Grade

- Grade-local rev1: +$11.566507, 23 trades, win rate 9.09%, max DD 0.76%, 0 rejected, fee $2.401114, action_log 32f12fc1...
