// Màn hình đầu: mã lớp, roster, chọn học viên, kiểm tra âm thanh và bắt đầu lượt (tách nguyên văn từ content-preview.mjs).
// NGUỒN: file .ts này; intro-screen.js do `npm run build` sinh ra (xem text-utils.ts). Import nội bộ viết
// không có `?rev=`, bước build tự thêm rev dùng chung của shell học viên.
import { getTotalItemCount, ICONS } from '../dynamic-exam-renderer.mjs';
import { escape, formatCandidateOptionLabel } from './text-utils.js';
import { examPhase, resetLocalAttemptState, startAttemptBody } from './learning-api.js';
import type { ExamModeLearningState } from './exam-mode.js';

export interface RosterStudent {
  studentRef: string;
  name: string;
  email?: string;
  discriminator?: string;
  retakeGrant?: { status?: string, expiresAt?: string, availableFrom?: string } | null;
}

interface IntroDefinition {
  blocks?: { items?: { interactionType?: string }[] }[];
  timing?: { totalMinutes?: number };
  durationMinutes?: number;
}

interface IntroAssignment {
  title?: string;
  class?: { name?: string };
  roster?: RosterStudent[];
  definition?: IntroDefinition;
  exam?: { enabled?: boolean };
}

// Trạng thái lượt làm do shell sở hữu; màn đầu ghi roster, học viên đã chọn và kết quả lệnh bắt đầu.
export interface IntroLearningState extends ExamModeLearningState {
  assignment?: IntroAssignment;
  definition?: unknown;
  courseCode?: string;
  className?: string;
  studentRef?: string;
  // Bài thi lại: publicToken của Bài được giao thi lại, nhận sau khi xác minh email.
  publicToken?: string;
  studentName: string;
  definitionHash?: string;
  draftRevision?: number;
}

export interface IntroScreenParams {
  config: { AUDIO?: { soundcheck?: { remote?: string } } };
  testToken: string;
  // Link chung của Buổi thi lại (`#retake=`); có giá trị thì màn đầu chọn tên + xác minh email thay cho mã lớp.
  retakeToken?: string;
  paramClassCode: string | null | undefined;
  state: { answers: Record<string, unknown>, submittedAt: number | null };
  learningState: IntroLearningState;
  apiRequest: (path: string, body: Record<string, unknown>) => Promise<any>;
  createUuid: () => string;
  requestFullscreen: () => Promise<unknown>;
  connectExamEvents: () => Promise<unknown>;
  renderExamWaitingRoom: () => void;
  mountExamGuard: () => void;
  applyServerDraft: (draft: unknown) => void;
  renderExamInterface: () => Promise<unknown> | unknown;
  // Xem trước của giáo viên: bấm bắt đầu chỉ mở giao diện đề, không gọi máy chủ.
  preview?: boolean;
  classInput: HTMLInputElement;
  loadBtn: HTMLButtonElement;
  classStatus: HTMLElement;
  studentSelect: HTMLSelectElement;
  studentStatus: HTMLElement;
  startBtn: HTMLButtonElement;
}

