const messagesArea = document.getElementById('messages-area');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const userSearch = document.getElementById('user-search');
const generalChatBtn = document.getElementById('general-chat-btn');
const usersList = document.getElementById('users-list');
const activeChatTitle = document.getElementById('active-chat-title');
const activeChatSubtitle = document.getElementById('active-chat-subtitle');

const myAvatarBtn = document.getElementById('my-avatar-btn');
const avatarPickerMenu = document.getElementById('avatar-picker-menu');
const avatarOptions = document.getElementById('avatar-options');

const openSettingsBtn = document.getElementById('open-settings-btn');
const closeSettingsBtn = document.getElementById('close-settings-btn');
const doneSettingsBtn = document.getElementById('done-settings-btn');
const settingsModal = document.getElementById('settings-modal');
const settingsBackdrop = document.getElementById('settings-backdrop');
const settingsAvatarGrid = document.getElementById('settings-avatar-grid');
const toggleReadStatus = document.getElementById('toggle-read-status');
const toggleAnimations = document.getElementById('toggle-animations');
const toggleSound = document.getElementById('toggle-sound');

const currentUser = document.body.dataset.username;
const AVATAR_CHOICES = ['🐻', '🐼', '🦊', '🐱', '🐶', '🐸', '🐯', '🦁', '🐺', '🦝', '👾', '🔥', '😀', '🥵', '🐵', '🤪','💧' ];
const SETTINGS_KEY = 'bearchat_settings_v1';

const notificationAudio = new Audio('/static/sound.mp3');
notificationAudio.preload = 'auto';
notificationAudio.volume = 0.6;

let activeChat = { type: 'general', peerId: null, peerName: null };
let lastMessageId = 0;
let currentAvatar = document.body.dataset.avatar || '🐻';

let userSettings = {
    showReadStatus: true,
    animations: true,
    sound: true
};

try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    userSettings = { ...userSettings, ...saved };
} catch (_) {}

function applyUserSettings() {
    document.body.classList.toggle('hide-read-status', !userSettings.showReadStatus);
    document.body.classList.toggle('no-animations', !userSettings.animations);
    if (toggleReadStatus) toggleReadStatus.checked = Boolean(userSettings.showReadStatus);
    if (toggleAnimations) toggleAnimations.checked = Boolean(userSettings.animations);
    if (toggleSound) toggleSound.checked = Boolean(userSettings.sound);
}

function saveUserSettings() {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(userSettings));
    applyUserSettings();
}

function playNotificationSound() {
    if (!userSettings.sound) return;
    try {
        notificationAudio.currentTime = 0;
        const playPromise = notificationAudio.play();
        if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch((err) => {
                console.warn('Звук не воспроизвёлся (возможно, нужен клик по странице):', err);
            });
        }
    } catch (err) {
        console.error('Ошибка воспроизведения sound.mp3:', err);
    }
}

if (myAvatarBtn) {
    myAvatarBtn.textContent = currentAvatar;
}
applyUserSettings();

async function updateAvatarOnServer(emoji) {
    try {
        const res = await fetch('/api/user/avatar', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ avatar: emoji })
        });
        if (!res.ok) return;
        const data = await res.json();
        currentAvatar = data.avatar || '🐻';
        document.body.dataset.avatar = currentAvatar;
        if (myAvatarBtn) myAvatarBtn.textContent = currentAvatar;
        renderAvatarMenu();
        renderSettingsAvatarGrid();
    } catch (err) {
        console.error('Ошибка сохранения аватарки:', err);
    }
}

function renderAvatarMenu() {
    if (!avatarOptions) return;
    avatarOptions.innerHTML = '';

    AVATAR_CHOICES.forEach((emoji) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'avatar-option-btn' + (emoji === currentAvatar ? ' selected' : '');
        btn.textContent = emoji;
        btn.addEventListener('click', async () => {
            await updateAvatarOnServer(emoji);
            if (avatarPickerMenu) avatarPickerMenu.classList.add('hidden');
        });
        avatarOptions.appendChild(btn);
    });
}

function renderSettingsAvatarGrid() {
    if (!settingsAvatarGrid) return;
    settingsAvatarGrid.innerHTML = '';

    AVATAR_CHOICES.forEach((emoji) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'avatar-option-btn' + (emoji === currentAvatar ? ' selected' : '');
        btn.textContent = emoji;
        btn.addEventListener('click', () => updateAvatarOnServer(emoji));
        settingsAvatarGrid.appendChild(btn);
    });
}

function openSettingsModal() {
    if (!settingsModal) return;
    renderSettingsAvatarGrid();
    applyUserSettings();
    settingsModal.classList.remove('hidden');
}

function closeSettingsModal() {
    if (!settingsModal) return;
    settingsModal.classList.add('hidden');
}

