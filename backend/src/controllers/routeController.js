const axios = require('axios');
const pool = require('../config/db');

// Geocode an address string → { lat, lon } using Nominatim (free, no key)
const geocode = async (address) => {
  const { data } = await axios.get('https://nominatim.openstreetmap.org/search', {
    params: { q: address, format: 'json', limit: 1 },
    headers: { 'User-Agent': 'DayGenie/1.0' }   // Nominatim requires a User-Agent
  });
  if (!data.length) throw new Error(`Location not found: "${address}"`);
  return { lat: parseFloat(data[0].lat), lon: parseFloat(data[0].lon), display_name: data[0].display_name };
};

// Fetch up to 3 routes from OSRM public API (free, no key)
// OSRM returns geometry as GeoJSON coordinates [lng, lat]
const fetchOSRMRoutes = async (srcCoords, dstCoords) => {
  const coord = (c) => `${c.lon},${c.lat}`;
  const url = `https://router.project-osrm.org/route/v1/driving/${coord(srcCoords)};${coord(dstCoords)}`;
  const { data } = await axios.get(url, {
    params: { alternatives: 3, steps: true, geometries: 'geojson', overview: 'full', annotations: false }
  });
  if (data.code !== 'Ok') throw new Error(`OSRM error: ${data.code}`);
  return data.routes;
};

// Convert OSRM GeoJSON coordinates [[lng,lat],...] to [[lat,lng],...] for Leaflet
const toLatLng = (coords) => coords.map(([lng, lat]) => [lat, lng]);

// Fetch weather for coordinates
const fetchWeather = async (lat, lng) => {
  const { data } = await axios.get('https://api.openweathermap.org/data/2.5/weather', {
    params: { lat, lon: lng, appid: process.env.OPENWEATHER_API_KEY, units: 'metric' }
  });
  return {
    condition: data.weather[0].main,
    description: data.weather[0].description,
    temp: data.main.temp,
    humidity: data.main.humidity,
    wind_speed: data.wind.speed,
    visibility: data.visibility
  };
};

// Call ML microservice for delay prediction
const predictDelay = async (features) => {
  try {
    const { data } = await axios.post(`${process.env.ML_SERVICE_URL}/predict`, features, {
      timeout: 5000
    });
    return data;
  } catch {
    // Fallback: simple heuristic if ML service is down
    const delay = Math.round(features.distance_km * 0.5 + features.traffic_level * 3);
    return { predicted_delay_min: delay, confidence_score: 0.6, model_version: 'fallback' };
  }
};

// Estimate traffic level from hour-of-day (OSRM has no live traffic)
const estimateTrafficLevel = (hour) => {
  const isRush = (hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19);
  const isMidDay = hour >= 10 && hour <= 16;
  if (isRush) return { label: 'high', value: 2, multiplier: 1.45 };
  if (isMidDay) return { label: 'moderate', value: 1, multiplier: 1.2 };
  return { label: 'low', value: 0, multiplier: 1.0 };
};

// Calculate recommended departure time
const calcDepartureTime = (arrivalTime, durationMin, delayMin) => {
  const arrival = new Date(arrivalTime);
  const departure = new Date(arrival.getTime() - (durationMin + delayMin) * 60000);
  return departure;
};

