const router = require('express').Router();
const { planRoute, getTrafficHeatmap } = require('../controllers/routeController');
const auth = require('../middleware/auth');

// Auth is optional for route planning (saves history only if logged in)
const optionalAuth = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (token) {
    try {
      const jwt = require('jsonwebtoken');
      req.user = jwt.verify(token, process.env.JWT_SECRET);
    } catch {}
  }
  next();
};

router.post('/plan', optionalAuth, planRoute);
router.get('/heatmap', auth, getTrafficHeatmap);

module.exports = router;