if (openSettingsBtn) openSettingsBtn.addEventListener('click', openSettingsModal);
if (closeSettingsBtn) closeSettingsBtn.addEventListener('click', closeSettingsModal);
if (doneSettingsBtn) doneSettingsBtn.addEventListener('click', closeSettingsModal);
if (settingsBackdrop) settingsBackdrop.addEventListener('click', closeSettingsModal);

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && settingsModal && !settingsModal.classList.contains('hidden')) {
        closeSettingsModal();
    }
});

if (toggleReadStatus) {
    toggleReadStatus.addEventListener('change', () => {
        userSettings.showReadStatus = toggleReadStatus.checked;
        saveUserSettings();
    });
}

if (toggleAnimations) {
    toggleAnimations.addEventListener('change', () => {
        userSettings.animations = toggleAnimations.checked;
        saveUserSettings();
    });
}

if (toggleSound) {
    toggleSound.addEventListener('change', () => {
        userSettings.sound = toggleSound.checked;
        saveUserSettings();
        if (userSettings.sound) playNotificationSound();
    });
}

function getStatusText(msg) {
    return msg.is_read ? 'Прочитано' : 'Отправлено';
}

function clearMessagesArea(placeholderText) {
    if (!messagesArea) return;
    messagesArea.innerHTML = '';
    lastMessageId = 0;
    if (placeholderText) {
        const hint = document.createElement('div');
        hint.className = 'empty-chat-hint';
        hint.id = 'empty-chat-hint';
        hint.textContent = placeholderText;
        messagesArea.appendChild(hint);
    }
}

function appendMessage(msg, animate = false) {
    if (!messagesArea) return;

    const hint = document.getElementById('empty-chat-hint');
    if (hint) {
        hint.remove();
    }

    const existing = document.getElementById(`msg-${msg.id}`);
    if (existing) {
        if (msg.username === currentUser) {
            const statusEl = existing.querySelector('.message-status');
            if (statusEl) {
                statusEl.textContent = getStatusText(msg);
                statusEl.classList.toggle('read', Boolean(msg.is_read));
            }
        }
        return;
    }

    const card = document.createElement('div');
    card.id = `msg-${msg.id}`;
    card.className =
        'message-card' +
        (msg.username === currentUser ? ' own' : '') +
        (animate && userSettings.animations ? ' animate-in' : '');

    const meta = document.createElement('div');
    meta.className = 'message-meta';

    const author = document.createElement('span');
    author.className = 'message-author';
    author.textContent = msg.username;

    const time = document.createElement('span');
    time.className = 'message-time';
    time.textContent = msg.created_at;

    const text = document.createElement('p');
    text.className = 'message-text';
    text.textContent = msg.text;

    meta.appendChild(author);
    meta.appendChild(time);
    card.appendChild(meta);
    card.appendChild(text);

    if (msg.username === currentUser) {
        const statusEl = document.createElement('div');
        statusEl.className = 'message-status' + (msg.is_read ? ' read' : '');
        statusEl.textContent = getStatusText(msg);
        card.appendChild(statusEl);
    }

    messagesArea.appendChild(card);

    if (msg.id > lastMessageId) {
        lastMessageId = msg.id;
    }
}

async function markAsRead() {
    try {
        await fetch('/api/messages/read', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_type: activeChat.type,
                peer_id: activeChat.peerId
            })
        });
    } catch (err) {
        console.error('Ошибка обновления статуса прочтения:', err);
    }
}

function setActiveChat(type, peerId = null, peerName = null) {
    activeChat = { type, peerId, peerName };

    if (type === 'dm' && peerId) {
        const activeBtn = document.querySelector(`.dm-chat-btn[data-user-id="${peerId}"]`);
        if (activeBtn) {
            const badge = activeBtn.querySelector('.unread-badge');
            if (badge) badge.remove();
        }

        fetch('/api/chats/dm', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ peer_id: peerId })
        })
            .then(() => {
                if (userSearch && userSearch.value.trim()) {
                    userSearch.value = '';
                }
                loadUsers('');
            })
            .catch((err) => console.error('Ошибка сохранения личного чата:', err));
    }

    if (generalChatBtn) {
        generalChatBtn.classList.toggle('active', type === 'general');
    }
    document.querySelectorAll('.dm-chat-btn').forEach((btn) => {
        btn.classList.toggle('active', type === 'dm' && Number(btn.dataset.userId) === Number(peerId));
    });

    if (type === 'dm' && peerId) {
        const activeBtn = document.querySelector(`.dm-chat-btn[data-user-id="${peerId}"]`);
        if (activeBtn) {
            const badge = activeBtn.querySelector('.unread-badge');
            if (badge) badge.remove();
        }
    }

    if (type === 'general') {
        if (activeChatTitle) activeChatTitle.textContent = 'Общий чат';
        if (activeChatSubtitle) activeChatSubtitle.textContent = 'Сообщений для всех участников';
        if (chatInput) chatInput.placeholder = 'Написать сообщение в общий чат...';
        clearMessagesArea('В общем чате пока пусто. Напишите первое сообщение.');
    } else {
        if (activeChatTitle) activeChatTitle.textContent = peerName;
        if (activeChatSubtitle) activeChatSubtitle.textContent = 'Личная переписка';
        if (chatInput) chatInput.placeholder = `Написать сообщение для ${peerName}...`;
        clearMessagesArea(`Начните личную переписку с ${peerName}.`);
    }

    loadMessages().then(async () => {
        await markAsRead();
        loadUsers(userSearch ? userSearch.value : '');
    });
}

