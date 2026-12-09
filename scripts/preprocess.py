"""Refresh SignalDesk from live/historical public market sources.

No organizer-provided or bundled challenge dataset is required. This script
retrieves public OHLCV history/fundamentals via yfinance, recent news headlines
via Google News RSS, and (best effort) corporate announcements from NSE.
"""
import json
import os
import re
import urllib.parse
import urllib.request
import http.cookiejar
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

import pandas as pd
import yfinance as yf

os.makedirs("data", exist_ok=True)

COMPANIES = {
    "RELIANCE": ("RELIANCE.NS", "Reliance Industries", "Energy & Telecom"),
    "TCS": ("TCS.NS", "Tata Consultancy Services", "IT"),
    "HDFCBANK": ("HDFCBANK.NS", "HDFC Bank", "Banking"),
    "ICICIBANK": ("ICICIBANK.NS", "ICICI Bank", "Banking"),
    "INFY": ("INFY.NS", "Infosys", "IT"),
    "BHARTIARTL": ("BHARTIARTL.NS", "Bharti Airtel", "Telecom"),
    "SBIN": ("SBIN.NS", "State Bank of India", "Banking"),
    "LICI": ("LICI.NS", "Life Insurance Corporation", "Insurance"),
    "ITC": ("ITC.NS", "ITC", "FMCG"),
    "HINDUNILVR": ("HINDUNILVR.NS", "Hindustan Unilever", "FMCG"),
    "LT": ("LT.NS", "Larsen & Toubro", "Infrastructure"),
    "BAJFINANCE": ("BAJFINANCE.NS", "Bajaj Finance", "Finance"),
    "HCLTECH": ("HCLTECH.NS", "HCL Technologies", "IT"),
    "MARUTI": ("MARUTI.NS", "Maruti Suzuki", "Auto"),
    "SUNPHARMA": ("SUNPHARMA.NS", "Sun Pharmaceutical", "Pharma"),
    "ADANIENT": ("ADANIENT.NS", "Adani Enterprises", "Conglomerate"),
    "KOTAKBANK": ("KOTAKBANK.NS", "Kotak Mahindra Bank", "Banking"),
    "TITAN": ("TITAN.NS", "Titan Company", "Consumer"),
    "ULTRACEMCO": ("ULTRACEMCO.NS", "UltraTech Cement", "Materials"),
    "TATAMOTORS": ("TATAMOTORS.NS", "Tata Motors", "Auto"),
}
INDEX_TICKER = "^NSEI"


def clean_text(value):
    return re.sub(r"\s+", " ", str(value or "")).strip()


def iso_now():
    return datetime.now(timezone.utc).isoformat()


def date_value(value):
    try:
        return pd.Timestamp(value).strftime("%Y-%m-%d")
    except Exception:
        return datetime.now(timezone.utc).strftime("%Y-%m-%d")


def format_inr_crore(value):
    if value is None or pd.isna(value):
        return None
    return f"Rs {float(value) / 1e7:,.2f} crore"


