/* ============================================================
   E2EE Real-Time Chat — Client
   Login → Dashboard → Pick user + protocol → E2EE Chat
   ============================================================ */
'use strict';

let socket = null;
const state = {
  username: '',
  displayName: '',
  isRegistering: false,
  selectedUser: null,     // who we want to chat with
  currentProtocol: null,
  sessionKey: null,       // crypto session key (AES)
  keyPair: null,          // ECDH key pair
  chainKey: null,         // for ratchet
  chatSessionKey: null,   // server session ID
  partnerDisplay: '',
  stats: { sent: 0, recv: 0, keys: 0, totalTime: 0 },
  pendingRequests: { whatsapp: [], telegram: [], signal: [] }
};

// ─── Helpers ─────────────────────────────────────────────
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const bufHex = buf => Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
const hexTrunc = (h, n = 32) => h.length > n ? h.slice(0, n) + '…' : h;
const timeNow = () => new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' });

// ─── Navigation ──────────────────────────────────────────
function navigateTo(id) {
  $$('.screen').forEach(s => { s.classList.remove('active'); s.style.opacity = '0'; });
  setTimeout(() => {
    const t = document.getElementById(id);
    if (t) {
      t.classList.add('active');
      requestAnimationFrame(() => { t.style.transition = 'opacity 0.3s ease'; t.style.opacity = '1'; });
    }
  }, 150);
}

// Splash → Login
setTimeout(() => navigateTo('login-screen'), 2500);

// Tab switch
window.switchTab = function(el, tabId) {
  $$('.sim-tab').forEach(t => t.classList.remove('active'));
  $$('.tab-content').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  document.getElementById(tabId).classList.add('active');
};

// ═══════════════════════════════════════════════════════════
//  AUTH
// ═══════════════════════════════════════════════════════════
window.toggleAuthMode = function() {
  state.isRegistering = !state.isRegistering;
  $('#auth-title').textContent = state.isRegistering ? 'Create Account' : 'Welcome Back';
  $('#auth-subtitle').textContent = state.isRegistering ? 'Register a new E2EE account' : 'Sign in to your E2EE account';
  $('#auth-btn-text').textContent = state.isRegistering ? 'Register' : 'Sign In';
  $('#auth-btn .material-icons-round').textContent = state.isRegistering ? 'person_add' : 'login';
  $('#toggle-text').textContent = state.isRegistering ? 'Already have an account? Sign In' : "Don't have an account? Register";
  $('#register-name-group').style.display = state.isRegistering ? 'block' : 'none';
  hideError();
};

