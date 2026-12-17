from typing import Any
import yfinance as yf


def _safe_float(val: Any) -> float | None:
    try:
        if val is None:
            return None
        return round(float(val), 4)
    except Exception:
        return None


def get_stock_research(symbol: str, period: str = "1mo") -> dict[str, Any]:
    ticker_symbol = symbol.strip().upper().lstrip("$")
    allowed_periods = {"5d", "1mo", "3mo", "6mo", "1y", "ytd"}
    if period not in allowed_periods:
        period = "1mo"

    try:
        ticker = yf.Ticker(ticker_symbol)
        info = ticker.info or {}
        hist = ticker.history(period=period, interval="1d")

        if hist.empty and not info.get("regularMarketPrice") and not info.get("currentPrice"):
            return {
                "status": "not_found",
                "symbol": ticker_symbol,
                "error": f"No market data found for symbol '{ticker_symbol}'.",
            }

        closes = hist["Close"].dropna().tolist() if not hist.empty else []
        dates = [idx.strftime("%Y-%m-%d") for idx in hist.index] if not hist.empty else []
        volumes = [int(v) for v in hist["Volume"].fillna(0).tolist()] if not hist.empty else []

        current_price = (
            _safe_float(info.get("currentPrice"))
            or _safe_float(info.get("regularMarketPrice"))
            or (_safe_float(closes[-1]) if closes else None)
        )
        prev_close = (
            _safe_float(info.get("previousClose"))
            or _safe_float(info.get("regularMarketPreviousClose"))
            or (_safe_float(closes[-2]) if len(closes) >= 2 else current_price)
        )

        change = None
        change_pct = None
        if current_price is not None and prev_close:
            change = round(current_price - prev_close, 2)
            change_pct = round((change / prev_close) * 100, 2)

        series = [
            {"date": d, "close": round(float(c), 2), "volume": v}
            for d, c, v in zip(dates, closes, volumes)
        ]

        raw_news = []
        try:
            raw_news = ticker.news or []
        except Exception:
            raw_news = []

        news_items = []
        for item in raw_news[:5]:
            content = item.get("content") if isinstance(item.get("content"), dict) else item
            title = content.get("title") or item.get("title")
            pub = (
                content.get("provider", {}).get("displayName")
                if isinstance(content.get("provider"), dict)
                else item.get("publisher")
            )
            link = (
                content.get("canonicalUrl", {}).get("url")
                if isinstance(content.get("canonicalUrl"), dict)
                else item.get("link")
            )
            if title:
                news_items.append(
                    {
                        "title": title,
                        "publisher": pub or "Market News",
                        "url": link or "",
                    }
                )

        return {
            "status": "ok",
            "symbol": ticker_symbol,
            "name": info.get("shortName") or info.get("longName") or ticker_symbol,
            "currency": info.get("currency", "USD"),
            "exchange": info.get("exchange", ""),
            "sector": info.get("sector", ""),
            "industry": info.get("industry", ""),
            "price": round(current_price, 2) if current_price is not None else None,
            "previous_close": round(prev_close, 2) if prev_close is not None else None,
            "change": change,
            "change_percent": change_pct,
            "day_high": _safe_float(info.get("dayHigh")),
            "day_low": _safe_float(info.get("dayLow")),
            "fifty_two_week_high": _safe_float(info.get("fiftyTwoWeekHigh")),
            "fifty_two_week_low": _safe_float(info.get("fiftyTwoWeekLow")),
            "market_cap": info.get("marketCap"),
            "pe_ratio": _safe_float(info.get("trailingPE")),
            "forward_pe": _safe_float(info.get("forwardPE")),
            "dividend_yield": _safe_float(info.get("dividendYield")),
            "recommendation": info.get("recommendationKey", ""),
            "target_mean_price": _safe_float(info.get("targetMeanPrice")),
            "summary": (info.get("longBusinessSummary") or "")[:450],
            "period": period,
            "history": series,
            "news": news_items,
        }
    except Exception as exc:
        return {
            "status": "error",
            "symbol": ticker_symbol,
            "error": str(exc),
        }


def compare_stocks(symbols: list[str]) -> dict[str, Any]:
    cleaned = [s.strip().upper().lstrip("$") for s in symbols if s and s.strip()][:5]
    results = []
    for sym in cleaned:
        data = get_stock_research(sym, period="1mo")
        if data.get("status") == "ok":
            results.append(
                {
                    "symbol": data["symbol"],
                    "name": data["name"],
                    "price": data["price"],
                    "change_percent": data["change_percent"],
                    "market_cap": data["market_cap"],
                    "pe_ratio": data["pe_ratio"],
                    "recommendation": data["recommendation"],
                }
            )
        else:
            results.append({"symbol": sym, "error": data.get("error", "Unavailable")})

    return {
        "status": "ok",
        "count": len(results),
        "comparison": results,
    }
