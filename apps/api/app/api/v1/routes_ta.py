from datetime import date, datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.deps import get_current_user, get_db
from app.libs.helpers.ohlc import get_ohlc_frame
from app.libs.ta.directional_bars import (
    build_directional_bar_analysis,
    get_directional_query_bounds,
)
from app.libs.ta.session_compare import (
    build_session_comparison,
    get_trading_date_query_bounds,
)
from app.libs.ta.xotx import (
    XotxDistribution,
    XotxTimeframe,
    build_xotx_distribution,
)
from app.libs.ta.key_level_flow import build_key_level_flow_analysis
from app.libs.ta.sweep_reclaim import build_sweep_reclaim_analysis
from app.libs.ta.directional_flow import build_directional_flow_intersection
from app.libs.ta.fake_theory import get_last_open, get_next_open
from app.libs.ta.sequence import build_sequence_analysis, bracket_sequence_opens
from app.schemas.ta_directional_bars import DirectionalBarAnalysisResponse
from app.schemas.ta_sessions import SessionComparisonResponse
from app.schemas.ta_xotx import XotxAnalysisResponse
from app.schemas.ta_key_level_flow import KeyLevelFlowResponse
from app.schemas.ta_sweep_reclaim import SweepReclaimResponse
from app.schemas.ta_directional_flow import DirectionalFlowResponse
from app.schemas.ta_sequence import SequenceAnalysisResponse
from app.schemas.ta_seasonality import SeasonalityRead
from app.libs.ta.seasonality import build_seasonality
from app.models import User

MAX_SESSION_BARS = 50_000

router = APIRouter(prefix="/ta", tags=["ta"])

@router.get("/seasonality", response_model=SeasonalityRead)
def ta_seasonality(symbol: str) -> SeasonalityRead:
    try:
        return SeasonalityRead(**build_seasonality(symbol))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

@router.get("/directional-flow", response_model=DirectionalFlowResponse)
def ta_directional_flow(symbol: str, start_date: date, end_date: date, timeframe: str = "5m", entry_minutes: int = 10, rolling_level_bars: int = 48, db: Session = Depends(get_db)) -> DirectionalFlowResponse:
    if not symbol.strip() or end_date < start_date or min(entry_minutes, rolling_level_bars) < 1:
        raise HTTPException(status_code=400, detail="Provide a symbol, valid dates and positive model settings.")
    start, end = get_directional_query_bounds(start_date, end_date)
    df = get_ohlc_frame(db, symbol=symbol, timeframe=timeframe, start=start, end=end)
    if df.empty: raise HTTPException(status_code=404, detail="No OHLC data found for the requested range.")
    try: analysis=build_directional_flow_intersection(df, entry_minutes=entry_minutes, rolling_level_bars=rolling_level_bars)
    except ValueError as exc: raise HTTPException(status_code=400, detail=str(exc)) from exc
    return DirectionalFlowResponse(symbol=symbol,timeframe=timeframe,requested_start_date=start_date,requested_end_date=end_date,data_start=df.index.min().to_pydatetime(),data_end=df.index.max().to_pydatetime(),entry_minutes=entry_minutes,rolling_level_bars=rolling_level_bars,**analysis)

@router.get("/key-level-flow", response_model=KeyLevelFlowResponse)
def ta_key_level_flow(symbol: str, start_date: date, end_date: date, timeframe: str = "5m", lookback_bars: int = 12, forward_bars: int = 12, touch_bps: float = 5.0, db: Session = Depends(get_db)) -> KeyLevelFlowResponse:
    if not symbol.strip() or end_date < start_date or min(lookback_bars, forward_bars, touch_bps) <= 0:
        raise HTTPException(status_code=400, detail="Provide a symbol, valid dates and positive model settings.")
    start, end = get_directional_query_bounds(start_date, end_date)
    df = get_ohlc_frame(db, symbol=symbol, timeframe=timeframe, start=start, end=end)
    if df.empty:
        raise HTTPException(status_code=404, detail="No OHLC data found for the requested symbol/timeframe/date range.")
    try:
        analysis = build_key_level_flow_analysis(df, lookback_bars=lookback_bars, forward_bars=forward_bars, touch_bps=touch_bps)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return KeyLevelFlowResponse(symbol=symbol, timeframe=timeframe, requested_start_date=start_date, requested_end_date=end_date,
        data_start=df.index.min().to_pydatetime(), data_end=df.index.max().to_pydatetime(), lookback_bars=lookback_bars,
        forward_bars=forward_bars, touch_bps=touch_bps, **analysis)


