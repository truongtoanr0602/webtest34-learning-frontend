// NGUỒN: file .ts này; page.js do `npm run build` sinh ra. Import nội bộ viết không có `?rev=`.
// Trang Buổi thi lại (QM/Admin): tạo buổi, thêm học viên, phòng thi gộp, kết quả và gắn cột Portal "(Thi lại)".
// Chấm chi tiết và xem trước/đẩy điểm Portal mở màn sẵn có của Teacher Dashboard cho từng bài được giao thi lại.
import { createApiRequest } from '../api/client.js';
import { authHeaders, defaultApiBase } from '../api/teacher.js';
import { ICONS } from '../ui/icons.js';
import { escapeHtml } from '../ui/presentation.js';
import { formatDashboardScore, resultStatusLabel } from '../results/presentation.js';
import { formatExamConnectionStatus, formatExamDeadline, formatExamRoomStatus } from '../exam-room/presentation.js';
import { RETAKE_SLOT_PRESETS, buildCreateSessionBody, retakeFormOptionsHtml, missingPortalColumnText, portalColumnLabel, scoreCapControlHtml, gradingUrl, groupByClass, resolveApiBase, retakeModeLabel, retakePaths, retakeSessionStatusLabel, retakeStudentLink, retakeTypeLabel } from './model.js';
const ROOM_POLL_MS = 5000;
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
    const guard = $('#retake-guard');
    const listView = $('#retake-list-view');
    const detailView = $('#retake-detail-view');
    const flash = $('#retake-flash');
    let roomTimer = null;
    let current = null;
    function showGuard(message) {
        guard.hidden = false;
        $('#retake-guard-text').textContent = message;
        listView.hidden = true;
        detailView.hidden = true;
        stopRoomPolling();
    }
    function notify(message, tone = 'ok') {
        flash.textContent = message;
        flash.dataset.tone = tone;
        flash.hidden = false;
    }
    function errorText(error) {
        return error?.apiMessage || error?.message || 'Có lỗi xảy ra.';
    }
    function stopRoomPolling() {
        if (roomTimer)
            clearInterval(roomTimer);
        roomTimer = null;
    }
    // ---------- Danh sách buổi + tạo buổi ----------
    const slotSelect = $('#retake-slot');
    slotSelect.innerHTML = RETAKE_SLOT_PRESETS.map(s => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('')
        + '<option value="__custom">Khung giờ khác…</option>';
    const slotCustom = $('#retake-slot-custom');
    const modeSelect = $('#retake-mode');
    const exitLimitField = $('#retake-exit-limit-field');
    slotSelect.addEventListener('change', () => { slotCustom.hidden = slotSelect.value !== '__custom'; });
    modeSelect.addEventListener('change', () => { exitLimitField.hidden = modeSelect.value !== 'self'; });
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
            notify(`Đã tạo ${session.title}.`);
            location.hash = `session=${session.sessionId}`;
        }
        catch (error) {
            notify(errorText(error), 'error');
        }
    });
    async function renderList() {
        stopRoomPolling();
        listView.hidden = false;
        detailView.hidden = true;
        const body = $('#retake-session-rows');
        body.innerHTML = '<tr><td colspan="5" class="retake-muted">Đang tải…</td></tr>';
        try {
            const { sessions } = await request(retakePaths.sessions());
            body.innerHTML = sessions.length ? sessions.map((s) => `
        <tr>
          <td><a href="#session=${escapeHtml(s.sessionId)}" class="retake-link">${escapeHtml(s.title)}</a></td>
          <td>${escapeHtml(retakeModeLabel(s.mode))}</td>
          <td>${s.studentCount ?? 0}</td>
          <td><span class="retake-badge" data-status="${escapeHtml(s.status)}">${escapeHtml(retakeSessionStatusLabel(s.status))}</span></td>
          <td class="retake-muted">${escapeHtml(s.createdBy || '')}</td>
        </tr>`).join('') : '<tr><td colspan="5" class="retake-muted">Chưa có buổi thi lại nào.</td></tr>';
        }
        catch (error) {
            if (error?.code === 'RETAKE_FORBIDDEN') {
                showGuard('Chỉ tài khoản QM/Admin được quản lý buổi thi lại.');
                return;
            }
            body.innerHTML = `<tr><td colspan="5" class="retake-error">${escapeHtml(errorText(error))}</td></tr>`;
        }
    }
    // ---------- Chi tiết buổi ----------
    const tabs = Array.from(root.querySelectorAll('[data-retake-tab]'));
    tabs.forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.retakeTab || 'students')));
    function switchTab(tab) {
        tabs.forEach(btn => {
            const active = btn.dataset.retakeTab === tab;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-selected', String(active));
        });
        for (const name of ['students', 'room', 'results'])
            $(`#retake-panel-${name}`).hidden = name !== tab;
        stopRoomPolling();
        if (tab === 'room') {
            void loadRoom();
            roomTimer = setInterval(() => { if (!document.hidden)
                void loadRoom(); }, ROOM_POLL_MS);
        }
        if (tab === 'results')
            void loadResults();
    }
    async function renderDetail(sessionId) {
        listView.hidden = true;
        detailView.hidden = false;
        try {
            const { session } = await request(retakePaths.session(sessionId));
            current = session;
            $('#retake-title').textContent = session.title;
            $('#retake-meta').textContent = [
                retakeModeLabel(session.mode),
                session.mode === 'self' ? `Rời màn hình tối đa ${session.exitLimit} lần` : '',
                session.closesAt ? `Hạn nộp ${formatExamDeadline(session.closesAt)}` : '',
                retakeSessionStatusLabel(session.status)
            ].filter(Boolean).join(' · ');
            const link = retakeStudentLink(session.publicToken, location);
            $('#retake-student-link').value = link;
            $('#retake-close-btn').hidden = session.status !== 'open';
            $('#retake-add-form').hidden = session.status !== 'open';
            renderStudents(session.students || []);
            switchTab(tabs.find(t => t.classList.contains('active'))?.dataset.retakeTab || 'students');
        }
        catch (error) {
            if (error?.code === 'RETAKE_FORBIDDEN') {
                showGuard('Chỉ tài khoản QM/Admin được quản lý buổi thi lại.');
                return;
            }
            notify(errorText(error), 'error');
        }
    }
    function renderStudents(students) {
        $('#retake-student-count').textContent = `${students.length} học viên`;
        $('#retake-student-rows').innerHTML = students.length ? students.map(s => `
      <tr>
        <td>${escapeHtml(s.name)}</td>
        <td>${escapeHtml(s.className || '')}</td>
        <td>${escapeHtml(s.originalTitle || '')}</td>
        <td>${escapeHtml(s.formTitle || '')}</td>
        <td>${escapeHtml(retakeTypeLabel(s.retakeType))}</td>
        <td>${s.hasAttempt ? '<span class="retake-muted">Đã làm bài</span>'
            : (current?.status === 'open' ? `<button type="button" class="btn-secondary btn-sm" data-remove-entry="${escapeHtml(s.entryId)}">${ICONS.trash} Gỡ</button>` : '')}</td>
      </tr>`).join('') : '<tr><td colspan="6" class="retake-muted">Chưa có học viên. Thêm học viên ở form phía trên.</td></tr>';
    }
    $('#retake-student-rows').addEventListener('click', async (event) => {
        const btn = event.target.closest('[data-remove-entry]');
        if (!btn || !current)
            return;
        if (!confirm('Gỡ học viên này khỏi buổi thi lại?'))
            return;
        try {
            await request(retakePaths.student(current.sessionId, btn.dataset.removeEntry), json('DELETE'));
            notify('Đã gỡ học viên.');
            await renderDetail(current.sessionId);
        }
        catch (error) {
            notify(errorText(error), 'error');
        }
    });
    $('#retake-copy-link').addEventListener('click', async () => {
        const value = $('#retake-student-link').value;
        try {
            await navigator.clipboard.writeText(value);
            notify('Đã sao chép link chung của buổi.');
        }
        catch {
            $('#retake-student-link').select();
        }
    });
    $('#retake-close-btn').addEventListener('click', async () => {
        if (!current || !confirm('Đóng buổi thi lại? Sau khi đóng, học viên không bắt đầu được lần làm mới (trừ khi được cấp quyền làm lại).'))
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
    // ---------- Thêm học viên: lớp → bài gốc → học viên → đề thi lại → loại ----------
    const classSel = $('#retake-add-class');
    const originalSel = $('#retake-add-original');
    const studentSel = $('#retake-add-student');
    const formSel = $('#retake-add-form-version');
    let classesLoaded = false;
    const resetSelect = (sel, label) => { sel.innerHTML = `<option value="">${escapeHtml(label)}</option>`; sel.disabled = true; };
    async function ensureClasses() {
        if (classesLoaded)
            return;
        const { classes } = await request(retakePaths.classes());
        classSel.innerHTML = '<option value="">— Chọn lớp gốc —</option>' + classes.map((c) => `<option value="${escapeHtml(c.classId)}" data-course="${escapeHtml(c.courseCode || '')}">${escapeHtml(c.name)} · Khối ${escapeHtml(c.courseCode || '')}</option>`).join('');
        classesLoaded = true;
    }
    classSel.addEventListener('change', async () => {
        resetSelect(originalSel, '— Chọn bài test gốc —');
        resetSelect(studentSel, '— Chọn học viên —');
        resetSelect(formSel, '— Chọn đề thi lại —');
        const classId = classSel.value;
        if (!classId)
            return;
        try {
            const { assignments } = await request(retakePaths.classAssignments(classId));
            // Chỉ bài chính thức mới làm bài gốc (QM/Admin cũng thấy bài thi lại trong danh sách lớp).
            const originals = assignments.filter((a) => !a.retakeSessionId);
            originalSel.innerHTML = '<option value="">— Chọn bài test gốc —</option>' + originals.map((a) => `<option value="${escapeHtml(a.assignmentId)}">${escapeHtml(a.title)}</option>`).join('');
            originalSel.disabled = false;
        }
        catch (error) {
            notify(errorText(error), 'error');
        }
    });
    // Chọn bài gốc: tải học viên của bài và đề thi lại của đúng bài test đó (mỗi bài test một đề thi lại, tự chọn sẵn).
    originalSel.addEventListener('change', async () => {
        resetSelect(studentSel, '— Chọn học viên —');
        resetSelect(formSel, '— Chọn đề thi lại —');
        if (!originalSel.value)
            return;
        const courseCode = classSel.selectedOptions[0]?.dataset.course || '';
        try {
            const [{ students }, { forms }] = await Promise.all([
                request(retakePaths.assignmentStudents(classSel.value, originalSel.value)),
                request(retakePaths.forms(courseCode, originalSel.value))
            ]);
            studentSel.innerHTML = '<option value="">— Chọn học viên —</option>' + students.map((s) => `<option value="${escapeHtml(s.studentRef)}">${escapeHtml(s.name)} · ${escapeHtml(resultStatusLabel(s.status))}</option>`).join('');
            studentSel.disabled = false;
            formSel.innerHTML = retakeFormOptionsHtml(forms);
            formSel.disabled = !forms.length;
            if (forms.length === 1)
                formSel.value = forms[0].formVersionId;
        }
        catch (error) {
            notify(errorText(error), 'error');
        }
    });
    $('#retake-add-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!current)
            return;
        const retakeType = root.querySelector('input[name="retake-type"]:checked')?.value;
        if (!originalSel.value || !studentSel.value || !formSel.value || !retakeType) {
            notify('Hãy chọn đủ lớp, bài gốc, học viên, đề thi lại và loại thi.', 'error');
            return;
        }
        try {
            await request(retakePaths.students(current.sessionId), json('POST', {
                originalAssignmentId: originalSel.value, studentRef: studentSel.value, formVersionId: formSel.value, retakeType
            }));
            notify(`Đã thêm ${studentSel.selectedOptions[0]?.textContent?.split(' · ')[0] || 'học viên'}.`);
            studentSel.value = '';
            await renderDetail(current.sessionId);
        }
        catch (error) {
            notify(errorText(error), 'error');
        }
    });
    // ---------- Phòng thi gộp ----------
    async function loadRoom() {
        if (!current)
            return;
        const box = $('#retake-room-body');
        try {
            const { room } = await request(retakePaths.room(current.sessionId));
            const waiting = (room.assignments || []).some((a) => a.status === 'waiting');
            $('#retake-room-summary').textContent = `${room.readyCount}/${room.totalCount} sẵn sàng`;
            $('#retake-start-btn').disabled = !waiting || current.status !== 'open';
            const errors = (room.assignments || []).filter((a) => !a.ok);
            box.innerHTML = (current.mode !== 'exam' ? '<p class="retake-muted">Buổi tự giám sát: học viên tự bắt đầu trong hạn, không có phòng chờ.</p>' : '')
                + errors.map((a) => `<p class="retake-error">${escapeHtml(a.className)} · ${escapeHtml(a.formTitle)}: ${escapeHtml(a.message || a.error)}</p>`).join('')
                + groupByClass(room.students || []).map(group => `
          <h4 class="retake-group-title">${ICONS.classes} Lớp ${escapeHtml(group.className)}</h4>
          <table class="retake-table"><thead><tr><th>Học viên</th><th>Bài gốc</th><th>Đề</th><th>Trạng thái</th><th>Kết nối</th><th>Sự cố</th><th>Hạn nộp</th></tr></thead><tbody>
          ${group.rows.map((s) => `<tr>
            <td>${escapeHtml(s.name)}</td><td>${escapeHtml(s.originalTitle || '')}</td><td>${escapeHtml(s.formTitle || '')}</td>
            <td>${escapeHtml(formatExamRoomStatus(s.status))}</td>
            <td>${escapeHtml(formatExamConnectionStatus(s.connectionStatus))}</td>
            <td>${Number(s.incidentCount) || 0}</td>
            <td class="retake-muted">${s.deadlineAt ? escapeHtml(formatExamDeadline(s.deadlineAt)) : '—'}</td>
          </tr>`).join('')}</tbody></table>`).join('')
                || '<p class="retake-muted">Chưa có học viên trong phòng thi.</p>';
        }
        catch (error) {
            box.innerHTML = `<p class="retake-error">${escapeHtml(errorText(error))}</p>`;
        }
    }
    $('#retake-start-btn').addEventListener('click', async () => {
        if (!current || !confirm('Bắt đầu bài cho toàn bộ học viên đang chờ trong buổi?'))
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
        const raw = prompt('Chuyển cả buổi sang Tự giám sát. Số lần rời màn hình cho phép (0–50):', '2');
        if (raw === null)
            return;
        try {
            const { assignments } = await request(retakePaths.selfProctoring(current.sessionId), json('POST', { exitLimit: Number(raw) }));
            const failed = assignments.filter((a) => !a.ok);
            notify(failed.length ? `Có ${failed.length} bài chưa chuyển được: ${failed.map((a) => a.message).join('; ')}` : 'Đã chuyển sang Tự giám sát.', failed.length ? 'error' : 'ok');
            await loadRoom();
        }
        catch (error) {
            notify(errorText(error), 'error');
        }
    });
    // ---------- Kết quả + Portal ----------
    async function loadResults() {
        if (!current)
            return;
        const box = $('#retake-results-body');
        box.innerHTML = '<p class="retake-muted">Đang tải…</p>';
        try {
            const { assignments } = await request(retakePaths.results(current.sessionId));
            box.innerHTML = assignments.length ? assignments.map((a) => {
                const header = `<div class="retake-result-head">
            <div><strong>Lớp ${escapeHtml(a.className)}</strong> · ${escapeHtml(retakeTypeLabel(a.retakeType))} · ${escapeHtml(a.originalTitle)} → ${escapeHtml(a.formTitle)}</div>
            <div class="retake-actions">
              <button type="button" class="btn-secondary btn-sm" data-portal-suggest data-class="${escapeHtml(a.classId)}" data-assignment="${escapeHtml(a.assignmentId)}">${ICONS.link} ${escapeHtml(portalColumnLabel(a.retakeType))}</button>
              <a class="btn-secondary btn-sm" href="${escapeHtml(gradingUrl(a.classId, a.assignmentId, null, location))}">${ICONS.externalLink} Chấm &amp; đẩy điểm</a>
            </div>
          </div>
          <div class="retake-portal-slot" data-portal-slot="${escapeHtml(a.assignmentId)}"></div>`;
                if (!a.ok)
                    return `<section class="retake-card">${header}<p class="retake-error">${escapeHtml(a.message || a.error)}</p></section>`;
                const rows = a.results.students.map((s) => `<tr>
            <td>${escapeHtml(s.name)}</td>
            <td>${escapeHtml(retakeTypeLabel(s.retakeType))}</td>
            <td>${escapeHtml(resultStatusLabel(s.status))}</td>
            <td><strong>${escapeHtml(formatDashboardScore(s.total))}</strong>${scoreCapControlHtml(s)}</td>
            <td>${s.attemptId ? `<a class="retake-link" href="${escapeHtml(gradingUrl(a.classId, a.assignmentId, s.attemptId, location))}">Chấm chi tiết</a>` : '—'}</td>
          </tr>`).join('');
                return `<section class="retake-card">${header}
          <table class="retake-table"><thead><tr><th>Học viên</th><th>Loại thi</th><th>Trạng thái</th><th>Điểm</th><th></th></tr></thead><tbody>${rows}</tbody></table>
        </section>`;
            }).join('') : '<p class="retake-muted">Chưa có bài thi lại nào trong buổi.</p>';
        }
        catch (error) {
            box.innerHTML = `<p class="retake-error">${escapeHtml(errorText(error))}</p>`;
        }
    }
    $('#retake-results-body').addEventListener('click', async (event) => {
        const target = event.target;
        const suggestBtn = target.closest('[data-portal-suggest]');
        const linkBtn = target.closest('[data-portal-link]');
        const capBtn = target.closest('[data-score-cap]');
        if (capBtn && current) {
            const applied = capBtn.dataset.applied !== 'true';
            capBtn.disabled = true;
            try {
                await request(retakePaths.scoreCap(current.sessionId, capBtn.dataset.scoreCap), json('POST', { applied }));
                notify(applied ? 'Đã chặn điểm: điểm Portal lấy mức thấp hơn giữa điểm thi lại và mức trần.' : 'Đã bỏ chặn điểm.');
                await loadResults();
            }
            catch (error) {
                capBtn.disabled = false;
                notify(errorText(error), 'error');
            }
            return;
        }
        if (suggestBtn) {
            const { class: classId, assignment } = suggestBtn.dataset;
            const slot = root.querySelector(`[data-portal-slot="${CSS.escape(assignment)}"]`);
            slot.innerHTML = '<p class="retake-muted">Đang tìm cột trên Portal…</p>';
            try {
                const s = await request(retakePaths.portalSuggestion(classId, assignment));
                const options = (s.candidates || []).map((t) => `<option value="${t.portalClassTestId}" ${s.suggested?.portalClassTestId === t.portalClassTestId ? 'selected' : ''}>${escapeHtml(t.name)} (tối đa ${t.maxScore})</option>`).join('');
                slot.innerHTML = s.candidates?.length ? `<div class="retake-portal-row">
            <span>${s.suggested ? 'Gợi ý:' : 'Không tìm thấy cột đúng tên, hãy chọn:'}</span>
            <select data-portal-select>${options}</select>
            <button type="button" class="btn-primary btn-sm" data-portal-link data-class="${escapeHtml(classId)}" data-assignment="${escapeHtml(assignment)}">${ICONS.check} Xác nhận gắn cột</button>
            ${s.linkedPortalClassTestId ? '<span class="retake-muted">Đã gắn trước đó.</span>' : ''}
          </div>`
                    : `<p class="retake-error">${escapeHtml(missingPortalColumnText(s.retakeType, s.portalTestNames))}</p>`;
            }
            catch (error) {
                slot.innerHTML = `<p class="retake-error">${escapeHtml(errorText(error))}</p>`;
            }
        }
        if (linkBtn) {
            const { class: classId, assignment } = linkBtn.dataset;
            const select = linkBtn.parentElement?.querySelector('[data-portal-select]');
            if (!select?.value)
                return;
            try {
                await request(retakePaths.portalLink(classId, assignment), json('POST', { portalClassTestId: Number(select.value) }));
                notify('Đã gắn cột Portal. Bấm "Chấm & đẩy điểm" để xem trước và đẩy điểm.');
                linkBtn.closest('.retake-portal-row').insertAdjacentHTML('beforeend', '<span class="retake-ok">Đã gắn.</span>');
            }
            catch (error) {
                notify(errorText(error), 'error');
            }
        }
    });
    // ---------- Điều hướng theo fragment ----------
    function route() {
        flash.hidden = true;
        const match = /session=([0-9a-f-]{36})/i.exec(location.hash);
        if (match) {
            void ensureClasses().catch(error => notify(errorText(error), 'error'));
            void renderDetail(match[1]);
        }
        else {
            current = null;
            void renderList();
        }
    }
    if (!token) {
        showGuard('Hãy đăng nhập Teacher Dashboard bằng tài khoản QM/Admin trước khi mở trang này.');
        return;
    }
    guard.hidden = true;
    window.addEventListener('hashchange', route);
    route();
}
