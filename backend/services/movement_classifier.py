import os
import pickle
from typing import Dict, Iterable, List


MODEL_PATH = os.environ.get("MOVEMENT_MODEL_PATH", "private/movement_classifier.pkl")


def flatten_feature_vector(features: Dict) -> List[float]:
    names = (
        ("x", "mean"), ("x", "std"), ("x", "min"), ("x", "max"), ("x", "rms"),
        ("y", "mean"), ("y", "std"), ("y", "min"), ("y", "max"), ("y", "rms"),
        ("z", "mean"), ("z", "std"), ("z", "min"), ("z", "max"), ("z", "rms"),
        ("emg", "mean"), ("emg", "std"), ("emg", "min"), ("emg", "max"), ("emg", "rms"),
        ("acceleration_magnitude", "mean"), ("acceleration_magnitude", "std"),
        ("acceleration_magnitude", "rms"),
    )
    vector = []
    for section, metric in names:
        try:
            vector.append(float(features[section][metric]))
        except (KeyError, TypeError):
            vector.append(0.0)
    vector.extend([
        float(features.get("peak_count", 0)),
        float(features.get("movement_duration", 0)),
        float(features.get("movement_consistency", 0)),
    ])
    return vector


def predict_movement(features: Dict) -> Dict:
    if not os.path.exists(MODEL_PATH):
        return {
            "status": "pending_training_data",
            "model_available": False,
            "message": (
                "Feature extraction is ready, but no validated labelled training "
                "dataset or trained clinical model is configured."
            ),
        }
    try:
        with open(MODEL_PATH, "rb") as model_file:
            model = pickle.load(model_file)
        vector = flatten_feature_vector(features)
        predicted = model.predict([vector])[0]
        confidence = None
        if hasattr(model, "predict_proba"):
            confidence = float(max(model.predict_proba([vector])[0]))
        return {
            "status": str(predicted),
            "model_available": True,
            "confidence": confidence,
            "clinical_note": "Algorithmic estimate only; not a diagnosis or impairment-severity claim.",
        }
    except Exception as exc:
        return {
            "status": "model_load_error",
            "model_available": False,
            "message": str(exc),
        }
