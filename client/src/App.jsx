import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getToken, setToken, setUnauthorizedHandler, login,
  fetchStudents, createStudent, updateStudent, archiveStudent, deleteStudent,
  fetchAttendance, markAttendance, clearAttendance, fetchSummary,
  fetchPayments, addPayment, deletePayment,
} from './api.js';

// ---------- Date helpers (local time) ----------
const pad = (n) => String(n).padStart(2, '0');
const toDateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => toDateStr(new Date());
const currentMonth = () => todayStr().slice(0, 7);
const BN_MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
const WEEKDAYS = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];

function monthLabel(month) {
  const [y, m] = month.split('-').map(Number);
  return `${BN_MONTHS[m - 1]} ${y}`;
}
function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
function dateLabel(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return `${d} ${BN_MONTHS[m - 1]} ${y}`;
}
const money = (n) => `৳${Number(n || 0).toLocaleString('en-IN')}`;

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
}

const WEEKDAYS_FULL = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];
function dayLabel(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const weekday = WEEKDAYS_FULL[new Date(y, m - 1, d).getDay()];
  return `${d} ${BN_MONTHS[m - 1]} (${weekday})`;
}

function studentReport(row) {
  const s = row.student;
  const days = row.days || [];
  const presentDays = days.filter((d) => d.status === 'present');
  const noteDaysList = days.filter((d) => d.status === 'note');
  const lines = [
    `${s.name} (Class ${s.className}) — ${monthLabel(row.month)}`,
    `মোট পড়ানো হয়েছে: ${row.counted} দিন${row.target ? ` (মাসে ${row.target} দিনের মধ্যে)` : ''}`,
    `Present: ${row.present} দিন, Absent: ${row.absent} দিন, Note-সহ গিয়েছিলাম: ${row.noteDays} দিন`,
  ];
  if (presentDays.length > 0) {
    lines.push(`Present দিনগুলো: ${presentDays.map((d) => dayLabel(d.date)).join(', ')}`);
  }
  if (noteDaysList.length > 0) {
    lines.push('Note-সহ দিনগুলো:');
    for (const d of noteDaysList) {
      lines.push(`- ${dayLabel(d.date)}${d.note ? ` — ${d.note}` : ''}`);
    }
  }
  if (row.monthlyFee > 0) {
    lines.push(`বেতন: ${money(row.monthlyFee)}, পেয়েছি: ${money(row.paid)}, বাকি: ${money(row.due)}`);
  }
  return lines.join('\n');
}

// ---------- Small components ----------
function MonthNav({ month, onChange }) {
  return (
    <div className="month-nav">
      <button type="button" className="icon-btn" aria-label="আগের মাস" onClick={() => onChange(shiftMonth(month, -1))}>‹</button>
      <div className="month-title">{monthLabel(month)}</div>
      <button type="button" className="icon-btn" aria-label="পরের মাস" onClick={() => onChange(shiftMonth(month, 1))}>›</button>
      {month !== currentMonth() && (
        <button type="button" className="btn small ghost" onClick={() => onChange(currentMonth())}>আজ</button>
      )}
    </div>
  );
}

function Calendar({ month, selectedDate, onTap, cellClass, cellExtra }) {
  const [y, m] = month.split('-').map(Number);
  const firstWeekday = new Date(y, m - 1, 1).getDay();
  const daysInMonth = new Date(y, m, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(`${month}-${pad(d)}`);
  const today = todayStr();
  return (
    <div className="calendar">
      {WEEKDAYS.map((w) => <div key={w} className="weekday">{w}</div>)}
      {cells.map((dateStr, i) =>
        dateStr === null ? (
          <div key={`blank-${i}`} className="day blank" />
        ) : (
          <button
            key={dateStr}
            type="button"
            className={`day ${cellClass ? cellClass(dateStr) : ''} ${dateStr === today ? 'today' : ''} ${dateStr === selectedDate ? 'selected' : ''}`}
            onClick={() => onTap(dateStr)}
          >
            <span className="day-num">{Number(dateStr.slice(8))}</span>
            {cellExtra && cellExtra(dateStr)}
          </button>
        )
      )}
    </div>
  );
}

function StatusBadge({ status }) {
  if (!status) return <span className="badge none">দেওয়া হয়নি</span>;
  if (status === 'present') return <span className="badge present">Present</span>;
  if (status === 'absent') return <span className="badge absent">Absent</span>;
  return <span className="badge note">Note</span>;
}

function Login({ onLogin }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { token } = await login(password);
      setToken(token);
      onLogin(token);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="login-wrap">
      <form className="card login-card" onSubmit={submit}>
        <h1>Tuition Attendance</h1>
        <p className="muted">শুধু তোমার জন্য। Password দিয়ে ঢোকো।</p>
        <label>
          Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus required />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="btn primary block" disabled={busy}>{busy ? 'ঢুকছি…' : 'Login'}</button>
      </form>
    </div>
  );
}

