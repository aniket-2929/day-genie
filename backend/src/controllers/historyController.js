const pool = require('../config/db');

exports.getHistory = async (req, res) => {
  const { page = 1, limit = 10 } = req.query;
  const offset = (page - 1) * limit;
  try {
    const result = await pool.query(
      `SELECT id,source,destination,distance_km,estimated_duration_min,predicted_delay_min,
              traffic_level,weather_condition,recommended_departure_time,created_at
       FROM route_history WHERE user_id=$1
       ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
      [req.user.id, limit, offset]
    );
    const count = await pool.query('SELECT COUNT(*) FROM route_history WHERE user_id=$1', [req.user.id]);
    res.json({ routes: result.rows, total: parseInt(count.rows[0].count), page: +page, limit: +limit });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getHistoryById = async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM route_history WHERE id=$1 AND user_id=$2',
      [req.params.id, req.user.id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'Not found' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.deleteHistory = async (req, res) => {
  try {
    await pool.query('DELETE FROM route_history WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id]);
    res.json({ message: 'Deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

exports.getStats = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
        COUNT(*) as total_trips,
        ROUND(AVG(predicted_delay_min),1) as avg_delay_min,
        ROUND(SUM(fuel_savings_liters),2) as total_fuel_saved,
        ROUND(SUM(time_savings_min),0) as total_time_saved_min,
        ROUND(SUM(distance_km),1) as total_distance_km
       FROM route_history WHERE user_id=$1`,
      [req.user.id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
