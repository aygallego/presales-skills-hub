// ─────────────────────────────────────────────────────────────────────────────
// Presales Skills Hub · Server
// Stack: Express + better-sqlite3 + magic-link auth (Resend)
// ─────────────────────────────────────────────────────────────────────────────
const express    = require('express');
const Database   = require('better-sqlite3');
const cookieParser = require('cookie-parser');
const { Resend } = require('resend');
const { v4: uuidv4 } = require('uuid');
const path       = require('path');

const app = express();
const db  = new Database(process.env.DB_PATH || './hub.db');
const resend = new Resend(process.env.RESEND_API_KEY);

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || '').toLowerCase();
const FROM_EMAIL  = process.env.FROM_EMAIL  || 'hub@yourdomain.com';
const BASE_URL    = (process.env.BASE_URL   || 'http://localhost:3000').replace(/\/$/, '');

// ── DATABASE SETUP ────────────────────────────────────────────────────────────
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id         TEXT PRIMARY KEY,
    email      TEXT UNIQUE NOT NULL,
    is_admin   INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS magic_tokens (
    token      TEXT PRIMARY KEY,
    email      TEXT NOT NULL,
    expires_at DATETIME NOT NULL,
    used       INTEGER DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id         TEXT PRIMARY KEY,
    user_id    TEXT NOT NULL,
    expires_at DATETIME NOT NULL
  );

  CREATE TABLE IF NOT EXISTS profiles (
    id           TEXT PRIMARY KEY,
    user_id      TEXT UNIQUE,
    name         TEXT NOT NULL,
    role         TEXT,
    region       TEXT,
    years        TEXT,
    superpower   TEXT,
    emoji        TEXT,
    funfact      TEXT,
    avatar_seed  TEXT,
    avatar_bg    TEXT,
    skills       TEXT DEFAULT '[]',
    learn        TEXT DEFAULT '[]',
    idx          INTEGER,
    created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at   DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

// ── MIDDLEWARE ────────────────────────────────────────────────────────────────
app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

function requireAuth(req, res, next) {
  const sid = req.cookies.session;
  if (!sid) return res.status(401).json({ error: 'Not authenticated' });

  const session = db.prepare(`
    SELECT s.id, u.id as user_id, u.email, u.is_admin
    FROM sessions s JOIN users u ON s.user_id = u.id
    WHERE s.id = ? AND s.expires_at > datetime('now')
  `).get(sid);

  if (!session) return res.status(401).json({ error: 'Session expired' });
  req.user = session;
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user?.is_admin) return res.status(403).json({ error: 'Admin only' });
  next();
}

// ── AUTH ROUTES ───────────────────────────────────────────────────────────────

// POST /api/auth/magic-link  →  send login email
app.post('/api/auth/magic-link', async (req, res) => {
  const email = (req.body.email || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Valid email required' });
  }

  const token   = uuidv4();
  const expires = new Date(Date.now() + 15 * 60 * 1000).toISOString(); // 15 min

  db.prepare(`
    INSERT OR REPLACE INTO magic_tokens (token, email, expires_at, used)
    VALUES (?, ?, ?, 0)
  `).run(token, email, expires);

  const link = `${BASE_URL}/api/auth/verify?token=${token}`;

  try {
    await resend.emails.send({
      from: FROM_EMAIL,
      to:   email,
      subject: '🦸 Your Presales Skills Hub link',
      html: `
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;
                    max-width:480px;margin:0 auto;padding:40px 32px;background:#fff">
          <div style="background:#03363D;color:#fff;border-radius:12px 12px 0 0;
                      padding:24px 28px;margin-bottom:0">
            <div style="font-size:11px;letter-spacing:3px;opacity:0.6;
                        text-transform:uppercase;font-weight:700;margin-bottom:6px">Zendesk</div>
            <div style="font-size:22px;font-weight:800">Presales Skills Hub</div>
          </div>
          <div style="border:1px solid #D8DCDE;border-top:none;border-radius:0 0 12px 12px;
                      padding:28px;background:#F8F9F9">
            <p style="color:#2F3941;font-size:15px;margin:0 0 20px;line-height:1.6">
              Hey! Click the button below to sign in to the Presales Skills Hub.
              This link expires in <strong>15 minutes</strong>.
            </p>
            <a href="${link}"
               style="display:inline-block;background:#03363D;color:#fff;
                      padding:13px 28px;border-radius:8px;text-decoration:none;
                      font-weight:700;font-size:15px;margin-bottom:24px">
              Sign In to the Hub →
            </a>
            <p style="color:#8D9EA7;font-size:12px;margin:0">
              If you didn't request this, you can safely ignore this email.
            </p>
          </div>
        </div>
      `
    });
    res.json({ success: true });
  } catch (err) {
    console.error('Email send error:', err);
    res.status(500).json({ error: 'Failed to send email. Check RESEND_API_KEY.' });
  }
});

