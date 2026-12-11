from datetime import datetime
from flask import Flask, render_template, request, redirect, url_for, session, flash, jsonify
from flask_sqlalchemy import SQLAlchemy
from werkzeug.security import generate_password_hash, check_password_hash
from sqlalchemy import or_, and_

app = Flask(__name__)
app.secret_key = 'super-secret-bear-key'
app.config['SQLALCHEMY_DATABASE_URI'] = 'sqlite:///users.db'
db = SQLAlchemy(app)

ALLOWED_AVATARS = ['🐻', '🐼', '🦊', '🐱', '🐶', '🐸', '🐯', '🦁', '🐺', '🦝', '👾', '🔥', '😀', '🥵', '🐵', '🤪', '💧']


class User(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(50), unique=True, nullable=False)
    password = db.Column(db.String(200), nullable=False)
    avatar = db.Column(db.String(16), default='🐻', nullable=False)


class Message(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    sender_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    username = db.Column(db.String(50), nullable=False)
    recipient_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=True)  # None = общий чат
    text = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.String(10), nullable=False)
    is_read = db.Column(db.Boolean, default=False, nullable=False)


class DirectChat(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)
    peer_id = db.Column(db.Integer, db.ForeignKey('user.id'), nullable=False)

    __table_args__ = (db.UniqueConstraint('user_id', 'peer_id', name='uq_user_peer_chat'),)


with app.app_context():
    db.create_all()


def current_user_obj():
    username = session.get('username')
    if not username:
        return None
    return User.query.filter_by(username=username).first()


@app.route('/')
def index():
    me = current_user_obj()
    if me:
        return render_template(
            'chat.html',
            username=me.username,
            user_avatar=me.avatar or '🐻'
        )
    return redirect(url_for('auth'))


@app.route('/auth', methods=['GET', 'POST'])
def auth():
    if request.method == 'POST':
        action = request.form.get('action')
        username = (request.form.get('username') or '').strip()
        password = request.form.get('password') or ''

        if action == 'register':
            if not username or not password:
                flash('Заполни никнейм и пароль!')
                return redirect(url_for('auth'))

            existing_user = User.query.filter_by(username=username).first()
            if existing_user:
                flash('Этот никнейм уже занят!')
                return redirect(url_for('auth'))

            hashed_pw = generate_password_hash(password)
            new_user = User(username=username, password=hashed_pw, avatar='🐻')
            db.session.add(new_user)
            db.session.commit()

            session['username'] = username
            return redirect(url_for('index'))

        elif action == 'login':
            user = User.query.filter_by(username=username).first()
            if user and check_password_hash(user.password, password):
                session['username'] = username
                return redirect(url_for('index'))
            else:
                flash('Неверный логин или пароль!')
                return redirect(url_for('auth'))

    return render_template('auth.html')


@app.route('/logout')
def logout():
    session.pop('username', None)
    return redirect(url_for('auth'))


@app.route('/api/users', methods=['GET'])
def get_users():
    me = current_user_obj()
    if not me:
        return jsonify({'error': 'Unauthorized'}), 401

    search = (request.args.get('q') or '').strip()
    query = User.query.filter(User.id != me.id)

    if search:
        query = query.filter(User.username.ilike(f'%{search}%'))
    else:
        saved_peer_ids = [
            row.peer_id for row in DirectChat.query.filter_by(user_id=me.id).all()
        ]
        msg_peer_ids = set()
        sent_or_recv = Message.query.filter(
            Message.recipient_id.isnot(None),
            or_(Message.sender_id == me.id, Message.recipient_id == me.id)
        ).all()
        for m in sent_or_recv:
            other_id = m.recipient_id if m.sender_id == me.id else m.sender_id
            if other_id and other_id != me.id:
                msg_peer_ids.add(other_id)
                if other_id not in saved_peer_ids:
                    db.session.add(DirectChat(user_id=me.id, peer_id=other_id))
        if msg_peer_ids:
            db.session.commit()
            saved_peer_ids = [
                row.peer_id for row in DirectChat.query.filter_by(user_id=me.id).all()
            ]

        if not saved_peer_ids:
            return jsonify([])

        query = query.filter(User.id.in_(saved_peer_ids))

    users = query.order_by(User.username.asc()).all()
    result = []
    for u in users:
        unread_count = Message.query.filter(
            Message.sender_id == u.id,
            Message.recipient_id == me.id,
            Message.is_read.is_(False)
        ).count()
        result.append({
            'id': u.id,
            'username': u.username,
            'avatar': u.avatar or '🐻',
            'unread_count': unread_count
        })

    return jsonify(result)


