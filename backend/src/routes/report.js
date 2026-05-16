const router = require('express').Router();
const { exportTripPDF } = require('../controllers/reportController');
const auth = require('../middleware/auth');

router.get('/trip/:id/pdf', auth, exportTripPDF);

module.exports = router;
