import type { Locale } from "@/lib/i18n/types";

export type AcademyCopy = {
  page: {
    eyebrow: string;
    title: string;
    description: string;
  };
  catalog: {
    tracksHeading: string;
    loadingTracksAria: string;
    tracksErrorTitle: string;
    coursesHeading: string;
    filterGroupAria: string;
    all: string;
    allStatuses: string;
    allTracks: string;
    statusFilterAria: string;
    trackFilterAria: string;
    clearFilters: string;
    inProgress: string;
    completed: string;
    courseCountSr: (n: number) => string;
    loadingCoursesAria: string;
    forbiddenTitle: string;
    coursesErrorTitle: string;
    emptyTitle: string;
    emptyBody: string;
    noMatchTitle: string;
    noMatchCompleted: string;
    noMatchInProgress: string;
    noMatchGeneric: string;
    viewAll: string;
    retry: string;
    trackCourseCount: (n: number) => string;
    progressLabel: string;
    viewTrack: string;
  };
  track: {
    backToAcademy: string;
    loadingAria: string;
    notFoundTitle: string;
    notFoundBody: string;
    loadErrorTitle: string;
    loadErrorBody: string;
    coursesHeading: string;
    filterGroupAria: string;
    all: string;
    allStatuses: string;
    allTracks: string;
    statusFilterAria: string;
    trackFilterAria: string;
    clearFilters: string;
    inProgress: string;
    completed: string;
    courseCountSr: (n: number) => string;
    emptyTitle: string;
    emptyBody: string;
    noMatchTitle: string;
    noMatchCompleted: string;
    noMatchInProgress: string;
    viewAll: string;
    retry: string;
    progressLabel: string;
    courseCount: (n: number) => string;
  };
  card: {
    notStarted: string;
    inProgress: string;
    completed: string;
    viewSyllabus: string;
    memberOnlyBadge: string;
    lessonCount: (n: number) => string;
  };
  course: {
    breadcrumbAria: string;
    courseInTrack: (index: number, total: number) => string;
    memberOnlyBadge: string;
    lockedBannerTitle: string;
    lockedBannerBody: string;
    mentorLabel: string;
    progressLabel: string;
    viewCertificate: string;
    reviewCourse: string;
    continueLesson: (num: string) => string;
    startLearning: string;
    contentHeading: string;
    certTitleDisabled: string;
    certTitleEarned: string;
    certTitlePending: string;
    certDisabledBody: string;
    certEarnedBody: (date: string) => string;
    prerequisitesHeading: string;
    prereqDoneSr: string;
    prereqPendingSr: string;
    tagsAria: string;
    loadingAria: string;
    notFoundTitle: string;
    notFoundBody: string;
    forbiddenTitle: string;
    loadErrorTitle: string;
    loadErrorBody: string;
    backToAcademy: string;
    retry: string;
  };
  chapters: {
    chapterPrefix: (num: number, title: string) => string;
    lockedDefault: string;
    passedTest: (score: number, total: number) => string;
    completed: string;
    inProgress: string;
    statusLockedSr: string;
    statusCompletedSr: string;
    statusNextSr: string;
  };
  lesson: {
    chapterLesson: (ch: number, num: string) => string;
    minutes: (n: number) => string;
    pages: (n: number) => string;
    questions: (n: number) => string;
    barPosition: (pos: number | string, total: number, title: string) => string;
    outlineSr: string;
    courseOutline: string;
    courseDetails: string;
    completedSr: string;
    completedBtn: string;
    savingBtn: string;
    markCompleteBtn: string;
    lessonNavAria: string;
    prevLesson: string;
    prevShort: string;
    prevAria: (title: string) => string;
    nextLessonPrefix: (label: string) => string;
    nextLessonShort: string;
    nextAria: (title: string) => string;
    lessonNum: (num: string) => string;
    backToCourse: string;
    backToCoursePage: string;
    backToAcademy: string;
    loadingAria: string;
    notFoundTitle: string;
    invalidPathBody: string;
    notFoundBody: string;
    wrongCourseBody: string;
    lockedTitle: string;
    lockedFallback: string;
    memberOnlyTitle: string;
    memberOnlyBody: string;
    loadErrorTitle: string;
    loadErrorBody: string;
    markError: string;
    retry: string;
    inThisLesson: string;
    endQuestions: string;
    viewInCodePanelSr: string;
    codeSampleAria: string;
    filesAria: string;
    copied: string;
    copy: string;
    copiedFileSr: (name: string) => string;
    fileContentAria: (name: string) => string;
    highlightedLines: (range: string) => string;
    videoUnavailable: string;
    openVideo: string;
    openVideoAria: (title: string) => string;
    playVideoAria: (title: string) => string;
    videoSummaryTab: string;
    videoResourcesTab: (count: number) => string;
    videoTabsAria: string;
    subtitleControlsAria: string;
    subtitleBilingual: string;
    subtitleOff: string;
    subtitleDockedYoutube: string;
    subtitleOverlayMode: string;
    subtitleDockedMode: string;
    subtitleModeAria: string;
    subtitleFontSizeAria: string;
    subtitleLoading: string;
    subtitleError: string;
    subtitleUnavailable: string;
    subtitleRetry: string;
    subtitleEmptyCue: string;
    segmentRangeBadge: (start: string, end: string) => string;
    segmentEndedTitle: string;
    segmentReplay: string;
    segmentContinue: string;
    segmentNextLesson: string;
    transcriptHeading: string;
    transcriptToggleShow: string;
    transcriptToggleHide: string;
    transcriptScopeAria: string;
    transcriptScopeSegment: (count: number) => string;
    transcriptScopeAll: (count: number) => string;
    transcriptSearchPlaceholder: string;
    transcriptSearchAria: string;
    transcriptNoMatch: string;
    transcriptOutOfSegmentSr: string;
    readingMediaHeading: string;
    jumpToMediaSr: string;
    slidesUnavailable: string;
    downloadPdf: string;
    downloadPdfAria: (title: string) => string;
    slidePageAlt: (n: number) => string;
    prevPageAria: string;
    nextPageAria: string;
    pageOf: (cur: number, total: number) => string;
    exitFullscreenAria: string;
    fullscreenAria: string;
    exitFullscreen: string;
    fullscreen: string;
    slidesListAria: string;
    slideThumbAria: (n: number, alt: string) => string;
    slideShortcutHint: string;
    questionTypes: { choice: string; multi_choice: string; text: string; code: string };
    selectMultipleHint: string;
    correctPrefix: string;
    wrongPrefix: string;
    answerLabel: (ans: string) => string;
    correctOptionSr: string;
    wrongOptionSr: string;
    retryQuestion: string;
    yourAnswer: string;
    enterAnswer: string;
    checkAnswer: string;
    submitted: string;
    openInPlayground: string;
    testCases: (n: number) => string;
    openPlayground: string;
    openPlaygroundAria: (prompt: string) => string;
    submitAnswerError: string;
    questionsHeading: string;
    correctCount: (right: number, total: number) => string;
  };
  test: {
    chapterPrefix: (courseTitle: string, ch: number) => string;
    statQuestions: string;
    statMinutes: string;
    statPassScore: string;
    statAttempts: string;
    attemptLabel: (num: number) => string;
    passed: string;
    failed: string;
    correctOutOf: (score: number, total: number) => string;
    viewResult: string;
    notesHeading: string;
    notes: readonly string[];
    passOutcomeCert: string;
    passOutcomeChapter: (nextChapter: number) => string;
    exhaustedNotice: (max: number) => string;
    retryAfter: (clock: string) => string;
    resumeAttempt: string;
    retryImprove: string;
    startAttempt: string;
    lockedTitle: string;
    lockedFallback: string;
    memberOnlyTitle: string;
    memberOnlyBody: string;
    notFoundTitle: string;
    notFoundBody: string;
    wrongCourseBody: string;
    loadingAria: string;
    loadErrorTitle: string;
    loadErrorBody: string;
    errorNoAttempts: string;
    errorCooldown: string;
    errorStart: string;
    timeoutNotice: string;
    saveExpired: string;
    savePending: string;
    saveSaving: string;
    saveError: string;
    saveAuto: string;
    saveJustNow: string;
    saveSecondsAgo: (s: number) => string;
    saveMinutesAgo: (m: number) => string;
    legendAnswered: string;
    legendCurrent: string;
    legendFlagged: string;
    legendUnanswered: string;
    questionGridAria: (num: number, state: string) => string;
    stateAnswered: string;
    stateUnanswered: string;
    stateFlagged: string;
    stateCurrent: string;
    submitBtn: string;
    submittingBtn: string;
    runnerRegionAria: (title: string) => string;
    exitAria: string;
    exitBtn: string;
    timerAria: (clock: string) => string;
    questionOf: (cur: number, total: number, kind: string) => string;
    flaggedBtn: string;
    flagBtn: string;
    questionNavAria: string;
    prevQuestion: string;
    nextQuestion: string;
    questionShort: (n: number) => string;
    shortcutsHint: (maxKey: number) => string;
    shortcutsMultiHint: (maxKey: number) => string;
    selectMultipleHint: string;
    progressAsideAria: string;
    progressHeading: string;
    answeredCount: (answered: number, total: number) => string;
    remainingSummary: (unanswered: number, flagged: number) => string;
    questionListBtnAria: (answered: number, total: number) => string;
    questionListTitle: string;
    underFiveMinWarning: string;
    confirmSubmitTitle: string;
    confirmSubmitBody: (attemptNum: number, max: number) => string;
    timeRemaining: string;
    questionCountList: (count: number, list: string) => string;
    reviewAgain: string;
    saveBeforeSubmitError: string;
    submitResultLostTimeout: (notice: string) => string;
    submitResultLost: string;
    scoreProgressAria: string;
    passedSummary: (score: number, total: number, passPct: number, duration: string) => string;
    failedSummary: (score: number, total: number, passPct: number, attemptNum: number, max: number) => string;
    autoSubmittedNotice: string;
    unlockedChapter: (num: number) => string;
    lessonCount: (n: number) => string;
    continueBtn: string;
    certInfoTitle: string;
    certInfoBody: string;
    reviewLessonsHeading: string;
    wrongOfTotal: (wrong: number, total: number) => string;
    attemptsLeftNotice: (left: number, cooldownInfo: string) => string;
    cooldownAt: (minutes: number, time: string) => string;
    noAttemptsLeftNotice: string;
    reviewAnswersHeading: string;
    showAll: string;
    onlyWrong: string;
    noWrongAnswers: string;
    questionPrefix: (n: number) => string;
    correctSr: string;
    wrongSr: string;
    yourChoiceLabel: (answer: string, correct: string) => string;
    blankAnswer: string;
    studyChapter: (num: number) => string;
    reviewChapter: (num: number) => string;
    retryTest: string;
  };
  playground: {
    noExerciseTitle: string;
    noExerciseBody: string;
    notFoundTitle: string;
    notFoundBody: string;
    lockedTitle: string;
    lockedFallback: string;
    memberOnlyTitle: string;
    memberOnlyBody: string;
    loadErrorTitle: string;
    invalidDataBody: string;
    notReadyTitle: string;
    notReadyBody: string;
    loadingAria: string;
    devnetTitle: string;
    filesLabel: string;
    modifiedAria: string;
    restoreTemplates: string;
    openFilesAria: string;
    closeFileAria: (name: string) => string;
    readonlyBanner: string;
    readonlyTag: string;
    terminalLogAria: string;
    terminalCmdSr: string;
    terminalRunning: string;
    testStates: { idle: string; running: string; passed: string; failed: string };
    noTestsYet: string;
    customTestsHeading: string;
    noTxsYet: string;
    simulated: string;
    explorerDevnetSr: string;
    notSent: string;
    progressLabel: string;
    testProgressAria: string;
    testProgressValueText: (passed: number, total: number) => string;
    hintOf: (i: number, total: number) => string;
    showHints: (total: number) => string;
    showNextHint: string;
    walletTitle: string;
    walletNote: string;
    copyWalletAria: string;
    creatingWallet: string;
    emptyWalletWarn: string;
    airdropBtn: string;
    newWalletBtn: string;
    submittedStatus: (passed: number, total: number) => string;
    submittedNote: (time: string) => string;
    backToLesson: string;
    resubmitBtn: string;
    submittingBtn: string;
    staleTestBtn: string;
    submitNeedTests: (total: number) => string;
    submitBtn: string;
    cancelBtn: string;
    resetTitle: string;
    resetBody: string;
    resetAction: string;
    newWalletTitle: string;
    newWalletBody: string;
    walletChipTitle: (addr: string | null) => string;
    walletChipSr: string;
    runningTest: string;
    runningClient: string;
    stopBtn: string;
    runBtn: string;
    testBtn: string;
    chapterCrumb: (ch: number, title: string) => string;
    airdropAria: string;
    editorAria: string;
    bottomPanelAria: string;
    txTab: (count: number) => string;
    clearTerminalAria: string;
    exerciseAsideAria: string;
    exerciseEyebrow: (ch?: number) => string;
    previewNoSubmit: string;
    mobileBanner: string;
    tabBrief: string;
    tabCode: string;
    tabResult: string;
    readonlySuffix: string;
    mobileReadonlyBanner: (name: string) => string;
    lastTestRun: string;
    desktopOnlyNote: string;
    lessonBtn: string;
    runTestsBtn: string;
  };
};

