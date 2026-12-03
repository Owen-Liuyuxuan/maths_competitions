'use strict';
(() => {
  const DATA = window.MATH_STUDY;
  if (!DATA) {
    document.getElementById('view-root').innerHTML =
      '<div class="callout warn"><strong>未找到 study-data.js</strong>请先运行 <code>python3 scripts/build_study.py</code> 生成专题教学数据。</div>';
    return;
  }

  const STORAGE_KEY = 'math_olympiad_study_v1';
  const MATH_OPTS = {
    delimiters: [
      { left: '\\[', right: '\\]', display: true },
      { left: '\\(', right: '\\)', display: false }
    ],
    throwOnError: false,
    strict: 'ignore'
  };
  const STATUS_META = {
    unstarted: { label: '未做', cls: 's-unstarted' },
    review: { label: '待二刷', cls: 's-review' },
    hinted: { label: '提示通关', cls: 's-hinted' },
    blind: { label: '独立盲解', cls: 's-blind' }
  };

  const $ = id => document.getElementById(id);
  const byId = new Map(DATA.problems.map(p => [p.id, p]));
  const topicById = new Map(DATA.topics.map(t => [t.id, t]));
  const archById = new Map(DATA.framework.archetypes.map(a => [a.id, a]));
  const concById = new Map(DATA.conclusions.map(c => [c.id, c]));

  let atlasMap = null;
  function getAtlasRecord(pid) {
    if (!window.MATH_ATLAS) return null;
    if (!atlasMap) {
      atlasMap = new Map();
      const target = (window.MATH_ATLAS.aliases && window.MATH_ATLAS.aliases[pid]) || pid;
      for (const q of window.MATH_ATLAS.questions || []) atlasMap.set(q.id, q);
      if (target !== pid && atlasMap.has(target)) return atlasMap.get(target);
    }
    const resolved = (window.MATH_ATLAS.aliases && window.MATH_ATLAS.aliases[pid]) || pid;
    return atlasMap.get(resolved) || null;
  }

  function defaultRatings() {
    // Reflects Owen's baseline: strong Gaokao algebra/round1, weak NT/Comb/Synthetic Geo
    return {
      proof_paradigm: 40,
      number_theory: 20,
      synthetic_geo: 45,
      olympiad_algebra: 68,
      combinatorics: 28,
      round1_speed: 75
    };
  }

  function loadState() {
    const empty = {
      statuses: {},
      notes: {},
      masteredSubtopics: {},
      ratings: defaultRatings(),
      revealedHints: {}
    };
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return empty;
      return {
        statuses: raw.statuses && typeof raw.statuses === 'object' ? raw.statuses : {},
        notes: raw.notes && typeof raw.notes === 'object' ? raw.notes : {},
        masteredSubtopics: raw.masteredSubtopics && typeof raw.masteredSubtopics === 'object' ? raw.masteredSubtopics : {},
        ratings: { ...defaultRatings(), ...(raw.ratings || {}) },
        revealedHints: raw.revealedHints && typeof raw.revealedHints === 'object' ? raw.revealedHints : {}
      };
    } catch {
      return empty;
    }
  }

  let userState = loadState();
  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(userState));
      updateStatStrip();
    } catch {
      toast('本地存储受限，建议导出 JSON 备份。');
    }
  }

  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.hidden = true; }, 2600);
  }

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
  const escMath = s => String(s ?? '').replace(/[&<>]/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]
  ));
  const safeUrl = url => /^(https?:\/\/|originals\/|derived\/|\.\/)/.test(url || '') ? esc(url) : '#';

  const MATH_SPLIT_RE = /(\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\))/g;
  function mdInline(str) {
    const parts = String(str ?? '').split(MATH_SPLIT_RE);
    return parts.map((part, idx) => {
      if (idx % 2 === 1) return escMath(part);
      return esc(part)
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/`([^`]+)`/g, '<code>$1</code>');
    }).join('');
  }

  function typeset(el) {
    if (window.renderMathInElement && el) {
      window.renderMathInElement(el, MATH_OPTS);
    }
  }

  let currentView = 'overview';
  let activeTopicId = DATA.topics[0]?.id || 'round1_bridge';
  let activeLabId = 'lab_nt';
  let activeConcTopic = '';
  let wbFilters = { q: '', topic: '', tier: '', contest: '', arch: '', status: '', teachingOnly: false, page: 1 };
  let drawerPid = null;
  let drawerTab = 'problem';

  function updateStatStrip() {
    const blindCount = Object.values(userState.statuses).filter(v => v === 'blind').length;
    const doneCount = Object.values(userState.statuses).filter(v => v === 'blind' || v === 'hinted').length;
    const subDone = Object.values(userState.masteredSubtopics).filter(Boolean).length;
    const totalSub = DATA.topics.reduce((a, t) => a + t.syllabus_matrix.length, 0);
    $('stat-strip').innerHTML = [
      [DATA.stats.total_problems, '道高中竞赛真题 (CHSMO/CMO/EGMO/IMO)'],
      [DATA.stats.topics, '大认知跃迁专题'],
      [DATA.stats.virtual_guides, '道防挫败虚拟引导微例题'],
      [DATA.stats.conclusions, '条二级结论与失效红线'],
      [`${doneCount}/${DATA.stats.total_problems}`, `已刷题 (${blindCount} 盲解 · ${subDone}/${totalSub} 考纲已掌握)`]
    ].map(([n, label]) => `<div class="stat-item"><strong>${esc(n)}</strong><span>${esc(label)}</span></div>`).join('');
  }

  $('site-lead').textContent = DATA.meta.subtitle;
  $('footer-disclaimer').textContent = DATA.meta.disclaimer;
  updateStatStrip();

  function setView(view, opts = {}) {
    currentView = view;
    if (opts.topicId) activeTopicId = opts.topicId;
    if (opts.labId) activeLabId = opts.labId;
    if (opts.filters) wbFilters = { ...wbFilters, ...opts.filters, page: 1 };
    document.querySelectorAll('#primary-tabs .tab-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.view === view);
    });
    renderView();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  document.querySelectorAll('#primary-tabs .tab-btn').forEach(btn => {
    btn.addEventListener('click', () => setView(btn.dataset.view));
  });

  // ========== VIEW 01: OVERVIEW & GAP RADAR ==========
  function radarPolygonPoints(values, cx, cy, R) {
    const n = values.length;
    return values.map((v, i) => {
      const ang = -Math.PI / 2 + (2 * Math.PI * i) / n;
      const r = (Math.max(0, Math.min(100, v)) / 100) * R;
      return `${(cx + r * Math.cos(ang)).toFixed(1)},${(cy + r * Math.sin(ang)).toFixed(1)}`;
    }).join(' ');
  }

  function renderRadarSvg() {
    const dims = DATA.framework.gap_dimensions;
    const cx = 180, cy = 175, R = 115, n = dims.length;
    const rings = [25, 50, 75, 100].map(pct => {
      const pts = radarPolygonPoints(dims.map(() => pct), cx, cy, R);
      return `<polygon points="${pts}" fill="none" stroke="#d9e0d7" stroke-width="1"/>`;
    }).join('');
    const axes = dims.map((d, i) => {
      const ang = -Math.PI / 2 + (2 * Math.PI * i) / n;
      const x2 = cx + R * Math.cos(ang), y2 = cy + R * Math.sin(ang);
      const lx = cx + (R + 24) * Math.cos(ang), ly = cy + (R + 20) * Math.sin(ang);
      const anchor = Math.abs(Math.cos(ang)) < 0.2 ? 'middle' : (Math.cos(ang) > 0 ? 'start' : 'end');
      return `<line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#cfd8cd" stroke-width="1"/>` +
             `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}" dominant-baseline="middle" font-size="11.5" fill="#172d2c" font-weight="600">${esc(d.short_name)}</text>`;
    }).join('');

    const cmoPts = radarPolygonPoints(dims.map(d => d.cmo_score), cx, cy, R);
    const chsmoPts = radarPolygonPoints(dims.map(d => d.chsmo_score), cx, cy, R);
    const userPts = radarPolygonPoints(dims.map(d => userState.ratings[d.id] ?? d.gaokao_score), cx, cy, R);

    return `<svg class="radar-svg" viewBox="0 0 360 350" role="img" aria-label="高考到决赛六维能力断层雷达图">
      ${rings}${axes}
      <polygon points="${cmoPts}" fill="rgba(155,44,44,0.08)" stroke="#9b2c2c" stroke-width="1.5" stroke-dasharray="4 3"/>
      <polygon points="${chsmoPts}" fill="rgba(15,92,99,0.10)" stroke="#0f5c63" stroke-width="1.8"/>
      <polygon points="${userPts}" fill="rgba(24,91,75,0.22)" stroke="#185b4b" stroke-width="2.4"/>
    </svg>`;
  }

  function renderOverview() {
    const dims = DATA.framework.gap_dimensions;
    const sortedGaps = [...dims].map(d => ({
      dim: d,
      gap: d.chsmo_score - (userState.ratings[d.id] ?? d.gaokao_score)
    })).sort((a, b) => b.gap - a.gap);
    const top2 = sortedGaps.slice(0, 2);

    $('view-root').innerHTML = `
      <section>
        <div class="section-head">
          <div><p class="eyebrow">01 / COGNITIVE GAP DIAGNOSIS</p><h2>从高考基线到复赛/决赛的六维断层诊断</h2></div>
          <p class="lead">拖动右侧滑块校准你当前的真实掌握度，系统将实时对比 CHSMO 加试与 CMO 决赛要求，并锁定最优先补齐的专题。</p>
        </div>

        <div class="panel">
          <div class="radar-wrap">
            <div>
              <div id="radar-box">${renderRadarSvg()}</div>
              <div class="radar-legend">
                <span class="legend-dot"><span class="legend-swatch" style="background:rgba(24,91,75,0.3);border-color:#185b4b"></span>你的当前画像</span>
                <span class="legend-dot"><span class="legend-swatch" style="background:rgba(15,92,99,0.15);border-color:#0f5c63"></span>CHSMO 复赛加试目标</span>
                <span class="legend-dot"><span class="legend-swatch" style="background:rgba(155,44,44,0.1);border-color:#9b2c2c"></span>CMO 决赛目标</span>
              </div>
            </div>
            <div>
              <h3>实时自评滑块（已内置高考基线默认值）</h3>
              <div id="radar-sliders">
                ${dims.map(d => {
                  const val = userState.ratings[d.id] ?? d.gaokao_score;
                  return `<div class="slider-row">
                    <span>${esc(d.short_name)}</span>
                    <input type="range" min="0" max="100" value="${val}" data-dim="${esc(d.id)}" aria-label="${esc(d.short_name)}自评">
                    <span class="slider-val" id="val-${esc(d.id)}">${val}</span>
                  </div>`;
                }).join('')}
              </div>
              <div class="callout" id="radar-advice">
                <strong>当前最大认知缺口优先级：</strong>
                ${top2.map((x, idx) => `${idx + 1}. <strong>${esc(x.dim.short_name)}</strong>（距加试标准差 ${Math.max(0, x.gap)} 分）— ${mdInline(x.dim.first_action)}`).join('<br>')}
              </div>
              <div class="hint-reveal-bar">
                <button class="btn-ghost" id="reset-baseline">恢复高考+轻度复赛默认值</button>
                <button class="btn-ghost" id="export-progress">导出学习进度 JSON</button>
                <label class="btn-ghost" style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;">导入备份<input id="import-progress" type="file" accept="application/json" hidden></label>
              </div>
            </div>
          </div>
        </div>

        <h3 style="font-family:var(--serif);margin:28px 0 14px;">六大核心维度深度对比（大学教授与竞赛教练视角）</h3>
        <div class="card-grid-2">
          ${dims.map(d => `
            <article class="panel">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
                <h4 style="margin:0">${mdInline(d.name)}</h4>
                <button class="chip clickable" data-jump-topic="${esc(d.topic_id)}">前往对应专题 →</button>
              </div>
              <p style="margin:6px 0;font-size:13.5px;"><strong>高考现状：</strong>${mdInline(d.gaokao_state)}</p>
              <p style="margin:6px 0;font-size:13.5px;"><strong>竞赛要求：</strong>${mdInline(d.olympiad_demand)}</p>
              <div class="callout amber"><strong>真题失分根源：</strong>${mdInline(d.gap_diagnosis)}</div>
              <p style="margin:6px 0 0;font-size:13px;color:var(--green);"><strong>破局第一动作：</strong>${mdInline(d.first_action)}</p>
            </article>
          `).join('')}
        </div>

        <h3 style="font-family:var(--serif);margin:32px 0 14px;">三条推荐备赛路线（点击阶段可直接筛选对应阶梯真题）</h3>
        <div class="card-grid-3">
          ${DATA.framework.study_plans.map(plan => `
            <article class="panel" style="display:flex;flex-direction:column;">
              <div style="margin-bottom:8px;"><span class="badge badge-green">${esc(plan.badge)}</span></div>
              <h3>${esc(plan.name)}</h3>
              <p class="muted" style="margin:4px 0 8px;">${mdInline(plan.target)}</p>
              <p style="font-size:12.5px;background:var(--paper);padding:8px 10px;border:1px solid var(--line);margin:0 0 12px;"><strong>每日节奏：</strong>${mdInline(plan.daily_rhythm)}</p>
              <div style="display:grid;gap:10px;">
                ${plan.phases.map(ph => `
                  <div style="border-left:2px solid var(--green);padding-left:10px;font-size:12.5px;">
                    <strong>${esc(ph.week)}</strong>
                    <p style="margin:3px 0;color:var(--muted);">${mdInline(ph.goal)}</p>
                    <button class="chip clickable" data-plan-filter='${esc(JSON.stringify(ph.filter))}'>刷本阶段推荐题 →</button>
                  </div>
                `).join('')}
              </div>
            </article>
          `).join('')}
        </div>

        <h3 style="font-family:var(--serif);margin:32px 0 14px;">五步防挫败闭环训练 SOP 与 题库阶梯（L1–L4）</h3>
        <div class="two-col">
          <div class="panel">
            <h4>五步自主训练闭环</h4>
            <div style="display:grid;gap:12px;">
              ${DATA.framework.workflow_steps.map(st => `
                <div style="border:1px solid var(--line);padding:12px 14px;background:var(--paper);">
                  <div style="display:flex;justify-content:space-between;font:11.5px var(--mono);color:var(--green);">
                    <span>${esc(st.code)}</span><span>${esc(st.duration)}</span>
                  </div>
                  <strong style="display:block;margin:4px 0;font-size:14.5px;">${esc(st.title)}</strong>
                  <p style="margin:0 0 6px;font-size:13px;color:var(--muted);">${mdInline(st.goal)}</p>
                  <ul style="margin:0;padding-left:18px;font-size:12.5px;">
                    ${st.actions.map(a => `<li>${mdInline(a)}</li>`).join('')}
                  </ul>
                </div>
              `).join('')}
            </div>
          </div>
          <div class="panel">
            <h4>240 题四级阶梯定义与分布</h4>
            <div style="display:grid;gap:10px;margin-bottom:16px;">
              ${DATA.framework.tier_definitions.map(td => {
                const cnt = DATA.stats.by_tier[td.id] || 0;
                return `<div style="border:1px solid var(--line);padding:12px 14px;display:flex;justify-content:space-between;gap:12px;align-items:flex-start;">
                  <div>
                    <span class="tier-badge tier-${esc(td.id)}">${esc(td.id)}</span>
                    <strong style="margin-left:8px;font-size:14px;">${esc(td.label)}</strong>
                    <p style="margin:5px 0 0;font-size:13px;color:var(--muted);">${mdInline(td.summary)}</p>
                  </div>
                  <button class="chip clickable" data-tier-jump="${esc(td.id)}">${cnt} 题 →</button>
                </div>`;
              }).join('')}
            </div>
            <h4>严谨性六维自检清单</h4>
            <div style="display:grid;gap:8px;">
              ${DATA.framework.proof_checklist.map(c => `
                <div style="font-size:12.5px;border-left:2px solid var(--amber);padding-left:10px;">
                  <strong>${esc(c.code)} · ${esc(c.title)}：</strong>${mdInline(c.detail)}
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </section>
    `;

    document.querySelectorAll('#radar-sliders input[type="range"]').forEach(inp => {
      inp.addEventListener('input', e => {
        const dim = e.target.dataset.dim;
        const v = Number(e.target.value);
        userState.ratings[dim] = v;
        $('val-' + dim).textContent = v;
        $('radar-box').innerHTML = renderRadarSvg();
        const sorted = [...DATA.framework.gap_dimensions].map(d => ({
          dim: d,
          gap: d.chsmo_score - (userState.ratings[d.id] ?? d.gaokao_score)
        })).sort((a, b) => b.gap - a.gap).slice(0, 2);
        $('radar-advice').innerHTML = `<strong>当前最大认知缺口优先级：</strong>` +
          sorted.map((x, idx) => `${idx + 1}. <strong>${esc(x.dim.short_name)}</strong>（距加试标准差 ${Math.max(0, x.gap)} 分）— ${mdInline(x.dim.first_action)}`).join('<br>');
        typeset($('radar-advice'));
        saveState();
      });
    });

    $('reset-baseline').addEventListener('click', () => {
      userState.ratings = defaultRatings();
      saveState();
      renderOverview();
      toast('已恢复高考+轻度复赛初始基线');
    });
    $('export-progress').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(userState, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'math-olympiad-study-progress.json';
      a.click();
    });
    $('import-progress').addEventListener('change', async e => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const parsed = JSON.parse(await f.text());
        userState = { ...loadState(), ...parsed };
        saveState();
        renderOverview();
        toast('已导入学习进度');
      } catch {
        toast('导入失败：JSON 格式无效');
      }
    });
    document.querySelectorAll('[data-jump-topic]').forEach(b => b.addEventListener('click', () => setView('topics', { topicId: b.dataset.jumpTopic })));
    document.querySelectorAll('[data-tier-jump]').forEach(b => b.addEventListener('click', () => setView('workbench', { filters: { tier: b.dataset.tierJump, topic: '', contest: '', arch: '', status: '' } })));
    document.querySelectorAll('[data-plan-filter]').forEach(b => b.addEventListener('click', () => {
      const flt = JSON.parse(b.dataset.planFilter);
      setView('workbench', { filters: { topic: flt.topics?.[0] || '', tier: flt.tiers?.[0] || '', contest: '', arch: '', status: '' } });
    }));
    typeset($('view-root'));
  }

  // ========== VIEW 02: ROUTINES & DECISION TREES ==========
  function renderRoutines() {
    $('view-root').innerHTML = `
      <section>
        <div class="section-head">
          <div><p class="eyebrow">02 / PROBLEM ARCHETYPES &amp; DECISION TREES</p><h2>八大竞赛母题识别与“前 10 分钟破题决策树”</h2></div>
          <p class="lead">竞赛不是拼谁灵感多，而是拼谁有系统的“题眼识别 → 前 10 分钟试探 → 卡壳切换 → 严密性避坑”标准程序。</p>
        </div>

        <div class="card-grid-2">
          ${DATA.framework.archetypes.map(ar => {
            const cnt = DATA.stats.by_archetype[ar.id] || 0;
            return `
              <article class="panel" style="display:flex;flex-direction:column;gap:10px;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                  <span class="badge badge-teal">${esc(ar.code)}</span>
                  <button class="chip clickable" data-arch-jump="${esc(ar.id)}">查看关联 ${cnt} 道真题 →</button>
                </div>
                <h3 style="margin:0;">${mdInline(ar.name)}</h3>
                <div>
                  <strong style="font-size:12.5px;color:var(--green);">① 题眼信号（见到什么特征立刻匹配本母题）：</strong>
                  <ul style="margin:4px 0 0;padding-left:18px;font-size:13px;">${ar.cue_signals.map(s => `<li>${mdInline(s)}</li>`).join('')}</ul>
                </div>
                <div>
                  <strong style="font-size:12.5px;color:var(--teal);">② 前 10 分钟标准试探动作：</strong>
                  <ol style="margin:4px 0 0;padding-left:18px;font-size:13px;">${ar.first_moves.map(s => `<li>${mdInline(s)}</li>`).join('')}</ol>
                </div>
                <div class="callout" style="margin:4px 0;">
                  <strong>③ 卡壳切换路径：</strong>${mdInline(ar.fallback_switch)}
                </div>
                <div class="callout warn" style="margin:0;">
                  <strong>④ 证明严谨性陷阱：</strong>${mdInline(ar.rigor_trap)}
                </div>
                <div class="chips" style="margin-top:auto;">
                  ${ar.related_topics.map(tid => `<button class="chip clickable" data-jump-topic="${esc(tid)}">${esc(topicById.get(tid)?.title || tid)}</button>`).join('')}
                  ${ar.related_conclusions.map(cid => `<button class="chip clickable" data-jump-conc="${esc(cid)}">${esc(concById.get(cid)?.name?.split('（')[0] || cid)}</button>`).join('')}
                </div>
              </article>
            `;
          }).join('')}
        </div>
      </section>
    `;
    document.querySelectorAll('[data-arch-jump]').forEach(b => b.addEventListener('click', () => setView('workbench', { filters: { arch: b.dataset.archJump, topic: '', tier: '', contest: '' } })));
    document.querySelectorAll('[data-jump-topic]').forEach(b => b.addEventListener('click', () => setView('topics', { topicId: b.dataset.jumpTopic })));
    document.querySelectorAll('[data-jump-conc]').forEach(b => b.addEventListener('click', () => { activeConcTopic = ''; setView('conclusions'); setTimeout(() => document.getElementById('conc-' + b.dataset.jumpConc)?.scrollIntoView({ behavior: 'smooth' }), 60); }));
    typeset($('view-root'));
  }

  // ========== VIEW 03: SIX TOPICS & VIRTUAL GUIDES ==========
  function renderTopics() {
    const t = topicById.get(activeTopicId) || DATA.topics[0];
    const tStats = DATA.stats.by_topic[t.id] || { primary_total: 0, secondary_total: 0 };

    $('view-root').innerHTML = `
      <section>
        <div class="section-head">
          <div><p class="eyebrow">03 / SIX CORE MODULES &amp; VIRTUAL GUIDES</p><h2>六大专题讲义、三级能力矩阵与 15 道虚拟引导微例题</h2></div>
          <p class="lead">先做透每个专题的「虚拟引导微例题」，打通思维障碍后再点击下方真题编号进抽屉盲练。</p>
        </div>

        <div class="topics-layout">
          <aside class="topic-rail" aria-label="专题切换">
            ${DATA.topics.map(item => {
              const st = DATA.stats.by_topic[item.id] || { primary_total: 0 };
              return `<button class="topic-nav-btn ${item.id === t.id ? 'active' : ''}" data-select-topic="${esc(item.id)}">
                <span class="code">${esc(item.code)}</span>
                <span class="title">${esc(item.title)}</span>
                <span class="meta">主属 ${st.primary_total} 题 · ${item.virtual_guides.length} 道虚拟引导</span>
              </button>`;
            }).join('')}
          </aside>

          <div style="min-width:0;display:grid;gap:20px;">
            <div class="panel">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:14px;flex-wrap:wrap;">
                <div>
                  <p class="eyebrow">${esc(t.code)} · 主属 ${tStats.primary_total} 题 / 交叉 ${tStats.secondary_total} 题</p>
                  <h3 style="font-size:22px;margin:4px 0 6px;">${mdInline(t.title)}</h3>
                  <p class="muted" style="margin:0;">${mdInline(t.subtitle)}</p>
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                  ${(t.recommended_lab_ids || []).map(lid => `<button class="btn-ghost" data-jump-lab="${esc(lid)}">打开配套互动实验室 →</button>`).join('')}
                  <button class="btn" data-topic-wb="${esc(t.id)}">刷本专题全部 ${tStats.primary_total} 题 →</button>
                </div>
              </div>
              <div class="callout" style="margin-top:14px;">
                <strong>高考 → 复赛/决赛认知桥梁：</strong>${mdInline(t.gaokao_gap_bridge)}
              </div>
              <div class="chips">
                <span style="font-size:12px;color:var(--muted);align-self:center;">关联二级结论：</span>
                ${(t.recommended_conclusions || []).map(cid => `<button class="chip clickable" data-jump-conc="${esc(cid)}">${esc(concById.get(cid)?.name?.split('（')[0] || cid)}</button>`).join('')}
              </div>
            </div>

            <div class="panel">
              <h4>一、高考起点 → 联赛标准 → 决赛前沿（勾选已掌握子专题）</h4>
              <div class="data-table-wrap">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th style="width:44px;">掌握</th>
                      <th style="width:155px;">子专题</th>
                      <th>高考基线</th>
                      <th>CHSMO 联赛标准</th>
                      <th>CMO / IMO 前沿</th>
                      <th>高频盲区</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${t.syllabus_matrix.map(sub => {
                      const key = `${t.id}:${sub.code}`;
                      const checked = Boolean(userState.masteredSubtopics[key]);
                      return `<tr class="${checked ? 'row-mastered' : ''}">
                        <td><input type="checkbox" ${checked ? 'checked' : ''} data-master-sub="${esc(key)}" aria-label="标记${esc(sub.name)}已掌握"></td>
                        <td><span class="badge">${esc(sub.code)}</span><br><strong style="font-size:13px;">${mdInline(sub.name)}</strong><br><button class="chip clickable" style="margin-top:5px;" data-sub-wb="${esc(t.id)}:${esc(sub.code)}">练此子专题 →</button></td>
                        <td>${mdInline(sub.gaokao_baseline)}</td>
                        <td>${mdInline(sub.chsmo_standard)}<br><em style="font-size:12px;color:var(--teal);">方法：${mdInline(sub.key_methods)}</em></td>
                        <td>${mdInline(sub.cmo_frontier)}</td>
                        <td style="color:var(--crimson);">${mdInline(sub.common_blindspots)}</td>
                      </tr>`;
                    }).join('')}
                  </tbody>
                </table>
              </div>
            </div>

            <div class="panel">
              <h4>二、核心解题模型与真题直达</h4>
              <div class="card-grid-2">
                ${t.core_models.map(m => `
                  <article style="border:1px solid var(--line);padding:14px 16px;background:var(--paper);">
                    <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
                      <strong style="font-size:14.5px;">${mdInline(m.name)}</strong>
                      <span class="badge badge-teal">${esc(m.tier)}</span>
                    </div>
                    <p style="font-size:13px;margin:8px 0;"><strong>母型：</strong>${mdInline(m.prototype)}</p>
                    <ul style="margin:6px 0;padding-left:18px;font-size:12.5px;">${m.key_ideas.map(k => `<li>${mdInline(k)}</li>`).join('')}</ul>
                    <p style="font-size:12.5px;color:var(--muted);margin:6px 0;"><strong>与高考区别：</strong>${mdInline(m.evolution_from_gaokao)}</p>
                    <div class="chips">
                      ${m.sample_problem_ids.map(pid => {
                        const p = byId.get(pid);
                        return p ? `<button class="chip clickable" data-open-pid="${esc(pid)}">${esc(p.contest)} ${p.year} #${esc(p.number)} (${p.tier})</button>` : '';
                      }).join('')}
                    </div>
                  </article>
                `).join('')}
              </div>
            </div>

            <div>
              <h4 style="font-family:var(--serif);color:var(--green);margin:4px 0 12px;font-size:17px;">三、虚拟引导微例题（防挫败阶梯拆解 · 建议先独立思考 8 分钟）</h4>
              ${t.virtual_guides.map(vg => {
                const rev = userState.revealedHints[vg.id] || 0;
                return `
                  <article class="vguide-card" id="vg-${esc(vg.id)}">
                    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                      <strong style="font-size:16px;font-family:var(--serif);">${mdInline(vg.title)}</strong>
                      <span class="badge badge-amber">${esc(vg.difficulty)}</span>
                    </div>
                    <p style="font-size:12.5px;color:var(--teal);margin:4px 0;"><strong>瞄准断层：</strong>${mdInline(vg.target_gap)}</p>
                    <div class="vguide-statement">${mdInline(vg.statement)}</div>
                    <div class="hint-reveal-bar">
                      <button class="btn-ghost" data-reveal-next="${esc(vg.id)}" data-max="${vg.hints.length}">${rev < vg.hints.length ? `揭示第 ${rev + 1} 级引导提示 (${rev}/${vg.hints.length})` : `全部 ${vg.hints.length} 级提示已展开`}</button>
                      ${rev > 0 ? `<button class="btn-ghost" data-reveal-reset="${esc(vg.id)}">收起提示</button>` : ''}
                      <button class="btn-ghost" data-toggle-sol="${esc(vg.id)}">${rev >= 99 ? '收起完整拆解' : '展开完整分步推导'}</button>
                    </div>
                    ${vg.hints.slice(0, Math.min(rev, vg.hints.length)).map((h, i) => `
                      <div class="hint-step"><strong>引导提示 ${i + 1}：</strong>${mdInline(h)}</div>
                    `).join('')}
                    ${rev >= 99 ? `
                      <div style="margin-top:12px;">
                        ${vg.solution_steps.map((s, idx) => `
                          <div class="sol-step">
                            <strong>Step ${idx + 1} · ${mdInline(s.step)}</strong>
                            <div class="motiv">思考动机：${mdInline(s.motivation)}</div>
                            <div>${mdInline(s.detail)}</div>
                          </div>
                        `).join('')}
                        <div class="callout" style="margin-top:10px;"><strong>一针见血总结：</strong>${mdInline(vg.takeaway)}</div>
                        <div class="chips">
                          <span style="font-size:12px;color:var(--muted);align-self:center;">学完立刻挑战真实真题：</span>
                          ${vg.next_real_problem_ids.map(pid => {
                            const p = byId.get(pid);
                            return p ? `<button class="chip clickable" data-open-pid="${esc(pid)}">${esc(p.contest)} ${p.year} #${esc(p.number)} (${p.tier}) →</button>` : '';
                          }).join('')}
                        </div>
                      </div>
                    ` : ''}
                  </article>
                `;
              }).join('')}
            </div>
          </div>
        </div>
      </section>
    `;

    document.querySelectorAll('[data-select-topic]').forEach(b => b.addEventListener('click', () => { activeTopicId = b.dataset.selectTopic; renderTopics(); }));
    document.querySelectorAll('[data-master-sub]').forEach(cb => cb.addEventListener('change', () => {
      if (cb.checked) userState.masteredSubtopics[cb.dataset.masterSub] = true;
      else delete userState.masteredSubtopics[cb.dataset.masterSub];
      saveState();
      cb.closest('tr').classList.toggle('row-mastered', cb.checked);
    }));
    document.querySelectorAll('[data-topic-wb]').forEach(b => b.addEventListener('click', () => setView('workbench', { filters: { topic: b.dataset.topicWb, tier: '', contest: '', arch: '' } })));
    document.querySelectorAll('[data-sub-wb]').forEach(b => b.addEventListener('click', () => {
      const [tid] = b.dataset.subWb.split(':');
      setView('workbench', { filters: { topic: tid, tier: '', contest: '', arch: '' } });
    }));
    document.querySelectorAll('[data-jump-lab]').forEach(b => b.addEventListener('click', () => setView('labs', { labId: b.dataset.jumpLab })));
    document.querySelectorAll('[data-jump-conc]').forEach(b => b.addEventListener('click', () => { activeConcTopic = ''; setView('conclusions'); setTimeout(() => document.getElementById('conc-' + b.dataset.jumpConc)?.scrollIntoView({ behavior: 'smooth' }), 60); }));
    document.querySelectorAll('[data-open-pid]').forEach(b => b.addEventListener('click', () => openDrawer(b.dataset.openPid)));
    document.querySelectorAll('[data-reveal-next]').forEach(b => b.addEventListener('click', () => {
      const vid = b.dataset.revealNext;
      const max = Number(b.dataset.max);
      const cur = userState.revealedHints[vid] || 0;
      if (cur < max) userState.revealedHints[vid] = cur + 1;
      saveState();
      renderTopics();
    }));
    document.querySelectorAll('[data-reveal-reset]').forEach(b => b.addEventListener('click', () => {
      delete userState.revealedHints[b.dataset.revealReset];
      saveState();
      renderTopics();
    }));
    document.querySelectorAll('[data-toggle-sol]').forEach(b => b.addEventListener('click', () => {
      const vid = b.dataset.toggleSol;
      const cur = userState.revealedHints[vid] || 0;
      userState.revealedHints[vid] = cur >= 99 ? 0 : 99;
      saveState();
      renderTopics();
    }));
    typeset($('view-root'));
  }

  // ========== VIEW 04: SECONDARY CONCLUSIONS & FAILURE REDLINES ==========
  function renderConclusions() {
    const list = DATA.conclusions.filter(c => !activeConcTopic || c.topic_id === activeConcTopic);
    $('view-root').innerHTML = `
      <section>
        <div class="section-head">
          <div><p class="eyebrow">04 / SECONDARY CONCLUSIONS &amp; FAILURE BOUNDARIES</p><h2>二级结论、1 分钟反推骨架与“失效红线”手册</h2></div>
          <p class="lead">竞赛最忌“只背公式不看前提”。每条结论均配有一分钟第一性原理推导与真实考场高发错用反例。</p>
        </div>

        <div class="lab-tabs">
          <button class="btn-ghost ${!activeConcTopic ? 'active' : ''}" data-conc-topic="">全部 (${DATA.conclusions.length})</button>
          ${DATA.topics.map(t => {
            const cnt = DATA.conclusions.filter(c => c.topic_id === t.id).length;
            if (!cnt) return '';
            return `<button class="btn-ghost ${activeConcTopic === t.id ? 'active' : ''}" data-conc-topic="${esc(t.id)}">${esc(t.title.split('：')[0])} (${cnt})</button>`;
          }).join('')}
        </div>

        <div class="card-grid-2">
          ${list.map(c => `
            <article class="panel" id="conc-${esc(c.id)}" style="display:flex;flex-direction:column;gap:10px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <span class="tier-badge tier-${esc(c.tier)}">${esc(c.tier)}</span>
                <div style="display:flex;gap:6px;">
                  ${c.related_lab_id ? `<button class="chip clickable" data-jump-lab="${esc(c.related_lab_id)}">互动验证 →</button>` : ''}
                  <button class="chip clickable" data-conc-wb="${esc(c.id)}">关联真题 →</button>
                </div>
              </div>
              <h3 style="margin:0;">${mdInline(c.name)}</h3>
              <div style="background:var(--paper);border:1px solid var(--line);padding:10px 14px;overflow-x:auto;">${mdInline(c.formula_latex)}</div>
              <details>
                <summary style="cursor:pointer;color:var(--green);font-weight:600;font-size:13px;">点击展开 1 分钟现场反推骨架</summary>
                <p style="margin:8px 0 0;font-size:13px;background:var(--paper);padding:10px 12px;border:1px solid var(--line);">${mdInline(c.derivation_skeleton)}</p>
              </details>
              <p style="margin:0;font-size:13px;"><strong>识别题眼：</strong>${mdInline(c.when_to_use)}</p>
              <div class="callout warn" style="margin:0;">
                <strong>适用前提与失效红线：</strong>${mdInline(c.failure_boundaries)}
              </div>
              <p style="margin:auto 0 0;font-size:12.5px;color:var(--teal);border-top:1px solid var(--line);padding-top:8px;"><strong>即时小检：</strong>${mdInline(c.mini_check)}</p>
            </article>
          `).join('')}
        </div>
      </section>
    `;
    document.querySelectorAll('[data-conc-topic]').forEach(b => b.addEventListener('click', () => { activeConcTopic = b.dataset.concTopic; renderConclusions(); }));
    document.querySelectorAll('[data-jump-lab]').forEach(b => b.addEventListener('click', () => setView('labs', { labId: b.dataset.jumpLab })));
    document.querySelectorAll('[data-conc-wb]').forEach(b => b.addEventListener('click', () => {
      const cid = b.dataset.concWb;
      const conc = concById.get(cid);
      setView('workbench', { filters: { topic: conc?.topic_id || '', tier: '', contest: '', arch: '' } });
    }));
    typeset($('view-root'));
  }

  // ========== VIEW 05: INTERACTIVE MATHEMATICAL LABS ==========
  function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b]; } return a; }
  function phi(n) { let res = 0; for (let i = 1; i <= n; i++) if (gcd(i, n) === 1) res++; return res; }
  function vp(val, p) { if (val === 0) return 99; let c = 0; let x = Math.abs(val); while (x % p === 0) { c++; x = Math.floor(x / p); } return c; }

  function renderLabNT(container) {
    let modN = 13, baseA = 2;
    let lteP = 3, lteA = 7, lteB = 1; // 3 | 7-1

    container.innerHTML = `
      <div class="card-grid-2">
        <div class="panel">
          <h3>Part A · 同余幂次轨道与原根罗盘（\\(\\mathbb{Z}/n\\mathbb{Z}\\)）</h3>
          <p class="muted">观察 \\(1 \\to a \\to a^2 \\to a^3 \\pmod n\\) 在圆周上的生成轨道，直观理解阶 \\(\\mathrm{ord}_n(a)\\) 与原根条件。</p>
          <div style="display:flex;gap:12px;flex-wrap:wrap;margin:10px 0;">
            <label style="font-size:12.5px;">模数 \\(n\\)：
              <select id="nt-mod">${[7, 10, 11, 12, 13, 15, 17, 18, 19].map(x => `<option value="${x}" ${x === modN ? 'selected' : ''}>${x}</option>`).join('')}</select>
            </label>
            <label style="font-size:12.5px;">底数 \\(a\\)：
              <input id="nt-base" type="number" min="1" max="30" value="${baseA}" style="width:70px;padding:4px 6px;">
            </label>
          </div>
          <svg id="nt-wheel" class="lab-svg" viewBox="0 0 380 340"></svg>
          <div id="nt-readout" class="lab-readout"></div>
        </div>

        <div class="panel">
          <h3>Part B · LTE 升幂引理与 \\(p=2\\) 陷阱实验</h3>
          <p class="muted">对比奇素数 \\(v_p(a^n-b^n)=v_p(a-b)+v_p(n)\\) 与 \\(p=2\\)（当 \\(4\\nmid a-b\\) 时的跳变）。</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin:10px 0;">
            <label style="font-size:12.5px;">素数 \\(p\\)：
              <select id="lte-p">
                <option value="3" selected>p = 3（奇素数，默认 a=7, b=1）</option>
                <option value="5">p = 5（奇素数，默认 a=11, b=1）</option>
                <option value="2">p = 2 陷阱模式（a=3, b=1，4 ∤ a-b）</option>
              </select>
            </label>
          </div>
          <svg id="lte-chart" class="lab-svg" viewBox="0 0 420 280"></svg>
          <div id="lte-readout" class="lab-readout"></div>
        </div>
      </div>
    `;

    function drawWheel() {
      const n = Number($('nt-mod').value);
      const a = ((Number($('nt-base').value) % n) + n) % n;
      const svg = $('nt-wheel');
      const cx = 190, cy = 170, R = 128;
      const g = gcd(a, n);
      const pVal = phi(n);

      const orbit = [1 % n];
      const seen = new Set([1 % n]);
      let cur = 1 % n;
      for (let k = 1; k <= n + 1; k++) {
        cur = (cur * a) % n;
        orbit.push(cur);
        if (seen.has(cur)) break;
        seen.add(cur);
      }
      const isCoprime = g === 1;
      const ord = isCoprime ? orbit.length - 1 : null;
      const isPrimRoot = isCoprime && ord === pVal;

      const pt = val => {
        const ang = -Math.PI / 2 + (2 * Math.PI * val) / n;
        return [cx + R * Math.cos(ang), cy + R * Math.sin(ang)];
      };

      let edges = '';
      for (let i = 0; i < orbit.length - 1; i++) {
        const [x1, y1] = pt(orbit[i]);
        const [x2, y2] = pt(orbit[i + 1]);
        edges += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${isPrimRoot ? '#185b4b' : '#0f5c63'}" stroke-width="2" stroke-opacity="0.75"/>`;
      }
      let nodes = '';
      for (let i = 0; i < n; i++) {
        const [x, y] = pt(i);
        const inOrb = orbit.includes(i);
        const fill = i === 1 ? '#9a5b13' : (inOrb ? '#185b4b' : '#fffef9');
        const txt = inOrb || i === 1 ? '#fffef9' : '#172d2c';
        nodes += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="13" fill="${fill}" stroke="#185b4b" stroke-width="1.3"/>
                  <text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" font-size="11" fill="${txt}" font-weight="600">${i}</text>`;
      }
      svg.innerHTML = `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="#d9e0d7" stroke-dasharray="3 3"/>${edges}${nodes}`;
      $('nt-readout').innerHTML =
        `gcd(${a}, ${n}) = ${g} | φ(${n}) = ${pVal} | ` +
        (isCoprime
          ? `ord_${n}(${a}) = ${ord} ${isPrimRoot ? '★ 原根（遍历全体互素剩余类！）' : `(整除 φ(${n})=${pVal})`}`
          : `不互素，无阶（轨道进入周期吸收态）`) +
        `<br>幂次序列 mod ${n}: ${orbit.slice(0, 14).join(' → ')}${orbit.length > 14 ? ' …' : ''}`;
    }

    function drawLTE() {
      const p = Number($('lte-p').value);
      if (p === 3) { lteA = 7; lteB = 1; }
      else if (p === 5) { lteA = 11; lteB = 1; }
      else { lteA = 3; lteB = 1; }

      const bars = [];
      const baseVp = vp(lteA - lteB, p);
      for (let n = 1; n <= 16; n++) {
        // Compute exact v_p(a^n - b^n) using BigInt
        const diff = (BigInt(lteA) ** BigInt(n)) - (BigInt(lteB) ** BigInt(n));
        let val = 0;
        let d = diff < 0n ? -diff : diff;
        const bp = BigInt(p);
        while (d > 0n && d % bp === 0n) { val++; d /= bp; }
        const naiveOdd = baseVp + vp(n, p);
        bars.push({ n, val, naiveOdd });
      }
      const svg = $('lte-chart');
      const maxH = 8;
      let html = `<line x1="36" y1="230" x2="405" y2="230" stroke="#586661" stroke-width="1"/>`;
      bars.forEach((b, idx) => {
        const x = 44 + idx * 22;
        const h = (b.val / maxH) * 180;
        const y = 230 - h;
        const mismatch = b.val !== b.naiveOdd;
        html += `<rect x="${x}" y="${y}" width="15" height="${h}" fill="${mismatch ? '#9b2c2c' : '#185b4b'}"/>
                 <text x="${x + 7.5}" y="${y - 5}" text-anchor="middle" font-size="10" fill="${mismatch ? '#9b2c2c' : '#172d2c'}" font-weight="700">${b.val}</text>
                 <text x="${x + 7.5}" y="246" text-anchor="middle" font-size="10" fill="#586661">${b.n}</text>`;
      });
      html += `<text x="220" y="266" text-anchor="middle" font-size="11" fill="#586661">指数 n = 1 … 16（柱高为真实 v_${p}(${lteA}^n - ${lteB}^n)）</text>`;
      svg.innerHTML = html;
      $('lte-readout').innerHTML = p === 2
        ? `⚠️ 红色柱表示若错用奇素数公式 v_2(3-1)+v_2(n)=1+v_2(n) 将低估 1！因为 n 为偶数时 4∤(3-1)，真实公式为 v_2(a-b)+v_2(a+b)+v_2(n)-1 = 2 + v_2(n)。`
        : `p=${p}, a=${lteA}, b=${lteB}：满足 p|(a-b)，v_${p}(a^n-b^n) = ${baseVp} + v_${p}(n) 完全精准匹配每根柱高！`;
    }

    $('nt-mod').addEventListener('change', drawWheel);
    $('nt-base').addEventListener('input', drawWheel);
    $('lte-p').addEventListener('change', drawLTE);
    drawWheel();
    drawLTE();
  }

  function renderLabGeo(container) {
    let mode = 'inversion';
    let invShape = 'line_not_O';
    let dragP = { x: 265, y: 125 };
    let angles = { A: -1.15, B: 2.35, C: 0.72 }; // on circumcircle
    let draggingKey = null;

    container.innerHTML = `
      <div class="lab-grid">
        <div class="lab-controls">
          <label>几何模型切换
            <select id="geo-mode">
              <option value="inversion">圆反演变换（OP · OP' = R²）</option>
              <option value="chicken">鸡爪定理（MB = MC = MI = MI_A）</option>
            </select>
          </label>
          <div id="geo-subctrl"></div>
          <p class="muted" style="margin:0;font-size:12.5px;">直接在右侧画板上按住红点或顶点拖动，所有几何像与长度等式会实时重算。</p>
        </div>
        <div class="lab-canvas-box">
          <svg id="geo-svg" class="lab-svg" viewBox="0 0 560 390"></svg>
          <div id="geo-readout" class="lab-readout"></div>
        </div>
      </div>
    `;

    function updateSubctrl() {
      $('geo-subctrl').innerHTML = mode === 'inversion'
        ? `<label>被反演图形
            <select id="geo-shape">
              <option value="line_not_O" ${invShape === 'line_not_O' ? 'selected' : ''}>不过中心 O 的直线 → 过 O 的圆</option>
              <option value="circle_through_O" ${invShape === 'circle_through_O' ? 'selected' : ''}>经过中心 O 的圆 → 不过 O 的直线</option>
              <option value="circle_not_O" ${invShape === 'circle_not_O' ? 'selected' : ''}>不过中心 O 的圆 → 另一个不过 O 的圆</option>
            </select>
          </label>`
        : `<p style="font-size:12.5px;margin:0;color:var(--green);">拖动圆周上的 A、B、C 三点，观察弧中点 M 构成的蓝色鸡爪圆如何始终锁定 B、I、C 与 A-旁心 I_A。</p>`;
      $('geo-shape')?.addEventListener('change', e => { invShape = e.target.value; drawGeo(); });
    }

    function drawGeo() {
      const svg = $('geo-svg');
      if (mode === 'inversion') {
        const Ox = 200, Oy = 195, R = 95;
        const dx = dragP.x - Ox, dy = dragP.y - Oy;
        const op = Math.max(18, Math.hypot(dx, dy));
        const ux = dx / op, uy = dy / op;
        const opPrime = (R * R) / op;
        const Px = Ox + op * ux, Py = Oy + op * uy;
        const Ppx = Ox + opPrime * ux, Ppy = Oy + opPrime * uy;

        // Sample points on chosen figure and invert each point
        const pts = [];
        for (let i = 0; i <= 120; i++) {
          let gx, gy;
          if (invShape === 'line_not_O') {
            gx = Ox + 145;
            gy = Oy - 260 + (520 * i) / 120;
          } else if (invShape === 'circle_through_O') {
            const th = (2 * Math.PI * i) / 120;
            const cr = 75;
            gx = Ox + cr + cr * Math.cos(th);
            gy = Oy + cr * Math.sin(th);
          } else {
            const th = (2 * Math.PI * i) / 120;
            const cr = 52;
            gx = Ox + 138 + cr * Math.cos(th);
            gy = Oy + cr * Math.sin(th);
          }
          const d = Math.hypot(gx - Ox, gy - Oy);
          if (d < 3) continue;
          const dp = (R * R) / d;
          const ix = Ox + dp * ((gx - Ox) / d);
          const iy = Oy + dp * ((gy - Oy) / d);
          pts.push({ gx, gy, ix, iy });
        }

        const origPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.gx.toFixed(1)},${p.gy.toFixed(1)}`).join(' ');
        const invPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.ix.toFixed(1)},${p.iy.toFixed(1)}`).join(' ');

        svg.innerHTML = `
          <circle cx="${Ox}" cy="${Oy}" r="${R}" fill="none" stroke="#b8c5b6" stroke-width="1.5" stroke-dasharray="5 4"/>
          <path d="${origPath}" fill="none" stroke="#0f5c63" stroke-width="2.2"/>
          <path d="${invPath}" fill="none" stroke="#9a5b13" stroke-width="2.4"/>
          <line x1="${Ox}" y1="${Oy}" x2="${Math.max(Px, Ppx).toFixed(1)}" y2="${(Math.hypot(Px-Ox,Py-Oy) > Math.hypot(Ppx-Ox,Ppy-Oy) ? Py : Ppy).toFixed(1)}" stroke="#586661" stroke-dasharray="3 3"/>
          <circle cx="${Ox}" cy="${Oy}" r="4.5" fill="#172d2c"/>
          <text x="${Ox - 16}" y="${Oy + 16}" font-size="12" font-weight="700">O</text>
          <circle cx="${Ppx.toFixed(1)}" cy="${Ppy.toFixed(1)}" r="5.5" fill="#9a5b13"/>
          <text x="${(Ppx + 8).toFixed(1)}" y="${(Ppy - 8).toFixed(1)}" font-size="12" font-weight="700" fill="#9a5b13">P'</text>
          <circle cx="${Px.toFixed(1)}" cy="${Py.toFixed(1)}" r="8" fill="#9b2c2c" stroke="#fff" stroke-width="2" style="cursor:grab"/>
          <text x="${(Px + 10).toFixed(1)}" y="${(Py - 10).toFixed(1)}" font-size="12" font-weight="700" fill="#9b2c2c">P (拖动)</text>
        `;
        $('geo-readout').innerHTML =
          `反演半径 R = ${R} (R² = ${R * R}) | OP = ${op.toFixed(1)} | OP' = ${opPrime.toFixed(1)} | OP·OP' = ${(op * opPrime).toFixed(1)}<br>` +
          `<span style="color:#0f5c63">■ 青线：原图形</span> &nbsp;&nbsp; <span style="color:#9a5b13">■ 琥珀线：反演像</span>`;
      } else {
        const Ox = 250, Oy = 195, R = 135;
        const pt = ang => ({ x: Ox + R * Math.cos(ang), y: Oy + R * Math.sin(ang) });
        const A = pt(angles.A), B = pt(angles.B), C = pt(angles.C);
        const a = Math.hypot(B.x - C.x, B.y - C.y);
        const b = Math.hypot(A.x - C.x, A.y - C.y);
        const c = Math.hypot(A.x - B.x, A.y - B.y);
        const peri = a + b + c;
        const I = { x: (a * A.x + b * B.x + c * C.x) / peri, y: (a * A.y + b * B.y + c * C.y) / peri };
        const exDen = b + c - a;
        const Ia = Math.abs(exDen) > 1e-3
          ? { x: (-a * A.x + b * B.x + c * C.x) / exDen, y: (-a * A.y + b * B.y + c * C.y) / exDen }
          : I;

        // M is the intersection of ray AI with circumcircle (arc BC not containing A)
        const ux = I.x - A.x, uy = I.y - A.y;
        const ulen = Math.hypot(ux, uy) || 1;
        const dx = ux / ulen, dy = uy / ulen;
        const proj = 2 * ((Ox - A.x) * dx + (Oy - A.y) * dy);
        const M = { x: A.x + proj * dx, y: A.y + proj * dy };
        const mr = Math.hypot(M.x - B.x, M.y - B.y);

        svg.innerHTML = `
          <circle cx="${Ox}" cy="${Oy}" r="${R}" fill="none" stroke="#b8c5b6" stroke-width="1.5"/>
          <circle cx="${M.x.toFixed(1)}" cy="${M.y.toFixed(1)}" r="${mr.toFixed(1)}" fill="rgba(15,92,99,0.06)" stroke="#0f5c63" stroke-width="1.6" stroke-dasharray="5 4"/>
          <polygon points="${A.x.toFixed(1)},${A.y.toFixed(1)} ${B.x.toFixed(1)},${B.y.toFixed(1)} ${C.x.toFixed(1)},${C.y.toFixed(1)}" fill="none" stroke="#172d2c" stroke-width="2"/>
          <line x1="${A.x.toFixed(1)}" y1="${A.y.toFixed(1)}" x2="${Ia.x.toFixed(1)}" y2="${Ia.y.toFixed(1)}" stroke="#9a5b13" stroke-width="1.4" stroke-dasharray="3 3"/>
          <line x1="${M.x.toFixed(1)}" y1="${M.y.toFixed(1)}" x2="${B.x.toFixed(1)}" y2="${B.y.toFixed(1)}" stroke="#0f5c63" stroke-width="1.3"/>
          <line x1="${M.x.toFixed(1)}" y1="${M.y.toFixed(1)}" x2="${C.x.toFixed(1)}" y2="${C.y.toFixed(1)}" stroke="#0f5c63" stroke-width="1.3"/>
          ${[['M', M, '#0f5c63'], ['I', I, '#185b4b'], ['I_A', Ia, '#9a5b13']].map(([lbl, p, col]) =>
            `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="${col}"/><text x="${(p.x+7).toFixed(1)}" y="${(p.y-6).toFixed(1)}" font-size="11.5" font-weight="700" fill="${col}">${lbl}</text>`
          ).join('')}
          ${[['A', A], ['B', B], ['C', C]].map(([lbl, p]) =>
            `<circle data-drag-v="${lbl}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="7.5" fill="#9b2c2c" stroke="#fff" stroke-width="2" style="cursor:grab"/><text x="${(p.x+9).toFixed(1)}" y="${(p.y-8).toFixed(1)}" font-size="12" font-weight="700" fill="#9b2c2c">${lbl}</text>`
          ).join('')}
        `;
        $('geo-readout').innerHTML =
          `MB = ${mr.toFixed(2)} | MC = ${Math.hypot(M.x - C.x, M.y - C.y).toFixed(2)} | ` +
          `MI = ${Math.hypot(M.x - I.x, M.y - I.y).toFixed(2)} | MI_A = ${Math.hypot(M.x - Ia.x, M.y - Ia.y).toFixed(2)}（四段严格相等！）`;
      }
    }

    const svgEl = $('geo-svg');
    function svgCoord(evt) {
      const rect = svgEl.getBoundingClientRect();
      return {
        x: ((evt.clientX - rect.left) / rect.width) * 560,
        y: ((evt.clientY - rect.top) / rect.height) * 390
      };
    }
    svgEl.addEventListener('pointerdown', e => {
      if (mode === 'inversion') { draggingKey = 'P'; svgEl.setPointerCapture(e.pointerId); }
      else if (e.target.dataset.dragV) { draggingKey = e.target.dataset.dragV; svgEl.setPointerCapture(e.pointerId); }
    });
    svgEl.addEventListener('pointermove', e => {
      if (!draggingKey) return;
      const pt = svgCoord(e);
      if (mode === 'inversion') {
        dragP = { x: Math.max(20, Math.min(540, pt.x)), y: Math.max(20, Math.min(370, pt.y)) };
      } else {
        angles[draggingKey] = Math.atan2(pt.y - 195, pt.x - 250);
      }
      drawGeo();
    });
    svgEl.addEventListener('pointerup', () => { draggingKey = null; });
    $('geo-mode').addEventListener('change', e => { mode = e.target.value; updateSubctrl(); drawGeo(); });
    updateSubctrl();
    drawGeo();
  }

  function renderLabTangent(container) {
    const funcs = {
      valid_upper: {
        name: '成立典例：f(x) = x/(x²+2) 在 x₀=1（全区间上界 ≤ 1）',
        f: x => x / (x * x + 2),
        fp: 1 / 9,
        f1: 1 / 3,
        dir: 'upper',
        formula: 'f(x) - (1/3 + (x-1)/9) = -(x-1)²(x+4)/(9(x²+2)) ≤ 0'
      },
      invalid_trap: {
        name: '高危反例：f(x) = x/(x²+0.5) 在 x₀=1（近边界处切线被反超！）',
        f: x => x / (x * x + 0.5),
        fp: (0.5 - 1) / (1.5 * 1.5),
        f1: 1 / 1.5,
        dir: 'upper',
        formula: 'x₀=1 处局部凹，但靠近 x→0 时曲线穿破切线下方！试拖动 a 接近 0.1！'
      }
    };
    let key = 'invalid_trap', aVal = 0.25, bVal = 1.35;

    container.innerHTML = `
      <div class="lab-grid">
        <div class="lab-controls">
          <label>选择切线法测试函数（固定 a + b + c = 3）
            <select id="tan-fn">${Object.entries(funcs).map(([k, v]) => `<option value="${k}" ${k === key ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select>
          </label>
          <label>调节变量 a：<span id="tan-a-lbl">${aVal.toFixed(2)}</span>
            <input id="tan-a" type="range" min="0.05" max="2.8" step="0.05" value="${aVal}">
          </label>
          <label>调节变量 b：<span id="tan-b-lbl">${bVal.toFixed(2)}</span>
            <input id="tan-b" type="range" min="0.05" max="2.8" step="0.05" value="${bVal}">
          </label>
          <p class="muted" style="font-size:12.5px;margin:0;">系统自动令 c = 3 - a - b（超界时自动回缩 b）。观察红色警示区与曲线穿过切线的精确位置！</p>
        </div>
        <div class="lab-canvas-box">
          <svg id="tan-svg" class="lab-svg" viewBox="0 0 540 340"></svg>
          <div id="tan-readout" class="lab-readout"></div>
        </div>
      </div>
    `;

    function drawTan() {
      const fn = funcs[key];
      if (aVal + bVal >= 2.95) bVal = Math.max(0.05, 2.95 - aVal);
      const cVal = Math.max(0.05, 3 - aVal - bVal);
      $('tan-a-lbl').textContent = aVal.toFixed(2);
      $('tan-b-lbl').textContent = bVal.toFixed(2);
      $('tan-b').value = bVal.toFixed(2);

      const xToPx = x => 45 + (x / 3.0) * 465;
      const yToPy = y => 295 - (y / 0.85) * 245;

      let curve = '', tanPts = '', danger = '';
      for (let i = 1; i <= 150; i++) {
        const x = (3.0 * i) / 150;
        const y = fn.f(x);
        const yt = fn.f1 + fn.fp * (x - 1);
        curve += `${i === 1 ? 'M' : 'L'}${xToPx(x).toFixed(1)},${yToPy(y).toFixed(1)} `;
        tanPts += `${i === 1 ? 'M' : 'L'}${xToPx(x).toFixed(1)},${yToPy(yt).toFixed(1)} `;
        if (y > yt + 1e-4) {
          danger += `<circle cx="${xToPx(x).toFixed(1)}" cy="${yToPy(y).toFixed(1)}" r="2" fill="#9b2c2c"/>`;
        }
      }

      const pts = [['a', aVal], ['b', bVal], ['c', cVal]];
      const sumF = fn.f(aVal) + fn.f(bVal) + fn.f(cVal);
      const bound = 3 * fn.f1;
      const violated = sumF > bound + 1e-6;

      $('tan-svg').innerHTML = `
        <line x1="45" y1="295" x2="515" y2="295" stroke="#586661" stroke-width="1"/>
        <line x1="45" y1="30" x2="45" y2="295" stroke="#586661" stroke-width="1"/>
        <path d="${tanPts}" fill="none" stroke="#9a5b13" stroke-width="1.8" stroke-dasharray="5 4"/>
        <path d="${curve}" fill="none" stroke="#185b4b" stroke-width="2.5"/>
        ${danger}
        ${pts.map(([lbl, xv]) => {
          const px = xToPx(xv), py = yToPy(fn.f(xv));
          return `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="6" fill="#0f5c63" stroke="#fff" stroke-width="1.5"/>
                  <text x="${px.toFixed(1)}" y="${(py - 10).toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="700">${lbl}=${xv.toFixed(2)}</text>`;
        }).join('')}
      `;
      $('tan-readout').innerHTML =
        `f(a)+f(b)+f(c) = ${sumF.toFixed(4)} vs 3·f(1) = ${bound.toFixed(4)} → ` +
        `<strong style="color:${violated ? '#9b2c2c' : '#185b4b'}">${violated ? '✗ 反例出现！超出切线放缩上界' : '✓ 当前点满足切线不等式'}</strong><br>` +
        `${fn.formula}`;
    }

    $('tan-fn').addEventListener('change', e => { key = e.target.value; drawTan(); });
    $('tan-a').addEventListener('input', e => { aVal = Number(e.target.value); drawTan(); });
    $('tan-b').addEventListener('input', e => { bVal = Number(e.target.value); drawTan(); });
    drawTan();
  }

  function renderLabComb(container) {
    let size = 6, colorMode = 2;
    let removed = new Set(['0,0', '5,5']);
    let nVerts = 7, rParts = 2;

    container.innerHTML = `
      <div class="card-grid-2">
        <div class="panel">
          <h3>Part A · 缺角棋盘 2/3-染色不变量实验</h3>
          <p class="muted">点击任意方格挖去/恢复，实时检查是否满足 \\(1\\times 2\\) 骨牌（2染色）或 \\(1\\times 3\\) 直条（3染色）的颜色计数必要条件。</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin:10px 0;">
            <label style="font-size:12.5px;">棋盘：
              <select id="comb-size"><option value="6" selected>6×6</option><option value="8">8×8</option></select>
            </label>
            <label style="font-size:12.5px;">骨牌与染色：
              <select id="comb-cm">
                <option value="2" selected>1×2 骨牌（黑白 2 染色）</option>
                <option value="3">1×3 直条（对角 3 染色）</option>
              </select>
            </label>
            <button class="btn-ghost" id="comb-clear">清空挖空</button>
          </div>
          <svg id="comb-grid-svg" class="lab-svg" viewBox="0 0 340 340"></svg>
          <div id="comb-grid-readout" class="lab-readout"></div>
        </div>

        <div class="panel">
          <h3>Part B · Turán 极图 \\(T(n, r)\\) 生成器（无 \\(K_{r+1}\\) 最大边数）</h3>
          <p class="muted">构造不含 \\((r+1)\\)-团的完全平衡 \\(r\\)-部图，对比离散极图边数与连续 Turán 公式上界。</p>
          <div style="display:flex;gap:12px;flex-wrap:wrap;margin:10px 0;">
            <label style="font-size:12.5px;">顶点数 \\(n\\)：<span id="tur-n-lbl">${nVerts}</span>
              <input id="tur-n" type="range" min="4" max="12" value="${nVerts}">
            </label>
            <label style="font-size:12.5px;">禁用子图：
              <select id="tur-r">
                <option value="2" selected>无三角形 K₃ (r=2, Mantel)</option>
                <option value="3">无 K₄ (r=3)</option>
                <option value="4">无 K₅ (r=4)</option>
              </select>
            </label>
          </div>
          <svg id="turan-svg" class="lab-svg" viewBox="0 0 360 320"></svg>
          <div id="turan-readout" class="lab-readout"></div>
        </div>
      </div>
    `;

    function drawBoard() {
      const svg = $('comb-grid-svg');
      const pad = 20, cell = (340 - 2 * pad) / size;
      const palette = colorMode === 2 ? ['#fffef9', '#2b4f4a'] : ['#fffef9', '#94b8ad', '#2b4f4a'];
      const counts = Array(colorMode).fill(0);
      let html = '';
      for (let i = 0; i < size; i++) {
        for (let j = 0; j < size; j++) {
          const key = `${i},${j}`;
          const isRem = removed.has(key);
          const c = (i + j) % colorMode;
          if (!isRem) counts[c]++;
          const x = pad + j * cell, y = pad + i * cell;
          html += `<rect data-cell="${key}" x="${x}" y="${y}" width="${cell}" height="${cell}" fill="${isRem ? '#e7d5d5' : palette[c]}" stroke="#97a69b" stroke-width="1" style="cursor:pointer"/>`;
          if (isRem) {
            html += `<line x1="${x + 4}" y1="${y + 4}" x2="${x + cell - 4}" y2="${y + cell - 4}" stroke="#9b2c2c" stroke-width="2" pointer-events="none"/>`;
          }
        }
      }
      svg.innerHTML = html;
      const eq = counts.every(v => v === counts[0]);
      $('comb-grid-readout').innerHTML =
        `剩余 ${counts.reduce((a, b) => a + b, 0)} 格 | 各色计数 = (${counts.join(', ')}) → ` +
        `<strong style="color:${eq ? '#185b4b' : '#9b2c2c'}">${eq ? '✓ 满足染色守恒必要条件（可进一步试构）' : '✗ 各色不等，绝对无法完全覆盖！'}</strong>`;
    }

    function drawTuran() {
      const svg = $('turan-svg');
      const cx = 180, cy = 160, R = 118;
      const partColors = ['#185b4b', '#0f5c63', '#9a5b13', '#9b2c2c'];
      const parts = Array.from({ length: nVerts }, (_, i) => i % rParts);
      const pts = Array.from({ length: nVerts }, (_, i) => {
        const ang = -Math.PI / 2 + (2 * Math.PI * i) / nVerts;
        return { x: cx + R * Math.cos(ang), y: cy + R * Math.sin(ang), p: parts[i] };
      });
      let edges = '', edgeCount = 0;
      for (let i = 0; i < nVerts; i++) {
        for (let j = i + 1; j < nVerts; j++) {
          if (pts[i].p !== pts[j].p) {
            edgeCount++;
            edges += `<line x1="${pts[i].x.toFixed(1)}" y1="${pts[i].y.toFixed(1)}" x2="${pts[j].x.toFixed(1)}" y2="${pts[j].y.toFixed(1)}" stroke="#8aa399" stroke-width="1.2"/>`;
          }
        }
      }
      const nodes = pts.map((pt, i) =>
        `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="10" fill="${partColors[pt.p]}" stroke="#fff" stroke-width="1.5"/>` +
        `<text x="${pt.x.toFixed(1)}" y="${pt.y.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" font-size="10" fill="#fff" font-weight="700">${i + 1}</text>`
      ).join('');
      svg.innerHTML = edges + nodes;
      const formulaBound = Math.floor(((rParts - 1) / (2 * rParts)) * nVerts * nVerts);
      $('tur-n-lbl').textContent = nVerts;
      $('turan-readout').innerHTML =
        `极图 T(${nVerts}, ${rParts}) 精确边数 = <strong>${edgeCount}</strong> | 连续公式上界 ⌊(${rParts - 1}/${2 * rParts})n²⌋ = ${formulaBound}` +
        (edgeCount < formulaBound ? ' （注意：r∤n 时精确极图比连续公式更紧！）' : '');
    }

    $('comb-grid-svg').addEventListener('click', e => {
      const k = e.target.dataset.cell;
      if (!k) return;
      if (removed.has(k)) removed.delete(k); else removed.add(k);
      drawBoard();
    });
    $('comb-size').addEventListener('change', e => { size = Number(e.target.value); removed = new Set(['0,0', `${size - 1},${size - 1}`]); drawBoard(); });
    $('comb-cm').addEventListener('change', e => { colorMode = Number(e.target.value); drawBoard(); });
    $('comb-clear').addEventListener('click', () => { removed = new Set(); drawBoard(); });
    $('tur-n').addEventListener('input', e => { nVerts = Number(e.target.value); drawTuran(); });
    $('tur-r').addEventListener('change', e => { rParts = Number(e.target.value); drawTuran(); });
    drawBoard();
    drawTuran();
  }

  function renderLabs() {
    const labs = [
      { id: 'lab_nt', title: 'Lab 1 · 同余时钟与 LTE 升幂' },
      { id: 'lab_geo', title: 'Lab 2 · 反演变换与鸡爪定理' },
      { id: 'lab_tangent', title: 'Lab 3 · 切线法边界反转' },
      { id: 'lab_comb', title: 'Lab 4 · 棋盘染色与 Turán 极图' }
    ];
    $('view-root').innerHTML = `
      <section>
        <div class="section-head">
          <div><p class="eyebrow">05 / INTERACTIVE MATHEMATICAL LABS</p><h2>互动数学实验与几何/数论可视化画板</h2></div>
          <p class="lead">直觉先于符号。拖动几何点、改变模数与系数，先“看见”不变量与失效反例，再进题库做严格证明。</p>
        </div>
        <div class="lab-tabs">
          ${labs.map(l => `<button class="btn-ghost ${l.id === activeLabId ? 'active' : ''}" data-select-lab="${esc(l.id)}">${esc(l.title)}</button>`).join('')}
        </div>
        <div id="lab-stage"></div>
      </section>
    `;
    document.querySelectorAll('[data-select-lab]').forEach(b => b.addEventListener('click', () => { activeLabId = b.dataset.selectLab; renderLabs(); }));
    const stage = $('lab-stage');
    if (activeLabId === 'lab_nt') renderLabNT(stage);
    else if (activeLabId === 'lab_geo') renderLabGeo(stage);
    else if (activeLabId === 'lab_tangent') renderLabTangent(stage);
    else renderLabComb(stage);
    typeset($('view-root'));
  }

  // ========== VIEW 06: 240-PROBLEM WORKBENCH ==========
  function renderWorkbench() {
    const filtered = DATA.problems.filter(p => {
      const st = userState.statuses[p.id] || 'unstarted';
      if (wbFilters.topic && p.primary_topic !== wbFilters.topic && !p.secondary_topics.includes(wbFilters.topic)) return false;
      if (wbFilters.tier && p.tier !== wbFilters.tier) return false;
      if (wbFilters.contest && p.contest !== wbFilters.contest) return false;
      if (wbFilters.arch && !p.archetypes.includes(wbFilters.arch)) return false;
      if (wbFilters.status && st !== wbFilters.status) return false;
      if (wbFilters.teachingOnly && !p.has_teaching) return false;
      if (wbFilters.q) {
        const hay = [p.id, p.title, p.contest, p.year, p.subtopic_name, p.study_note, ...(p.tags || []), ...(p.teaching_topics || [])].join(' ').toLowerCase();
        if (!hay.includes(wbFilters.q.toLowerCase())) return false;
      }
      return true;
    });

    const PAGE_SIZE = 18;
    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    wbFilters.page = Math.min(wbFilters.page, totalPages);
    const slice = filtered.slice((wbFilters.page - 1) * PAGE_SIZE, wbFilters.page * PAGE_SIZE);

    $('view-root').innerHTML = `
      <section>
        <div class="section-head">
          <div><p class="eyebrow">06 / 240-PROBLEM TIERED WORKBENCH</p><h2>240 道高中真题阶梯刷题工作台（CHSMO / CMO / EGMO / IMO）</h2></div>
          <p class="lead">按专题、L1–L4 阶梯、母题套路与训练状态筛选；点击任意题目进入防剧透训练抽屉，或一键跳转 Math Atlas 原卷页。</p>
        </div>

        <div class="filters-bar">
          <label class="search-box">检索<input id="wb-q" type="search" value="${esc(wbFilters.q)}" placeholder="搜索年份、竞赛、专题、方法、易错点…"></label>
          <label>专题<select id="wb-topic"><option value="">全部 6 大专题</option>${DATA.topics.map(t => `<option value="${esc(t.id)}" ${wbFilters.topic === t.id ? 'selected' : ''}>${esc(t.title.split('：')[0])}</option>`).join('')}</select></label>
          <label>阶梯<select id="wb-tier"><option value="">全部 L1–L4</option>${['L1', 'L2', 'L3', 'L4'].map(x => `<option value="${x}" ${wbFilters.tier === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
          <label>赛事<select id="wb-contest"><option value="">全部赛事</option>${['CHSMO', 'CMO', 'EGMO', 'IMO'].map(c => `<option value="${c}" ${wbFilters.contest === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
          <label>母题<select id="wb-arch"><option value="">全部 8 大母题</option>${DATA.framework.archetypes.map(a => `<option value="${esc(a.id)}" ${wbFilters.arch === a.id ? 'selected' : ''}>${esc(a.code)} ${esc(a.name)}</option>`).join('')}</select></label>
          <label>状态<select id="wb-status"><option value="">全部状态</option>${Object.entries(STATUS_META).map(([k, v]) => `<option value="${k}" ${wbFilters.status === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
          <label style="flex:0 0 auto;display:flex;align-items:center;gap:6px;padding-bottom:6px;cursor:pointer;"><input id="wb-teach" type="checkbox" ${wbFilters.teachingOnly ? 'checked' : ''}> 仅含仓内盲解拆解 (${DATA.stats.with_teaching})</label>
          <button id="wb-reset" class="btn-ghost">重置</button>
        </div>

        <p class="muted" style="margin:0 0 14px;">命中 <strong>${filtered.length}</strong> / ${DATA.stats.total_problems} 题（第 ${wbFilters.page} / ${totalPages} 页）</p>

        <div class="card-grid-3">
          ${slice.length ? slice.map(p => {
            const st = userState.statuses[p.id] || 'unstarted';
            const stMeta = STATUS_META[st];
            return `
              <article class="problem-card">
                <div class="problem-card-head">
                  <span><strong>${esc(p.contest)}</strong> ${p.year} · #${esc(p.number)}</span>
                  <span class="tier-badge tier-${esc(p.tier)}">${esc(p.tier)}</span>
                </div>
                <h3>${esc(p.title)}</h3>
                <div class="chips" style="margin:0;">
                  <span class="chip">${esc(p.subtopic)} · ${esc(p.subtopic_name)}</span>
                  ${p.has_teaching ? '<span class="badge badge-green">含盲解教学</span>' : ''}
                  ${st !== 'unstarted' ? `<span class="badge badge-teal">${esc(stMeta.label)}</span>` : ''}
                </div>
                <p class="study-note">${mdInline(p.study_note)}</p>
                <div class="problem-card-foot">
                  <a href="./index.html#q=${encodeURIComponent(p.id)}" target="_blank" rel="noopener" style="font-size:12px;color:var(--muted);text-decoration:none;">原卷入口 ↗</a>
                  <button class="btn-ghost" data-open-pid="${esc(p.id)}">开始训练 →</button>
                </div>
              </article>
            `;
          }).join('') : '<div class="panel" style="grid-column:1/-1;text-align:center;">没有符合当前条件的题目，可点击「重置」查看全部 240 题。</div>'}
        </div>

        <div class="pagination">
          <button class="btn-ghost" id="wb-prev" ${wbFilters.page <= 1 ? 'disabled' : ''}>← 上一页</button>
          <span class="muted">${wbFilters.page} / ${totalPages}</span>
          <button class="btn-ghost" id="wb-next" ${wbFilters.page >= totalPages ? 'disabled' : ''}>下一页 →</button>
        </div>
      </section>
    `;

    $('wb-q').addEventListener('input', e => { wbFilters.q = e.target.value; wbFilters.page = 1; renderWorkbench(); });
    for (const [id, key] of [['wb-topic', 'topic'], ['wb-tier', 'tier'], ['wb-contest', 'contest'], ['wb-arch', 'arch'], ['wb-status', 'status']]) {
      $(id).addEventListener('change', e => { wbFilters[key] = e.target.value; wbFilters.page = 1; renderWorkbench(); });
    }
    $('wb-teach').addEventListener('change', e => { wbFilters.teachingOnly = e.target.checked; wbFilters.page = 1; renderWorkbench(); });
    $('wb-reset').addEventListener('click', () => { wbFilters = { q: '', topic: '', tier: '', contest: '', arch: '', status: '', teachingOnly: false, page: 1 }; renderWorkbench(); });
    $('wb-prev').addEventListener('click', () => { if (wbFilters.page > 1) { wbFilters.page--; renderWorkbench(); } });
    $('wb-next').addEventListener('click', () => { if (wbFilters.page < totalPages) { wbFilters.page++; renderWorkbench(); } });
    document.querySelectorAll('[data-open-pid]').forEach(b => b.addEventListener('click', () => openDrawer(b.dataset.openPid)));
    typeset($('view-root'));
  }

  // ========== PROBLEM DRAWER ==========
  function renderDrawer() {
    const p = byId.get(drawerPid);
    if (!p) return;
    const atlas = getAtlasRecord(p.id);
    const st = userState.statuses[p.id] || 'unstarted';

    $('drawer-meta').textContent = `${p.contest} ${p.year} · 第 ${p.number} 题 · ${p.tier} · ${p.subtopic}`;
    $('drawer-title').textContent = p.title;
    $('drawer-subtitle').textContent = `${p.primary_topic_title} · ${p.subtopic_name}`;
    $('drawer-atlas-link').href = `./index.html#q=${encodeURIComponent(p.id)}`;
    $('drawer-tier-info').textContent = p.has_teaching ? '✓ 已配仓内盲解分析' : '元数据映射';

    $('drawer-status-pills').innerHTML = Object.entries(STATUS_META).map(([k, v]) =>
      `<button type="button" class="status-pill ${v.cls} ${st === k ? 'active' : ''}" data-set-status="${k}">${v.label}</button>`
    ).join('');
    document.querySelectorAll('[data-set-status]').forEach(b => b.addEventListener('click', () => {
      const val = b.dataset.setStatus;
      if (val === 'unstarted') delete userState.statuses[p.id];
      else userState.statuses[p.id] = val;
      saveState();
      renderDrawer();
      if (currentView === 'workbench') renderWorkbench();
    }));

    document.querySelectorAll('#drawer-tabs .dtab').forEach(b => b.classList.toggle('active', b.dataset.dtab === drawerTab));

    const body = $('drawer-body');
    if (drawerTab === 'problem') {
      const localStatement = atlas?.body_zh || atlas?.teaching?.problem_statement_zh || '';
      const slices = atlas?.segments || [];
      body.innerHTML = `
        <div class="callout"><strong>专题训练定位：</strong>${mdInline(p.study_note)}</div>
        ${localStatement ? `<div class="vguide-statement">${escMath(localStatement)}</div>` : `
          <div class="callout amber">
            <strong>当前条目暂未整理中文题面正文：</strong>
            请点击右上角 <a href="./index.html#q=${encodeURIComponent(p.id)}" target="_blank" rel="noopener"><strong>在 Math Atlas 题库中打开 ↗</strong></a> 或
            ${p.source_url ? `<a href="${safeUrl(p.source_url)}" target="_blank" rel="noopener"><strong>查看官方/归档来源 ↗</strong></a>` : '在本地构建版（<code>python3 scripts/build.py</code>）中查看完整原图切片。'}
          </div>
        `}
        ${slices.length ? slices.map(s => `<img class="atlas-slice-img" src="${safeUrl(s.image)}" alt="原卷第 ${s.page} 页切片">`).join('') : ''}
      `;
    } else if (drawerTab === 'hints') {
      const archList = p.archetypes.map(id => archById.get(id)).filter(Boolean);
      const localDecomp = atlas?.teaching?.problem_decomposition || [];
      body.innerHTML = `
        ${localDecomp.length ? `
          <div class="panel" style="margin-bottom:14px;">
            <h4>本仓逐题问题拆解引导（不含答案）</h4>
            <ol style="padding-left:18px;margin:0;display:grid;gap:8px;">
              ${localDecomp.map(d => `<li><strong>${escMath(d.step)}：</strong>${escMath(d.detail)}</li>`).join('')}
            </ol>
          </div>
        ` : ''}
        <div class="panel">
          <h4>对应母题“前 10 分钟标准试探路径”（防剧透）</h4>
          ${archList.map(ar => `
            <div style="margin-bottom:14px;">
              <strong>${esc(ar.code)} · ${mdInline(ar.name)}</strong>
              <ol style="margin:6px 0;padding-left:18px;font-size:13.5px;">${ar.first_moves.map(m => `<li>${mdInline(m)}</li>`).join('')}</ol>
              <p class="muted" style="margin:4px 0;"><strong>若卡住切换：</strong>${mdInline(ar.fallback_switch)}</p>
            </div>
          `).join('')}
        </div>
      `;
    } else if (drawerTab === 'blind') {
      const pitfalls = p.teaching_pitfalls || [];
      const methods = p.teaching_methods || [];
      const archList = p.archetypes.map(id => archById.get(id)).filter(Boolean);
      const breakdown = atlas?.teaching?.solution_breakdown || [];
      body.innerHTML = `
        <div class="panel" style="margin-bottom:14px;">
          <h4>训练方法与易错红线</h4>
          <div class="chips">
            ${methods.map(m => `<span class="badge badge-teal">${esc(m)}</span>`).join('')}
            ${pitfalls.map(pf => `<span class="badge badge-amber">${esc(pf)}</span>`).join('')}
          </div>
          ${archList.map(ar => `<div class="callout warn"><strong>${esc(ar.name)}常见失分点：</strong>${mdInline(ar.rigor_trap)}</div>`).join('')}
        </div>
        ${atlas?.teaching ? `
          <div class="panel">
            <h4>仓内盲解复盘与参考解答拆解（${esc(atlas.teaching.outcome_label)}）</h4>
            <p>${escMath(atlas.teaching.comparison_summary)}</p>
            ${breakdown.length ? `<ol style="padding-left:18px;display:grid;gap:8px;">${breakdown.map(s => `<li><strong>${escMath(s.step)}</strong><br><em style="color:var(--teal);font-size:12.5px;">思考动机：${escMath(s.motivation)}</em><br>${escMath(s.detail)}</li>`).join('')}</ol>` : ''}
            ${atlas.teaching.blind_attempt?.final_answer ? `<div class="callout"><strong>参考结论：</strong>${escMath(atlas.teaching.blind_attempt.final_answer)}</div>` : ''}
            <p class="muted">${escMath(atlas.teaching.teaching_takeaway)}</p>
          </div>
        ` : `<div class="callout">做完本题后，请点击右上角前往 <a href="./index.html#q=${encodeURIComponent(p.id)}" target="_blank" rel="noopener">Math Atlas 题库页</a> 对照解答与原图。</div>`}
      `;
    } else if (drawerTab === 'links') {
      const concList = p.conclusions.map(id => concById.get(id)).filter(Boolean);
      const t = topicById.get(p.primary_topic);
      body.innerHTML = `
        <div class="panel" style="margin-bottom:14px;">
          <h4>所属专题与子考纲</h4>
          <p><strong>主专题：</strong>${mdInline(p.primary_topic_title)}（子专题 ${esc(p.subtopic)} · ${mdInline(p.subtopic_name)}）</p>
          <div class="hint-reveal-bar">
            <button class="btn-ghost" id="drawer-go-topic">跳转到专题讲义 →</button>
            ${t?.recommended_lab_ids?.[0] ? `<button class="btn-ghost" id="drawer-go-lab">打开配套互动实验室 →</button>` : ''}
          </div>
        </div>
        <div class="panel">
          <h4>关联二级结论 (${concList.length})</h4>
          ${concList.length ? concList.map(c => `
            <div style="border-bottom:1px solid var(--line);padding:10px 0;">
              <strong>${mdInline(c.name)}</strong>
              <p style="margin:4px 0;font-size:13px;">${mdInline(c.when_to_use)}</p>
              <p style="margin:0;font-size:12.5px;color:var(--crimson);">红线：${mdInline(c.failure_boundaries)}</p>
            </div>
          `).join('') : '<p class="muted">本题侧重基础推导与综合构建，无特定预设二级结论。</p>'}
        </div>
      `;
      $('drawer-go-topic')?.addEventListener('click', () => { $('study-drawer').close(); setView('topics', { topicId: p.primary_topic }); });
      $('drawer-go-lab')?.addEventListener('click', () => { $('study-drawer').close(); setView('labs', { labId: t.recommended_lab_ids[0] }); });
    } else {
      const note = userState.notes[p.id] || '';
      body.innerHTML = `
        <div class="panel">
          <h4>我的错因 / 思维卡点笔记（自动保存在浏览器 localStorage）</h4>
          <textarea id="drawer-note-input" placeholder="记录：当时为什么没想出这一步？漏了哪个边界条件？3 天后回看时提醒自己…">${esc(note)}</textarea>
          <div class="hint-reveal-bar" style="margin-top:10px;">
            <button class="btn" id="drawer-save-note">保存笔记</button>
          </div>
        </div>
      `;
      $('drawer-save-note').addEventListener('click', () => {
        const val = $('drawer-note-input').value.trim();
        if (val) userState.notes[p.id] = val; else delete userState.notes[p.id];
        saveState();
        toast('笔记已保存');
      });
    }
    typeset(body);
  }

  function openDrawer(pid) {
    if (!byId.has(pid)) return;
    drawerPid = pid;
    drawerTab = 'problem';
    renderDrawer();
    if (!$('study-drawer').open) $('study-drawer').showModal();
  }

  $('drawer-close').addEventListener('click', () => $('study-drawer').close());
  document.querySelectorAll('#drawer-tabs .dtab').forEach(b => b.addEventListener('click', () => {
    drawerTab = b.dataset.dtab;
    renderDrawer();
  }));

  function renderView() {
    if (currentView === 'overview') renderOverview();
    else if (currentView === 'routines') renderRoutines();
    else if (currentView === 'topics') renderTopics();
    else if (currentView === 'conclusions') renderConclusions();
    else if (currentView === 'labs') renderLabs();
    else renderWorkbench();
  }

  renderView();
})();