// GET /api/auth/verify?token=xxx  →  validate token, create session, redirect
app.get('/api/auth/verify', (req, res) => {
  const { token } = req.query;

  const row = db.prepare(`
    SELECT * FROM magic_tokens
    WHERE token = ? AND used = 0 AND expires_at > datetime('now')
  `).get(token);

  if (!row) return res.redirect('/?error=invalid-link');

  db.prepare('UPDATE magic_tokens SET used = 1 WHERE token = ?').run(token);

  // create user if first time
  let user = db.prepare('SELECT * FROM users WHERE email = ?').get(row.email);
  if (!user) {
    const isAdmin = row.email === ADMIN_EMAIL ? 1 : 0;
    const uid = uuidv4();
    db.prepare('INSERT INTO users (id, email, is_admin) VALUES (?, ?, ?)').run(uid, row.email, isAdmin);
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(uid);
  }

  // create session (7 days)
  const sid     = uuidv4();
  const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)').run(sid, user.id, expires);
  res.cookie('session', sid, { httpOnly: true, maxAge: 7 * 24 * 60 * 60 * 1000, sameSite: 'lax' });

  // redirect to form if no profile yet, otherwise hub
  const profile = db.prepare('SELECT id FROM profiles WHERE user_id = ?').get(user.id);
  res.redirect(profile ? '/hub' : '/form');
});

// GET /api/auth/me  →  current user info
app.get('/api/auth/me', requireAuth, (req, res) => {
  const profile = db.prepare('SELECT id FROM profiles WHERE user_id = ?').get(req.user.user_id);
  res.json({
    email:      req.user.email,
    isAdmin:    !!req.user.is_admin,
    hasProfile: !!profile
  });
});

// GET /api/auth/logout
app.get('/api/auth/logout', (req, res) => {
  const sid = req.cookies.session;
  if (sid) db.prepare('DELETE FROM sessions WHERE id = ?').run(sid);
  res.clearCookie('session');
  res.redirect('/');
});

// ── PROFILE ROUTES ────────────────────────────────────────────────────────────

// GET /api/profiles  →  all profiles (auth required)
app.get('/api/profiles', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM profiles ORDER BY idx ASC, created_at ASC').all();
  res.json(rows.map(r => ({
    ...r,
    avatarSeed: r.avatar_seed,
    avatarBg:   r.avatar_bg,
    skills:     JSON.parse(r.skills || '[]'),
    learn:      JSON.parse(r.learn  || '[]'),
    _idx:       r.idx ?? 0
  })));
});

// GET /api/profiles/mine  →  current user's own profile
app.get('/api/profiles/mine', requireAuth, (req, res) => {
  const r = db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(req.user.user_id);
  if (!r) return res.json(null);
  res.json({
    ...r,
    avatarSeed: r.avatar_seed,
    avatarBg:   r.avatar_bg,
    skills:     JSON.parse(r.skills || '[]'),
    learn:      JSON.parse(r.learn  || '[]'),
    _idx:       r.idx ?? 0
  });
});