const VI: AcademyCopy = {
  page: {
    eyebrow: "Academy",
    title: "Học để ship",
    description: "Lộ trình tự học có mentor. Mỗi chương có bài test; qua hết là có chứng chỉ trên hồ sơ.",
  },
  catalog: {
    tracksHeading: "Lộ trình",
    loadingTracksAria: "Đang tải lộ trình",
    tracksErrorTitle: "Không tải được lộ trình",
    coursesHeading: "Tất cả khoá học",
    filterGroupAria: "Lọc khoá học",
    all: "Tất cả",
    allStatuses: "Tất cả trạng thái",
    allTracks: "Tất cả lộ trình",
    statusFilterAria: "Lọc theo trạng thái",
    trackFilterAria: "Lọc theo lộ trình",
    clearFilters: "Xoá lọc",
    inProgress: "Đang học",
    completed: "Hoàn thành",
    courseCountSr: (n) => `${n} khoá học`,
    loadingCoursesAria: "Đang tải khoá học",
    forbiddenTitle: "Không đủ quyền",
    coursesErrorTitle: "Không tải được khoá học",
    emptyTitle: "Chưa có khoá học nào",
    emptyBody: "Khoá học sẽ xuất hiện tại đây khi được xuất bản.",
    noMatchTitle: "Không có khoá học khớp bộ lọc",
    noMatchCompleted: "Bạn chưa hoàn thành khoá nào ở mục này.",
    noMatchInProgress: "Bạn chưa học dở khoá nào ở mục này.",
    noMatchGeneric: "Thử bỏ bớt bộ lọc.",
    viewAll: "Xem tất cả",
    retry: "Thử lại",
    trackCourseCount: (n) => `${n} khoá`,
    progressLabel: "Tiến độ",
    viewTrack: "Xem lộ trình",
  },
  track: {
    backToAcademy: "Quay lại Academy",
    loadingAria: "Đang tải lộ trình",
    notFoundTitle: "Không tìm thấy lộ trình",
    notFoundBody: "Lộ trình này không tồn tại hoặc đã bị gỡ.",
    loadErrorTitle: "Không tải được lộ trình",
    loadErrorBody: "Kiểm tra kết nối rồi thử lại.",
    coursesHeading: "Khoá học trong lộ trình",
    filterGroupAria: "Lọc khoá học trong lộ trình",
    all: "Tất cả",
    inProgress: "Đang học",
    completed: "Hoàn thành",
    courseCountSr: (n) => `${n} khoá học`,
    emptyTitle: "Chưa có khoá học nào trong lộ trình này",
    emptyBody: "Khoá học sẽ xuất hiện tại đây khi được xuất bản.",
    noMatchTitle: "Không có khoá học khớp bộ lọc",
    noMatchCompleted: "Bạn chưa hoàn thành khoá nào trong lộ trình này.",
    noMatchInProgress: "Bạn chưa học dở khoá nào trong lộ trình này.",
    viewAll: "Xem tất cả",
    retry: "Thử lại",
    progressLabel: "Tiến độ lộ trình",
    courseCount: (n) => `${n} khoá học`,
  },
  card: {
    notStarted: "Bắt đầu học",
    inProgress: "Học tiếp",
    completed: "Xem chứng chỉ",
    viewSyllabus: "Xem giáo trình",
    memberOnlyBadge: "Chỉ Member & Mentor",
    lessonCount: (n) => `${n} bài`,
  },
  course: {
    breadcrumbAria: "Vị trí",
    courseInTrack: (index, total) => `Khoá ${index}/${total}`,
    memberOnlyBadge: "Chỉ Member & Mentor",
    lockedBannerTitle: "Khoá học dành riêng cho Member và Mentor DSUC",
    lockedBannerBody: "Bạn có thể xem trước giáo trình bên dưới. Ứng tuyển trở thành thành viên DSUC để mở khoá toàn bộ bài học, bài test và chứng chỉ.",
    mentorLabel: "Mentor:",
    progressLabel: "Tiến độ",
    viewCertificate: "Xem chứng chỉ",
    reviewCourse: "Ôn lại khoá",
    continueLesson: (num) => `Học tiếp bài ${num}`,
    startLearning: "Bắt đầu học",
    contentHeading: "Nội dung khoá",
    certTitleDisabled: "Chứng chỉ",
    certTitleEarned: "Đã có chứng chỉ",
    certTitlePending: "Chứng chỉ khi hoàn thành",
    certDisabledBody: "Khoá này không cấp chứng chỉ.",
    certEarnedBody: (date) => `Cấp ngày ${date}. Chứng chỉ hiện trên hồ sơ của bạn.`,
    prerequisitesHeading: "Yêu cầu trước",
    prereqDoneSr: "(đã hoàn thành)",
    prereqPendingSr: "(chưa hoàn thành)",
    tagsAria: "Chủ đề",
    loadingAria: "Đang tải khoá học",
    notFoundTitle: "Không tìm thấy khoá học",
    notFoundBody: "Khoá học này không tồn tại hoặc đã bị gỡ.",
    forbiddenTitle: "Không đủ quyền",
    loadErrorTitle: "Không tải được khoá học",
    loadErrorBody: "Kiểm tra kết nối rồi thử lại.",
    backToAcademy: "Về Academy",
    retry: "Thử lại",
  },
  chapters: {
    chapterPrefix: (num, title) => `Chương ${num} · ${title}`,
    lockedDefault: "Chưa mở",
    passedTest: (score, total) => `Đã đạt bài test ${score}/${total}`,
    completed: "Hoàn thành",
    inProgress: "Đang học",
    statusLockedSr: "chưa mở",
    statusCompletedSr: "đã học",
    statusNextSr: "bài tiếp theo",
  },
  lesson: {
    chapterLesson: (ch, num) => `Chương ${ch} · Bài ${num}`,
    minutes: (n) => `${n} phút`,
    pages: (n) => `${n} trang`,
    questions: (n) => `${n} câu`,
    barPosition: (pos, total, title) => `Bài ${pos} / ${total} · ${title}`,
    outlineSr: "Mục lục khoá",
    courseOutline: "Mục lục khoá",
    courseDetails: "Chi tiết khoá",
    completedSr: " (đã học)",
    completedBtn: "Đã học",
    savingBtn: "Đang lưu…",
    markCompleteBtn: "Đánh dấu đã học",
    lessonNavAria: "Điều hướng bài học",
    prevLesson: "Bài trước",
    prevShort: "Trước",
    prevAria: (title) => `Bài trước: ${title}`,
    nextLessonPrefix: (label) => `Bài tiếp: ${label}`,
    nextLessonShort: "Bài tiếp",
    nextAria: (title) => `Bài tiếp: ${title}`,
    lessonNum: (num) => `Bài ${num}`,
    backToCourse: "Về khoá học",
    backToCoursePage: "Về trang khoá",
    backToAcademy: "Về Academy",
    loadingAria: "Đang tải bài học",
    notFoundTitle: "Không tìm thấy bài học",
    invalidPathBody: "Đường dẫn không đúng.",
    notFoundBody: "Bài học này không tồn tại hoặc đã bị gỡ.",
    wrongCourseBody: "Bài học này không thuộc khoá đang mở.",
    lockedTitle: "Bài này chưa mở",
    lockedFallback: "Hoàn thành chương trước để mở bài này.",
    memberOnlyTitle: "Khoá học dành riêng cho Member và Mentor",
    memberOnlyBody: "Bài học này thuộc khoá học dành riêng cho Member và Mentor DSUC. Ứng tuyển trở thành thành viên CLB để mở khoá nội dung.",
    loadErrorTitle: "Không tải được bài học",
    loadErrorBody: "Kiểm tra kết nối rồi thử lại.",
    markError: "Chưa lưu được. Thử lại sau.",
    retry: "Thử lại",
    inThisLesson: "Trong bài này",
    endQuestions: "Câu hỏi cuối bài",
    viewInCodePanelSr: " (xem trong panel code)",
    codeSampleAria: "Code mẫu",
    filesAria: "File",
    copied: "Đã copy",
    copy: "Copy",
    copiedFileSr: (name) => `Đã copy ${name}`,
    fileContentAria: (name) => `Nội dung ${name}`,
    highlightedLines: (range) => `Dòng ${range} được nhắc trong bài`,
    videoUnavailable: "Chưa có video bài học được duyệt.",
    openVideo: "Mở video",
    openVideoAria: (title) => `Mở video ${title} ở tab mới`,
    playVideoAria: (title) => `Phát video: ${title}`,
    videoSummaryTab: "Tóm tắt",
    videoResourcesTab: (count) => `Tài liệu · ${count}`,
    videoTabsAria: "Nội dung kèm video",
    subtitleControlsAria: "Điều khiển phụ đề",
    subtitleBilingual: "VI + EN",
    subtitleOff: "Tắt",
    subtitleDockedYoutube: "DOCKED (YOUTUBE)",
    subtitleOverlayMode: "Overlay",
    subtitleDockedMode: "Docked",
    subtitleModeAria: "Kiểu hiển thị phụ đề",
    subtitleFontSizeAria: "Cỡ chữ phụ đề",
    subtitleLoading: "Đang tải phụ đề…",
    subtitleError: "Không tải được phụ đề.",
    subtitleUnavailable: "Chưa có phụ đề cho ngôn ngữ này.",
    subtitleRetry: "Thử lại",
    subtitleEmptyCue: "Phụ đề sẽ hiện tại đây khi video phát.",
    segmentRangeBadge: (start, end) => `Đoạn bài học ${start} – ${end}`,
    segmentEndedTitle: "Đã hết đoạn video của bài học này",
    segmentReplay: "Xem lại đoạn",
    segmentContinue: "Xem tiếp",
    segmentNextLesson: "Chuyển bài tiếp theo",
    transcriptHeading: "Transcript",
    transcriptToggleShow: "Hiện Transcript",
    transcriptToggleHide: "Ẩn Transcript",
    transcriptScopeAria: "Phạm vi hiển thị transcript",
    transcriptScopeSegment: (count) => `Chỉ đoạn này (${count.toLocaleString("vi-VN")} câu)`,
    transcriptScopeAll: (count) => `Toàn bộ video (${count.toLocaleString("vi-VN")} câu)`,
    transcriptSearchPlaceholder: "Tìm trong transcript…",
    transcriptSearchAria: "Tìm kiếm trong transcript",
    transcriptNoMatch: "Không có câu phụ đề nào khớp từ khoá.",
    transcriptOutOfSegmentSr: " (ngoài đoạn bài học)",
    readingMediaHeading: "Video minh hoạ trong bài",
    jumpToMediaSr: " (cuộn tới video minh hoạ)",
    slidesUnavailable: "Chưa có slide bài học được duyệt.",
    downloadPdf: "Tải PDF",
    downloadPdfAria: (title) => `Tải PDF: ${title}`,
    slidePageAlt: (n) => `Trang ${n}`,
    prevPageAria: "Trang trước",
    nextPageAria: "Trang sau",
    pageOf: (cur, total) => `Trang ${cur} / ${total}`,
    exitFullscreenAria: "Thoát toàn màn hình (F)",
    fullscreenAria: "Toàn màn hình (F)",
    exitFullscreen: "Thoát",
    fullscreen: "Toàn màn hình",
    slidesListAria: "Các trang",
    slideThumbAria: (n, alt) => `Trang ${n}${alt ? `: ${alt}` : ""}`,
    slideShortcutHint: "Phím ← → để chuyển trang, F để toàn màn hình.",
    questionTypes: { choice: "Trắc nghiệm", multi_choice: "Chọn nhiều đáp án", text: "Điền đáp án", code: "Bài tập code" },
    selectMultipleHint: "Chọn tất cả đáp án đúng rồi bấm Kiểm tra.",
    correctPrefix: "Đúng.",
    wrongPrefix: "Chưa đúng.",
    answerLabel: (ans) => `Đáp án: ${ans}.`,
    correctOptionSr: " (đáp án đúng)",
    wrongOptionSr: " (bạn chọn, chưa đúng)",
    retryQuestion: "Làm lại",
    yourAnswer: "Đáp án của bạn",
    enterAnswer: "Nhập đáp án",
    checkAnswer: "Kiểm tra",
    submitted: "Đã nộp",
    openInPlayground: "Mở trong Playground",
    testCases: (n) => `${n} test case`,
    openPlayground: "Mở Playground",
    openPlaygroundAria: (prompt) => `Mở Playground: ${prompt} (tab mới)`,
    submitAnswerError: "Không gửi được đáp án. Kiểm tra kết nối rồi thử lại.",
    questionsHeading: "Câu hỏi cuối bài",
    correctCount: (right, total) => `${right} / ${total} đúng`,
  },
  test: {
    chapterPrefix: (courseTitle, ch) => `${courseTitle} · Chương ${ch}`,
    statQuestions: "Số câu",
    statMinutes: "Phút",
    statPassScore: "Điểm đạt",
    statAttempts: "Lượt làm",
    attemptLabel: (num) => `Lượt ${num}:`,
    passed: "Đạt",
    failed: "Chưa đạt",
    correctOutOf: (score, total) => `(${score} / ${total} câu đúng)`,
    viewResult: "Xem kết quả",
    notesHeading: "Lưu ý",
    notes: [
      "Đồng hồ chạy ngay khi bấm Bắt đầu, không tạm dừng được.",
      "Hết giờ hệ thống tự nộp những câu đã làm.",
      "Có thể đánh dấu câu để xem lại trước khi nộp.",
      "Rời trang vẫn giữ đáp án, đồng hồ vẫn chạy.",
    ],
    passOutcomeCert: "Đạt → nhận chứng chỉ khoá học.",
    passOutcomeChapter: (nextChapter) => `Đạt → mở chương ${nextChapter}.`,
    exhaustedNotice: (max) => `Đã hết ${max} lượt. Nhờ mentor mở lại.`,
    retryAfter: (clock) => `Làm lại sau ${clock}`,
    resumeAttempt: "Tiếp tục làm bài",
    retryImprove: "Làm lại để cải thiện",
    startAttempt: "Bắt đầu làm bài",
    lockedTitle: "Bài test chưa mở",
    lockedFallback: "Hoàn thành chương trước để mở bài test.",
    memberOnlyTitle: "Bài test dành riêng cho Member và Mentor",
    memberOnlyBody: "Bài test này thuộc khoá học dành riêng cho Member và Mentor DSUC. Ứng tuyển trở thành thành viên CLB để mở khoá.",
    notFoundTitle: "Không tìm thấy bài test",
    notFoundBody: "Bài test này không tồn tại hoặc đã bị gỡ.",
    wrongCourseBody: "Bài test này không thuộc khoá đang mở.",
    loadingAria: "Đang tải bài test",
    loadErrorTitle: "Không tải được bài test",
    loadErrorBody: "Kiểm tra kết nối rồi thử lại.",
    errorNoAttempts: "Đã hết lượt làm. Nhờ mentor mở lại.",
    errorCooldown: "Chưa tới giờ làm lượt tiếp.",
    errorStart: "Không bắt đầu được. Kiểm tra kết nối rồi thử lại.",
    timeoutNotice: "Đã hết giờ. Chỉ đáp án đã lưu trên máy chủ được chấm; đáp án mới chưa lưu sẽ không được tính.",
    saveExpired: "Đã hết giờ · chỉ chấm đáp án đã lưu",
    savePending: "Đáp án mới chưa lưu",
    saveSaving: "Đang lưu…",
    saveError: "Chưa lưu được, đang thử lại",
    saveAuto: "Đáp án tự lưu",
    saveJustNow: "Đáp án tự lưu · vừa xong",
    saveSecondsAgo: (s) => `Đáp án tự lưu · ${s} giây trước`,
    saveMinutesAgo: (m) => `Đáp án tự lưu · ${m} phút trước`,
    legendAnswered: "Đã làm",
    legendCurrent: "Đang xem",
    legendFlagged: "Đánh dấu",
    legendUnanswered: "Chưa làm",
    questionGridAria: (num, state) => `Câu ${num}: ${state}`,
    stateAnswered: "đã làm",
    stateUnanswered: "chưa làm",
    stateFlagged: "đánh dấu",
    stateCurrent: "đang xem",
    submitBtn: "Nộp bài",
    submittingBtn: "Đang nộp…",
    runnerRegionAria: (title) => `Đang làm ${title}`,
    exitAria: "Thoát (đáp án vẫn được giữ, đồng hồ vẫn chạy)",
    exitBtn: "Thoát",
    timerAria: (clock) => `Còn ${clock}`,
    questionOf: (cur, total, kind) => `Câu ${cur} / ${total} · ${kind}`,
    flaggedBtn: "Đã đánh dấu",
    flagBtn: "Đánh dấu",
    questionNavAria: "Chuyển câu",
    prevQuestion: "Câu trước",
    nextQuestion: "Câu tiếp",
    questionShort: (n) => `Câu ${n}`,
    shortcutsHint: (maxKey) => `Phím 1–${maxKey} chọn đáp án · F đánh dấu`,
    shortcutsMultiHint: (maxKey) => `Phím 1–${maxKey} bật/tắt đáp án · F đánh dấu`,
    selectMultipleHint: "Chọn tất cả đáp án đúng.",
    progressAsideAria: "Tiến độ bài test",
    progressHeading: "Tiến độ",
    answeredCount: (answered, total) => `${answered} / ${total} đã làm`,
    remainingSummary: (unanswered, flagged) => `Còn ${unanswered} câu chưa làm · ${flagged} câu đánh dấu`,
    questionListBtnAria: (answered, total) => `Danh sách câu: ${answered} / ${total} đã làm`,
    questionListTitle: "Danh sách câu",
    underFiveMinWarning: "Còn dưới 5 phút. Hết giờ sẽ tự nộp.",
    confirmSubmitTitle: "Nộp bài test?",
    confirmSubmitBody: (attemptNum, max) => `Sau khi nộp không sửa được đáp án. Lượt này tính là lượt ${attemptNum} / ${max}.`,
    timeRemaining: "Thời gian còn",
    questionCountList: (count, list) => `${count} câu · ${list}`,
    reviewAgain: "Xem lại",
    saveBeforeSubmitError: "Chưa lưu được đáp án mới. Bài chưa được nộp. Thử lại để lưu và nộp.",
    submitResultLostTimeout: (notice) => `${notice} Chưa tải được kết quả. Bấm Thử lại.`,
    submitResultLost: "Chưa nhận được kết quả. Kiểm tra kết nối rồi thử lại.",
    scoreProgressAria: "Điểm",
    passedSummary: (score, total, passPct, duration) =>
      `${score} / ${total} câu đúng · Điểm đạt ${passPct}% · Làm trong ${duration}`,
    failedSummary: (score, total, passPct, attemptNum, max) =>
      `${score} / ${total} câu đúng · Cần ${passPct}% để đạt · Lượt ${attemptNum} / ${max}`,
    autoSubmittedNotice: "Hết giờ, hệ thống đã tự nộp.",
    unlockedChapter: (num) => `Đã mở khoá chương ${num}`,
    lessonCount: (n) => `${n} bài`,
    continueBtn: "Học tiếp",
    certInfoTitle: "Thông tin chứng chỉ",
    certInfoBody: "Xem trang khoá để kiểm tra điều kiện và trạng thái chứng chỉ.",
    reviewLessonsHeading: "Nên ôn lại",
    wrongOfTotal: (wrong, total) => `${wrong} / ${total} câu sai`,
    attemptsLeftNotice: (left, cooldownInfo) => `Còn ${left} lượt làm lại.${cooldownInfo} Hết lượt cần mentor mở lại.`,
    cooldownAt: (minutes, time) => ` Lượt tiếp mở sau ${minutes} phút (${time}).`,
    noAttemptsLeftNotice: "Đã hết lượt làm. Nhờ mentor mở lại để làm tiếp.",
    reviewAnswersHeading: "Xem lại đáp án",
    showAll: "Hiện tất cả",
    onlyWrong: "Chỉ câu sai",
    noWrongAnswers: "Không có câu sai.",
    questionPrefix: (n) => `Câu ${n} · `,
    correctSr: " (đúng)",
    wrongSr: " (sai)",
    yourChoiceLabel: (answer, correct) => `Bạn chọn: ${answer} · Đáp án: ${correct}`,
    blankAnswer: "bỏ trống",
    studyChapter: (num) => `Học chương ${num}`,
    reviewChapter: (num) => `Ôn lại chương ${num}`,
    retryTest: "Làm lại",
  },
  playground: {
    noExerciseTitle: "Chưa chọn bài tập",
    noExerciseBody: "Mở Playground từ câu hỏi “bài code” ở cuối bài học.",
    notFoundTitle: "Không tìm thấy bài tập",
    notFoundBody: "Bài tập này không tồn tại hoặc đã bị gỡ.",
    lockedTitle: "Bài tập chưa mở",
    lockedFallback: "Hoàn thành các bài trước để mở bài tập này.",
    memberOnlyTitle: "Bài tập dành riêng cho Member và Mentor",
    memberOnlyBody: "Bài tập này thuộc khoá học dành riêng cho Member và Mentor DSUC. Ứng tuyển trở thành thành viên CLB để mở khoá.",
    loadErrorTitle: "Không tải được bài tập",
    invalidDataBody: "Dữ liệu bài tập không hợp lệ.",
    notReadyTitle: "Playground chưa sẵn sàng",
    notReadyBody: "Bài tập chưa được mở để chạy và chấm. Bạn có thể tiếp tục học trong Academy.",
    loadingAria: "Đang tải Playground",
    devnetTitle: "Mọi giao dịch của Playground chỉ gửi tới devnet",
    filesLabel: "File",
    modifiedAria: "đã sửa",
    restoreTemplates: "Khôi phục file mẫu",
    openFilesAria: "File đang mở",
    closeFileAria: (name) => `Đóng ${name}`,
    readonlyBanner: "Chương trình đã deploy sẵn trên devnet · Program Id",
    readonlyTag: "Chỉ đọc",
    terminalLogAria: "Kết quả terminal",
    terminalCmdSr: "Lệnh terminal",
    terminalRunning: "đang chạy…",
    testStates: { idle: "chưa chạy", running: "đang chạy", passed: "đạt", failed: "chưa đạt" },
    noTestsYet: "Chưa chạy test. Bấm Test hoặc gõ npm test.",
    customTestsHeading: "Test tự viết (không tính điểm)",
    noTxsYet: "Chưa có giao dịch. Chạy client hoặc test để gửi giao dịch lên devnet.",
    simulated: "giả lập",
    explorerDevnetSr: "(Explorer devnet, tab mới)",
    notSent: "không gửi",
    progressLabel: "Tiến độ",
    testProgressAria: "Tiến độ test",
    testProgressValueText: (passed, total) => `${passed} trên ${total} test đạt`,
    hintOf: (i, total) => `Gợi ý ${i} / ${total}`,
    showHints: (total) => `Xem gợi ý (${total})`,
    showNextHint: "Xem gợi ý tiếp",
    walletTitle: "Ví playground",
    walletNote: "Ví riêng cho devnet, không phải ví thật của bạn. SOL devnet không có giá trị.",
    copyWalletAria: "Copy địa chỉ ví playground",
    creatingWallet: "Đang tạo ví…",
    emptyWalletWarn: "Ví chưa có SOL: airdrop 1 SOL để trả phí giao dịch.",
    airdropBtn: "Airdrop 1 SOL",
    newWalletBtn: "Tạo ví mới",
    submittedStatus: (passed, total) => `Đã nộp · ${passed}/${total} test`,
    submittedNote: (time) => `${time}. Bạn vẫn có thể sửa và nộp lại.`,
    backToLesson: "Về bài học",
    resubmitBtn: "Nộp lại",
    submittingBtn: "Đang nộp…",
    staleTestBtn: "Code đã đổi, chạy lại test",
    submitNeedTests: (total) => `Nộp bài (cần ${total}/${total} test)`,
    submitBtn: "Nộp bài",
    cancelBtn: "Huỷ",
    resetTitle: "Khôi phục file mẫu?",
    resetBody: "Mọi thay đổi trong client/ và tests/ sẽ mất, các file trở về như lúc đầu.",
    resetAction: "Khôi phục",
    newWalletTitle: "Tạo ví playground mới?",
    newWalletBody: "Ví hiện tại và SOL devnet trong đó sẽ bị bỏ. Ví mới chưa có SOL, cần airdrop lại.",
    walletChipTitle: (addr) => `Ví playground (devnet, không phải ví thật của bạn)${addr ? `: ${addr}` : ""}`,
    walletChipSr: "Ví playground (devnet, không phải ví thật của bạn):",
    runningTest: "Đang test",
    runningClient: "Đang chạy",
    stopBtn: "Dừng",
    runBtn: "Chạy",
    testBtn: "Test",
    chapterCrumb: (ch, title) => `Chương ${ch} · ${title}`,
    airdropAria: "Airdrop 1 SOL devnet cho ví playground",
    editorAria: "Trình soạn thảo",
    bottomPanelAria: "Panel dưới",
    txTab: (count) => `Giao dịch (${count})`,
    clearTerminalAria: "Xoá terminal",
    exerciseAsideAria: "Bài tập",
    exerciseEyebrow: (ch) => `Bài tập${ch ? ` · Chương ${ch}` : ""}`,
    previewNoSubmit: "Xem trước: không nộp bài được.",
    mobileBanner: "Playground dùng tốt nhất trên máy tính. Trên điện thoại chỉ sửa nhanh và chạy test.",
    tabBrief: "Đề bài",
    tabCode: "Code",
    tabResult: "Kết quả",
    readonlySuffix: " (chỉ đọc)",
    mobileReadonlyBanner: (name) => `Chương trình đã deploy sẵn trên devnet · Chỉ đọc · ${name}`,
    lastTestRun: "Kết quả test lần chạy cuối",
    desktopOnlyNote: "Terminal, Chạy client và Giao dịch chỉ có trên máy tính.",
    lessonBtn: "Bài học",
    runTestsBtn: "Chạy test",
  },
};