window.handleAuth = async function() {
  const username = $('#auth-username').value.trim();
  const password = $('#auth-password').value.trim();
  const displayName = $('#reg-name').value.trim();

  if (!username || !password) { showError('Fill in all fields'); return; }
  if (state.isRegistering && !displayName) { showError('Enter display name'); return; }

  try {
    const endpoint = state.isRegistering ? '/api/register' : '/api/login';
    const body = state.isRegistering ? { username, password, displayName } : { username, password };
    const res = await fetch(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const data = await res.json();
    if (!res.ok) { showError(data.error); return; }

    // Success
    state.username = data.username;
    state.displayName = data.displayName;
    goOnline();
  } catch (e) {
    showError('Connection failed. Is the server running?');
  }
};

function showError(msg) {
  const el = $('#auth-error');
  el.textContent = msg; el.style.display = 'block';
}
function hideError() { $('#auth-error').style.display = 'none'; }

function goOnline() {
  socket = io();
  socket.on('connect', () => {
    socket.emit('user-online', { username: state.username, displayName: state.displayName });
    $('#user-display-name').textContent = state.displayName;
    $('#header-username').textContent = state.username;
    navigateTo('dashboard-screen');
  });

  // Online users list
  socket.on('online-users', (users) => {
    const others = users.filter(u => u.username !== state.username);
    const container = $('#online-users-list');
    if (others.length === 0) {
      container.innerHTML = '<p class="empty-state">No other users online. Open another browser tab and login as a different user.</p>';
      state.selectedUser = null;
      return;
    }
    container.innerHTML = others.map(u => `
      <div class="user-card ${state.selectedUser === u.username ? 'selected' : ''}" onclick="selectUser('${u.username}', '${u.displayName}')">
        <div class="user-avatar">${u.displayName.charAt(0).toUpperCase()}</div>
        <div class="user-info">
          <div class="user-name">${u.displayName}</div>
          <div class="user-id">@${u.username}</div>
        </div>
        <span class="status-dot secure"></span>
      </div>
    `).join('');
  });

  // Incoming chat request
  socket.on('chat-request', ({ from, fromDisplay, protocol, sessionKey }) => {
    showNotification({ from, fromDisplay, protocol, sessionKey });
  });

  // Declined chat
  socket.on('chat-declined', ({ sessionKey }) => {
    if (state.pendingChatBtn) {
      state.pendingChatBtn.btn.textContent = state.pendingChatBtn.originalText;
      state.pendingChatBtn.btn.disabled = false;
      state.pendingChatBtn = null;
    }
    alert('Chat request was declined.');
  });

  // Chat session confirmed
  socket.on('chat-session', ({ sessionKey, partnerName, protocol }) => {
    state.chatSessionKey = sessionKey;
    state.partnerDisplay = partnerName;
  });

  // Chat ready — open chat UI
  socket.on('chat-ready', async ({ sessionKey, protocol }) => {
    if (state.pendingChatBtn) {
      state.pendingChatBtn.btn.textContent = state.pendingChatBtn.originalText;
      state.pendingChatBtn.btn.disabled = false;
      state.pendingChatBtn = null;
    }
    if (sessionKey === state.chatSessionKey) {
      openChatUI();
      await doKeyExchange();
    }
  });

  // Key exchange
  socket.on('key-exchange', async ({ publicKeyData, protocol, from, sessionKey }) => {
    if (sessionKey === state.chatSessionKey) {
      try {
        const partnerPub = await Crypto.importPublicKey(publicKeyData);
        state.sessionKey = await Crypto.deriveSessionKey(state.keyPair.privateKey, partnerPub);
        const raw = await crypto.subtle.exportKey('raw', state.sessionKey);
        state.chainKey = new Uint8Array(raw);
        addKeyLog('Partner Key', hexTrunc(publicKeyData), 'ecc');
        addKeyLog('Session Key', hexTrunc(bufHex(raw)), 'aes');
      } catch (e) { console.error('Key import error', e); }
    }
  });

  // Incoming message
  socket.on('chat-message', async ({ encryptedData, protocol, msgIndex, from, fromDisplay, sessionKey, timestamp }) => {
    if (sessionKey === state.chatSessionKey) {
      await receiveMsg(encryptedData, fromDisplay);
    }
  });

  // Typing
  socket.on('typing', ({ isTyping, from, sessionKey }) => {
    if (sessionKey === state.chatSessionKey) {
      const el = $('#typing-indicator');
      el.style.display = isTyping ? 'flex' : 'none';
      el.querySelector('.typing-name').textContent = from;
    }
  });

  // Partner offline
  socket.on('partner-offline', ({ username, sessionKey }) => {
    if (sessionKey === state.chatSessionKey) {
      $('#partner-dot').className = 'status-dot insecure';
      $('#partner-online-label').textContent = 'offline';
      addSysMsg('Partner went offline', 'warning');
    }
  });
}

window.logout = function() {
  if (socket) socket.disconnect();
  state.username = ''; state.displayName = '';
  navigateTo('login-screen');
};

// ─── Select user to chat ─────────────────────────────────
window.selectUser = function(username, display) {
  state.selectedUser = username;
  state.partnerDisplay = display;
  $$('.user-card').forEach(c => c.classList.remove('selected'));
  const cards = $$('.user-card');
  cards.forEach(c => { if (c.onclick.toString().includes(username)) c.classList.add('selected'); });
  // Re-render to update selection
  socket.emit('user-online', { username: state.username, displayName: state.displayName });
};

window.startChat = function(protocol) {
  if (!state.selectedUser) {
    alert('Select an online user first!');
    return;
  }
  state.currentProtocol = protocol;
  state.stats = { sent: 0, recv: 0, keys: 0, totalTime: 0 };
  socket.emit('chat-request', { targetUser: state.selectedUser, protocol });

  const btn = document.querySelector(`.launch-btn.${protocol}`);
  if (btn) {
    const originalText = btn.textContent;
    btn.textContent = 'Waiting...';
    btn.disabled = true;
    state.pendingChatBtn = { btn, originalText };
  }
};

// ─── Notification Handlers ───────────────────────────────
function renderBubbleNotifications(protocol) {
  const requests = state.pendingRequests[protocol];
  const badge = document.getElementById(`badge-${protocol}`);
  const actionArea = document.getElementById(`action-area-${protocol}`);
  
  if (!badge || !actionArea) return;

  if (requests.length === 0) {
    badge.style.display = 'none';
    actionArea.innerHTML = `<button class="launch-btn ${protocol}" onclick="startChat('${protocol}', event)">Start Chat</button>`;
    return;
  }

  badge.style.display = 'flex';
  badge.textContent = requests.length;

  const html = requests.map(req => `
    <div class="invite-item" style="border-bottom: 1px solid var(--border-light); padding-bottom: 8px; margin-bottom: 8px;">
      <div class="invite-text" style="margin-bottom: 6px;">Request from <strong>${req.fromDisplay}</strong></div>
      <div class="btn-row">
        <button class="btn-decline" onclick="event.stopPropagation(); declineChatBubble('${req.sessionKey}', '${protocol}')">Decline</button>
        <button class="btn-accept" onclick="event.stopPropagation(); acceptChatBubble('${req.sessionKey}', '${protocol}', '${req.from}', '${req.fromDisplay}')">Accept</button>
      </div>
    </div>
  `).join('');

  actionArea.innerHTML = `
    <div class="invite-actions-card">
      <div style="max-height: 150px; overflow-y: auto; padding-right: 4px;">
        ${html}
      </div>
    </div>
  `;
}

window.acceptChatBubble = function(sessionKey, protocol, from, fromDisplay) {
  state.chatSessionKey = sessionKey;
  state.partnerDisplay = fromDisplay;
  state.currentProtocol = protocol;
  state.selectedUser = from;
  socket.emit('chat-accept', { sessionKey, protocol });
  
  state.pendingRequests[protocol] = state.pendingRequests[protocol].filter(r => r.sessionKey !== sessionKey);
  renderBubbleNotifications(protocol);
};

window.declineChatBubble = function(sessionKey, protocol) {
  socket.emit('chat-decline', { sessionKey });
  state.pendingRequests[protocol] = state.pendingRequests[protocol].filter(r => r.sessionKey !== sessionKey);
  renderBubbleNotifications(protocol);
};

function showToast(title, desc) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.innerHTML = `
    <div class="toast-icon">
      <span class="material-icons-round">notifications_active</span>
    </div>
    <div class="toast-content">
      <div class="toast-title">${title}</div>
      <div class="toast-desc">${desc}</div>
    </div>
  `;
  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('fade-out');
    setTimeout(() => toast.remove(), 400);
  }, 4000);
}

