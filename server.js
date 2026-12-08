const path = require('path');
const express = require('express');

const app = express();
const PORT = process.env.PORT || 3000;
const PLATFORM_ORIGIN = 'https://egy.learning.programming-sc.com';
const DEFAULT_GEMINI_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = 'models/gemini-3.5-flash-lite';
const ALLOWED_HOSTS = new Set([
  'egy.learning.programming-sc.com',
  'learning.programming-sc.com'
]);

app.use(express.json({ limit: '2mb' }));
app.use(express.raw({ type: '*/*', limit: '20mb' }));

// واجهة البروكسي الخاصة بك (الثيمات والبيانات وزر الدخول)
app.get('/portal', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.sendFile(path.join(__dirname, 'home.html'));
});

// مسار حل الأسئلة بالذكاء الاصطناعي وإرجاع الاختيار الصحيح
app.post('/api/solve', async (req, res) => {
  try {
    const bodyObj = Buffer.isBuffer(req.body)
      ? JSON.parse(req.body.toString('utf8') || '{}')
      : (req.body || {});

    const question = String(bodyObj.question || '').trim();
const DEFAULT_GEMINI_KEY = process.env.GEMINI_API_KEY || '';

    if (!question) {
      return res.status(400).json({ error: 'لم يتم العثور على نص سؤال واضح في الصفحة.' });
    }
    if (!apiKey) {
      return res.status(400).json({ error: 'مفتاح API غير متوفر.' });
    }

    const prompt =
      'أنت مساعد ذكي متخصص في حل أسئلة البرمجة والاختبارات بدقة ووضوح.\n' +
      'التزم بالتنسيق التالي:\n' +
      'السطر الأول: اكتب فقط نص الاختيار الصحيح أو رقمه/حرفه كما يظهر في الاختيارات (مثال: الاختيار الصح: ...).\n' +
      'السطور التالية: اكتب شرحاً مختصراً ومباشراً للسبب.\n' +
      'إذا كانت الاختيارات غير مذكورة في النص، اذكر الحل أو الناتج الصحيح مباشرة دون طلب إعادة إرسال من المستخدم.\n\n' +
      'محتوى الصفحة والسؤال:\n' + question;

    const upstream = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/' +
      GEMINI_MODEL +
      ':generateContent?key=' +
      encodeURIComponent(apiKey),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }]
        })
      }
    );

    const data = await upstream.json();
    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: (data && data.error && data.error.message) || 'حدث خطأ أثناء الاتصال بخدمة الذكاء الاصطناعي.'
      });
    }

    const answer =
      data &&
      data.candidates &&
      data.candidates[0] &&
      data.candidates[0].content &&
      data.candidates[0].content.parts &&
      data.candidates[0].content.parts.map((p) => p.text || '').join('\n').trim();

    const firstLine = (answer || '').split('\n')[0] || '';
    const pickedMatch = firstLine.replace(/^[^:：\n]*[:：]\s*/i, '').trim();

    return res.json({
      answer: answer || 'لم يتم إرجاع إجابة.',
      picked: pickedMatch
    });
  } catch (err) {
    return res.status(500).json({ error: 'تعذر إتمام طلب الحل بالذكاء الاصطناعي.' });
  }
});