def fetch_google_news(company_name, symbol, limit=6):
    query = urllib.parse.quote(f'"{company_name}" India stock OR NSE OR results when:7d')
    feed_url = f"https://news.google.com/rss/search?q={query}&hl=en-IN&gl=IN&ceid=IN:en"
    req = urllib.request.Request(feed_url, headers={"User-Agent": "Mozilla/5.0 SignalDesk/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=8) as response:
            root = ET.fromstring(response.read())
        rows = []
        for item in root.findall(".//item")[:limit]:
            title = clean_text(item.findtext("title", ""))
            link = clean_text(item.findtext("link", ""))
            source_node = item.find("source")
            source = clean_text(source_node.text if source_node is not None else "Google News RSS")
            if title and link:
                rows.append({
                    "title": title,
                    "url": link,
                    "source": source,
                    "date": date_value(item.findtext("pubDate", "")),
                })
        return rows
    except Exception as exc:
        print(f"  [warn] Google News RSS unavailable for {symbol}: {exc}")
        return []


def fetch_nse_announcements(symbol, limit=5):
    """Best-effort official NSE announcements fetch; never fabricate filings."""
    try:
        jar = http.cookiejar.CookieJar()
        opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36",
            "Accept": "application/json, text/plain, */*",
            "Accept-Language": "en-IN,en;q=0.9",
            "Referer": "https://www.nseindia.com/",
            "X-Requested-With": "XMLHttpRequest",
        }
        opener.open(urllib.request.Request("https://www.nseindia.com/", headers=headers), timeout=8).read(1024)
        url = f"https://www.nseindia.com/api/corporate-announcements?index=equities&symbol={urllib.parse.quote(symbol)}"
        with opener.open(urllib.request.Request(url, headers=headers), timeout=8) as response:
            payload = json.loads(response.read().decode("utf-8", errors="replace"))
        rows = payload if isinstance(payload, list) else payload.get("data", [])
        out = []
        for row in rows[:limit]:
            title = clean_text(row.get("desc") or row.get("sm_name") or row.get("subject") or "")
            if not title:
                continue
            attachment = clean_text(row.get("attchmntFile") or row.get("url") or "")
            parsed = urllib.parse.urlparse(attachment)
            if parsed.scheme != "https" or not (parsed.hostname == "nseindia.com" or (parsed.hostname or "").endswith(".nseindia.com")):
                # A generic quote page is not provenance for a specific filing.
                continue
            out.append({"title": title, "url": attachment, "date": date_value(row.get("an_dt") or row.get("dt")), "source": "NSE India Corporate Announcements"})
        return out
    except Exception as exc:
        print(f"  [warn] NSE announcements unavailable for {symbol}: {exc}")
        return []


def to_bars(frame):
    rows = []
    for dt, row in frame.iterrows():
        if pd.isna(row.get("Close")):
            continue
        rows.append({
            "date": dt.strftime("%Y-%m-%d"),
            "open": round(float(row.get("Open", row["Close"])), 2),
            "high": round(float(row.get("High", row["Close"])), 2),
            "low": round(float(row.get("Low", row["Close"])), 2),
            "close": round(float(row["Close"]), 2),
            "volume": int(0 if pd.isna(row.get("Volume")) else row.get("Volume", 0)),
        })
    return rows


def main():
    generated_at = iso_now()
    prices = {}
    docs = []
    counts = {"filing": 0, "price": 0, "fundamental": 0, "news": 0, "sentiment": 0}
    all_dates = []

    print(f"Fetching live/historical market data from Yahoo Finance: {INDEX_TICKER}")
    index_frame = yf.Ticker(INDEX_TICKER).history(period="2y", interval="1d", auto_adjust=False)
    if index_frame.empty:
        raise RuntimeError("NIFTY 50 benchmark unavailable from Yahoo Finance; refusing to build forecasts without a benchmark.")
    prices["NIFTY50"] = to_bars(index_frame)
    index_last = prices["NIFTY50"][-1]
    docs.append({
        "doc_id": "NIFTY50-LIVE-MARKET",
        "company": None,
        "type": "macro",
        "date": index_last["date"],
        "source": "Yahoo Finance chart data (unofficial provider; may be delayed)",
        "source_url": "https://finance.yahoo.com/quote/%5ENSEI/history/",
        "provider": "Yahoo Finance",
        "retrieved_at": generated_at,
        "trust_tier": 2,
        "text": f"NIFTY 50 latest available daily close was {index_last['close']} on {index_last['date']}. This is a secondary market-data observation, not an official exchange filing.",
    })

    for symbol, (ticker, company_name, sector) in COMPANIES.items():
        print(f"Fetching {symbol} ({ticker})...")
        try:
            stock = yf.Ticker(ticker)
            history = stock.history(period="2y", interval="1d", auto_adjust=False)
            if history.empty:
                print(f"  [warn] no price history for {symbol}; skipping market analysis")
                continue
            bars = to_bars(history)
            if len(bars) < 80:
                print(f"  [warn] insufficient history for {symbol}; skipping calibration input")
                continue
            prices[symbol] = bars
            all_dates.extend(bar["date"] for bar in bars)
            latest = bars[-1]
            previous = bars[-2]["close"] if len(bars) > 1 else latest["close"]
            prev20 = bars[-21]["close"] if len(bars) >= 21 else bars[0]["close"]
            high52 = max(bar["high"] for bar in bars[-252:])
            low52 = min(bar["low"] for bar in bars[-252:])
            avg_vol = sum(bar["volume"] for bar in bars[-20:]) / min(20, len(bars))
            mom20 = (latest["close"] / prev20 - 1) * 100 if prev20 else 0
            source_url = f"https://finance.yahoo.com/quote/{ticker}/history/"
            docs.append({
                "doc_id": f"{symbol}-PRICE-LATEST",
                "company": symbol,
                "type": "price",
                "date": latest["date"],
                "source": "Yahoo Finance chart data (unofficial provider; may be delayed)",
                "source_url": source_url,
                "provider": "Yahoo Finance",
                "retrieved_at": generated_at,
                "trust_tier": 2,
                "text": f"{company_name} ({symbol}, {sector}) latest available daily close was Rs {latest['close']} on {latest['date']}; previous close Rs {previous}; daily change {((latest['close']/previous-1)*100):.2f}%; 20-session return {mom20:.2f}%; 52-week range Rs {low52:.2f} to Rs {high52:.2f}; volume {latest['volume']}; 20-session average volume {avg_vol:.0f}.",
            })
            counts["price"] += 1

            # Fundamentals from Yahoo are secondary summaries, not original filings.
            try:
                info = stock.info or {}
                parts = [f"{company_name} ({symbol}, {sector}) Yahoo Finance fundamental summary."]
                for label, key in [
                    ("Market capitalization", "marketCap"),
                    ("Trailing twelve-month revenue", "totalRevenue"),
                    ("EBITDA", "ebitda"),
                ]:
                    formatted = format_inr_crore(info.get(key))
                    if formatted:
                        parts.append(f"{label}: {formatted}.")
                for label, key, multiplier in [
                    ("Trailing P/E ratio", "trailingPE", 1),
                    ("Return on equity", "returnOnEquity", 100),
                    ("Revenue growth", "revenueGrowth", 100),
                    ("Earnings growth", "earningsGrowth", 100),
                    ("Debt-to-equity ratio", "debtToEquity", 1),
                ]:
                    value = info.get(key)
                    if value is not None and pd.notna(value):
                        parts.append(f"{label}: {float(value) * multiplier:.2f}{'%' if multiplier == 100 else ''}.")
                if len(parts) > 1:
                    docs.append({
                        "doc_id": f"{symbol}-FUNDAMENTAL-LATEST",
                        "company": symbol,
                        "type": "fundamental",
                        "date": latest["date"],
                        "source": "Yahoo Finance fundamentals summary (secondary provider; not a primary filing)",
                        "source_url": f"https://finance.yahoo.com/quote/{ticker}/key-statistics/",
                        "provider": "Yahoo Finance",
                        "retrieved_at": generated_at,
                        "trust_tier": 2,
                        "text": " ".join(parts),
                    })
                    counts["fundamental"] += 1
            except Exception as exc:
                print(f"  [warn] fundamentals unavailable for {symbol}: {exc}")

            news = fetch_google_news(company_name, symbol, limit=6)
            positive_words = re.compile(r"growth|profit|record|upgrade|order win|expansion|surge|beats|strong", re.I)
            negative_words = re.compile(r"fraud|probe|decline|loss|downgrade|fall|crash|default|weak", re.I)
            positive = negative = 0
            for index, item in enumerate(news):
                docs.append({
                    "doc_id": f"{symbol}-NEWS-{index+1:03d}",
                    "company": symbol,
                    "type": "news",
                    "date": item["date"],
                    "source": f"{item['source']} via Google News RSS",
                    "source_url": item["url"],
                    "provider": "Google News RSS",
                    "retrieved_at": generated_at,
                    "published_at": item["date"],
                    "trust_tier": 3,
                    "text": item["title"],
                })
                counts["news"] += 1
                positive += bool(positive_words.search(item["title"]))
                negative += bool(negative_words.search(item["title"]))
            if news:
                docs.append({
                    "doc_id": f"{symbol}-SENTIMENT-SNAPSHOT",
                    "company": symbol,
                    "type": "sentiment",
                    "date": latest["date"],
                    "source": "SignalDesk headline lexicon derived from Google News RSS; heuristic only",
                    "provider": "SignalDesk deterministic headline heuristic",
                    "retrieved_at": generated_at,
                    "trust_tier": 3,
                    "text": f"Headline-only sentiment snapshot: {positive} positive-keyword matches, {negative} negative-keyword matches, {len(news)-positive-negative} unmatched among {len(news)} recent RSS headlines. This is a simple unvalidated lexicon, not a sentiment model.",
                })
                counts["sentiment"] += 1

            filings = fetch_nse_announcements(symbol, limit=5)
            for index, filing in enumerate(filings, start=1):
                docs.append({
                    "doc_id": f"{symbol}-NSE-FILING-{index:03d}",
                    "company": symbol,
                    "type": "filing",
                    "date": filing["date"],
                    "source": "NSE India Corporate Announcements",
                    "source_url": filing["url"],
                    "provider": "NSE India",
                    "retrieved_at": generated_at,
                    "published_at": filing["date"],
                    "trust_tier": 1,
                    "text": filing["title"],
                })
                counts["filing"] += 1
        except Exception as exc:
            print(f"  [error] {symbol}: {exc}")

    if len(prices) < 3:
        raise RuntimeError("Fewer than two company histories were retrieved; refusing to emit misleading metrics.")

    Path("data/prices.json").write_text(json.dumps(prices, separators=(",", ":")), encoding="utf-8")
    with open("data/docs.jsonl", "w", encoding="utf-8") as f:
        for doc in docs:
            f.write(json.dumps(doc, ensure_ascii=False) + "\n")

    manifest = {
        "generated_at": generated_at,
        "organizer_dataset_used": False,
        "market_data_source": "Yahoo Finance via yfinance (secondary provider; may be delayed)",
        "news_source": "Google News India RSS (headline discovery; not a primary source)",
        "filing_source": "NSE India corporate announcements endpoint (best effort; rows only when fetched)",
        "company_count": len(prices) - 1,
        "date_range": [min(all_dates), max(all_dates)] if all_dates else None,
        "record_counts": counts,
    }
    Path("data/market_manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    Path("data/suspicious_report.md").write_text(
        "# Live Market Refresh Report\n\n"
        f"Generated: {generated_at}\n\n"
        "This workspace does not use an organizer-provided challenge dataset. Market history is pulled from Yahoo Finance at refresh time; headlines are discovered through Google News RSS; filings are included only when NSE's public announcement endpoint returns them.\n\n"
        "Yahoo Finance fundamentals are secondary summaries, not official filings. Google News is a discovery feed, not a primary source. Source URLs and retrieval timestamps are stored per record.\n",
        encoding="utf-8",
    )
    print("\n=== LIVE MARKET DATA REFRESH COMPLETE ===")
    print(f"Companies with price history: {manifest['company_count']}")
    print(f"Date range: {manifest['date_range']}")
    print(f"Records: {counts}")
    print("Next: python scripts/quant.py")


if __name__ == "__main__":
    main()