function showNotification({ from, fromDisplay, protocol, sessionKey }) {
  state.pendingRequests[protocol].push({ sessionKey, from, fromDisplay });
  renderBubbleNotifications(protocol);
  
  const protoNames = { whatsapp: 'WhatsApp', telegram: 'Telegram', signal: 'Signal' };
  showToast('New Chat Request', `${fromDisplay} wants to chat via ${protoNames[protocol]}`);
}

// ═══════════════════════════════════════════════════════════
//  CRYPTO ENGINE
// ═══════════════════════════════════════════════════════════
const Crypto = {
  async generateKeyPair() {
    return crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey', 'deriveBits']);
  },
  async exportPublicKey(kp) {
    return bufHex(await crypto.subtle.exportKey('raw', kp.publicKey));
  },
  async importPublicKey(hex) {
    const bytes = new Uint8Array(hex.match(/.{2}/g).map(b => parseInt(b, 16)));
    return crypto.subtle.importKey('raw', bytes.buffer, { name: 'ECDH', namedCurve: 'P-256' }, true, []);
  },
  async deriveSessionKey(priv, pub) {
    const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: pub }, priv, 256);
    const base = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: new TextEncoder().encode('E2EE') },
      base, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']
    );
  },
  async ratchet(chainKey) {
    const d = new Uint8Array(chainKey);
    const mh = await crypto.subtle.digest('SHA-256', new Uint8Array([...d, 0x01]));
    const nc = await crypto.subtle.digest('SHA-256', new Uint8Array([...d, 0x02]));
    const mk = await crypto.subtle.importKey('raw', mh, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    return { msgKey: mk, msgKeyHex: bufHex(mh), newChain: new Uint8Array(nc) };
  },
  async encrypt(key, text) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text));
    return { iv: bufHex(iv), ct: bufHex(ct) };
  },
  async decrypt(key, ivHex, ctHex) {
    const iv = new Uint8Array(ivHex.match(/.{2}/g).map(b => parseInt(b, 16)));
    const ct = new Uint8Array(ctHex.match(/.{2}/g).map(b => parseInt(b, 16)));
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct.buffer));
  },
  async exportKey(k) { return bufHex(await crypto.subtle.exportKey('raw', k)); }
};