exports.planRoute = async (req, res) => {
  const { source, destination, desired_arrival_time } = req.body;
  if (!source || !destination) return res.status(400).json({ error: 'Source and destination required' });

  try {
    // 1. Geocode both addresses via Nominatim
    const [srcCoords, dstCoords] = await Promise.all([geocode(source), geocode(destination)]);

    // 2. Fetch routes from OSRM
    const osrmRoutes = await fetchOSRMRoutes(srcCoords, dstCoords);
    const primary = osrmRoutes[0];

    // 3. Parse base duration & distance from OSRM — always integers for DB
    const baseDurationMin = Math.round(primary.duration / 60);      // integer
    const distanceKm     = parseFloat((primary.distance / 1000).toFixed(2)); // decimal ok

    // 4. Estimate traffic from current hour
    const now = new Date();
    const traffic = estimateTrafficLevel(now.getHours());
    const durationInTrafficMin = Math.round(baseDurationMin * traffic.multiplier); // integer

    // 5. Fetch weather at source
    const weather = await fetchWeather(srcCoords.lat, srcCoords.lon);

    // 6. ML prediction
    const mlFeatures = {
      distance_km: distanceKm,
      duration_min: baseDurationMin,
      traffic_level: traffic.value,
      weather_condition: weather.condition,
      hour_of_day: now.getHours(),
      day_of_week: now.getDay(),
      temperature: weather.temp,
      wind_speed: weather.wind_speed,
      visibility: weather.visibility
    };
    const prediction = await predictDelay(mlFeatures);
    // Ensure predicted_delay_min is always a whole integer for DB
    prediction.predicted_delay_min = Math.round(Number(prediction.predicted_delay_min));

    // 7. Recommended departure time
    const departureTime = desired_arrival_time
      ? calcDepartureTime(desired_arrival_time, durationInTrafficMin, prediction.predicted_delay_min)
      : now;

    // 8. Build steps from OSRM legs
    const steps = primary.legs[0]?.steps?.map((s) => ({
      instruction: s.maneuver?.instruction || s.name || 'Continue',
      distance: `${(s.distance / 1000).toFixed(1)} km`,
      duration: `${Math.round(s.duration / 60)} min`
    })) || [];

    // 9. Alternate routes (OSRM coords → lat/lng arrays)
    const alternates = osrmRoutes.slice(1).map((r, i) => ({
      summary: `Alternate Route ${i + 1}`,
      distance_km: parseFloat((r.distance / 1000).toFixed(2)),
      duration_min: Math.round(r.duration / 60),
      coordinates: toLatLng(r.geometry.coordinates)   // ready for Leaflet
    }));

    // 10. Savings vs slowest alternate — timeSavings must be integer
    const worstMin    = Math.max(...osrmRoutes.map((r) => r.duration / 60));
    const timeSavings = Math.max(0, Math.round(worstMin - durationInTrafficMin)); // integer
    const fuelSavings = parseFloat((timeSavings * 0.05).toFixed(2));              // decimal ok

    const routeResult = {
      source,
      destination,
      source_coords: { lat: srcCoords.lat, lng: srcCoords.lon },
      destination_coords: { lat: dstCoords.lat, lng: dstCoords.lon },
      distance_km: distanceKm,
      estimated_duration_min: durationInTrafficMin,
      predicted_delay_min: prediction.predicted_delay_min,
      confidence_score: prediction.confidence_score,
      recommended_departure_time: departureTime,
      desired_arrival_time,
      traffic_level: traffic.label,
      weather,
      primary_route: {
        summary: 'Fastest Route',
        coordinates: toLatLng(primary.geometry.coordinates),  // [[lat,lng],...]
        steps
      },
      alternate_routes: alternates,
      fuel_savings_liters: fuelSavings,
      time_savings_min: timeSavings
    };

    // 11. Save to DB if authenticated
    if (req.user) {
      const saved = await pool.query(
        `INSERT INTO route_history
          (user_id,source,destination,source_coords,destination_coords,desired_arrival_time,
           recommended_departure_time,distance_km,estimated_duration_min,predicted_delay_min,
           weather_condition,traffic_level,route_data,alternate_routes,fuel_savings_liters,time_savings_min)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING id`,
        [
          req.user.id, source, destination,
          JSON.stringify(routeResult.source_coords),
          JSON.stringify(routeResult.destination_coords),
          desired_arrival_time || null, departureTime,
          distanceKm,
          durationInTrafficMin,                          // INTEGER
          prediction.predicted_delay_min,               // INTEGER (rounded above)
          weather.condition, traffic.label,
          JSON.stringify(routeResult.primary_route),
          JSON.stringify(alternates),
          fuelSavings, timeSavings
        ]
      );
      await pool.query(
        `INSERT INTO prediction_logs(route_history_id,model_version,input_features,predicted_delay_min,confidence_score)
         VALUES($1,$2,$3,$4,$5)`,
        [saved.rows[0].id, prediction.model_version || 'v1', JSON.stringify(mlFeatures),
         prediction.predicted_delay_min, prediction.confidence_score]
      );
      routeResult.history_id = saved.rows[0].id;
    }

    res.json(routeResult);
  } catch (err) {
    console.error('planRoute error:', err.message);
    res.status(500).json({ error: err.message });
  }
};

exports.getTrafficHeatmap = async (req, res) => {
  // No paid API needed – return hour-based congestion estimate
  const hour = new Date().getHours();
  const level = estimateTrafficLevel(hour);
  res.json({ traffic_level: level.label, hour, note: 'Estimated from time-of-day heuristic' });
};