function StudentForm({ student, onClose, onSave }) {
  const [form, setForm] = useState(() => ({
    name: student?.name || '',
    className: student?.className || '',
    subject: student?.subject || '',
    teachingTime: student?.teachingTime || '',
    monthlyDays: student?.monthlyDays ?? 12,
    monthlyFee: student?.monthlyFee ?? '',
    guardianPhone: student?.guardianPhone || '',
    address: student?.address || '',
  }));
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSave({
        ...form,
        monthlyDays: Number(form.monthlyDays) || 0,
        monthlyFee: Number(form.monthlyFee) || 0,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>{student ? 'Student edit করো' : 'নতুন student'}</h2>
        <label>নাম *<input value={form.name} onChange={set('name')} required placeholder="যেমন: রাফি" /></label>
        <div className="grid-2">
          <label>Class *<input value={form.className} onChange={set('className')} required placeholder="যেমন: 8" /></label>
          <label>Subject<input value={form.subject} onChange={set('subject')} placeholder="গণিত, ইংরেজি" /></label>
        </div>
        <div className="grid-2">
          <label>পড়ানোর সময়<input value={form.teachingTime} onChange={set('teachingTime')} placeholder="বিকাল ৪টা" /></label>
          <label>মাসে মোট কতদিন পড়াও<input type="number" min="0" max="31" value={form.monthlyDays} onChange={set('monthlyDays')} /></label>
        </div>
        <div className="grid-2">
          <label>মাসিক বেতন (৳)<input type="number" min="0" value={form.monthlyFee} onChange={set('monthlyFee')} placeholder="3000" /></label>
          <label>Guardian-এর phone<input type="tel" value={form.guardianPhone} onChange={set('guardianPhone')} placeholder="01XXXXXXXXX" /></label>
        </div>
        <label>ঠিকানা / এলাকা<input value={form.address} onChange={set('address')} placeholder="এলাকার নাম" /></label>
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>বাতিল</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Save হচ্ছে…' : 'Save'}</button>
        </div>
      </form>
    </div>
  );
}

const NOTE_PRESET = 'গিয়েছিলাম, কিন্তু আজ পড়েনি';

function NoteModal({ student, date, existing, onClose, onSave, onDelete }) {
  const [note, setNote] = useState(existing?.note || '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await onSave(student._id, date, 'note', note.trim() || NOTE_PRESET);
      onClose();
    } finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await onDelete(student._id, date);
      onClose();
    } finally { setBusy(false); }
  };
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Note — {student.name}</h2>
        <p className="muted">{dateLabel(date)} · এই দিনটা পড়ানোর দিন হিসেবে count হবে (orange)</p>
        <button type="button" className="btn small ghost" onClick={() => setNote(NOTE_PRESET)}>{NOTE_PRESET}</button>
        <label>
          কী হয়েছিল?
          <textarea rows="3" value={note} onChange={(e) => setNote(e.target.value)} placeholder="কারণটা লিখে রাখো" autoFocus />
        </label>
        <div className="modal-actions">
          {existing && <button type="button" className="btn danger-ghost" disabled={busy} onClick={remove}>Mark মুছুন</button>}
          <span className="spacer" />
          <button type="button" className="btn ghost" onClick={onClose}>বাতিল</button>
          <button type="button" className="btn primary" disabled={busy} onClick={save}>Save</button>
        </div>
      </div>
    </div>
  );
}

