"""Autenticación local y analítica agregada para Analizador Estructural Pro."""
import os
import re
import sqlite3
from datetime import date
from functools import wraps
from flask import Blueprint, current_app, render_template, request, redirect, url_for, session, flash, jsonify, abort
from werkzeug.security import generate_password_hash, check_password_hash
from werkzeug.exceptions import BadRequest

bp = Blueprint('accounts', __name__)
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
EVENTS = {'login', 'module_beam', 'module_column', 'module_frame', 'analysis_success', 'analysis_error', 'feedback_sent', 'update_notice_view'}

def db():
    conn = sqlite3.connect(current_app.config['DATABASE'])
    conn.row_factory = sqlite3.Row
    return conn

def init_auth(app):
    os.makedirs(os.path.dirname(app.config['DATABASE']), exist_ok=True)
    with sqlite3.connect(app.config['DATABASE']) as con:
        con.executescript('''
        CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          display_name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE COLLATE NOCASE,
          password_hash TEXT NOT NULL,
          account_type TEXT NOT NULL CHECK(account_type IN ('public','institutional_pending','institutional')),
          role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')),
          analytics_opt_in INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE TABLE IF NOT EXISTS analytics_daily (
          day TEXT NOT NULL,
          event TEXT NOT NULL,
          account_group TEXT NOT NULL DEFAULT 'all',
          count INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY(day,event,account_group)
        );
        CREATE TABLE IF NOT EXISTS feedback (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          category TEXT NOT NULL,
          message TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending',
          created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        ''')
        cols = {row[1] for row in con.execute('PRAGMA table_info(users)')}
        if 'analytics_opt_in' not in cols:
            con.execute('ALTER TABLE users ADD COLUMN analytics_opt_in INTEGER NOT NULL DEFAULT 0')
        feedback_cols = {row[1] for row in con.execute('PRAGMA table_info(feedback)')}
        if 'status' not in feedback_cols:
            con.execute("ALTER TABLE feedback ADD COLUMN status TEXT NOT NULL DEFAULT 'pending'")

def csrf_ok():
    token = session.get('csrf_token')
    supplied = request.form.get('csrf_token') if request.form else request.headers.get('X-CSRF-Token')
    return bool(token and supplied and token == supplied)

def record_event(event, account_group='all', consent=True):
    if not consent or event not in EVENTS:
        return
    with db() as con:
        con.execute('''INSERT INTO analytics_daily(day,event,account_group,count) VALUES(?,?,?,1)
          ON CONFLICT(day,event,account_group) DO UPDATE SET count=count+1''',
          (date.today().isoformat(), event, account_group))

def login_required(fn):
    @wraps(fn)
    def wrapped(*args, **kwargs):
        if not session.get('user_id'):
            return redirect(url_for('accounts.login'))
        return fn(*args, **kwargs)
    return wrapped

def admin_required(fn):
    @wraps(fn)
    def wrapped(*args, **kwargs):
        if not session.get('user_id'):
            return redirect(url_for('accounts.login'))
        if session.get('role') != 'admin':
            abort(403)
        return fn(*args, **kwargs)
    return wrapped

@bp.app_context_processor
def inject_auth_context():
    return {'csrf_token_value': session.get('csrf_token', '')}

@bp.route('/login', methods=['GET','POST'])
def login():
    if request.method == 'POST':
        if not csrf_ok():
            abort(400)
        email = request.form.get('email','').strip().lower()
        password = request.form.get('password','')
        with db() as con:
            user = con.execute('SELECT * FROM users WHERE email=?', (email,)).fetchone()
        if not user or not check_password_hash(user['password_hash'], password):
            flash('Correo o contraseña incorrectos.', 'error')
        else:
            session.clear()
            session['user_id'] = user['id']
            session['display_name'] = user['display_name']
            session['email'] = user['email']
            session['account_type'] = user['account_type']
            session['role'] = user['role']
            session['analytics_opt_in'] = bool(user['analytics_opt_in'])
            session['csrf_token'] = os.urandom(32).hex()
            record_event('login', 'institutional' if user['account_type']=='institutional' else 'public', session['analytics_opt_in'])
            return redirect(url_for('accounts.admin') if user['role']=='admin' else url_for('index'))
    if not session.get('csrf_token'):
        session['csrf_token'] = os.urandom(32).hex()
    return render_template('auth.html', mode='login')

