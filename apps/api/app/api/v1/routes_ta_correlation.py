from fastapi import APIRouter, HTTPException
from app.schemas.ta_correlation import CorrelationRequest, CorrelationResponse
from app.libs.ta.correlation import fetch_close_wide, corr_matrix

router = APIRouter(prefix="/ta", tags=["ta"])

@router.post("/correlation", response_model=CorrelationResponse)
def ta_correlation(req: CorrelationRequest):
    try:
        close, kept_pairs = fetch_close_wide(
            pairs=req.pairs,
            timeframe=req.timeframe,
            lookback_bars=req.lookback_bars,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    if close.empty:
        raise HTTPException(status_code=404, detail="No data returned from yfinance for requested pairs/timeframe")

    df_used, c = corr_matrix(close, series=req.series, method=req.method)
    if c.empty:
        raise HTTPException(status_code=400, detail="Not enough aligned data to compute correlation")

    return CorrelationResponse(
        pairs=list(c.columns),
        timeframe=req.timeframe,
        series=req.series,
        method=req.method,
        start=str(df_used.index.min()),
        end=str(df_used.index.max()),
        n=int(df_used.shape[0]),
        matrix=c.values.round(6).tolist(),
    )

@router.get("/universe")
def correlation_universe():
    return {
        "groups": [
            {
                "key": "fx",
                "label": "FX Majors",
                "symbols": ["EU","GU","DX","AU","UCAD","UCHF","UJ"],
            },
            {
                "key": "indices",
                "label": "Indices (spot)",
                "symbols": ["SPX","NDX","FTSE","DAX","N225","VIX"],
            },
            {
                "key": "index_futures",
                "label": "Index Futures",
                "symbols": ["ES","NQ","YM","RTY"],
            },
            {
                "key": "commodities_futures",
                "label": "Commodities Futures",
                "symbols": ["CL","BZ","GC","SI","HG","NG"],
            },
        ]
    }