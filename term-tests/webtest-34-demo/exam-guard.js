"use strict";
// NGUỒN: file .ts này; exam-guard.js do `npm run build` sinh ra. Script cổ điển (nạp bằng thẻ <script>); kiểu toàn cục ở globals.d.ts.
globalThis.examGuardReducer = (state, event) => {
    const next = { ...state };
    const commands = [];
    if (event.type === 'device_superseded') {
        next.superseded = true;
        next.prompt = true;
        commands.push({ type: 'pause_audio' });
    }
    else if (state.superseded) {
        return { state: next, commands };
    }
    if (event.type === 'left_exam') {
        if (!state.running || (state.ignoreFocusSignals && event.reason !== 'hidden'))
            return { state: next, commands };
        const combined = state.incidentId && event.at - state.lastIncidentAt < 2000;
        if (!combined) {
            if (state.incidentId)
                commands.push({ type: 'close_incident', incidentId: state.incidentId });
            next.incidentId = event.incidentId;
            commands.push({ type: 'open_incident', incidentId: event.incidentId });
        }
        next.lastIncidentAt = event.at;
        next.prompt = true;
        if (!state.prompt)
            commands.push({ type: 'pause_audio' });
    }
    else if (event.type === 'return_click' && state.prompt) {
        if (state.fullscreenSupported)
            commands.push({ type: 'request_fullscreen' });
        if (state.incidentId)
            commands.push({ type: 'close_incident', incidentId: state.incidentId });
        commands.push({ type: 'resume_audio' });
        delete next.incidentId;
        delete next.lastIncidentAt;
        next.prompt = false;
    }
    return { state: next, commands };
};
// iPadOS Safari tự bắn blur và thoát toàn màn hình khi bàn phím ảo bật/tắt nên hai tín hiệu này không tin được.
// iPadOS tự nhận là Macintosh trong userAgent, chỉ phân biệt được với Mac thật qua số điểm chạm.
globalThis.isIosDevice = ({ userAgent = '', maxTouchPoints = 0 }) => /iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
globalThis.examDeviceRequestBody = (body, deviceId) => ({ ...body, deviceId });
// Thông báo luật Tự giám sát cho học viên (dải đầu bài): luật, bộ đếm X/N, cảnh báo cuối và lý do tự nộp.
// Luật: được rời tối đa N lần; lần rời thứ N+1 thì máy chủ tự nộp bài.
const SELF_PROCTORING_RULE = 'bài thi sẽ tự động nộp theo quy định';
globalThis.selfProctoringNotice = ({ exitLimit, exitCount = 0, autoSubmitted = false }) => {
    if (autoSubmitted)
        return { level: 'submitted', text: `Bài thi đã được tự động nộp vì bạn rời màn hình quá ${exitLimit} lần theo quy định.` };
    if (exitCount === 0 && exitLimit === 0)
        return { level: 'danger', text: `Bài tự giám sát: bạn không được rời màn hình. Rời màn hình, ${SELF_PROCTORING_RULE}.` };
    if (exitCount === 0)
        return { level: 'info', text: `Bài tự giám sát: bạn được rời màn hình tối đa ${exitLimit} lần. Rời quá số lần này, ${SELF_PROCTORING_RULE}.` };
    if (exitCount >= exitLimit)
        return { level: 'danger', text: `Bạn đã rời ${exitCount}/${exitLimit} lần. Rời thêm 1 lần nữa, ${SELF_PROCTORING_RULE}.` };
    return { level: 'info', text: `Bạn đã rời ${exitCount}/${exitLimit} lần, còn ${exitLimit - exitCount} lần.` };
};
// Lớp cảnh báo khi học viên Tự giám sát vừa rời màn hình: lần thứ mấy, còn bao nhiêu lần, hậu quả.
globalThis.selfProctoringPrompt = ({ exitLimit, exitCount = 0, autoSubmitted = false }) => {
    if (autoSubmitted)
        return { title: 'Bài thi đã được tự động nộp', text: globalThis.selfProctoringNotice({ exitLimit, exitCount, autoSubmitted }).text };
    const title = `Bạn đã rời màn hình thi (lần ${exitCount}/${exitLimit})`;
    if (exitCount > exitLimit)
        return { title, text: `Bạn đã rời màn hình quá ${exitLimit} lần. Bài thi đang được tự động nộp theo quy định.` };
    if (exitCount === exitLimit)
        return { title, text: `Bạn đã dùng hết số lần rời màn hình cho phép. Rời thêm 1 lần nữa, ${SELF_PROCTORING_RULE}.` };
    return { title, text: `Bạn còn ${exitLimit - exitCount} lần rời màn hình. Nếu rời quá ${exitLimit} lần, ${SELF_PROCTORING_RULE}.` };
};
// Dòng luật trên màn hình bắt đầu, trước khi học viên vào bài Tự giám sát.
globalThis.selfProctoringRule = (exitLimit) => {
    const monitored = 'Bài thi được hệ thống giám sát. Mọi hành vi trong lúc làm bài đều được ghi lại. Mọi hành vi gian lận sẽ bị xử lý theo quy định.';
    const counted = 'Chuyển sang tab hoặc ứng dụng khác, thu nhỏ cửa sổ, hay bấm ra ngoài trang bài thi đều tính là rời màn hình.';
    if (exitLimit === 0)
        return `${monitored} Bạn không được rời màn hình. ${counted} Rời màn hình 1 lần, ${SELF_PROCTORING_RULE}.`;
    return `${monitored} Bạn được rời màn hình tối đa ${exitLimit} lần. ${counted} Rời quá ${exitLimit} lần, ${SELF_PROCTORING_RULE}.`;
};
