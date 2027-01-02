const path = require('path');
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const dotenv = require('dotenv');

// Load server/.env first (if present), then fallback to parent .env (never fails if absent on Render)
dotenv.config({ path: path.resolve(__dirname, '.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const { requireAuth } = require('./middleware/auth');
const { securityHeaders, createCorsOptions, createRateLimiter } = require('./middleware/security');
const {
  validateDisplayName,
  validateAvatar,
  validateLanguage,
  validateTier,
  validateModuleId,
  validateXpGained,
  validateChatMessage,
} = require('./middleware/validate');
const {
  computeNextStreak,
  applyModuleAndXpUpdate,
  serializePrivateUser,
  serializePublicLeaderboardUser,
} = require('./lib/progress');
const aiRoutes = require('./routes/ai');
const ttsRoutes = require('./routes/tts');

const app = express();
app.set('trust proxy', 1);
app.use(securityHeaders);
app.use(cors(createCorsOptions()));
app.use(express.json({ limit: '100kb' }));

const globalRateLimit = createRateLimiter({ windowMs: 60_000, max: 120 });
const chatPostLimit = createRateLimiter({
  windowMs: 60_000,
  max: 5,
  message: 'Please wait a moment before sending another chat message.',
});
app.use('/api', globalRateLimit);

const PORT = process.env.PORT || 5005;
const MONGO_URI = process.env.MONGO_URI;

if (!MONGO_URI) {
  console.warn('⚠️ MONGO_URI is not defined. Database routes will return 503.');
} else {
  mongoose
    .connect(MONGO_URI)
    .then(() => console.log('✅ Connected to MongoDB!'))
    .catch((err) => console.error('❌ MongoDB Connection Error:', err.message));
}

// User Schema
const userSchema = new mongoose.Schema(
  {
    firebaseUid: { type: String, unique: true, sparse: true, index: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 40 },
    avatar: { type: String, default: 'tiger' },
    xp: { type: Number, default: 0, min: 0 },
    streak: { type: Number, default: 1, min: 0 },
    lastLoginDate: { type: Date, default: Date.now },
    level: { type: String, default: 'Beginner - Level 1' },
    levelProgress: { type: Number, default: 0, min: 0, max: 100 },
    learningLanguage: { type: String, default: 'tamil' },
    completedModules: { type: [String], default: [] },
    lastBonusDate: { type: Date, default: null },
  },
  { timestamps: true }
);
const User = mongoose.model('User', userSchema);

// Message Schema (with kid-safe report/hide support)
const messageSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, maxlength: 150 },
    authorId: { type: String, required: true, index: true },
    authorName: { type: String, required: true, maxlength: 40 },
    authorAvatar: { type: String, default: 'tiger' },
    reportedBy: { type: [String], default: [] },
    hidden: { type: Boolean, default: false },
    timestamp: { type: Date, default: Date.now },
  },
  { timestamps: true }
);
const Message = mongoose.model('Message', messageSchema);

function requireDb(_req, res, next) {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: 'Database is waking up. Please try again shortly.' });
  }
  return next();
}

async function findOrCreateUserFromAuth(authUser, preferredName) {
  const email = authUser.email;
  if (!email) {
    throw new Error('Account email is required.');
  }

  let user = await User.findOne({ $or: [{ firebaseUid: authUser.uid }, { email }] });
  const now = new Date();

  if (!user) {
    const safeNameCheck = validateDisplayName(preferredName || authUser.name || email.split('@')[0]);
    user = new User({
      firebaseUid: authUser.uid,
      email,
      name: safeNameCheck.value || 'Champion',
      lastLoginDate: now,
      streak: 1,
    });
    await user.save();
  } else {
    if (!user.firebaseUid) user.firebaseUid = authUser.uid;
    user.streak = computeNextStreak(user.streak, user.lastLoginDate, now);
    user.lastLoginDate = now;
    await user.save();
  }
  return user;
}

// Public health check for free uptime monitors
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    dbConnected: mongoose.connection.readyState === 1,
    timestamp: new Date().toISOString(),
  });
});

// Server-side AI proxy (authenticated + rate-limited)
app.use('/api/ai', aiRoutes);

// Free native-voice TTS audio proxy (cached, rate-limited)
app.use('/api/tts', ttsRoutes);

// Authenticated: Login / sync current user
app.post('/api/login', requireAuth, requireDb, async (req, res) => {
  try {
    const user = await findOrCreateUserFromAuth(req.user, req.body?.name);
    return res.json(serializePrivateUser(user));
  } catch (err) {
    console.error('POST /api/login error:', err.message);
    return res.status(500).json({ error: 'Unable to sign in right now.' });
  }
});