async function doKeyExchange() {
  state.keyPair = await Crypto.generateKeyPair();
  const pub = await Crypto.exportPublicKey(state.keyPair);
  socket.emit('key-exchange', { sessionKey: state.chatSessionKey, publicKeyData: pub, protocol: state.currentProtocol });
  addKeyLog('My Public Key', hexTrunc(pub), 'ecc');
}

// ═══════════════════════════════════════════════════════════
//  CHAT UI
// ═══════════════════════════════════════════════════════════
function openChatUI() {
  const p = state.currentProtocol;
  const titles = { whatsapp: 'WhatsApp E2EE', telegram: 'Telegram MTProto', signal: 'Signal Protocol' };
  const icons = { whatsapp: 'chat', telegram: 'send', signal: 'security' };

  $('#chat-header').className = `sim-header ${p}`;
  $('#chat-app-icon').className = `app-icon-small ${p}`;
  $('#chat-app-icon .material-icons-round').textContent = icons[p];
  $('#send-btn').className = `send-btn ${p}`;
  $('#chat-partner-name').textContent = state.partnerDisplay;
  $('#chat-protocol-label').textContent = titles[p];
  $('#partner-dot').className = 'status-dot secure';
  $('#partner-online-label').textContent = 'online';

  // Clear
  $('#chat-messages').innerHTML = '';
  $('#crypto-live').innerHTML = '<p class="empty-state">Send a message to see encryption</p>';
  $('#key-log').innerHTML = '';
  $('#msg-history').innerHTML = '';

  const sysMsgs = {
    whatsapp: `E2EE with ${state.partnerDisplay} — keys rotate every message (Signal Protocol)`,
    telegram: `Secret Chat with ${state.partnerDisplay} — static key, no ratchet (MTProto 2.0)`,
    signal: `E2EE with ${state.partnerDisplay} — Double Ratchet, full forward secrecy`
  };
  addSysMsg(sysMsgs[p]);
  loadChatHistory();
  updateFeatures();
  navigateTo('chat-screen');
}

window.leaveChat = function() {
  state.chatSessionKey = null;
  state.sessionKey = null;
  state.chainKey = null;
  navigateTo('dashboard-screen');
};

window.sendMessage = async function() {
  const input = $('#chat-input');
  const text = input.value.trim();
  if (!text || !state.sessionKey) return;
  input.value = '';

  state.stats.sent++;
  const t0 = performance.now();
  let encKey = state.sessionKey, keyHex = '', ratcheted = false;

  try {
    if (state.currentProtocol !== 'telegram' && state.chainKey) {
      const r = await Crypto.ratchet(state.chainKey);
      encKey = r.msgKey; keyHex = r.msgKeyHex; state.chainKey = r.newChain;
      state.stats.keys++; ratcheted = true;
    } else {
      keyHex = await Crypto.exportKey(encKey);
    }

    const enc = await Crypto.encrypt(encKey, text);
    const dt = performance.now() - t0;
    state.stats.totalTime += dt;

    socket.emit('chat-message', {
      sessionKey: state.chatSessionKey,
      encryptedData: { iv: enc.iv, ct: enc.ct, keyHex },
      protocol: state.currentProtocol,
      msgIndex: state.stats.sent
    });

    addBubble(text, 'sent');
    saveChatHistory('sent', text, null);
    showCrypto('encrypt', text, keyHex, enc.iv, enc.ct, dt, ratcheted);
    addHistory('Sent', text, keyHex, enc.iv, dt, ratcheted);
    updateStats();
  } catch (e) {
    console.error('Encrypt error', e);
    addSysMsg('Encryption failed: ' + e.message, 'warning');
  }
};

