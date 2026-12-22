const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const PORT = process.env.PORT || 5000;
const isProduction = process.env.NODE_ENV === 'production';

let ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
if (!ADMIN_PASSWORD) {
  if (isProduction) {
    console.error('ADMIN_PASSWORD is required in production. Set it in your environment variables.');
    process.exit(1);
  }
  ADMIN_PASSWORD = 'admin123';
  console.warn('WARNING: ADMIN_PASSWORD not set. Using dev password "admin123". Set ADMIN_PASSWORD in .env before deploying.');
}

let JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  if (isProduction) {
    console.error('JWT_SECRET is required in production. Set it in your environment variables.');
    process.exit(1);
  }
  JWT_SECRET = 'dev-only-secret-change-me';
  console.warn('WARNING: JWT_SECRET not set. Using a dev-only secret. Set JWT_SECRET in .env before deploying.');
}

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

// ---------- Models ----------
const studentSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    className: { type: String, required: true, trim: true },
    subject: { type: String, trim: true, default: '' },
    teachingTime: { type: String, trim: true, default: '' },
    monthlyDays: { type: Number, default: 12, min: 0, max: 31 },
    monthlyFee: { type: Number, default: 0, min: 0 },
    guardianPhone: { type: String, trim: true, default: '' },
    address: { type: String, trim: true, default: '' },
    archived: { type: Boolean, default: false },
  },
  { timestamps: true }
);

const attendanceSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    date: { type: String, required: true }, // YYYY-MM-DD (local date)
    status: { type: String, enum: ['present', 'absent', 'note'], required: true },
    note: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);
attendanceSchema.index({ student: 1, date: 1 }, { unique: true });

const paymentSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    month: { type: String, required: true }, // YYYY-MM
    amount: { type: Number, required: true, min: 0 },
    date: { type: String, required: true }, // YYYY-MM-DD
    note: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

const Student = mongoose.model('Student', studentSchema);
const Attendance = mongoose.model('Attendance', attendanceSchema);
const Payment = mongoose.model('Payment', paymentSchema);

// ---------- Helpers ----------
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;

function isValidDate(s) {
  if (!DATE_RE.test(s || '')) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}
function isValidMonth(s) {
  if (!MONTH_RE.test(s || '')) return false;
  const m = Number(s.split('-')[1]);
  return m >= 1 && m <= 12;
}
function bad(res, message) {
  return res.status(400).json({ error: message });
}
function passwordsMatch(input, expected) {
  const a = crypto.createHash('sha256').update(String(input || '')).digest();
  const b = crypto.createHash('sha256').update(String(expected || '')).digest();
  return crypto.timingSafeEqual(a, b);
}
function cleanStudentBody(body) {
  const out = {};
  if (body.name !== undefined) out.name = String(body.name).trim();
  if (body.className !== undefined) out.className = String(body.className).trim();
  if (body.subject !== undefined) out.subject = String(body.subject).trim();
  if (body.teachingTime !== undefined) out.teachingTime = String(body.teachingTime).trim();
  if (body.guardianPhone !== undefined) out.guardianPhone = String(body.guardianPhone).trim();
  if (body.address !== undefined) out.address = String(body.address).trim();
  if (body.monthlyDays !== undefined) out.monthlyDays = Number(body.monthlyDays) || 0;
  if (body.monthlyFee !== undefined) out.monthlyFee = Number(body.monthlyFee) || 0;
  if (body.archived !== undefined) out.archived = Boolean(body.archived);
  return out;
}

// ---------- Auth ----------
function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Login required' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Session expired, please login again' });
  }
}

app.get('/api/health', (req, res) => {
  res.json({ ok: true, db: mongoose.connection.readyState === 1 ? 'connected' : 'not-connected' });
});

app.post('/api/auth/login', (req, res) => {
  const { password } = req.body || {};
  if (!passwordsMatch(password, ADMIN_PASSWORD)) {
    return res.status(401).json({ error: 'ভুল password' });
  }
  const token = jwt.sign({ role: 'admin' }, JWT_SECRET, { expiresIn: '30d' });
  res.json({ token });
});

app.use('/api', requireAuth);

// ---------- Students ----------
app.get('/api/students', async (req, res, next) => {
  try {
    const students = await Student.find().sort({ archived: 1, name: 1 });
    res.json(students);
  } catch (e) { next(e); }
});

app.post('/api/students', async (req, res, next) => {
  try {
    const data = cleanStudentBody(req.body || {});
    if (!data.name) return bad(res, 'নাম দিতে হবে');
    if (!data.className) return bad(res, 'Class দিতে হবে');
    const student = await Student.create(data);
    res.status(201).json(student);
  } catch (e) { next(e); }
});

app.put('/api/students/:id', async (req, res, next) => {
  try {
    const data = cleanStudentBody(req.body || {});
    if (data.name !== undefined && !data.name) return bad(res, 'নাম দিতে হবে');
    if (data.className !== undefined && !data.className) return bad(res, 'Class দিতে হবে');
    const student = await Student.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });
    if (!student) return res.status(404).json({ error: 'Student not found' });
    res.json(student);
  } catch (e) { next(e); }
});

app.patch('/api/students/:id/archive', async (req, res, next) => {
  try {
    const archived = Boolean((req.body || {}).archived);
    const student = await Student.findByIdAndUpdate(req.params.id, { archived }, { new: true });
    if (!student) return res.status(404).json({ error: 'Student not found' });
    res.json(student);
  } catch (e) { next(e); }
});

