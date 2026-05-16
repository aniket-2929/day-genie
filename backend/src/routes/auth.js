const router = require('express').Router();
const { body } = require('express-validator');
const { register, login, getProfile, updatePreferences } = require('../controllers/authController');
const auth = require('../middleware/auth');

router.post('/register', [
  body('name').trim().notEmpty(),
  body('email').isEmail().normalizeEmail(),
  body('password').isLength({ min: 6 })
], register);

router.post('/login', [
  body('email').isEmail().normalizeEmail(),
  body('password').notEmpty()
], login);

router.get('/profile', auth, getProfile);
router.patch('/preferences', auth, updatePreferences);

module.exports = router;