async function receiveMsg(data, fromDisplay) {
  state.stats.recv++;
  const t0 = performance.now();
  let decKey = state.sessionKey, ratcheted = false;

  try {
    if (state.currentProtocol !== 'telegram' && state.chainKey) {
      const r = await Crypto.ratchet(state.chainKey);
      decKey = r.msgKey; state.chainKey = r.newChain; ratcheted = true;
    }
    const plain = await Crypto.decrypt(decKey, data.iv, data.ct);
    const dt = performance.now() - t0;
    addBubble(plain, 'received', fromDisplay);
    saveChatHistory('received', plain, fromDisplay);
    showCrypto('decrypt', plain, data.keyHex, data.iv, data.ct, dt, ratcheted);
    addHistory('Received', plain, data.keyHex, data.iv, dt, ratcheted);
    updateStats();
  } catch (e) {
    addBubble('[Decryption failed]', 'received', fromDisplay);
  }
}

// Enter to send, Esc to go back
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && document.activeElement === $('#chat-input')) sendMessage();
  if (e.key === 'Enter' && document.activeElement === $('#auth-password')) handleAuth();
  if (e.key === 'Escape' && document.querySelector('#chat-screen.active')) leaveChat();
});

// Typing indicator
let typingTimeout = null;
document.addEventListener('input', e => {
  if (e.target === $('#chat-input') && state.chatSessionKey) {
    socket.emit('typing', { sessionKey: state.chatSessionKey, isTyping: true });
    clearTimeout(typingTimeout);
    typingTimeout = setTimeout(() => socket.emit('typing', { sessionKey: state.chatSessionKey, isTyping: false }), 1500);
  }
});

// ─── UI Builders ─────────────────────────────────────────
function loadChatHistory() {
  const key = `chatHistory_${state.username}_${state.selectedUser}_${state.currentProtocol}`;
  const history = JSON.parse(localStorage.getItem(key) || '[]');
  history.forEach(m => {
    addBubble(m.text, m.dir, m.from, true);
  });
}

function saveChatHistory(dir, text, from) {
  const key = `chatHistory_${state.username}_${state.selectedUser}_${state.currentProtocol}`;
  const history = JSON.parse(localStorage.getItem(key) || '[]');
  history.push({ text, dir, from, time: new Date().getTime() });
  localStorage.setItem(key, JSON.stringify(history));
}

function addBubble(text, dir, from, skipAnim = false) {
  const c = $('#chat-messages');
  const b = document.createElement('div');
  b.className = `message-bubble ${dir} ${state.currentProtocol}`;
  if (!skipAnim) {
    b.style.opacity = '0'; b.style.transform = dir === 'sent' ? 'translateX(15px)' : 'translateX(-15px)';
  }
  b.innerHTML = `
    <div>${esc(text)}</div>
    <div class="message-meta">
      ${from ? `<span class="message-sender">${from}</span>` : ''}
      <span class="message-time">${timeNow()}</span>
      ${dir === 'sent' ? '<span class="message-status">✓✓</span>' : ''}
    </div>`;
  c.appendChild(b);
  if (!skipAnim) {
    requestAnimationFrame(() => { b.style.transition = 'all 0.3s ease'; b.style.opacity = '1'; b.style.transform = 'translateX(0)'; });
  }
  c.scrollTop = c.scrollHeight;
}

function addSysMsg(text, type = '') {
  const c = $('#chat-messages');
  const m = document.createElement('div');
  m.className = `system-message ${type}`;
  m.innerHTML = `<span class="material-icons-round">${type === 'warning' ? 'warning' : 'enhanced_encryption'}</span> ${text}`;
  c.appendChild(m); c.scrollTop = c.scrollHeight;
}

function esc(s) { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }

