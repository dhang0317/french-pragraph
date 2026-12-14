(function () {
  'use strict';

  const STORAGE_KEY = 'french_clean_reader_v7';
  const LEGACY_DEFAULT_IDS = new Set(['petit-prince', 'paris-cafe']);

  const DEFAULT_ARTICLES = [];

  let articles = loadArticles();
  let currentId = articles[0] ? articles[0].id : null;
  let currentFontSize = 23;
  let showTranslation = true;

  const articleSelect = document.getElementById('article-select');
  const articleTitle = document.getElementById('article-title');
  const articleBody = document.getElementById('article-body');
  const articleTranslation = document.getElementById('article-translation');
  const dualLayout = document.getElementById('dual-layout');
  const toggleSideTransBtn = document.getElementById('toggle-side-trans-btn');
  const closeTransColBtn = document.getElementById('close-trans-col-btn');

  const dockFr = document.getElementById('dock-fr');
  const dockLemma = document.getElementById('dock-lemma');
  const dockPos = document.getElementById('dock-pos');
  const dockZh = document.getElementById('dock-zh');
  const dockTranslateBtn = document.getElementById('dock-translate-btn');

  const uploadModal = document.getElementById('upload-modal');
  const openUploadBtn = document.getElementById('open-upload-btn');
  const closeUploadBtn = document.getElementById('close-upload-btn');
  const saveArticleBtn = document.getElementById('save-article-btn');
  const fileInput = document.getElementById('file-input');
  const inputTitle = document.getElementById('input-title');
  const inputContent = document.getElementById('input-content');

  const themeBtn = document.getElementById('theme-btn');

  function loadArticles() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('french_clean_reader_v6');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter(a => a && !LEGACY_DEFAULT_IDS.has(a.id));
        }
      }
    } catch (_) {}
    return DEFAULT_ARTICLES.slice();
  }

  function saveArticles(skipCloud) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(articles));
    } catch (_) {}
    if (!skipCloud && window.FirebaseSync && typeof window.FirebaseSync.saveArticles === 'function') {
      window.FirebaseSync.saveArticles(articles);
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getCurrent() {
    if (!articles.length) return null;
    return articles.find(a => a.id === currentId) || articles[0];
  }

  function renderDropdown() {
    if (!articles.length) {
      articleSelect.innerHTML = '<option value="">尚無文章</option>';
      return;
    }
    articleSelect.innerHTML = articles.map(a =>
      `<option value="${escapeHtml(a.id)}" ${a.id === currentId ? 'selected' : ''}>${escapeHtml(a.title)}</option>`
    ).join('');
  }

  // 渲染左側純法文 + 右側完整中文對照
  async function renderContent() {
    const art = getCurrent();
    if (!art) {
      currentId = null;
      articleTitle.textContent = '尚無文章';
      articleBody.innerHTML = '<p class="para-block" style="color: var(--text-muted);">請點擊右上角「上傳文章」或透過 MCP 新增法文文章。</p>';
      articleTranslation.innerHTML = '<p class="trans-para" style="color: var(--text-muted);">新增文章後將自動顯示中文翻譯。</p>';
      return;
    }
    currentId = art.id;
    articleTitle.textContent = art.title;

    const phrases = window.FrenchAnalyzer && window.FrenchAnalyzer.COMMON_PHRASES
      ? Object.keys(window.FrenchAnalyzer.COMMON_PHRASES).sort((a, b) => b.length - a.length)
      : ["bien sûr", "d'accord", "tout de suite", "créer des liens", "l'un de l'autre", "unique au monde", "en fait", "au fait", "par exemple", "tout à fait", "grâce à", "à cause de", "il y a"];

    const paragraphs = (art.content || '')
      .split(/\n\s*\n/)
      .map(p => p.trim())
      .filter(Boolean);

    // 1. 渲染左側法文
    articleBody.innerHTML = paragraphs.map((para, idx) => {
      let safe = escapeHtml(para);
      const placeholders = [];

      phrases.forEach((phrase, pIdx) => {
        const escapedPhrase = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const reg = new RegExp(`\\b(${escapedPhrase})\\b`, 'gi');
        if (reg.test(safe)) {
          const token = `__PHRASE_${pIdx}__`;
          safe = safe.replace(reg, (match) => {
            placeholders.push({
              token,
              html: `<span class="fr-word fr-phrase" data-w="${match}">${match}</span>`
            });
            return token;
          });
        }
      });

      safe = safe.replace(
        /([A-Za-zÀ-ÖØ-öø-ÿŒœÆæ]+(?:['’\-][A-Za-zÀ-ÖØ-öø-ÿŒœÆæ]+)*)/g,
        (match) => {
          if (match.startsWith('__PHRASE_')) return match;
          return `<span class="fr-word" data-w="${match}">${match}</span>`;
        }
      );

      for (const item of placeholders) {
        safe = safe.replace(item.token, item.html);
      }

      return `<p class="para-block" data-para-idx="${idx}">${safe}</p>`;
    }).join('');

    // 2. 渲染右側中文對照
    if (art.translation) {
      const transParas = art.translation.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
      articleTranslation.innerHTML = transParas.map((tp, idx) =>
        `<p class="trans-para" data-para-idx="${idx}">${escapeHtml(tp)}</p>`
      ).join('');
    } else {
      // 若為自訂上傳文章且尚未有中文，顯示載入狀態並非同步批次翻譯整篇
      articleTranslation.innerHTML = paragraphs.map((_, idx) =>
        `<p class="trans-para" data-para-idx="${idx}" id="trans-p-${idx}">翻譯生成中...</p>`
      ).join('');

      autoTranslateFullArticle(art, paragraphs);
    }
  }

  // 分句安全翻譯函數（防止段落超過 500 字元引發 MyMemory 限制報錯）
  async function safeTranslateText(text) {
    const clean = (text || '').trim();
    if (!clean) return '';

    // 1. 優先使用 Google Translate（無 500 字元限制）
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=fr&tl=zh-TW&dt=t&q=${encodeURIComponent(clean)}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data[0])) {
          const trans = data[0].map(s => s[0] || '').join('');
          if (trans && !trans.includes('QUERY LENGTH LIMIT')) {
            return trans;
          }
        }
      }
    } catch (_) {}

    // 2. 若必須使用 MyMemory，將文字以句號拆成每句 < 250 字元小段落逐句翻譯後拼接
    const sentences = clean.match(/[^.!?«»\n]+[.!?«»\n]*/g) || [clean];
    const transParts = [];

    for (const sent of sentences) {
      const s = sent.trim();
      if (!s) continue;
      let partZh = '';
      try {
        const mmUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(s.slice(0, 300))}&langpair=fr|zh-TW`;
        const res = await fetch(mmUrl);
        if (res.ok) {
          const d = await res.json();
          const tText = d?.responseData?.translatedText || '';
          if (tText && !tText.includes('QUERY LENGTH LIMIT EXCEEDED')) {
            partZh = tText;
          }
        }
      } catch (_) {}
      transParts.push(partZh || s);
    }

    return transParts.join(' ');
  }

  // 自動非同步翻譯自訂文章為中文（逐段分句翻譯，絕對不超過字數限制）
  async function autoTranslateFullArticle(art, paragraphs) {
    const translatedList = [];
    for (let i = 0; i < paragraphs.length; i++) {
      const p = paragraphs[i];
      const pZh = await safeTranslateText(p);
      translatedList.push(pZh);
      const targetEl = document.getElementById(`trans-p-${i}`);
      if (targetEl) targetEl.textContent = pZh;
    }
    art.translation = translatedList.join('\n\n');
    saveArticles();
  }

  // 單字專用查詢：抓取 Google 翻譯辭典多義 (dt=bd)，必要時以原形 (lemma) 補查
  async function fetchDictTerms(word) {
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=fr&tl=zh-TW&dt=t&dt=bd&q=${encodeURIComponent(word)}`;
      const res = await fetch(url);
      if (!res.ok) return { terms: [], primary: '' };
      const data = await res.json();
      const terms = [];
      if (Array.isArray(data[1])) {
        for (const posBlock of data[1]) {
          if (Array.isArray(posBlock[1])) {
            for (const term of posBlock[1].slice(0, 4)) {
              if (term && !terms.includes(term)) terms.push(term);
            }
          }
        }
      }
      const primary = Array.isArray(data[0]) ? data[0].map(s => s[0] || '').join('') : '';
      return { terms, primary };
    } catch (_) {
      return { terms: [], primary: '' };
    }
  }

  async function safeTranslateWord(word, lemma = '') {
    const cleanWord = word.replace(/^[«»"'([{]+|[»"'.,!?;:)\]}]+$/g, '');
    const strippedElision = cleanWord.replace(/^(?:l|d|j|m|t|s|c|n|qu)['’]/i, '');
    const target = strippedElision || cleanWord;

    const first = await fetchDictTerms(target);
    let terms = [...first.terms];

    // 若變位字或縮寫查不到辭典多義，改用原形 (lemma) 再查一次辭典多義
    if (terms.length === 0 && lemma && lemma.toLowerCase() !== target.toLowerCase()) {
      const lemmaRes = await fetchDictTerms(lemma);
      terms = [...lemmaRes.terms];
      if (terms.length === 0 && lemmaRes.primary) {
        return lemmaRes.primary;
      }
    }

    if (terms.length > 0) {
      return terms.slice(0, 6).join('、');
    }
    if (first.primary) {
      return first.primary;
    }
    return safeTranslateText(cleanWord);
  }

  // 底部置底列單字/片語/選取翻譯
  async function performTranslation(text) {
    const clean = (text || '').trim();
    if (!clean) return;

    dockFr.textContent = clean.length > 50 ? clean.slice(0, 48) + '…' : clean;
    dockZh.textContent = '翻譯中...';
    dockLemma.style.display = 'none';
    dockPos.style.display = 'none';

    let curatedHint = '';
    let lemma = '';

    // 本地詞彙庫先即時顯示原形、詞性與精準核心釋義
    if (window.FrenchAnalyzer) {
      const analysis = window.FrenchAnalyzer.analyzeSelection(clean, '');
      const morph = analysis.primaryMorph;
      if (morph) {
        if (morph.lemma) {
          lemma = morph.lemma;
          dockLemma.textContent = `原形: ${morph.lemma}`;
          dockLemma.style.display = 'inline-block';
        }
        if (morph.pos) {
          dockPos.textContent = morph.pos;
          dockPos.style.display = 'inline-block';
        }
        if (morph.zhHint) {
          curatedHint = morph.zhHint;
          dockZh.textContent = curatedHint;
        }
      }
    }

    // 每一個單字皆套用辭典多義查詢 (dt=bd)；片語或整句使用安全分句翻譯
    const isSingleWord = !/\s/.test(clean) && clean.length <= 35;
    if (isSingleWord) {
      const dictTrans = await safeTranslateWord(clean, lemma);
      if (curatedHint && dictTrans) {
        // 合併內建核心釋義與辭典多義，去重複
        const merged = curatedHint.split(/[、；;，,]/).map(s => s.trim()).filter(Boolean);
        for (const t of dictTrans.split('、')) {
          const item = t.trim();
          if (item && !merged.some(m => m.includes(item) || item.includes(m))) {
            merged.push(item);
          }
        }
        dockZh.textContent = merged.slice(0, 6).join('、');
      } else if (dictTrans) {
        dockZh.textContent = dictTrans;
      }
      return;
    }

    if (curatedHint) return;

    const trans = await safeTranslateText(clean);
    if (trans) {
      dockZh.textContent = trans;
    }
  }

  // 監聽事件
  function initEvents() {
    function setTranslationVisible(visible) {
      showTranslation = visible;
      if (showTranslation) {
        dualLayout.classList.add('show-translation');
        toggleSideTransBtn.classList.add('btn-main');
        toggleSideTransBtn.textContent = '收起中譯';
      } else {
        dualLayout.classList.remove('show-translation');
        toggleSideTransBtn.classList.remove('btn-main');
        toggleSideTransBtn.textContent = '顯示中譯';
      }
    }

    // 0. 切換右側中文翻譯欄開關（頂部按鈕 + 右欄右上角收起按鈕）
    toggleSideTransBtn.addEventListener('click', () => {
      setTranslationVisible(!showTranslation);
    });

    if (closeTransColBtn) {
      closeTransColBtn.addEventListener('click', () => {
        setTranslationVisible(false);
      });
    }

    // 1. 點擊法文單字 / 字組
    articleBody.addEventListener('click', (e) => {
      const wEl = e.target.closest('.fr-word');
      if (!wEl) return;

      const sel = window.getSelection();
      const selStr = sel ? sel.toString().trim() : '';
      if (selStr.length > wEl.textContent.trim().length + 2) {
        performTranslation(selStr);
        return;
      }

      articleBody.querySelectorAll('.fr-word.active-word').forEach(el => el.classList.remove('active-word'));
      wEl.classList.add('active-word');
      performTranslation(wEl.dataset.w || wEl.textContent);

      // 高亮對應段落
      const pEl = wEl.closest('.para-block');
      if (pEl) {
        const pIdx = pEl.dataset.paraIdx;
        document.querySelectorAll('.trans-para.hover-sync').forEach(el => el.classList.remove('hover-sync'));
        const matchTrans = document.querySelector(`.trans-para[data-para-idx="${pIdx}"]`);
        if (matchTrans) matchTrans.classList.add('hover-sync');
      }
    });

    // 2. 反白選取文字（支援 iPad 手指長按拉選與電腦選取）
    let selTimer = null;
    function handleSelection() {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) {
        dockTranslateBtn.style.display = 'none';
        return;
      }
      const text = sel.toString().trim();
      if (text.length >= 2 && text.length <= 1500) {
        dockTranslateBtn.style.display = 'inline-block';
        performTranslation(text);
      }
    }

    document.addEventListener('selectionchange', () => {
      if (selTimer) clearTimeout(selTimer);
      selTimer = setTimeout(handleSelection, 200);
    });

    articleBody.addEventListener('touchend', () => {
      setTimeout(handleSelection, 120);
    }, { passive: true });

    articleBody.addEventListener('mouseup', () => {
      setTimeout(handleSelection, 40);
    });

    dockTranslateBtn.addEventListener('click', () => {
      const sel = window.getSelection();
      if (sel) {
        const t = sel.toString().trim();
        if (t) performTranslation(t);
      }
    });

    // 3. 切換文章
    articleSelect.addEventListener('change', (e) => {
      currentId = e.target.value;
      renderContent();
    });

    // 4. 深色切換
    themeBtn.addEventListener('click', () => {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      document.documentElement.setAttribute('data-theme', isDark ? '' : 'dark');
      themeBtn.textContent = isDark ? '深色' : '淺色';
    });

    // 6. 上傳文章
    openUploadBtn.addEventListener('click', () => uploadModal.classList.add('open'));
    closeUploadBtn.addEventListener('click', () => uploadModal.classList.remove('open'));

    fileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        inputTitle.value = file.name.replace(/\.(txt|md)$/i, '');
        inputContent.value = String(ev.target?.result || '').trim();
      };
      reader.readAsText(file, 'UTF-8');
    });

    saveArticleBtn.addEventListener('click', () => {
      const title = inputTitle.value.trim() || '自訂文章';
      const content = inputContent.value.trim();
      if (!content) {
        alert('請輸入或上傳法文內文');
        return;
      }
      const newArt = { id: 'art-' + Date.now(), title, content };
      articles.unshift(newArt);
      currentId = newArt.id;
      saveArticles();
      renderDropdown();
      renderContent();
      inputTitle.value = '';
      inputContent.value = '';
      uploadModal.classList.remove('open');
    });
  }

  function connectFirebaseSync() {
    if (!window.FirebaseSync || typeof window.FirebaseSync.startRealtimeSync !== 'function') return;
    window.FirebaseSync.startRealtimeSync(
      (remoteArticles) => {
        articles = remoteArticles;
        if (!articles.some(a => a.id === currentId) && articles.length > 0) {
          currentId = articles[0].id;
        }
        saveArticles(true);
        renderDropdown();
        renderContent();
      },
      () => articles
    );
  }

  renderDropdown();
  renderContent();
  initEvents();

  if (window.FirebaseSync) {
    connectFirebaseSync();
  } else {
    window.addEventListener('firebase-sync-ready', connectFirebaseSync, { once: true });
  }
})();
