const axios = require('axios');

exports.getWeather = async (req, res) => {
  const { lat, lng, city } = req.query;
  try {
    const params = { appid: process.env.OPENWEATHER_API_KEY, units: 'metric' };
    if (lat && lng) { params.lat = lat; params.lon = lng; }
    else if (city) { params.q = city; }
    else return res.status(400).json({ error: 'Provide lat/lng or city' });

    const { data } = await axios.get('https://api.openweathermap.org/data/2.5/weather', { params });
    res.json({
      city: data.name,
      condition: data.weather[0].main,
      description: data.weather[0].description,
      icon: `https://openweathermap.org/img/wn/${data.weather[0].icon}@2x.png`,
      temp: data.main.temp,
      feels_like: data.main.feels_like,
      humidity: data.main.humidity,
      wind_speed: data.wind.speed,
      visibility: data.visibility
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getForecast = async (req, res) => {
  const { lat, lng } = req.query;
  try {
    const { data } = await axios.get('https://api.openweathermap.org/data/2.5/forecast', {
      params: { lat, lon: lng, appid: process.env.OPENWEATHER_API_KEY, units: 'metric', cnt: 8 }
    });
    const forecast = data.list.map((item) => ({
      time: item.dt_txt,
      temp: item.main.temp,
      condition: item.weather[0].main,
      wind_speed: item.wind.speed
    }));
    res.json(forecast);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