@bp.route('/register', methods=['GET','POST'])
def register():
    if request.method == 'POST':
        if not csrf_ok(): abort(400)
        name = request.form.get('display_name','').strip()[:80]
        email = request.form.get('email','').strip().lower()[:254]
        password = request.form.get('password','')
        confirm = request.form.get('confirm_password','')
        if len(name) < 2 or not EMAIL_RE.match(email):
            flash('Ingresa un nombre y un correo válidos.', 'error')
        elif len(password) < 10:
            flash('La contraseña debe tener al menos 10 caracteres.', 'error')
        elif password != confirm:
            flash('Las contraseñas no coinciden.', 'error')
        else:
            domains = {d.strip().lower() for d in os.getenv('AEP_INSTITUTION_DOMAINS','').split(',') if d.strip()}
            domain = email.rsplit('@',1)[1]
            kind = 'institutional' if domain in domains else ('institutional_pending' if request.form.get('account_type')=='institutional' else 'public')
            admin_email = os.getenv('AEP_ADMIN_EMAIL','').strip().lower()
            role = 'admin' if admin_email and email == admin_email else 'user'
            analytics_opt_in = 1 if request.form.get('analytics_opt_in') == 'yes' else 0
            try:
                with db() as con:
                    con.execute('INSERT INTO users(display_name,email,password_hash,account_type,role,analytics_opt_in) VALUES(?,?,?,?,?,?)',
                      (name,email,generate_password_hash(password),kind,role,analytics_opt_in))
                flash('Cuenta creada. En este modo local no se envía correo de verificación; la identidad institucional queda pendiente hasta configurar dominios autorizados.', 'success')
                return redirect(url_for('accounts.login'))
            except sqlite3.IntegrityError:
                flash('Ese correo ya tiene una cuenta.', 'error')
    if not session.get('csrf_token'):
        session['csrf_token'] = os.urandom(32).hex()
    return render_template('auth.html', mode='register')

@bp.route('/logout', methods=['POST'])
def logout():
    if not csrf_ok(): abort(400)
    session.clear()
    return redirect(url_for('accounts.login'))

@bp.route('/api/analytics/event', methods=['POST'])
@login_required
def analytics_event():
    if not csrf_ok(): abort(400)
    payload = request.get_json(silent=True) or {}
    event = payload.get('event')
    if event not in EVENTS:
        return jsonify({'error':'Evento no permitido.'}), 400
    if not session.get('analytics_opt_in'):
        return jsonify({'ok':True,'recorded':False})
    # Se guardan solo contadores por fecha y grupo, nunca identificadores de usuario.
    group = 'institutional' if session.get('account_type') == 'institutional' else 'public'
    record_event(event, group)
    return jsonify({'ok':True})

@bp.route('/api/feedback', methods=['POST'])
@login_required
def feedback():
    if not csrf_ok(): abort(400)
    payload = request.get_json(silent=True) or {}
    category = str(payload.get('category','general'))[:40]
    allowed_categories = {'sugerencia','error','interfaz','resultado','otro'}
    if category not in allowed_categories:
        return jsonify({'error':'Selecciona una categoría válida.'}), 400
    message = str(payload.get('message','')).strip()
    if not message or len(message) > 1500:
        return jsonify({'error':'El comentario debe tener entre 1 y 1500 caracteres.'}), 400
    with db() as con:
        con.execute('INSERT INTO feedback(category,message) VALUES(?,?)',(category,message))
    record_event('feedback_sent', consent=session.get('analytics_opt_in', False))
    return jsonify({'ok':True})

@bp.route('/admin')
@admin_required
def admin():
    with db() as con:
        totals = con.execute('SELECT account_type,COUNT(*) n FROM users GROUP BY account_type').fetchall()
        events = con.execute('SELECT day,event,account_group,count FROM analytics_daily ORDER BY day DESC,event LIMIT 100').fetchall()
        feedback_rows = con.execute('SELECT id,category,message,status,created_at FROM feedback ORDER BY id DESC LIMIT 100').fetchall()
        feedback_total = con.execute('SELECT COUNT(*) FROM feedback').fetchone()[0]
        pending_total = con.execute("SELECT COUNT(*) FROM feedback WHERE status='pending'").fetchone()[0]
        user_total = con.execute('SELECT COUNT(*) FROM users').fetchone()[0]
    return render_template('admin.html', totals=totals, events=events, feedback_rows=feedback_rows,
                           feedback_total=feedback_total, pending_total=pending_total, user_total=user_total)

@bp.route('/admin/feedback/<int:feedback_id>/status', methods=['POST'])
@admin_required
def update_feedback_status(feedback_id):
    if not csrf_ok():
        abort(400)
    status = request.form.get('status', '')
    if status not in {'pending', 'reviewing', 'in_progress', 'resolved'}:
        abort(400)
    with db() as con:
        cur = con.execute('UPDATE feedback SET status=? WHERE id=?', (status, feedback_id))
        if cur.rowcount == 0:
            abort(404)
    flash('Estado de la opinión actualizado.', 'success')
    return redirect(url_for('accounts.admin') + '#opiniones')

@bp.route('/admin/feedback.csv')
@admin_required
def export_feedback():
    import csv
    import io
    from flask import make_response
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(['id', 'categoria', 'comentario', 'estado', 'fecha'])
    with db() as con:
        rows = con.execute('SELECT id,category,message,status,created_at FROM feedback ORDER BY id DESC').fetchall()
    for row in rows:
        writer.writerow([row['id'], row['category'], row['message'], row['status'], row['created_at']])
    response = make_response('\ufeff' + output.getvalue())
    response.headers['Content-Type'] = 'text/csv; charset=utf-8'
    response.headers['Content-Disposition'] = 'attachment; filename=opiniones_analizador_pro.csv'
    return response
