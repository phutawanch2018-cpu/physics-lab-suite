/* =========================================================================
 * gemini-assistant.js - Gemini App Features for Physics Lab Suite
 * - Context-aware AI (reads active Simulator / Lab Analyzer state)
 * - Multimodal image upload (camera / photo of lab sheet or circuit)
 * - Voice input (Web Speech API, th-TH / en-US)
 * - Server /api/gemini proxy + client-side API key fallback + offline helper
 * ========================================================================= */

(function () {
  const GEM_KEY_STORAGE = 'physics_lab_gemini_prefs_v1';
  const $ = (id) => document.getElementById(id);

  const gemState = {
    open: false,
    apiKey: '',
    model: 'gemini-3.5-flash-lite',
    serverKeyConfigured: false,
    includeContext: true,
    busy: false,
    attachedImage: null, // { mimeType, data, dataUrl, name }
    history: [],
    latestContext: null,
    recognition: null,
    isRecording: false,
  };

  function loadGemPrefs() {
    try {
      const saved = JSON.parse(localStorage.getItem(GEM_KEY_STORAGE) || '{}');
      if (saved.apiKey) gemState.apiKey = saved.apiKey;
      if (saved.model && !/^gemini-2\./.test(saved.model)) gemState.model = saved.model;
    } catch {}
  }

  function saveGemPrefs() {
    try {
      localStorage.setItem(GEM_KEY_STORAGE, JSON.stringify({
        apiKey: gemState.apiKey,
        model: gemState.model,
      }));
    } catch {}
  }

  function getLang() {
    return document.documentElement.getAttribute('lang') === 'en' ? 'en' : 'th';
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function renderMarkdownLite(md) {
    let html = escapeHtml(md);
    // Code blocks
    html = html.replace(/```([\s\S]*?)```/g, (_, code) => `<pre><code>${code.trim()}</code></pre>`);
    // Inline code
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
    // Bold
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    // Line breaks
    html = html.replace(/\n/g, '<br>');
    return html;
  }

  function requestActiveWorkspaceContext() {
    return new Promise((resolve) => {
      const activePane = document.querySelector('.hub-pane.active');
      const frame = activePane?.querySelector('iframe');
      if (!frame || !frame.contentWindow) {
        resolve({ workspace: 'home' });
        return;
      }

      const timer = setTimeout(() => {
        window.removeEventListener('message', onMsg);
        resolve(gemState.latestContext || { workspace: activePane.id });
      }, 350);

      function onMsg(e) {
        if (e.origin !== window.location.origin) return;
        if (e.data && e.data.type === 'gemini-context') {
          clearTimeout(timer);
          window.removeEventListener('message', onMsg);
          gemState.latestContext = e.data;
          resolve(e.data);
        }
      }

      window.addEventListener('message', onMsg);
      frame.contentWindow.postMessage({ type: 'request-gemini-context' }, window.location.origin);
    });
  }

  function buildOfflinePhysicsReply(prompt, ctx) {
    const lang = getLang();
    const parts = [];
    if (lang === 'th') {
      parts.push('**โหมดผู้ช่วยออฟไลน์ (ยังไม่ได้ตั้งค่า Gemini API Key)**');
      if (ctx?.source === 'simulator' && ctx.context) {
        const c = ctx.context;
        parts.push(`- โหมดจำลองปัจจุบัน: **${c.mode}**`);
        if (c.kpis?.length) {
          parts.push('- ค่า KPI: ' + c.kpis.map((k) => `${k.label}: ${k.value}`).join(' | '));
        }
      } else if (ctx?.source === 'analyzer' && ctx.context) {
        const c = ctx.context;
        parts.push(`- ชุดข้อมูล: **${c.title}** (${c.pointCount} จุด)`);
        if (c.bestModel) parts.push(`- โมเดลที่เหมาะสมที่สุด: **${c.bestModel}**`);
        if (c.linear) parts.push(`- Linear Fit: slope = ${Number(c.linear.slope).toPrecision(5)}, R² = ${Number(c.linear.r2).toFixed(5)}`);
      }
      parts.push('\nหากต้องการให้ **Gemini AI** วิเคราะห์สมการ อธิบายทฤษฎี หรืออ่านรูปโจทย์/ตารางแล็บจริง ให้กดปุ่ม **⚙️** ด้านบนแล้วใส่ **Gemini API Key** (รับฟรีได้ที่ Google AI Studio)');
    } else {
      parts.push('**Offline Helper (No Gemini API Key configured yet)**');
      if (ctx?.source === 'simulator' && ctx.context) {
        parts.push(`- Active Simulation: **${ctx.context.mode}**`);
      } else if (ctx?.source === 'analyzer' && ctx.context) {
        parts.push(`- Active Dataset: **${ctx.context.title}** (${ctx.context.pointCount} points)`);
      }
      parts.push('\nTap **⚙️** above to enter your **Gemini API Key** (free from Google AI Studio) to enable full multimodal Gemini AI analysis.');
    }
    return parts.join('\n');
  }

  function appendMessage(role, text, imgDataUrl = null) {
    const box = $('gemMessages');
    const div = document.createElement('div');
    div.className = `gem-msg ${role}`;
    if (imgDataUrl) {
      const img = document.createElement('img');
      img.src = imgDataUrl;
      img.className = 'gem-msg-img';
      div.appendChild(img);
    }
    const body = document.createElement('div');
    body.innerHTML = renderMarkdownLite(text);
    div.appendChild(body);

    if (role === 'model') {
      const actions = document.createElement('div');
      actions.className = 'gem-msg-actions';
      const copyBtn = document.createElement('button');
      copyBtn.className = 'gem-mini-btn';
      copyBtn.textContent = getLang() === 'th' ? '📋 คัดลอก' : '📋 Copy';
      copyBtn.addEventListener('click', async () => {
        await navigator.clipboard.writeText(text);
        copyBtn.textContent = '✓ Copied';
        setTimeout(() => { copyBtn.textContent = getLang() === 'th' ? '📋 คัดลอก' : '📋 Copy'; }, 1500);
      });
      actions.appendChild(copyBtn);
      div.appendChild(actions);
    }

    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
    return div;
  }

  async function sendToGemini(userText) {
    const text = userText.trim();
    if ((!text && !gemState.attachedImage) || gemState.busy) return;

    gemState.busy = true;
    $('gemSendBtn').disabled = true;

    const img = gemState.attachedImage;
    appendMessage('user', text || (getLang() === 'th' ? '(ส่งรูปภาพ)' : '(Image attached)'), img?.dataUrl || null);
    $('gemInput').value = '';
    clearAttachment();

    const ctx = gemState.includeContext ? await requestActiveWorkspaceContext() : null;
    updateContextBadge(ctx);

    const hasKey = Boolean(gemState.apiKey || gemState.serverKeyConfigured);
    if (!hasKey) {
      appendMessage('model', buildOfflinePhysicsReply(text, ctx));
      gemState.busy = false;
      $('gemSendBtn').disabled = false;
      return;
    }

    const thinkingEl = appendMessage('model', getLang() === 'th' ? '✨ กำลังคิดและวิเคราะห์ข้อมูลแล็บ...' : '✨ Thinking & analyzing lab context...');

    try {
      const userParts = [];
      let fullPrompt = text || 'Analyze this physics lab image.';
      if (ctx && ctx.context) {
        fullPrompt += `\n\n[Live Workspace Context (${ctx.source})]:\n${JSON.stringify(ctx.context, null, 2)}`;
      }
      userParts.push({ text: fullPrompt });
      if (img) {
        userParts.push({
          inlineData: {
            mimeType: img.mimeType,
            data: img.data,
          },
        });
      }

      gemState.history.push({ role: 'user', parts: userParts });
      // Keep last 12 turns to stay fast on mobile
      if (gemState.history.length > 12) gemState.history = gemState.history.slice(-12);

      const sysText = getLang() === 'th'
        ? 'คุณคือผู้ช่วยห้องปฏิบัติการฟิสิกส์ (Gemini Physics Lab Assistant) ตอบเป็นภาษาไทยที่เข้าใจง่าย กระชับ มีสมการและหน่วยชัดเจน สามารถวิเคราะห์ผลจำลอง RK4, กราฟ Curve Fitting, แคลคูลัส, วงจรไฟฟ้า AC/DC และรูปภาพผลแล็บได้'
        : 'You are the Gemini Physics Lab Assistant. Give clear, concise, accurate physics & engineering explanations with units and equations for RK4 simulations, curve fitting, calculus, AC/DC circuits, and lab images.';

      const requestBody = {
        systemInstruction: { parts: [{ text: sysText }] },
        contents: gemState.history,
      };

      let resp = null;
      let data = null;

      // Try local Node.js proxy first (when running via server.js)
      try {
        const proxyRes = await fetch('/api/gemini', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            apiKey: gemState.apiKey || undefined,
            model: gemState.model,
            ...requestBody,
          }),
        });
        if (proxyRes.status !== 404 && proxyRes.status !== 405) {
          resp = proxyRes;
          data = await proxyRes.json();
        }
      } catch {}

      // Fallback: Direct browser call to Google Gemini API (for GitHub Pages / static hosting)
      if (!resp) {
        if (!gemState.apiKey) {
          throw new Error('Please enter your Gemini API Key in ⚙️ settings.');
        }
        const safeModel = String(gemState.model || 'gemini-3.5-flash-lite').replace(/[^a-zA-Z0-9._-]/g, '');
        resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${safeModel}:generateContent?key=${encodeURIComponent(gemState.apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestBody),
          }
        );
        data = await resp.json();
      }

      if (!resp.ok || data?.error) {
        const errMsg = data?.error?.message || data?.message || `HTTP ${resp.status}`;
        throw new Error(errMsg);
      }

      const reply = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('\n') || '(No response)';
      gemState.history.push({ role: 'model', parts: [{ text: reply }] });
      thinkingEl.remove();
      appendMessage('model', reply);
    } catch (err) {
      thinkingEl.remove();
      appendMessage('model', `⚠️ **Error:** ${err.message}`);
    } finally {
      gemState.busy = false;
      $('gemSendBtn').disabled = false;
    }
  }

  function clearAttachment() {
    gemState.attachedImage = null;
    $('gemAttachPreview').classList.remove('show');
    $('gemFileInput').value = '';
  }

  function updateContextBadge(ctx) {
    const el = $('gemCtxLabel');
    if (!el) return;
    if (!gemState.includeContext) {
      el.textContent = getLang() === 'th' ? 'Context: ปิดอยู่' : 'Context: Off';
      return;
    }
    if (ctx?.source === 'simulator') {
      el.textContent = `Simulator: ${ctx.context?.mode || 'active'}`;
    } else if (ctx?.source === 'analyzer') {
      el.textContent = `Analyzer: ${ctx.context?.pointCount || 0} pts`;
    } else {
      el.textContent = getLang() === 'th' ? 'พร้อมอ่านข้อมูลหน้าจอ' : 'Live context ready';
    }
  }

  function openGeminiDrawer() {
    gemState.open = true;
    $('gemBackdrop').classList.add('open');
    $('gemDrawer').classList.add('open');
    requestActiveWorkspaceContext().then(updateContextBadge);
  }

  function closeGeminiDrawer() {
    gemState.open = false;
    $('gemBackdrop').classList.remove('open');
    $('gemDrawer').classList.remove('open');
  }

  function toggleVoiceInput() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      alert(getLang() === 'th' ? 'เบราว์เซอร์นี้ไม่รองรับการสั่งงานด้วยเสียง' : 'Speech recognition is not supported in this browser.');
      return;
    }
    if (gemState.isRecording && gemState.recognition) {
      gemState.recognition.stop();
      return;
    }
    const rec = new SpeechRec();
    rec.lang = getLang() === 'th' ? 'th-TH' : 'en-US';
    rec.interimResults = false;
    gemState.recognition = rec;
    gemState.isRecording = true;
    $('gemVoiceBtn').classList.add('recording');

    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        const inp = $('gemInput');
        inp.value = (inp.value ? inp.value + ' ' : '') + transcript;
      }
    };
    rec.onend = () => {
      gemState.isRecording = false;
      $('gemVoiceBtn').classList.remove('recording');
    };
    rec.onerror = () => {
      gemState.isRecording = false;
      $('gemVoiceBtn').classList.remove('recording');
    };
    rec.start();
  }

  async function openLanModal() {
    $('lanModalWrap').classList.add('open');
    const list = $('lanUrlList');
    list.innerHTML = '<div style="font-size:13px;color:var(--text-subtle)">Loading network interfaces...</div>';
    try {
      const res = await fetch('/api/network-info');
      const info = await res.json();
      gemState.serverKeyConfigured = Boolean(info.geminiKeyConfigured);
      if (info.lanUrls && info.lanUrls.length > 0) {
        list.innerHTML = info.lanUrls.map((item) => `
          <div class="lan-url-item">
            <div>
              <div class="lan-url-text">${escapeHtml(item.url)}</div>
              <div style="font-size:11px;color:var(--text-subtle)">${escapeHtml(item.iface)}</div>
            </div>
            <button class="gem-mini-btn" data-copy="${escapeHtml(item.url)}">📋 Copy</button>
          </div>
        `).join('');
        list.querySelectorAll('[data-copy]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            await navigator.clipboard.writeText(btn.getAttribute('data-copy'));
            btn.textContent = '✓ Copied';
            setTimeout(() => { btn.textContent = '📋 Copy'; }, 1500);
          });
        });
      } else {
        list.innerHTML = `<div class="lan-url-item"><div class="lan-url-text">${escapeHtml(window.location.origin)}</div></div>`;
      }
    } catch {
      list.innerHTML = `<div class="lan-url-item"><div class="lan-url-text">${escapeHtml(window.location.origin)}</div></div>`;
    }
  }

  function initGeminiAndLanUi() {
    loadGemPrefs();

    // Check server Gemini key status quietly on boot
    fetch('/api/network-info')
      .then((r) => r.json())
      .then((info) => { gemState.serverKeyConfigured = Boolean(info.geminiKeyConfigured); })
      .catch(() => {});

    $('gemApiKeyInput').value = gemState.apiKey;
    $('gemModelSelect').value = gemState.model;

    $('btnOpenGemini')?.addEventListener('click', openGeminiDrawer);
    $('mnavGemini')?.addEventListener('click', openGeminiDrawer);
    $('gemCloseBtn')?.addEventListener('click', closeGeminiDrawer);
    $('gemBackdrop')?.addEventListener('click', closeGeminiDrawer);

    $('gemSettingsBtn')?.addEventListener('click', () => {
      $('gemSettingsPanel').classList.toggle('open');
    });

    $('gemSaveSettingsBtn')?.addEventListener('click', () => {
      gemState.apiKey = $('gemApiKeyInput').value.trim();
      gemState.model = $('gemModelSelect').value;
      saveGemPrefs();
      $('gemSettingsPanel').classList.remove('open');
      appendMessage('model', getLang() === 'th' ? '✓ บันทึกการตั้งค่า Gemini แล้ว' : '✓ Saved Gemini settings');
    });

    $('gemCtxToggle')?.addEventListener('change', (e) => {
      gemState.includeContext = e.target.checked;
      updateContextBadge(gemState.latestContext);
    });

    $('gemSendBtn')?.addEventListener('click', () => sendToGemini($('gemInput').value));
    $('gemInput')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendToGemini($('gemInput').value);
      }
    });

    document.querySelectorAll('.gem-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        sendToGemini(chip.getAttribute('data-prompt') || chip.textContent);
      });
    });

    $('gemImgBtn')?.addEventListener('click', () => $('gemFileInput').click());
    $('gemFileInput')?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        const base64 = dataUrl.split(',')[1] || '';
        gemState.attachedImage = {
          mimeType: file.type || 'image/jpeg',
          data: base64,
          dataUrl,
          name: file.name,
        };
        $('gemAttachImg').src = dataUrl;
        $('gemAttachName').textContent = file.name;
        $('gemAttachPreview').classList.add('show');
      };
      reader.readAsDataURL(file);
    });
    $('gemRemoveAttach')?.addEventListener('click', clearAttachment);
    $('gemVoiceBtn')?.addEventListener('click', toggleVoiceInput);

    // LAN Modal
    $('btnOpenLan')?.addEventListener('click', openLanModal);
    $('lanCloseBtn')?.addEventListener('click', () => $('lanModalWrap').classList.remove('open'));
    $('lanModalWrap')?.addEventListener('click', (e) => {
      if (e.target === $('lanModalWrap')) $('lanModalWrap').classList.remove('open');
    });

    // Welcome message
    appendMessage('model', getLang() === 'th'
      ? 'สวัสดี! ฉันคือ **Gemini Physics Lab Assistant** ✨\nถามทฤษฎีฟิสิกส์ อ่านค่าจาก Simulation/Lab Analyzer หรืออัปโหลดรูปวงจรและตารางแล็บได้เลย'
      : 'Hi! I am **Gemini Physics Lab Assistant** ✨\nAsk about physics theory, analyze live Simulation/Lab Analyzer results, or upload a photo of your lab sheet.');
  }

  document.addEventListener('DOMContentLoaded', initGeminiAndLanUi);
})();