@app.route('/api/chats/dm', methods=['POST'])
def add_dm_chat():
    me = current_user_obj()
    if not me:
        return jsonify({'error': 'Unauthorized'}), 401

    data = request.get_json(silent=True) or {}
    peer_id = data.get('peer_id')
    if not peer_id or int(peer_id) == me.id:
        return jsonify({'error': 'Invalid peer_id'}), 400

    peer = User.query.get(int(peer_id))
    if not peer:
        return jsonify({'error': 'User not found'}), 404

    existing = DirectChat.query.filter_by(user_id=me.id, peer_id=peer.id).first()
    if not existing:
        db.session.add(DirectChat(user_id=me.id, peer_id=peer.id))
        db.session.commit()

    return jsonify({'ok': True, 'peer_id': peer.id})


@app.route('/api/user/avatar', methods=['POST'])
def set_user_avatar():
    me = current_user_obj()
    if not me:
        return jsonify({'error': 'Unauthorized'}), 401

    if not hasattr(User, 'avatar'):
        return jsonify({'error': 'В модели User нет поля avatar'}), 500

    data = request.get_json(silent=True) or {}
    avatar = (data.get('avatar') or '🐻').strip()

    if avatar not in ALLOWED_AVATARS:
        return jsonify({'error': 'Недопустимый эмодзи'}), 400

    User.query.filter_by(id=me.id).update({'avatar': avatar})
    db.session.commit()
    db.session.refresh(me)

    return jsonify({'ok': True, 'avatar': me.avatar})


@app.route('/api/messages', methods=['GET'])
def get_messages():
    me = current_user_obj()
    if not me:
        return jsonify({'error': 'Unauthorized'}), 401

    chat_type = request.args.get('chat_type', default='general')
    peer_id = request.args.get('peer_id', type=int)
    after_id = request.args.get('after_id', default=0, type=int)

    if chat_type == 'dm':
        if not peer_id:
            return jsonify({'error': 'peer_id required'}), 400
        peer = User.query.get(peer_id)
        if not peer:
            return jsonify({'error': 'User not found'}), 404

        condition = or_(
            and_(Message.sender_id == me.id, Message.recipient_id == peer.id),
            and_(Message.sender_id == peer.id, Message.recipient_id == me.id)
        )
    else:
        condition = Message.recipient_id.is_(None)

    unread_incoming = Message.query.filter(
        condition,
        Message.sender_id != me.id,
        Message.is_read.is_(False)
    ).all()
    if unread_incoming:
        for m in unread_incoming:
            m.is_read = True
        db.session.commit()

    if after_id > 0:
        rows = Message.query.filter(condition, Message.id > after_id).order_by(Message.id.asc()).all()
    else:
        rows = Message.query.filter(condition).order_by(Message.id.desc()).limit(50).all()
        rows.reverse()

    return jsonify([
        {
            'id': m.id,
            'username': m.username,
            'text': m.text,
            'created_at': m.created_at,
            'is_read': m.is_read
        }
        for m in rows
    ])


@app.route('/api/messages/read', methods=['POST'])
def mark_messages_read():
    me = current_user_obj()
    if not me:
        return jsonify({'error': 'Unauthorized'}), 401

    data = request.get_json(silent=True) or {}
    chat_type = data.get('chat_type', 'general')
    peer_id = data.get('peer_id')

    if chat_type == 'dm':
        if not peer_id:
            return jsonify({'error': 'peer_id required'}), 400
        condition = and_(
            Message.sender_id == int(peer_id),
            Message.recipient_id == me.id
        )
    else:
        condition = and_(
            Message.recipient_id.is_(None),
            Message.sender_id != me.id
        )

    updated = Message.query.filter(condition, Message.is_read.is_(False)).update(
        {Message.is_read: True},
        synchronize_session=False
    )
    db.session.commit()
    return jsonify({'updated': updated})


@app.route('/api/messages', methods=['POST'])
def post_message():
    me = current_user_obj()
    if not me:
        return jsonify({'error': 'Unauthorized'}), 401

    data = request.get_json(silent=True) or {}
    text = (data.get('text') or '').strip()
    if not text:
        return jsonify({'error': 'Пустое сообщение'}), 400

    chat_type = data.get('chat_type', 'general')
    recipient_id = None

    if chat_type == 'dm':
        peer_id = data.get('peer_id')
        if not peer_id:
            return jsonify({'error': 'Не выбран собеседник'}), 400
        peer = User.query.get(int(peer_id))
        if not peer:
            return jsonify({'error': 'Собеседник не найден'}), 404
        recipient_id = peer.id

    msg = Message(
        sender_id=me.id,
        username=me.username,
        recipient_id=recipient_id,
        text=text,
        created_at=datetime.now().strftime('%H:%M'),
        is_read=False
    )
    db.session.add(msg)
    db.session.commit()

    return jsonify({
        'id': msg.id,
        'username': msg.username,
        'text': msg.text,
        'created_at': msg.created_at,
        'is_read': msg.is_read
    }), 201


if __name__ == '__main__':
    app.run(debug=True)