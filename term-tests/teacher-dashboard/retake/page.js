// NGUỒN: file .ts này; page.js do `npm run build` sinh ra. Import nội bộ viết không có `?rev=`.
// Trang Buổi thi lại (QM/Admin), thiết kế v2: một trang cho cả quy trình xếp học viên → coi thi → chấm → đẩy Portal.
// Trang buổi có 2 tab nhỏ: Chi tiết buổi (bảng học viên) và Coi thi. Bảng học viên trung tâm; điểm Portal (quy đổi, chặn điểm) luôn lấy từ bản xem trước của máy chủ, không tính ở trình duyệt.
// Màn chấm chi tiết vẫn mở Teacher Dashboard sẵn có.
import { createApiRequest } from '../api/client.js';
import { authHeaders, defaultApiBase } from '../api/teacher.js';
import { escapeHtml } from '../ui/presentation.js';
import { formatDashboardScore } from '../results/presentation.js';
import { formatExamConnectionStatus, formatExamDeadline, formatExamRoomStatus } from '../exam-room/presentation.js';
import { portalSyncErrorView, portalSyncPath, portalSyncPreviewPath, portalTargetText, previewRowView, syncRequestBody, syncSummaryText } from '../portal-sync-view.js';
import { RETAKE_SLOT_PRESETS, buildCreateSessionBody, buildRetakeRows, gradingUrl, groupByClass, matchesRetakeFilter, portalColumnHint, parseExitLimit, pushGroups, resolveApiBase, retakeModeLabel, retakePaths, retakeSessionStatusLabel, retakeStats, retakeStudentLink, retakeConfirmCopy, retakeTypeLabel, sessionProgress } from './model.js';
import { parseCsvRows } from '../studio/content-import.js';
import { courseCodeOfTestKey, readRetakeImportRows, readRetakePastedRows, retakeImportErrorsCsv, retakeImportStatusView, retakeImportTemplateCsv } from './import-file.js';
import { createConfirmDialog } from './confirm-dialog.js';
import { alertText, awaySummary, closedWithoutReturn, diffRoom, formatAwayDuration, formatRoomDeadline, formatVnClock, incidentTypeLabel, isSelfProctored, needsReminder, openLeave, sortRoomRows, studentIncidents, studentKey, toastStack } from './proctor-alerts.js';
const ROOM_POLL_MS = 8000;
const SEARCH_DELAY_MS = 300;
const ALERTS_KEY = 'izone_retake_proctor_alerts';
const TITLE_FLASH_MS = 1000;
export function mountRetakePage(root) {
    const $ = (sel) => root.querySelector(sel);
    const token = (() => { try {
        return sessionStorage.getItem('izone_teacher_token') || '';
    }
    catch {
        return '';
    } })();
    const apiBase = resolveApiBase(location, defaultApiBase());
    const request = createApiRequest({
        apiBase: () => apiBase,
        authHeader: () => authHeaders({ token }),
        hasSession: () => Boolean(token),
        onUnauthorized: () => showGuard('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại ở Teacher Dashboard.')
    });
    const json = (method, body) => ({
        method, headers: { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
    const views = { list: $('#retake-list-view'), detail: $('#retake-detail-view') };
    const flash = $('#retake-flash');
    const ask = createConfirmDialog($('#retake-confirm-dialog'));
    let roomTimer = null;
    // Trạng thái buổi đang mở: thông tin buổi, kết quả, bản xem trước Portal theo bài được giao, các dòng đã gộp.
    let current = null;
    let resultGroups = [];
    let previews = new Map();
    let previewErrors = [];
    let rows = [];
    let filter = '';
    const selected = new Set();
    let listStatus = 'open';
    let tab = 'detail';
    // Coi thi: dữ liệu lần tải gần nhất, mốc so sánh để tìm sự kiện mới, và các cảnh báo chưa bấm "Đã thấy".
    let roomLoading = false;
    let roomStudents = [];
    let roomAssignments = [];
    let roomDiff = null;
    let roomDiffSession = '';
    let awayOnly = false;
    let incidentDialogKey = '';
    let proctorAlerts = [];
    let alertsWanted = (() => { try {
        return localStorage.getItem(ALERTS_KEY) === '1';
    }
    catch {
        return false;
    } })();
    let audio = null;
    let titleTimer = null;
    const baseTitle = root.title;
    function showView(name) {
        for (const [key, el] of Object.entries(views))
            el.hidden = key !== name;
        if (name !== 'detail')
            stopRoomPolling();
    }
    function showGuard(message) {
        $('#retake-guard').hidden = false;
        $('#retake-guard-text').textContent = message;
        showView(null);
    }
    function notify(message, tone = 'ok') {
        flash.textContent = message;
        flash.dataset.tone = tone;
        flash.hidden = false;
    }
    const errorText = (error) => error?.apiMessage || error?.message || 'Có lỗi xảy ra.';
    const forbidden = (error) => error?.code === 'RETAKE_FORBIDDEN';
    const badge = (label, tone = '') => `<span class="retake-badge"${tone ? ` data-tone="${tone}"` : ''}>${escapeHtml(label)}</span>`;
    function stopRoomPolling() {
        if (roomTimer)
            clearInterval(roomTimer);
        roomTimer = null;
    }
    // Đóng hộp thoại bằng nút [data-dialog-close].
    root.querySelectorAll('[data-dialog-close]').forEach(btn => btn.addEventListener('click', () => btn.closest('dialog')?.close()));
    // ---------- Danh sách buổi ----------
    async function renderList() {
        showView('list');
        const box = $('#retake-session-cards');
        root.querySelectorAll('[data-status-filter]').forEach(btn => btn.classList.toggle('active', btn.dataset.statusFilter === listStatus));
        box.innerHTML = '<p class="retake-muted">Đang tải…</p>';
        try {
            const { sessions } = await request(retakePaths.sessions(listStatus));
            box.innerHTML = sessions.length ? sessions.map((s) => {
                const p = sessionProgress(s);
                const pct = (n) => (p.total ? (n / p.total) * 100 : 0);
                return `<a class="retake-session-card" href="#session=${escapeHtml(s.sessionId)}">
          <div><h3>${escapeHtml(s.title)}</h3><span class="retake-sub">${escapeHtml(retakeModeLabel(s.mode))} · ${p.total} học viên · tạo bởi ${escapeHtml(s.createdBy || '')}</span></div>
          <div class="retake-hide-narrow">${badge(retakeSessionStatusLabel(s.status), s.status === 'open' ? 'ok' : '')}</div>
          <div class="retake-hide-narrow"><div class="retake-bar" aria-hidden="true"><i class="synced" style="width:${pct(p.synced)}%"></i><i class="submitted" style="width:${pct(p.submittedOnly)}%"></i></div>
            <span class="retake-sub">${escapeHtml(p.text)}</span></div>
          <span aria-hidden="true">›</span>
        </a>`;
            }).join('') : `<p class="retake-muted">${listStatus === 'open' ? 'Chưa có buổi nào đang mở. Bấm "+ Tạo buổi" để bắt đầu.' : 'Chưa có buổi nào đã đóng.'}</p>`;
        }
        catch (error) {
            if (forbidden(error)) {
                showGuard('Chỉ tài khoản QM/Admin được quản lý buổi thi lại.');
                return;
            }
            box.innerHTML = `<p class="retake-error">${escapeHtml(errorText(error))}</p>`;
        }
    }
    root.querySelectorAll('[data-status-filter]').forEach(btn => btn.addEventListener('click', () => {
        listStatus = btn.dataset.statusFilter || 'open';
        void renderList();
    }));
    // ---------- Tạo buổi (hộp thoại) ----------
    const slotSelect = $('#retake-slot');
    slotSelect.innerHTML = RETAKE_SLOT_PRESETS.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('')
        + '<option value="__custom">Khung giờ khác…</option>';
    const slotCustom = $('#retake-slot-custom');
    const modeSelect = $('#retake-mode');
    slotSelect.addEventListener('change', () => { slotCustom.hidden = slotSelect.value !== '__custom'; });
    modeSelect.addEventListener('change', () => { $('#retake-exit-limit-field').hidden = modeSelect.value !== 'self'; });
    $('#retake-new-btn').addEventListener('click', () => $('#retake-create-dialog').showModal());
    $('#retake-create-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const parsed = buildCreateSessionBody({
            sessionDate: $('#retake-date').value,
            slotLabel: slotSelect.value === '__custom' ? slotCustom.value : slotSelect.value,
            mode: modeSelect.value,
            exitLimit: $('#retake-exit-limit').value,
            closesAt: $('#retake-closes-at').value || null
        });
        if (!parsed.ok) {
            notify(parsed.error, 'error');
            return;
        }
        try {
            const { session } = await request(retakePaths.sessions(), json('POST', parsed.body));
            $('#retake-create-dialog').close();
            notify(`Đã tạo ${session.title}.`);
            location.hash = `session=${session.sessionId}`;
        }
        catch (error) {
            notify(errorText(error), 'error');
        }
    });
    // ---------- Chi tiết buổi ----------
    async function renderDetail(sessionId) {
        showView('detail');
        try {
            const [{ session }, { assignments }] = await Promise.all([
                request(retakePaths.session(sessionId)),
                request(retakePaths.results(sessionId))
            ]);
            current = session;
            resultGroups = assignments || [];
            renderHead();
            rebuildRows();
            void loadPreviews();
            setTab(tab);
        }
        catch (error) {
            if (forbidden(error)) {
                showGuard('Chỉ tài khoản QM/Admin được quản lý buổi thi lại.');
                return;
            }
            notify(errorText(error), 'error');
        }
    }
    function renderHead() {
        const s = current;
        $('#retake-title').textContent = s.title;
        $('#retake-meta').innerHTML = [
            badge(s.mode === 'self' ? `Tự giám sát · cho rời màn hình ${s.exitLimit ?? 0} lần` : 'Thi tập trung', 'info'),
            badge(retakeSessionStatusLabel(s.status), s.status === 'open' ? 'ok' : ''),
            s.closesAt ? `<span class="retake-muted">Hạn nộp ${escapeHtml(formatExamDeadline(s.closesAt))}</span>` : '',
            `<span class="retake-muted">Tạo bởi ${escapeHtml(s.createdBy || '')}</span>`
        ].join('');
        const link = retakeStudentLink(s.publicToken, location);
        $('#retake-student-link').value = link;
        $('#retake-open-student').href = link;
        $('#retake-add-btn').hidden = s.status !== 'open';
        $('#retake-close-btn').hidden = s.status !== 'open';
        $('#retake-delete-btn').hidden = s.status !== 'closed';
        $('#retake-tab-detail').href = `#session=${s.sessionId}`;
        $('#retake-tab-proctor').href = `#session=${s.sessionId}&view=proctor`;
    }
    // Tab nhỏ trong trang buổi; tab Coi thi tự làm mới phòng thi khi đang mở.
    function setTab(next) {
        tab = next;
        $('#retake-panel-detail').hidden = next !== 'detail';
        $('#retake-panel-proctor').hidden = next !== 'proctor';
        for (const key of ['detail', 'proctor']) {
            const link = $(`#retake-tab-${key}`);
            link.classList.toggle('active', key === next);
            if (key === next)
                link.setAttribute('aria-current', 'page');
            else
                link.removeAttribute('aria-current');
        }
        stopRoomPolling();
        if (next !== 'proctor')
            return;
        void loadRoom();
        // Đang bật cảnh báo thì vẫn tải khi tab bị ẩn (giám sát viên đang ở Zoom); Chrome có thể giãn nhịp tab ẩn lâu.
        roomTimer = setInterval(() => { if (!root.hidden || alertsWanted)
            void loadRoom(); }, ROOM_POLL_MS);
    }
    // Tải bản xem trước Portal của từng bài song song; bảng đã hiện trước, cột Portal điền dần.
    async function loadPreviews() {
        const sessionId = current?.sessionId;
        const groups = resultGroups.filter(g => g.ok);
        previewErrors = [];
        await Promise.all(groups.map(async (g) => {
            try {
                const { preview } = await request(portalSyncPreviewPath(g.classId, g.assignmentId));
                if (current?.sessionId !== sessionId)
                    return;
                previews.set(g.assignmentId, preview);
            }
            catch (error) {
                previews.delete(g.assignmentId);
                previewErrors.push(`${g.className}: ${portalSyncErrorView(error).message}`);
            }
            if (current?.sessionId === sessionId)
                rebuildRows();
        }));
    }
    function rebuildRows() {
        rows = buildRetakeRows(current?.students || [], resultGroups, previews, current || {});
        for (const id of [...selected])
            if (!rows.some(r => r.entryId === id && r.state.selectable))
                selected.delete(id);
        renderStats();
        renderRows();
        const note = $('#retake-portal-note');
        note.hidden = !previewErrors.length;
        note.textContent = previewErrors.length ? `Chưa đọc được Portal — ${previewErrors.join('; ')}` : '';
        const doing = rows.filter(r => r.state.key === 'doing').length;
        const closeBtn = $('#retake-close-btn');
        closeBtn.disabled = doing > 0;
        const hint = $('#retake-close-hint');
        hint.hidden = !(current?.status === 'open' && doing > 0);
        hint.textContent = `Đóng buổi bật khi không còn ai đang thi (còn ${doing}).`;
    }
    function renderStats() {
        const s = retakeStats(rows);
        const items = [
            ['', s.all, 'Học viên', ''], ['submitted', s.submitted, 'Chờ chấm', 'warn'], ['notSubmitted', s.notSubmitted, 'Chưa nộp', ''],
            ['toPush', s.toPush, 'Chờ đẩy Portal', 'warn'], ['error', s.error, 'Lỗi Portal', 'bad']
        ];
        $('#retake-stats').innerHTML = items.map(([key, n, label, tone]) => `<button type="button" class="retake-stat${filter === key ? ' active' : ''}" data-filter="${key}"${tone && n ? ` data-tone="${tone}"` : ''} aria-pressed="${filter === key}"><b>${n}</b><span>${label}</span></button>`).join('');
    }
    // Cột "Điểm đẩy lên Portal": chưa đẩy thì là con số Portal sẽ nhận (sau chặn trần); đã đẩy là số đọc lại từ Portal.
    function portalCell(row) {
        const p = row.preview;
        if (!p || ['todo', 'doing', 'submitted'].includes(row.state.key))
            return '—';
        if (row.state.key === 'pushed')
            return `<span class="retake-sub">Đã ghi</span><strong>${escapeHtml(String(p.portalScore))}</strong>`;
        if (p.convertedScore === null || p.convertedScore === undefined)
            return '—';
        const view = previewRowView(p);
        const capped = view.pushNote.startsWith('chặn trần');
        return `<strong>${escapeHtml(view.pushText)}</strong>${capped ? `<span class="retake-sub">${escapeHtml(view.pushNote)} (từ ${escapeHtml(view.convertedText)})</span>` : ''}`;
    }
    // Máy chủ chặn điểm Portal theo mức trần của khối (cả thi bù và thi nâng điểm); nhắc khi điểm quy đổi vượt trần.
    function capBadge(row) {
        const p = row.preview;
        const over = p && p.scoreCap !== undefined && p.uncappedScore !== null && p.uncappedScore > p.convertedScore;
        return over ? `<span class="retake-over" title="Điểm Portal lấy mức trần ${escapeHtml(String(p.scoreCap))}">Vượt trần</span>` : '';
    }
    function rowHtml(row) {
        const open = current?.status === 'open';
        const canEdit = open && !row.hasAttempt;
        const original = String(row.originalTitle || '').split(' · ').slice(0, -1).join(' · ') || row.originalTitle || '';
        return `<tr>
      <td class="retake-check"><input type="checkbox" data-select="${escapeHtml(row.entryId)}" ${row.state.selectable ? '' : 'disabled'} ${selected.has(row.entryId) ? 'checked' : ''} aria-label="Chọn ${escapeHtml(row.name)}"></td>
      <td class="retake-who"><strong>${escapeHtml(row.name)}</strong><span class="retake-sub">${escapeHtml(row.className || '')}${row.email ? ` · ${escapeHtml(row.email)}` : ''}</span></td>
      <td>${escapeHtml(original)}<span class="retake-sub">${escapeHtml(row.formTitle || '')}</span></td>
      <td>${escapeHtml(retakeTypeLabel(row.retakeType))}${capBadge(row)}</td>
      <td>${badge(row.state.label, row.state.tone)}${row.state.absent ? ` ${badge('Vắng', 'bad')}` : ''}${row.state.reason ? `<span class="retake-reason">${escapeHtml(row.state.reason)}</span>` : ''}</td>
      <td class="num">${row.total ? escapeHtml(formatDashboardScore(row.total)) : '—'}</td>
      <td class="num">${portalCell(row)}${row.retakeType === 'nang_diem' && row.preview ? '<span class="retake-sub">ô (Thi lại)</span>' : ''}</td>
      <td><div class="retake-menu"><button type="button" class="retake-menu-btn" data-menu aria-haspopup="true" aria-label="Thao tác khác cho ${escapeHtml(row.name)}">⋯</button>
        <div class="retake-menu-pop" role="menu">
          ${row.attemptId ? `<a role="menuitem" href="${escapeHtml(gradingUrl(row.classId, row.retakeAssignmentId, row.attemptId, location))}">Chấm chi tiết (Teacher Dashboard)</a>` : '<button type="button" role="menuitem" disabled>Chấm chi tiết (chưa có bài làm)</button>'}
          <button type="button" role="menuitem" data-change-type="${escapeHtml(row.entryId)}" data-to="${row.retakeType === 'nang_diem' ? 'thi_bu' : 'nang_diem'}" ${canEdit ? '' : 'disabled'}>Đổi sang ${row.retakeType === 'nang_diem' ? 'Thi bù' : 'Thi nâng điểm'}</button>
          <button type="button" role="menuitem" class="danger" data-remove="${escapeHtml(row.entryId)}" ${canEdit ? '' : 'disabled'}>Xoá khỏi buổi</button>
        </div></div></td>
    </tr>`;
    }
    function renderRows() {
        const list = rows.filter(r => matchesRetakeFilter(r, filter));
        $('#retake-student-count').textContent = `· ${list.length}${filter ? ` / ${rows.length}` : ''}`;
        $('#retake-rows').innerHTML = list.length ? list.map(rowHtml).join('')
            : `<tr><td colspan="8" class="retake-muted">${rows.length ? 'Không có học viên ở trạng thái này.' : 'Chưa có học viên. Bấm "+ Thêm học viên".'}</td></tr>`;
        const pushBtn = $('#retake-push-btn');
        pushBtn.disabled = !selected.size;
        pushBtn.textContent = `Đẩy điểm Portal (${selected.size})`;
        const selectable = list.filter(r => r.state.selectable);
        const all = $('#retake-select-all');
        all.disabled = !selectable.length;
        all.checked = Boolean(selectable.length) && selectable.every(r => selected.has(r.entryId));
    }
    $('#retake-stats').addEventListener('click', event => {
        const btn = event.target.closest('[data-filter]');
        if (!btn)
            return;
        filter = filter === btn.dataset.filter ? '' : (btn.dataset.filter || '');
        renderStats();
        renderRows();
    });
    $('#retake-select-all').addEventListener('change', event => {
        const on = event.target.checked;
        for (const r of rows.filter(x => matchesRetakeFilter(x, filter) && x.state.selectable))
            (on ? selected.add(r.entryId) : selected.delete(r.entryId));
        renderRows();
    });
    $('#retake-rows').addEventListener('change', event => {
        const box = event.target.closest('[data-select]');
        if (!box)
            return;
        (box.checked ? selected.add(box.dataset.select) : selected.delete(box.dataset.select));
        renderRows();
    });
    // Menu "⋯", đổi loại thi, xoá.
    root.addEventListener('click', event => {
        const target = event.target;
        const menuBtn = target.closest('[data-menu]');
        root.querySelectorAll('.retake-menu.open').forEach(m => { if (!menuBtn || m !== menuBtn.parentElement)
            m.classList.remove('open'); });
        if (menuBtn)
            menuBtn.parentElement.classList.toggle('open');
    });
    $('#retake-rows').addEventListener('click', async (event) => {
        const target = event.target;
        const change = target.closest('[data-change-type]');
        const remove = target.closest('[data-remove]');
        if (!current)
            return;
        if (change && !change.disabled) {
            const to = change.dataset.to;
            const name = rows.find(r => r.entryId === change.dataset.changeType)?.name;
            if (!await ask(retakeConfirmCopy('changeType', { name, to })))
                return;
            try {
                await request(retakePaths.changeType(current.sessionId, change.dataset.changeType), json('POST', { retakeType: to }));
                notify(`Đã đổi sang ${retakeTypeLabel(to)}.`);
                await renderDetail(current.sessionId);
            }
            catch (error) {
                notify(errorText(error), 'error');
            }
        }
        if (remove && !remove.disabled) {
            const name = rows.find(r => r.entryId === remove.dataset.remove)?.name;
            if (!await ask(retakeConfirmCopy('remove', { name })))
                return;
            try {
                await request(retakePaths.student(current.sessionId, remove.dataset.remove), json('DELETE'));
                notify('Đã xoá học viên khỏi buổi.');
                await renderDetail(current.sessionId);
            }
            catch (error) {
                notify(errorText(error), 'error');
            }
        }
    });
    $('#retake-copy-link').addEventListener('click', async () => {
        const input = $('#retake-student-link');
        try {
            await navigator.clipboard.writeText(input.value);
            notify('Đã sao chép link chung của buổi.');
        }
        catch {
            input.select();
        }
    });
    $('#retake-close-btn').addEventListener('click', async () => {
        if (!current || !await ask(retakeConfirmCopy('close')))
            return;
        try {
            await request(retakePaths.close(current.sessionId), json('POST'));
            notify('Đã đóng buổi thi lại.');
            await renderDetail(current.sessionId);
        }
        catch (error) {
            notify(errorText(error), 'error');
        }
    });
    // Xoá buổi đã đóng: chỉ ẩn khỏi danh sách; bài làm và điểm giữ trong hệ thống.
    $('#retake-delete-btn').addEventListener('click', async () => {
        if (!current || current.status !== 'closed')
            return;
        const attempts = (current.students || []).filter((st) => st.hasAttempt).length;
        if (!await ask(retakeConfirmCopy('deleteSession', { count: attempts })))
            return;
        try {
            await request(retakePaths.session(current.sessionId), json('DELETE'));
            current = null;
            // route() ẩn thông báo khi đổi fragment: hiện thông báo sau khi về danh sách.
            window.addEventListener('hashchange', () => notify('Đã xoá buổi thi lại khỏi danh sách.'), { once: true });
            location.hash = '';
        }
        catch (error) {
            notify(errorText(error), 'error');
        }
    });
    // ---------- Thêm học viên: tìm → bài gốc (gợi ý loại thi) → đề thi lại tự chọn ----------
    const addDialog = $('#retake-add-dialog');
    const search = $('#retake-search');
    const hits = $('#retake-hits');
    const originalSel = $('#retake-add-original');
    const addOk = $('#retake-add-ok');
    let searchTimer = null;
    let searchSeq = 0;
    let found = [];
    let picked = null;
    let options = [];
    let pickedForm = null;
    let formsLoading = false;
    function addError(message = '') {
        const el = $('#retake-add-error');
        el.hidden = !message;
        el.textContent = message;
    }
    $('#retake-add-btn').addEventListener('click', () => {
        search.value = '';
        hits.hidden = true;
        $('#retake-add-details').hidden = true;
        picked = null;
        addOk.disabled = true;
        addError();
        addDialog.showModal();
        search.focus();
    });
    search.addEventListener('input', () => {
        if (searchTimer)
            clearTimeout(searchTimer);
        const q = search.value.trim();
        if (q.length < 2) {
            hits.hidden = true;
            return;
        }
        searchTimer = setTimeout(async () => {
            const seq = ++searchSeq;
            try {
                const { students } = await request(retakePaths.searchStudents(q));
                if (seq !== searchSeq)
                    return;
                found = students;
                hits.hidden = false;
                hits.innerHTML = students.length ? students.map((s, i) => `<button type="button" class="retake-hit" role="option" data-hit="${i}">${escapeHtml(s.name)} - ${escapeHtml(s.className)} - ${escapeHtml(s.email || 'Chưa có email')}</button>`).join('')
                    : '<p class="retake-muted retake-pad">Không tìm thấy học viên.</p>';
            }
            catch (error) {
                addError(errorText(error));
            }
        }, SEARCH_DELAY_MS);
    });
    hits.addEventListener('click', async (event) => {
        const hit = event.target.closest('[data-hit]');
        if (!hit || !current)
            return;
        hits.querySelectorAll('[data-hit]').forEach(h => h.setAttribute('aria-selected', String(h === hit)));
        picked = found[Number(hit.dataset.hit)];
        addOk.disabled = true;
        addError();
        try {
            ({ options } = await request(retakePaths.studentOptions(current.sessionId, picked.classId, picked.studentRef)));
            $('#retake-add-picked').textContent = `${picked.name} · ${picked.className} · Khối ${picked.courseCode}`;
            $('#retake-add-details').hidden = false;
            const firstFree = options.findIndex((o) => !o.alreadyInSession);
            originalSel.innerHTML = options.length ? options.map((o, i) => `<option value="${i}" ${o.alreadyInSession ? 'disabled' : ''}>${escapeHtml(o.title)} — ${escapeHtml(o.alreadyInSession ? 'đã có trong buổi' : o.resultLabel)}</option>`).join('')
                : '<option value="">Lớp này chưa có bài được giao nào cho học viên</option>';
            if (firstFree >= 0)
                originalSel.value = String(firstFree);
            await onOriginalChange();
        }
        catch (error) {
            addError(errorText(error));
        }
    });
    async function onOriginalChange() {
        const option = options[Number(originalSel.value)];
        const suggest = $('#retake-add-suggest');
        pickedForm = null;
        addOk.disabled = true;
        if (!option || option.alreadyInSession) {
            suggest.hidden = true;
            $('#retake-add-form-info').textContent = '';
            return;
        }
        suggest.hidden = false;
        suggest.innerHTML = `<strong>Gợi ý: ${escapeHtml(retakeTypeLabel(option.suggestedType))}</strong> — ${escapeHtml(option.suggestedType === 'nang_diem' ? 'học viên đã có điểm chính thức bài này.' : 'học viên chưa có điểm chính thức bài này.')}`;
        const radio = root.querySelector(`input[name="retake-type"][value="${option.suggestedType}"]`);
        if (radio)
            radio.checked = true;
        formsLoading = true;
        renderAddForm();
        try {
            const { forms } = await request(retakePaths.forms(option.courseCode, option.assignmentId));
            pickedForm = forms[0] || null;
        }
        catch (error) {
            addError(errorText(error));
        }
        formsLoading = false;
        renderAddForm();
    }
    originalSel.addEventListener('change', () => { void onOriginalChange(); });
    // Đề theo loại thi (máy chủ áp cùng luật): thi bù làm lại đúng đề bài gốc, thi nâng điểm dùng đề thi lại của bài test.
    function renderAddForm() {
        const option = options[Number(originalSel.value)];
        const info = $('#retake-add-form-info');
        if (!option || option.alreadyInSession)
            return;
        const retakeType = root.querySelector('input[name="retake-type"]:checked')?.value;
        if (retakeType === 'thi_bu') {
            info.textContent = 'Đề: đề gốc của bài test (thi bù làm lại đúng đề lớp đã được giao).';
            addOk.disabled = false;
            return;
        }
        addOk.disabled = !pickedForm;
        if (formsLoading) {
            info.textContent = 'Đang tìm đề thi lại…';
            return;
        }
        info.innerHTML = pickedForm
            ? `Đề thi lại: <strong>${escapeHtml(pickedForm.title)}${pickedForm.version ? ` · v${pickedForm.version}` : ''}</strong> (tự chọn, mỗi bài test có một đề thi lại).`
            : '<span class="retake-error">Bài test này chưa có đề thi lại đã phát hành; thi nâng điểm cần đề thi lại. Tạo ở Test Studio → Đề thi lại.</span>';
    }
    root.querySelectorAll('input[name="retake-type"]').forEach(radio => radio.addEventListener('change', renderAddForm));
    $('#retake-add-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const option = options[Number(originalSel.value)];
        const retakeType = root.querySelector('input[name="retake-type"]:checked')?.value;
        if (!current || !picked || !option || !retakeType || (retakeType === 'nang_diem' && !pickedForm))
            return;
        addOk.disabled = true;
        try {
            await request(retakePaths.students(current.sessionId), json('POST', {
                originalAssignmentId: option.assignmentId, studentRef: picked.studentRef, retakeType,
                ...(retakeType === 'nang_diem' ? { formVersionId: pickedForm.formVersionId } : {})
            }));
            addDialog.close();
            notify(`Đã thêm ${picked.name} (${retakeTypeLabel(retakeType)}).`);
            await renderDetail(current.sessionId);
        }
        catch (error) {
            addOk.disabled = false;
            addError(errorText(error));
        }
    });
    // ---------- Nhập học viên từ file: đọc file → máy chủ giải từng dòng (dry-run) → QM sửa → thêm ----------
    const importDialog = $('#retake-import-dialog');
    const importFile = $('#retake-import-file');
    const importPaste = $('#retake-import-paste');
    const importOk = $('#retake-import-ok');
    let importRows = [];
    let importResult = null;
    let importChoices = {};
    let importFormOverrides = {};
    const importForms = new Map();
    let importDone = false;
    let importSource = 'file';
    function importError(message = '') {
        const el = $('#retake-import-error');
        el.hidden = !message;
        el.textContent = message;
    }
    function downloadText(text, fileName) {
        const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
        const link = root.createElement('a');
        link.href = url;
        link.download = fileName;
        root.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    }
    // Đọc sheet đầu của file thành bảng ô. Excel cần thư viện XLSX (tải khi cần), CSV đọc trực tiếp.
    async function readFileMatrix(file) {
        const name = file.name.toLowerCase();
        if (!name.endsWith('.xlsx') && !name.endsWith('.xls'))
            return parseCsvRows(await file.text());
        const w = window;
        if (typeof w.XLSX === 'undefined') {
            await new Promise((resolve, reject) => {
                const script = root.createElement('script');
                script.src = './vendor/xlsx.full.min.js';
                script.onload = () => resolve();
                script.onerror = () => reject(new Error('Không tải được thư viện đọc Excel. Hãy lưu file dạng CSV UTF-8 rồi chọn lại.'));
                root.head.appendChild(script);
            });
        }
        const workbook = w.XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' });
        return parseCsvRows(w.XLSX.utils.sheet_to_csv(workbook.Sheets[workbook.SheetNames[0]]));
    }
    async function runImport(dryRun) {
        if (!current || !importRows.length)
            return;
        importError();
        importOk.disabled = true;
        try {
            importResult = await request(`${retakePaths.students(current.sessionId)}/import`, json('POST', {
                dryRun, rows: importRows, choices: importChoices, formOverrides: importFormOverrides
            }));
            importDone = !dryRun;
            if (dryRun)
                await loadImportForms();
            renderImport();
            if (!dryRun) {
                notify(`Đã thêm ${importResult.added || 0} học viên từ ${importSource === 'file' ? 'file' : 'dữ liệu dán'}.`);
                await renderDetail(current.sessionId);
            }
        }
        catch (error) {
            importError(errorText(error));
            importOk.disabled = importDone || !importResult?.summary?.importable;
        }
    }
    // Đề thi lại theo khối, để QM đổi đề cho cả nhóm cùng ô test khi có nhiều đề.
    async function loadImportForms() {
        const codes = new Set();
        for (const row of importResult?.rows || [])
            if (row.resolved?.testKey)
                codes.add(courseCodeOfTestKey(row.resolved.testKey));
        await Promise.all([...codes].filter(code => !importForms.has(code)).map(async (code) => {
            try {
                importForms.set(code, (await request(retakePaths.forms(code))).forms || []);
            }
            catch {
                importForms.set(code, []);
            }
        }));
    }
    function importRowHtml(result) {
        const input = importRows.find(row => row.row === result.row);
        const status = retakeImportStatusView(result.status);
        const r = result.resolved;
        const student = r
            ? `<strong>${escapeHtml(r.studentName)}</strong><div class="retake-muted">${escapeHtml(r.className)}</div>`
            : `${escapeHtml(input?.name || '')}<div class="retake-muted">${escapeHtml(input?.className || '')} · ${escapeHtml(input?.email || '')}</div>`;
        const original = r ? `${escapeHtml(r.originalTitle)}<div class="retake-muted">${escapeHtml(r.formTitle)}</div>` : escapeHtml(input?.test || '');
        const fixes = [];
        if (result.suggestion) {
            fixes.push(`<button type="button" class="btn-secondary btn-sm" data-import-accept="${result.row}">Dùng ${escapeHtml(result.suggestion.name)} (${escapeHtml(result.suggestion.className)})</button>`);
        }
        if (result.candidates?.students?.length) {
            fixes.push(`<select data-import-student="${result.row}" aria-label="Chọn học viên"><option value="">Chọn học viên…</option>${result.candidates.students.map((s) => `<option value="${escapeHtml(s.studentRef)}">${escapeHtml(s.name)} · ${escapeHtml(s.email || 'chưa có email')}</option>`).join('')}</select>`);
        }
        if (result.candidates?.originals?.length) {
            fixes.push(`<select data-import-original="${result.row}" aria-label="Chọn bài gốc"><option value="">Chọn bài gốc…</option>${result.candidates.originals.map((o) => `<option value="${escapeHtml(o.assignmentId)}">${escapeHtml(o.title)}</option>`).join('')}</select>`);
        }
        const messages = (result.messages || []).map((m) => `<li data-level="${m.level}">${escapeHtml(m.text)}</li>`).join('');
        return `<tr>
      <td class="num">${result.row}</td>
      <td>${student}</td>
      <td>${original}</td>
      <td>${r ? escapeHtml(retakeTypeLabel(r.retakeType)) : '—'}</td>
      <td>${badge(status.label, status.tone)}${messages ? `<ul class="retake-import-msgs">${messages}</ul>` : ''}${!importDone && fixes.length ? `<div class="retake-import-fix">${fixes.join('')}</div>` : ''}</td>
    </tr>`;
    }
    function renderImport() {
        const summary = importResult?.summary;
        const summaryEl = $('#retake-import-summary');
        summaryEl.hidden = !summary;
        if (summary) {
            const parts = [
                importDone ? badge(`Đã thêm ${importResult.added || 0}`, 'ok') : badge(`Thêm được ${summary.importable}`, 'ok'),
                summary.warning ? badge(`${summary.warning} cảnh báo`, 'warn') : '',
                summary.error ? badge(`${summary.error} lỗi`, 'bad') : '',
                summary.already ? badge(`${summary.already} đã có`, 'info') : '',
                summary.duplicate ? badge(`${summary.duplicate} trùng`) : ''
            ];
            summaryEl.innerHTML = `<span>${summary.total} dòng:</span> ${parts.filter(Boolean).join(' ')}`;
        }
        // Đổi đề thi lại theo nhóm ô test (chỉ học viên thi nâng điểm; chỉ hiện khi ô đó có nhiều đề thi lại). Thi bù luôn dùng đề gốc.
        const formsEl = $('#retake-import-forms');
        const groups = new Map();
        for (const row of importResult?.rows || []) {
            if (row.resolved?.retakeType === 'nang_diem' && !groups.has(row.resolved.testKey))
                groups.set(row.resolved.testKey, row.resolved);
        }
        const selectable = [...groups.entries()].map(([testKey, resolved]) => ({
            testKey, resolved, forms: (importForms.get(courseCodeOfTestKey(testKey)) || []).filter((f) => f.testKey === testKey)
        })).filter(group => group.forms.length > 1);
        formsEl.hidden = importDone || !selectable.length;
        formsEl.innerHTML = selectable.map(group => `<label>Đề thi lại ${escapeHtml(group.testKey.toUpperCase())}
      <select data-import-form="${escapeHtml(group.testKey)}">${group.forms.map((f) => `<option value="${escapeHtml(f.formVersionId)}" ${f.formVersionId === group.resolved.formVersionId ? 'selected' : ''}>${escapeHtml(f.title)}${f.version ? ` · v${f.version}` : ''}</option>`).join('')}</select></label>`).join('');
        const table = $('#retake-import-table');
        table.hidden = !importResult;
        table.innerHTML = importResult ? `<table class="retake-table retake-import-table">
      <thead><tr><th class="num">Dòng</th><th>Học viên</th><th>Bài gốc · Đề</th><th>Loại thi</th><th>Trạng thái</th></tr></thead>
      <tbody>${importResult.rows.map(importRowHtml).join('')}</tbody></table>` : '';
        $('#retake-import-errors').hidden = !importResult?.rows?.some((row) => row.status === 'error');
        importOk.textContent = importDone ? 'Đã thêm' : `Thêm ${summary?.importable || 0} học viên vào buổi`;
        importOk.disabled = importDone || !summary?.importable;
    }
    $('#retake-import-btn').addEventListener('click', () => {
        importRows = [];
        importResult = null;
        importChoices = {};
        importFormOverrides = {};
        importDone = false;
        importFile.value = '';
        importPaste.value = '';
        importError();
        renderImport();
        importOk.textContent = 'Thêm vào buổi';
        importDialog.showModal();
    });
    $('#retake-import-template').addEventListener('click', () => downloadText(retakeImportTemplateCsv(), 'mau-hoc-vien-thi-lai.csv'));
    $('#retake-import-errors').addEventListener('click', () => {
        if (importResult)
            downloadText(retakeImportErrorsCsv(importResult.rows, importRows), 'hoc-vien-thi-lai-loi.csv');
    });
    // File và dữ liệu dán đi chung một đường: đọc thành các dòng → máy chủ giải (dry-run) → xem trước.
    async function previewImport(read) {
        importResult = null;
        importChoices = {};
        importFormOverrides = {};
        importDone = false;
        importError();
        renderImport();
        try {
            const { rows: parsed, error } = await read();
            if (error) {
                importRows = [];
                importError(error);
                return;
            }
            importRows = parsed;
            await runImport(true);
        }
        catch (error) {
            importError(errorText(error));
        }
    }
    importFile.addEventListener('change', () => {
        const file = importFile.files?.[0];
        if (!file) {
            importRows = [];
            importResult = null;
            renderImport();
            return;
        }
        importPaste.value = '';
        importSource = 'file';
        void previewImport(async () => readRetakeImportRows(await readFileMatrix(file)));
    });
    $('#retake-import-paste-btn').addEventListener('click', () => {
        importFile.value = '';
        importSource = 'paste';
        void previewImport(async () => readRetakePastedRows(importPaste.value));
    });
    // Sửa trong bước xem trước: chấp nhận gợi ý, chọn người, chọn bài gốc, đổi đề theo nhóm → giải lại.
    $('#retake-import-table').addEventListener('click', event => {
        const btn = event.target.closest('[data-import-accept]');
        if (!btn)
            return;
        const row = btn.dataset.importAccept;
        const suggestion = importResult?.rows?.find((r) => String(r.row) === row)?.suggestion;
        if (!suggestion)
            return;
        importChoices[row] = { ...importChoices[row], studentRef: suggestion.studentRef };
        void runImport(true);
    });
    $('#retake-import-table').addEventListener('change', event => {
        const select = event.target;
        const studentRow = select.dataset.importStudent;
        const originalRow = select.dataset.importOriginal;
        if (!select.value || (!studentRow && !originalRow))
            return;
        if (studentRow)
            importChoices[studentRow] = { ...importChoices[studentRow], studentRef: select.value };
        if (originalRow)
            importChoices[originalRow] = { ...importChoices[originalRow], originalAssignmentId: select.value };
        void runImport(true);
    });
    $('#retake-import-forms').addEventListener('change', event => {
        const select = event.target;
        if (!select.dataset.importForm)
            return;
        importFormOverrides[select.dataset.importForm] = select.value;
        void runImport(true);
    });
    importOk.addEventListener('click', async () => {
        const summary = importResult?.summary;
        if (!summary?.importable)
            return;
        const skipped = summary.total - summary.importable;
        if (!await ask(retakeConfirmCopy('import', { count: summary.importable, skipped })))
            return;
        void runImport(false);
    });
    // ---------- Đẩy điểm Portal theo lô ----------
    const pushDialog = $('#retake-push-dialog');
    const pushOk = $('#retake-push-ok');
    let plan = [];
    $('#retake-push-btn').addEventListener('click', async () => {
        if (!current || !selected.size)
            return;
        plan = pushGroups(rows, selected);
        const body = $('#retake-push-body');
        body.innerHTML = '<p class="retake-muted">Đang kiểm tra cột Portal…</p>';
        pushOk.disabled = true;
        pushOk.hidden = false;
        pushDialog.showModal();
        // Mỗi bài: cột đã gắn, hoặc cột gợi ý (gắn khi xác nhận), hoặc để QM chọn.
        await Promise.all(plan.map(async (group) => {
            try {
                const s = await request(retakePaths.portalSuggestion(group.classId, group.assignmentId));
                group.suggestion = s;
                group.columnId = s.linkedPortalClassTestId || s.suggested?.portalClassTestId || null;
            }
            catch (error) {
                group.error = errorText(error);
            }
        }));
        renderPushPlan();
    });
    function columnName(group) {
        const tests = group.suggestion?.candidates || [];
        return tests.find((t) => t.portalClassTestId === group.columnId)?.name || '';
    }
    function renderPushPlan() {
        const blocked = rows.filter(r => r.state.key === 'error' && plan.some(g => g.assignmentId === r.retakeAssignmentId));
        $('#retake-push-body').innerHTML = plan.map((group, gi) => {
            const first = group.rows[0];
            const candidates = group.suggestion?.candidates || [];
            // Luôn là ô chọn: chọn sẵn cột đang gắn, rồi cột gợi ý; QM đổi được (kể cả cột gắn nhầm). Dòng dưới giải thích lý do.
            const hint = portalColumnHint(group.suggestion, group.columnId);
            const options = candidates.map((t) => `<option value="${t.portalClassTestId}"${t.portalClassTestId === group.columnId ? ' selected' : ''}>${escapeHtml(t.name)} (tối đa ${t.maxScore})</option>`).join('');
            const column = group.error
                ? `<p class="retake-error">${escapeHtml(group.error)}</p>`
                : `<div class="retake-push-column">
            <label>Cột Portal <select data-column="${gi}"><option value="">— Chọn cột —</option>${options}</select></label>
            ${group.columnId ? `<p class="retake-push-target">${escapeHtml(portalTargetText(first.retakeType === 'nang_diem' ? 'retake' : 'original', columnName(group)))}</p>` : ''}
            <p class="retake-push-hint" data-push-hint="${gi}"${hint.tone ? ` data-tone="${hint.tone}"` : ''}>${escapeHtml(hint.text)}</p>
          </div>`;
            return `<section class="retake-push-group">
        <h3>${escapeHtml(first.className)} · ${escapeHtml(retakeTypeLabel(first.retakeType))} · ${escapeHtml(String(first.originalTitle || '').split(' · ').slice(0, -1).join(' · '))}</h3>
        ${column}
        <table class="retake-push-table">
          <thead><tr><th>Học viên</th><th class="num">Điểm bài Webtest</th><th class="num">Quy đổi</th><th class="num">Điểm đẩy lên Portal</th><th class="num">Portal hiện có</th></tr></thead>
          <tbody>${group.rows.map((r) => {
                const view = previewRowView(r.preview || { studentRef: r.studentRef, status: 'blocked' });
                return `<tr><td>${escapeHtml(r.name)}</td>
            <td class="num">${escapeHtml(view.webtestText !== '—' ? view.webtestText : formatDashboardScore(r.total))}</td>
            <td class="num">${escapeHtml(view.convertedText)}</td>
            <td class="num"><strong>${escapeHtml(view.pushText)}</strong>${view.pushNote ? `<span class="retake-sub">${escapeHtml(view.pushNote)}</span>` : ''}</td>
            <td class="num">${escapeHtml(view.portalText)}</td></tr>`;
            }).join('')}</tbody></table>
        <p class="retake-push-status" data-push-status="${gi}"></p>
      </section>`;
        }).join('') + (blocked.length ? `<p class="retake-muted">Không đẩy: ${blocked.map(r => `${escapeHtml(r.name)} — ${escapeHtml(r.state.reason)}`).join('; ')}.</p>` : '');
        pushOk.disabled = !plan.some(g => !g.error && g.columnId);
    }
    $('#retake-push-body').addEventListener('change', event => {
        const select = event.target.closest('[data-column]');
        if (!select)
            return;
        plan[Number(select.dataset.column)].columnId = select.value ? Number(select.value) : null;
        renderPushPlan();
    });
    // Từng bài: gắn cột nếu chưa gắn → xem trước mới (vân tay mới) → đồng bộ đúng các học viên đã chọn còn "điền được".
    pushOk.addEventListener('click', async () => {
        pushOk.disabled = true;
        let failures = 0;
        for (const [gi, group] of plan.entries()) {
            const status = root.querySelector(`[data-push-status="${gi}"]`);
            const say = (text, tone = '') => { status.textContent = text; status.dataset.tone = tone; };
            if (group.error || !group.columnId) {
                say('Bỏ qua: chưa có cột Portal.', 'bad');
                failures += 1;
                continue;
            }
            try {
                if (group.suggestion?.linkedPortalClassTestId !== group.columnId) {
                    say('Đang gắn cột Portal…');
                    await request(retakePaths.portalLink(group.classId, group.assignmentId), json('POST', { portalClassTestId: group.columnId }));
                }
                say('Đang xem trước…');
                const { preview } = await request(portalSyncPreviewPath(group.classId, group.assignmentId));
                const ready = new Set((preview.rows || []).filter((r) => r.status === 'ready').map((r) => r.studentRef));
                const refs = group.refs.filter((r) => ready.has(r));
                if (!refs.length) {
                    say('Không còn học viên nào điền được (ô Portal đã có điểm hoặc bị chặn).', 'bad');
                    failures += 1;
                    continue;
                }
                say('Đang ghi điểm và đọc lại xác nhận…');
                const { sync } = await request(portalSyncPath(group.classId, group.assignmentId), json('POST', syncRequestBody(preview.fingerprint, refs)));
                const bad = (sync.summary.failed || 0) + (sync.summary.mismatch || 0) + (sync.summary.blocked || 0);
                if (bad || sync.stopped)
                    failures += 1;
                say(`${sync.stopped ? `Đã dừng: ${portalSyncErrorView({ code: sync.stopped }).message} ` : ''}${syncSummaryText(sync.summary)}`, bad || sync.stopped ? 'bad' : 'ok');
            }
            catch (error) {
                failures += 1;
                say(portalSyncErrorView(error).message, 'bad');
            }
        }
        pushOk.hidden = true;
        selected.clear();
        notify(failures ? 'Đã đẩy điểm, có bài chưa thành công — xem chi tiết trong hộp thoại.' : 'Đã đẩy điểm và đọc lại xác nhận trên Portal.', failures ? 'error' : 'ok');
        if (current)
            await renderDetail(current.sessionId);
    });
    // ---------- Chế độ coi thi ----------
    async function loadRoom() {
        if (!current || roomLoading)
            return;
        roomLoading = true;
        const sessionId = current.sessionId;
        const box = $('#retake-room-body');
        try {
            const { room } = await request(retakePaths.room(sessionId));
            if (current?.sessionId !== sessionId)
                return;
            const waiting = (room.assignments || []).some((a) => a.status === 'waiting');
            // Bộ đếm "sẵn sàng" và 2 nút điều khiển chỉ dành cho Thi tập trung; buổi toàn Tự giám sát thì ẩn.
            // Chưa có bài nào thì theo chế độ của buổi.
            const hasExam = (room.assignments || []).length ? (room.assignments || []).some((a) => a.mode !== 'self') : current.mode === 'exam';
            const selfCount = Number(room.selfCount) || 0;
            $('#retake-room-summary').textContent = [hasExam ? `${room.readyCount}/${room.totalCount} sẵn sàng` : '', selfCount ? `${selfCount} học viên Tự giám sát` : ''].filter(Boolean).join(' · ');
            $('#retake-start-btn').disabled = !waiting || current.status !== 'open';
            $('#retake-start-btn').hidden = !hasExam;
            $('#retake-self-btn').hidden = !hasExam;
            roomStudents = room.students || [];
            roomAssignments = room.assignments || [];
            const now = Date.now();
            if (roomDiffSession !== sessionId) {
                roomDiff = null;
                roomDiffSession = sessionId;
                proctorAlerts = [];
            }
            const { state, events } = diffRoom(roomDiff, roomStudents, now);
            roomDiff = state;
            // Lần rời đã khép (quay lại hoặc đã nộp bài) thì thôi nhắc lại bằng âm báo.
            for (const a of proctorAlerts)
                if (a.stillOpen && a.incidentId && state.incidents.get(a.incidentId) !== 'open')
                    a.stillOpen = false;
            applyRoomEvents(events, now);
            renderRoom(now);
        }
        catch (error) {
            box.innerHTML = `<p class="retake-error">${escapeHtml(errorText(error))}</p>`;
        }
        finally {
            roomLoading = false;
        }
    }
    function renderRoom(now) {
        const errors = roomAssignments.filter((a) => !a.ok);
        const awayCount = roomStudents.filter(s => openLeave(s)).length;
        const filterBtn = $('#retake-away-filter');
        filterBtn.textContent = `Đang rời (${awayCount})`;
        filterBtn.classList.toggle('active', awayOnly);
        filterBtn.setAttribute('aria-pressed', String(awayOnly));
        const shown = awayOnly ? roomStudents.filter(s => openLeave(s)) : roomStudents;
        // Nhãn "Tự giám sát" trên từng dòng chỉ cần khi buổi có cả hai chế độ.
        const mixed = roomStudents.some(s => isSelfProctored(s)) && roomStudents.some(s => !isSelfProctored(s));
        $('#retake-room-body').innerHTML = (current.mode !== 'exam' ? '<p class="retake-muted">Buổi tự giám sát: học viên tự bắt đầu trong hạn, không có phòng chờ. Tiến độ và giờ hoạt động lấy theo lần tự lưu bài gần nhất, có thể trễ vài chục giây.</p>' : '')
            + errors.map((a) => `<p class="retake-error">${escapeHtml(a.className)} · ${escapeHtml(a.formTitle)}: ${escapeHtml(a.message || a.error)}</p>`).join('')
            + (groupByClass(shown).map(group => `<section class="retake-card retake-room-group">
          <h3>Lớp ${escapeHtml(group.className)} <span class="retake-muted">· ${group.rows.length} học viên</span></h3>
          ${sortRoomRows(group.rows).map((s) => roomRowHtml(s, now, mixed)).join('')}
        </section>`).join('') || `<p class="retake-muted">${awayOnly ? 'Không có học viên nào đang rời bài.' : 'Chưa có học viên trong phòng thi.'}</p>`);
        if (incidentDialogKey)
            renderIncidentDialog();
    }
    // Dòng học viên 2 tầng: tầng 1 tên (được xuống dòng) + một nhãn trạng thái; tầng 2 các mẩu thông tin xám
    // (chế độ, kết nối/giờ hoạt động, tiến độ, hạn), mỗi mẩu không ngắt giữa chừng, + nút rời bài ở cuối.
    // Nút rời bài có viền, biểu tượng danh sách và mũi tên để khác hẳn chữ thông tin; chi tiết giờ ở chú thích và hộp chi tiết.
    const AWAY_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>';
    const AWAY_CHEVRON = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';
    function roomStatusBadge(s) {
        if (s.autoSubmitted)
            return badge('Bị tự nộp', 'bad');
        return badge(formatExamRoomStatus(s.status), s.status === 'submitted' ? 'ok' : (s.status === 'in_progress' ? 'info' : ''));
    }
    function roomRowHtml(s, now, mixed) {
        const away = awaySummary(s, now);
        const self = isSelfProctored(s);
        const awayBtn = away.text
            ? `<button type="button" class="retake-away" data-incidents="${escapeHtml(studentKey(s))}"${away.open ? ' data-open="true"' : ''} title="${escapeHtml(`${away.detail}. Bấm để xem từng lần rời bài.`)}" aria-label="${escapeHtml(`${away.detail}. Xem các lần rời bài của ${s.name || 'học viên'}`)}">${AWAY_ICON}<span>${escapeHtml(away.text)}</span>${AWAY_CHEVRON}</button>`
            : '';
        const progress = s.status === 'in_progress' && Number.isInteger(s.progress?.total) && s.progress.total > 0 ? `Đã làm ${s.progress.answered}/${s.progress.total} câu` : '';
        const deadline = formatRoomDeadline(s.deadlineAt, now);
        const pieces = [
            self && mixed ? '<span class="retake-room-mode">Tự giám sát</span>' : '',
            escapeHtml(self ? (s.lastActivityAt && s.status === 'in_progress' ? `Hoạt động lúc ${formatVnClock(s.lastActivityAt)}` : '') : formatExamConnectionStatus(s.connectionStatus)),
            escapeHtml(progress),
            deadline && s.status !== 'submitted' ? `hạn ${escapeHtml(deadline)}` : ''
        ].filter(Boolean).map(piece => `<span>${piece}</span>`).join('');
        return `<div class="retake-room-row${away.open ? ' is-away' : ''}">
      <div class="retake-room-main"><span class="retake-room-name">${escapeHtml(s.name)}</span>${roomStatusBadge(s)}</div>
      <div class="retake-room-meta"><span class="retake-sub retake-room-facts">${pieces}</span>${awayBtn}</div></div>`;
    }
    // Danh sách mọi lần rời của một học viên; vẽ lại theo mỗi lần tải khi đang mở.
    function renderIncidentDialog() {
        const s = roomStudents.find(item => studentKey(item) === incidentDialogKey);
        $('#retake-incident-sub').textContent = s ? `Lớp ${s.className || '—'} · ${s.name || 'Học viên'}` : 'Học viên không còn trong phòng thi.';
        const list = s ? [...studentIncidents(s)].reverse() : [];
        const now = Date.now();
        // Học viên Tự giám sát có thể còn lần rời từ Thi tập trung (trước khi chuyển chế độ): thêm cột Chế độ.
        const withMode = Boolean(s && isSelfProctored(s));
        const limitNote = s && withMode ? ` Giới hạn Tự giám sát: ${Number(s.exitLimit) || 0} lần; chỉ lần rời ở Tự giám sát trong lần làm hiện tại mới tính vào giới hạn.` : '';
        $('#retake-incident-body').innerHTML = list.length
            ? `<table class="retake-incident-table"><thead><tr><th>Loại</th>${withMode ? '<th>Chế độ</th>' : ''}<th>Rời lúc</th><th>Quay lại</th><th class="num">Thời lượng</th></tr></thead><tbody>${list.map(item => {
                const closed = Boolean(s && closedWithoutReturn(s, item));
                const away = !item.endedAt && !closed;
                const ended = item.endedAt ? Date.parse(item.endedAt) : now;
                const back = item.endedAt ? escapeHtml(formatVnClock(item.endedAt, { seconds: true })) : (closed ? '<span class="retake-muted">Không quay lại</span>' : '<b>Đang rời</b>');
                const duration = item.type === 'device_switch' || closed ? '—' : escapeHtml(formatAwayDuration(ended - Date.parse(item.startedAt || '')));
                return `<tr${away ? ' class="is-away"' : ''}><td>${escapeHtml(incidentTypeLabel(item.type))}</td>${withMode ? `<td>${item.mode === 'self' ? 'Tự giám sát' : 'Thi tập trung'}</td>` : ''}<td>${escapeHtml(formatVnClock(item.startedAt, { seconds: true }))}</td>
          <td>${back}</td><td class="num">${duration}</td></tr>`;
            }).join('')}</tbody></table><p class="retake-muted">Giờ Việt Nam. Hiện tối đa 50 lần gần nhất.${limitNote}</p>`
            : '<p class="retake-muted">Chưa có lần rời bài nào.</p>';
    }
    $('#retake-room-body').addEventListener('click', event => {
        const btn = event.target.closest('[data-incidents]');
        if (!btn)
            return;
        incidentDialogKey = btn.dataset.incidents || '';
        renderIncidentDialog();
        $('#retake-incident-dialog').showModal();
    });
    $('#retake-incident-close').addEventListener('click', () => $('#retake-incident-dialog').close());
    $('#retake-incident-dialog').addEventListener('close', () => { incidentDialogKey = ''; });
    $('#retake-away-filter').addEventListener('click', () => { awayOnly = !awayOnly; renderRoom(Date.now()); });
    // ---------- Cảnh báo coi thi: toast, âm báo, tiêu đề tab, thông báo hệ điều hành ----------
    function applyRoomEvents(events, now) {
        const loud = [];
        for (const event of events) {
            const text = alertText(event);
            if (event.kind === 'returned') {
                const existing = proctorAlerts.find(a => a.incidentId === event.incidentId);
                if (existing)
                    Object.assign(existing, { kind: 'returned', text, stillOpen: false });
                else
                    proctorAlerts.unshift({ id: `returned:${event.incidentId}`, kind: 'returned', text, incidentId: event.incidentId, acknowledged: false, stillOpen: false, lastSoundAt: now });
                continue;
            }
            proctorAlerts.unshift({ id: `${event.kind}:${event.incidentId || event.studentKey}:${now}`, kind: event.kind, text, incidentId: event.incidentId, acknowledged: false, stillOpen: event.kind === 'left', lastSoundAt: now });
            if (event.sound)
                loud.push(text);
        }
        if (loud.length)
            signal(loud);
        else if (proctorAlerts.some(a => needsReminder(a, now))) {
            for (const a of proctorAlerts)
                if (needsReminder(a, now))
                    a.lastSoundAt = now;
            beep();
        }
        renderAlerts();
    }
    function signal(texts) {
        if (!alertsWanted)
            return;
        beep();
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            try {
                const note = new Notification('Coi thi lại', { body: texts[0] + (texts.length > 1 ? ` (và ${texts.length - 1} sự kiện khác)` : ''), tag: 'retake-proctor' });
                note.onclick = () => { window.focus(); note.close(); };
            }
            catch { /* trình duyệt không cho tạo thông báo: vẫn còn toast và âm báo */ }
        }
    }
    function audioReady() { return Boolean(audio && audio.state === 'running'); }
    function unlockAudio() {
        try {
            audio ||= new AudioContext();
            void audio.resume().then(updateAlertsUi, updateAlertsUi);
        }
        catch {
            audio = null;
        }
    }
    // Hai tiếng bíp ngắn, tạo bằng Web Audio (không cần file âm thanh).
    function beep() {
        if (!alertsWanted || !audio || !audioReady())
            return;
        const start = audio.currentTime;
        for (const [offset, freq] of [[0, 880], [0.22, 660]]) {
            const osc = audio.createOscillator();
            const gain = audio.createGain();
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0.0001, start + offset);
            gain.gain.exponentialRampToValueAtTime(0.3, start + offset + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.18);
            osc.connect(gain).connect(audio.destination);
            osc.start(start + offset);
            osc.stop(start + offset + 0.2);
        }
    }
    function renderAlerts() {
        const pending = proctorAlerts.filter(a => !a.acknowledged);
        const { visible, hiddenCount } = toastStack(pending);
        $('#retake-alerts').innerHTML = visible.map(a => `<div class="retake-toast" data-kind="${a.kind}" role="${a.kind === 'returned' ? 'status' : 'alert'}">
        <p>${escapeHtml(a.text)}</p><button type="button" class="btn-secondary btn-sm" data-ack="${escapeHtml(a.id)}">Đã thấy</button></div>`).join('')
            + (hiddenCount ? `<div class="retake-toast retake-toast-more"><p>và ${hiddenCount} học viên khác</p><button type="button" class="btn-secondary btn-sm" data-ack="*">Đã thấy tất cả</button></div>` : '');
        const loudCount = pending.filter(a => a.kind !== 'returned').length;
        if (titleTimer)
            clearInterval(titleTimer);
        titleTimer = null;
        root.title = baseTitle;
        if (loudCount && alertsWanted) {
            let on = false;
            titleTimer = setInterval(() => { on = !on; root.title = on ? `(${loudCount}) Học viên rời bài` : baseTitle; }, TITLE_FLASH_MS);
        }
    }
    $('#retake-alerts').addEventListener('click', event => {
        const id = event.target.closest('[data-ack]')?.dataset.ack;
        if (!id)
            return;
        for (const a of proctorAlerts)
            if (id === '*' || a.id === id)
                a.acknowledged = true;
        proctorAlerts = proctorAlerts.filter(a => !a.acknowledged);
        renderAlerts();
    });
    function updateAlertsUi() {
        const btn = $('#retake-alerts-btn');
        const status = $('#retake-alerts-status');
        const on = alertsWanted && audioReady();
        btn.setAttribute('aria-pressed', String(on));
        btn.textContent = on ? 'Tắt cảnh báo' : (alertsWanted ? 'Bấm để bật lại âm báo' : 'Bật cảnh báo');
        btn.classList.toggle('retake-alerts-relock', alertsWanted && !on);
        const perm = typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
        const os = perm === 'granted' ? ' · thông báo hệ điều hành' : (perm === 'denied'
            ? ' · thông báo hệ điều hành bị chặn (mở lại: bấm biểu tượng cạnh địa chỉ trang → Thông báo → Cho phép)' : '');
        status.textContent = on ? `Đang bật: âm báo${os}.` : (alertsWanted ? 'Trình duyệt tắt âm sau khi tải lại trang.' : 'Cảnh báo đang tắt.');
    }
    $('#retake-alerts-btn').addEventListener('click', async () => {
        if (alertsWanted && audioReady()) {
            alertsWanted = false;
        }
        else {
            alertsWanted = true;
            unlockAudio();
            if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
                try {
                    await Notification.requestPermission();
                }
                catch { /* bỏ qua: vẫn có toast và âm báo */ }
            }
            setTimeout(beep, 50);
        }
        try {
            localStorage.setItem(ALERTS_KEY, alertsWanted ? '1' : '0');
        }
        catch { /* chế độ riêng tư */ }
        updateAlertsUi();
        renderAlerts();
    });
    // Sau F5 trình duyệt khoá âm thanh: bất kỳ cú bấm nào trên trang cũng mở lại.
    root.addEventListener('pointerdown', () => { if (alertsWanted && !audioReady())
        unlockAudio(); });
    updateAlertsUi();
    $('#retake-start-btn').addEventListener('click', async () => {
        if (!current || !await ask(retakeConfirmCopy('start')))
            return;
        try {
            const { assignments } = await request(retakePaths.start(current.sessionId), json('POST'));
            const failed = assignments.filter((a) => !a.ok);
            notify(failed.length ? `Có ${failed.length} bài chưa bắt đầu được: ${failed.map((a) => a.message).join('; ')}` : 'Đã bắt đầu bài cho cả buổi.', failed.length ? 'error' : 'ok');
            await loadRoom();
        }
        catch (error) {
            notify(errorText(error), 'error');
        }
    });
    $('#retake-self-btn').addEventListener('click', async () => {
        if (!current)
            return;
        const answer = await ask(retakeConfirmCopy('selfProctoring'), parseExitLimit);
        if (!answer)
            return;
        try {
            const { assignments } = await request(retakePaths.selfProctoring(current.sessionId), json('POST', { exitLimit: answer.value }));
            const failed = assignments.filter((a) => !a.ok);
            notify(failed.length ? `Có ${failed.length} bài chưa chuyển được: ${failed.map((a) => a.message).join('; ')}` : 'Đã chuyển sang Tự giám sát.', failed.length ? 'error' : 'ok');
            await loadRoom();
        }
        catch (error) {
            notify(errorText(error), 'error');
        }
    });
    // ---------- Điều hướng theo fragment: #session=<id>[&view=proctor] ----------
    function route() {
        flash.hidden = true;
        const match = /session=([0-9a-f-]{36})/i.exec(location.hash);
        if (!match) {
            current = null;
            void renderList();
            return;
        }
        const nextTab = /view=proctor/.test(location.hash) ? 'proctor' : 'detail';
        // Chỉ đổi tab trong cùng buổi đã tải: không tải lại bảng.
        if (current?.sessionId === match[1] && !views.detail.hidden) {
            setTab(nextTab);
            return;
        }
        if (current?.sessionId !== match[1]) {
            previews = new Map();
            selected.clear();
            filter = '';
        }
        tab = nextTab;
        void renderDetail(match[1]);
    }
    if (!token) {
        showGuard('Hãy đăng nhập Teacher Dashboard bằng tài khoản QM/Admin trước khi mở trang này.');
        return;
    }
    $('#retake-guard').hidden = true;
    window.addEventListener('hashchange', route);
    route();
}
