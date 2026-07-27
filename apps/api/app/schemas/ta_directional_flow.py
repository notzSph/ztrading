from datetime import date, datetime
from pydantic import BaseModel
class DirectionalFlowSummary(BaseModel):
    side:str; bucket:str; samples:int; share_rate:float; avg_completion_move_percent:float; median_completion_move_percent:float; avg_extreme_time_minutes:float
class DirectionalFlowResponse(BaseModel):
    symbol:str; timeframe:str; requested_start_date:date; requested_end_date:date; data_start:datetime|None; data_end:datetime|None; entry_minutes:int; rolling_level_bars:int; total_intersections:int; summaries:list[DirectionalFlowSummary]
