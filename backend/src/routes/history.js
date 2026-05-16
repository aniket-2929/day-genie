const router = require('express').Router();
const { getHistory, getHistoryById, deleteHistory, getStats } = require('../controllers/historyController');
const auth = require('../middleware/auth');

router.use(auth);
router.get('/', getHistory);
router.get('/stats', getStats);
router.get('/:id', getHistoryById);
router.delete('/:id', deleteHistory);

module.exports = router;