// POST /api/profiles  →  create or update own profile
app.post('/api/profiles', requireAuth, (req, res) => {
  const p = req.body;
  if (!p.name?.trim()) return res.status(400).json({ error: 'Name required' });

  const existing = db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(req.user.user_id);
  const id  = existing?.id  || uuidv4();
  const idx = existing?.idx ?? db.prepare('SELECT COUNT(*) as c FROM profiles').get().c;

  if (existing) {
    db.prepare(`
      UPDATE profiles
      SET name=?, role=?, region=?, years=?, superpower=?, emoji=?,
          funfact=?, avatar_seed=?, avatar_bg=?, skills=?, learn=?,
          updated_at=datetime('now')
      WHERE id=?
    `).run(p.name, p.role||'', p.region||'', p.years||'', p.superpower||'',
           p.emoji||'⚡', p.funfact||'', p.avatarSeed||'', p.avatarBg||'03363d',
           JSON.stringify(p.skills||[]), JSON.stringify(p.learn||[]), id);
  } else {
    db.prepare(`
      INSERT INTO profiles
        (id, user_id, name, role, region, years, superpower, emoji,
         funfact, avatar_seed, avatar_bg, skills, learn, idx)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, req.user.user_id, p.name, p.role||'', p.region||'', p.years||'',
           p.superpower||'', p.emoji||'⚡', p.funfact||'', p.avatarSeed||p.name,
           p.avatarBg||'03363d', JSON.stringify(p.skills||[]), JSON.stringify(p.learn||[]), idx);
  }

  res.json({ success: true, id });
});

// DELETE /api/profiles/:id  →  delete (own profile or admin)
app.delete('/api/profiles/:id', requireAuth, (req, res) => {
  const profile = db.prepare('SELECT * FROM profiles WHERE id = ?').get(req.params.id);
  if (!profile) return res.status(404).json({ error: 'Not found' });
  if (!req.user.is_admin && profile.user_id !== req.user.user_id) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  db.prepare('DELETE FROM profiles WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// ── ADMIN ROUTES ──────────────────────────────────────────────────────────────

// GET /api/admin/users  →  list all users (admin only)
app.get('/api/admin/users', requireAuth, requireAdmin, (req, res) => {
  const users = db.prepare(`
    SELECT u.id, u.email, u.is_admin, u.created_at,
           p.name, p.role, p.region
    FROM users u LEFT JOIN profiles p ON p.user_id = u.id
    ORDER BY u.created_at ASC
  `).all();
  res.json(users);
});

// POST /api/admin/users/:id/admin  →  toggle admin (admin only)
app.post('/api/admin/users/:id/admin', requireAuth, requireAdmin, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!user) return res.status(404).json({ error: 'Not found' });
  db.prepare('UPDATE users SET is_admin = ? WHERE id = ?').run(user.is_admin ? 0 : 1, user.id);
  res.json({ success: true, isAdmin: !user.is_admin });
});

// GET /api/export.csv  →  CSV export (admin only)
app.get('/api/export.csv', requireAuth, requireAdmin, (req, res) => {
  const rows = db.prepare('SELECT * FROM profiles ORDER BY name ASC').all();
  const SKILLS_MAP = {
    discovery:'Discovery & Qualification', demo:'Demo Delivery',
    storytelling:'Storytelling & Presentation', technical:'Technical Architecture',
    poc:'POC / Trial Management', rfp:'RFP & Proposal Writing',
    commercial:'Commercial Deal Support', competitive:'Competitive Intelligence',
    api:'API & Integration Depth', ai:'AI / ML Solutions',
    data:'Data & Analytics', security:'Security & Compliance',
    cx:'CX Strategy', finance:'Financial Services',
    healthcare:'Healthcare / Life Sciences', retail:'Retail & E-commerce',
    enterprise:'Enterprise Sales Cycles', smb:'SMB & Mid-Market',
    coaching:'Team Coaching & Mentoring', enablement:'Sales Enablement',
    forecasting:'Pipeline & Forecasting', hiring:'Hiring & Interviews'
  };
  const label = ids => JSON.parse(ids||'[]').map(id => SKILLS_MAP[id]||id).join('; ');
  const q = v => `"${(v||'').replace(/"/g,'""')}"`;

  const headers = ['Name','Role','Region','Years in Presales','Superpower','Skills','Learning Goals','Fun Fact'];
  const csv = [
    headers.join(','),
    ...rows.map(r => [
      q(r.name), q(r.role), q(r.region), q(r.years),
      q(r.superpower), q(label(r.skills)), q(label(r.learn)), q(r.funfact)
    ].join(','))
  ].join('\n');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="presales-skills-${new Date().toISOString().slice(0,10)}.csv"`);
  res.send('\uFEFF' + csv); // BOM for Excel
});

// GET /api/stats  →  aggregated stats for analytics panel (auth required)
app.get('/api/stats', requireAuth, (req, res) => {
  const total    = db.prepare('SELECT COUNT(*) as c FROM profiles').get().c;
  const regions  = db.prepare('SELECT region, COUNT(*) as c FROM profiles GROUP BY region ORDER BY c DESC').all();
  const rows     = db.prepare('SELECT skills, learn FROM profiles').all();

  const skillCounts = {};
  const learnCounts = {};
  rows.forEach(r => {
    JSON.parse(r.skills||'[]').forEach(s => skillCounts[s] = (skillCounts[s]||0)+1);
    JSON.parse(r.learn ||'[]').forEach(s => learnCounts[s] = (learnCounts[s]||0)+1);
  });

  const topSkills = Object.entries(skillCounts).sort((a,b)=>b[1]-a[1]).slice(0,10).map(([id,c])=>({id,count:c}));
  const topLearn  = Object.entries(learnCounts).sort((a,b)=>b[1]-a[1]).slice(0,10).map(([id,c])=>({id,count:c}));

  res.json({ total, regions, topSkills, topLearn });
});

// ── PAGE ROUTES ───────────────────────────────────────────────────────────────
app.get('/',     (req, res) => res.sendFile(path.join(__dirname, 'public/login.html')));
app.get('/hub',  (req, res) => res.sendFile(path.join(__dirname, 'public/hub.html')));
app.get('/form', (req, res) => res.sendFile(path.join(__dirname, 'public/form.html')));

// ── START ─────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n🦸 Presales Skills Hub running on port ${PORT}`);
  console.log(`   Admin email: ${ADMIN_EMAIL || '(not set — set ADMIN_EMAIL env var)'}\n`);
});