export function createIntroScreen({ config, testToken, retakeToken = '', paramClassCode, state, learningState, apiRequest, createUuid, requestFullscreen, connectExamEvents, renderExamWaitingRoom, mountExamGuard, applyServerDraft, renderExamInterface, classInput, loadBtn, classStatus, studentSelect, studentStatus, startBtn, preview = false }: IntroScreenParams) {
    // Thiết bị cảm ứng; iPad đời mới tự nhận là Macintosh nên nhận qua số điểm chạm.
    const isTouchDevice = matchMedia('(pointer: coarse)').matches || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    document.querySelector<HTMLElement>('#mobileExamNotice')!.hidden = !isTouchDevice;

    // Tiêu đề, số câu, thời lượng trên màn đầu theo bài được giao vừa tải.
    function applyAssignmentHeader(assignment: IntroAssignment) {
      document.querySelector<HTMLElement>('#longWritingHint')!.hidden = !assignment.definition?.blocks?.some((block: NonNullable<IntroDefinition['blocks']>[number]) => block.items?.some(item => item.interactionType === 'long_text'));
      if (assignment.title) {
        const h1 = document.querySelector('h1');
        if (h1) h1.textContent = assignment.title;
        const brandSub = document.querySelector('.brand-sub');
        if (brandSub) brandSub.textContent = assignment.title;
        document.title = assignment.title;
      }

      if (assignment.definition?.blocks?.length) {
        const dynTotal = getTotalItemCount(assignment.definition);
        const dynMinutes = Number(assignment.definition.timing?.totalMinutes || assignment.definition.durationMinutes) || 120;
        const introP = document.querySelector('.cbt-intro-sub') || document.querySelector('main.demo-width p') || document.querySelector('main p');
        if (introP) {
          introP.innerHTML = `Thời gian làm bài: <strong>${dynMinutes} phút</strong> · Tổng số câu hỏi: <strong>${dynTotal} câu</strong>.<br>${retakeToken ? 'Đã xác minh, bấm <strong>Bắt đầu làm bài</strong> khi sẵn sàng.' : 'Vui lòng nhập <strong>Mã lớp</strong> và chọn <strong>Họ tên của bạn</strong> để bắt đầu làm bài.'}`;
        }
        const timerSpan = document.querySelector('.top-actions .timer');
        if (timerSpan) {
          timerSpan.textContent = `${dynMinutes}:00`;
        }
      }
    }

    async function handleLoadRoster() {
      const code = classInput.value.trim().toUpperCase();
      if (!code) {
        classStatus.textContent = 'Vui lòng nhập mã lớp.';
        classStatus.style.color = '#db0829';
        return;
      }
      loadBtn.disabled = true;
      loadBtn.textContent = 'Đang tải…';
      classStatus.textContent = 'Đang kiểm tra mã lớp…';
      classStatus.style.color = '#64748b';
      studentSelect.disabled = true;
      studentSelect.innerHTML = '<option value="">— Đang tải danh sách —</option>';

      try {
        const res = await apiRequest('/test-access/resolve', {
          testToken,
          courseCode: code
        });
        const assignment = res.assignment;
        if (!assignment || !assignment.roster || !assignment.roster.length) {
          throw new Error('Không tìm thấy học viên nào trong lớp này.');
        }
        learningState.assignment = assignment;
        learningState.definition = assignment.definition;
        learningState.courseCode = code;
        learningState.className = assignment.class?.name || code;

        studentSelect.innerHTML = '<option value="">— Chọn tên của bạn —</option>' + assignment.roster.map((s: RosterStudent) => {
          return `<option value="${escape(s.studentRef)}">${escape(formatCandidateOptionLabel(s))}</option>`;
        }).join('');
        studentSelect.disabled = false;
        studentSelect.style.background = 'white';
        classInput.disabled = true;
        loadBtn.textContent = 'Đã tải';
        classStatus.textContent = `Lớp ${escape(learningState.className)} · ${assignment.roster.length} học viên.`;
        classStatus.style.color = '#16a34a';
        studentStatus.textContent = 'Hãy chọn tên của bạn trong danh sách trên.';
        applyAssignmentHeader(assignment);
      } catch (err) {
        loadBtn.disabled = false;
        loadBtn.textContent = 'Thử lại';
        classStatus.textContent = `Không tải được danh sách: ${(err as Error).message}`;
        classStatus.style.color = '#db0829';
        studentSelect.innerHTML = '<option value="">— Vui lòng tải lại —</option>';
      }
    }

    // ---- Buổi thi lại: chọn tên trong buổi + email đã đăng ký; xác minh xong mới có publicToken của bài thi lại ----
    function setRetakeStatus(el: HTMLElement, text: string, tone: 'muted' | 'ok' | 'error') {
      el.textContent = text;
      el.style.color = tone === 'ok' ? '#16a34a' : (tone === 'error' ? '#db0829' : '#64748b');
    }

    function resetRetakeVerification() {
      learningState.publicToken = '';
      learningState.studentRef = '';
      learningState.assignment = undefined;
      startBtn.disabled = true;
      loadBtn.textContent = 'Xác minh';
      loadBtn.disabled = !(studentSelect.value && classInput.value.trim());
    }

    async function loadRetakeSession() {
      try {
        const { session } = await apiRequest('/retake-sessions/open', { sessionToken: retakeToken });
        if (session.title) {
          const h1 = document.querySelector('h1');
          if (h1) h1.textContent = session.title;
          document.title = session.title;
        }
        const students: { entryId: string, name: string }[] = session.students || [];
        if (!students.length) throw new Error('Buổi thi lại chưa có học viên nào.');
        studentSelect.innerHTML = '<option value="">— Chọn tên của bạn —</option>' + students.map(s => `<option value="${escape(s.entryId)}">${escape(s.name)}</option>`).join('');
        studentSelect.disabled = false;
        studentSelect.style.background = 'white';
        const closed = session.status === 'closed';
        setRetakeStatus(studentStatus, closed
          ? 'Buổi thi lại đã đóng. Chỉ học viên được cấp quyền làm lại còn hạn mới vào được.'
          : 'Chọn đúng tên của bạn trong danh sách buổi thi lại.', closed ? 'error' : 'muted');
      } catch (err) {
        studentSelect.innerHTML = '<option value="">— Không tải được danh sách —</option>';
        setRetakeStatus(studentStatus, `Không tải được buổi thi lại: ${(err as Error).message}`, 'error');
      }
    }

    async function verifyRetakeStudent() {
      const entryId = studentSelect.value;
      const email = classInput.value.trim();
      if (!entryId || !email) return;
      loadBtn.disabled = true;
      loadBtn.textContent = 'Đang xác minh…';
      setRetakeStatus(classStatus, 'Đang xác minh…', 'muted');
      try {
        const { entry } = await apiRequest('/retake-sessions/resolve', { sessionToken: retakeToken, entryId, email });
        const { assignment } = await apiRequest('/assignments/open', { publicToken: entry.publicToken });
        learningState.publicToken = entry.publicToken;
        learningState.studentRef = entry.studentRef;
        learningState.assignment = assignment;
        learningState.definition = assignment.definition;
        learningState.className = assignment.class?.name || '';
        const student = assignment.roster?.find((s: RosterStudent) => s.studentRef === entry.studentRef);
        learningState.studentName = student?.name || studentSelect.selectedOptions[0]?.textContent || '';
        applyAssignmentHeader(assignment);
        loadBtn.textContent = 'Đã xác minh';
        setRetakeStatus(classStatus, `Đã xác minh: ${learningState.studentName}${learningState.className ? ` · Lớp ${learningState.className}` : ''}.`, 'ok');
        startBtn.disabled = false;
      } catch (err) {
        loadBtn.disabled = false;
        loadBtn.textContent = 'Xác minh lại';
        setRetakeStatus(classStatus, (err as Error).message || 'Không xác minh được, hãy thử lại.', 'error');
      }
    }

    function setupRetakeEntry() {
      // Đưa ô email xuống dưới ô chọn tên và đổi nhãn; giữ nguyên phần tử để phần còn lại của màn đầu không đổi.
      const emailField = classInput.closest<HTMLElement>('.cbt-intro-field');
      const nameField = studentSelect.closest<HTMLElement>('.cbt-intro-field');
      if (emailField && nameField) nameField.after(emailField);
      const emailLabel = emailField?.querySelector('label');
      if (emailLabel) emailLabel.textContent = 'Email đăng ký học tại IZONE';
      classInput.value = '';
      classInput.type = 'email';
      classInput.placeholder = 'Ví dụ: ten.hocvien@gmail.com';
      classInput.autocomplete = 'email';
      loadBtn.textContent = 'Xác minh';
      loadBtn.disabled = true;
      setRetakeStatus(classStatus, 'Nhập email bạn dùng khi đăng ký học tại IZONE, rồi bấm "Xác minh". Không nhớ email thì báo người coi thi.', 'muted');
      setRetakeStatus(studentStatus, 'Đang tải danh sách buổi thi lại…', 'muted');
      const introP = document.querySelector('.cbt-intro-sub');
      if (introP) introP.innerHTML = 'Chọn <strong>Họ tên</strong> và nhập <strong>Email đăng ký học tại IZONE</strong> để vào đúng bài thi lại của bạn.';
      studentSelect.addEventListener('change', resetRetakeVerification);
      classInput.addEventListener('input', resetRetakeVerification);
      classInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (!loadBtn.disabled) void verifyRetakeStudent(); } });
      loadBtn.addEventListener('click', () => void verifyRetakeStudent());
      void loadRetakeSession();
    }

    if (retakeToken) {
      setupRetakeEntry();
    } else {
      loadBtn.addEventListener('click', handleLoadRoster);
      classInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); handleLoadRoster(); } });
      if (paramClassCode) {
        void handleLoadRoster();
      } else if (!isTouchDevice) {
        // Link không kèm mã lớp (thi lại, thi tập trung): học viên tự gõ mã lớp, đặt con trỏ vào ô nhập (không bật bàn phím trên điện thoại).
        classInput.focus();
      }
    }

    studentSelect.addEventListener('change', () => {
      if (retakeToken) return;
      const ref = studentSelect.value;
      if (ref) {
        const student = learningState.assignment?.roster?.find(s => s.studentRef === ref);
        learningState.studentRef = ref;
        learningState.studentName = student?.name || '';

        if (student?.retakeGrant) {
          const grant = student.retakeGrant;
          const now = Date.now();
          const expiresAtMs = grant.expiresAt ? new Date(grant.expiresAt).getTime() : 0;
          const availableFromMs = grant.availableFrom ? new Date(grant.availableFrom).getTime() : 0;

          if (grant.status === 'expired' || (expiresAtMs && expiresAtMs <= now)) {
            startBtn.disabled = true;
            const expTime = new Intl.DateTimeFormat('vi-VN', {
              day: '2-digit', month: '2-digit', year: 'numeric',
              hour: '2-digit', minute: '2-digit',
              timeZone: 'Asia/Ho_Chi_Minh'
            }).format(new Date(grant.expiresAt as string));
            studentStatus.textContent = `Quyền làm lại đã hết hạn (hạn chót: ${expTime}). Hãy liên hệ giáo viên để được cấp lại.`;
            studentStatus.style.color = '#e11d48';
            return;
          } else if (availableFromMs && availableFromMs > now) {
            startBtn.disabled = true;
            const openTime = new Intl.DateTimeFormat('vi-VN', {
              day: '2-digit', month: '2-digit', year: 'numeric',
              hour: '2-digit', minute: '2-digit',
              timeZone: 'Asia/Ho_Chi_Minh'
            }).format(new Date(grant.availableFrom as string));
            studentStatus.textContent = `Quyền làm lại chưa tới thời gian mở (bắt đầu lúc: ${openTime}).`;
            studentStatus.style.color = '#e11d48';
            return;
          } else {
            const defMinutes = Number(learningState.assignment?.definition?.timing?.totalMinutes) || 120;
            const remainingMinutes = Math.min(defMinutes, Math.max(0, Math.floor((expiresAtMs - now) / 60000)));
            const expTime = new Intl.DateTimeFormat('vi-VN', {
              day: '2-digit', month: '2-digit', year: 'numeric',
              hour: '2-digit', minute: '2-digit',
              timeZone: 'Asia/Ho_Chi_Minh'
            }).format(new Date(grant.expiresAt as string));
            studentStatus.textContent = `Đã chọn: ${escape(learningState.studentName)}. Quyền làm lại: Thời gian làm bài thực tế là ${remainingMinutes} phút (hạn chót nộp bài: ${expTime}).`;
            studentStatus.style.color = '#16a34a';
            startBtn.disabled = false;
            return;
          }
        }

        startBtn.disabled = false;
        studentStatus.textContent = `Đã chọn: ${escape(learningState.studentName)}.`;
        studentStatus.style.color = '#16a34a';
      } else {
        startBtn.disabled = true;
        studentStatus.textContent = 'Chọn đúng tên của bạn trong danh sách lớp.';
        studentStatus.style.color = '#64748b';
      }
    });

    const soundcheckUrl = config.AUDIO?.soundcheck?.remote || 'https://pub-2a60b39d70e14f98a922aaa8cb1f1dd2.r2.dev/soundcheck.mp3';
    let soundcheckAudio: HTMLAudioElement | null = null;
    const soundcheckPlayBtn = document.querySelector<HTMLElement>('#soundcheckPlayBtn');
    const soundcheckStatus = document.querySelector<HTMLElement>('#soundcheckStatus');
    const soundcheckVolume = document.querySelector<HTMLInputElement>('#soundcheckVolume');
    const soundcheckVolumeLabel = document.querySelector<HTMLElement>('#soundcheckVolumeLabel');

    if (soundcheckPlayBtn) {
      soundcheckPlayBtn.addEventListener('click', () => {
        if (!soundcheckAudio) {
          soundcheckAudio = new Audio(soundcheckUrl);
          soundcheckAudio.volume = parseFloat(soundcheckVolume?.value || '1');
          soundcheckAudio.addEventListener('ended', () => {
            soundcheckPlayBtn.innerHTML = `${ICONS.volume} Nghe thử lại`;
            if (soundcheckStatus) {
              soundcheckStatus.textContent = 'Âm thanh hoạt động tốt';
              soundcheckStatus.style.background = '#dcfce7';
              soundcheckStatus.style.color = '#15803d';
            }
          });
          soundcheckAudio.addEventListener('error', () => {
            soundcheckPlayBtn.innerHTML = `${ICONS.volume} Nghe thử`;
            if (soundcheckStatus) {
              soundcheckStatus.textContent = 'Lỗi tải audio';
              soundcheckStatus.style.background = '#fee2e2';
              soundcheckStatus.style.color = '#e11d48';
            }
          });
        }
        if (soundcheckAudio.paused) {
          soundcheckAudio.currentTime = 0;
          soundcheckAudio.play().then(() => {
            soundcheckPlayBtn.innerHTML = 'Dừng nghe thử';
            if (soundcheckStatus) {
              soundcheckStatus.textContent = 'Đang phát âm thanh…';
              soundcheckStatus.style.background = '#dbeafe';
              soundcheckStatus.style.color = '#1d4ed8';
            }
          }).catch(err => {
            console.warn('Audio play error:', err);
            soundcheckPlayBtn.innerHTML = `${ICONS.volume} Nghe thử`;
          });
        } else {
          soundcheckAudio.pause();
          soundcheckAudio.currentTime = 0;
          soundcheckPlayBtn.innerHTML = `${ICONS.volume} Nghe thử lại`;
          if (soundcheckStatus) {
            soundcheckStatus.textContent = 'Âm thanh hoạt động';
            soundcheckStatus.style.background = '#dcfce7';
            soundcheckStatus.style.color = '#15803d';
          }
        }
      });
    }

    if (soundcheckVolume) {
      soundcheckVolume.addEventListener('input', e => {
        const val = parseFloat((e.target as HTMLInputElement).value);
        if (soundcheckVolumeLabel) soundcheckVolumeLabel.textContent = `${Math.round(val * 100)}%`;
        if (soundcheckAudio) soundcheckAudio.volume = val;
      });
    }

    startBtn.addEventListener('click', async () => {
      if (soundcheckAudio) {
        soundcheckAudio.pause();
        soundcheckAudio.currentTime = 0;
      }
      // Exam Mode: vào toàn màn hình ngay trong cú bấm (trình duyệt chỉ cho phép trong user gesture).
      if (preview) {
        learningState.status = 'preview';
        await renderExamInterface();
        return;
      }
      if (learningState.assignment?.exam?.enabled) requestFullscreen().catch(() => {});
      startBtn.disabled = true;
      startBtn.textContent = 'Đang mở đề thi…';
      const startErrorEl = document.querySelector<HTMLElement>('#startExamError');
      if (startErrorEl) startErrorEl.hidden = true;
      try {
        const startRes = await apiRequest('/attempts/start', startAttemptBody(learningState, testToken, createUuid()));
        learningState.attemptToken = startRes.attempt.attemptToken;
        learningState.definitionHash = startRes.attempt.definitionHash;
        learningState.draftRevision = startRes.attempt.draftRevision || 0;
        learningState.status = startRes.attempt.status || 'active';
        learningState.expiresAt = startRes.attempt.expiresAt ? Date.parse(startRes.attempt.expiresAt) : null;
        resetLocalAttemptState(state);
        if (startRes.attempt.draft) {
          applyServerDraft(startRes.attempt.draft);
        }
        if (startRes.attempt.status === 'submitted') {
          state.submittedAt = state.submittedAt || Date.now();
        }
        learningState.exam = startRes.attempt.exam || null;
        learningState.selfProctoring = startRes.attempt.selfProctoring || null;
        if (startRes.attempt.definition) learningState.definition = startRes.attempt.definition;
        const phase = examPhase(startRes.attempt);
        if (phase === 'waiting') {
          renderExamWaitingRoom();
          mountExamGuard();
          void connectExamEvents();
          return;
        }
        await renderExamInterface();
        if (learningState.selfProctoring && learningState.status === 'active') mountExamGuard();
        if (phase === 'running') {
          mountExamGuard();
          void connectExamEvents();
        }
      } catch (err) {
        startBtn.disabled = false;
        startBtn.textContent = 'Bắt đầu làm bài →';
        const startError = document.querySelector<HTMLElement>('#startExamError');
        if (startError) {
          startError.textContent = `Không mở được phiên làm bài (${(err as Error).message}). Kiểm tra mạng rồi bấm Bắt đầu lại.`;
          startError.hidden = false;
        }
      }
    });

  return { handleLoadRoster };
}
