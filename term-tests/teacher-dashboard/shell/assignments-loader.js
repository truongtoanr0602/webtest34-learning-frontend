// NGUỒN: file .ts này; assignments-loader.js do `npm run build` sinh ra (xem candidate/text-utils.ts). Import nội bộ viết
// không có `?rev=`; dashboard không dùng rev chung nên build không thêm vào đây.
import { extractPhase } from './dashboard-state.js';
// Bài thi lại không có trong danh sách bài của lớp; link "Chấm chi tiết" từ Buổi thi lại xin đích danh bài đó qua include.
export function classAssignmentsPath(classId, includeAssignmentId = '') {
    const base = `/api/teacher/classes/${encodeURIComponent(classId)}/assignments`;
    return includeAssignmentId ? `${base}?include=${encodeURIComponent(includeAssignmentId)}` : base;
}
export function createAssignmentsLoader({ root, queryCoordinator, scopeState, window, classSelect, assignmentSelect, assignments, status, drawerBackdrop, state, loginError, request, setUrl, loadAttemptDetail, loadResults, renderSelectedAssignmentShowcase, renderAssignmentChips }) {
    async function loadAssignments(classId, selectedAssignmentId = '') {
        const query = queryCoordinator?.begin?.('assignments');
        if (queryCoordinator && !query)
            return;
        assignments.replaceChildren();
        if (assignmentSelect) {
            assignmentSelect.replaceChildren(new Option('-- Chọn bài test --', ''));
            assignmentSelect.disabled = !classId;
        }
        renderSelectedAssignmentShowcase(null);
        scopeState.currentAssignmentsList = [];
        await loadResults('', '');
        if (!classId)
            return;
        status.textContent = 'Đang tải bài được giao…';
        try {
            const payload = await request(classAssignmentsPath(classId, selectedAssignmentId), {
                signal: query?.signal
            });
            if (query && !query.isCurrent())
                return;
            if (state.classId !== classId && classSelect?.value !== classId)
                return;
            scopeState.currentAssignmentsList = payload.assignments || [];
            scopeState.currentServerNow = payload.serverNow || null;
            let selectedExists = false;
            if (assignmentSelect) {
                assignmentSelect.disabled = false;
                for (const assignment of scopeState.currentAssignmentsList) {
                    const phaseLabel = extractPhase(assignment.phase, assignment.title);
                    const optLabel = phaseLabel ? `${assignment.title} (${phaseLabel})` : assignment.title;
                    const opt = new Option(optLabel, assignment.assignmentId);
                    if (assignment.assignmentId === selectedAssignmentId) {
                        opt.selected = true;
                        selectedExists = true;
                    }
                    assignmentSelect.add(opt);
                }
            }
            renderAssignmentChips(selectedAssignmentId);
            status.textContent = `${scopeState.currentAssignmentsList.length} bài được giao`;
            const activeAssignment = scopeState.currentAssignmentsList.find(a => a.assignmentId === (selectedAssignmentId || state.assignmentId));
            if (activeAssignment) {
                renderSelectedAssignmentShowcase(activeAssignment);
            }
            else {
                renderSelectedAssignmentShowcase(null);
            }
            if (selectedExists) {
                await loadResults(classId, selectedAssignmentId);
                if (query && !query.isCurrent())
                    return;
                if (state.attemptId) {
                    try {
                        await loadAttemptDetail(classId, selectedAssignmentId, state.attemptId);
                    }
                    catch (err) {
                        console.warn('Attempt detail not found:', err.message);
                        state.attemptId = '';
                        setUrl();
                        const attemptContainer = root.querySelector('#attempt-detail');
                        if (attemptContainer) {
                            attemptContainer.classList.remove('drawer-open');
                            attemptContainer.hidden = true;
                        }
                        if (drawerBackdrop)
                            drawerBackdrop.hidden = true;
                        if (loginError && loginError.textContent.includes('Không tìm thấy bài làm')) {
                            loginError.hidden = true;
                            loginError.textContent = '';
                        }
                    }
                }
            }
        }
        catch (error) {
            if (query && (!query.isCurrent() || error.name === 'AbortError'))
                return;
            status.textContent = error.message;
        }
    }
    return { loadAssignments };
}