// Authenticated: Register / create profile for current Firebase user
app.post('/api/register', requireAuth, requireDb, async (req, res) => {
  try {
    const nameInput = req.body?.name;
    if (nameInput !== undefined) {
      const check = validateDisplayName(nameInput);
      if (check.error) return res.status(400).json({ error: check.error });
    }
    const user = await findOrCreateUserFromAuth(req.user, nameInput);
    return res.status(201).json(serializePrivateUser(user));
  } catch (err) {
    console.error('POST /api/register error:', err.message);
    return res.status(500).json({ error: 'Unable to create account right now.' });
  }
});

// Authenticated: Update assessment starting tier (never erases earned XP)
app.post('/api/update-level', requireAuth, requireDb, async (req, res) => {
  try {
    const tierCheck = validateTier(req.body?.levelTier);
    if (tierCheck.error) return res.status(400).json({ error: tierCheck.error });

    const user = await findOrCreateUserFromAuth(req.user);
    user.level = `${tierCheck.value} - Level 1`;
    user.completedModules = [];
    user.levelProgress = 0;
    await user.save();

    return res.json(serializePrivateUser(user));
  } catch (err) {
    console.error('POST /api/update-level error:', err.message);
    return res.status(500).json({ error: 'Unable to update level right now.' });
  }
});

// Authenticated: Update profile (name & avatar)
app.post('/api/update-profile', requireAuth, requireDb, async (req, res) => {
  try {
    const nameCheck = validateDisplayName(req.body?.name);
    if (nameCheck.error) return res.status(400).json({ error: nameCheck.error });
    const avatarCheck = validateAvatar(req.body?.avatar);
    if (avatarCheck.error) return res.status(400).json({ error: avatarCheck.error });

    const user = await findOrCreateUserFromAuth(req.user);
    user.name = nameCheck.value;
    user.avatar = avatarCheck.value;
    await user.save();

    return res.json(serializePrivateUser(user));
  } catch (err) {
    console.error('POST /api/update-profile error:', err.message);
    return res.status(500).json({ error: 'Unable to update profile right now.' });
  }
});

// Authenticated: Update learning language
app.post('/api/update-language', requireAuth, requireDb, async (req, res) => {
  try {
    const langCheck = validateLanguage(req.body?.learningLanguage);
    if (langCheck.error) return res.status(400).json({ error: langCheck.error });

    const user = await findOrCreateUserFromAuth(req.user);
    user.learningLanguage = langCheck.value;
    await user.save();

    return res.json(serializePrivateUser(user));
  } catch (err) {
    console.error('POST /api/update-language error:', err.message);
    return res.status(500).json({ error: 'Unable to update language right now.' });
  }
});

// Authenticated: Update XP and module completion (bounded server-side)
app.post('/api/update-progress', requireAuth, requireDb, async (req, res) => {
  try {
    const xpCheck = validateXpGained(req.body?.xpGained);
    if (xpCheck.error) return res.status(400).json({ error: xpCheck.error });
    const modCheck = validateModuleId(req.body?.completedModule);
    if (modCheck.error) return res.status(400).json({ error: modCheck.error });

    const user = await findOrCreateUserFromAuth(req.user);
    const updated = applyModuleAndXpUpdate(user, {
      xpGained: xpCheck.value,
      completedModule: modCheck.value,
    });

    user.xp = updated.xp;
    user.level = updated.level;
    user.levelProgress = updated.levelProgress;
    user.completedModules = updated.completedModules;
    await user.save();

    return res.json({
      ...serializePrivateUser(user),
      leveledUp: updated.leveledUp,
      newTier: updated.newTier,
    });
  } catch (err) {
    console.error('POST /api/update-progress error:', err.message);
    return res.status(500).json({ error: 'Unable to save progress right now.' });
  }
});

// Authenticated: Claim daily bonus XP once per UTC day
app.post('/api/daily-bonus', requireAuth, requireDb, async (req, res) => {
  try {
    const user = await findOrCreateUserFromAuth(req.user);
    const now = new Date();
    const todayKey = `${now.getUTCFullYear()}-${now.getUTCMonth()}-${now.getUTCDate()}`;
    const lastKey = user.lastBonusDate
      ? `${user.lastBonusDate.getUTCFullYear()}-${user.lastBonusDate.getUTCMonth()}-${user.lastBonusDate.getUTCDate()}`
      : null;

    if (lastKey === todayKey) {
      return res.json({ awarded: false, user: serializePrivateUser(user) });
    }

    user.xp = (Number(user.xp) || 0) + 10;
    user.lastBonusDate = now;
    await user.save();
    return res.json({ awarded: true, xpAwarded: 10, user: serializePrivateUser(user) });
  } catch (err) {
    console.error('POST /api/daily-bonus error:', err.message);
    return res.status(500).json({ error: 'Unable to claim daily bonus right now.' });
  }
});

