/* ============================================================
   E2EE Real-Time Chat Server
   Login/Register + Room-based E2EE messaging
   ============================================================ */
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// ─── In-memory stores & Persistence ────────────────────────
const DATA_FILE = path.join(__dirname, 'users.json');
let initialUsers = [];
if (fs.existsSync(DATA_FILE)) {
  try {
    const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    initialUsers = Object.entries(data);
  } catch (err) {
    console.error('Failed to load users.json', err);
  }
}

const users = new Map(initialUsers);       // username -> { password, displayName }
const onlineUsers = new Map(); // socketId -> { username, socketId }
const chatSessions = new Map(); // sessionKey -> { users, protocol, messages[] }

function saveUsers() {
  const obj = Object.fromEntries(users);
  fs.writeFileSync(DATA_FILE, JSON.stringify(obj, null, 2), 'utf8');
}

// ─── REST: Auth ──────────────────────────────────────────
app.post('/api/register', (req, res) => {
  const { username, password, displayName } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Username and password required' });
  if (users.has(username.toLowerCase())) return res.status(409).json({ error: 'Username already taken' });
  users.set(username.toLowerCase(), { password, displayName: displayName || username });
  saveUsers(); // Save to disk
  console.log(`[AUTH] Registered: ${username}`);
  res.json({ success: true, username: username.toLowerCase(), displayName: displayName || username });
});

app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Username and password required' });
  const user = users.get(username.toLowerCase());
  if (!user || user.password !== password) return res.status(401).json({ error: 'Invalid credentials' });
  console.log(`[AUTH] Login: ${username}`);
  res.json({ success: true, username: username.toLowerCase(), displayName: user.displayName });
});

// ─── Socket.io ───────────────────────────────────────────
io.on('connection', (socket) => {
  let currentUser = null;

  // User comes online after login
  socket.on('user-online', ({ username, displayName }) => {
    currentUser = { username, displayName, socketId: socket.id };
    onlineUsers.set(socket.id, currentUser);
    socket.join(`user-${username}`); // personal room
    broadcastOnlineUsers();
    console.log(`[+] Online: ${username} (${socket.id})`);
  });

  // Request to chat with another user
  socket.on('chat-request', ({ targetUser, protocol }) => {
    const target = findUserByName(targetUser);
    if (target) {
      const sessionKey = [currentUser.username, targetUser].sort().join(':') + ':' + protocol;
      if (!chatSessions.has(sessionKey)) {
        chatSessions.set(sessionKey, { users: [currentUser.username, targetUser], protocol, messages: [] });
      }
      // Notify target
      io.to(`user-${targetUser}`).emit('chat-request', {
        from: currentUser.username,
        fromDisplay: currentUser.displayName,
        protocol,
        sessionKey
      });
      // Confirm to sender
      socket.emit('chat-session', { sessionKey, partnerName: target.displayName, protocol });
    }
  });

  // Accept chat
  socket.on('chat-accept', ({ sessionKey, protocol }) => {
    const session = chatSessions.get(sessionKey);
    if (session) {
      const partner = session.users.find(u => u !== currentUser.username);
      socket.emit('chat-session', { sessionKey, partnerName: findUserByName(partner)?.displayName || partner, protocol });
      // Notify both that chat is ready
      session.users.forEach(u => {
        io.to(`user-${u}`).emit('chat-ready', { sessionKey, protocol });
      });
    }
  });

  // Decline chat
  socket.on('chat-decline', ({ sessionKey }) => {
    const session = chatSessions.get(sessionKey);
    if (session) {
      const partner = session.users.find(u => u !== currentUser.username);
      io.to(`user-${partner}`).emit('chat-declined', { sessionKey });
      chatSessions.delete(sessionKey);
    }
  });

  // Key exchange relay
  socket.on('key-exchange', ({ sessionKey, publicKeyData, protocol }) => {
    const session = chatSessions.get(sessionKey);
    if (session) {
      const partner = session.users.find(u => u !== currentUser.username);
      io.to(`user-${partner}`).emit('key-exchange', {
        publicKeyData, protocol, from: currentUser.username, sessionKey
      });
      console.log(`[CRYPTO] Key exchange (${protocol}): ${currentUser.username} → ${partner}`);
    }
  });

  // Message relay (encrypted — server cannot read)
  socket.on('chat-message', ({ sessionKey, encryptedData, protocol, msgIndex }) => {
    const session = chatSessions.get(sessionKey);
    if (session) {
      const partner = session.users.find(u => u !== currentUser.username);
      io.to(`user-${partner}`).emit('chat-message', {
        encryptedData, protocol, msgIndex,
        from: currentUser.username,
        fromDisplay: currentUser.displayName,
        sessionKey,
        timestamp: Date.now()
      });
      console.log(`[MSG] Relay #${msgIndex} (${protocol}): ${currentUser.username} → ${partner} [ENCRYPTED]`);
    }
  });

  // Typing indicator
  socket.on('typing', ({ sessionKey, isTyping }) => {
    const session = chatSessions.get(sessionKey);
    if (session) {
      const partner = session.users.find(u => u !== currentUser.username);
      io.to(`user-${partner}`).emit('typing', { isTyping, from: currentUser.username, sessionKey });
    }
  });

  // Disconnect
  socket.on('disconnect', () => {
    if (currentUser) {
      console.log(`[-] Offline: ${currentUser.username}`);
      onlineUsers.delete(socket.id);
      broadcastOnlineUsers();
      // Notify chat partners
      chatSessions.forEach((session, key) => {
        if (session.users.includes(currentUser.username)) {
          const partner = session.users.find(u => u !== currentUser.username);
          io.to(`user-${partner}`).emit('partner-offline', { username: currentUser.username, sessionKey: key });
        }
      });
    }
  });
});

function findUserByName(username) {
  for (const [, user] of onlineUsers) {
    if (user.username === username) return user;
  }
  return null;
}

function broadcastOnlineUsers() {
  const list = Array.from(onlineUsers.values()).map(u => ({
    username: u.username,
    displayName: u.displayName
  }));
  io.emit('online-users', list);
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  // Pre-create demo accounts
  users.set('alice', { password: 'alice123', displayName: 'Alice' });
  users.set('bob', { password: 'bob123', displayName: 'Bob' });
  console.log(`\n🔐 E2EE Chat Server running on http://localhost:${PORT}`);
  console.log(`   Demo accounts: alice/alice123, bob/bob123\n`);
});
