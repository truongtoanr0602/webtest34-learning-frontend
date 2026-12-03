// NGUỒN: file .ts này; studio-view.js do `npm run build` sinh ra (xem candidate/text-utils.ts). Import nội bộ viết
// không có `?rev=`; dashboard không dùng rev chung nên build không thêm vào đây.
import { courseTestCatalogPath, formDraftPath, formDetailPath, formPublishPath, formPublishPreviewPath, previewSandboxPath, rubricPresetsPath, rubricPresetsBuildPath } from '../api/teacher.js';
import { hasActiveUnsavedChanges, clearActiveUnsavedChanges, openUnsavedChangesModal } from '../navigation/unsaved-changes.js';
import { openCreateTestModal, renderCourseTestCatalogView, filterClassesForCourse } from '../studio/catalog.js';
import { openExamPreview } from './preview-link.js';
import { mountRetakeFormsSection } from '../studio/retake-forms.js';
import { canManageTests } from '../results/presentation.js';
export function createStudioView({ root, queryCoordinator, authState, scopeState, form, viewExams, disposeOwnedBuilder, renderOwnedBuilder, request }) {
    let currentStudioCourseId = 1;
    async function loadAndRenderTestStudio(targetCourseId = currentStudioCourseId) {
        disposeOwnedBuilder();
        queryCoordinator.cancel('testStudio');
        queryCoordinator.cancel('testStudioBuilder');
        currentStudioCourseId = Number(targetCourseId || 1);
        const container = root.querySelector('#test-studio-container') || viewExams;
        if (!container)
            return;
        if (!authState.currentTeacher && authState.sessionToken) {
            container.innerHTML = '<div class="panel showcase-placeholder"><p>Đang kiểm tra quyền hạn...</p></div>';
            return;
        }
        const teacherRole = authState.currentTeacher ? authState.currentTeacher.role : 'teacher';
        if (!canManageTests(teacherRole)) {
            // Giáo viên không có mục "Quản lý bài thi": đường vào thẳng #test-studio/#exams về Dashboard.
            // replace() để nút Back không quay lại #test-studio rồi bị chuyển hướng lần nữa.
            const win = ('defaultView' in root ? root.defaultView : root.ownerDocument?.defaultView) || globalThis.window;
            const location = win?.location;
            if (location && typeof location.replace === 'function')
                location.replace('#dashboard');
            else if (location)
                location.hash = '#dashboard';
            return;
        }
        const query = queryCoordinator?.begin?.('testStudio');
        if (queryCoordinator && !query)
            return;
        try {
            container.innerHTML = '<div class="panel showcase-placeholder"><p>Đang tải danh mục bài thi...</p></div>';
            const endpoint = courseTestCatalogPath(currentStudioCourseId);
            const res = await request(endpoint, { signal: query?.signal });
            if (query && !query.isCurrent())
                return;
            const catalog = res.catalog || [];
            const handleDeleteDraft = async ({ formVersionId, title }) => {
                if (!formVersionId)
                    return;
                try {
                    container.innerHTML = '<div class="panel showcase-placeholder"><p>Đang xóa bài thi...</p></div>';
                    const delRes = await request(formDraftPath(formVersionId), {
                        method: 'DELETE'
                    });
                    if (delRes && delRes.success) {
                        alert(`Đã xóa bài thi ${title ? `"${title}" ` : ''}thành công.`);
                    }
                    await loadAndRenderTestStudio(currentStudioCourseId);
                }
                catch (error) {
                    const err = error;
                    alert('Lỗi xóa bài thi: ' + (err.message || 'Lỗi kết nối'));
                    await loadAndRenderTestStudio(currentStudioCourseId);
                }
            };
            if (!scopeState.rawClassesList || scopeState.rawClassesList.length === 0) {
                try {
                    const classPayload = await request('/api/teacher/classes');
                    scopeState.rawClassesList = classPayload?.classes || [];
                }
                catch (_) { }
            }
            const relevantClasses = filterClassesForCourse(scopeState.rawClassesList, currentStudioCourseId);
            // Tuỳ chọn trình soạn đề dùng chung cho đề lộ trình và đề thi lại (`retakeForm`: hộp công bố chỉ còn "Phát hành làm đề thi lại").
            function builderOptions(courseId, catalog, relevantClasses, { retakeForm = false } = {}) {
                return {
                    teacherRole,
                    courseId,
                    catalog,
                    classes: relevantClasses,
                    retakeForm,
                    onBack: () => {
                        if (hasActiveUnsavedChanges()) {
                            openUnsavedChangesModal({
                                onDiscard: () => {
                                    clearActiveUnsavedChanges();
                                    loadAndRenderTestStudio(courseId);
                                }
                            });
                            return;
                        }
                        clearActiveUnsavedChanges();
                        loadAndRenderTestStudio(courseId);
                    },
                    onDeleteDraft: handleDeleteDraft,
                    onSaveDraft: async (updatedPayload) => request(formDraftPath(updatedPayload.formVersionId), {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(updatedPayload)
                    }),
                    onRubricPresets: async () => request(rubricPresetsPath(), { errorMessage: 'Không tải được danh sách dạng câu hỏi.' }),
                    onBuildRubric: async (rubricPayload) => request(rubricPresetsBuildPath(), {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(rubricPayload),
                        errorMessage: 'Không dựng được cách chấm.'
                    }),
                    onPreviewSandbox: async (sandboxPayload) => request(previewSandboxPath(), {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(sandboxPayload),
                        errorMessage: 'Chấm thử AI thất bại.'
                    }),
                    onPublishPreview: async (previewPayload) => request(formPublishPreviewPath(), {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(previewPayload)
                    }),
                    onPublish: async (publishPayload) => request(formPublishPath(), {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(publishPayload)
                    })
                };
            }
            // Mở trình soạn đề cho một phiên bản đề đã có (lộ trình hoặc đề thi lại).
            async function openExistingForm(formVersionId, { testKey, retakeForm = false } = {}) {
                const editQuery = queryCoordinator?.begin?.('testStudioBuilder');
                if (queryCoordinator && !editQuery)
                    return;
                try {
                    container.innerHTML = '<div class="panel showcase-placeholder"><p>Đang tải dữ liệu bài thi...</p></div>';
                    const detailRes = await request(formDetailPath(formVersionId), { signal: editQuery?.signal });
                    if (editQuery && (!editQuery.isCurrent() || queryCoordinator?.isCurrent?.('testStudio', query?.id) === false))
                        return;
                    const formObj = detailRes?.formVersion || detailRes?.form;
                    if (!detailRes || !formObj) {
                        throw new Error(detailRes?.message || 'Không tìm thấy dữ liệu bài thi');
                    }
                    renderOwnedBuilder(container, {
                        ...formObj,
                        id: formObj.id || formObj.formVersionId || formVersionId,
                        formVersionId: formObj.formVersionId || formObj.id || formVersionId,
                        gradingKey: detailRes?.gradingKey || formObj.gradingKey,
                        testKey,
                        submissionCount: detailRes?.submissionCount || 0
                    }, builderOptions(currentStudioCourseId, catalog, relevantClasses, { retakeForm }));
                }
                catch (error) {
                    const err = error;
                    if (editQuery && (!editQuery.isCurrent() || queryCoordinator?.isCurrent?.('testStudio', query?.id) === false || err.name === 'AbortError'))
                        return;
                    alert('Lỗi tải bài thi: ' + (err.message || 'Lỗi kết nối'));
                    loadAndRenderTestStudio(currentStudioCourseId);
                }
            }
            const previewForm = (formVersionId) => openExamPreview({
                formVersionId,
                request: request,
                win: window,
                pageUrl: window.location.href,
                apiBase: form?.elements?.apiBase?.value || '',
                onError: message => alert(message)
            });
            renderCourseTestCatalogView(container, catalog, {
                teacherRole,
                courseId: currentStudioCourseId,
                onCourseChange: (newCid) => {
                    loadAndRenderTestStudio(newCid);
                },
                onDeleteDraft: handleDeleteDraft,
                onAddTest: () => {
                    openCreateTestModal({
                        courseId: currentStudioCourseId,
                        catalog,
                        onSubmit: async ({ courseId, sessionNumber, phase, title, durationMinutes }) => {
                            try {
                                container.innerHTML = '<div class="panel showcase-placeholder"><p>Đang khởi tạo bản nháp bài thi mới...</p></div>';
                                const postRes = await request(formDraftPath(), {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({
                                        courseId,
                                        sessionNumber,
                                        phase,
                                        title,
                                        durationMinutes
                                    })
                                });
                                if (!postRes || !postRes.formVersionId) {
                                    throw new Error(postRes?.message || 'Không thể tạo bản nháp bài thi');
                                }
                                const detailRes = await request(formDetailPath(postRes.formVersionId));
                                const formObj = detailRes?.formVersion || detailRes?.form || {};
                                renderOwnedBuilder(container, {
                                    ...formObj,
                                    id: formObj.id || formObj.formVersionId || postRes.formVersionId,
                                    formVersionId: formObj.formVersionId || formObj.id || postRes.formVersionId,
                                    phase,
                                    sessionNumber,
                                    gradingKey: detailRes?.gradingKey || formObj.gradingKey,
                                    submissionCount: detailRes?.submissionCount || 0
                                }, builderOptions(courseId, catalog, relevantClasses));
                            }
                            catch (error) {
                                const err = error;
                                alert('Lỗi khởi tạo bài thi: ' + (err.message || 'Lỗi kết nối'));
                                loadAndRenderTestStudio(currentStudioCourseId);
                            }
                        }
                    });
                },
                onPreviewTest: ({ formVersionId }) => previewForm(formVersionId || ''),
                onEditTest: async ({ testKey, formVersionId }) => {
                    if (!formVersionId) {
                        alert('Bài thi này chưa liên kết với phiên bản form nào.');
                        return;
                    }
                    await openExistingForm(formVersionId, { testKey });
                }
            });
            mountRetakeFormsSection(container, {
                courseId: currentStudioCourseId,
                catalog,
                request: request,
                onCreate: async (body) => {
                    try {
                        container.innerHTML = '<div class="panel showcase-placeholder"><p>Đang khởi tạo bản nháp đề thi lại...</p></div>';
                        const postRes = await request(formDraftPath(), {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(body)
                        });
                        if (!postRes?.formVersionId)
                            throw new Error(postRes?.message || 'Không thể tạo bản nháp đề thi lại');
                        await openExistingForm(postRes.formVersionId, { retakeForm: true });
                    }
                    catch (error) {
                        alert('Lỗi khởi tạo đề thi lại: ' + (error.message || 'Lỗi kết nối'));
                        loadAndRenderTestStudio(currentStudioCourseId);
                    }
                },
                onEdit: (formVersionId) => openExistingForm(formVersionId, { retakeForm: true }),
                onPreview: (formVersionId) => previewForm(formVersionId),
                onDelete: handleDeleteDraft
            }).catch(error => console.warn('Không dựng được khu Đề thi lại:', error));
        }
        catch (error) {
            const err = error;
            if (query && (!query.isCurrent() || err.name === 'AbortError'))
                return;
            container.innerHTML = `<div class="panel showcase-placeholder"><p class="alert-error">Không thể tải danh mục bài thi: ${err.message || 'Lỗi kết nối'}</p></div>`;
        }
    }
    return { loadAndRenderTestStudio };
}