// Authenticated: Account deletion (privacy / GDPR / child-data erasure)
app.delete('/api/account', requireAuth, requireDb, async (req, res) => {
  try {
    const user = await User.findOneAndDelete({
      $or: [{ firebaseUid: req.user.uid }, ...(req.user.email ? [{ email: req.user.email }] : [])],
    });
    if (user) {
      await Message.deleteMany({ authorId: String(user._id) });
    }
    return res.json({ deleted: true });
  } catch (err) {
    console.error('DELETE /api/account error:', err.message);
    return res.status(500).json({ error: 'Unable to delete account right now.' });
  }
});

// Public aggregate stats (no PII)
app.get('/api/community', requireDb, async (_req, res) => {
  try {
    const [totalUsers, agg] = await Promise.all([
      User.countDocuments(),
      User.aggregate([{ $group: { _id: null, totalXP: { $sum: '$xp' } } }]),
    ]);
    return res.json({ totalUsers, totalXP: agg[0]?.totalXP || 0 });
  } catch (err) {
    console.error('GET /api/community error:', err.message);
    return res.status(500).json({ error: 'Unable to load community stats.' });
  }
});

// Public read of non-hidden messages (no emails exposed)
app.get('/api/messages', requireDb, async (_req, res) => {
  try {
    const messages = await Message.find(
      { hidden: { $ne: true } },
      'text authorId authorName authorAvatar timestamp'
    )
      .sort({ timestamp: -1 })
      .limit(50)
      .lean();
    return res.json(messages);
  } catch (err) {
    console.error('GET /api/messages error:', err.message);
    return res.status(500).json({ error: 'Unable to load chat messages.' });
  }
});

// Authenticated & moderated message creation
app.post('/api/messages', requireAuth, requireDb, chatPostLimit, async (req, res) => {
  try {
    const msgCheck = validateChatMessage(req.body?.text);
    if (msgCheck.error) return res.status(400).json({ error: msgCheck.error });

    const user = await findOrCreateUserFromAuth(req.user);
    const newMessage = await Message.create({
      text: msgCheck.value,
      authorId: String(user._id),
      authorName: user.name,
      authorAvatar: user.avatar || 'tiger',
    });

    return res.status(201).json({
      _id: String(newMessage._id),
      text: newMessage.text,
      authorId: newMessage.authorId,
      authorName: newMessage.authorName,
      authorAvatar: newMessage.authorAvatar,
      timestamp: newMessage.timestamp,
    });
  } catch (err) {
    console.error('POST /api/messages error:', err.message);
    return res.status(500).json({ error: 'Unable to post message right now.' });
  }
});

// Authenticated: Report unsafe chat message (auto-hides at 3 unique reports)
app.post('/api/messages/:id/report', requireAuth, requireDb, async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: 'Invalid message ID.' });
    }
    const msg = await Message.findById(id);
    if (!msg) return res.status(404).json({ error: 'Message not found.' });

    if (!msg.reportedBy.includes(req.user.uid)) {
      msg.reportedBy.push(req.user.uid);
      if (msg.reportedBy.length >= 3) msg.hidden = true;
      await msg.save();
    }
    return res.json({ reported: true, hidden: msg.hidden });
  } catch (err) {
    console.error('POST /api/messages/:id/report error:', err.message);
    return res.status(500).json({ error: 'Unable to report message.' });
  }
});

// Public leaderboard (no email addresses exposed)
app.get('/api/leaderboard', requireDb, async (_req, res) => {
  try {
    const users = await User.find({}, 'name avatar xp level')
      .sort({ xp: -1 })
      .limit(50)
      .lean();
    return res.json(users.map(serializePublicLeaderboardUser));
  } catch (err) {
    console.error('GET /api/leaderboard error:', err.message);
    return res.status(500).json({ error: 'Unable to load leaderboard.' });
  }
});

// Global error fallback (never leaks stack traces)
app.use((err, _req, res, _next) => {
  console.error('Unhandled server error:', err?.message);
  return res.status(err?.status || 500).json({ error: 'Something went wrong on the server.' });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

module.exports = app;
