# AI Market Terminal V3.5.6

## React Hooks crash fix
- Fixed `PositionsStrip` violating React Hooks rules by calling `useMemo` after an early return.
- `liveMap` is now memoized before the conditional return, so hook order is stable across renders.
- This resolves: `Rendered more hooks than during the previous render.` / `React has detected a change in the order of Hooks called by PositionsStrip`.

## Broker behavior
- Preserves the V3.5.5 single-broker selector (Kite OR Upstox).
