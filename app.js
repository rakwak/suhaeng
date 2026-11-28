'use strict';

/* ===== 상수 ===== */
const STORAGE_KEY = 'suhaeng-planner:v1';
const FORMATS = ['손글씨', '원고지', '발표', '조별', '보고서'];
const STATUSES = { todo: '준비 전', doing: '준비 중', done: '완료' };
const STATUS_KEYS = Object.keys(STATUSES);
const WEEKDAYS = '일월화수목금토';
const MAX_PERIOD = 9;

const $ = (sel) => document.querySelector(sel);

const els = {
  today: $('#today'),
  summary: $('#summary'),
  subjectFilter: $('#subjectFilter'),
  statusFilter: $('#statusFilter'),
  activeList: $('#activeList'),
  doneSection: $('#doneSection'),
  doneList: $('#doneList'),
  doneCount: $('#doneCount'),
  addBtn: $('#addBtn'),
  exportBtn: $('#exportBtn'),
  importBtn: $('#importBtn'),
  importFile: $('#importFile'),
  editor: $('#editor'),
  form: $('#form'),
  editorTitle: $('#editorTitle'),
  periodSelect: $('#periodSelect'),
  formatField: $('#formatField'),
  formatPills: $('#formatPills'),
  statusPills: $('#statusPills'),
  checkEditor: $('#checkEditor'),
  checkInput: $('#checkInput'),
  checkAddBtn: $('#checkAddBtn'),
  deleteBtn: $('#deleteBtn'),
  cancelBtn: $('#cancelBtn'),
  closeBtn: $('#closeBtn'),
  subjectOptions: $('#subjectOptions'),
  toast: $('#toast'),
};

/* ===== 상태 ===== */
let items = []; // 시작 시 loadItems()로 채움
const filter = { subject: 'all', status: 'all' };
let editingId = null;
let draftChecklist = [];

/* ===== 저장소 ===== */
function loadItems() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    return Array.isArray(data) ? dedupeIds(data.map(normalize)) : [];
  } catch {
    return [];
  }
}

function saveItems() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    showToast('저장 공간이 부족해 저장하지 못했어요.');
  }
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

const str = (v) => (v == null ? '' : String(v)).trim();

/** 저장·불러오기 데이터를 안전한 형태로 맞춘다. */
function normalize(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const period = parseInt(o.period, 10);
  return {
    id: str(o.id) || uid(),
    subject: str(o.subject),
    title: str(o.title),
    date: isValidDate(o.date) ? o.date : '',
    period: period >= 1 && period <= MAX_PERIOD ? period : null,
    format: FORMATS.includes(o.format) ? o.format : '',
    volume: str(o.volume),
    materials: str(o.materials),
    checklist: Array.isArray(o.checklist)
      ? o.checklist
          .map((c) => ({ text: str(c && c.text), done: !!(c && c.done) }))
          .filter((c) => c.text)
      : [],
    status: STATUS_KEYS.includes(o.status) ? o.status : 'todo',
    score: str(o.score),
    memo: str(o.memo),
  };
}

function dedupeIds(list) {
  const seen = new Set();
  for (const it of list) {
    if (seen.has(it.id)) it.id = uid();
    seen.add(it.id);
  }
  return list;
}

/* ===== 날짜 ===== */
function isValidDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = parseDate(s);
  return toDateStr(d) === s;
}

