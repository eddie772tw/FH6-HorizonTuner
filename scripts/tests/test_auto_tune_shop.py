"""Engine discovery stops on positive evidence; shop OCR tolerates glyph variants."""

import hashlib
import json
import os
from pathlib import Path
from types import SimpleNamespace

import pytest

from scripts.auto_tune import collect, shop


def label(item, description="", heading="引擎"):
    return dict(heading=heading, item=item, item_alt=item, description=description)


@pytest.mark.skipif(
    not (os.environ.get("FH6_R8_CAPTURE_DIR") and os.environ.get("FH6_OCR_RUNTIME")),
    reason="Set FH6_R8_CAPTURE_DIR and FH6_OCR_RUNTIME for real-frame replay",
)
def test_r8_installed_tires_from_title_strip():
    root = Path(os.environ["FH6_R8_CAPTURE_DIR"])
    manifest = Path(__file__).with_name("fixtures") / "auto_tune_r8_shop.json"
    for case in json.loads(manifest.read_text(encoding="utf-8"))["cases"]:
        path = root / case["file"]
        assert hashlib.sha256(path.read_bytes()).hexdigest() == case["sha256"]
        assert list(shop.read_tire_size(path, case["axle"])) == case["expected"]
        other = "rear" if case["axle"] == "front" else "front"
        with pytest.raises(ValueError, match="輪胎頁面不符"):
            shop.read_tire_size(path, other)


@pytest.mark.parametrize("known_layout", [False, True])
def test_confirmed_throttle_finishes_engine_discovery(monkeypatch, known_layout):
    frames = iter(
        [
            label("進氣系統"),
            label("節氣門", "自然進氣引擎的進氣量"),
        ]
    )
    # Exhaustion detects any traversal/capture after positive NA evidence.
    monkeypatch.setattr(collect, "_frame", lambda *_: next(frames))
    monkeypatch.setattr(collect, "shop_labels", lambda frame: frame)
    monkeypatch.setattr(collect, "known_engine_layout", lambda *_: known_layout)
    keys = []
    monkeypatch.setattr(collect, "_keys", lambda _, *pressed: keys.extend(pressed))
    assert collect._engine(None) == "NA"
    assert "DOWN" not in keys
    assert "ESC" not in keys


def test_throttle_without_na_description_keeps_searching_for_boost(monkeypatch):
    frames = iter(
        [
            label("節氣門", "改善引擎進氣效率"),
            label("節氣門", "改善引擎進氣效率"),
            label("雙渦輪增壓器"),
        ]
    )
    monkeypatch.setattr(collect, "_frame", lambda *_: next(frames))
    monkeypatch.setattr(collect, "shop_labels", lambda frame: frame)
    monkeypatch.setattr(collect, "known_engine_layout", lambda *_: False)
    monkeypatch.setattr(collect, "_keys", lambda *_: None)
    assert collect._engine(None) == "TwinTurbo"


@pytest.mark.parametrize(
    "raw, expected",
    [
        (label("双涡轮增压器"), "TwinTurbo"),
        (label("单渦轮增壓器"), "Turbo"),
        (label("离心式机械增压器"), "Supercharger"),
        (label("容积式机械增压器"), "Supercharger"),
        (label("节气门", "自然进气引擎"), "NA"),
        (label("節氣門", "自然進氣引擎"), "NA"),
        (label("節氣門", "改善反應"), None),
        (label("進氣系統", "自然進氣引擎"), None),
        (label("渦輪中冷器"), None),
    ],
)
def test_engine_evidence_from_normalized_ocr(monkeypatch, raw, expected):
    monkeypatch.setattr(shop, "ocr_regions", lambda *_args, **_kwargs: raw)
    assert shop.engine_induction(shop.shop_labels(None)) == expected


@pytest.mark.parametrize(
    "heading, accepted",
    [("升级商店", True), ("升級商店", True), ("引擎", False), ("升级套件", False)],
)
def test_return_to_shop_uses_heading_not_description(monkeypatch, heading, accepted):
    # Exact text reported by the user; the description is unrelated to navigation.
    returned = label("引擎", "可以新增高進氣量凸輪軸、較硬的氣閥彈簧、強", heading)
    frames = {
        "upgrade-shop": label("引擎", heading="升級商店"),
        "shop-after-engine": returned,
        "tyres-category": label("踏面膠料", heading="輪胎與輪圈"),
    }
    monkeypatch.setattr(collect, "_frame", lambda _, name: name)
    monkeypatch.setattr(
        shop, "ocr_regions", lambda path, *_args, **_kwargs: frames[path]
    )
    monkeypatch.setattr(collect, "_engine", lambda _: "NA")
    monkeypatch.setattr(collect, "_keys", lambda *_: None)
    monkeypatch.setattr(collect, "_find_tires", lambda _: {"tireType": "Sport"})
    device = SimpleNamespace(click=lambda *_: None, log=lambda _: None)
    if accepted:
        assert collect._shop(device) == dict(
            tireType="Sport", induction="NA", isElectric=False
        )
    else:
        with pytest.raises(ValueError, match="尚未返回升級商店"):
            collect._shop(device)


def test_shop_normalization_preserves_numeric_values_and_wrong_page_guard(monkeypatch):
    raw = label("节气门", "−2.1° / 33.5 psi", "升级商店")
    monkeypatch.setattr(shop, "ocr_regions", lambda *_args, **_kwargs: raw)
    parsed = shop.shop_labels(None)
    assert parsed["description"] == "-2.1°/33.5psi"
    with pytest.raises(ValueError, match="引擎分類無法辨識"):
        shop.engine_induction(parsed)