const EN: AcademyCopy = {
  page: {
    eyebrow: "Academy",
    title: "Learn to ship",
    description: "Self-paced learning tracks with mentors. Pass each chapter test to earn a verified certificate on your profile.",
  },
  catalog: {
    tracksHeading: "Tracks",
    loadingTracksAria: "Loading tracks",
    tracksErrorTitle: "Could not load tracks",
    coursesHeading: "All courses",
    filterGroupAria: "Filter courses",
    all: "All",
    allStatuses: "All statuses",
    allTracks: "All tracks",
    statusFilterAria: "Filter by status",
    trackFilterAria: "Filter by track",
    clearFilters: "Clear",
    inProgress: "In progress",
    completed: "Completed",
    courseCountSr: (n) => (n === 1 ? "1 course" : `${n} courses`),
    loadingCoursesAria: "Loading courses",
    forbiddenTitle: "Access denied",
    coursesErrorTitle: "Could not load courses",
    emptyTitle: "No courses yet",
    emptyBody: "Courses will appear here once published.",
    noMatchTitle: "No courses match this filter",
    noMatchCompleted: "You haven't completed any courses here yet.",
    noMatchInProgress: "You have no courses in progress here.",
    noMatchGeneric: "Try clearing some filters.",
    viewAll: "View all",
    retry: "Retry",
    trackCourseCount: (n) => (n === 1 ? "1 course" : `${n} courses`),
    progressLabel: "Progress",
    viewTrack: "View track",
  },
  track: {
    backToAcademy: "Back to Academy",
    loadingAria: "Loading track",
    notFoundTitle: "Track not found",
    notFoundBody: "This track does not exist or has been removed.",
    loadErrorTitle: "Could not load track",
    loadErrorBody: "Check your connection and try again.",
    coursesHeading: "Courses in this track",
    filterGroupAria: "Filter courses in track",
    all: "All",
    inProgress: "In progress",
    completed: "Completed",
    courseCountSr: (n) => (n === 1 ? "1 course" : `${n} courses`),
    emptyTitle: "No courses in this track yet",
    emptyBody: "Courses will appear here once published.",
    noMatchTitle: "No courses match this filter",
    noMatchCompleted: "You haven't completed any courses in this track yet.",
    noMatchInProgress: "You have no courses in progress in this track.",
    viewAll: "View all",
    retry: "Retry",
    progressLabel: "Track progress",
    courseCount: (n) => (n === 1 ? "1 course" : `${n} courses`),
  },
  card: {
    notStarted: "Start learning",
    inProgress: "Continue",
    completed: "View certificate",
    viewSyllabus: "View syllabus",
    memberOnlyBadge: "Member & Mentor only",
    lessonCount: (n) => (n === 1 ? "1 lesson" : `${n} lessons`),
  },
  course: {
    breadcrumbAria: "Breadcrumb",
    courseInTrack: (index, total) => `Course ${index}/${total}`,
    memberOnlyBadge: "Member & Mentor only",
    lockedBannerTitle: "Exclusive to DSUC Members & Mentors",
    lockedBannerBody: "You can preview the syllabus below. Apply to become a DSUC member to unlock all lessons, tests, and certificates.",
    mentorLabel: "Mentor:",
    progressLabel: "Progress",
    viewCertificate: "View certificate",
    reviewCourse: "Review course",
    continueLesson: (num) => `Continue lesson ${num}`,
    startLearning: "Start learning",
    contentHeading: "Course syllabus",
    certTitleDisabled: "Certificate",
    certTitleEarned: "Certificate earned",
    certTitlePending: "Certificate upon completion",
    certDisabledBody: "This course does not issue a certificate.",
    certEarnedBody: (date) => `Issued on ${date}. This certificate appears on your profile.`,
    prerequisitesHeading: "Prerequisites",
    prereqDoneSr: "(completed)",
    prereqPendingSr: "(not completed)",
    tagsAria: "Topics",
    loadingAria: "Loading course",
    notFoundTitle: "Course not found",
    notFoundBody: "This course does not exist or has been removed.",
    forbiddenTitle: "Access denied",
    loadErrorTitle: "Could not load course",
    loadErrorBody: "Check your connection and try again.",
    backToAcademy: "Back to Academy",
    retry: "Retry",
  },
  chapters: {
    chapterPrefix: (num, title) => `Chapter ${num} · ${title}`,
    lockedDefault: "Locked",
    passedTest: (score, total) => `Passed test ${score}/${total}`,
    completed: "Completed",
    inProgress: "In progress",
    statusLockedSr: "locked",
    statusCompletedSr: "completed",
    statusNextSr: "next lesson",
  },
  lesson: {
    chapterLesson: (ch, num) => `Chapter ${ch} · Lesson ${num}`,
    minutes: (n) => `${n} min`,
    pages: (n) => `${n} slides`,
    questions: (n) => `${n} questions`,
    barPosition: (pos, total, title) => `Lesson ${pos} / ${total} · ${title}`,
    outlineSr: "Course outline",
    courseOutline: "Course outline",
    courseDetails: "Course details",
    completedSr: " (completed)",
    completedBtn: "Completed",
    savingBtn: "Saving…",
    markCompleteBtn: "Mark complete",
    lessonNavAria: "Lesson navigation",
    prevLesson: "Previous",
    prevShort: "Prev",
    prevAria: (title) => `Previous lesson: ${title}`,
    nextLessonPrefix: (label) => `Next: ${label}`,
    nextLessonShort: "Next",
    nextAria: (title) => `Next lesson: ${title}`,
    lessonNum: (num) => `Lesson ${num}`,
    backToCourse: "Back to course",
    backToCoursePage: "Back to course",
    backToAcademy: "Back to Academy",
    loadingAria: "Loading lesson",
    notFoundTitle: "Lesson not found",
    invalidPathBody: "Invalid path.",
    notFoundBody: "This lesson does not exist or has been removed.",
    wrongCourseBody: "This lesson does not belong to the active course.",
    lockedTitle: "Lesson locked",
    lockedFallback: "Complete the previous chapter to unlock this lesson.",
    memberOnlyTitle: "Member & Mentor only course",
    memberOnlyBody: "This lesson belongs to a course exclusive to DSUC Members & Mentors. Apply to join the club to unlock access.",
    loadErrorTitle: "Could not load lesson",
    loadErrorBody: "Check your connection and try again.",
    markError: "Could not save progress. Please try again later.",
    retry: "Retry",
    inThisLesson: "On this page",
    endQuestions: "Check your understanding",
    viewInCodePanelSr: " (view in code panel)",
    codeSampleAria: "Sample code",
    filesAria: "Files",
    copied: "Copied",
    copy: "Copy",
    copiedFileSr: (name) => `Copied ${name}`,
    fileContentAria: (name) => `Contents of ${name}`,
    highlightedLines: (range) => `Lines ${range} referenced in lesson`,
    videoUnavailable: "No approved lesson video yet.",
    openVideo: "Open video",
    openVideoAria: (title) => `Open video ${title} in a new tab`,
    playVideoAria: (title) => `Play video: ${title}`,
    videoSummaryTab: "Summary",
    videoResourcesTab: (count) => `Resources · ${count}`,
    videoTabsAria: "Video companion content",
    subtitleControlsAria: "Subtitle controls",
    subtitleBilingual: "VI + EN",
    subtitleOff: "Off",
    subtitleDockedYoutube: "DOCKED (YOUTUBE)",
    subtitleOverlayMode: "Overlay",
    subtitleDockedMode: "Docked",
    subtitleModeAria: "Subtitle display mode",
    subtitleFontSizeAria: "Subtitle font size",
    subtitleLoading: "Loading subtitles…",
    subtitleError: "Could not load subtitles.",
    subtitleUnavailable: "No subtitle track available.",
    subtitleRetry: "Retry",
    subtitleEmptyCue: "Subtitles will appear here while playing.",
    segmentRangeBadge: (start, end) => `Lesson segment ${start} – ${end}`,
    segmentEndedTitle: "Reached the end of this lesson segment",
    segmentReplay: "Replay segment",
    segmentContinue: "Continue watching",
    segmentNextLesson: "Next lesson",
    transcriptHeading: "Transcript",
    transcriptToggleShow: "Show transcript",
    transcriptToggleHide: "Hide transcript",
    transcriptScopeAria: "Transcript scope",
    transcriptScopeSegment: (count) => `This segment (${count.toLocaleString("en-US")})`,
    transcriptScopeAll: (count) => `Full video (${count.toLocaleString("en-US")})`,
    transcriptSearchPlaceholder: "Search transcript…",
    transcriptSearchAria: "Search transcript",
    transcriptNoMatch: "No subtitle cues match your search.",
    transcriptOutOfSegmentSr: " (outside lesson segment)",
    readingMediaHeading: "Embedded videos",
    jumpToMediaSr: " (scroll to embedded video)",
    slidesUnavailable: "No approved lesson slides yet.",
    downloadPdf: "Download PDF",
    downloadPdfAria: (title) => `Download PDF: ${title}`,
    slidePageAlt: (n) => `Slide ${n}`,
    prevPageAria: "Previous slide",
    nextPageAria: "Next slide",
    pageOf: (cur, total) => `Slide ${cur} / ${total}`,
    exitFullscreenAria: "Exit fullscreen (F)",
    fullscreenAria: "Fullscreen (F)",
    exitFullscreen: "Exit",
    fullscreen: "Fullscreen",
    slidesListAria: "Slides",
    slideThumbAria: (n, alt) => `Slide ${n}${alt ? `: ${alt}` : ""}`,
    slideShortcutHint: "Use ← → keys to navigate slides, F for fullscreen.",
    questionTypes: { choice: "Multiple choice", multi_choice: "Multiple select", text: "Fill in the blank", code: "Code exercise" },
    selectMultipleHint: "Select all correct answers, then click Check.",
    correctPrefix: "Correct.",
    wrongPrefix: "Incorrect.",
    answerLabel: (ans) => `Answer: ${ans}.`,
    correctOptionSr: " (correct answer)",
    wrongOptionSr: " (your choice, incorrect)",
    retryQuestion: "Try again",
    yourAnswer: "Your answer",
    enterAnswer: "Enter answer",
    checkAnswer: "Check",
    submitted: "Submitted",
    openInPlayground: "Open in Playground",
    testCases: (n) => `${n} test cases`,
    openPlayground: "Open Playground",
    openPlaygroundAria: (prompt) => `Open Playground: ${prompt} (new tab)`,
    submitAnswerError: "Could not submit answer. Check your connection and try again.",
    questionsHeading: "Check your understanding",
    correctCount: (right, total) => `${right} / ${total} correct`,
  },
  test: {
    chapterPrefix: (courseTitle, ch) => `${courseTitle} · Chapter ${ch}`,
    statQuestions: "Questions",
    statMinutes: "Minutes",
    statPassScore: "Pass score",
    statAttempts: "Attempt",
    attemptLabel: (num) => `Attempt ${num}:`,
    passed: "Passed",
    failed: "Not passed",
    correctOutOf: (score, total) => `(${score} / ${total} correct)`,
    viewResult: "View result",
    notesHeading: "Before you start",
    notes: [
      "The timer starts as soon as you click Start and cannot be paused.",
      "When time runs out, your saved answers are submitted automatically.",
      "You can flag questions to review before submitting.",
      "Leaving the page keeps your saved answers, and the timer keeps running.",
    ],
    passOutcomeCert: "Pass → earn your course certificate.",
    passOutcomeChapter: (nextChapter) => `Pass → unlock Chapter ${nextChapter}.`,
    exhaustedNotice: (max) => `All ${max} attempts used. Ask a mentor to reset your attempts.`,
    retryAfter: (clock) => `Retry in ${clock}`,
    resumeAttempt: "Resume test",
    retryImprove: "Retake to improve score",
    startAttempt: "Start test",
    lockedTitle: "Test locked",
    lockedFallback: "Complete the previous chapter to unlock this test.",
    memberOnlyTitle: "Member & Mentor only test",
    memberOnlyBody: "This test belongs to a course exclusive to DSUC Members & Mentors. Apply to join the club to unlock access.",
    notFoundTitle: "Test not found",
    notFoundBody: "This test does not exist or has been removed.",
    wrongCourseBody: "This test does not belong to the active course.",
    loadingAria: "Loading test",
    loadErrorTitle: "Could not load test",
    loadErrorBody: "Check your connection and try again.",
    errorNoAttempts: "No attempts remaining. Ask a mentor to reopen it.",
    errorCooldown: "Please wait for the cooldown before your next attempt.",
    errorStart: "Could not start the test. Check your connection and try again.",
    timeoutNotice: "Time is up. Only answers saved on the server will be graded; unsaved changes will not count.",
    saveExpired: "Time's up · grading saved answers only",
    savePending: "Unsaved changes",
    saveSaving: "Saving…",
    saveError: "Save failed, retrying",
    saveAuto: "Auto-save enabled",
    saveJustNow: "Auto-saved · just now",
    saveSecondsAgo: (s) => `Auto-saved · ${s}s ago`,
    saveMinutesAgo: (m) => `Auto-saved · ${m}m ago`,
    legendAnswered: "Answered",
    legendCurrent: "Current",
    legendFlagged: "Flagged",
    legendUnanswered: "Unanswered",
    questionGridAria: (num, state) => `Question ${num}: ${state}`,
    stateAnswered: "answered",
    stateUnanswered: "unanswered",
    stateFlagged: "flagged",
    stateCurrent: "current",
    submitBtn: "Submit test",
    submittingBtn: "Submitting…",
    runnerRegionAria: (title) => `Taking ${title}`,
    exitAria: "Exit (answers stay saved, timer keeps running)",
    exitBtn: "Exit",
    timerAria: (clock) => `${clock} remaining`,
    questionOf: (cur, total, kind) => `Question ${cur} / ${total} · ${kind}`,
    flaggedBtn: "Flagged",
    flagBtn: "Flag",
    questionNavAria: "Question navigation",
    prevQuestion: "Previous",
    nextQuestion: "Next",
    questionShort: (n) => `Q${n}`,
    shortcutsHint: (maxKey) => `Keys 1–${maxKey} to pick an option · F to flag`,
    shortcutsMultiHint: (maxKey) => `Keys 1–${maxKey} to toggle options · F to flag`,
    selectMultipleHint: "Select all correct answers.",
    progressAsideAria: "Test progress",
    progressHeading: "Progress",
    answeredCount: (answered, total) => `${answered} / ${total} answered`,
    remainingSummary: (unanswered, flagged) => `${unanswered} unanswered · ${flagged} flagged`,
    questionListBtnAria: (answered, total) => `Question list: ${answered} / ${total} answered`,
    questionListTitle: "Questions",
    underFiveMinWarning: "Less than 5 minutes left. Auto-submits when time expires.",
    confirmSubmitTitle: "Submit test?",
    confirmSubmitBody: (attemptNum, max) => `You cannot edit answers after submitting. This counts as attempt ${attemptNum} / ${max}.`,
    timeRemaining: "Time left",
    questionCountList: (count, list) => `${count} · ${list}`,
    reviewAgain: "Keep reviewing",
    saveBeforeSubmitError: "Could not save latest answers. Test was not submitted. Retry to save and submit.",
    submitResultLostTimeout: (notice) => `${notice} Could not load result. Click Retry.`,
    submitResultLost: "Could not receive result. Check your connection and try again.",
    scoreProgressAria: "Score",
    passedSummary: (score, total, passPct, duration) =>
      `${score} / ${total} correct · Pass mark ${passPct}% · Finished in ${duration}`,
    failedSummary: (score, total, passPct, attemptNum, max) =>
      `${score} / ${total} correct · Need ${passPct}% to pass · Attempt ${attemptNum} / ${max}`,
    autoSubmittedNotice: "Time expired; test was submitted automatically.",
    unlockedChapter: (num) => `Unlocked Chapter ${num}`,
    lessonCount: (n) => (n === 1 ? "1 lesson" : `${n} lessons`),
    continueBtn: "Continue",
    certInfoTitle: "Certificate status",
    certInfoBody: "Visit the course page to check certificate requirements and status.",
    reviewLessonsHeading: "Recommended review",
    wrongOfTotal: (wrong, total) => `${wrong} / ${total} missed`,
    attemptsLeftNotice: (left, cooldownInfo) => `${left} attempt${left === 1 ? "" : "s"} remaining.${cooldownInfo} Ask a mentor if you run out.`,
    cooldownAt: (minutes, time) => ` Next attempt unlocks in ${minutes} min (${time}).`,
    noAttemptsLeftNotice: "No attempts left. Ask a mentor to reopen the test.",
    reviewAnswersHeading: "Answer review",
    showAll: "Show all",
    onlyWrong: "Missed only",
    noWrongAnswers: "No missed questions.",
    questionPrefix: (n) => `Q${n} · `,
    correctSr: " (correct)",
    wrongSr: " (incorrect)",
    yourChoiceLabel: (answer, correct) => `Your answer: ${answer} · Correct: ${correct}`,
    blankAnswer: "blank",
    studyChapter: (num) => `Start Chapter ${num}`,
    reviewChapter: (num) => `Review Chapter ${num}`,
    retryTest: "Retake test",
  },
  playground: {
    noExerciseTitle: "No exercise selected",
    noExerciseBody: "Open Playground from a code exercise at the end of a lesson.",
    notFoundTitle: "Exercise not found",
    notFoundBody: "This exercise does not exist or has been removed.",
    lockedTitle: "Exercise locked",
    lockedFallback: "Complete previous lessons to unlock this exercise.",
    memberOnlyTitle: "Member & Mentor only exercise",
    memberOnlyBody: "This exercise belongs to a course exclusive to DSUC Members & Mentors. Apply to join the club to unlock access.",
    loadErrorTitle: "Could not load exercise",
    invalidDataBody: "Invalid exercise data.",
    notReadyTitle: "Playground not ready",
    notReadyBody: "This exercise is not open for execution and grading yet. Continue learning in Academy.",
    loadingAria: "Loading Playground",
    devnetTitle: "All Playground transactions are sent to devnet only",
    filesLabel: "Files",
    modifiedAria: "modified",
    restoreTemplates: "Restore starter files",
    openFilesAria: "Open files",
    closeFileAria: (name) => `Close ${name}`,
    readonlyBanner: "Program already deployed on devnet · Program Id",
    readonlyTag: "Read-only",
    terminalLogAria: "Terminal output",
    terminalCmdSr: "Terminal command",
    terminalRunning: "running…",
    testStates: { idle: "not run", running: "running", passed: "passed", failed: "failed" },
    noTestsYet: "No tests run yet. Click Test or run npm test.",
    customTestsHeading: "Custom tests (ungraded)",
    noTxsYet: "No transactions yet. Run client or tests to send devnet transactions.",
    simulated: "simulated",
    explorerDevnetSr: "(Devnet Explorer, new tab)",
    notSent: "not sent",
    progressLabel: "Progress",
    testProgressAria: "Test progress",
    testProgressValueText: (passed, total) => `${passed} of ${total} tests passed`,
    hintOf: (i, total) => `Hint ${i} / ${total}`,
    showHints: (total) => `Show hints (${total})`,
    showNextHint: "Show next hint",
    walletTitle: "Playground wallet",
    walletNote: "Separate devnet wallet, not your real wallet. Devnet SOL has no value.",
    copyWalletAria: "Copy playground wallet address",
    creatingWallet: "Creating wallet…",
    emptyWalletWarn: "Wallet has no SOL: airdrop 1 SOL to pay transaction fees.",
    airdropBtn: "Airdrop 1 SOL",
    newWalletBtn: "New wallet",
    submittedStatus: (passed, total) => `Submitted · ${passed}/${total} tests`,
    submittedNote: (time) => `${time}. You can still edit and resubmit.`,
    backToLesson: "Back to lesson",
    resubmitBtn: "Resubmit",
    submittingBtn: "Submitting…",
    staleTestBtn: "Code changed, re-run tests",
    submitNeedTests: (total) => `Submit (need ${total}/${total} tests)`,
    submitBtn: "Submit",
    cancelBtn: "Cancel",
    resetTitle: "Restore starter files?",
    resetBody: "All edits in client/ and tests/ will be lost and reset to the initial templates.",
    resetAction: "Restore",
    newWalletTitle: "Create a new playground wallet?",
    newWalletBody: "Your current devnet wallet and SOL will be discarded. You will need to airdrop again.",
    walletChipTitle: (addr) => `Playground wallet (devnet, not your real wallet)${addr ? `: ${addr}` : ""}`,
    walletChipSr: "Playground wallet (devnet, not your real wallet):",
    runningTest: "Testing",
    runningClient: "Running",
    stopBtn: "Stop",
    runBtn: "Run",
    testBtn: "Test",
    chapterCrumb: (ch, title) => `Chapter ${ch} · ${title}`,
    airdropAria: "Airdrop 1 devnet SOL to playground wallet",
    editorAria: "Code editor",
    bottomPanelAria: "Bottom panel",
    txTab: (count) => `Transactions (${count})`,
    clearTerminalAria: "Clear terminal",
    exerciseAsideAria: "Exercise",
    exerciseEyebrow: (ch) => `Exercise${ch ? ` · Chapter ${ch}` : ""}`,
    previewNoSubmit: "Preview mode: submission disabled.",
    mobileBanner: "Playground works best on desktop. Mobile is for quick edits and running tests.",
    tabBrief: "Brief",
    tabCode: "Code",
    tabResult: "Results",
    readonlySuffix: " (read-only)",
    mobileReadonlyBanner: (name) => `Deployed on devnet · Read-only · ${name}`,
    lastTestRun: "Last test results",
    desktopOnlyNote: "Terminal, Run client, and Transactions are available on desktop.",
    lessonBtn: "Lesson",
    runTestsBtn: "Run tests",
  },
};

export function getAcademyCopy(locale: Locale): AcademyCopy {
  return locale === "en" ? EN : VI;
}