@router.get("/sweep-reclaim", response_model=SweepReclaimResponse)
def ta_sweep_reclaim(
    symbol: str,
    start_date: date,
    end_date: date,
    timeframe: str = "5m",
    level_period: str = "D",
    forward_bars: int = 12,
    sweep_bps: float = 0.0,
    db: Session = Depends(get_db),
) -> SweepReclaimResponse:
    if not symbol.strip() or end_date < start_date or forward_bars < 1 or sweep_bps < 0:
        raise HTTPException(status_code=400, detail="Provide a symbol, valid dates and model settings.")
    if level_period not in {"D", "W"}:
        raise HTTPException(status_code=400, detail="level_period must be D or W.")
    start = datetime.combine(start_date - timedelta(days=8), datetime.min.time())
    end = datetime.combine(end_date + timedelta(days=2), datetime.max.time())
    df = get_ohlc_frame(db, symbol=symbol, timeframe=timeframe, start=start, end=end)
    if df.empty:
        raise HTTPException(status_code=404, detail="No OHLC data found for the requested symbol/timeframe/date range.")
    try:
        analysis = build_sweep_reclaim_analysis(
            df,
            start_date=start_date,
            end_date=end_date,
            level_period=level_period,
            forward_bars=forward_bars,
            sweep_bps=sweep_bps,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return SweepReclaimResponse(
        symbol=symbol,
        timeframe=timeframe,
        level_period=level_period,
        requested_start_date=start_date,
        requested_end_date=end_date,
        data_start=df.index.min().to_pydatetime(),
        data_end=df.index.max().to_pydatetime(),
        forward_bars=forward_bars,
        sweep_bps=sweep_bps,
        **analysis,
    )


@router.get("/ny")
def fake_sequence_opens():
    """
    Returns the original dev Sequence last/next open.
    """
    now = datetime.now()
    last_open = get_last_open(now)
    next_open = get_next_open(now)

    return {
        "now_ny": now.isoformat(sep=" "),
        "last_open_ny": last_open.isoformat(sep=" "),
        "next_open_ny": next_open.isoformat(sep=" "),
    }


@router.get("/sequence/opens")
def ta_sequence_opens():
    now = datetime.now()
    previous, following = bracket_sequence_opens(now)
    return {
        "now_ny": now.isoformat(sep=" "),
        "previous_open_ny": previous.isoformat(sep=" "),
        "next_open_ny": following.isoformat(sep=" "),
    }


@router.get("/sequence", response_model=SequenceAnalysisResponse)
def ta_sequence(
    symbol: str,
    start_date: date,
    end_date: date,
    timeframe: str = "5m",
    level_mode: str = "points",
    db: Session = Depends(get_db),
) -> SequenceAnalysisResponse:
    if not symbol.strip() or end_date < start_date:
        raise HTTPException(status_code=400, detail="Provide a symbol and valid date range.")
    # Sequence windows can begin just outside the selected calendar dates.
    query_start = datetime.combine(start_date - timedelta(days=3), datetime.min.time())
    query_end = datetime.combine(end_date + timedelta(days=3), datetime.max.time())
    df = get_ohlc_frame(db, symbol=symbol, timeframe=timeframe, start=query_start, end=query_end)
    if df.empty:
        raise HTTPException(status_code=404, detail="No OHLC data found for the requested symbol/timeframe/date range.")
    try:
        analysis = build_sequence_analysis(df, symbol=symbol, start_date=start_date, end_date=end_date, level_mode=level_mode)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return SequenceAnalysisResponse(
        symbol=symbol,
        timeframe=timeframe,
        level_mode=level_mode,
        requested_start_date=start_date,
        requested_end_date=end_date,
        data_start=df.index.min().to_pydatetime(),
        data_end=df.index.max().to_pydatetime(),
        **analysis,
    )


@router.get("/xotx", response_model=XotxAnalysisResponse)
def ta_xotx(
    symbol: str,
    timeframe: str = "5m",
    xotx_timeframe: XotxTimeframe = "D",
    distribution: XotxDistribution = "hour",
    db: Session = Depends(get_db),
) -> XotxAnalysisResponse:
    """
    Return XOTX distributions over the stored OHLC feed as structured JSON.
    """

    if not symbol.strip():
        raise HTTPException(status_code=400, detail="A symbol is required")

    df = get_ohlc_frame(
        db,
        symbol=symbol,
        timeframe=timeframe,
    )
    if df.empty:
        raise HTTPException(
            status_code=404,
            detail=(
                "No OHLC data found for the requested symbol/timeframe. "
                "Check /api/v1/ohlc/available for stored feed combinations."
            ),
        )

    analysis = build_xotx_distribution(
        df,
        xotx_timeframe=xotx_timeframe,
        distribution=distribution,
    )

    return XotxAnalysisResponse(
        symbol=symbol,
        timeframe=timeframe,
        xotx_timeframe=xotx_timeframe,
        distribution=distribution,
        total_bars=int(len(df)),
        total_periods=int(analysis["total_periods"]),
        data_start=df.index.min().to_pydatetime() if len(df.index) else None,
        data_end=df.index.max().to_pydatetime() if len(df.index) else None,
        totals=analysis["totals"],
        direction_summaries=analysis["direction_summaries"],
        rows=analysis["rows"],
    )


@router.get("/sessions", response_model=SessionComparisonResponse)
def ta_sessions(
    symbol: str,
    start_date: date,
    end_date: date,
    first_window_start: str,
    first_window_end: str,
    second_window_start: str,
    second_window_end: str,
    timeframe: str = "5m",
    db: Session = Depends(get_db),
    _current_user: User = Depends(get_current_user),
) -> SessionComparisonResponse:
    """
    Compare two intraday windows using the canonical America/New_York
    18:00-to-17:00 trading-day semantics for the stored OHLC feed.
    """

    if not symbol.strip():
        raise HTTPException(status_code=400, detail="A symbol is required")

    try:
        query_start, query_end = get_trading_date_query_bounds(start_date, end_date)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    df = get_ohlc_frame(
        db,
        symbol=symbol,
        timeframe=timeframe,
        start=query_start,
        end=query_end,
        max_rows=MAX_SESSION_BARS,
    )
    if df.empty:
        raise HTTPException(
            status_code=404,
            detail=(
                "No OHLC data found for the requested symbol/timeframe/date range. "
                "Check /api/v1/ohlc/available for stored feed combinations."
            ),
        )
    if len(df) > MAX_SESSION_BARS:
        raise HTTPException(
            status_code=422,
            detail=f"Session request exceeds the {MAX_SESSION_BARS} source-bar limit; narrow the date range or use a larger timeframe.",
        )

    try:
        analysis = build_session_comparison(
            df,
            start_date=start_date,
            end_date=end_date,
            first_window_start=first_window_start,
            first_window_end=first_window_end,
            second_window_start=second_window_start,
            second_window_end=second_window_end,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return SessionComparisonResponse(
        symbol=symbol,
        timeframe=timeframe,
        timezone=analysis["timezone"],
        trading_day_start=analysis["trading_day_start"],
        trading_day_end=analysis["trading_day_end"],
        requested_start_date=analysis["requested_start_date"],
        requested_end_date=analysis["requested_end_date"],
        analyzed_start_date=analysis["analyzed_start_date"],
        analyzed_end_date=analysis["analyzed_end_date"],
        total_bars=analysis["total_bars"],
        total_samples=analysis["total_samples"],
        first_window=analysis["first_window"],
        second_window=analysis["second_window"],
        first_window_stats=analysis["first_window_stats"],
        second_window_stats=analysis["second_window_stats"],
        same_direction_count=analysis["same_direction_count"],
        same_direction_rate=analysis["same_direction_rate"],
        opposite_direction_count=analysis["opposite_direction_count"],
        opposite_direction_rate=analysis["opposite_direction_rate"],
        same_direction_comparison=analysis["same_direction_comparison"],
        opposite_direction_comparison=analysis["opposite_direction_comparison"],
        directional_matrix=analysis["directional_matrix"],
        conditionals=analysis["conditionals"],
        per_trading_day_rows=analysis["per_trading_day_rows"],
        range_break_taxonomy=analysis["range_break_taxonomy"],
    )


@router.get("/directional-bars", response_model=DirectionalBarAnalysisResponse)
def ta_directional_bars(
    symbol: str,
    start_date: date,
    end_date: date,
    source_timeframe: str = "5m",
    analysis_timeframe: str = "1h",
    bar_start_time: str | None = None,
    db: Session = Depends(get_db),
) -> DirectionalBarAnalysisResponse:
    """
    Summarize directional-bar opportunity stats over resampled OHLC bars using
    close direction first, then aligned/misaligned intrabar extreme order.
    """

    if not symbol.strip():
        raise HTTPException(status_code=400, detail="A symbol is required")

    try:
        query_start, query_end = get_directional_query_bounds(start_date, end_date)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    df = get_ohlc_frame(
        db,
        symbol=symbol,
        timeframe=source_timeframe,
        start=query_start,
        end=query_end,
    )
    if df.empty:
        raise HTTPException(
            status_code=404,
            detail=(
                "No OHLC data found for the requested symbol/source timeframe/date range. "
                "Check /api/v1/ohlc/available for stored feed combinations."
            ),
        )

    try:
        analysis = build_directional_bar_analysis(
            df,
            start_date=start_date,
            end_date=end_date,
            source_timeframe=source_timeframe,
            analysis_timeframe=analysis_timeframe,
            bar_start_time=bar_start_time,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return DirectionalBarAnalysisResponse(
        symbol=symbol,
        timezone=analysis["timezone"],
        source_timeframe=source_timeframe,
        analysis_timeframe=analysis["analysis_timeframe"],
        bar_start_time_filter=analysis["bar_start_time_filter"],
        available_bar_start_times=analysis["available_bar_start_times"],
        requested_start_date=analysis["requested_start_date"],
        requested_end_date=analysis["requested_end_date"],
        data_start=analysis["data_start"],
        data_end=analysis["data_end"],
        total_source_bars=analysis["total_source_bars"],
        total_analysis_bars=analysis["total_analysis_bars"],
        classified_bars=analysis["classified_bars"],
        excluded_doji_bars=analysis["excluded_doji_bars"],
        excluded_flat_extreme_order_bars=analysis["excluded_flat_extreme_order_bars"],
        summaries=analysis["summaries"],
    )
