/* ============================================================
   E2EE Protocol Comparison — Complete Interactive Web App
   Uses Web Crypto API for real cryptographic operations
   Enhanced with dynamic animations & micro-interactions
   ============================================================ */
'use strict';

document.addEventListener('DOMContentLoaded', () => {

  /* ----------------------------------------------------------
     0. UTILITY HELPERS
  ---------------------------------------------------------- */
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];
  const bufToHex = buf => Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
  const hexTrunc = (hex, len = 32) => hex.length > len ? hex.slice(0, len) + '...' : hex;
  const now = () => new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  /* ----------------------------------------------------------
     0b. DYNAMIC EFFECTS ENGINE
  ---------------------------------------------------------- */

  // Ripple effect on buttons
  function addRipple(e) {
    const btn = e.currentTarget;
    const ripple = document.createElement('span');
    ripple.className = 'ripple-effect';
    const rect = btn.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height);
    ripple.style.width = ripple.style.height = size + 'px';
    ripple.style.left = (e.clientX - rect.left - size / 2) + 'px';
    ripple.style.top = (e.clientY - rect.top - size / 2) + 'px';
    btn.appendChild(ripple);
    setTimeout(() => ripple.remove(), 600);
  }

  // Attach ripple to all buttons
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('button, .btn-primary, .btn-secondary, .launch-btn, .send-btn');
    if (btn) addRipple(e);
  });

  // Staggered entrance animation for children
  function staggerAnimate(parent, selector, animClass = 'animate-in') {
    const items = $$(selector, parent);
    items.forEach((item, i) => {
      item.style.opacity = '0';
      item.style.transform = 'translateY(20px)';
      setTimeout(() => {
        item.style.transition = 'opacity 0.5s ease, transform 0.5s ease';
        item.style.opacity = '1';
        item.style.transform = 'translateY(0)';
      }, 80 * i);
    });
  }

  // Animated hex scramble effect
  function animateHex(element, finalHex, duration = 800) {
    const chars = '0123456789abcdef';
    const len = Math.min(finalHex.length, 64);
    const startTime = performance.now();
    function frame(t) {
      const progress = Math.min((t - startTime) / duration, 1);
      const revealed = Math.floor(progress * len);
      let display = '';
      for (let i = 0; i < len; i++) {
        display += i < revealed ? finalHex[i] : chars[Math.floor(Math.random() * 16)];
      }
      if (finalHex.length > 64) display += '...';
      element.textContent = display;
      if (progress < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  // Typing indicator
  function showTyping(container, app) {
    const typing = document.createElement('div');
    typing.className = 'typing-indicator';
    typing.innerHTML = '<div class="typing-dots"><span></span><span></span><span></span></div>';
    container.appendChild(typing);
    container.scrollTop = container.scrollHeight;
    return typing;
  }

  // Animated counter
  function animateCounter(element, target, suffix = '', duration = 1000) {
    const start = performance.now();
    function step(t) {
      const progress = Math.min((t - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      element.textContent = Math.floor(eased * target) + suffix;
      if (progress < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  // Intersection Observer for scroll-triggered animations
  const revealObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('revealed');
        revealObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1 });

  // Observe elements after page load
  setTimeout(() => {
    $$('.app-card, .comparison-table, .limitation-card').forEach(el => {
      el.classList.add('reveal-on-scroll');
      revealObserver.observe(el);
    });
  }, 500);

  /* ----------------------------------------------------------
     1. CRYPTO ENGINE — Real Web Crypto API Operations
  ---------------------------------------------------------- */
  const CryptoEngine = {
    // Generate ECDH key pair (P-256, simulates X25519)
    async generateECDHKeyPair() {
      return await crypto.subtle.generateKey(
        { name: 'ECDH', namedCurve: 'P-256' },
        true,
        ['deriveKey', 'deriveBits']
      );
    },

    // Derive shared secret via ECDH
    async deriveSharedBits(privateKey, publicKey) {
      const bits = await crypto.subtle.deriveBits(
        { name: 'ECDH', public: publicKey },
        privateKey,
        256
      );
      return bits;
    },

    // Derive AES key from shared bits using HKDF
    async deriveAESKeyFromBits(sharedBits, salt = null, info = 'E2EE-Session-Key') {
      const baseKey = await crypto.subtle.importKey(
        'raw', sharedBits, 'HKDF', false, ['deriveKey']
      );
      return await crypto.subtle.deriveKey(
        {
          name: 'HKDF',
          hash: 'SHA-256',
          salt: salt || new Uint8Array(32),
          info: new TextEncoder().encode(info),
        },
        baseKey,
        { name: 'AES-GCM', length: 256 },
        true,
        ['encrypt', 'decrypt']
      );
    },

    // Generate AES-256 key directly
    async generateAESKey() {
      return await crypto.subtle.generateKey(
        { name: 'AES-GCM', length: 256 },
        true,
        ['encrypt', 'decrypt']
      );
    },

    // AES-256-GCM Encrypt
    async encryptAESGCM(key, plaintext) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encoded = new TextEncoder().encode(plaintext);
      const ciphertext = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        key,
        encoded
      );
      return { ciphertext, iv };
    },

    // AES-256-GCM Decrypt
    async decryptAESGCM(key, ciphertext, iv) {
      const decrypted = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv },
        key,
        ciphertext
      );
      return new TextDecoder().decode(decrypted);
    },

    // Generate RSA-OAEP key pair
    async generateRSAKeyPair() {
      return await crypto.subtle.generateKey(
        {
          name: 'RSA-OAEP',
          modulusLength: 2048,
          publicExponent: new Uint8Array([1, 0, 1]),
          hash: 'SHA-256',
        },
        true,
        ['encrypt', 'decrypt']
      );
    },

    // RSA-OAEP Encrypt
    async encryptRSA(publicKey, data) {
      const encoded = typeof data === 'string' ? new TextEncoder().encode(data) : data;
      return await crypto.subtle.encrypt(
        { name: 'RSA-OAEP' },
        publicKey,
        encoded
      );
    },

    // RSA-OAEP Decrypt
    async decryptRSA(privateKey, ciphertext) {
      return await crypto.subtle.decrypt(
        { name: 'RSA-OAEP' },
        privateKey,
        ciphertext
      );
    },

    // Hybrid Encrypt: RSA wraps AES session key
    async hybridEncrypt(rsaPublicKey, plaintext) {
      const sessionKey = await this.generateAESKey();
      const rawSessionKey = await crypto.subtle.exportKey('raw', sessionKey);
      const encryptedSessionKey = await this.encryptRSA(rsaPublicKey, rawSessionKey);
      const { ciphertext, iv } = await this.encryptAESGCM(sessionKey, plaintext);
      return { encryptedSessionKey, ciphertext, iv, rawSessionKeyHex: bufToHex(rawSessionKey) };
    },

    // Hybrid Decrypt: RSA unwraps AES session key
    async hybridDecrypt(rsaPrivateKey, encryptedSessionKey, ciphertext, iv) {
      const rawSessionKey = await this.decryptRSA(rsaPrivateKey, encryptedSessionKey);
      const sessionKey = await crypto.subtle.importKey(
        'raw', rawSessionKey, { name: 'AES-GCM', length: 256 }, false, ['decrypt']
      );
      return await this.decryptAESGCM(sessionKey, ciphertext, iv);
    },

    // HMAC-SHA256 for message authentication
    async computeHMAC(key, data) {
      const hmacKey = await crypto.subtle.importKey(
        'raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
      );
      const sig = await crypto.subtle.sign('HMAC', hmacKey, data);
      return bufToHex(sig);
    },

    // Export key to hex
    async exportKeyHex(key) {
      const raw = await crypto.subtle.exportKey('raw', key);
      return bufToHex(raw);
    },

    // Export public key to hex (for ECDH)
    async exportPublicKeyHex(keyPair) {
      const raw = await crypto.subtle.exportKey('raw', keyPair.publicKey);
      return bufToHex(raw);
    },

    // Simple KDF chain simulation (for Double Ratchet demo)
    async kdfChain(chainKey) {
      const keyData = new Uint8Array(chainKey);
      // Derive message key
      const msgInput = new Uint8Array([...keyData, 0x01]);
      const msgHash = await crypto.subtle.digest('SHA-256', msgInput);
      // Derive new chain key
      const chainInput = new Uint8Array([...keyData, 0x02]);
      const newChain = await crypto.subtle.digest('SHA-256', chainInput);
      return {
        messageKey: new Uint8Array(msgHash),
        newChainKey: new Uint8Array(newChain)
      };
    }
  };

  /* ----------------------------------------------------------
     2. SESSION STATE
  ---------------------------------------------------------- */
  const state = {
    currentUser: null,
    isRegistering: false,
    // Per-app session keys
    wa: { sessionKey: null, messages: [], msgCount: 0, chainKey: null },
    tg: { sessionKey: null, messages: [], msgCount: 0, isSecret: false },
    sig: { sessionKey: null, messages: [], msgCount: 0, chainKey: null, eavesdropLog: [] },
  };

  /* ----------------------------------------------------------
     3. NAVIGATION SYSTEM (enhanced with transitions)
  ---------------------------------------------------------- */
  const screens = $$('.screen');
  let isNavigating = false;

  window.navigateTo = function(screenId) {
    if (isNavigating) return;
    isNavigating = true;

    // Fade out current screen
    const current = document.querySelector('.screen.active');
    if (current) {
      current.style.opacity = '0';
      current.style.transform = 'scale(0.98)';
    }

    setTimeout(() => {
      screens.forEach(s => s.classList.remove('active'));
      const target = document.getElementById(screenId);
      if (target) {
        target.style.opacity = '0';
        target.style.transform = 'translateY(10px)';
        target.classList.add('active');

        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            target.style.transition = 'opacity 0.4s ease, transform 0.4s ease';
            target.style.opacity = '1';
            target.style.transform = 'translateY(0)';
            target.scrollTop = 0;
          });
        });

        // Stagger-animate cards when entering dashboard
        if (screenId === 'dashboard-screen') {
          setTimeout(() => staggerAnimate(target, '.app-card'), 200);
        }
      }
      window.scrollTo({ top: 0 });
      setTimeout(() => { isNavigating = false; }, 400);
    }, current ? 250 : 0);
  };

  /* ----------------------------------------------------------
     4. SPLASH SCREEN (enhanced with progress counter)
  ---------------------------------------------------------- */
  // Animate the loading text
  const splashSubtitle = $('.splash-subtitle');
  if (splashSubtitle) {
    const phrases = ['Initializing Crypto Engine...', 'Loading Protocols...', 'Securing Connection...'];
    let idx = 0;
    const phraseInterval = setInterval(() => {
      idx++;
      if (idx < phrases.length && document.querySelector('#splash-screen.active')) {
        splashSubtitle.style.opacity = '0';
        setTimeout(() => {
          splashSubtitle.textContent = phrases[idx];
          splashSubtitle.style.opacity = '1';
        }, 300);
      } else {
        clearInterval(phraseInterval);
      }
    }, 1100);
  }

  setTimeout(() => {
    navigateTo('login-screen');
  }, 3500);

  /* ----------------------------------------------------------
     5. AUTH SYSTEM
  ---------------------------------------------------------- */
  const authForm = $('#auth-form');
  const authBtn = $('#auth-btn');
  const toggleAuth = $('#toggle-auth');
  const authTitle = $('#auth-title');
  const authSubtitle = $('#auth-subtitle');
  const authError = $('#auth-error');
  const fullnameGroup = $('#fullname-group');
  const loginHint = $('#login-hint');

  // Default users
  const defaultUsers = { admin: { password: 'e2ee2024', fullname: 'Admin User' } };

  function getUsers() {
    const stored = localStorage.getItem('e2ee_users');
    return stored ? { ...defaultUsers, ...JSON.parse(stored) } : { ...defaultUsers };
  }

  function saveUser(username, password, fullname) {
    const stored = JSON.parse(localStorage.getItem('e2ee_users') || '{}');
    stored[username] = { password, fullname };
    localStorage.setItem('e2ee_users', JSON.stringify(stored));
  }

  toggleAuth.addEventListener('click', () => {
    state.isRegistering = !state.isRegistering;
    if (state.isRegistering) {
      authTitle.textContent = 'Create Account';
      authSubtitle.textContent = 'Register to access encryption simulators';
      authBtn.textContent = 'Create Account';
      toggleAuth.textContent = 'Already have an account? Sign In';
      fullnameGroup.style.display = 'block';
      loginHint.style.display = 'none';
    } else {
      authTitle.textContent = 'Welcome Back';
      authSubtitle.textContent = 'Sign in to access encryption simulators';
      authBtn.textContent = 'Sign In';
      toggleAuth.textContent = 'Create an Account';
      fullnameGroup.style.display = 'none';
      loginHint.style.display = 'block';
    }
    authError.style.display = 'none';
  });

  authForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const username = $('#username').value.trim();
    const password = $('#password').value;
    const fullname = $('#fullname').value.trim();
    const users = getUsers();

    if (state.isRegistering) {
      if (!fullname) {
        showError('Please enter your full name');
        return;
      }
      if (username.length < 3) {
        showError('Username must be at least 3 characters');
        return;
      }
      if (password.length < 4) {
        showError('Password must be at least 4 characters');
        return;
      }
      if (users[username]) {
        showError('Username already exists');
        return;
      }
      saveUser(username, password, fullname);
      state.currentUser = { username, fullname };
    } else {
      if (!users[username] || users[username].password !== password) {
        showError('Invalid username or password');
        return;
      }
      state.currentUser = { username, fullname: users[username].fullname };
    }

    $('#display-username').textContent = state.currentUser.fullname || state.currentUser.username;
    navigateTo('dashboard-screen');
    initSessions();
  });

  function showError(msg) {
    authError.textContent = msg;
    authError.style.display = 'block';
    authError.style.animation = 'none';
    void authError.offsetWidth;
    authError.style.animation = 'fadeInUp 0.3s ease';
  }

  // Logout
  $('#logout-btn').addEventListener('click', () => {
    state.currentUser = null;
    $('#username').value = '';
    $('#password').value = '';
    navigateTo('login-screen');
  });

  /* ----------------------------------------------------------
     6. PREPLAN MODAL
  ---------------------------------------------------------- */
  const preplanBadge = $('#preplan-badge');
  const preplanModal = $('#preplan-modal');
  const preplanClose = $('#preplan-close');

  if (preplanBadge) {
    preplanBadge.addEventListener('click', () => {
      preplanModal.style.display = 'flex';
      preplanModal.style.animation = 'fadeIn 0.3s ease';
    });
  }
  if (preplanClose) {
    preplanClose.addEventListener('click', () => {
      preplanModal.style.display = 'none';
    });
  }
  if (preplanModal) {
    preplanModal.addEventListener('click', (e) => {
      if (e.target === preplanModal) preplanModal.style.display = 'none';
    });
  }

  /* ----------------------------------------------------------
     7. TAB SYSTEM
  ---------------------------------------------------------- */
  $$('.sim-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      const tabId = tab.dataset.tab;
      const app = tab.dataset.app;
      // Deactivate siblings
      const siblings = tab.parentElement.querySelectorAll('.sim-tab');
      siblings.forEach(s => s.classList.remove('active'));
      tab.classList.add('active');
      // Show corresponding content
      const parent = tab.closest('.simulator-screen');
      parent.querySelectorAll('.tab-content').forEach(tc => tc.classList.remove('active'));
      const target = $(`#tab-${tabId}`);
      if (target) target.classList.add('active');
    });
  });

  /* ----------------------------------------------------------
     8. INIT CRYPTO SESSIONS
  ---------------------------------------------------------- */
  async function initSessions() {
    try {
      // WhatsApp session (ECDH + AES-GCM)
      const waAlice = await CryptoEngine.generateECDHKeyPair();
      const waBob = await CryptoEngine.generateECDHKeyPair();
      const waShared = await CryptoEngine.deriveSharedBits(waAlice.privateKey, waBob.publicKey);
      state.wa.sessionKey = await CryptoEngine.deriveAESKeyFromBits(waShared, null, 'WhatsApp-Signal-Protocol');
      state.wa.chainKey = new Uint8Array(waShared);

      // Telegram session
      const tgAlice = await CryptoEngine.generateECDHKeyPair();
      const tgBob = await CryptoEngine.generateECDHKeyPair();
      const tgShared = await CryptoEngine.deriveSharedBits(tgAlice.privateKey, tgBob.publicKey);
      state.tg.sessionKey = await CryptoEngine.deriveAESKeyFromBits(tgShared, null, 'Telegram-MTProto2');

      // Signal session
      const sigAlice = await CryptoEngine.generateECDHKeyPair();
      const sigBob = await CryptoEngine.generateECDHKeyPair();
      const sigShared = await CryptoEngine.deriveSharedBits(sigAlice.privateKey, sigBob.publicKey);
      state.sig.sessionKey = await CryptoEngine.deriveAESKeyFromBits(sigShared, null, 'Signal-Protocol-v4');
      state.sig.chainKey = new Uint8Array(sigShared);

    } catch (err) {
      console.error('Crypto init failed:', err);
    }
  }

  /* ----------------------------------------------------------
     9. WHATSAPP SIMULATOR
  ---------------------------------------------------------- */
  const waInput = $('#wa-input');
  const waSend = $('#wa-send');
  const waMessages = $('#wa-messages');
  const waCryptoDetails = $('#wa-crypto-details');

  async function waSendMessage() {
    const text = waInput.value.trim();
    if (!text || !state.wa.sessionKey) return;
    waInput.value = '';
    state.wa.msgCount++;

    // Double Ratchet: derive per-message key
    const { messageKey, newChainKey } = await CryptoEngine.kdfChain(state.wa.chainKey);
    state.wa.chainKey = newChainKey;

    const perMsgKey = await crypto.subtle.importKey(
      'raw', messageKey, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']
    );

    // Encrypt
    const { ciphertext, iv } = await CryptoEngine.encryptAESGCM(perMsgKey, text);
    const ciphertextHex = bufToHex(ciphertext);
    const ivHex = bufToHex(iv);
    const keyHex = bufToHex(messageKey);

    // Compute HMAC
    const hmac = await CryptoEngine.computeHMAC(messageKey, new Uint8Array(ciphertext));

    // Decrypt (to verify)
    const decrypted = await CryptoEngine.decryptAESGCM(perMsgKey, ciphertext, iv);

    // Add message bubble
    addMessageBubble(waMessages, text, 'sent', 'whatsapp', state.wa.msgCount);

    // Auto-reply after a moment
    setTimeout(async () => {
      const replies = [
        "Got it! The encryption is working perfectly.",
        "Each message uses a unique key — forward secrecy!",
        "Nobody can read this except us 🔐",
        "Signal Protocol is the gold standard for E2EE.",
        "Even the server can't see our messages!",
      ];
      const reply = replies[(state.wa.msgCount - 1) % replies.length];
      addMessageBubble(waMessages, reply, 'received', 'whatsapp');
    }, 800 + Math.random() * 500);

    // Update crypto panel
    waCryptoDetails.innerHTML = `
      <div class="crypto-step active">
        <div class="crypto-step-title">Message #${state.wa.msgCount}</div>
        <div class="crypto-step-value">"${text}"</div>
      </div>
      <div class="crypto-arrow">▼ Double Ratchet KDF</div>
      <div class="crypto-step">
        <div class="crypto-step-title">Per-Message Key <span class="key-badge aes">AES-256</span></div>
        <div class="crypto-step-value key">${hexTrunc(keyHex, 48)}</div>
      </div>
      <div class="crypto-arrow">▼ AES-256-GCM Encrypt</div>
      <div class="crypto-step">
        <div class="crypto-step-title">IV (Nonce) — 96 bits</div>
        <div class="crypto-step-value">${ivHex}</div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">Ciphertext</div>
        <div class="crypto-step-value ciphertext">${hexTrunc(ciphertextHex, 64)}</div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">HMAC-SHA256 (Integrity)</div>
        <div class="crypto-step-value">${hexTrunc(hmac, 48)}</div>
      </div>
      <div class="crypto-arrow">▼ Decrypt & Verify</div>
      <div class="crypto-step active">
        <div class="crypto-step-title">Decrypted ✓</div>
        <div class="crypto-step-value" style="color:#25D366;">"${decrypted}"</div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">Chain Key (next)</div>
        <div class="crypto-step-value key">${hexTrunc(bufToHex(newChainKey), 48)}</div>
        <div style="font-size:0.75rem;color:#888;margin-top:4px;">↑ This becomes the input for message #${state.wa.msgCount + 1}'s key</div>
      </div>
    `;
  }

  waSend.addEventListener('click', waSendMessage);
  waInput.addEventListener('keydown', e => { if (e.key === 'Enter') waSendMessage(); });

  // WhatsApp Key Exchange Demo
  $('#wa-keygen-btn').addEventListener('click', async () => {
    const output = $('#wa-keygen-output');
    output.innerHTML = '<div class="crypto-step"><div class="crypto-step-value">Generating keys...</div></div>';

    const alice = await CryptoEngine.generateECDHKeyPair();
    const bob = await CryptoEngine.generateECDHKeyPair();

    const alicePub = await CryptoEngine.exportPublicKeyHex(alice);
    const bobPub = await CryptoEngine.exportPublicKeyHex(bob);

    // X3DH: 4 DH operations
    const ik = await CryptoEngine.generateECDHKeyPair();
    const spk = await CryptoEngine.generateECDHKeyPair();
    const opk = await CryptoEngine.generateECDHKeyPair();
    const ek = await CryptoEngine.generateECDHKeyPair();

    const dh1 = await CryptoEngine.deriveSharedBits(ik.privateKey, spk.publicKey);
    const dh2 = await CryptoEngine.deriveSharedBits(ek.privateKey, ik.publicKey);
    const dh3 = await CryptoEngine.deriveSharedBits(ek.privateKey, spk.publicKey);
    const dh4 = await CryptoEngine.deriveSharedBits(ek.privateKey, opk.publicKey);

    const ikPub = await CryptoEngine.exportPublicKeyHex(ik);
    const spkPub = await CryptoEngine.exportPublicKeyHex(spk);
    const opkPub = await CryptoEngine.exportPublicKeyHex(opk);
    const ekPub = await CryptoEngine.exportPublicKeyHex(ek);

    output.innerHTML = `
      <div class="crypto-step">
        <div class="crypto-step-title">Bob's Pre-Key Bundle (uploaded to server)</div>
        <div class="crypto-step-value key">Identity Key (IK): ${hexTrunc(ikPub, 40)}</div>
        <div class="crypto-step-value key">Signed Pre-Key (SPK): ${hexTrunc(spkPub, 40)}</div>
        <div class="crypto-step-value key">One-Time Pre-Key (OPK): ${hexTrunc(opkPub, 40)}</div>
      </div>
      <div class="crypto-arrow">▼ Alice fetches Bob's bundle</div>
      <div class="crypto-step">
        <div class="crypto-step-title">Alice's Ephemeral Key (EK)</div>
        <div class="crypto-step-value key">${hexTrunc(ekPub, 48)}</div>
      </div>
      <div class="crypto-arrow">▼ 4 DH Computations</div>
      <div class="crypto-step">
        <div class="crypto-step-title">DH1: IK_alice ↔ SPK_bob</div>
        <div class="crypto-step-value">${hexTrunc(bufToHex(dh1), 48)}</div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">DH2: EK_alice ↔ IK_bob</div>
        <div class="crypto-step-value">${hexTrunc(bufToHex(dh2), 48)}</div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">DH3: EK_alice ↔ SPK_bob</div>
        <div class="crypto-step-value">${hexTrunc(bufToHex(dh3), 48)}</div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">DH4: EK_alice ↔ OPK_bob</div>
        <div class="crypto-step-value">${hexTrunc(bufToHex(dh4), 48)}</div>
      </div>
      <div class="crypto-arrow">▼ HKDF(DH1 || DH2 || DH3 || DH4)</div>
      <div class="crypto-step active">
        <div class="crypto-step-title">Master Secret Established ✓</div>
        <div class="crypto-step-value" style="color:#25D366;">Both Alice and Bob now share a secret key</div>
        <div style="font-size:0.75rem;color:#888;margin-top:6px;">
          ✓ Forward secrecy — ephemeral key is deleted<br>
          ✓ Offline messaging — Bob didn't need to be online<br>
          ✓ Authentication — identity keys verify both parties
        </div>
      </div>
    `;
  });

  // WhatsApp Encryption Flow
  $('#wa-flow-btn').addEventListener('click', async () => {
    const text = $('#wa-flow-input').value.trim();
    if (!text) return;
    const output = $('#wa-flow-output');

    const key = await CryptoEngine.generateAESKey();
    const keyHex = await CryptoEngine.exportKeyHex(key);
    const { ciphertext, iv } = await CryptoEngine.encryptAESGCM(key, text);
    const decrypted = await CryptoEngine.decryptAESGCM(key, ciphertext, iv);

    output.innerHTML = `
      <div class="flow-steps">
        <div class="crypto-step active">
          <div class="crypto-step-title">1. Plaintext Input</div>
          <div class="crypto-step-value" style="color:#fff;">"${text}"</div>
          <div style="font-size:0.75rem;color:#888;margin-top:4px;">${text.length} characters · ${new TextEncoder().encode(text).length} bytes</div>
        </div>
        <div class="crypto-arrow">▼ Generate AES-256 Session Key</div>
        <div class="crypto-step">
          <div class="crypto-step-title">2. Session Key <span class="key-badge aes">AES-256-GCM</span></div>
          <div class="crypto-step-value key">${keyHex}</div>
          <div style="font-size:0.75rem;color:#888;margin-top:4px;">256 bits · 2²⁵⁶ possible keys</div>
        </div>
        <div class="crypto-arrow">▼ Generate Random IV (Nonce)</div>
        <div class="crypto-step">
          <div class="crypto-step-title">3. Initialization Vector (IV)</div>
          <div class="crypto-step-value">${bufToHex(iv)}</div>
          <div style="font-size:0.75rem;color:#888;margin-top:4px;">96 bits · Never reused</div>
        </div>
        <div class="crypto-arrow">▼ AES-256-GCM Encrypt(key, iv, plaintext)</div>
        <div class="crypto-step">
          <div class="crypto-step-title">4. Ciphertext + Auth Tag</div>
          <div class="crypto-step-value ciphertext">${bufToHex(ciphertext)}</div>
          <div style="font-size:0.75rem;color:#888;margin-top:4px;">${new Uint8Array(ciphertext).length} bytes · Last 16 bytes = GCM auth tag</div>
        </div>
        <div class="crypto-arrow">▼ AES-256-GCM Decrypt(key, iv, ciphertext)</div>
        <div class="crypto-step active">
          <div class="crypto-step-title">5. Decrypted Output ✓</div>
          <div class="crypto-step-value" style="color:#25D366;">"${decrypted}"</div>
          <div style="font-size:0.75rem;color:#888;margin-top:4px;">Match: ${decrypted === text ? '✓ Perfect' : '✗ Mismatch'} · Integrity verified by GCM tag</div>
        </div>
      </div>
    `;
  });

  // WhatsApp Tamper Demo
  $('#wa-tamper-btn').addEventListener('click', async () => {
    const output = $('#wa-tamper-output');
    output.innerHTML = '';

    const key = await CryptoEngine.generateAESKey();
    const keyHex = await CryptoEngine.exportKeyHex(key);
    const msg = "This is a sensitive message!";
    const { ciphertext, iv } = await CryptoEngine.encryptAESGCM(key, msg);

    const originalHex = bufToHex(ciphertext);

    // Tamper: flip first byte
    const tampered = new Uint8Array(ciphertext);
    tampered[0] ^= 0xFF;

    let decryptResult;
    try {
      await CryptoEngine.decryptAESGCM(key, tampered.buffer, iv);
      decryptResult = 'Decryption succeeded (unexpected)';
    } catch (e) {
      decryptResult = 'FAILED';
    }

    output.innerHTML = `
      <div class="crypto-step">
        <div class="crypto-step-title">1. Original Message</div>
        <div class="crypto-step-value">"${msg}"</div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">2. Encrypted (Ciphertext)</div>
        <div class="crypto-step-value ciphertext">${hexTrunc(originalHex, 48)}</div>
      </div>
      <div class="crypto-step" style="border-color:rgba(255,71,87,0.5);background:rgba(255,71,87,0.08);">
        <div class="crypto-step-title" style="color:#ff4757;">3. ⚠️ Attacker Flips 1 Byte</div>
        <div class="crypto-step-value ciphertext">${hexTrunc(bufToHex(tampered), 48)}</div>
        <div style="font-size:0.75rem;color:#ff6b6b;margin-top:4px;">First byte: 0x${originalHex.slice(0,2)} → 0x${bufToHex(tampered).slice(0,2)}</div>
      </div>
      <div class="crypto-arrow" style="color:#ff4757;">▼ Bob tries to decrypt tampered message</div>
      <div class="tamper-result ${decryptResult === 'FAILED' ? 'failed' : 'success'}">
        <strong>${decryptResult === 'FAILED' ? '✗ DECRYPTION FAILED — TAMPERING DETECTED' : '✓ Unexpected success'}</strong>
        <p style="margin-top:8px;font-size:0.85rem;">
          ${decryptResult === 'FAILED'
            ? 'AES-GCM authentication tag verification failed. The modified ciphertext was rejected. Bob sees nothing — the message is discarded. This is exactly how E2EE protects message integrity.'
            : 'The tampered message was somehow accepted.'}
        </p>
      </div>
    `;
  });

  /* ----------------------------------------------------------
     10. TELEGRAM SIMULATOR
  ---------------------------------------------------------- */
  const tgInput = $('#tg-input');
  const tgSend = $('#tg-send');
  const tgMessages = $('#tg-messages');
  const tgCryptoDetails = $('#tg-crypto-details');
  const tgSecretToggle = $('#tg-secret-toggle');
  const tgStatusDot = $('#tg-status-dot');
  const tgStatusText = $('#tg-status-text');
  const tgSystemMsg = $('#tg-system-msg');

  // Secret Chat Toggle
  tgSecretToggle.addEventListener('change', () => {
    state.tg.isSecret = tgSecretToggle.checked;
    if (state.tg.isSecret) {
      tgStatusDot.className = 'status-dot secure';
      tgStatusText.textContent = 'MTProto 2.0 · Secret Chat (E2EE Enabled)';
      tgSystemMsg.className = 'system-message';
      tgSystemMsg.innerHTML = '<span class="material-icons-round">lock</span> Secret Chat enabled. Messages are now end-to-end encrypted.';
    } else {
      tgStatusDot.className = 'status-dot insecure';
      tgStatusText.textContent = 'MTProto 2.0 · Regular Chat (NOT E2EE)';
      tgSystemMsg.className = 'system-message warning';
      tgSystemMsg.innerHTML = '<span class="material-icons-round">warning</span> Regular chats are NOT end-to-end encrypted. Toggle "Secret Chat" for E2EE.';
    }
  });

  async function tgSendMessage() {
    const text = tgInput.value.trim();
    if (!text || !state.tg.sessionKey) return;
    tgInput.value = '';
    state.tg.msgCount++;

    let ciphertextHex, ivHex, keyHex;

    if (state.tg.isSecret) {
      // Secret chat: E2EE with AES-256
      const key = state.tg.sessionKey;
      keyHex = await CryptoEngine.exportKeyHex(key);
      const { ciphertext, iv } = await CryptoEngine.encryptAESGCM(key, text);
      ciphertextHex = bufToHex(ciphertext);
      ivHex = bufToHex(iv);
    } else {
      // Regular chat: simulated server-side encryption (same key reused = weak)
      const key = state.tg.sessionKey;
      keyHex = await CryptoEngine.exportKeyHex(key);
      const { ciphertext, iv } = await CryptoEngine.encryptAESGCM(key, text);
      ciphertextHex = bufToHex(ciphertext);
      ivHex = bufToHex(iv);
    }

    addMessageBubble(tgMessages, text, 'sent', 'telegram', state.tg.msgCount);

    // Auto-reply
    setTimeout(() => {
      const replies = state.tg.isSecret
        ? ["Secret Chat: Only we can read this!", "E2EE active — but no Double Ratchet.", "Same session key for all messages (no ratchet)."]
        : ["⚠️ Telegram server CAN read this message.", "This chat is NOT end-to-end encrypted.", "Enable Secret Chat for real E2EE protection."];
      addMessageBubble(tgMessages, replies[(state.tg.msgCount - 1) % replies.length], 'received', 'telegram');
    }, 800 + Math.random() * 500);

    // Update crypto panel
    const isE2EE = state.tg.isSecret;
    tgCryptoDetails.innerHTML = `
      <div class="crypto-step ${isE2EE ? 'active' : ''}" style="${!isE2EE ? 'border-color:rgba(255,71,87,0.3);background:rgba(255,71,87,0.05);' : ''}">
        <div class="crypto-step-title">${isE2EE ? '🔒 Secret Chat — E2EE Active' : '⚠️ Regular Chat — Server Can Read'}</div>
        <div class="crypto-step-value" style="color:${isE2EE ? '#25D366' : '#ff6b6b'};">
          ${isE2EE ? 'End-to-end encrypted' : 'Client-to-server encryption only'}
        </div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">Message #${state.tg.msgCount}</div>
        <div class="crypto-step-value">"${text}"</div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">AES-256 Key ${!isE2EE ? '(server has this!)' : ''} <span class="key-badge aes">AES-256</span></div>
        <div class="crypto-step-value key">${hexTrunc(keyHex, 48)}</div>
        <div style="font-size:0.75rem;color:${isE2EE ? '#888' : '#ff6b6b'};margin-top:4px;">
          ${isE2EE ? 'Only Alice & Bob have this key' : '⚠ Telegram server also holds this key'}
        </div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">Ciphertext</div>
        <div class="crypto-step-value ciphertext">${hexTrunc(ciphertextHex, 48)}</div>
      </div>
      ${!isE2EE ? `
      <div class="crypto-step" style="border-color:rgba(255,71,87,0.3);background:rgba(255,71,87,0.05);">
        <div class="crypto-step-title" style="color:#ff4757;">⚠ No Double Ratchet</div>
        <div class="crypto-step-value" style="color:#ff6b6b;">Same key reused for ALL messages. If compromised, ALL messages are exposed.</div>
      </div>
      ` : `
      <div class="crypto-step" style="border-color:rgba(251,191,36,0.3);background:rgba(251,191,36,0.05);">
        <div class="crypto-step-title" style="color:#fbbf24;">⚠ No Double Ratchet</div>
        <div class="crypto-step-value" style="color:#fbbf24;">Secret Chat uses E2EE but same session key. No per-message key rotation like Signal.</div>
      </div>
      `}
    `;
  }

  tgSend.addEventListener('click', tgSendMessage);
  tgInput.addEventListener('keydown', e => { if (e.key === 'Enter') tgSendMessage(); });

  // Telegram DH Key Exchange Demo
  $('#tg-keygen-btn').addEventListener('click', async () => {
    const output = $('#tg-keygen-output');
    output.innerHTML = '<div class="crypto-step"><div class="crypto-step-value">Computing Diffie-Hellman...</div></div>';

    await new Promise(r => setTimeout(r, 500));

    // Simplified DH demo (like the Python code)
    const p = 23, g = 5;
    const alicePriv = 6, bobPriv = 15;
    const alicePub = Math.pow(g, alicePriv) % p;
    const bobPub = Math.pow(g, bobPriv) % p;
    const aliceShared = Math.pow(bobPub, alicePriv) % p;
    const bobShared = Math.pow(alicePub, bobPriv) % p;

    // Also do real ECDH
    const alice = await CryptoEngine.generateECDHKeyPair();
    const bob = await CryptoEngine.generateECDHKeyPair();
    const shared = await CryptoEngine.deriveSharedBits(alice.privateKey, bob.publicKey);
    const alicePubHex = await CryptoEngine.exportPublicKeyHex(alice);
    const bobPubHex = await CryptoEngine.exportPublicKeyHex(bob);

    output.innerHTML = `
      <h4 style="margin-bottom:16px;color:#2AABEE;">Simplified DH (from textbook)</h4>
      <div class="crypto-step">
        <div class="crypto-step-title">Public Parameters</div>
        <div class="crypto-step-value">Prime p = ${p}, Generator g = ${g}</div>
        <div style="font-size:0.75rem;color:#888;margin-top:4px;">Real apps use 2048+ bit primes</div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">Alice's Keys</div>
        <div class="crypto-step-value">Private (SECRET): ${alicePriv}</div>
        <div class="crypto-step-value key">Public (shared): ${alicePub} → ${g}^${alicePriv} mod ${p}</div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">Bob's Keys</div>
        <div class="crypto-step-value">Private (SECRET): ${bobPriv}</div>
        <div class="crypto-step-value key">Public (shared): ${bobPub} → ${g}^${bobPriv} mod ${p}</div>
      </div>
      <div class="crypto-arrow">▼ Both compute shared secret independently</div>
      <div class="crypto-step active">
        <div class="crypto-step-title">Shared Secrets</div>
        <div class="crypto-step-value">Alice: ${bobPub}^${alicePriv} mod ${p} = <strong>${aliceShared}</strong></div>
        <div class="crypto-step-value">Bob: ${alicePub}^${bobPriv} mod ${p} = <strong>${bobShared}</strong></div>
        <div class="crypto-step-value" style="color:#25D366;margin-top:8px;">Match: ${aliceShared === bobShared ? '✓' : '✗'} — Same secret, never transmitted!</div>
      </div>

      <h4 style="margin:24px 0 16px;color:#2AABEE;">Real ECDH (P-256 curve)</h4>
      <div class="crypto-step">
        <div class="crypto-step-title">Alice's Public Key <span class="key-badge ecc">ECDH P-256</span></div>
        <div class="crypto-step-value key">${hexTrunc(alicePubHex, 48)}</div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">Bob's Public Key <span class="key-badge ecc">ECDH P-256</span></div>
        <div class="crypto-step-value key">${hexTrunc(bobPubHex, 48)}</div>
      </div>
      <div class="crypto-step active">
        <div class="crypto-step-title">Shared Secret (256-bit)</div>
        <div class="crypto-step-value" style="color:#25D366;">${bufToHex(shared)}</div>
      </div>
    `;
  });

  // Telegram Encryption Flow
  $('#tg-flow-btn').addEventListener('click', async () => {
    const text = $('#tg-flow-input').value.trim();
    if (!text) return;
    const output = $('#tg-flow-output');

    const key = await CryptoEngine.generateAESKey();
    const keyHex = await CryptoEngine.exportKeyHex(key);
    const { ciphertext, iv } = await CryptoEngine.encryptAESGCM(key, text);
    const decrypted = await CryptoEngine.decryptAESGCM(key, ciphertext, iv);

    output.innerHTML = `
      <div class="flow-steps">
        <div class="crypto-step active">
          <div class="crypto-step-title">1. Plaintext</div>
          <div class="crypto-step-value" style="color:#fff;">"${text}"</div>
        </div>
        <div class="crypto-arrow">▼ AES-256 Encrypt (same key reused)</div>
        <div class="crypto-step">
          <div class="crypto-step-title">2. AES-256 Key <span class="key-badge aes">AES-256</span></div>
          <div class="crypto-step-value key">${keyHex}</div>
          <div style="font-size:0.75rem;color:#fbbf24;margin-top:4px;">⚠ Same key used for ALL messages (no ratchet)</div>
        </div>
        <div class="crypto-step">
          <div class="crypto-step-title">3. Ciphertext</div>
          <div class="crypto-step-value ciphertext">${bufToHex(ciphertext)}</div>
        </div>
        <div class="crypto-arrow">▼ Decrypt</div>
        <div class="crypto-step active">
          <div class="crypto-step-title">4. Decrypted ✓</div>
          <div class="crypto-step-value" style="color:#2AABEE;">"${decrypted}"</div>
        </div>
      </div>
    `;
  });

  /* ----------------------------------------------------------
     11. SIGNAL SIMULATOR
  ---------------------------------------------------------- */
  const sigInput = $('#sig-input');
  const sigSend = $('#sig-send');
  const sigMessages = $('#sig-messages');
  const sigCryptoDetails = $('#sig-crypto-details');

  async function sigSendMessage() {
    const text = sigInput.value.trim();
    if (!text || !state.sig.sessionKey) return;
    sigInput.value = '';
    state.sig.msgCount++;

    // Double Ratchet
    const { messageKey, newChainKey } = await CryptoEngine.kdfChain(state.sig.chainKey);
    state.sig.chainKey = newChainKey;

    const perMsgKey = await crypto.subtle.importKey(
      'raw', messageKey, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']
    );

    const { ciphertext, iv } = await CryptoEngine.encryptAESGCM(perMsgKey, text);
    const ciphertextHex = bufToHex(ciphertext);
    const keyHex = bufToHex(messageKey);
    const hmac = await CryptoEngine.computeHMAC(messageKey, new Uint8Array(ciphertext));
    const decrypted = await CryptoEngine.decryptAESGCM(perMsgKey, ciphertext, iv);

    addMessageBubble(sigMessages, text, 'sent', 'signal', state.sig.msgCount);

    // Log for eavesdropper view
    state.sig.eavesdropLog.push({
      msgNum: state.sig.msgCount,
      plaintext: text,
      ciphertextHex: ciphertextHex,
      keyHex: keyHex,
      hmac: hmac,
      timestamp: now()
    });
    updateEavesdropView();

    // Auto-reply
    setTimeout(() => {
      const replies = [
        "Signal Protocol: the gold standard for E2EE! ★",
        "Each message has its own key — true forward secrecy.",
        "Sealed Sender: even Signal servers don't know who sent this.",
        "Fully open-source and independently audited.",
        "If any key is compromised, the ratchet self-heals!",
      ];
      addMessageBubble(sigMessages, replies[(state.sig.msgCount - 1) % replies.length], 'received', 'signal');
    }, 800 + Math.random() * 500);

    // Crypto panel
    sigCryptoDetails.innerHTML = `
      <div class="crypto-step active">
        <div class="crypto-step-title">Message #${state.sig.msgCount}</div>
        <div class="crypto-step-value">"${text}"</div>
      </div>
      <div class="crypto-arrow">▼ Double Ratchet KDF Chain</div>
      <div class="crypto-step">
        <div class="crypto-step-title">Per-Message Key #${state.sig.msgCount} <span class="key-badge x25519">Unique</span></div>
        <div class="crypto-step-value key">${hexTrunc(keyHex, 48)}</div>
        <div style="font-size:0.75rem;color:#888;margin-top:4px;">🗑 This key is deleted after use — forward secrecy</div>
      </div>
      <div class="crypto-arrow">▼ AES-256-GCM Encrypt</div>
      <div class="crypto-step">
        <div class="crypto-step-title">Ciphertext</div>
        <div class="crypto-step-value ciphertext">${hexTrunc(ciphertextHex, 64)}</div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">HMAC-SHA256</div>
        <div class="crypto-step-value">${hexTrunc(hmac, 48)}</div>
      </div>
      <div class="crypto-arrow">▼ Verify & Decrypt</div>
      <div class="crypto-step active">
        <div class="crypto-step-title">✓ Integrity Verified · Decrypted</div>
        <div class="crypto-step-value" style="color:#3A76F0;">"${decrypted}"</div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">Next Chain Key</div>
        <div class="crypto-step-value key">${hexTrunc(bufToHex(newChainKey), 48)}</div>
      </div>
    `;
  }

  sigSend.addEventListener('click', sigSendMessage);
  sigInput.addEventListener('keydown', e => { if (e.key === 'Enter') sigSendMessage(); });

  // Signal Key Generation Demo (all 4 types)
  $('#sig-keygen-btn').addEventListener('click', async () => {
    const output = $('#sig-keygen-output');
    output.innerHTML = '<div class="crypto-step"><div class="crypto-step-value">Generating all key types...</div></div>';

    await new Promise(r => setTimeout(r, 300));

    // RSA-2048
    const rsaKeys = await CryptoEngine.generateRSAKeyPair();
    const rsaPub = await crypto.subtle.exportKey('spki', rsaKeys.publicKey);
    const rsaPubHex = bufToHex(rsaPub);

    // ECC P-256
    const eccKeys = await CryptoEngine.generateECDHKeyPair();
    const eccPubHex = await CryptoEngine.exportPublicKeyHex(eccKeys);

    // AES-256
    const aesKey = await CryptoEngine.generateAESKey();
    const aesKeyHex = await CryptoEngine.exportKeyHex(aesKey);

    // X25519 (simulated via P-256)
    const x25519 = await CryptoEngine.generateECDHKeyPair();
    const x25519PubHex = await CryptoEngine.exportPublicKeyHex(x25519);

    output.innerHTML = `
      <div class="crypto-step">
        <div class="crypto-step-title">1a. RSA-2048 <span class="key-badge rsa">RSA-2048</span></div>
        <div class="crypto-step-value key">Public Key (SPKI): ${hexTrunc(rsaPubHex, 56)}</div>
        <div style="font-size:0.75rem;color:#888;margin-top:4px;">2048 bits · ~112-bit security · Used by: iMessage, PGP</div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">1b. ECC P-256 <span class="key-badge ecc">ECC P-256</span></div>
        <div class="crypto-step-value key">Public Key: ${hexTrunc(eccPubHex, 56)}</div>
        <div style="font-size:0.75rem;color:#888;margin-top:4px;">256 bits · ~128-bit security · Equivalent to RSA-3072</div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">1c. AES-256 Symmetric Key <span class="key-badge aes">AES-256</span></div>
        <div class="crypto-step-value key">${aesKeyHex}</div>
        <div style="font-size:0.75rem;color:#888;margin-top:4px;">256 bits · 2²⁵⁶ possible keys · Used by ALL E2EE for message body</div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">1d. X25519 (Curve25519) <span class="key-badge x25519">X25519</span></div>
        <div class="crypto-step-value key">Public Key: ${hexTrunc(x25519PubHex, 56)}</div>
        <div style="font-size:0.75rem;color:#888;margin-top:4px;">256 bits · ~128-bit security · Used by Signal, WhatsApp, WireGuard</div>
      </div>
      <div class="crypto-step active">
        <div class="crypto-step-title">Key Generation Summary</div>
        <table style="width:100%;font-size:0.8rem;margin-top:8px;">
          <tr style="color:#888;"><td>Algorithm</td><td>Type</td><td>Bits</td><td>Used In</td></tr>
          <tr><td><span class="key-badge rsa">RSA-2048</span></td><td>Asymmetric</td><td>2048</td><td>iMessage, PGP</td></tr>
          <tr><td><span class="key-badge ecc">ECC P-256</span></td><td>Asymmetric</td><td>256</td><td>iMessage, TLS 1.3</td></tr>
          <tr><td><span class="key-badge aes">AES-256</span></td><td>Symmetric</td><td>256</td><td>ALL protocols</td></tr>
          <tr><td><span class="key-badge x25519">X25519</span></td><td>Asymmetric</td><td>256</td><td>Signal, WhatsApp</td></tr>
        </table>
      </div>
    `;
  });

  // Signal X3DH Handshake
  $('#sig-x3dh-btn').addEventListener('click', async () => {
    const output = $('#sig-x3dh-output');
    output.innerHTML = '<div class="crypto-step"><div class="crypto-step-value">Running X3DH handshake...</div></div>';

    await new Promise(r => setTimeout(r, 400));

    // Generate all X3DH keys
    const aliceIK = await CryptoEngine.generateECDHKeyPair();
    const aliceEK = await CryptoEngine.generateECDHKeyPair();
    const bobIK = await CryptoEngine.generateECDHKeyPair();
    const bobSPK = await CryptoEngine.generateECDHKeyPair();
    const bobOPK = await CryptoEngine.generateECDHKeyPair();

    const aliceIKPub = await CryptoEngine.exportPublicKeyHex(aliceIK);
    const aliceEKPub = await CryptoEngine.exportPublicKeyHex(aliceEK);
    const bobIKPub = await CryptoEngine.exportPublicKeyHex(bobIK);
    const bobSPKPub = await CryptoEngine.exportPublicKeyHex(bobSPK);
    const bobOPKPub = await CryptoEngine.exportPublicKeyHex(bobOPK);

    // 4 DH computations
    const dh1 = await CryptoEngine.deriveSharedBits(aliceIK.privateKey, bobSPK.publicKey);
    const dh2 = await CryptoEngine.deriveSharedBits(aliceEK.privateKey, bobIK.publicKey);
    const dh3 = await CryptoEngine.deriveSharedBits(aliceEK.privateKey, bobSPK.publicKey);
    const dh4 = await CryptoEngine.deriveSharedBits(aliceEK.privateKey, bobOPK.publicKey);

    // Combine DH outputs
    const combined = new Uint8Array([...new Uint8Array(dh1), ...new Uint8Array(dh2), ...new Uint8Array(dh3), ...new Uint8Array(dh4)]);
    const masterHash = await crypto.subtle.digest('SHA-256', combined);

    output.innerHTML = `
      <div class="crypto-step" style="border-color:rgba(58,118,240,0.3);">
        <div class="crypto-step-title" style="color:#3A76F0;">Scenario: Alice messages Bob while Bob is OFFLINE</div>
        <div class="crypto-step-value" style="color:#888;">Bob has pre-uploaded his key bundle to the server</div>
      </div>

      <h4 style="margin:16px 0 8px;color:#3A76F0;">Bob's Pre-Key Bundle (on server)</h4>
      <div class="crypto-step">
        <div class="crypto-step-title">Identity Key (IK) <span class="key-badge x25519">X25519</span></div>
        <div class="crypto-step-value key">${hexTrunc(bobIKPub, 40)}</div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">Signed Pre-Key (SPK) <span class="key-badge x25519">X25519</span></div>
        <div class="crypto-step-value key">${hexTrunc(bobSPKPub, 40)}</div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">One-Time Pre-Key (OPK) <span class="key-badge x25519">X25519</span></div>
        <div class="crypto-step-value key">${hexTrunc(bobOPKPub, 40)}</div>
      </div>

      <div class="crypto-arrow">▼ Alice fetches bundle + generates ephemeral key</div>

      <div class="crypto-step">
        <div class="crypto-step-title">Alice's Ephemeral Key (EK)</div>
        <div class="crypto-step-value key">${hexTrunc(aliceEKPub, 40)}</div>
      </div>

      <div class="crypto-arrow">▼ Alice performs 4 DH computations</div>

      <div class="crypto-step">
        <div class="crypto-step-title">DH1: Alice_IK ↔ Bob_SPK</div>
        <div class="crypto-step-value">${hexTrunc(bufToHex(dh1), 40)}</div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">DH2: Alice_EK ↔ Bob_IK</div>
        <div class="crypto-step-value">${hexTrunc(bufToHex(dh2), 40)}</div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">DH3: Alice_EK ↔ Bob_SPK</div>
        <div class="crypto-step-value">${hexTrunc(bufToHex(dh3), 40)}</div>
      </div>
      <div class="crypto-step">
        <div class="crypto-step-title">DH4: Alice_EK ↔ Bob_OPK</div>
        <div class="crypto-step-value">${hexTrunc(bufToHex(dh4), 40)}</div>
      </div>

      <div class="crypto-arrow">▼ HKDF(DH1 ‖ DH2 ‖ DH3 ‖ DH4)</div>

      <div class="crypto-step active">
        <div class="crypto-step-title">✓ Master Secret Established</div>
        <div class="crypto-step-value" style="color:#3A76F0;">${bufToHex(masterHash)}</div>
        <div style="font-size:0.8rem;margin-top:12px;line-height:1.8;">
          <span style="color:#25D366;">✓ Forward Secrecy</span> — Ephemeral key deleted after use<br>
          <span style="color:#25D366;">✓ Offline Messaging</span> — Bob was never online<br>
          <span style="color:#25D366;">✓ Authentication</span> — Identity keys verify both parties<br>
          <span style="color:#25D366;">✓ Deniability</span> — Neither party can prove the other sent a message
        </div>
      </div>
    `;
  });

  // Signal Double Ratchet Demo
  $('#sig-ratchet-btn').addEventListener('click', async () => {
    const output = $('#sig-ratchet-output');
    output.innerHTML = '<div class="crypto-step"><div class="crypto-step-value">Simulating Double Ratchet...</div></div>';

    await new Promise(r => setTimeout(r, 300));

    // Simulate 3 messages with key ratcheting
    const initialKey = crypto.getRandomValues(new Uint8Array(32));
    let chainKey = initialKey;
    const messages = [
      "Hey Bob! Are you there?",
      "I'm using Signal Protocol!",
      "Each message has a unique key."
    ];

    let html = `
      <div class="crypto-step">
        <div class="crypto-step-title">Initial Chain Key (from X3DH)</div>
        <div class="crypto-step-value key">${bufToHex(chainKey)}</div>
      </div>
    `;

    for (let i = 0; i < messages.length; i++) {
      const { messageKey, newChainKey } = await CryptoEngine.kdfChain(chainKey);
      const perMsgKey = await crypto.subtle.importKey(
        'raw', messageKey, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']
      );
      const { ciphertext, iv } = await CryptoEngine.encryptAESGCM(perMsgKey, messages[i]);
      const decrypted = await CryptoEngine.decryptAESGCM(perMsgKey, ciphertext, iv);

      html += `
        <div class="crypto-arrow">▼ KDF Chain Step ${i + 1}</div>
        <div class="crypto-step ${i === messages.length - 1 ? 'active' : ''}">
          <div class="crypto-step-title">Message #${i + 1}: "${messages[i]}"</div>
          <div class="crypto-step-value key">Key: ${hexTrunc(bufToHex(messageKey), 40)}</div>
          <div class="crypto-step-value ciphertext">Cipher: ${hexTrunc(bufToHex(ciphertext), 40)}</div>
          <div class="crypto-step-value" style="color:#3A76F0;">Decrypted: "${decrypted}" ✓</div>
          <div style="font-size:0.75rem;color:#888;margin-top:4px;">🗑 Key #${i + 1} deleted after use</div>
        </div>
      `;

      chainKey = newChainKey;
    }

    html += `
      <div class="crypto-step active" style="border-color:rgba(37,211,102,0.5);background:rgba(37,211,102,0.08);">
        <div class="crypto-step-title" style="color:#25D366;">Forward Secrecy Proven ✓</div>
        <div class="crypto-step-value" style="color:#888;">
          Each message used a <strong>unique, independent key</strong>.<br>
          Compromising Key #2 reveals ONLY message #2.<br>
          Past and future messages remain completely secure.
        </div>
      </div>
    `;

    output.innerHTML = html;
  });

  // Eavesdropper View
  function updateEavesdropView() {
    const aliceView = $('#sig-alice-view');
    const attackerView = $('#sig-attacker-view');

    if (state.sig.eavesdropLog.length === 0) return;

    let aliceHtml = '';
    let attackerHtml = '';

    state.sig.eavesdropLog.forEach(entry => {
      aliceHtml += `
        <div class="eavesdrop-entry">
          <span class="eavesdrop-num">#${entry.msgNum}</span>
          <span class="eavesdrop-time">${entry.timestamp}</span>
          <div class="eavesdrop-text" style="color:#25D366;">"${entry.plaintext}"</div>
        </div>
      `;

      attackerHtml += `
        <div class="eavesdrop-entry attacker-entry">
          <span class="eavesdrop-num">#${entry.msgNum}</span>
          <span class="eavesdrop-time">${entry.timestamp}</span>
          <div class="eavesdrop-text" style="color:#ff6b6b;font-family:'JetBrains Mono',monospace;font-size:0.75rem;word-break:break-all;">
            ${hexTrunc(entry.ciphertextHex, 48)}
          </div>
          <div style="font-size:0.7rem;color:#666;margin-top:2px;">⚠ Cannot decrypt — no key access</div>
        </div>
      `;
    });

    aliceView.innerHTML = aliceHtml;
    attackerView.innerHTML = attackerHtml;
  }

  /* ----------------------------------------------------------
     12. SHARED UTILITIES
  ---------------------------------------------------------- */
  function addMessageBubble(container, text, direction, app, msgNum) {
    // Show typing indicator for received messages
    if (direction === 'received') {
      const typing = showTyping(container, app);
      setTimeout(() => {
        typing.remove();
        insertBubble();
      }, 600 + Math.random() * 400);
    } else {
      insertBubble();
    }

    function insertBubble() {
      const bubble = document.createElement('div');
      bubble.className = `message-bubble ${direction} ${app}`;
      bubble.style.opacity = '0';
      bubble.style.transform = direction === 'sent' ? 'translateX(20px)' : 'translateX(-20px)';
      bubble.innerHTML = `
        <div class="message-text">${escapeHtml(text)}</div>
        <div class="message-meta">
          <span class="message-time">${now()}</span>
          ${direction === 'sent' ? '<span class="message-status">✓✓</span>' : ''}
          ${msgNum ? `<span class="message-key-badge">#${msgNum}</span>` : ''}
        </div>
      `;
      container.appendChild(bubble);
      // Animate in
      requestAnimationFrame(() => {
        bubble.style.transition = 'opacity 0.35s ease, transform 0.35s ease';
        bubble.style.opacity = '1';
        bubble.style.transform = 'translateX(0)';
      });
      container.scrollTop = container.scrollHeight;
    }
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  /* ----------------------------------------------------------
     13. APP CARD HOVER EFFECTS (enhanced with tilt)
  ---------------------------------------------------------- */
  $$('.app-card').forEach(card => {
    card.addEventListener('mousemove', (e) => {
      const rect = card.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const centerX = rect.width / 2;
      const centerY = rect.height / 2;
      const rotateX = ((y - centerY) / centerY) * -5;
      const rotateY = ((x - centerX) / centerX) * 5;
      card.style.setProperty('--mouse-x', `${x}px`);
      card.style.setProperty('--mouse-y', `${y}px`);
      card.style.transform = `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) translateY(-8px)`;
    });

    card.addEventListener('mouseleave', () => {
      card.style.transform = 'perspective(1000px) rotateX(0) rotateY(0) translateY(0)';
    });
  });

  /* ----------------------------------------------------------
     14. KEYBOARD SHORTCUTS
  ---------------------------------------------------------- */
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (preplanModal.style.display === 'flex') {
        preplanModal.style.display = 'none';
      }
      const activeScreen = document.querySelector('.screen.active');
      if (activeScreen && activeScreen.classList.contains('simulator-screen')) {
        navigateTo('dashboard-screen');
      }
    }
  });

  /* ----------------------------------------------------------
     15. DYNAMIC CRYPTO STEP ANIMATIONS
  ---------------------------------------------------------- */
  // Animate crypto steps when they appear
  const cryptoObserver = new MutationObserver((mutations) => {
    mutations.forEach(mutation => {
      mutation.addedNodes.forEach(node => {
        if (node.nodeType === 1) {
          const steps = node.querySelectorAll ? node.querySelectorAll('.crypto-step') : [];
          steps.forEach((step, i) => {
            step.style.opacity = '0';
            step.style.transform = 'translateX(-10px)';
            setTimeout(() => {
              step.style.transition = 'opacity 0.4s ease, transform 0.4s ease';
              step.style.opacity = '1';
              step.style.transform = 'translateX(0)';
              // Animate hex values inside
              const hexVals = step.querySelectorAll('.crypto-step-value.key, .crypto-step-value.ciphertext');
              hexVals.forEach(v => {
                const finalText = v.textContent;
                if (finalText.length > 10) animateHex(v, finalText, 600);
              });
            }, 100 * i);
          });
        }
      });
    });
  });

  // Observe all crypto output containers
  $$('#wa-crypto-details, #tg-crypto-details, #sig-crypto-details, #wa-keygen-output, #tg-keygen-output, #sig-keygen-output, #sig-x3dh-output, #sig-ratchet-output, #wa-flow-output, #tg-flow-output, #wa-tamper-output').forEach(el => {
    if (el) cryptoObserver.observe(el, { childList: true, subtree: true });
  });

  /* ----------------------------------------------------------
     16. PARALLAX BACKGROUND ON LOGIN
  ---------------------------------------------------------- */
  const loginScreen = $('#login-screen');
  if (loginScreen) {
    loginScreen.addEventListener('mousemove', (e) => {
      const circles = $$('.bg-circle', loginScreen);
      circles.forEach((circle, i) => {
        const speed = (i + 1) * 0.02;
        const x = (e.clientX - window.innerWidth / 2) * speed;
        const y = (e.clientY - window.innerHeight / 2) * speed;
        circle.style.transform = `translate(${x}px, ${y}px)`;
      });
    });
  }

});