if (myAvatarBtn && avatarPickerMenu) {
    myAvatarBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        renderAvatarMenu();
        avatarPickerMenu.classList.toggle('hidden');
    });

    document.addEventListener('click', (e) => {
        if (!avatarPickerMenu.contains(e.target) && e.target !== myAvatarBtn) {
            avatarPickerMenu.classList.add('hidden');
        }
    });
}

async function loadUsers(searchQuery = '') {
    if (!usersList) return;
    try {
        const params = new URLSearchParams();
        if (searchQuery.trim()) {
            params.set('q', searchQuery.trim());
        }
        const queryString = params.toString();
        const url = queryString ? `/api/users?${queryString}` : '/api/users';
        const res = await fetch(url);
        if (!res.ok) return;

        const users = await res.json();
        usersList.innerHTML = '';

        if (users.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'empty-chat-hint';
            empty.style.margin = '12px 0';
            empty.textContent = searchQuery.trim() ? 'Никого не найдено' : 'Других пользователей пока нет';
            usersList.appendChild(empty);
            return;
        }

        users.forEach((u) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'chat-item dm-chat-btn';
            btn.dataset.userId = u.id;
            if (activeChat.type === 'dm' && Number(activeChat.peerId) === Number(u.id)) {
                btn.classList.add('active');
            }

            const avatar = document.createElement('span');
            avatar.className = 'chat-avatar';
            avatar.textContent = u.avatar || '🐻';

            const name = document.createElement('span');
            name.className = 'chat-item-name';
            name.textContent = u.username;

            btn.appendChild(avatar);
            btn.appendChild(name);

            if (u.unread_count && u.unread_count > 0) {
                const badge = document.createElement('span');
                badge.className = 'unread-badge';
                badge.textContent = u.unread_count > 99 ? '99+' : String(u.unread_count);
                btn.appendChild(badge);
            }

            btn.addEventListener('click', () => setActiveChat('dm', u.id, u.username));
            usersList.appendChild(btn);
        });
    } catch (err) {
        console.error('Ошибка загрузки пользователей:', err);
    }
}

async function loadMessages() {
    try {
        const isPollingNew = lastMessageId > 0;
        const params = new URLSearchParams({
            chat_type: activeChat.type
        });
        if (activeChat.type === 'dm' && activeChat.peerId) {
            params.set('peer_id', activeChat.peerId);
        }

        const res = await fetch(`/api/messages?${params.toString()}`);
        if (!res.ok) return;

        const items = await res.json();
        if (items.length > 0) {
            const prevLastId = lastMessageId;
            let hasNewIncoming = false;

            items.forEach((m) => {
                const isNew = isPollingNew && m.id > prevLastId;
                if (isNew && m.username !== currentUser) {
                    hasNewIncoming = true;
                }
                appendMessage(m, isNew);
            });

            if (hasNewIncoming) {
                playNotificationSound();
            }

            if (!isPollingNew || lastMessageId > prevLastId) {
                messagesArea.scrollTop = messagesArea.scrollHeight;
            }
        }
    } catch (err) {
        console.error('Ошибка загрузки сообщений:', err);
    }
}

if (chatForm && chatInput) {
    chatForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const text = chatInput.value.trim();
        if (!text) return;

        chatInput.value = '';

        try {
            const payload = {
                text,
                chat_type: activeChat.type,
                peer_id: activeChat.peerId
            };

            const res = await fetch('/api/messages', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (res.ok) {
                const created = await res.json();
                appendMessage(created, true);
                messagesArea.scrollTop = messagesArea.scrollHeight;
            }
        } catch (err) {
            console.error('Ошибка отправки сообщения:', err);
        }
    });
}

if (generalChatBtn) {
    generalChatBtn.addEventListener('click', () => setActiveChat('general'));
}

if (userSearch) {
    userSearch.addEventListener('input', () => {
        loadUsers(userSearch.value);
    });
}

loadUsers();
loadMessages().then(markAsRead);
setInterval(() => {
    loadMessages();
    loadUsers(userSearch ? userSearch.value : '');
}, 2000);