app.delete('/api/students/:id', async (req, res, next) => {
  try {
    const student = await Student.findByIdAndDelete(req.params.id);
    if (!student) return res.status(404).json({ error: 'Student not found' });
    await Attendance.deleteMany({ student: req.params.id });
    await Payment.deleteMany({ student: req.params.id });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// ---------- Attendance ----------
app.get('/api/attendance', async (req, res, next) => {
  try {
    const { month, studentId } = req.query;
    if (!isValidMonth(month)) return bad(res, 'month must be YYYY-MM');
    const filter = { date: { $regex: `^${month}-` } };
    if (studentId) filter.student = studentId;
    const rows = await Attendance.find(filter).sort({ date: 1 });
    res.json(rows);
  } catch (e) { next(e); }
});

app.put('/api/attendance', async (req, res, next) => {
  try {
    const { studentId, date, status, note } = req.body || {};
    if (!studentId || !mongoose.isValidObjectId(studentId)) return bad(res, 'Valid studentId required');
    if (!isValidDate(date)) return bad(res, 'date must be a valid YYYY-MM-DD');
    if (!['present', 'absent', 'note'].includes(status)) return bad(res, 'status must be present, absent or note');
    const student = await Student.findById(studentId);
    if (!student) return res.status(404).json({ error: 'Student not found' });
    const row = await Attendance.findOneAndUpdate(
      { student: studentId, date },
      { status, note: status === 'note' ? String(note || '').trim() : '' },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    res.json(row);
  } catch (e) { next(e); }
});

app.delete('/api/attendance/:studentId/:date', async (req, res, next) => {
  try {
    const { studentId, date } = req.params;
    if (!isValidDate(date)) return bad(res, 'date must be a valid YYYY-MM-DD');
    await Attendance.deleteOne({ student: studentId, date });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// ---------- Payments ----------
app.get('/api/payments', async (req, res, next) => {
  try {
    const { month, studentId } = req.query;
    const filter = {};
    if (month) {
      if (!isValidMonth(month)) return bad(res, 'month must be YYYY-MM');
      filter.month = month;
    }
    if (studentId) filter.student = studentId;
    const rows = await Payment.find(filter).sort({ date: -1, createdAt: -1 });
    res.json(rows);
  } catch (e) { next(e); }
});

app.post('/api/payments', async (req, res, next) => {
  try {
    const { studentId, month, amount, date, note } = req.body || {};
    if (!studentId || !mongoose.isValidObjectId(studentId)) return bad(res, 'Valid studentId required');
    if (!isValidMonth(month)) return bad(res, 'month must be YYYY-MM');
    if (!isValidDate(date)) return bad(res, 'date must be a valid YYYY-MM-DD');
    const amt = Number(amount);
    if (!amt || amt <= 0) return bad(res, 'Amount must be greater than 0');
    const student = await Student.findById(studentId);
    if (!student) return res.status(404).json({ error: 'Student not found' });
    const payment = await Payment.create({ student: studentId, month, amount: amt, date, note: String(note || '').trim() });
    res.status(201).json(payment);
  } catch (e) { next(e); }
});

app.delete('/api/payments/:id', async (req, res, next) => {
  try {
    const payment = await Payment.findByIdAndDelete(req.params.id);
    if (!payment) return res.status(404).json({ error: 'Payment not found' });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// ---------- Monthly summary ----------
app.get('/api/summary', async (req, res, next) => {
  try {
    const { month } = req.query;
    if (!isValidMonth(month)) return bad(res, 'month must be YYYY-MM');
    const [students, attendance, payments] = await Promise.all([
      Student.find().sort({ archived: 1, name: 1 }),
      Attendance.find({ date: { $regex: `^${month}-` } }),
      Payment.find({ month }),
    ]);
    const summary = students.map((s) => {
      const rows = attendance.filter((a) => String(a.student) === String(s._id));
      const present = rows.filter((a) => a.status === 'present').length;
      const absent = rows.filter((a) => a.status === 'absent').length;
      const noteDays = rows.filter((a) => a.status === 'note').length;
      const paid = payments
        .filter((p) => String(p.student) === String(s._id))
        .reduce((sum, p) => sum + p.amount, 0);
      return {
        student: s,
        month,
        present,
        absent,
        noteDays,
        counted: present + noteDays,
        days: rows
          .map((a) => ({ date: a.date, status: a.status, note: a.note || '' }))
          .sort((a, b) => a.date.localeCompare(b.date)),
        target: s.monthlyDays || 0,
        monthlyFee: s.monthlyFee || 0,
        paid,
        due: Math.max((s.monthlyFee || 0) - paid, 0),
      };
    });
    res.json(summary);
  } catch (e) { next(e); }
});

// ---------- Serve built React app (production) ----------
const clientDist = path.join(__dirname, '..', 'client', 'dist');
app.use(express.static(clientDist));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(clientDist, 'index.html'), (err) => {
    if (err) res.status(200).send('Tuition Attendance API is running. Build the client with: npm run build');
  });
});

// ---------- Errors ----------
app.use((err, req, res, next) => {
  console.error(err);
  if (err.name === 'ValidationError') return res.status(400).json({ error: err.message });
  if (err.name === 'CastError') return res.status(400).json({ error: 'Invalid id' });
  res.status(500).json({ error: 'Server error' });
});

// ---------- Start ----------
async function start() {
  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) {
    console.error('MONGO_URI is not set. Copy .env.example to .env and add your MongoDB connection string.');
    process.exit(1);
  }
  await mongoose.connect(mongoUri);
  console.log('MongoDB connected');
  app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
}

if (require.main === module) {
  start().catch((err) => {
    console.error('Failed to start:', err.message);
    process.exit(1);
  });
}

module.exports = app;
