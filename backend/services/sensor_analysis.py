import math
from typing import Dict, Iterable, List


def moving_average(values: List[float], window: int = 5) -> List[float]:
    if window <= 1:
        return list(values)
    result = []
    for i in range(len(values)):
        start = max(0, i - window + 1)
        chunk = values[start:i + 1]
        result.append(sum(chunk) / len(chunk))
    return result


def count_repetitions(
    xyz_values: Iterable[Dict],
    threshold: float = 1.25,
    minimum_samples: int = 8,
) -> Dict:
    points = list(xyz_values)
    if len(points) < minimum_samples:
        return {"repetition_count": 0, "phase": "idle", "detected": False}

    magnitudes = [math.sqrt(p["x"] ** 2 + p["y"] ** 2 + p["z"] ** 2) for p in points]
    filtered = moving_average(magnitudes, 5)
    baseline = sum(filtered[: min(10, len(filtered))]) / min(10, len(filtered))
    state = "rest"
    count = 0
    peak = baseline
    trough = baseline

    for value in filtered:
        delta = value - baseline
        if state == "rest" and abs(delta) >= threshold:
            state = "up" if delta > 0 else "down"
            peak = value
            trough = value
        elif state == "up":
            peak = max(peak, value)
            if value <= baseline + threshold * 0.25:
                state = "down"
        elif state == "down":
            trough = min(trough, value)
            if value >= baseline - threshold * 0.25:
                count += 1
                state = "rest"

    return {
        "repetition_count": count,
        "phase": state,
        "baseline": round(baseline, 4),
        "peak_magnitude": round(max(filtered), 4),
        "detected": count > 0,
    }


def analyze_emg(emg_values: Iterable[float], adc_reference: float = 1023.0,
                activation_threshold: float = 20.0) -> Dict:
    raw = [float(v) for v in emg_values if v is not None]
    if not raw:
        return {
            "raw_mean": 0.0, "raw_max": 0.0, "rms_emg": 0.0,
            "activation_duration_seconds": 0.0,
            "active_samples": 0, "adc_reference": adc_reference,
            "calibration_status": "uncalibrated",
        }

    rms = math.sqrt(sum(v * v for v in raw) / len(raw))
    mean = sum(raw) / len(raw)
    active = sum(1 for v in raw if abs(v - mean) >= activation_threshold)
    return {
        "raw_mean": round(mean, 4),
        "raw_max": round(max(raw), 4),
        "rms_emg": round(rms, 4),
        "active_samples": active,
        "activation_duration_seconds": round(active / max(len(raw), 1) * 30.0, 3),
        "adc_reference": adc_reference,
        "calibration_status": "raw ADC values; calibrated EMG model pending",
    }


def extract_movement_features(samples: Iterable[Dict]) -> Dict:
    rows = list(samples)
    if not rows:
        return {"peak_count": 0, "movement_duration": 0.0,
                "movement_consistency": 0.0, "feature_status": "insufficient_data"}

    xs = [float(r["x"]) for r in rows]
    ys = [float(r["y"]) for r in rows]
    zs = [float(r["z"]) for r in rows]
    emg = [float(r["emg"]) for r in rows]
    magnitudes = [float(r.get("acceleration_magnitude", (x*x+y*y+z*z)**0.5))
                  for r, x, y, z in zip(rows, xs, ys, zs)]

    def stats(values):
        mean = sum(values) / len(values)
        rms = math.sqrt(sum(v*v for v in values) / len(values))
        variance = sum((v-mean)**2 for v in values) / len(values)
        return {"mean": mean, "std": variance**0.5, "min": min(values),
                "max": max(values), "rms": rms}

    durations = [float(r.get("timestamp", i)) for i, r in enumerate(rows)]
    duration = max(0.0, durations[-1] - durations[0]) if len(durations) > 1 else 0.0
    peak_count = sum(
        1 for i in range(1, len(magnitudes)-1)
        if magnitudes[i] > magnitudes[i-1] and magnitudes[i] >= magnitudes[i+1]
    )
    consistency = 100.0 - stats(magnitudes)["std"]
    return {
        "x": stats(xs), "y": stats(ys), "z": stats(zs),
        "emg": stats(emg), "acceleration_magnitude": stats(magnitudes),
        "peak_count": peak_count,
        "movement_duration": round(duration, 3),
        "movement_consistency": round(max(0.0, min(100.0, consistency)), 3),
    }