function showCrypto(mode, text, key, iv, ct, time, ratcheted) {
  $('#crypto-live').innerHTML = `
    <div class="crypto-step active">
      <div class="crypto-step-title">${mode === 'encrypt' ? '📤 Encrypted' : '📥 Decrypted'}</div>
      <div class="crypto-step-value">"${esc(text)}"</div>
    </div>
    <div class="crypto-arrow">↓</div>
    <div class="crypto-step">
      <div class="crypto-step-title">🔑 Key <span class="key-badge ${ratcheted ? 'ecc' : 'aes'}">${ratcheted ? 'RATCHETED' : 'STATIC'}</span></div>
      <div class="crypto-step-value key">${hexTrunc(key, 48)}</div>
    </div>
    <div class="crypto-arrow">↓</div>
    <div class="crypto-step">
      <div class="crypto-step-title">🎲 IV</div>
      <div class="crypto-step-value">${iv}</div>
    </div>
    <div class="crypto-arrow">↓</div>
    <div class="crypto-step">
      <div class="crypto-step-title">🔒 Ciphertext</div>
      <div class="crypto-step-value ciphertext">${hexTrunc(ct, 64)}</div>
    </div>
    <div class="crypto-step"><div class="crypto-step-title">⚡ Time</div><div class="crypto-step-value">${time.toFixed(2)}ms</div></div>`;
}

function addKeyLog(title, val, badge = 'ecc') {
  const c = $('#key-log');
  const e = document.createElement('div');
  e.className = 'crypto-step';
  e.innerHTML = `<div class="crypto-step-title">${title} <span class="key-badge ${badge}">${badge.toUpperCase()}</span></div><div class="crypto-step-value key">${val}</div><div style="font-size:0.7rem;color:var(--text-faint);margin-top:4px;">${timeNow()}</div>`;
  c.appendChild(e);
}

function addHistory(dir, text, key, iv, time, ratcheted) {
  const c = $('#msg-history');
  const e = document.createElement('div');
  e.className = 'crypto-step';
  e.innerHTML = `<div class="crypto-step-title">${dir} <span class="key-badge ${ratcheted ? 'ecc' : 'aes'}">${ratcheted ? 'RATCHET' : 'STATIC'}</span></div><div class="crypto-step-value">"${esc(text.substring(0, 40))}"</div><div style="font-size:0.72rem;color:var(--text-faint);margin-top:4px;">Key: ${hexTrunc(key, 20)} | ${time.toFixed(1)}ms</div>`;
  c.prepend(e);
}

function updateStats() {
  $('#s-sent').textContent = state.stats.sent;
  $('#s-recv').textContent = state.stats.recv;
  $('#s-keys').textContent = state.stats.keys;
  const total = state.stats.sent + state.stats.recv;
  $('#s-time').textContent = total > 0 ? (state.stats.totalTime / total).toFixed(1) + 'ms' : '0ms';
}

function updateFeatures() {
  const feats = {
    whatsapp: [
      { icon: 'vpn_key', t: 'ECDH Key Exchange', d: 'Elliptic Curve Diffie-Hellman for shared secret', c: 'info' },
      { icon: 'autorenew', t: 'Key Ratcheting', d: 'New key derived per message via SHA-256 KDF', c: 'info' },
      { icon: 'lock', t: 'AES-256-GCM', d: 'Authenticated encryption with integrity check', c: 'info' },
      { icon: 'warning', t: 'Closed Source Server', d: 'Meta\'s server code is proprietary', c: 'warning' }
    ],
    telegram: [
      { icon: 'vpn_key', t: 'DH Key Exchange', d: 'Classic Diffie-Hellman, E2EE only in Secret Chats', c: 'warning' },
      { icon: 'block', t: 'No Ratcheting', d: 'Same key for all messages — no forward secrecy', c: 'danger' },
      { icon: 'cloud_off', t: 'Server Stores Messages', d: 'Regular chats stored on Telegram servers', c: 'danger' },
      { icon: 'code', t: 'Custom Protocol', d: 'MTProto 2.0 not widely audited', c: 'warning' }
    ],
    signal: [
      { icon: 'vpn_key', t: 'X3DH Handshake', d: 'Extended Triple DH for offline key agreement', c: 'info' },
      { icon: 'autorenew', t: 'Double Ratchet', d: 'DH ratchet + KDF chain for maximum security', c: 'info' },
      { icon: 'shield', t: 'Full Forward Secrecy', d: 'Compromise one key reveals nothing else', c: 'info' },
      { icon: 'code', t: 'Fully Open Source', d: 'Client + server code audited independently', c: 'info' }
    ]
  };
  $('#proto-features').innerHTML = (feats[state.currentProtocol] || []).map(f => `
    <div class="limitation-card ${f.c}">
      <span class="material-icons-round">${f.icon}</span>
      <h4>${f.t}</h4><p>${f.d}</p>
    </div>`).join('');
}
