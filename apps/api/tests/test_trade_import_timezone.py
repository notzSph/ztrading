from datetime import datetime, timezone
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.libs.helpers.tradelog import parse_trades_from_csv
from app.schemas.trade import TradeCsvImport


FIXTURES = Path(__file__).parent / "fixtures"


def fixture(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


def as_python(value) -> datetime:
    return value.to_pydatetime()


def test_new_york_naive_wall_times_use_standard_and_daylight_offsets():
    trades = parse_trades_from_csv(
        fixture("tradovate_naive_times.csv"),
        source_timezone="America/New_York",
    ).set_index("id")

    assert as_python(trades.loc["winter", "entry_time"]) == datetime(
        2026, 1, 29, 16, 32, tzinfo=timezone.utc
    )
    assert as_python(trades.loc["summer", "entry_time"]) == datetime(
        2026, 7, 29, 15, 32, tzinfo=timezone.utc
    )


def test_utc_and_other_iana_zones_are_supported():
    csv = fixture("tradovate_naive_times.csv")
    utc = parse_trades_from_csv(csv, source_timezone="UTC").set_index("id")
    rome = parse_trades_from_csv(csv, source_timezone="Europe/Rome").set_index("id")

    assert as_python(utc.loc["winter", "entry_time"]) == datetime(
        2026, 1, 29, 11, 32, tzinfo=timezone.utc
    )
    assert as_python(rome.loc["summer", "entry_time"]) == datetime(
        2026, 7, 29, 9, 32, tzinfo=timezone.utc
    )


def test_aware_and_unix_timestamps_keep_their_instants():
    trades = parse_trades_from_csv(
        fixture("tradovate_instant_times.csv"),
        source_timezone="Asia/Tokyo",
    ).set_index("id")
    expected_entry = datetime(2026, 1, 29, 16, 32, tzinfo=timezone.utc)
    expected_exit = datetime(2026, 1, 29, 16, 33, tzinfo=timezone.utc)

    assert as_python(trades.loc["aware", "entry_time"]) == expected_entry
    assert as_python(trades.loc["aware", "exit_time"]) == expected_exit
    assert as_python(trades.loc["unix", "entry_time"]) == expected_entry
    assert as_python(trades.loc["unix", "exit_time"]) == expected_exit


@pytest.mark.parametrize(
    ("filename", "message"),
    [
        ("tradovate_dst_ambiguous.csv", "is ambiguous in America/New_York"),
        ("tradovate_dst_nonexistent.csv", "does not exist in America/New_York"),
    ],
)
def test_dst_transition_wall_times_are_rejected(filename: str, message: str):
    with pytest.raises(ValueError, match=message):
        parse_trades_from_csv(
            fixture(filename),
            source_timezone="America/New_York",
        )


def test_import_contract_requires_a_valid_explicit_iana_timezone():
    with pytest.raises(ValueError, match="source_timezone is required"):
        parse_trades_from_csv(fixture("tradovate_naive_times.csv"))

    with pytest.raises(ValidationError, match="Field required"):
        TradeCsvImport(csv_data="header", std_ticker=True)

    with pytest.raises(ValidationError, match="not a valid IANA timezone"):
        TradeCsvImport(
            csv_data="header",
            source_timezone="New_York",
            std_ticker=True,
        )


def test_import_contract_bounds_bytes_ids_and_unknown_fields():
    with pytest.raises(ValidationError, match="maximum byte size"):
        TradeCsvImport(
            csv_data="é" * 2_500_001,
            source_timezone="UTC",
        )

    with pytest.raises(ValidationError):
        TradeCsvImport(
            csv_data="header",
            source_timezone="UTC",
            target_account_id=0,
        )

    with pytest.raises(ValidationError, match="Extra inputs are not permitted"):
        TradeCsvImport(
            csv_data="header",
            source_timezone="UTC",
            unexpected=True,
        )
