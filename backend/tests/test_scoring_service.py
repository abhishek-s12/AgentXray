import pytest
from services.scoring import calculate_wasted_context_pct, is_wasted_file

def test_calculate_wasted_context_pct():
    # Test empty list
    assert calculate_wasted_context_pct([]) == 0.0

    # Test all files are wasted
    files_all_wasted = [
        {"tokens_cost": 1000, "is_wasted": True},
        {"tokens_cost": 2000, "is_wasted": True},
    ]
    assert calculate_wasted_context_pct(files_all_wasted) == 100.0

    # Test no files are wasted
    files_no_wasted = [
        {"tokens_cost": 1000, "is_wasted": False},
        {"tokens_cost": 2000, "is_wasted": False},
    ]
    assert calculate_wasted_context_pct(files_no_wasted) == 0.0

    # Test mixed files
    # Wasted: 3000 tokens out of 10000 total tokens -> 30%
    files_mixed = [
        {"tokens_cost": 1000, "is_wasted": True},
        {"tokens_cost": 2000, "is_wasted": True},
        {"tokens_cost": 3000, "is_wasted": False},
        {"tokens_cost": 4000, "is_wasted": False},
    ]
    assert calculate_wasted_context_pct(files_mixed) == 30.0


def test_is_wasted_file():
    # Under threshold
    assert is_wasted_file(0.15, 0.2) is True
    assert is_wasted_file(0.05, 0.2) is True

    # At or above threshold
    assert is_wasted_file(0.2, 0.2) is False
    assert is_wasted_file(0.3, 0.2) is False
