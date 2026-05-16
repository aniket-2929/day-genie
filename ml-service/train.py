"""
Day Genie – ML Model Training Script
Trains an XGBoost regression model to predict traffic delay in minutes.
Uses synthetic data; replace with real historical data for production.
"""
import numpy as np
import pandas as pd
import joblib
import os
from sklearn.model_selection import train_test_split
from sklearn.metrics import mean_absolute_error, r2_score
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import Pipeline
from xgboost import XGBRegressor

# ── 1. Generate synthetic training data ──────────────────────────────────────
np.random.seed(42)
N = 10000

data = pd.DataFrame({
    "distance_km":    np.random.uniform(1, 100, N),
    "duration_min":   np.random.uniform(5, 180, N),
    "traffic_level":  np.random.randint(0, 3, N),       # 0,1,2
    "weather_code":   np.random.randint(0, 6, N),        # 0-5
    "hour_of_day":    np.random.randint(0, 24, N),
    "day_of_week":    np.random.randint(0, 7, N),
    "temperature":    np.random.uniform(-10, 45, N),
    "wind_speed":     np.random.uniform(0, 30, N),
    "visibility":     np.random.uniform(0, 1, N),        # normalized
})

# Simulate delay: higher traffic + bad weather + rush hour = more delay
delay = (
    data["traffic_level"] * 8
    + data["weather_code"] * 3
    + np.where((data["hour_of_day"] >= 7) & (data["hour_of_day"] <= 9), 10, 0)
    + np.where((data["hour_of_day"] >= 17) & (data["hour_of_day"] <= 19), 12, 0)
    + data["distance_km"] * 0.3
    + np.random.normal(0, 3, N)  # noise
).clip(0, 120)

data["delay_min"] = delay

# ── 2. Train/test split ───────────────────────────────────────────────────────
FEATURES = ["distance_km","duration_min","traffic_level","weather_code",
            "hour_of_day","day_of_week","temperature","wind_speed","visibility"]
X = data[FEATURES]
y = data["delay_min"]

X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

# ── 3. Build pipeline ─────────────────────────────────────────────────────────
pipeline = Pipeline([
    ("scaler", StandardScaler()),
    ("model", XGBRegressor(
        n_estimators=300,
        max_depth=6,
        learning_rate=0.05,
        subsample=0.8,
        colsample_bytree=0.8,
        random_state=42,
        n_jobs=-1
    ))
])

pipeline.fit(X_train, y_train)

# ── 4. Evaluate ───────────────────────────────────────────────────────────────
y_pred = pipeline.predict(X_test)
mae = mean_absolute_error(y_test, y_pred)
r2 = r2_score(y_test, y_pred)
print(f"✅ MAE: {mae:.2f} min  |  R²: {r2:.4f}")

# ── 5. Save model ─────────────────────────────────────────────────────────────
os.makedirs("models", exist_ok=True)
joblib.dump(pipeline, "models/delay_model.joblib")
print("💾 Model saved to models/delay_model.joblib")
