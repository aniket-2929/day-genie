"""
Day Genie ML Service – FastAPI
Serves traffic delay predictions using a trained XGBoost/RandomForest model.
"""
import os
import joblib
import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from dotenv import load_dotenv

load_dotenv()

app = FastAPI(title="Day Genie ML Service", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Load model at startup
MODEL_PATH = os.getenv("MODEL_PATH", "models/delay_model.joblib")
model = None

@app.on_event("startup")
def load_model():
    global model
    if os.path.exists(MODEL_PATH):
        model = joblib.load(MODEL_PATH)
        print(f"✅ Model loaded from {MODEL_PATH}")
    else:
        print("⚠️  No trained model found. Run train.py first.")


class PredictionInput(BaseModel):
    distance_km: float
    duration_min: float
    traffic_level: int          # 0=low, 1=moderate, 2=high
    weather_condition: str      # Clear, Rain, Snow, Fog, etc.
    hour_of_day: int
    day_of_week: int            # 0=Monday, 6=Sunday
    temperature: float
    wind_speed: float
    visibility: float


# Encode weather condition to numeric
WEATHER_MAP = {
    "Clear": 0, "Clouds": 1, "Rain": 2, "Drizzle": 2,
    "Thunderstorm": 3, "Snow": 4, "Fog": 5, "Mist": 5, "Haze": 5
}


def encode_features(inp: PredictionInput) -> np.ndarray:
    weather_code = WEATHER_MAP.get(inp.weather_condition, 1)
    # Feature order must match training
    return np.array([[
        inp.distance_km,
        inp.duration_min,
        inp.traffic_level,
        weather_code,
        inp.hour_of_day,
        inp.day_of_week,
        inp.temperature,
        inp.wind_speed,
        inp.visibility / 10000  # normalize visibility
    ]])


@app.post("/predict")
def predict(inp: PredictionInput):
    if model is None:
        # Return heuristic if model not trained yet
        delay = round(inp.distance_km * 0.4 + inp.traffic_level * 4)
        return {"predicted_delay_min": delay, "confidence_score": 0.5, "model_version": "heuristic"}

    features = encode_features(inp)
    prediction = float(model.predict(features)[0])
    prediction = max(0, round(prediction, 1))

    # Confidence via prediction interval (approximation)
    confidence = min(0.95, max(0.5, 1 - (prediction / 120)))

    return {
        "predicted_delay_min": round(max(0, prediction)),   # always a number
        "confidence_score": round(confidence, 3),
        "model_version": "xgboost-v1"
    }


@app.get("/health")
def health():
    return {"status": "OK", "model_loaded": model is not None}


@app.get("/model/info")
def model_info():
    if model is None:
        raise HTTPException(status_code=404, detail="Model not loaded")
    return {"type": str(type(model).__name__), "version": "xgboost-v1"}
