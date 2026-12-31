// NGUỒN: file .ts này; view.js do `npm run build` sinh ra (xem candidate/text-utils.ts). Import nội bộ viết
// không có `?rev=`; dashboard không dùng rev chung nên build không thêm vào đây.
import { computeClassSkillSummary, getStudentInitials, getAvatarColor, pendingManualEditsLabel, departedGroupHtml, resultStatusLabel, getScoreTier, formatCompactScore, formatSubmissionTimestamp, formatCurrentTime } from './presentation.js';
import { escapeHtml, normalizeSkillCode, CANONICAL_SKILL_LABELS } from '../ui/presentation.js';
import { toggleExportXlsxButton } from './export.js';
import { formatAssignmentMeta } from '../shell/dashboard-state.js';
import { incidentCellText } from '../exam-room/presentation.js';
import { ICONS } from '../ui/icons.js';
import { LIVE_SPEAKING_HINT, parseSpeakingInput, speakingCellText, speakingInputValue } from './live-speaking.js';
export function createResultsView({ root, lifecycle, state, viewState, actions }) {
    const document = root.ownerDocument || root;
    const { ensurePortalPanel, setUrl, loadAttemptDetail, openGrantRetakeModal, resultsTabActive, saveLiveSpeaking, reactivateStudent } = actions;
    const departedHost = root.querySelector('#results-content');
    if (departedHost && reactivateStudent) {
        lifecycle.listen(departedHost, 'click', (event) => {
            const button = event.target.closest?.('[data-reactivate]');
            if (!button)
                return;
            button.disabled = true;
            reactivateStudent(button.dataset.reactivate).catch((error) => {
                button.disabled = false;
                button.textContent = error.message || 'Chưa bật lại được';
            });
        });
    }
    const exportXlsxBtn = root.querySelector('#export-xlsx-btn');
    const results = root.querySelector('#results');
    const resultsContent = root.querySelector('#results-content');
    const assignmentHeading = root.querySelector('#assignment-heading');
    const assignmentMeta = root.querySelector('#assignment-meta');
    const classSkillSummary = root.querySelector('#class-skill-summary');
    const skillFilter = root.querySelector('#skill-filter');
    const status = root.querySelector('#status');
    const paginationInfo = root.querySelector('#pagination-info');
    const prevPageBtn = root.querySelector('#prev-page-btn');
    const nextPageBtn = root.querySelector('#next-page-btn');
    const lastUpdated = root.querySelector('#last-updated');
    function appendCell(row, value, className = '') {
        const cell = document.createElement('td');
        cell.className = className;
        cell.textContent = value;
        row.append(cell);
    }
    function renderClassSkillSummaryCards(container, payload) {
        container.replaceChildren();
        const summary = computeClassSkillSummary(payload);
        // 1. Class Total Average Card
        const totalCard = document.createElement('div');
        totalCard.className = 'class-summary-card card-total';
        totalCard.innerHTML = `
      <div class="summary-card-header">
        <span class="summary-card-title">Điểm trung bình lớp</span>
      </div>
      <div class="summary-card-score">${summary.totalAverage ? `${summary.totalAverage.earned}/${summary.totalAverage.maximum}` : '—'}</div>
      <div class="summary-card-meta">Đã nộp: ${summary.submittedCount}/${summary.totalStudents} học viên</div>
    `;
        container.append(totalCard);
        // 2. Skill Breakdown Cards
        for (const sk of summary.skills) {
            const card = document.createElement('div');
            card.className = 'class-summary-card';
            card.innerHTML = `
        <div class="summary-card-header">
          <span class="summary-card-title">${escapeHtml(sk.label)}</span>
        </div>
        <div class="summary-card-score">${sk.earned !== null ? `${sk.earned}/${sk.maximum}` : '—'}</div>
        <div class="summary-card-meta">${sk.studentCount} học viên có điểm</div>
      `;
            container.append(card);
        }
    }
    function renderTotalCell(cell, total) {
        if (total && total.earned !== null && total.earned !== undefined) {
            const totalTier = getScoreTier(total.earned, total.maximum);
            // "Tạm tính" xuống dòng dưới con số để cột Tổng điểm hẹp lại.
            const provisional = total.status === 'provisional';
            const value = formatCompactScore(provisional ? { ...total, status: 'final' } : total);
            cell.innerHTML = `<span class="score-total-wrap"><span class="score-total ${totalTier || ''}">${escapeHtml(value)}</span>${provisional ? '<span class="score-provisional">Tạm tính</span>' : ''}</span>`;
        }
        else if (total?.status === 'pending') {
            cell.innerHTML = `<span class="score-total">Chờ chấm</span>`;
        }
        else {
            cell.innerHTML = `<span class="score-total">—</span>`;
        }
    }
    // Ô Speaking (chấm trực tiếp): nhập được khi học viên đã có bài online; lưu khi rời ô hoặc bấm Enter.
    function renderSpeakingCell(cell, student, totalCell) {
        const score = student.skills?.speaking;
        if (!student.attemptId || !student.total || !saveLiveSpeaking) {
            cell.innerHTML = `<span class="score-skill">${escapeHtml(speakingCellText(score))}</span>`;
            return;
        }
        const wrap = document.createElement('div');
        wrap.className = 'live-speaking-field';
        const input = document.createElement('input');
        input.type = 'text';
        input.inputMode = 'decimal';
        input.className = 'live-speaking-input';
        input.value = speakingInputValue(score);
        input.placeholder = '—';
        input.title = LIVE_SPEAKING_HINT;
        input.setAttribute('aria-label', `Điểm Speaking của ${student.name || 'học viên'} (trên 10)`);
        // Tiêu đề cột đã ghi (/10) nên ô trong bảng không lặp lại.
        wrap.append(input);
        cell.append(wrap);
        let saved = input.value;
        input.dataset.saved = saved;
        lifecycle.listen(input, 'keydown', (event) => {
            // Enter: lưu và xuống ô Speaking của học viên kế tiếp (nhập liền cả lớp như bảng tính).
            if (event.key === 'Enter') {
                event.preventDefault();
                const all = [...resultsContent.querySelectorAll('.live-speaking-input')];
                const next = all[all.indexOf(input) + 1];
                if (next)
                    next.focus();
                else
                    input.blur();
            }
            if (event.key === 'Escape') {
                input.value = saved;
                input.removeAttribute('aria-invalid');
                input.blur();
            }
        });
        lifecycle.listen(input, 'change', async () => {
            const parsed = parseSpeakingInput(input.value);
            if (!parsed) {
                input.setAttribute('aria-invalid', 'true');
                status.textContent = `Điểm Speaking của ${student.name || 'học viên'} không hợp lệ. ${LIVE_SPEAKING_HINT}`;
                return;
            }
            input.removeAttribute('aria-invalid');
            input.disabled = true;
            try {
                const result = await saveLiveSpeaking(student.attemptId, parsed);
                const live = result.liveSpeaking;
                const next = live && (live.absent || live.score !== null)
                    ? { earned: live.absent ? 0 : live.score, maximum: live.maximum, absent: live.absent }
                    : null;
                student.skills = { ...(student.skills || {}), speaking: next };
                student.total = result.total ?? student.total;
                input.value = saved = speakingInputValue(next);
                input.dataset.saved = saved;
                renderTotalCell(totalCell, student.total);
                status.textContent = `Đã lưu điểm Speaking của ${student.name || 'học viên'}.`;
            }
            catch (error) {
                input.value = saved;
                status.textContent = error.message || 'Không lưu được điểm Speaking.';
            }
            finally {
                input.disabled = false;
            }
        });
    }
    function renderResults(payload) {
        toggleExportXlsxButton(exportXlsxBtn, payload?.assignment ? state.assignmentId : '');
        if (!payload || !payload.assignment) {
            if (results)
                results.hidden = true;
            if (resultsContent)
                resultsContent.replaceChildren();
            return;
        }
        viewState.currentResultsPayload = payload;
        ensurePortalPanel();
        resultsContent.replaceChildren();
        if (assignmentHeading)
            assignmentHeading.textContent = payload.assignment.title;
        if (assignmentMeta) {
            const meta = formatAssignmentMeta({
                className: payload.assignment.className,
                courseCode: payload.assignment.courseCode,
                phase: payload.assignment.phase,
                title: payload.assignment.title
            });
            const parts = [meta.classLabel, meta.courseLabel];
            if (meta.phaseLabel)
                parts.push(meta.phaseLabel);
            parts.push(`Phiên bản ${payload.assignment.formVersion}`);
            assignmentMeta.textContent = parts.join(' · ');
        }
        // Update showcase progress bar
        const showcaseProgressText = root.querySelector('#showcase-progress-text');
        const showcaseProgressBar = root.querySelector('#showcase-progress-bar');
        if (showcaseProgressText && showcaseProgressBar) {
            const students = payload.students || [];
            const totalStudents = students.length;
            const submittedStudents = students.filter(s => s.status === 'submitted' || s.attemptId).length;
            const pct = totalStudents > 0 ? Math.round((submittedStudents / totalStudents) * 100) : 0;
            showcaseProgressText.textContent = `${submittedStudents}/${totalStudents} học viên (${pct}%)`;
            showcaseProgressBar.style.width = `${pct}%`;
        }
        // Render Class Skill Performance Summary Bar
        if (classSkillSummary) {
            renderClassSkillSummaryCards(classSkillSummary, payload);
        }
        // Populate skill filter dropdown if needed
        if (skillFilter) {
            const currentSkill = skillFilter.value;
            skillFilter.replaceChildren(new Option('Tổng điểm', ''));
            for (const skill of payload.skills) {
                const normCode = normalizeSkillCode(skill.code);
                const label = CANONICAL_SKILL_LABELS[normCode] || skill.code.toUpperCase();
                skillFilter.add(new Option(`Kỹ năng: ${label}`, skill.code));
            }
            skillFilter.value = state.skill || currentSkill || '';
        }
        const maxTotal = payload.students.find(s => s.total?.maximum)?.total?.maximum
            || (payload.skills.length > 0 ? payload.skills.reduce((acc, s) => acc + (Number(s.maximum) || 0), 0) : 100);
        function createScoreHeader(label, maximum) {
            const th = document.createElement('th');
            th.scope = 'col';
            th.className = 'th-score';
            th.innerHTML = `
        <div class="th-score-wrap">
          <span class="th-score-label">${escapeHtml(label)}</span>
          ${maximum ? `<span class="th-score-max">(/${escapeHtml(maximum)})</span>` : ''}
        </div>
      `;
            return th;
        }
        function createTextHeader(label, keepTogether = false) {
            const th = document.createElement('th');
            th.scope = 'col';
            th.textContent = label;
            // Tiêu đề ngắn giữ một dòng; các tiêu đề điểm và "Học viên" mới được xuống dòng.
            if (keepTogether)
                th.classList.add('th-nowrap');
            return th;
        }
        const scroll = document.createElement('div');
        scroll.className = 'results-scroll';
        const table = document.createElement('table');
        const head = document.createElement('thead');
        const headerRow = document.createElement('tr');
        headerRow.append(createTextHeader('Học viên'));
        headerRow.append(createTextHeader('Trạng thái', true));
        headerRow.append(createScoreHeader('Tổng điểm', maxTotal));
        const skillLabels = {};
        for (const skill of payload.skills) {
            const code = skill.code || '';
            const normCode = normalizeSkillCode(code);
            const label = CANONICAL_SKILL_LABELS[normCode] || (code.charAt(0).toUpperCase() + code.slice(1));
            skillLabels[code] = label;
            headerRow.append(createScoreHeader(label, skill.maximum));
        }
        headerRow.append(createTextHeader('Sự cố', true));
        headerRow.append(createTextHeader('Nộp lúc', true));
        headerRow.append(createTextHeader('Thao tác', true));
        head.append(headerRow);
        const body = document.createElement('tbody');
        const totalColumns = 5 + payload.skills.length;
        if (payload.students.length === 0) {
            const emptyRow = document.createElement('tr');
            const emptyCell = document.createElement('td');
            emptyCell.colSpan = totalColumns;
            emptyCell.className = 'empty-results';
            emptyCell.textContent = 'Không tìm thấy học viên nào phù hợp với bộ lọc.';
            emptyRow.append(emptyCell);
            body.append(emptyRow);
        }
        else {
            for (const student of payload.students) {
                const row = document.createElement('tr');
                // 1. Name Cell with Initials Avatar & Student Email (Stitch Gradebook Experience)
                const nameCell = document.createElement('td');
                nameCell.className = 'student-cell';
                const initials = getStudentInitials(student.name);
                const studentEmail = student.email || student.studentEmail || '';
                const avatarColor = getAvatarColor(studentEmail || student.name);
                nameCell.innerHTML = `
          <div class="student-cell-wrap">
            <div class="student-avatar" style="background-color: ${avatarColor.bg}; color: ${avatarColor.text}; border-color: ${avatarColor.border};" aria-hidden="true">${escapeHtml(initials)}</div>
            <div class="student-info">
              <span class="student-name">${escapeHtml(student.name)}</span>
              ${studentEmail ? `<span class="student-email">${escapeHtml(studentEmail).replace('@', '@<wbr>')}</span>` : ''}
              ${student.leftClass ? `<span class="badge-left-class">Không còn trong lớp</span>` : ''}
              ${student.pendingManualEdits ? `<span class="badge-pending-manual" title="Điểm sửa đã lưu nháp nhưng tổng điểm chưa cập nhật. Mở bài và bấm Hoàn tất chấm.">${escapeHtml(pendingManualEditsLabel(student.pendingManualEdits))}</span>` : ''}
            </div>
          </div>
        `;
                row.append(nameCell);
                // 2. Status Cell (wrapped in status-cell-wrap to prevent table cell collapse)
                const statusCell = document.createElement('td');
                const statusWrap = document.createElement('div');
                statusWrap.className = 'status-cell-wrap';
                const statusSpan = document.createElement('span');
                statusSpan.className = `result-status ${student.status}`;
                statusSpan.textContent = resultStatusLabel(student.status);
                const pubSpan = document.createElement('span');
                pubSpan.className = `badge-pub ${student.published ? 'is-pub' : ''}`;
                pubSpan.textContent = student.published ? 'Đã công bố' : 'Chưa công bố';
                statusWrap.append(statusSpan, pubSpan);
                statusCell.append(statusWrap);
                row.append(statusCell);
                // 3. Total Score Cell: Bold, larger text, direct tier text color, NO badge
                const totalCell = document.createElement('td');
                totalCell.className = 'score-cell';
                // Nhãn ô để CSS mobile (≤640px) dựng mỗi học viên thành một thẻ thay vì bảng cuộn ngang.
                totalCell.setAttribute('data-label', 'Tổng điểm');
                renderTotalCell(totalCell, student.total);
                row.append(totalCell);
                // 4. Per-Skill Score Cells: Standard normal font, only earned score number, NO tier badge
                for (const skill of payload.skills) {
                    const skillCell = document.createElement('td');
                    skillCell.className = 'score-cell';
                    skillCell.setAttribute('data-label', skillLabels[skill.code || ''] || skill.code || '');
                    if (skill.live) {
                        renderSpeakingCell(skillCell, student, totalCell);
                        row.append(skillCell);
                        continue;
                    }
                    const skScore = student.skills?.[skill.code];
                    const skVal = formatCompactScore(skScore);
                    skillCell.innerHTML = `<span class="score-skill">${escapeHtml(skVal)}</span>`;
                    row.append(skillCell);
                }
                const incidentCell = document.createElement('td');
                incidentCell.textContent = incidentCellText(student);
                incidentCell.setAttribute('data-label', 'Sự cố');
                row.append(incidentCell);
                // 5. Submitted At Cell: Two-line layout (Line 1: Time, Line 2: Date)
                const submittedCell = document.createElement('td');
                submittedCell.setAttribute('data-label', 'Nộp lúc');
                const ts = formatSubmissionTimestamp(student.submittedAt);
                if (ts) {
                    submittedCell.innerHTML = `
            <div class="time-stamp-wrap">
              <span class="time-part">${escapeHtml(ts.time)}</span>
              <span class="date-part">${escapeHtml(ts.date)}</span>
            </div>
          `;
                }
                else {
                    submittedCell.textContent = '—';
                }
                row.append(submittedCell);
                // 6. Action Cell
                const actionCell = document.createElement('td');
                const actionsGroup = document.createElement('div');
                actionsGroup.className = 'table-actions';
                if (student.attemptId) {
                    const detailBtn = document.createElement('button');
                    detailBtn.type = 'button';
                    detailBtn.className = 'btn-secondary btn-sm btn-view-attempt';
                    detailBtn.innerHTML = `${ICONS.view} <span>Xem bài</span>`;
                    detailBtn.title = 'Xem chi tiết bài làm';
                    lifecycle.listen(detailBtn, 'click', () => {
                        state.attemptId = student.attemptId;
                        setUrl();
                        loadAttemptDetail(state.classId, state.assignmentId, student.attemptId).catch((err) => {
                            status.textContent = err.message;
                        });
                    });
                    actionsGroup.append(detailBtn);
                    // Trên điện thoại bấm cả thẻ học viên đều mở bài (desktop giữ nút "Xem bài").
                    row.classList.add('result-row-openable');
                    lifecycle.listen(row, 'click', (event) => {
                        if (event.target?.closest?.('button, a, input, select'))
                            return;
                        if (document.defaultView?.matchMedia?.('(max-width: 640px)').matches)
                            detailBtn.click();
                    });
                }
                actionCell.append(actionsGroup);
                row.append(actionCell);
                body.append(row);
            }
        }
        table.append(head, body);
        scroll.append(table);
        resultsContent.append(scroll);
        resultsContent.insertAdjacentHTML?.('beforeend', departedGroupHtml(payload.departedStudents, { canReactivate: Boolean(reactivateStudent) }));
        // Update pagination controls
        const pagination = payload.pagination || { page: 1, pageSize: 25, totalItems: payload.students.length, totalPages: 1 };
        if (paginationInfo) {
            paginationInfo.textContent = `Trang ${pagination.page} / ${pagination.totalPages || 1} (Tổng cộng ${pagination.totalItems} học viên)`;
        }
        if (prevPageBtn)
            prevPageBtn.disabled = pagination.page <= 1;
        if (nextPageBtn)
            nextPageBtn.disabled = pagination.page >= pagination.totalPages || pagination.totalPages === 0;
        // Update last updated timestamp
        if (lastUpdated) {
            lastUpdated.textContent = `Cập nhật lúc ${formatCurrentTime()} (Asia/Ho_Chi_Minh)`;
        }
        results.hidden = !(resultsTabActive?.() ?? true);
    }
    // Đang nhập Speaking (ô đang focus, đang lưu, hoặc đã gõ mà chưa lưu): lượt tải lại tự động phải bỏ qua,
    // nếu không bảng vẽ lại sẽ xoá giá trị đang gõ.
    function isEditingLiveSpeaking() {
        return [...resultsContent.querySelectorAll('.live-speaking-input')]
            .some(input => input === document.activeElement || input.disabled || input.value !== (input.dataset.saved ?? ''));
    }
    return { renderResults, isEditingLiveSpeaking };
}
