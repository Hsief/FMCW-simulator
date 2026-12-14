/* Static tutorial: no server, CDN, analytics, or module loader required. */
(() => {
  'use strict';
  const root = document.documentElement;
  const english = root.lang === 'en';
  const label = (zh, en) => english ? en : zh;
  const articles = [...document.querySelectorAll('.chapter')];
  const nav = [...document.querySelectorAll('.chapter-link')];
  const search = document.querySelector('#guide-search');
  const results = document.querySelector('#search-results');
  const resultList = document.querySelector('#result-list');
  const pager = document.querySelector('#pager');
  const toast = document.querySelector('#toast');
  let selected = articles[0];
  let toastTimer;
  root.classList.add('js-ready');

  const esc = value => value.replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  function announce(message) {
    toast.textContent = message;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.textContent = ''; }, 2300);
  }
  function closeNav(restoreFocus = false) {
    const wasOpen = root.classList.contains('nav-open');
    root.classList.remove('nav-open');
    document.querySelector('#menu-toggle').setAttribute('aria-expanded', 'false');
    if (restoreFocus && wasOpen) document.querySelector('#menu-toggle').focus();
  }
  function decodeHash(hash) { try { return decodeURIComponent(hash.replace(/^#/, '')); } catch { return ''; } }
  function openSection(hash, scroll = true) {
    const id = decodeHash(hash);
    if (id === 'guide-content') {
      const heading = selected.querySelector('h1'); heading.tabIndex = -1; heading.focus({preventScroll:true}); heading.scrollIntoView({block:'start'}); return;
    }
    const target = document.getElementById(id) || articles[0];
    const chapter = target.closest('.chapter') || articles[0];
    selected = chapter;
    const switcher = document.querySelector('#language-switch');
    switcher.href = (english ? '../index.html' : 'en/index.html') + '#' + (target.closest('.chapter') ? target.id : chapter.id);
    for (const article of articles) article.hidden = article !== chapter;
    for (const link of nav) {
      const active = link.hash === '#' + chapter.id;
      link.setAttribute('aria-current', active ? 'page' : 'false');
      link.parentElement.classList.toggle('active', active);
    }
    results.hidden = true;
    pager.hidden = false;
    search.value = '';
    const index = articles.indexOf(chapter);
    const pageLink = (article, label) => article ? `<a href="#${article.id}"><small>${label}</small>${esc(article.dataset.title)}</a>` : '';
    pager.innerHTML = pageLink(articles[index - 1], label('上一章','Previous chapter')) + pageLink(articles[index + 1], label('下一章','Next chapter'));
    document.title = `${chapter.dataset.title} · ${label('FMCW-Sim 使用手册','FMCW-Sim User Manual')}`;
    closeNav();
    if (scroll) requestAnimationFrame(() => {
      const focusTarget = target.classList.contains('chapter') ? target.querySelector('h1') : target;
      focusTarget.tabIndex = -1; focusTarget.focus({preventScroll:true}); target.scrollIntoView({block:'start', behavior:'auto'});
    });
  }
  window.addEventListener('hashchange', () => openSection(location.hash));
  document.addEventListener('click', event => {
    const anchor = event.target.closest('a[href^="#"]');
    if (!anchor || !document.getElementById(decodeHash(anchor.hash))) return;
    event.preventDefault();
    if (anchor.hash !== location.hash) history.pushState(null, '', anchor.hash);
    openSection(anchor.hash);
  });
  document.querySelector('#menu-toggle').addEventListener('click', () => {
    const opened = root.classList.toggle('nav-open');
    document.querySelector('#menu-toggle').setAttribute('aria-expanded', String(opened));
  });
  document.querySelector('.mobile-shade').addEventListener('click', closeNav);
  document.querySelector('#print-guide').addEventListener('click', () => window.print());

  for (const table of document.querySelectorAll('.chapter table')) {
    const box = document.createElement('div'); box.className = 'table-scroll'; box.tabIndex = 0;
    box.setAttribute('role', 'region'); box.setAttribute('aria-label', label('参数表，可横向滚动','Parameter table, horizontally scrollable'));
    table.before(box); box.append(table);
  }
  for (const pre of document.querySelectorAll('.chapter pre')) {
    const wrap = document.createElement('div'); wrap.className = 'code-wrap'; pre.before(wrap); wrap.append(pre);
    const button = document.createElement('button'); button.type = 'button'; button.className = 'copy-code'; button.textContent = label('复制','Copy'); button.setAttribute('aria-label',label('复制代码或命令','Copy code or command'));
    button.addEventListener('click', async () => {
      const value = pre.textContent.trimEnd();
      try {
        if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(value);
        else {
          const input = document.createElement('textarea'); input.value = value; input.style.cssText='position:fixed;top:-10000px'; document.body.append(input); input.select();
          try { if (!document.execCommand('copy')) throw new Error('clipboard unavailable'); }
          finally { input.remove(); button.focus({preventScroll:true}); }
        }
        button.textContent=label('已复制','Copied'); announce(label('已复制。执行前请核对文件路径。','Copied. Verify file paths before execution.'));
      } catch { button.textContent=label('请手动复制','Copy manually'); announce(label('剪贴板不可用，请手动选择代码复制。','Clipboard access is unavailable. Select and copy the code manually.')); }
      setTimeout(() => { button.textContent=label('复制','Copy'); }, 2300);
    });
    wrap.append(button);
  }

  const dialog = document.querySelector('#image-dialog');
  const dialogImage = dialog.querySelector('img');
  const dialogCaption = dialog.querySelector('p');
  for (const button of document.querySelectorAll('.screenshot button')) {
    button.addEventListener('click', () => {
      const img = button.querySelector('img'); dialogImage.src = img.src; dialogImage.alt = img.alt;
      dialogCaption.textContent = button.parentElement.querySelector('figcaption').textContent;
      dialog.showModal();
    });
  }
  dialog.querySelector('button').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if(event.target === dialog) dialog.close(); });

  const index = [];
  for (const chapter of articles) {
    let heading = chapter.querySelector('h1').textContent;
    let anchor = chapter.id;
    const blocks = chapter.querySelectorAll('h2,h3,h4,p,tr,pre,li');
    for (const block of blocks) {
      if (/^H[234]$/.test(block.tagName)) { heading=block.textContent; anchor=block.id; }
      if (block.closest('.chapter-toc') || block.closest('.source-note') || (block.tagName==='P' && block.closest('li'))) continue;
      const text = block.textContent.replace(/\s+/g,' ').trim();
      if (text.length < 4) continue;
      index.push({chapter:chapter.dataset.title, title:heading, anchor, text, haystack:(chapter.dataset.title+' '+heading+' '+text).toLowerCase(), heading:/^H/.test(block.tagName)});
    }
  }
  function updateSearch() {
    const query = search.value.trim().toLowerCase();
    if (!query) { openSection('#'+selected.id, false); return; }
    const words = query.split(/\s+/).filter(Boolean);
    const found = index.filter(item => words.every(word => item.haystack.includes(word)));
    found.sort((a,b) => Number(b.text.toLowerCase().includes(query))-Number(a.text.toLowerCase().includes(query)) || Number(b.heading)-Number(a.heading));
    const shown = found.slice(0,70);
    const enteringSearch = results.hidden;
    for (const article of articles) article.hidden=true;
    results.hidden=false; pager.hidden=true;
    if (enteringSearch) results.scrollIntoView({block:'start', behavior:'auto'});
    document.querySelector('#search-summary').textContent = english ? `${found.length} matches for “${search.value.trim()}”${found.length > 70 ? '. Showing the first 70; add keywords to narrow the results.' : ''}` : `“${search.value.trim()}” 找到 ${found.length} 处${found.length > 70 ? '，显示前 70 处；可添加关键词缩小范围' : ''}`;
    resultList.innerHTML=shown.length ? shown.map(item => {
      const text = item.text;
      const pos=Math.max(0,text.toLowerCase().indexOf(words[0]));
      const start=Math.max(0,pos-60);
      const snippet=(start?'…':'')+text.slice(start,start+250)+(text.length>start+250?'…':'');
      return `<li><span class="result-meta">${esc(item.chapter)}</span><br><a href="#${item.anchor}">${esc(item.title)}</a><p>${esc(snippet)}</p></li>`;
    }).join('') : '<li class="search-empty">'+label('未找到匹配内容。可使用功能名称、参数 ID 或按键检索，例如“盲驾”“逐点时间”“map_voxel_size”或“IMU”。','No matching content. Search by function, parameter ID or control, such as “blind”, “per-point”, “map_voxel_size” or “IMU”.')+'</li>';
  }
  let searchTimer;
  search.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer=setTimeout(updateSearch,140); });
  search.addEventListener('keydown', event => {
    if (event.key==='Escape') { event.preventDefault(); search.value=''; updateSearch(); search.blur(); }
  });
  document.querySelector('#clear-search').addEventListener('click', () => { search.value=''; updateSearch(); });
  document.addEventListener('keydown', event => {
    if (event.key==='/' && !event.ctrlKey && !event.metaKey && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { event.preventDefault(); search.focus(); }
    if (event.key==='Escape') closeNav(true);
  });
  openSection(location.hash, Boolean(location.hash));
})();
