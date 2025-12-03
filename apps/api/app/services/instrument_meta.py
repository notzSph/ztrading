# apps/api/app/services/instrument_meta.py

EXCHANGE_MAP = {
    "CBOT_MINI": ["YM"],
    "CME_MINI": ["ES", "NQ", "RTY"],
    "CME": ["6A", "6B", "6C", "6E", "6J", "6N", "DC", "GF", "HE", "LE"],
    "CBOT": ["ZB", "ZN", "ZF", "ZC", "ZL", "ZM", "ZO", "ZR", "ZS", "ZW"],
    "COMEX": ["GC", "SI", "HG"],
    "NYMEX": ["CL", "RB", "HO", "PA", "PL", "NG"],
    "EUREX": ["FGBL", "FGBM", "FBTP", "FDAX", "FESX", "FGBX"],
    "ICEUS": ["DX", "CC", "KC", "OJ", "SB"],
    "ICEEUR": ["ULS", "BRN"],
}

ASSET_CLASS_MAP = {
    "Indices": ["ES", "NQ", "YM", "RTY", "FDAX", "IT", "FESX"],
    "Forex": ["DX", "6A", "6B", "6C", "6E", "6J", "6N"],
    "Bonds": ["ZB", "ZN", "ZF", "FGBL", "FGBM", "FBTP", "FGBX"],
    "Commodities": [
        "GC", "SI", "HG", "CL", "RB", "HO", "PA", "PL",
        "NG", "ULS", "BRN", "ZC", "ZL", "ZM", "ZO", "ZR",
        "ZS", "ZW", "CC", "KC", "OJ", "SB", "DC", "GF", "HE", "LE",
    ],
}


def get_exchange(ticker: str) -> str:
    t = ticker.upper()
    for exchange, tickers in EXCHANGE_MAP.items():
        if t in tickers:
            return exchange
    return "UNKNOWN"


def get_asset_class(ticker: str) -> str:
    t = ticker.upper()
    for asset_class, tickers in ASSET_CLASS_MAP.items():
        if t in tickers:
            return asset_class
    return "Crypto"  # fallback from your original code
