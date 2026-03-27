STD_TICKER_MAP = {
    "US500_H5": "ES",
    "US500_M5": "ES",
    "/ES": "ES",
    "/MES": "ES",
    "MESH6": "ES",

    "/NQ": "NQ",
    "/MNQ": "NQ",
    "US100_H5": "NQ",
    "US100_M5": "NQ",
    "NASDAQ": "NQ",
    "MNQH6": "NQ",

    "/YM": "YM",
    "/MYM": "YM",
    "US30_H5": "YM",
    "US30_M5": "YM",

    "GER30": "FDAX",

    "WTICash": "CL",

    "EURUSD": "6E",

    "NAT.GAS_Z4": "NG",

    "Italy40Cash": "IT",
}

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
        "ZS", "ZW", "CC", "KC", "OJ", "SB", "DC", "GF", "HE", "LE"
    ],
}

TRADOVATE_MAP = {
    "orderId": "id",
    "symbol": "ticker",
    "entryTime": "entry_time",
    "entryPrice": "entry_price",
    "exitTime": "exit_time",
    "exitPrice": "exit_price",
    "type": "type",
    "qty": "quantity",
    "fees": "fees",
    "grossPnl": "gross_pnl",
    "netPnl": "net_pnl",
}

T4TRADE_MAP = {
    "Ticket": "id",
    "Instrument": "ticker",
    "Open Time": "entry_time",
    "Open Price": "entry_price",
    "Close Time": "exit_time",
    "Close Price": "exit_price",
    "Type": "type",
    "Lots": "quantity",
    "Commission": "fees",
    "Swap": "swap",
    "Profit": "gross_pnl",
    "Sum": "net_pnl",
}

TOPSTEP_MAP = {
    "ID": "id",
    "Symbol": "ticker",
    "Size": "quantity",
    "Open Time": "entry_time",
    "Close Time": "exit_time",
    "Open Price": "entry_price",
    "Close Price": "exit_price",
    "Direction": "type",
    "P&L": "gross_pnl",
    "Fees": "fees",
    "Commissions": "swap",
}

PRIMEXBT_MAP = {
    "Position ID": "id",
    "Symbol": "ticker",
    "Open Time": "entry_time",
    "Open Price": "entry_price",
    "Close Time": "exit_time",
    "Close Price": "exit_price",
    "Direction": "type",
    "Size": "quantity",
    "Profit/Loss": "gross_pnl",
}

BYBIT_MAP = {
    "Contracts": "ticker",
    "Trade Type": "type",
    "Qty": "quantity",
    "Open Price": "entry_price",
    "Filled/Settlement Time(UTC+0)": "exit_time",
    "Filled Price": "exit_price",
    "Realized P&L": "net_pnl",
}

CMC_PRODUCT_MAP = {
    "Gold - Cash": "GOLD",
    "Silver - Cash": "SILVER",
    "Crude Oil West Texas - Cash": "USCRUDEOIL",
    "US SPX 500 - Mar 2026": "ES",
    "Euro 50 - Mar 2026": "FESX",
    "Euro Bund - Mar 2026": "FGBL",
    "EUR/USD": "EURUSD",
    "GBP/USD": "GBPUSD",
    "AUD/USD": "AUDUSD",
    "USD/CAD": "USDCAD",
    "USD/CHF": "USDCHF",
    "EUR/GBP": "EURGBP",
    "EUR/JPY": "EURJPY",
}

CMC_ENTRY_TYPES = {
    "Acquisto",
    "Vendita",
    "Operazione Stop Entry in Acquisto",
    "Operazione Stop Entry in Vendiita",
}

CMC_EXIT_TYPES = {
    "Chiudi Operazione",
    "Stop Loss",
    "Ordine Take Profit",
}