// ---------- Main app ----------
export default function App() {
  const [token, setTokenState] = useState(getToken());
  const [view, setView] = useState({ name: 'dashboard' });
  const [month, setMonth] = useState(currentMonth());
  const [selectedDate, setSelectedDate] = useState(todayStr());
  const [students, setStudents] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [summary, setSummary] = useState([]);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState('');
  const [studentForm, setStudentForm] = useState(null); // {student|null}
  const [noteModal, setNoteModal] = useState(null); // {student, date, existing}
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const toastTimer = useRef(null);

  const showToast = useCallback((msg) => {
    setToast(msg);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2600);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setTokenState(null);
      showToast('Session শেষ, আবার login করো');
    });
  }, [showToast]);

  const loadMonth = useCallback(async (m) => {
    const [att, sum] = await Promise.all([fetchAttendance(m), fetchSummary(m)]);
    setAttendance(att);
    setSummary(sum);
  }, []);

  const loadAll = useCallback(async (m) => {
    setLoading(true);
    try {
      const [stu] = await Promise.all([fetchStudents(), loadMonth(m)]);
      setStudents(stu);
    } catch (err) {
      showToast(err.message);
    } finally {
      setLoading(false);
    }
  }, [loadMonth, showToast]);

  useEffect(() => {
    if (token) loadAll(month);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const changeMonth = (m) => {
    setMonth(m);
    setSelectedDate(m === currentMonth() ? todayStr() : `${m}-01`);
    if (token) loadMonth(m).catch((e) => showToast(e.message));
  };

  const attMap = useMemo(() => {
    const map = new Map();
    for (const a of attendance) map.set(`${a.student}|${a.date}`, a);
    return map;
  }, [attendance]);

  const countByDate = useMemo(() => {
    const map = new Map();
    for (const a of attendance) {
      if (a.status === 'present' || a.status === 'note') {
        map.set(a.date, (map.get(a.date) || 0) + 1);
      }
    }
    return map;
  }, [attendance]);

  const summaryByStudent = useMemo(() => {
    const map = new Map();
    for (const row of summary) map.set(row.student._id, row);
    return map;
  }, [summary]);

  const activeStudents = students.filter((s) => !s.archived);

  const run = async (fn, successMsg) => {
    try {
      await fn();
      if (successMsg) showToast(successMsg);
    } catch (err) {
      showToast(err.message);
      throw err;
    }
  };

  const doMark = (studentId, date, status, note = '') =>
    run(async () => {
      await markAttendance(studentId, date, status, note);
      await loadMonth(month);
    });

  const doClear = (studentId, date) =>
    run(async () => {
      await clearAttendance(studentId, date);
      await loadMonth(month);
    });

  const openNote = (student, date) => {
    setNoteModal({ student, date, existing: attMap.get(`${student._id}|${date}`) || null });
  };

  // Tap logic for a student's own calendar:
  // single tap: empty -> present -> absent -> clear; note date -> open note.
  // quick double-tap: open note box. Small delay distinguishes single vs double.
  const tapRef = useRef({ date: null, time: 0, timer: null });
  const handleStudentTap = (student) => (date) => {
    const now = Date.now();
    const last = tapRef.current;
    if (last.date === date && now - last.time < 350) {
      clearTimeout(last.timer);
      tapRef.current = { date: null, time: 0, timer: null };
      openNote(student, date);
      return;
    }
    const timer = setTimeout(() => {
      tapRef.current = { date: null, time: 0, timer: null };
      const existing = attMap.get(`${student._id}|${date}`);
      if (!existing) doMark(student._id, date, 'present');
      else if (existing.status === 'present') doMark(student._id, date, 'absent');
      else if (existing.status === 'absent') doClear(student._id, date);
      else openNote(student, date); // note date: view/edit, don't lose it
    }, 320);
    tapRef.current = { date, time: now, timer };
  };

  const saveStudent = async (data) => {
    await run(async () => {
      if (studentForm?.student) await updateStudent(studentForm.student._id, data);
      else await createStudent(data);
      await loadAll(month);
    }, 'Student save হয়েছে');
  };

  const toggleArchive = (student) =>
    run(async () => {
      await archiveStudent(student._id, !student.archived);
      await loadAll(month);
    }, student.archived ? 'আবার active করা হয়েছে' : 'Archive করা হয়েছে');

  const removeStudent = (student) => {
    if (!window.confirm(`${student.name}-কে পুরোপুরি delete করবে? তার সব attendance আর payment হিসাবও মুছে যাবে।`)) return;
    run(async () => {
      await deleteStudent(student._id);
      setView({ name: 'students' });
      await loadAll(month);
    }, 'Delete হয়েছে');
  };

  const logout = () => {
    setToken(null);
    setTokenState(null);
    setView({ name: 'dashboard' });
  };

  if (!token) return <Login onLogin={setTokenState} />;

  const detailStudent = view.name === 'student' ? students.find((s) => s._id === view.studentId) : null;

  return (
    <div className="app">
      <header className="header">
        <div className="header-inner">
          <div className="logo">Tuition Attendance</div>
          <button type="button" className="btn small ghost" onClick={logout}>Logout</button>
        </div>
        <nav className="nav">
          <button type="button" className={view.name === 'dashboard' ? 'active' : ''} onClick={() => setView({ name: 'dashboard' })}>Dashboard</button>
          <button type="button" className={view.name === 'students' || view.name === 'student' ? 'active' : ''} onClick={() => setView({ name: 'students' })}>Students</button>
          <button type="button" className={view.name === 'summary' ? 'active' : ''} onClick={() => setView({ name: 'summary' })}>Monthly Summary</button>
        </nav>
      </header>

      <main className="main">
        {loading && <p className="muted center">Load হচ্ছে…</p>}

        {view.name === 'dashboard' && (
          <>
            <MonthNav month={month} onChange={changeMonth} />
            <div className="card">
              <Calendar
                month={month}
                selectedDate={selectedDate}
                onTap={setSelectedDate}
                cellExtra={(date) => {
                  const n = countByDate.get(date) || 0;
                  return n > 0 ? <span className="day-count">×{n}</span> : <span className="day-count empty" />;
                }}
              />
              <p className="hint">তারিখের নিচে ×N মানে ওইদিন N জনকে পড়িয়েছো। তারিখে tap করে নিচে attendance দাও।</p>
            </div>

            <h2 className="section-title">{dateLabel(selectedDate)}{selectedDate === todayStr() ? ' (আজ)' : ''}</h2>
            {activeStudents.length === 0 ? (
              <div className="card center">
                <p>এখনো কোনো student নেই।</p>
                <button type="button" className="btn primary" onClick={() => setStudentForm({ student: null })}>+ Student যোগ করো</button>
              </div>
            ) : (
              <div className="student-rows">
                {activeStudents.map((s) => {
                  const row = attMap.get(`${s._id}|${selectedDate}`);
                  const sum = summaryByStudent.get(s._id);
                  return (
                    <div key={s._id} className="card student-row">
                      <div className="student-row-head">
                        <button type="button" className="name-link" onClick={() => setView({ name: 'student', studentId: s._id })}>
                          {s.name}
                        </button>
                        <span className="muted small">Class {s.className}{s.teachingTime ? ` · ${s.teachingTime}` : ''}</span>
                        <span className="spacer" />
                        <StatusBadge status={row?.status} />
                      </div>
                      {row?.status === 'note' && row.note && <p className="note-text">Note: {row.note}</p>}
                      <div className="row-actions">
                        <button type="button" className={`btn small present-btn ${row?.status === 'present' ? 'on' : ''}`} onClick={() => doMark(s._id, selectedDate, 'present')}>Present</button>
                        <button type="button" className={`btn small absent-btn ${row?.status === 'absent' ? 'on' : ''}`} onClick={() => doMark(s._id, selectedDate, 'absent')}>Absent</button>
                        <button type="button" className={`btn small note-btn ${row?.status === 'note' ? 'on' : ''}`} onClick={() => openNote(s, selectedDate)}>Note</button>
                        <button type="button" className="btn small ghost" disabled={!row} onClick={() => doClear(s._id, selectedDate)}>মুছুন</button>
                        {sum && <span className="muted small right">এই মাসে {sum.counted}{sum.target ? `/${sum.target}` : ''} দিন</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {view.name === 'students' && (
          <>
            <div className="toolbar">
              <input className="search" placeholder="নাম দিয়ে খুঁজো…" value={search} onChange={(e) => setSearch(e.target.value)} />
              <button type="button" className="btn primary" onClick={() => setStudentForm({ student: null })}>+ Student</button>
            </div>
            <label className="checkbox-row">
              <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
              Archived student-ও দেখাও
            </label>
            <MonthNav month={month} onChange={changeMonth} />
            <div className="student-rows">
              {students
                .filter((s) => showArchived || !s.archived)
                .filter((s) => s.name.toLowerCase().includes(search.trim().toLowerCase()))
                .map((s) => {
                  const sum = summaryByStudent.get(s._id);
                  return (
                    <div key={s._id} className={`card student-row ${s.archived ? 'archived' : ''}`}>
                      <div className="student-row-head">
                        <button type="button" className="name-link" onClick={() => setView({ name: 'student', studentId: s._id })}>{s.name}</button>
                        {s.archived && <span className="badge none">Archived</span>}
                        <span className="spacer" />
                        {sum && <span className="muted small">এই মাসে {sum.counted}{sum.target ? `/${sum.target}` : ''} দিন</span>}
                      </div>
                      <p className="muted small">
                        Class {s.className}
                        {s.subject ? ` · ${s.subject}` : ''}
                        {s.teachingTime ? ` · ${s.teachingTime}` : ''}
                        {s.monthlyDays ? ` · মাসে ${s.monthlyDays} দিন` : ''}
                        {s.monthlyFee ? ` · বেতন ${money(s.monthlyFee)}` : ''}
                      </p>
                      {(s.guardianPhone || s.address) && (
                        <p className="muted small">{s.guardianPhone}{s.guardianPhone && s.address ? ' · ' : ''}{s.address}</p>
                      )}
                      <div className="row-actions">
                        <button type="button" className="btn small ghost" onClick={() => setStudentForm({ student: s })}>Edit</button>
                        <button type="button" className="btn small ghost" onClick={() => toggleArchive(s)}>{s.archived ? 'Unarchive' : 'Archive'}</button>
                        <button type="button" className="btn small danger-ghost" onClick={() => removeStudent(s)}>Delete</button>
                      </div>
                    </div>
                  );
                })}
              {students.length === 0 && !loading && (
                <div className="card center"><p>এখনো কোনো student নেই। উপরে “+ Student” দিয়ে যোগ করো।</p></div>
              )}
            </div>
          </>
        )}

        {view.name === 'student' && detailStudent && (
          <StudentDetail
            key={detailStudent._id}
            student={detailStudent}
            month={month}
            onMonthChange={changeMonth}
            attendance={attendance.filter((a) => a.student === detailStudent._id)}
            attMap={attMap}
            summaryRow={summaryByStudent.get(detailStudent._id)}
            onTapDate={handleStudentTap(detailStudent)}
            onBack={() => setView({ name: 'students' })}
            onEdit={() => setStudentForm({ student: detailStudent })}
            onArchive={() => toggleArchive(detailStudent)}
            onDelete={() => removeStudent(detailStudent)}
            onChanged={() => loadMonth(month)}
            showToast={showToast}
          />
        )}
        {view.name === 'student' && !detailStudent && !loading && (
          <div className="card center">
            <p>Student পাওয়া যায়নি।</p>
            <button type="button" className="btn primary" onClick={() => setView({ name: 'students' })}>Students-এ ফিরো</button>
          </div>
        )}

        {view.name === 'summary' && (
          <SummaryPage
            month={month}
            onMonthChange={changeMonth}
            summary={summary}
            showToast={showToast}
            onOpenStudent={(id) => setView({ name: 'student', studentId: id })}
          />
        )}
      </main>

      {studentForm && (
        <StudentForm student={studentForm.student} onClose={() => setStudentForm(null)} onSave={saveStudent} />
      )}
      {noteModal && (
        <NoteModal
          student={noteModal.student}
          date={noteModal.date}
          existing={noteModal.existing}
          onClose={() => setNoteModal(null)}
          onSave={doMark}
          onDelete={doClear}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function StudentDetail({ student, month, onMonthChange, attendance, attMap, summaryRow, onTapDate, onBack, onEdit, onArchive, onDelete, onChanged, showToast }) {
  const [payments, setPayments] = useState([]);
  const [payForm, setPayForm] = useState({ amount: '', date: todayStr(), note: '' });

  const loadPayments = useCallback(async () => {
    try {
      setPayments(await fetchPayments(month, student._id));
    } catch (err) {
      showToast(err.message);
    }
  }, [month, student._id, showToast]);

  useEffect(() => { loadPayments(); }, [loadPayments]);

  const paid = payments.reduce((sum, p) => sum + p.amount, 0);
  const due = Math.max((student.monthlyFee || 0) - paid, 0);
  const notes = attendance.filter((a) => a.status === 'note').sort((a, b) => a.date.localeCompare(b.date));

  const submitPayment = async (e) => {
    e.preventDefault();
    try {
      await addPayment({
        studentId: student._id,
        month,
        amount: Number(payForm.amount),
        date: payForm.date,
        note: payForm.note,
      });
      setPayForm({ amount: '', date: todayStr(), note: '' });
      await loadPayments();
      await onChanged();
      showToast('Payment যোগ হয়েছে');
    } catch (err) {
      showToast(err.message);
    }
  };

  const removePayment = async (id) => {
    try {
      await deletePayment(id);
      await loadPayments();
      await onChanged();
      showToast('Payment মুছে ফেলা হয়েছে');
    } catch (err) {
      showToast(err.message);
    }
  };

  return (
    <>
      <button type="button" className="btn small ghost" onClick={onBack}>‹ Students</button>
      <div className="detail-head">
        <div>
          <h2>{student.name} {student.archived && <span className="badge none">Archived</span>}</h2>
          <p className="muted small">
            Class {student.className}
            {student.subject ? ` · ${student.subject}` : ''}
            {student.teachingTime ? ` · ${student.teachingTime}` : ''}
            {student.monthlyDays ? ` · মাসে মোট ${student.monthlyDays} দিন` : ''}
          </p>
          {(student.guardianPhone || student.address) && (
            <p className="muted small">{student.guardianPhone}{student.guardianPhone && student.address ? ' · ' : ''}{student.address}</p>
          )}
        </div>
        <div className="row-actions">
          <button type="button" className="btn small ghost" onClick={onEdit}>Edit</button>
          <button type="button" className="btn small ghost" onClick={onArchive}>{student.archived ? 'Unarchive' : 'Archive'}</button>
          <button type="button" className="btn small danger-ghost" onClick={onDelete}>Delete</button>
        </div>
      </div>

      <MonthNav month={month} onChange={onMonthChange} />

      {summaryRow && (
        <div className="stats">
          <div className="stat present"><strong>{summaryRow.present}</strong><span>Present</span></div>
          <div className="stat absent"><strong>{summaryRow.absent}</strong><span>Absent</span></div>
          <div className="stat note"><strong>{summaryRow.noteDays}</strong><span>Note দিন</span></div>
          <div className="stat total"><strong>{summaryRow.counted}{summaryRow.target ? `/${summaryRow.target}` : ''}</strong><span>মোট পড়ানো</span></div>
        </div>
      )}

      <div className="card">
        <Calendar
          month={month}
          onTap={onTapDate}
          cellClass={(date) => {
            const row = attMap.get(`${student._id}|${date}`);
            return row ? `status-${row.status}` : '';
          }}
          cellExtra={(date) => {
            const row = attMap.get(`${student._id}|${date}`);
            return row?.status === 'note' ? <span className="day-note-dot" /> : <span className="day-count empty" />;
          }}
        />
        <div className="legend">
          <span><i className="dot present" /> Present</span>
          <span><i className="dot absent" /> Absent</span>
          <span><i className="dot note" /> Note (count হবে)</span>
        </div>
        <p className="hint">
          একবার tap = Present (সবুজ) · পরে আবার tap = Absent (লাল) · আবার tap = মুছে যাবে ·
          টানা double-tap = Note লেখা (orange, পড়ানোর দিন হিসেবে count হবে)। আগের তারিখেও দেওয়া যাবে।
        </p>
      </div>

      {notes.length > 0 && (
        <div className="card">
          <h3>এই মাসের note</h3>
          {notes.map((n) => (
            <p key={n._id} className="note-line"><strong>{dateLabel(n.date)}:</strong> {n.note || NOTE_PRESET}</p>
          ))}
        </div>
      )}

      <div className="card">
        <h3>বেতন — {monthLabel(month)}</h3>
        <p className="muted">
          মাসিক বেতন {money(student.monthlyFee)} · পেয়েছি {money(paid)} · বাকি {money(due)}
          {student.monthlyFee > 0 && (due === 0 ? ' · Paid' : paid > 0 ? ' · আংশিক পেয়েছি' : ' · এখনো পাইনি')}
        </p>
        <form className="payment-form" onSubmit={submitPayment}>
          <label>Amount (৳)<input type="number" min="1" required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} placeholder={due ? String(due) : '3000'} /></label>
          <label>তারিখ<input type="date" required value={payForm.date} onChange={(e) => setPayForm({ ...payForm, date: e.target.value })} /></label>
          <label>Note<input value={payForm.note} onChange={(e) => setPayForm({ ...payForm, note: e.target.value })} placeholder="বিকাশ / নগদ" /></label>
          <button className="btn primary">Payment যোগ করো</button>
        </form>
        {payments.map((p) => (
          <div key={p._id} className="payment-row">
            <span>{dateLabel(p.date)} — {money(p.amount)}{p.note ? ` (${p.note})` : ''}</span>
            <button type="button" className="btn small danger-ghost" onClick={() => removePayment(p._id)}>মুছুন</button>
          </div>
        ))}
        {payments.length === 0 && <p className="muted small">এই মাসে এখনো কোনো payment যোগ করা হয়নি।</p>}
      </div>

      {summaryRow && (
        <button
          type="button"
          className="btn primary block"
          onClick={async () => showToast((await copyText(studentReport(summaryRow))) ? 'Report copy হয়েছে' : 'Copy করা যায়নি')}
        >
          এই মাসের report copy করো
        </button>
      )}
    </>
  );
}

function SummaryPage({ month, onMonthChange, summary, showToast, onOpenStudent }) {
  const active = summary.filter((r) => !r.student.archived);
  const totalCounted = active.reduce((s, r) => s + r.counted, 0);
  const totalPaid = active.reduce((s, r) => s + r.paid, 0);
  const totalDue = active.reduce((s, r) => s + r.due, 0);

  const copyAll = async () => {
    const text = [`টিউশন report — ${monthLabel(month)}`, '', ...active.map(studentReport)].join('\n\n');
    showToast((await copyText(text)) ? 'সবার report copy হয়েছে' : 'Copy করা যায়নি');
  };

  const downloadCsv = () => {
    const header = 'Name,Class,Month,Present,Absent,NoteDays,Counted,Target,MonthlyFee,Paid,Due,Archived';
    const esc = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
    const rows = summary.map((r) => [
      r.student.name, r.student.className, month, r.present, r.absent, r.noteDays,
      r.counted, r.target, r.monthlyFee, r.paid, r.due, r.student.archived ? 'yes' : 'no',
    ].map(esc).join(','));
    const blob = new Blob(['\ufeff' + [header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tuition-summary-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <MonthNav month={month} onChange={onMonthChange} />
      <div className="stats">
        <div className="stat total"><strong>{active.length}</strong><span>Student</span></div>
        <div className="stat present"><strong>{totalCounted}</strong><span>মোট পড়ানো দিন</span></div>
        <div className="stat note"><strong>{money(totalPaid)}</strong><span>পেয়েছি</span></div>
        <div className="stat absent"><strong>{money(totalDue)}</strong><span>বাকি</span></div>
      </div>
      <div className="toolbar">
        <button type="button" className="btn primary" onClick={copyAll} disabled={active.length === 0}>সবার report copy</button>
        <button type="button" className="btn ghost" onClick={downloadCsv} disabled={summary.length === 0}>CSV download</button>
      </div>
      <div className="student-rows">
        {summary.map((r) => (
          <div key={r.student._id} className={`card student-row ${r.student.archived ? 'archived' : ''}`}>
            <div className="student-row-head">
              <button type="button" className="name-link" onClick={() => onOpenStudent(r.student._id)}>{r.student.name}</button>
              <span className="muted small">Class {r.student.className}</span>
              {r.student.archived && <span className="badge none">Archived</span>}
              <span className="spacer" />
              <strong>{r.counted}{r.target ? `/${r.target}` : ''} দিন</strong>
            </div>
            {r.target > 0 && (
              <div className="progress"><div style={{ width: `${Math.min((r.counted / r.target) * 100, 100)}%` }} /></div>
            )}
            <p className="muted small">
              Present {r.present} · Absent {r.absent} · Note {r.noteDays}
              {r.monthlyFee > 0 && ` · বেতন ${money(r.monthlyFee)}, পেয়েছি ${money(r.paid)}, বাকি ${money(r.due)}`}
            </p>
            <div className="row-actions">
              <button
                type="button"
                className="btn small ghost"
                onClick={async () => showToast((await copyText(studentReport(r))) ? 'Report copy হয়েছে' : 'Copy করা যায়নি')}
              >
                Report copy
              </button>
            </div>
          </div>
        ))}
        {summary.length === 0 && <div className="card center"><p>এখনো কোনো student নেই।</p></div>}
      </div>
    </>
  );
}