// أي مسار آخر يذهب مباشرة للمنصة بمسارها الحقيقي
app.all('*', async (req, res) => {
  const targetUrl = new URL(req.originalUrl, PLATFORM_ORIGIN);

  if (!ALLOWED_HOSTS.has(targetUrl.hostname.toLowerCase())) {
    return res.status(403).send('مسموح بالمنصة فقط');
  }

  try {
    const headers = {
      'user-agent': req.headers['user-agent'] || 'Mozilla/5.0 (Linux; Android 13) Mobile Safari/537.36',
      'accept': req.headers['accept'] || '*/*',
      'accept-language': req.headers['accept-language'] || 'ar,en-US;q=0.9,en;q=0.8',
      'origin': PLATFORM_ORIGIN,
      'referer': PLATFORM_ORIGIN + '/'
    };
    if (req.headers.cookie) headers.cookie = req.headers.cookie;
    if (req.headers['content-type']) headers['content-type'] = req.headers['content-type'];
    if (req.headers['authorization']) headers['authorization'] = req.headers['authorization'];
    if (req.headers['x-csrf-token']) headers['x-csrf-token'] = req.headers['x-csrf-token'];
    if (req.headers['x-xsrf-token']) headers['x-xsrf-token'] = req.headers['x-xsrf-token'];

    const opts = {
      method: req.method,
      headers,
      redirect: 'manual'
    };

    if (req.method !== 'GET' && req.method !== 'HEAD' && Buffer.isBuffer(req.body) && req.body.length > 0) {
      opts.body = req.body;
    }

    const upstream = await fetch(targetUrl.toString(), opts);

    const loc = upstream.headers.get('location');
    if (loc && upstream.status >= 300 && upstream.status < 400) {
      const resolved = new URL(loc, targetUrl.toString());
      if (ALLOWED_HOSTS.has(resolved.hostname.toLowerCase())) {
        return res.redirect(resolved.pathname + resolved.search);
      }
      return res.redirect('/portal');
    }

    const rawCookies = upstream.headers.getSetCookie ? upstream.headers.getSetCookie() : [];
    if (rawCookies.length > 0) {
      res.setHeader(
        'set-cookie',
        rawCookies.map((c) => c.replace(/;\s*Domain=[^;]+/gi, '').replace(/;\s*Secure/gi, ''))
      );
    } else {
      const singleCookie = upstream.headers.get('set-cookie');
      if (singleCookie) {
        res.setHeader('set-cookie', singleCookie.replace(/;\s*Domain=[^;]+/gi, '').replace(/;\s*Secure/gi, ''));
      }
    }

    const ctype = upstream.headers.get('content-type') || 'application/octet-stream';
    res.status(upstream.status);
    res.setHeader('content-type', ctype);
    res.removeHeader('x-frame-options');
    res.removeHeader('content-security-policy');

    if (ctype.includes('text/html') || ctype.includes('javascript') || ctype.includes('css') || ctype.includes('json')) {
      let txt = await upstream.text();
      txt = txt.replace(/https?:\/\/(egy\.)?learning\.programming-sc\.com/gi, 'http://127.0.0.1:' + PORT);
      if (ctype.includes('text/html')) {
        const helperWidget = `
<div id="tofas-helper-bar" style="position:fixed;bottom:14px;left:14px;z-index:999999;display:flex;gap:8px;align-items:center;font-family:system-ui,-apple-system,sans-serif;direction:rtl;">
  <button id="tofas-solve-now" type="button" style="background:linear-gradient(135deg,#22d3ee,#818cf8,#c084fc);color:#09090f;border:none;padding:9px 14px;border-radius:12px;font-size:12px;font-weight:900;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,0.35);">حل</button>
  <a href="/portal" style="background:#13131f;color:#38bdf8;border:1px solid #27273a;padding:8px 12px;border-radius:12px;font-size:12px;text-decoration:none;font-weight:700;">البوابة</a>
</div>
<div id="tofas-ans-modal" style="display:none;position:fixed;inset:0;z-index:1000000;background:rgba(0,0,0,0.65);padding:18px;align-items:center;justify-content:center;font-family:system-ui,-apple-system,sans-serif;direction:rtl;">
  <div style="width:100%;max-width:480px;max-height:80vh;overflow:auto;background:#13131f;color:#f5f5fa;border:1px solid #27273a;border-radius:16px;padding:16px;">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
      <strong style="font-size:14px;">حل السؤال</strong>
      <button id="tofas-close-modal" type="button" style="background:#1a1a29;color:#f5f5fa;border:1px solid #27273a;border-radius:8px;padding:4px 10px;cursor:pointer;">✕</button>
    </div>
    <div id="tofas-ans-body" style="white-space:pre-wrap;font-size:13px;line-height:1.7;background:#1a1a29;padding:12px;border-radius:12px;">جارٍ الحل...</div>
  </div>
</div>
<script>
(function(){
  function norm(s) {
    return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function pickOptionInPage(pickedText) {
    try {
      var target = norm(pickedText);
      if (!target) return false;
      var els = document.querySelectorAll('label, button, [role="radio"], [role="checkbox"]');
      var best = null;
      var bestScore = 0;
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        if (el.closest('#tofas-helper-bar') || el.closest('#tofas-ans-modal')) continue;
        var t = norm(el.innerText || el.textContent || '');
        if (!t || t.length > 250) continue;
        var score = 0;
        if (t === target) score = 100;
        else if (t.length >= 2 && (t.indexOf(target) !== -1 || target.indexOf(t) !== -1)) score = 70;
        if (score > bestScore) {
          bestScore = score;
          best = el;
        }
      }
      if (best && bestScore >= 70) {
        best.scrollIntoView({ behavior: 'smooth', block: 'center' });
        var inp = best.matches('input[type="radio"], input[type="checkbox"]')
          ? best
          : best.querySelector('input[type="radio"], input[type="checkbox"]');
        if (inp && !inp.checked) inp.click();
        best.click();
        best.style.outline = '2px solid #22d3ee';
        best.style.borderRadius = '8px';
        return true;
      }
    } catch (e) {}
    return false;
  }

  document.addEventListener('click', async function(ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest('#tofas-solve-now') : null;
    var closeBtn = ev.target && ev.target.closest ? ev.target.closest('#tofas-close-modal') : null;
    var modal = document.getElementById('tofas-ans-modal');
    var bodyEl = document.getElementById('tofas-ans-body');

    if (closeBtn && modal) {
      modal.style.display = 'none';
      return;
    }
    if (modal && ev.target === modal) {
      modal.style.display = 'none';
      return;
    }
    if (!btn || !modal || !bodyEl) return;

    ev.preventDefault();
    ev.stopPropagation();

    modal.style.display = 'flex';
    bodyEl.textContent = 'جارٍ قراءة السؤال وحله...';

    var rawText = (document.body && document.body.innerText) ? document.body.innerText : '';
    var cleanText = rawText.replace(/حل\s*البوابة/g, '').trim().slice(0, 6000);

    var savedKey = '';
    try {
      savedKey = localStorage.getItem('ai_solver_key') || localStorage.getItem('tofas_gemini_key') || '';
    } catch (e) {}

    try {
      var r = await fetch('/api/solve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: cleanText, apiKey: savedKey })
      });
      var d = await r.json();
      if (!r.ok) {
        bodyEl.textContent = 'خطأ: ' + (d.error || 'تعذر الحل');
        return;
      }
      var ansText = d.answer || 'لا توجد إجابة.';
      var selected = pickOptionInPage(d.picked || ansText.split('\n')[0]);
      var note = selected
        ? '\n\n[تم تحديد الاختيار تلقائياً في الصفحة — راجع وتحقق]'
        : '\n\n[اختر الإجابة المناسبة من الاختيارات وتحقق]';
      bodyEl.textContent = ansText + note;
    } catch (e) {
      bodyEl.textContent = 'تعذر الاتصال بالسيرفر.';
    }
  }, true);
})();
</script>`;
        txt = txt.includes('</body>') ? txt.replace('</body>', helperWidget + '</body>') : txt + helperWidget;
      }
      return res.send(txt);
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    return res.send(buf);
  } catch (err) {
    return res.status(502).send('تعذر الاتصال بالمنصة');
  }
});

app.listen(PORT, '127.0.0.1', () => {
  console.log('Portal:   http://127.0.0.1:' + PORT + '/portal');
  console.log('Platform: http://127.0.0.1:' + PORT + '/');
});
