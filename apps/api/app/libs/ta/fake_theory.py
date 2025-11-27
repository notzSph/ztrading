# session_opens_naive.py
from datetime import datetime, timedelta, time

BASE_INTERVAL = timedelta(hours=31, minutes=30)

# Set this once to an open you KNOW is correct in NY-local time (NAIVE).
REFERENCE_OPEN = datetime(2025, 3, 17, 14, 30, 0)


def is_market_closed(dt: datetime) -> bool:
    """
    Market is closed from Friday 17:00 to Sunday 18:00 (NY local time).
    Assumes dt is a NAIVE datetime already representing NY local time.
    """
    wd = dt.weekday()
    t = dt.time()

    if wd == 4 and t >= time(17, 0): 
        return True
    if wd == 5:  
        return True
    if wd == 6 and t < time(18, 0):  
        return True
    return False


def get_sequence_open(current_open: datetime, forward: bool = True) -> datetime:
    """
    Step to the next/previous sequence open by 31h30m, and if the candidate falls
    in the closed window, shift by 48h in the direction of travel ONCE.

    This matches your original skip logic structure (single 48h adjustment).
    Assumes all datetimes are NAIVE and represent NY local time.
    """
    open_time = current_open + BASE_INTERVAL if forward else current_open - BASE_INTERVAL

    if forward:
        if open_time.weekday() == 4 and open_time.time() >= time(17, 0):
            open_time += timedelta(hours=48)
        elif open_time.weekday() == 5:
            open_time += timedelta(hours=48)
        elif open_time.weekday() == 6 and open_time.time() < time(18, 0):
            open_time += timedelta(hours=48)
    else:
        if open_time.weekday() == 4 and open_time.time() >= time(17, 0):
            open_time -= timedelta(hours=48)
        elif open_time.weekday() == 5:
            open_time -= timedelta(hours=48)
        elif open_time.weekday() == 6 and open_time.time() < time(18, 0):
            open_time -= timedelta(hours=48)

    return open_time


