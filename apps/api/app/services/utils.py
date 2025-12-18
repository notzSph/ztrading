# src/utils.py
import pandas as pd

def read_csv(filepath, drop_col=False):
    """Reads a detailed CSV file, cleans up unnecessary columns, and returns a pandas DataFrame."""
    try:
        df = pd.read_csv(filepath)

        if drop_col:
            # Drop the unnecessary columns
            columns_to_drop = [
                'Related to Trading Journal: Trade Direction (1) (Trading Journal)', 
                'Related to Trading Journal: Trade Direction (1) (Trading Journal) 1'
            ]
            df = df.drop(columns=columns_to_drop, errors='ignore')
            return df

        # Convert Date and Time fields
        df['Time'] = pd.to_datetime(df['Close Time'], errors='coerce')
        df['Open Time'] = pd.to_datetime(df['Open Time'], errors='coerce', format='%I:%M:%S %p')
        df['Close Time'] = pd.to_datetime(df['Close Time'], errors='coerce', format='%I:%M:%S %p')

        # Drop rows with invalid date or time
        df = df.dropna(subset=['Time', 'Open Time', 'Close Time'])

        # Normalize the 'News' and 'Mistakes' columns to handle multiple values
        if 'News' in df.columns:
            df['News'] = df['News'].str.split(',').apply(lambda x: [item.strip() for item in x] if isinstance(x, list) else x)

        if 'Mistakes' in df.columns:
            df['Mistakes'] = df['Mistakes'].str.split(',').apply(lambda x: [item.strip() for item in x] if isinstance(x, list) else x)

        return df
    except FileNotFoundError:
        print(f"File not found: {filepath}")
        return None
    

STD_TICKER_MAP = {
    "US500_H5": "ES",
    "US500_M5": "ES",
    "/ES": "ES",
    "/MES": "ES",


    "/NQ": "NQ",
    "/MNQ": "NQ",
    "US100_H5": "NQ",
    "US100_M5": "NQ",
    "NASDAQ": "NQ",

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
    "Commodities": ["GC", "SI", "HG", "CL", "RB", "HO", "PA", "PL", 
                    "NG", "ULS", "BRN",  "ZC",  "ZL", "ZM","ZO","ZR",
                    "ZS","ZW","CC","KC","OJ","SB",'DC', 'GF', 'HE', 'LE'],
}