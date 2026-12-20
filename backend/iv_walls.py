"""Volatility range snapshots, using completed daily bars and prior-day volatility proxies."""
from datetime import datetime, time
from math import isfinite
from zoneinfo import ZoneInfo


SYMBOLS = {
    "SPY": ("SPY", "^VIX"), "SPX": ("^GSPC", "^VIX"),
    "QQQ": ("QQQ", "^VXN"), "NDX": ("^NDX", "^VXN"),
    "ES": ("ES=F", "^VIX"), "NQ": ("NQ=F", "^VXN"),
}
ET = ZoneInfo("America/New_York")


def _number(value):
    try:
        n = float(value)
        return n if isfinite(n) else None
    except (TypeError, ValueError):
        return None


def _day(index):
    # Yahoo daily bars are labeled with the exchange's session date.
    return index.date()


def completed_rows(frame, now, cutoff):
    """Exclude today's partial bar until the chosen exchange cutoff."""
    rows = {}
    for index, row in frame.iterrows():
        day = _day(index)
        if day > now.date() or (day == now.date() and now.time() < cutoff):
            continue
        close = _number(row.get("Close"))
        if close is None or close <= 0:
            continue
        rows[day.isoformat()] = {
            "date": day.isoformat(), "close": close,
            "high": _number(row.get("High")), "low": _number(row.get("Low")),
        }
    return rows


def get_iv_snapshot(symbol, now=None, ticker_factory=None):
    """Retrieve a research snapshot; never silently substitute example values."""
    if symbol not in SYMBOLS:
        raise ValueError("Unsupported symbol")
    if ticker_factory is None:
        import yfinance as yf
        ticker_factory = yf.Ticker
    now = (now or datetime.now(ET)).astimezone(ET)
    ticker, proxy = SYMBOLS[symbol]
    instrument = ticker_factory(ticker)
    futures = symbol in ("ES", "NQ")
    # Daily futures closes are provider settlement/session proxies, not cash-close prints.
    price_rows = completed_rows(
        instrument.history(period="1y", interval="1d", auto_adjust=False),
        now, time(17, 0) if futures else time(16, 0),
    )
    proxy_rows = completed_rows(
        ticker_factory(proxy).history(period="1y", interval="1d", auto_adjust=False),
        now, time(16, 15),
    )
    bars = []
    for day in sorted(price_rows):
        price = price_rows[day]
        iv = proxy_rows.get(day, {}).get("close")
        bars.append({**price, "iv": iv})
    if len(bars) < 21:
        raise RuntimeError("Insufficient completed daily bars")
    spot, spot_time = None, None
    try:
        recent = instrument.history(period="1d", interval="1m", auto_adjust=False, prepost=True)
        if not recent.empty:
            closes = recent["Close"].dropna()
            if not closes.empty:
                spot = _number(closes.iloc[-1])
                spot_time = closes.index[-1].isoformat()
    except Exception:
        # Range data remains usable; no invented spot or time.
        pass
    return {
        "symbol": symbol, "ticker": ticker, "proxy": proxy.lstrip("^"),
        "source": "Yahoo Finance via yfinance (may be delayed)",
        "reference_kind": "Provider daily futures close (not 16:00 ET cash close)" if futures
        else "Unadjusted daily cash close",
        "retrieved_at": now.isoformat(), "spot": spot, "spot_time": spot_time,
        "bars": bars,
    }