def _bracket_opens(now: datetime, reference_open: datetime) -> tuple[datetime, datetime]:
    """
    Return (prev_open, next_open) such that:
      prev_open <= now < next_open

    Uses a rough jump by BASE_INTERVAL then refines by stepping.
    Assumes naive NY-local datetimes.
    """
    seconds = (now - reference_open).total_seconds()
    step_seconds = BASE_INTERVAL.total_seconds()
    approx_steps = int(seconds // step_seconds)

    current = reference_open
    if approx_steps > 0:
        for _ in range(approx_steps):
            current = get_sequence_open(current, forward=True)
    elif approx_steps < 0:
        for _ in range(-approx_steps):
            current = get_sequence_open(current, forward=False)

    # Refine down if overshot
    while current > now:
        current = get_sequence_open(current, forward=False)

    # Refine up to next > now
    nxt = get_sequence_open(current, forward=True)
    while nxt <= now:
        current = nxt
        nxt = get_sequence_open(current, forward=True)

    return current, nxt


def get_last_open(now: datetime, reference_open: datetime = REFERENCE_OPEN) -> datetime:
    """
    Most recent open <= now.
    """
    prev_open, _ = _bracket_opens(now, reference_open)
    return prev_open


def get_next_open(now: datetime, reference_open: datetime = REFERENCE_OPEN) -> datetime:
    """
    Next open > now.
    """
    _, next_open = _bracket_opens(now, reference_open)
    return next_open


# GENERATE SESSION TIMES (BACKTEST VERSION)
def generate_session_times(backtest_start: datetime, last_open: datetime):
    """
    Generate session open times from the last known open (last_open) going backwards until backtest_start.
    The resulting list is reversed so that times are in ascending order.
    """
    sessions = []
    current = last_open
    while current >= backtest_start:
        sessions.append(current)
        current = get_sequence_open(current, forward=False)
    sessions.reverse()
    return sessions


# GET LEVELS ( HANDLES / PIPS )
def get_levels(ticker: str, open_price: float = None, multiplier: float = 1) -> list:
    """
    Returns a list of price level offsets based on the provided ticker.
    
    The logic follows the PineScript example:
      - For certain FX tickers, a set of small decimal levels is returned.
      - For various indices and futures, different level scales are used.
      - If the ticker doesn't match any of the known symbols, [1] is returned.
      
    Parameters:
      ticker (str): The ticker symbol string.
      
    Returns:
      list: A list of floats representing the price level offsets.
    """
    ticker = ticker.upper()
    
    if any(x in ticker for x in ["6E", "6B"]):
        points = [0.00050, 0.00150, 0.00250, 0.00400, 0.00550,
                  0.00650, 0.00750, 0.00850, 0.00950, 0.01050]
    elif any(x in ticker for x in ["ES", "FESX"]):
        points = [5, 15, 25, 40, 55, 65, 75, 85, 95, 105]
    elif any(x in ticker for x in ["NQ", "FDAX"]):
        points = [20, 60, 100, 160, 220, 260, 300, 340, 380, 420]
    elif any(x in ticker for x in ["ZB", "ZN", "ZF"]):
        points = [0.125, 0.375, 0.625, 1, 1.375, 1.625, 1.875, 2.125, 2.375, 2.625]
    elif any(x in ticker for x in ["FGBL", "FGBM", "FBTP"]):
        points = [0.05, 0.15, 0.25, 0.4, 0.55, 0.65, 0.75, 0.85, 0.95, 1.05]
    elif "YM" in ticker:
        points = [40, 120, 200, 320, 440, 520, 600, 680, 760, 840]
    elif "DX" in ticker:
        points = [0.05, 0.15, 0.25, 0.4, 0.55, 0.65, 0.75, 0.85, 0.95, 1.05]
    elif "GC" in ticker:
        points = [1.5, 4.5, 7.5, 12, 16.5, 19.5, 22.5, 25.5, 28.5, 31.5]
    elif "CL" in ticker:
        points = [0.15, 0.45, 0.75, 1.2, 1.65, 1.95, 2.25, 2.55, 2.85, 3.15]
    else:
        points = [1]

    points = [p * multiplier for p in points]

    if open_price is not None:
        levels_above = [open_price + p for p in points]
        levels_below = [open_price - p for p in points]
        return levels_above, levels_below
    else:
        return points


# GET LEVELS ( PERCENTAGE )
def get_levels_pct(ticker: str, open_price: float = None, multiplier: float = 1.0): 
    """
    Returns percentage offset levels based on the ticker. If an open_price is provided,
    it returns levels above and below the open price calculated using the percentage offsets.
    
    The base percentage is determined by the ticker:
      - For tickers containing any of: "6E", "6B", "ZB", "ZN", "ZF", "FGBL", "FGBM", "FBTP":
            base = 0.05%
      - For tickers containing any of: "CL", "RB", "NG", "BRN":
            base = 0.20%
      - For all other tickers
            base = 0.10%
    
    Using fixed levels [1, 3, 5, 8, 11, 13, 15, 17, 19, 21], the percentage offsets are:
      offset = base * level * multiplier
    
    If open_price is provided, levels are calculated as:
      level_above = open_price * (1 + (offset / 100))
      level_below = open_price * (1 - (offset / 100))
    
    Parameters:
      ticker (str): The ticker symbol.
      open_price (float, optional): The opening price.
      
    Returns:
      If open_price is provided, returns a tuple (levels_above, levels_below);
      otherwise, returns the list of percentage offsets.
    """
    ticker = ticker.upper()
    levels = [1, 3, 5, 8, 11, 13, 15, 17, 19, 21]
    labels = [5, 15, 25, 40, 55, 65, 75, 85, 95, 105]
    
    # Determine the base percentage
    if any(x in ticker for x in ["6E", "6B", "ZB", "ZN", "ZF", "FGBL", "FGBM", "FBTP"]):
        base = 0.05
    elif any(x in ticker for x in ["CL", "RB", "NG", "BRN"]):
        base = 0.2
    else:
        base = 0.1

    offsets = [base * multiplier * l for l in levels]
    
    if open_price is not None:
        # Calculate levels above and below using the percentage offsets.
        levels_above = [open_price * (1 + offset / 100) for offset in offsets]
        levels_below = [open_price * (1 - offset / 100) for offset in offsets]
        return levels_above, levels_below, labels
    else:
        return offsets, labels