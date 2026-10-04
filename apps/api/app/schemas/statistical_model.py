from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class HmmConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")
    states: int = Field(default=3, ge=2, le=4)
    train_fraction: float = Field(default=.7, ge=.6, le=.8)
    volatility_window: int = Field(default=20, ge=10, le=100)
    feature_preset: Literal["base", "participation", "flow"] = "base"
    seeds: list[int] = Field(default_factory=lambda: [11, 29, 47], min_length=1, max_length=5)
    max_iterations: int = Field(default=150, ge=25, le=250)

    @model_validator(mode="after")
    def unique_bounded_seeds(self):
        if len(set(self.seeds)) != len(self.seeds):
            raise ValueError("HMM seeds must be unique")
        if any(seed < 0 or seed > 2**31 - 1 for seed in self.seeds):
            raise ValueError("HMM seeds must be non-negative 32-bit integers")
        return self


class ArimaConfig(BaseModel):
    """A strict bounded AR-family contract.

    ``log_return`` is the stationary default and requires d=D=0. ``log_close``
    is available for integrated models and requires at least one difference.
    Seasonal orders use the standard (P,D,Q,s) convention.
    """

    model_config = ConfigDict(extra="forbid")
    p: int = Field(default=1, ge=0, le=5)
    d: int = Field(default=0, ge=0, le=2)
    q: int = Field(default=0, ge=0, le=5)
    seasonal_p: int = Field(default=0, ge=0, le=2)
    seasonal_d: int = Field(default=0, ge=0, le=1)
    seasonal_q: int = Field(default=0, ge=0, le=2)
    seasonal_period: int = Field(default=0, ge=0, le=252)
    target: Literal["log_return", "log_close"] = "log_return"
    horizon: int = Field(default=1, ge=1, le=20)
    train_fraction: float = Field(default=.7, ge=.6, le=.8)
    max_origins: int = Field(default=40, ge=5, le=60)

    @model_validator(mode="after")
    def bound_order(self):
        if self.p + self.q > 6:
            raise ValueError("p + q cannot exceed 6")
        if self.seasonal_p + self.seasonal_q > 3:
            raise ValueError("seasonal_p + seasonal_q cannot exceed 3")
        seasonal_terms = self.seasonal_p + self.seasonal_d + self.seasonal_q
        if seasonal_terms and not 2 <= self.seasonal_period <= 252:
            raise ValueError("seasonal terms require seasonal_period between 2 and 252")
        if not seasonal_terms and self.seasonal_period != 0:
            raise ValueError("seasonal_period must be zero when seasonal orders are zero")
        if self.target == "log_return" and (self.d or self.seasonal_d):
            raise ValueError("log_return is already transformed; d and seasonal_d must be zero")
        if self.target == "log_close" and not (self.d or self.seasonal_d):
            raise ValueError("log_close requires d or seasonal_d to reduce non-stationarity")
        estimated_state_dimension = max(
            self.p + self.seasonal_p * self.seasonal_period,
            self.q + self.seasonal_q * self.seasonal_period + 1,
            self.d + self.seasonal_d * self.seasonal_period,
        )
        if estimated_state_dimension > 128:
            raise ValueError("estimated SARIMA state dimension cannot exceed 128")
        return self


class OutcomeProbabilityConfig(BaseModel):
    """One bounded binary completed-bar outcome study.

    Hyperparameters are deliberately fixed in the runner. These fields define
    only the target, causal feature warmup, chronological evaluation, and seed.
    """

    model_config = ConfigDict(extra="forbid")
    horizon: int = Field(default=6, ge=1, le=48)
    sigma_window: int = Field(default=48, ge=10, le=100)
    threshold_sigma: float = Field(default=.5, ge=.1, le=3)
    outer_folds: int = Field(default=3, ge=2, le=5)
    calibration_fraction: float = Field(default=.2, ge=.15, le=.3)
    seed: int = Field(default=42, ge=0, le=2**31 - 1)


AR_MODELS = ("ar", "ma", "arma", "arima", "sarima")
ModelName = Literal["hmm", "ar", "ma", "arma", "arima", "sarima", "outcome_probability"]


class ModelJobCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    model: ModelName
    symbol: str = Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9._:/-]+$")
    timeframe: str = Field(min_length=2, max_length=8, pattern=r"^[1-9][0-9]{0,5}[smhdw]$")
    start: datetime
    end: datetime
    as_of: datetime
    timestamp_semantics: Literal["bar_open"]
    market_calendar: str = Field(default="unknown", min_length=1, max_length=32, pattern=r"^[A-Za-z0-9_./+-]+$")
    config: HmmConfig | ArimaConfig | OutcomeProbabilityConfig

    @model_validator(mode="before")
    @classmethod
    def parse_model_config(cls, values):
        if isinstance(values, dict) and isinstance(values.get("config"), dict):
            model = values.get("model")
            parser = HmmConfig if model == "hmm" else OutcomeProbabilityConfig if model == "outcome_probability" else ArimaConfig if model in AR_MODELS else None
            if parser is not None:
                values = dict(values)
                raw = dict(values["config"])
                # Omitted structurally impossible terms normalize to explicit zero;
                # caller-supplied inconsistent non-zero terms are rejected below.
                if model in AR_MODELS:
                    structural_defaults = {
                        "ar": {"q": 0, "d": 0, "seasonal_p": 0, "seasonal_d": 0, "seasonal_q": 0, "seasonal_period": 0, "target": "log_return"},
                        "ma": {"p": 0, "d": 0, "seasonal_p": 0, "seasonal_d": 0, "seasonal_q": 0, "seasonal_period": 0, "target": "log_return"},
                        "arma": {"d": 0, "seasonal_p": 0, "seasonal_d": 0, "seasonal_q": 0, "seasonal_period": 0, "target": "log_return"},
                        "arima": {"d": 1, "seasonal_p": 0, "seasonal_d": 0, "seasonal_q": 0, "seasonal_period": 0, "target": "log_close"},
                        "sarima": {"d": 1, "target": "log_close"},
                    }[model]
                    for key, default in structural_defaults.items():
                        raw.setdefault(key, default)
                values["config"] = parser.model_validate(raw)
        return values

    @model_validator(mode="after")
    def matching_config(self):
        if self.model == "hmm":
            if not isinstance(self.config, HmmConfig):
                raise ValueError("hmm requires its matching configuration fields")
            return self
        if self.model == "outcome_probability":
            if not isinstance(self.config, OutcomeProbabilityConfig):
                raise ValueError("outcome_probability requires its matching configuration fields")
            return self
        if not isinstance(self.config, ArimaConfig):
            raise ValueError(f"{self.model} requires its matching configuration fields")
        c = self.config
        seasonal = c.seasonal_p + c.seasonal_d + c.seasonal_q
        consistent = {
            "ar": c.p >= 1 and c.q == c.d == seasonal == c.seasonal_period == 0,
            "ma": c.q >= 1 and c.p == c.d == seasonal == c.seasonal_period == 0,
            "arma": c.p >= 1 and c.q >= 1 and c.d == seasonal == c.seasonal_period == 0,
            "arima": c.d >= 1 and seasonal == c.seasonal_period == 0 and c.target == "log_close",
            "sarima": seasonal >= 1 and c.seasonal_period >= 2 and c.target == "log_close",
        }[self.model]
        if not consistent:
            raise ValueError(f"configuration is structurally inconsistent with {self.model}")
        return self


class ModelChartPayload(BaseModel):
    """Stable chart adapter envelope; model-specific sections remain additive."""

    model_config = ConfigDict(extra="allow")
    schema: Literal["ztrading.model_result.chart"]
    version: Literal[1]
    model: ModelName


class ModelResultResponse(BaseModel):
    """Version-compatible result wrapper retaining existing model-specific fields."""

    model_config = ConfigDict(extra="allow")
    model: ModelName
    chart_payload: ModelChartPayload | None = None

    @model_validator(mode="after")
    def matching_chart_model(self):
        if self.chart_payload is not None and self.chart_payload.model != self.model:
            raise ValueError("chart payload model must match the result model")
        return self


class ModelJobResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: str
    model: ModelName
    status: Literal["queued", "running", "completed", "error", "no_data", "dependency_unavailable", "cancelled", "timed_out"]
    created_at: str
    started_at: str | None
    finished_at: str | None
    cache_hit: bool
    cache: dict[str, Any]
    result: ModelResultResponse | None
    error: str | None
    error_code: Literal["error", "no_data", "dependency_unavailable", "timed_out"] | None = None