function parseDate(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function toDateStr(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const todayStr = () => toDateStr(new Date());

function daysLeft(dateStr) {
  if (!dateStr) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((parseDate(dateStr) - today) / 86400000);
}

function formatDate(dateStr) {
  const d = parseDate(dateStr);
  const year = d.getFullYear() !== new Date().getFullYear() ? `${d.getFullYear()}년 ` : '';
  return `${year}${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]})`;
}

function ddayLabel(n) {
  if (n == null) return '미정';
  if (n === 0) return 'D-DAY';
  return n > 0 ? `D-${n}` : `D+${-n}`;
}

function ddaySub(n) {
  if (n == null) return '';
  if (n === 0) return '오늘';
  if (n === 1) return '내일';
  return n > 0 ? `${n}일 남음` : '지남';
}

/** 완료 전 항목의 긴급도: 3일 이내 urgent(빨강), 7일 이내 soon(주황) */
function urgency(it) {
  if (it.status === 'done') return '';
  const n = daysLeft(it.date);
  if (n == null) return '';
  if (n < 0) return 'past';
  if (n <= 3) return 'urgent';
  if (n <= 7) return 'soon';
  return '';
}

function compareByDate(a, b) {
  const da = a.date || '9999-12-31';
  const db = b.date || '9999-12-31';
  if (da !== db) return da < db ? -1 : 1;
  const pa = a.period || 99;
  const pb = b.period || 99;
  if (pa !== pb) return pa - pb;
  return a.title.localeCompare(b.title, 'ko');
}

/* ===== 렌더링 ===== */
function esc(s) {
  return String(s).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function render() {
  els.today.textContent = `오늘 ${formatDate(todayStr())}`;
  renderSubjectOptions();

  const bySubject = items.filter((it) => filter.subject === 'all' || it.subject === filter.subject);
  const active = bySubject
    .filter((it) => it.status !== 'done' && (filter.status === 'all' || it.status === filter.status))
    .sort(compareByDate);
  const done = bySubject.filter((it) => it.status === 'done').sort((a, b) => compareByDate(b, a));

  renderSummary(bySubject);

  const showActive = filter.status !== 'done';
  const showDone = filter.status === 'done' || (filter.status === 'all' && done.length > 0);

  els.activeList.hidden = !showActive;
  if (showActive) {
    els.activeList.innerHTML = active.length ? active.map(cardHTML).join('') : emptyHTML(done.length);
  }

  els.doneSection.hidden = !showDone;
  els.doneCount.textContent = done.length;
  els.doneList.innerHTML = done.length
    ? done.map(cardHTML).join('')
    : '<p class="empty small">완료한 수행평가가 없어요.</p>';
  if (filter.status === 'done') els.doneSection.open = true;
}

function renderSubjectOptions() {
  const subjects = [...new Set(items.map((it) => it.subject).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, 'ko'));
  if (filter.subject !== 'all' && !subjects.includes(filter.subject)) filter.subject = 'all';

  els.subjectFilter.innerHTML =
    '<option value="all">전체 과목</option>' +
    subjects.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
  els.subjectFilter.value = filter.subject;
  els.subjectOptions.innerHTML = subjects.map((s) => `<option value="${esc(s)}"></option>`).join('');
}

function renderSummary(list) {
  const remaining = list.filter((it) => it.status !== 'done');
  const urgent = remaining.filter((it) => {
    const n = daysLeft(it.date);
    return n != null && n >= 0 && n <= 3;
  }).length;
  const done = list.length - remaining.length;
  els.summary.innerHTML = `
    <div class="stat"><b>${remaining.length}</b><span>남은 수행평가</span></div>
    <div class="stat ${urgent ? 'alert' : ''}"><b>${urgent}</b><span>3일 이내</span></div>
    <div class="stat"><b>${done}</b><span>완료</span></div>`;
}

function emptyHTML(doneCount) {
  if (items.length === 0) {
    return `<p class="empty"><strong>아직 등록된 수행평가가 없어요</strong>
      오른쪽 아래 + 버튼으로 추가해 보세요.</p>`;
  }
  if (filter.status === 'all' && filter.subject === 'all' && doneCount > 0) {
    return '<p class="empty"><strong>남은 수행평가가 없어요</strong>모두 끝냈어요. 수고했어요!</p>';
  }
  return '<p class="empty">조건에 맞는 수행평가가 없어요.</p>';
}

function cardHTML(it) {
  const n = daysLeft(it.date);
  const isDone = it.status === 'done';
  const cls = ['card', urgency(it), isDone ? 'is-done' : ''].filter(Boolean).join(' ');

  const when = [it.date ? formatDate(it.date) : '날짜 미정', it.period ? `${it.period}교시` : '']
    .filter(Boolean)
    .join(' · ');

  const dday = isDone
    ? '✓<small>완료</small>'
    : `${esc(ddayLabel(n))}${n != null ? `<small>${ddaySub(n)}</small>` : ''}`;

  const info = [['분량', it.volume], ['허용 자료', it.materials]].filter(([, v]) => v);
  const infoHTML = info.length
    ? `<dl class="info">${info.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`
    : '';

  const total = it.checklist.length;
  const checked = it.checklist.filter((c) => c.done).length;
  const checklistHTML = total
    ? `<div class="checklist">
        <div class="progress"><span>준비 ${checked}/${total}</span><div class="bar"><i style="width:${Math.round((checked / total) * 100)}%"></i></div></div>
        <ul>${it.checklist.map((c, i) => `
          <li class="${c.done ? 'checked' : ''}"><label>
            <input type="checkbox" data-action="check" data-index="${i}" ${c.done ? 'checked' : ''}>
            <span>${esc(c.text)}</span>
          </label></li>`).join('')}
        </ul>
      </div>`
    : '';

  const statusOptions = STATUS_KEYS
    .map((k) => `<option value="${k}" ${k === it.status ? 'selected' : ''}>${STATUSES[k]}</option>`)
    .join('');

  return `
  <article class="${cls}" data-id="${esc(it.id)}">
    <div class="card-head">
      <div class="dday">${dday}</div>
      <div class="head-main">
        <div class="meta">
          ${it.subject ? `<span class="subject">${esc(it.subject)}</span>` : ''}
          ${it.format ? `<span class="tag">${esc(it.format)}</span>` : ''}
        </div>
        <h3>${esc(it.title)}</h3>
        <p class="when">${esc(when)}</p>
      </div>
    </div>
    ${infoHTML}
    ${checklistHTML}
    ${it.memo ? `<p class="memo">${esc(it.memo)}</p>` : ''}
    <div class="card-foot">
      <select class="status-select status-${it.status}" data-action="status" aria-label="상태 변경">${statusOptions}</select>
      ${it.score ? `<span class="score">점수 <b>${esc(it.score)}</b></span>` : ''}
      <button type="button" class="btn-edit" data-action="edit">편집</button>
    </div>
  </article>`;
}

/* ===== 카드 동작 ===== */
function findItem(target) {
  const card = target.closest('.card');
  return card ? items.find((it) => it.id === card.dataset.id) : null;
}

function onListChange(e) {
  const it = findItem(e.target);
  if (!it) return;
  const action = e.target.dataset.action;

  if (action === 'check') {
    const c = it.checklist[Number(e.target.dataset.index)];
    if (!c) return;
    c.done = e.target.checked;
    // 체크를 시작하면 '준비 전' → '준비 중'으로 자동 변경
    if (c.done && it.status === 'todo') it.status = 'doing';
  } else if (action === 'status') {
    it.status = e.target.value;
    if (it.status === 'done') showToast('완료 목록으로 옮겼어요.');
  } else {
    return;
  }
  saveItems();
  render();
}

function onListClick(e) {
  const btn = e.target.closest('[data-action="edit"]');
  if (!btn) return;
  const it = findItem(btn);
  if (it) openEditor(it.id);
}

/* ===== 편집 창 ===== */
const field = (name) => els.form.elements.namedItem(name);

function buildFormControls() {
  els.periodSelect.innerHTML =
    '<option value="">미정</option>' +
    Array.from({ length: MAX_PERIOD }, (_, i) => `<option value="${i + 1}">${i + 1}교시</option>`).join('');

  els.formatPills.innerHTML = FORMATS.map((f) =>
    `<label class="pill"><input type="radio" name="format" value="${f}"><span>${f}</span></label>`).join('');

  els.statusPills.innerHTML = STATUS_KEYS.map((k) =>
    `<label class="pill"><input type="radio" name="status" value="${k}"><span>${STATUSES[k]}</span></label>`).join('');
}

function openEditor(id) {
  const it = id ? items.find((x) => x.id === id) : null;
  editingId = it ? it.id : null;

  els.form.reset();
  els.formatField.classList.remove('invalid');
  els.editorTitle.textContent = it ? '수행평가 편집' : '수행평가 추가';
  els.deleteBtn.hidden = !it;

  if (it) {
    field('subject').value = it.subject;
    field('title').value = it.title;
    field('date').value = it.date;
    field('period').value = it.period || '';
    field('format').value = it.format;
    field('volume').value = it.volume;
    field('materials').value = it.materials;
    field('status').value = it.status;
    field('score').value = it.score;
    field('memo').value = it.memo;
    draftChecklist = it.checklist.map((c) => ({ ...c }));
  } else {
    field('status').value = 'todo';
    if (filter.subject !== 'all') field('subject').value = filter.subject;
    draftChecklist = [];
  }

  els.checkInput.value = '';
  renderCheckEditor();
  els.editor.showModal();
  els.form.querySelector('.sheet-body').scrollTop = 0;
}

function closeEditor() {
  els.editor.close();
}

function renderCheckEditor() {
  els.checkEditor.innerHTML = draftChecklist.length
    ? draftChecklist.map((c, i) => `
      <li>
        <input type="checkbox" data-i="${i}" ${c.done ? 'checked' : ''} aria-label="완료 표시">
        <input type="text" class="check-text" data-i="${i}" value="${esc(c.text)}" maxlength="100" aria-label="항목 내용">
        <button type="button" class="del-x" data-i="${i}" aria-label="항목 삭제">×</button>
      </li>`).join('')
    : '<li class="check-empty">개요 짜기, 자료 조사처럼 준비할 일을 추가해 보세요.</li>';
}

function addCheckItem() {
  const text = els.checkInput.value.trim();
  if (!text) {
    els.checkInput.focus();
    return;
  }
  draftChecklist.push({ text, done: false });
  els.checkInput.value = '';
  renderCheckEditor();
  els.checkInput.focus();
}

function onSubmit(e) {
  e.preventDefault();

  // 입력칸에 적어 두고 '추가'를 누르지 않은 항목도 함께 저장
  const pending = els.checkInput.value.trim();
  if (pending) {
    draftChecklist.push({ text: pending, done: false });
    els.checkInput.value = '';
  }

  const data = normalize({
    id: editingId || uid(),
    subject: field('subject').value,
    title: field('title').value,
    date: field('date').value,
    period: field('period').value,
    format: field('format').value,
    volume: field('volume').value,
    materials: field('materials').value,
    checklist: draftChecklist,
    status: field('status').value,
    score: field('score').value,
    memo: field('memo').value,
  });

  if (!data.format) {
    els.formatField.classList.add('invalid');
    els.formatField.scrollIntoView({ block: 'center', behavior: 'smooth' });
    renderCheckEditor();
    return;
  }

  if (editingId) {
    const idx = items.findIndex((x) => x.id === editingId);
    if (idx >= 0) items[idx] = data;
    else items.push(data);
  } else {
    items.push(data);
  }

  saveItems();
  render();
  closeEditor();
  showToast(editingId ? '저장했어요.' : '추가했어요.');
}

function onDelete() {
  const it = items.find((x) => x.id === editingId);
  if (!it) return;
  if (!confirm(`'${it.title}' 수행평가를 삭제할까요?\n삭제하면 되돌릴 수 없어요.`)) return;
  items = items.filter((x) => x.id !== editingId);
  saveItems();
  render();
  closeEditor();
  showToast('삭제했어요.');
}

/* ===== 내보내기 · 불러오기 ===== */
function exportJSON() {
  if (!items.length) {
    showToast('내보낼 수행평가가 없어요.');
    return;
  }
  const payload = {
    app: 'suhaeng-planner',
    version: 1,
    exportedAt: new Date().toISOString(),
    items,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `수행평가_${todayStr()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`${items.length}개 항목을 내보냈어요.`);
}

async function importJSON(e) {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;

  let incoming;
  try {
    const data = JSON.parse(await file.text());
    const list = Array.isArray(data) ? data : data && Array.isArray(data.items) ? data.items : null;
    if (!list) throw new Error('형식 오류');
    incoming = dedupeIds(list.map(normalize).filter((it) => it.title));
  } catch {
    alert('불러올 수 없는 파일이에요.\n이 앱에서 내보낸 JSON 파일인지 확인해 주세요.');
    return;
  }

  if (!incoming.length) {
    alert('파일에 불러올 수행평가가 없어요.');
    return;
  }

  const msg = items.length
    ? `${incoming.length}개 항목을 불러옵니다.\n지금 있는 ${items.length}개 항목은 불러온 내용으로 바뀌어요. 계속할까요?`
    : `${incoming.length}개 항목을 불러올까요?`;
  if (!confirm(msg)) return;

  items = incoming;
  filter.subject = 'all';
  saveItems();
  render();
  showToast(`${incoming.length}개 항목을 불러왔어요.`);
}

/* ===== 알림 ===== */
let toastTimer;
function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2200);
}

/* ===== 이벤트 연결 ===== */
function bindEvents() {
  els.subjectFilter.addEventListener('change', () => {
    filter.subject = els.subjectFilter.value;
    render();
  });

  els.statusFilter.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    filter.status = chip.dataset.status;
    els.statusFilter.querySelectorAll('.chip').forEach((c) => {
      const on = c === chip;
      c.classList.toggle('active', on);
      c.setAttribute('aria-pressed', on);
    });
    render();
  });

  for (const list of [els.activeList, els.doneList]) {
    list.addEventListener('change', onListChange);
    list.addEventListener('click', onListClick);
  }

  els.addBtn.addEventListener('click', () => openEditor(null));
  els.form.addEventListener('submit', onSubmit);
  els.cancelBtn.addEventListener('click', closeEditor);
  els.closeBtn.addEventListener('click', closeEditor);
  els.deleteBtn.addEventListener('click', onDelete);

  // 바깥(배경)을 눌렀다 뗐을 때만 닫기 — 글자 드래그 중 실수로 닫히지 않게
  let downOnBackdrop = false;
  els.editor.addEventListener('pointerdown', (e) => { downOnBackdrop = e.target === els.editor; });
  els.editor.addEventListener('click', (e) => {
    if (downOnBackdrop && e.target === els.editor) closeEditor();
    downOnBackdrop = false;
  });

  els.formatPills.addEventListener('change', () => els.formatField.classList.remove('invalid'));

  // 체크리스트 편집
  els.checkAddBtn.addEventListener('click', addCheckItem);
  els.checkInput.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault(); // 폼 제출 방지
    if (!e.isComposing) addCheckItem(); // 한글 조합 중 Enter는 무시
  });
  els.checkEditor.addEventListener('input', (e) => {
    const c = draftChecklist[Number(e.target.dataset.i)];
    if (!c) return;
    if (e.target.type === 'checkbox') c.done = e.target.checked;
    else if (e.target.classList.contains('check-text')) c.text = e.target.value;
  });
  els.checkEditor.addEventListener('change', (e) => {
    if (e.target.type !== 'checkbox') return;
    const c = draftChecklist[Number(e.target.dataset.i)];
    if (c) c.done = e.target.checked;
  });
  els.checkEditor.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.classList.contains('check-text')) {
      e.preventDefault();
      if (!e.isComposing) els.checkInput.focus();
    }
  });
  els.checkEditor.addEventListener('click', (e) => {
    const del = e.target.closest('.del-x');
    if (!del) return;
    draftChecklist.splice(Number(del.dataset.i), 1);
    renderCheckEditor();
  });

  els.exportBtn.addEventListener('click', exportJSON);
  els.importBtn.addEventListener('click', () => els.importFile.click());
  els.importFile.addEventListener('change', importJSON);

  // 날짜가 바뀌었을 수 있으니 다시 볼 때 D-day 갱신
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') render();
  });

  // 다른 탭에서 바꾼 내용 반영
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY) return;
    items = loadItems();
    render();
  });
}

/* ===== 시작 ===== */
items = loadItems();
buildFormControls();
bindEvents();
render();
