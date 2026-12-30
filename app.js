const students = [];

const defaultAvatarBaseIds = [
  "boy",
  "girl",
  "boy",
  "girl",
  "boy",
  "girl",
  "boy",
  "girl",
  "boy",
  "girl",
  "boy",
  "girl",
  "boy",
  "girl",
  "boy",
];

const avatarBases = [
  {
    id: "boy",
    name: "남학생 기본",
    min: 0,
    desc: "남학생 기본 아바타",
    asset: "base-boy",
  },
  {
    id: "girl",
    name: "여학생 기본",
    min: 0,
    desc: "여학생 기본 아바타",
    asset: "base-girl",
  },
];

const avatarClothing = [
  { id: "basic", name: "기본", min: 0, desc: "처음부터 선택 가능", asset: null },
  { id: "summer-shirt", name: "하복셔츠", min: 50, desc: "50P부터 해제", asset: "summer-shirt" },
  { id: "summer-pe", name: "하복체육복", min: 80, desc: "80P부터 해제", asset: "summer-pe" },
  { id: "summer-daily", name: "하복생활복", min: 110, desc: "110P부터 해제", asset: "summer-daily" },
  { id: "spring-fall", name: "춘추복", min: 140, desc: "140P부터 해제", asset: "spring-fall" },
  { id: "cardigan", name: "가디건", min: 170, desc: "170P부터 해제", asset: "cardigan" },
  { id: "winter", name: "동복", min: 200, desc: "200P부터 해제", asset: "winter" },
  { id: "winter-pe", name: "동복체육복", min: 230, desc: "230P부터 해제", asset: "winter-pe" },
  { id: "class-tee", name: "반티", min: 260, desc: "260P부터 해제", asset: "class-tee" },
];

const avatarBackgrounds = [
  { id: "basic-bg", name: "기본 배경", min: 0, desc: "처음부터 선택 가능", asset: null },
  { id: "classroom", name: "교실 배경", min: 40, desc: "40P부터 해제", asset: "classroom" },
  { id: "school-summer", name: "여름학교 배경", min: 70, desc: "70P부터 해제", asset: "school_summer" },
  { id: "library", name: "도서관 배경", min: 100, desc: "100P부터 해제", asset: "library" },
  { id: "school-fall", name: "가을학교 배경", min: 130, desc: "130P부터 해제", asset: "school_fall" },
  { id: "night", name: "별밤 배경", min: 160, desc: "160P부터 해제", asset: "night" },
  { id: "school-winter", name: "겨울학교 배경", min: 190, desc: "190P부터 해제", asset: "school_winter" },
  { id: "school-spring", name: "봄학교 배경", min: 220, desc: "220P부터 해제", asset: "school_spring" },
];

const defaultAvatarBases = avatarBases.map((item) => ({ ...item }));
const defaultAvatarClothing = avatarClothing.map((item) => ({ ...item }));
const defaultAvatarBackgrounds = avatarBackgrounds.map((item) => ({ ...item }));

const imageAssetVersion = "21";
const avatarStorageKey = "classroomHqAvatarChoices";
const profileStorageKey = "classroomHqStudentProfiles";
const sessionStorageKey = "classroomHqSavedSession";
const sessionPayloadStorageKey = "classroomHqCachedSessionPayloads";
const shopCartStoragePrefix = "classroomHqShopCart:";
const API_URL = "https://script.google.com/macros/s/AKfycbw0S2YHTyVvmOqAvij_KNZ_XjcqMiXuJ7pA_r5aTfGZYH6HxLk_D52qADRCJwSKMfs/exec";
const studentListLoadingText = "\uBA85\uB2E8\uC744 \uBD88\uB7EC\uC624\uB294 \uC911...";
const studentListErrorText = "\uBA85\uB2E8\uC744 \uBD88\uB7EC\uC624\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4";
const savedAvatarChoices = loadAvatarChoices();
const savedStudentProfiles = loadStudentProfiles();

students.forEach((student, index) => {
  const saved = savedAvatarChoices[index];
  const savedProfile = savedStudentProfiles[index];
  student.title = savedProfile?.title || student.title;
  student.avatar = {
    base: normalizeBase(saved?.base, index),
    clothing: normalizeClothing(saved?.clothing || migrateClothing(saved?.upgrade)),
    background: normalizeBackground(saved?.background),
  };
});

let state = {
  role: "student",
  activeStudent: 0,
  activeTab: "home",
  noticeFilter: "all",
  apiToken: "",
  apiStudentId: "",
  apiReady: false,
  studentListStatus: "loading",
  notices: [],
  history: [],
  pointLogs: [],
  surveyResponses: [],
  polls: [],
  classGoal: null,
  classGoalHistory: [],
  detailStudentId: "",
  gallery: null,
  galleryStatus: "idle",
  galleryError: "",
  galleryActiveAlbumId: "",
  galleryActivePhotoId: "",
  isAppLocked: false,
  pushConfig: {
    enabled: false,
    appId: "",
    externalId: "",
  },
  pushError: "",
  shopAccess: {
    visible: false,
    open: false,
    title: "POINT MARKET",
    testMode: false,
  },
  shop: {
    status: "idle",
    error: "",
    wallet: null,
    products: [],
    orders: [],
    category: "all",
    search: "",
    sort: "recommended",
    cart: [],
    activeProductId: "",
    detailQuantity: 1,
    checkoutId: "",
  },
};

const app = document.querySelector("#app");
const loginPanel = document.querySelector(".login-panel");
const toast = document.querySelector("#toast");
const networkLock = document.querySelector("#networkLock");
let isOfflineLocked = false;
let oneSignalClient = null;
let oneSignalInitPromise = null;
let pushIdentityExternalId = "";
let pushIdentityOperation = Promise.resolve();

const labels = {
  school: "학교",
  class: "우리반",
  private: "개인",
};

function migrateClothing(oldUpgrade) {
  return oldUpgrade === "jacket" ? "spring-fall" : "basic";
}

function normalizeBase(baseId, index) {
  if (avatarBases.some((item) => item.id === baseId)) return baseId;
  return defaultAvatarBaseIds[index] || "boy";
}

function normalizeClothing(clothingId) {
  const migration = {
    coral: "summer-shirt",
    navy: "spring-fall",
    gold: "cardigan",
  };
  const nextId = migration[clothingId] || clothingId || "basic";
  return avatarClothing.some((item) => item.id === nextId) ? nextId : "basic";
}

function normalizeBackground(backgroundId) {
  const nextId = backgroundId || "basic-bg";
  return avatarBackgrounds.some((item) => item.id === nextId) ? nextId : "basic-bg";
}

function replaceArrayContents(target, items, fallback) {
  const nextItems = items.length ? items : fallback;
  target.splice(0, target.length, ...nextItems.map((item) => ({ ...item })));
}

function clothingAssetByBase(assetKey) {
  if (!assetKey || !assetKey.includes("/")) return null;
  return assetKey.split("/").reduce((acc, asset) => {
    const cleanAsset = asset.trim();
    if (cleanAsset.startsWith("boy-")) acc.boy = cleanAsset;
    if (cleanAsset.startsWith("girl-")) acc.girl = cleanAsset;
    return acc;
  }, {});
}

function avatarItemFromApi(item) {
  const id = item.itemId || item.id || "";
  const category = String(item.category || "").toLowerCase();
  const min = Number(item.unlockPoints ?? item.unlock_points ?? item.min ?? 0);
  const assetKey = String(item.assetKey ?? item.asset_key ?? item.asset ?? "").trim();
  const next = {
    id,
    name: item.name || id || "아이템",
    min,
    desc: min > 0 ? `${min}P부터 해제` : item.description || "처음부터 선택 가능",
    asset: assetKey || null,
  };

  if (category === "clothing") {
    const assetByBase = clothingAssetByBase(assetKey);
    if (assetByBase?.boy || assetByBase?.girl) {
      next.assetByBase = assetByBase;
      next.asset = null;
    }
  }

  return next;
}

function applyAvatarItemsFromApi(items = []) {
  if (!Array.isArray(items) || !items.length) return;

  const groups = {
    base: [],
    clothing: [],
    background: [],
  };

  items.forEach((item) => {
    if (item.active === false) return;
    const id = item.itemId || item.id || "";
    const category = String(item.category || "").toLowerCase();
    if (!id || !groups[category]) return;
    groups[category].push(avatarItemFromApi(item));
  });

  replaceArrayContents(avatarBases, groups.base, defaultAvatarBases);
  replaceArrayContents(avatarClothing, groups.clothing, defaultAvatarClothing);
  replaceArrayContents(avatarBackgrounds, groups.background, defaultAvatarBackgrounds);
}

function loadAvatarChoices() {
  try {
    return JSON.parse(localStorage.getItem(avatarStorageKey) || "{}");
  } catch {
    return {};
  }
}

function saveAvatarChoices() {
  const choices = {};
  students.forEach((student, index) => {
    choices[index] = student.avatar;
  });
  localStorage.setItem(avatarStorageKey, JSON.stringify(choices));
}

function loadStudentProfiles() {
  try {
    return JSON.parse(localStorage.getItem(profileStorageKey) || "{}");
  } catch {
    return {};
  }
}

function saveStudentProfiles() {
  const profiles = {};
  students.forEach((student, index) => {
    profiles[index] = { title: student.title };
  });
  localStorage.setItem(profileStorageKey, JSON.stringify(profiles));
}

function loadSavedSession() {
  try {
    return JSON.parse(localStorage.getItem(sessionStorageKey) || "null");
  } catch {
    return null;
  }
}

function saveSession(role, token, studentId = "") {
  if (!token) return;
  try {
    localStorage.setItem(
      sessionStorageKey,
      JSON.stringify({
        role,
        token,
        studentId,
        savedAt: new Date().toISOString(),
      }),
    );
  } catch {
    showToast("이 기기에서 로그인 유지 정보를 저장하지 못했습니다.");
  }
}

function clearSavedSession() {
  try {
    localStorage.removeItem(sessionStorageKey);
    localStorage.removeItem(sessionPayloadStorageKey);
  } catch {
    // 저장소 접근이 막힌 환경이면 앱 상태만 정리합니다.
  }
}

function sessionPayloadKey(role, studentId = "") {
  return role === "teacher" ? "teacher" : `student:${studentId || "unknown"}`;
}

function loadSessionPayloads() {
  try {
    return JSON.parse(localStorage.getItem(sessionPayloadStorageKey) || "{}");
  } catch {
    return {};
  }
}

function loadSessionPayload(role, studentId = "") {
  const payloads = loadSessionPayloads();
  return payloads[sessionPayloadKey(role, studentId)]?.payload || null;
}

function saveSessionPayload(role, studentId, payload) {
  if (!payload) return;
  try {
    const payloads = loadSessionPayloads();
    payloads[sessionPayloadKey(role, studentId)] = {
      payload,
      savedAt: new Date().toISOString(),
    };
    localStorage.setItem(sessionPayloadStorageKey, JSON.stringify(payloads));
  } catch {
    // 화면 캐시는 속도 보조 기능이라 실패해도 앱 사용은 계속됩니다.
  }
}

function qs(selector) {
  return document.querySelector(selector);
}

function qsa(selector) {
  return Array.from(document.querySelectorAll(selector));
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.remove("is-visible"), 1800);
}

function isStandaloneApp() {
  return window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

function isIosDevice() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isSecurePushOrigin() {
  return location.protocol === "https:" || ["localhost", "127.0.0.1"].includes(location.hostname);
}

function applyPushConfig(config) {
  state.pushConfig = {
    enabled: Boolean(config?.enabled && config?.appId),
    appId: String(config?.appId || ""),
    externalId: String(config?.externalId || ""),
  };
  state.pushError = "";
  renderPushStatus();

  if (state.role === "student" && state.pushConfig.externalId) {
    connectPushIdentity().catch((error) => {
      state.pushError = error?.message || "알림 연결에 실패했습니다.";
      renderPushStatus();
    });
  }
}

function ensureOneSignalReady() {
  if (oneSignalClient) return Promise.resolve(oneSignalClient);
  if (oneSignalInitPromise) return oneSignalInitPromise;
  if (!state.pushConfig.enabled) {
    return Promise.reject(new Error("알림 서비스 설정이 완료되지 않았습니다."));
  }
  if (!isSecurePushOrigin()) {
    return Promise.reject(new Error("알림은 배포된 HTTPS 앱에서만 사용할 수 있습니다."));
  }

  const workerUrl = new URL("./push/onesignal/OneSignalSDKWorker.js", window.location.href);
  const workerScope = new URL("./push/onesignal/", window.location.href);
  window.OneSignalDeferred = window.OneSignalDeferred || [];
  oneSignalInitPromise = new Promise((resolve, reject) => {
    window.OneSignalDeferred.push(async (OneSignal) => {
      try {
        await OneSignal.init({
          appId: state.pushConfig.appId,
          allowLocalhostAsSecureOrigin: true,
          notifyButton: { enable: false },
          serviceWorkerPath: workerUrl.pathname.replace(/^\/+/, ""),
          serviceWorkerParam: { scope: workerScope.pathname },
        });
        oneSignalClient = OneSignal;
        OneSignal.Notifications.addEventListener("permissionChange", renderPushStatus);
        OneSignal.User.PushSubscription.addEventListener("change", renderPushStatus);
        renderPushStatus();
        resolve(OneSignal);
      } catch (error) {
        oneSignalInitPromise = null;
        reject(error);
      }
    });
  });
  return oneSignalInitPromise;
}

async function connectPushIdentity() {
  const targetExternalId = state.pushConfig.externalId;
  if (state.role !== "student" || !targetExternalId) return;
  pushIdentityOperation = pushIdentityOperation.catch(() => {}).then(async () => {
    if (state.role !== "student" || state.pushConfig.externalId !== targetExternalId) return;
    const OneSignal = await ensureOneSignalReady();
    if (pushIdentityExternalId !== targetExternalId) {
      await OneSignal.login(targetExternalId);
      pushIdentityExternalId = targetExternalId;
    }
    renderPushStatus();
  });
  return pushIdentityOperation;
}

async function disconnectPushIdentity() {
  if (!state.pushConfig.enabled && !oneSignalClient && !oneSignalInitPromise) return;
  pushIdentityOperation = pushIdentityOperation.catch(() => {}).then(async () => {
    try {
      const OneSignal = await ensureOneSignalReady();
      await OneSignal.logout();
    } catch {
      // Logging out of the classroom app must continue even if push cleanup fails.
    } finally {
      pushIdentityExternalId = "";
      renderPushStatus();
    }
  });
  return pushIdentityOperation;
}

function pushPermissionState() {
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.permission;
}

function renderPushStatus() {
  const card = qs("#pushCard");
  const title = qs("#pushStatusTitle");
  const text = qs("#pushStatusText");
  const button = qs("#pushEnableButton");
  if (!card || !title || !text || !button) return;

  card.classList.remove("is-enabled", "is-blocked");
  button.disabled = true;
  button.textContent = "알림 받기";

  if (!state.pushConfig.enabled) {
    title.textContent = "알림 기능 준비 전";
    text.textContent = "선생님이 알림 서비스 설정을 마치면 사용할 수 있어요.";
    return;
  }
  if (!isSecurePushOrigin()) {
    title.textContent = "배포된 앱에서 설정";
    text.textContent = "GitHub에 배포된 홈 화면 앱에서 알림을 켜 주세요.";
    return;
  }
  if (isIosDevice() && !isStandaloneApp()) {
    title.textContent = "홈 화면 앱에서 설정";
    text.textContent = "아이폰은 홈 화면에 추가한 앱에서 알림을 켤 수 있어요.";
    return;
  }
  if (state.pushError) {
    title.textContent = "알림 연결 확인 필요";
    text.textContent = state.pushError;
    button.disabled = false;
    return;
  }

  const permission = pushPermissionState();
  if (permission === "denied") {
    card.classList.add("is-blocked");
    title.textContent = "알림이 차단되어 있어요";
    text.textContent = "휴대폰 설정에서 이 앱의 알림을 허용해 주세요.";
    button.textContent = "설정 필요";
    return;
  }
  if (!oneSignalClient || pushIdentityExternalId !== state.pushConfig.externalId) {
    title.textContent = "알림 준비 중";
    text.textContent = "현재 학생 계정과 알림을 연결하고 있어요.";
    return;
  }

  const optedIn = Boolean(oneSignalClient.User.PushSubscription.optedIn);
  if (permission === "granted" && optedIn) {
    card.classList.add("is-enabled");
    title.textContent = "알림을 받고 있어요";
    text.textContent = "공지, 설문, 포인트, 갤러리와 아이템 해금을 알려드려요.";
    button.textContent = "알림 끄기";
    button.disabled = false;
    return;
  }

  title.textContent = "새 소식을 알림으로 받기";
  text.textContent = "버튼을 누른 뒤 휴대폰의 알림 허용을 선택해 주세요.";
  button.disabled = false;
}

async function togglePushNotifications() {
  state.pushError = "";
  const OneSignal = await ensureOneSignalReady();
  await connectPushIdentity();

  if (OneSignal.Notifications.permission && OneSignal.User.PushSubscription.optedIn) {
    await OneSignal.User.PushSubscription.optOut();
    renderPushStatus();
    showToast("알림을 껐습니다.");
    return;
  }

  if (!OneSignal.Notifications.permission) {
    await OneSignal.Notifications.requestPermission();
  }
  if (!OneSignal.Notifications.permission) {
    renderPushStatus();
    showToast("휴대폰에서 알림을 허용해야 받을 수 있습니다.");
    return;
  }
  if (!OneSignal.User.PushSubscription.optedIn) {
    await OneSignal.User.PushSubscription.optIn();
  }
  renderPushStatus();
  showToast("알림 받기가 설정되었습니다.");
}

function setAppBusy(isBusy, message = "처리 중입니다.") {
  state.isAppLocked = isBusy;
  app.classList.toggle("is-busy", isBusy);
  const lock = qs("#appBusyLock");
  const label = qs("#appBusyMessage");
  if (label) label.textContent = message;
  if (lock) lock.setAttribute("aria-hidden", String(!isBusy));
}

async function withAppBusy(task, message = "처리 중입니다.") {
  if (state.isAppLocked) return;
  setAppBusy(true, message);
  try {
    return await task();
  } finally {
    setAppBusy(false);
  }
}

function isSessionError(error) {
  const message = String(error?.message || "");
  return /session|token|expired|forbidden|auth_required|로그인|만료/i.test(message);
}

async function apiRequest(action, payload = {}) {
  if (navigator.onLine === false) {
    syncNetworkLock();
    throw new Error("인터넷 연결이 필요합니다.");
  }

  const response = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action, ...payload }),
  });
  const result = await response.json();
  if (!result.ok) {
    const error = new Error(result.error?.message || "구글 시트 요청에 실패했습니다.");
    error.code = result.error?.code || "SERVER_ERROR";
    throw error;
  }
  return result.data;
}

function apiStudentToLocal(student, fallbackIndex = 0) {
  return {
    studentId: student.studentId,
    number: student.number || fallbackIndex + 1,
    name: student.name || `Student ${fallbackIndex + 1}`,
    password: "",
    points: Number(student.points || 0),
    rank: Number(student.rank || fallbackIndex + 1),
    level: student.level || "Lv.1",
    title: student.title || "",
    avatar: {
      base: normalizeBase(student.avatar?.baseId, fallbackIndex),
      clothing: normalizeClothing(student.avatar?.clothingItemId),
      background: normalizeBackground(student.avatar?.backgroundItemId),
    },
  };
}

function replaceStudentsFromApi(apiStudents = []) {
  if (!apiStudents.length) {
    students.splice(0, students.length);
    state.studentListStatus = "empty";
    renderStudentSelect();
    renderAdminSelects();
    return;
  }

  const mapped = apiStudents
    .map((student, index) => apiStudentToLocal(student, index))
    .sort((a, b) => Number(a.number || 0) - Number(b.number || 0));
  students.splice(0, students.length, ...mapped);
  state.studentListStatus = "ready";
  state.activeStudent = Math.max(0, Math.min(state.activeStudent, students.length - 1));
  renderStudentSelect();
  renderAdminSelects();
}

function studentIndexById(studentId) {
  return students.findIndex((student) => student.studentId === studentId);
}

function noticeFromApi(notice) {
  const targetIndex = notice.targetStudentId ? studentIndexById(notice.targetStudentId) : null;
  return {
    noticeId: notice.noticeId,
    status: notice.isDeleted ? "삭제됨" : notice.isActive === false ? "숨김" : "",
    scope: notice.scope || "class",
    title: notice.title || "",
    body: notice.body || "",
    time: notice.publishAt || "",
    target: targetIndex,
    targetStudentId: notice.targetStudentId || "",
    targetName: notice.targetStudentName || (targetIndex !== null && targetIndex >= 0 ? students[targetIndex]?.name : ""),
    unread: true,
  };
}

function pollFromApi(survey) {
  if (survey.type === "text") {
    const responses = [];
    if (survey.textResponse) {
      responses.push({ student: state.activeStudent, text: survey.textResponse });
    }
    if (Array.isArray(survey.responses)) {
      survey.responses.forEach((response) => {
        const index = studentIndexById(response.studentId);
        responses.push({
          student: index >= 0 ? index : 0,
          text: response.textResponse || "",
        });
      });
    }
    return {
      id: survey.surveyId,
      type: "text",
      question: survey.question || "",
      closes: survey.closesAt || "진행 중",
      status: survey.status || "",
      responseCount: Number(survey.responseCount || responses.length || 0),
      responses: responses.map((response, index) => ({
        ...response,
        studentName: survey.responses?.[index]?.studentName || students[response.student]?.name || "",
        updatedAt: survey.responses?.[index]?.updatedAt || "",
      })),
    };
  }

  const options = (survey.options || []).map((option) => ({
    optionId: option.optionId,
    text: option.optionText || "",
    count: Number(option.count || 0),
  }));
  const selected = options.findIndex((option) => option.optionId === survey.selectedOptionId);
  return {
    id: survey.surveyId,
    type: "choice",
    question: survey.question || "",
    closes: survey.closesAt || "진행 중",
    status: survey.status || "",
    responseCount: Number(survey.responseCount || 0),
    allowEdit: survey.allowEdit !== false,
    options,
    selected: selected >= 0 ? selected : null,
    isSubmitting: false,
  };
}

function formatPointDelta(amount) {
  const value = Number(amount || 0);
  return `${value > 0 ? "+" : ""}${value}P`;
}

function todayDateKey() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function comparePointLogDesc(a, b) {
  const byDate = String(b?.date || "").localeCompare(String(a?.date || ""));
  if (byDate) return byDate;
  return Number(b?.rowNumber || 0) - Number(a?.rowNumber || 0);
}

function pollParticipationCount(poll) {
  if (!poll) return 0;
  if (Number.isFinite(Number(poll.responseCount)) && Number(poll.responseCount) > 0) {
    return Number(poll.responseCount);
  }
  if (poll.type === "text") return poll.responses.length;
  return poll.options.reduce((sum, option) => sum + Number(option.count || 0), 0);
}

function pollParticipationLabel(poll) {
  return `${pollParticipationCount(poll)}${poll?.type === "text" ? "건" : "명"}`;
}

function pointLogFromApi(entry) {
  return {
    rowNumber: Number(entry.rowNumber || 0),
    studentId: entry.studentId || "",
    reason: entry.reason || "",
    amount: Number(entry.pointsDelta || 0),
    date: entry.createdAt || "",
  };
}

function galleryDateTimestamp(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const text = String(value || "").trim();
  if (!text) return 0;
  const parts = text.match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})(?::(\d{2}))?$/);
  const timestamp = parts
    ? new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]), Number(parts[4]), Number(parts[5]), Number(parts[6] || 0)).getTime()
    : Date.parse(text);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function galleryFromApi(gallery) {
  const albums = (gallery?.albums || []).map((album) => {
    const photos = (album.photos || []).map((photo) => ({
      id: photo.photoId || "",
      title: photo.title || "사진",
      fileName: photo.fileName || photo.name || photo.title || "",
      mediaType: galleryMediaTypeFromApi(photo),
      mimeType: photo.mimeType || "",
      thumbnailUrl: photo.thumbnailUrl || "",
      imageUrl: photo.imageUrl || photo.thumbnailUrl || "",
      videoUrl: photo.videoUrl || photo.downloadUrl || "",
      downloadUrl: photo.downloadUrl || "",
      previewUrl: photo.previewUrl || photo.viewUrl || "",
      viewUrl: photo.viewUrl || photo.previewUrl || "",
      createdAt: photo.createdAt || "",
      updatedAt: photo.updatedAt || "",
      updatedTimestamp:
        Number(photo.updatedTimestamp || 0) || galleryDateTimestamp(photo.updatedAt || photo.createdAt),
    }));
    const latestPhotoTimestamp = photos.reduce((latest, photo) => Math.max(latest, photo.updatedTimestamp), 0);
    return {
      id: album.albumId || "",
      title: album.title || "앨범",
      photoCount: Number(album.photoCount || photos.length || 0),
      coverUrl: album.coverUrl || "",
      updatedAt: album.updatedAt || "",
      updatedTimestamp:
        Number(album.updatedTimestamp || 0) || galleryDateTimestamp(album.updatedAt) || latestPhotoTimestamp,
      photos,
    };
  });
  albums.sort((a, b) => b.updatedTimestamp - a.updatedTimestamp || a.title.localeCompare(b.title, "ko"));

  return {
    warning:
      gallery?.warning ||
      "이 갤러리의 사진과 영상은 동명중 1-1 학급 구성원만 보기 위한 자료입니다. 저장, 캡처, 외부 공유를 하지 말아 주세요.",
    rootFolderName: gallery?.rootFolderName || "우리반 갤러리",
    updatedAt: gallery?.updatedAt || "",
    albums,
  };
}

function galleryMediaTypeFromApi(photo) {
  const explicitType = String(photo.mediaType || "").toLowerCase();
  const mimeType = String(photo.mimeType || "").toLowerCase();
  const imageUrl = String(photo.imageUrl || "");
  const fileName = String(photo.fileName || photo.name || photo.title || "").toLowerCase();
  if (mimeType.startsWith("video/")) return "video";
  if (mimeType.startsWith("image/")) return "image";
  if (photo.videoUrl || photo.downloadUrl) return "video";
  if (imageUrl.includes("/file/d/") && imageUrl.includes("/preview")) return "video";
  if (/\.(mp4|mov|m4v|webm|avi|mkv)$/i.test(fileName)) return "video";
  if (explicitType === "image") return "image";
  if (explicitType === "video" && !imageUrl.includes("/thumbnail")) return "video";
  return "image";
}

function isGalleryVideo(photo) {
  return galleryMediaTypeFromApi(photo) === "video";
}

function galleryPreviewUrl(photo) {
  if (photo.previewUrl) return photo.previewUrl;
  if (photo.imageUrl && photo.imageUrl.includes("/preview")) return photo.imageUrl;
  if (photo.id) return `https://drive.google.com/file/d/${encodeURIComponent(photo.id)}/preview`;
  return "";
}

function classGoalFromApi(goal) {
  if (!goal) return null;

  const targetPoints = Number(goal.targetPoints || 0);
  const currentPoints = Number(goal.currentPoints || 0);
  if (!targetPoints && !goal.title) return null;

  return {
    goalId: goal.goalId || "G001",
    title: goal.title || "학급 공동 목표",
    targetPoints,
    currentPoints,
    progress: Number(goal.progress || (targetPoints ? Math.round((currentPoints / targetPoints) * 100) : 0)),
    remainingPoints: Number(goal.remainingPoints || Math.max(targetPoints - currentPoints, 0)),
    rewardName: goal.rewardName || "",
    status: goal.status || "open",
    active: goal.active !== false,
    updatedAt: goal.updatedAt || "",
    createdAt: goal.createdAt || "",
    memo: goal.memo || "",
  };
}

function classGoalHistoryFromApi(goals = []) {
  return goals.map(classGoalFromApi).filter(Boolean);
}

function goalStatusText(goal) {
  if (!goal) return "";
  const status = String(goal.status || "open").toLowerCase();
  if (goal.active && status !== "closed") return "진행 중";
  if (status === "closed") return "보관";
  return status === "open" ? "진행 중" : goal.status;
}

function surveyResponseFromApi(response) {
  return {
    surveyId: response.surveyId || "",
    studentId: response.studentId || "",
    optionId: response.optionId || "",
    textResponse: response.textResponse || "",
    submittedAt: response.submittedAt || "",
    updatedAt: response.updatedAt || "",
  };
}

function emptyShopState(studentId = "", cart = []) {
  return {
    status: "idle",
    error: "",
    studentId,
    wallet: null,
    products: [],
    orders: [],
    category: "all",
    search: "",
    sort: "recommended",
    cart,
    activeProductId: "",
    detailQuantity: 1,
    checkoutId: "",
  };
}

function normalizedShopAccess(access) {
  return {
    visible: access?.visible === true,
    open: access?.visible === true && access?.open === true,
    title: String(access?.title || "POINT MARKET"),
    testMode: access?.testMode === true,
  };
}

function shopCartStorageKey(studentId = state.apiStudentId) {
  return `${shopCartStoragePrefix}${studentId}`;
}

function loadShopCart(studentId) {
  if (!studentId) return [];
  try {
    const cart = JSON.parse(localStorage.getItem(shopCartStorageKey(studentId)) || "[]");
    if (!Array.isArray(cart)) return [];
    return cart
      .map((item) => ({
        productId: String(item?.productId || ""),
        quantity: Math.max(0, Math.floor(Number(item?.quantity || 0))),
      }))
      .filter((item) => item.productId && item.quantity > 0);
  } catch {
    return [];
  }
}

function saveShopCart() {
  if (!state.shop.studentId) return;
  try {
    localStorage.setItem(shopCartStorageKey(state.shop.studentId), JSON.stringify(state.shop.cart));
  } catch {
    // 장바구니 저장 실패가 앱 전체 사용을 막지 않게 합니다.
  }
}

function closeShopOverlays() {
  ["#shopProductOverlay", "#shopCartOverlay", "#shopConfirmOverlay"].forEach((selector) => {
    const overlay = qs(selector);
    if (overlay) overlay.hidden = true;
  });
}

function resetShopState({ keepAccess = false } = {}) {
  closeShopOverlays();
  state.shop = emptyShopState();
  if (!keepAccess) {
    state.shopAccess = normalizedShopAccess(null);
  }
  app.classList.toggle("shop-enabled", state.role === "student" && state.shopAccess.visible);
  if (state.activeTab === "shop" && !state.shopAccess.visible) {
    setTab("home");
  }
  renderShop();
}

function applyShopAccess(access, studentId) {
  const nextAccess = normalizedShopAccess(access);
  const sameStudent = state.shop.studentId === studentId;
  const changedMode = state.shopAccess.testMode !== nextAccess.testMode;
  state.shopAccess = nextAccess;

  if (!nextAccess.visible || state.role !== "student") {
    resetShopState({ keepAccess: true });
  } else if (!sameStudent || changedMode) {
    closeShopOverlays();
    state.shop = emptyShopState(studentId, loadShopCart(studentId));
  }

  app.classList.toggle("shop-enabled", state.role === "student" && nextAccess.visible);
  if (!nextAccess.visible && state.activeTab === "shop") {
    setTab("home");
  }
}

function shopProductFromApi(product) {
  return {
    productId: String(product?.productId || ""),
    category: String(product?.category || "기타"),
    name: String(product?.name || "상품"),
    description: String(product?.description || ""),
    pricePoints: Math.max(0, Math.floor(Number(product?.pricePoints || 0))),
    stockQty: Math.max(0, Math.floor(Number(product?.stockQty || 0))),
    remainingStock: Math.max(0, Math.floor(Number(product?.remainingStock || 0))),
    maxPerStudent: Math.max(0, Math.floor(Number(product?.maxPerStudent || 0))),
    purchasedQty: Math.max(0, Math.floor(Number(product?.purchasedQty || 0))),
    badge: String(product?.badge || ""),
    imageUrl: String(product?.imageUrl || ""),
    sortOrder: Number(product?.sortOrder || 0),
    active: product?.active !== false,
  };
}

function applyShopData(data) {
  const studentId = state.apiStudentId;
  applyShopAccess(data?.access, studentId);
  if (!state.shopAccess.visible) return;

  state.shop.studentId = studentId;
  state.shop.wallet = data?.wallet
    ? {
        budgetPoints: Math.max(0, Math.floor(Number(data.wallet.budgetPoints || 0))),
        spentPoints: Math.max(0, Math.floor(Number(data.wallet.spentPoints || 0))),
        remainingPoints: Math.floor(Number(data.wallet.remainingPoints || 0)),
      }
    : null;
  state.shop.products = Array.isArray(data?.products)
    ? data.products.map(shopProductFromApi).filter((product) => product.productId)
    : [];
  state.shop.orders = Array.isArray(data?.orders) ? data.orders.map((order) => ({
    orderItemId: String(order?.orderItemId || ""),
    orderId: String(order?.orderId || ""),
    productId: String(order?.productId || ""),
    productName: String(order?.productName || "상품"),
    quantity: Math.max(0, Math.floor(Number(order?.quantity || 0))),
    unitPricePoints: Math.max(0, Math.floor(Number(order?.unitPricePoints || 0))),
    totalPoints: Math.max(0, Math.floor(Number(order?.totalPoints || 0))),
    status: String(order?.status || "ordered").toLowerCase(),
    createdAt: String(order?.createdAt || ""),
    fulfilledAt: String(order?.fulfilledAt || ""),
  })) : [];
  state.shop.cart = state.shop.cart.map((item) => {
    const product = state.shop.products.find((entry) => entry.productId === item.productId);
    if (!product) return null;
    return { productId: item.productId, quantity: Math.min(item.quantity, shopProductCapacity(product)) };
  }).filter((item) => item && item.quantity > 0);
  state.shop.status = "ready";
  state.shop.error = "";
  saveShopCart();
  renderShop();
}

async function loadShopData(force = false) {
  if (state.role !== "student" || !state.shopAccess.visible || !state.apiToken) return;
  if (state.shop.status === "loading") return;
  if (state.shop.status === "ready" && !force) {
    renderShop();
    return;
  }

  const requestShop = state.shop;
  const requestToken = state.apiToken;
  const requestStudentId = state.apiStudentId;
  const isCurrentRequest = () => state.shop === requestShop && state.apiToken === requestToken
    && state.apiStudentId === requestStudentId && state.role === "student";
  state.shop.status = "loading";
  state.shop.error = "";
  renderShop();
  try {
    const data = await apiRequest("getShopData", { token: requestToken });
    if (!isCurrentRequest()) return;
    applyShopData(data);
  } catch (error) {
    if (!isCurrentRequest()) return;
    if (["SHOP_NOT_AVAILABLE", "FORBIDDEN"].includes(error.code)) {
      applyShopAccess(null, state.apiStudentId);
      setTab("home");
      renderAll();
      return;
    }
    state.shop.status = "error";
    state.shop.error = shopErrorMessage(error);
    renderShop();
  }
}

function applyStudentPayload(home) {
  if (!home) return;

  const incomingStudentId = home.student?.studentId || state.apiStudentId || "";
  if (state.shop.studentId && state.shop.studentId !== incomingStudentId) {
    resetShopState();
  }

  applyAvatarItemsFromApi(home.avatarItems);
  if (home.pushConfig) {
    applyPushConfig(home.pushConfig);
  }

  if (Array.isArray(home.leaderboard) && home.leaderboard.length) {
    replaceStudentsFromApi(home.leaderboard);
  } else if (home.student) {
    replaceStudentsFromApi([home.student]);
  }

  const activeIndex = studentIndexById(home.student?.studentId || state.apiStudentId);
  if (activeIndex >= 0) {
    state.activeStudent = activeIndex;
    state.apiStudentId = students[activeIndex].studentId || state.apiStudentId;
  }
  applyShopAccess(home.shopAccess, state.apiStudentId || incomingStudentId);

  if (Array.isArray(home.notices)) {
    state.notices = home.notices.map(noticeFromApi);
  }
  if (Array.isArray(home.pointHistory)) {
    state.history = home.pointHistory.map((entry) => ({
      reason: entry.reason || "",
      amount: Number(entry.pointsDelta || 0),
      date: entry.createdAt || "",
    }));
  }
  if (Array.isArray(home.surveys)) {
    state.polls = home.surveys.map(pollFromApi);
  }
  if (Object.prototype.hasOwnProperty.call(home, "classGoal")) {
    state.classGoal = classGoalFromApi(home.classGoal);
  }

  state.apiReady = true;
  if (state.apiToken) {
    saveSessionPayload("student", state.apiStudentId || home.student?.studentId || "", home);
  }
}

function applyTeacherPayload(dashboard) {
  if (!dashboard) return;

  applyShopAccess(null, "");

  applyAvatarItemsFromApi(dashboard.avatarItems);
  if (dashboard.pushConfig) {
    applyPushConfig(dashboard.pushConfig);
    disconnectPushIdentity();
  }

  if (Array.isArray(dashboard.students)) {
    replaceStudentsFromApi(dashboard.students);
  }
  if (Array.isArray(dashboard.notices)) {
    state.notices = dashboard.notices.map(noticeFromApi);
  }
  if (Array.isArray(dashboard.surveys)) {
    state.polls = dashboard.surveys.map(pollFromApi);
  }
  if (Array.isArray(dashboard.surveyResponses)) {
    state.surveyResponses = dashboard.surveyResponses.map(surveyResponseFromApi);
  }
  if (Array.isArray(dashboard.pointLogs)) {
    state.pointLogs = dashboard.pointLogs.map(pointLogFromApi).sort(comparePointLogDesc);
  }
  if (Object.prototype.hasOwnProperty.call(dashboard, "classGoal")) {
    state.classGoal = classGoalFromApi(dashboard.classGoal);
    syncClassGoalFields();
  }
  if (Array.isArray(dashboard.classGoalHistory)) {
    state.classGoalHistory = classGoalHistoryFromApi(dashboard.classGoalHistory);
  } else if (state.classGoal) {
    state.classGoalHistory = [state.classGoal];
  }
  state.apiReady = true;
  if (state.apiToken) {
    saveSessionPayload("teacher", "", dashboard);
  }
}

async function loadPublicData() {
  try {
    const data = await apiRequest("getPublicData");
    if (data.pushConfig) {
      applyPushConfig(data.pushConfig);
    }
    replaceStudentsFromApi(data.students || []);
    if (Object.prototype.hasOwnProperty.call(data, "classGoal")) {
      state.classGoal = classGoalFromApi(data.classGoal);
    }
    if (students.length) {
      renderAll();
    }
  } catch (error) {
    state.studentListStatus = "error";
    renderStudentSelect();
    showToast("구글 시트 연결을 확인해 주세요.");
  }
}

async function restoreSavedSession() {
  const saved = loadSavedSession();
  if (!saved?.token || !["student", "teacher"].includes(saved.role)) {
    return false;
  }

  let usedCachedPayload = false;
  const cachedPayload = loadSessionPayload(saved.role, saved.studentId || "");
  state.role = saved.role;
  state.apiToken = saved.token;
  state.apiStudentId = saved.studentId || "";

  if (cachedPayload) {
    if (saved.role === "teacher") {
      applyTeacherPayload(cachedPayload);
    } else {
      applyStudentPayload({ ...cachedPayload, shopAccess: null });
    }
    setLoginRole(saved.role);
    setScreen("main");
    setTab("home");
    renderAll();
    setAppBusy(true, "최신 정보를 불러오는 중입니다.");
    usedCachedPayload = true;
  }

  try {
    if (saved.role === "teacher") {
      const dashboard = await apiRequest("getTeacherDashboard", { token: saved.token });
      applyTeacherPayload(dashboard);
    } else {
      const home = await apiRequest("getStudentHome", { token: saved.token });
      state.apiStudentId = home.student?.studentId || saved.studentId || "";
      applyStudentPayload(home);
    }

    setLoginRole(saved.role);
    setScreen("main");
    setTab("home");
    renderAll();
    return true;
  } catch (error) {
    if (usedCachedPayload && !isSessionError(error)) {
      showToast("저장된 화면을 먼저 보여주고 있어요. 최신 데이터 갱신은 다시 시도됩니다.");
      return true;
    }

    clearSavedSession();
    state.apiToken = "";
    state.apiStudentId = "";
    resetShopState();
    setScreen("login");
    showToast("로그인 정보가 만료되어 다시 로그인해 주세요.");
    return false;
  } finally {
    if (usedCachedPayload) {
      setAppBusy(false);
    }
  }
}

function setOfflineLock(shouldLock) {
  isOfflineLocked = shouldLock;
  app.classList.toggle("is-offline", shouldLock);
  networkLock.setAttribute("aria-hidden", shouldLock ? "false" : "true");
  qsa(".screen").forEach((screen) => {
    screen.inert = shouldLock;
  });

  if (shouldLock) {
    try {
      networkLock.focus({ preventScroll: true });
    } catch {
      networkLock.focus();
    }
  }
}

function syncNetworkLock() {
  const shouldLock = navigator.onLine === false;
  const wasLocked = isOfflineLocked;
  setOfflineLock(shouldLock);

  if (wasLocked && !shouldLock) {
    showToast("네트워크가 다시 연결되었습니다.");
  }
}

function blockWhenOffline(event) {
  if (!isOfflineLocked) return;
  if (networkLock.contains(event.target)) return;

  event.preventDefault();
  event.stopImmediatePropagation();
}

function installNetworkLock() {
  ["click", "submit", "keydown", "input", "change", "pointerdown", "touchstart"].forEach((eventName) => {
    document.addEventListener(eventName, blockWhenOffline, true);
  });
  window.addEventListener("online", syncNetworkLock);
  window.addEventListener("offline", syncNetworkLock);
  syncNetworkLock();
}

function setScreen(screenName) {
  qsa(".screen").forEach((screen) => {
    screen.classList.toggle("is-active", screen.dataset.screen === screenName);
  });
}

function setLoginRole(role) {
  state.role = role;
  qsa("[data-login-role]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.loginRole === role);
  });
  loginPanel.classList.toggle("teacher-login", role === "teacher");
  syncLoginButtonState();
}

let accessReport = null;
let accessRequest = 0;
function renderAccess() {
  if (!accessReport || state.role !== "teacher") return;
  const {students: rows, asOf} = accessReport;
  const today = asOf.slice(0, 10);
  const absent = rows.filter(r => !r.last.startsWith(today));
  const sort = qs("#accessSort").value;
  const pushLabels = {on:"켜짐", off:"꺼짐", none:"미등록", unknown:"확인 불가"};
  const count = key => rows.filter(r => (r.push || "unknown") === key).length;
  const list = sort === "absent" ? absent : sort === "noPush"
    ? rows.filter(r => ["none","off"].includes(r.push)) : [...rows];
  list.sort((a,b) => (sort === "recent" && b.last.localeCompare(a.last)) || Number(a.number) - Number(b.number));
  const elapsed = time => {
    const minutes = (Date.parse(asOf.replace(" ", "T") + "+09:00") - Date.parse(time.replace(" ", "T") + "+09:00")) / 60000;
    if (minutes < 1) return "방금 전";
    if (minutes < 60) return minutes + "분 전";
    return minutes < 1440 ? Math.floor(minutes / 60) + "시간 전" : Math.floor(minutes / 1440) + "일 전";
  };
  qs("#accessReport").innerHTML = `
    <strong>오늘 접속 ${rows.length - absent.length} / ${rows.length}명</strong>
    <p>미접속 ${absent.length}명 · ${escapeHtml(asOf)} 기준</p>
    <p>알림 켜짐 ${count("on")}명 · 꺼짐 ${count("off")}명 · 미등록 ${count("none")}명${count("unknown") ? " · 확인 불가 " + count("unknown") + "명" : ""}</p>
    <table><thead><tr><th>학생</th><th>최근 접속</th><th>알림</th><th>누적</th></tr></thead>
    <tbody>${list.map(r => `<tr><td>${escapeHtml(String(r.number))} ${escapeHtml(r.name)}</td>
      <td>${r.last ? escapeHtml(r.last.slice(2).replaceAll("-", ".")) : "기록 없음"}
      ${r.last ? `<small class="${r.last.startsWith(today) ? "today" : ""}">${elapsed(r.last)}</small>` : ""}</td>
      <td><span class="push-flag ${r.push === "on" ? "today" : ""}">${pushLabels[r.push] || "확인 불가"}</span></td>
      <td>${r.days}일</td></tr>`).join("")}</tbody></table>
    ${list.length ? "" : "<p>해당 학생이 없습니다.</p>"}
    <p>알림은 계정에 연결된 기기의 구독 상태입니다. 한 대 이상 구독 중이면 켜짐으로 표시됩니다. 실제 수신 여부는 확인할 수 없습니다.</p>
    <p>누적 일수는 확인 가능한 접속 기록 기준입니다. 같은 날 여러 번 접속해도 1일로 집계됩니다.</p>`;
}

async function loadAccess() {
  if (state.role !== "teacher" || !state.apiToken || state.activeTab !== "access") return;
  const id = ++accessRequest;
  const panel = qs("#accessReport");
  accessReport = null;
  panel.textContent = "접속 기록을 불러오는 중입니다.";
  qs("#accessRefresh").disabled = true;
  try {
    const data = await apiRequest("getAccessReport", {token: state.apiToken});
    if (id !== accessRequest || state.role !== "teacher") return;
    accessReport = data;
    renderAccess();
  } catch {
    if (id === accessRequest) panel.textContent = "접속 기록을 불러오지 못했습니다. 다시 시도해 주세요.";
  } finally {
    if (id === accessRequest) qs("#accessRefresh").disabled = false;
  }
}
qs("#accessRefresh").onclick = loadAccess;
qs("#accessSort").onchange = renderAccess;
document.addEventListener("visibilitychange", () => {
  if (document.hidden || !state.apiToken || !navigator.onLine) return;
  if (state.role === "student") apiRequest("studentResume", {token: state.apiToken}).catch(() => {});
  else if (state.activeTab === "access") loadAccess();
});

function setTab(tab) {
  if (tab === "access" && state.role !== "teacher") tab = "home";
  if (tab !== "access") {
    accessRequest++;
    accessReport = null;
    qs("#accessReport").replaceChildren();
  }
  if (tab === "shop" && (state.role !== "student" || state.shopAccess.visible !== true)) {
    tab = "home";
  }
  state.activeTab = tab;
  qsa(".tab-view").forEach((view) => {
    view.classList.toggle("is-active", view.dataset.tab === tab);
  });
  qsa("[data-tab-target]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.tabTarget === tab);
  });
  qs("#headerTitle").textContent =
    {
      home: "홈",
      notices: "공지",
      points: "포인트",
      avatar: "꾸미기",
      polls: "설문",
      gallery: "갤러리",
      shop: "포인트 마켓",
      admin: "관리",
      access: "접속 현황",
    }[tab] || "홈";
  if (tab === "access") loadAccess();
  if (tab === "gallery") {
    renderGallery();
    maybeLoadGallery();
  }
  if (tab === "shop") {
    renderShop();
    loadShopData();
  }
}

function visibleNotices() {
  return state.notices.filter((notice) => {
    const studentCanSee = notice.scope !== "private" || notice.target === state.activeStudent;
    const teacherCanSee = state.role === "teacher";
    const scopeMatches = state.noticeFilter === "all" || notice.scope === state.noticeFilter;
    return (teacherCanSee || studentCanSee) && scopeMatches;
  });
}

function renderHome() {
  const student = students[state.activeStudent];
  if (state.role === "teacher") {
    renderTeacherHome();
    return;
  }

  qs("#studentName").textContent = student.name;
  qs("#homePoints").textContent = student.points;
  qs("#pointsTotal").textContent = student.points;
  qs("#levelText").textContent = student.level;
  qs("#levelName").textContent = student.title;
  qs("#homeRank").textContent = student.rank ? `${student.rank}위` : "-";
  qs("#homeLevelSummary").textContent = student.level || "Lv.1";
  renderAvatar("#homeAvatar", student);

  const latestPoint = state.history[0];
  qs("#homePointSummary").textContent = latestPoint
    ? `${formatPointDelta(latestPoint.amount)} · ${latestPoint.reason}`
    : "포인트 기록 없음";

  const unread = state.notices.filter((notice) => {
    return notice.unread && (notice.scope !== "private" || notice.target === state.activeStudent);
  });
  qs("#unreadCount").textContent = unread.length;

  const homeNoticeList = qs("#homeNoticeList");
  homeNoticeList.innerHTML = "";
  visibleNotices()
    .slice(0, 3)
    .forEach((notice) => {
      homeNoticeList.appendChild(createNoticeItem(notice));
    });

  renderHomePollPreview();
  renderClassGoal();
}

function renderTeacherHome() {
  const totalStudents = students.length;
  const todayKey = todayDateKey();
  const todayPoints = state.pointLogs
    .filter((entry) => entry.date.startsWith(todayKey))
    .reduce((sum, entry) => sum + entry.amount, 0);
  const latest = state.pointLogs[0];
  const latestStudent = latest ? students.find((student) => student.studentId === latest.studentId) : null;

  qs("#teacherStudentCount").textContent = totalStudents;
  qs("#teacherTodayPoints").textContent = formatPointDelta(todayPoints);
  qs("#teacherRecentActivity").innerHTML = latest
    ? `<b>${escapeHtml(latestStudent?.name || "학급")}</b> ${escapeHtml(latest.reason)} ${formatPointDelta(latest.amount)}`
    : "<b>학급</b> 최근 활동 기록이 없습니다.";
}

function renderHomePollPreview() {
  const preview = qs("#homePollPreview");
  const title = qs("#homePollTitle");
  const status = qs("#homePollStatus");
  if (!preview || !title || !status) return;

  const poll = state.polls[0];
  if (!poll) {
    preview.disabled = true;
    title.textContent = "참여할 설문이 없어요";
    status.textContent = "0개 대기";
    return;
  }

  preview.disabled = false;
  title.textContent = poll.question;
  status.textContent = `${pollParticipationLabel(poll)} ${poll.type === "text" ? "제출" : "참여"}`;
}

function renderClassGoal() {
  const card = qs("#classGoalCard");
  if (!card) return;

  const goal = state.classGoal;
  if (!goal || !goal.active || !goal.targetPoints) {
    card.hidden = true;
    return;
  }

  const progress = Math.max(0, Math.min(Number(goal.progress || 0), 100));
  card.hidden = false;
  qs("#classGoalTitle").textContent = goal.title;
  qs("#classGoalPercent").textContent = `${progress}%`;
  qs("#classGoalPoints").textContent = `${goal.currentPoints} / ${goal.targetPoints}P`;
  qs("#classGoalRemaining").textContent =
    goal.remainingPoints > 0 ? `${goal.remainingPoints}P 남음` : "목표 달성";
  qs("#classGoalReward").textContent = goal.rewardName ? `보상: ${goal.rewardName}` : "";
  qs("#classGoalBar").style.setProperty("--goal-progress", `${progress}%`);
}

function createNoticeItem(notice) {
  const item = document.createElement("article");
  item.className = "notice-item";
  item.innerHTML = `
    <span class="notice-meta"><i class="scope-dot ${notice.scope}"></i>${noticeMetaText(notice)}</span>
    <strong>${escapeHtml(notice.title)}</strong>
    <p>${escapeHtml(notice.body)}</p>
  `;
  return item;
}

function privateNoticeTargetText(notice) {
  if (notice.scope !== "private" || state.role !== "teacher") return "";
  const targetName = notice.targetName || students[notice.target]?.name || notice.targetStudentId || "대상 미지정";
  return ` · 대상 ${targetName}`;
}

function noticeMetaText(notice) {
  return `${labels[notice.scope] || "공지"}${privateNoticeTargetText(notice)} · ${notice.time}`;
}

function manageNotice(notice) {
  if (state.role !== "teacher" || !state.apiToken) return;
  const dialog = document.createElement("dialog");
  dialog.className = "notice-actions";
  dialog.setAttribute("aria-label", "공지 관리");
  document.body.append(dialog);
  dialog.onclose = () => dialog.remove();
  const heading = document.createElement("h3");
  heading.textContent = notice.title;
  dialog.append(heading);
  function action(label, click, style = "") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = style;
    button.textContent = label;
    button.onclick = click;
    dialog.append(button);
  }
  function save(operation, fields = {}) {
    if (state.role !== "teacher" || !state.apiToken) return;
    dialog.close();
    withAppBusy(async () => {
      try {
        const dashboard = await apiRequest("manageNotice", {
          token: state.apiToken, noticeId: notice.noticeId, operation, ...fields,
        });
        applyTeacherPayload(dashboard);
        renderAll();
        showToast({edit:"공지를 수정했습니다.", hide:"공지를 숨겼습니다.", delete:"공지를 삭제했습니다.", restore:"공지를 복원했습니다."}[operation]);
      } catch (error) {
        showToast(error.message || "공지를 변경하지 못했습니다.");
      }
    }, "공지를 변경하고 있습니다.");
  }
  function edit() {
    dialog.innerHTML = `<h3>공지 수정</h3>
      <label>공개 범위<select></select></label>
      <label>받는 학생<select><option value="">학생 선택</option></select></label>
      <label>제목<input required></label>
      <label>내용<textarea rows="5" required></textarea></label>`;
    const [scope, target] = dialog.querySelectorAll("select");
    scope.innerHTML = qs("#noticeScope").innerHTML;
    scope.value = notice.scope;
    students.forEach(s => target.add(new Option(s.name, s.studentId)));
    target.value = notice.targetStudentId;
    scope.onchange = () => { target.parentElement.hidden = scope.value !== "private"; };
    scope.onchange();
    const title = dialog.querySelector("input");
    const body = dialog.querySelector("textarea");
    title.value = notice.title;
    body.value = notice.body;
    action("수정 저장", () => {
      const privateScope = scope.value === "private";
      target.required = privateScope;
      if (![target, title, body].every(field => field.reportValidity())) return;
      if (!title.value.trim() || !body.value.trim()) return alert("제목과 내용을 입력해 주세요.");
      if (notice.scope === "private" && !privateScope && !confirm("개인 공지 내용을 모든 학생에게 공개할까요?")) return;
      save("edit", {scope:scope.value, targetStudentId:privateScope ? target.value : "",
        title:title.value.trim(), body:body.value.trim()});
    }, "primary");
    action("취소", () => dialog.close());
    title.focus();
  }
  if (notice.status !== "삭제됨") action("수정", edit);
  if (notice.status) {
    action("복원", () => {
      if (confirm("공지를 기존 대상에게 다시 게시할까요? 기존 게시 기간이 적용됩니다.")) save("restore");
    });
  } else action("숨김", () => save("hide"));
  if (notice.status !== "삭제됨") action("삭제", () => {
    if (confirm("이 공지를 삭제할까요? 삭제 후에도 교사가 복원할 수 있습니다.")) save("delete");
  }, "danger");
  action("취소", () => dialog.close());
  dialog.showModal();
}

function renderNotices() {
  const noticeList = qs("#noticeList");
  noticeList.innerHTML = "";
  const notices = visibleNotices();

  if (notices.length === 0) {
    const empty = document.createElement("article");
    empty.className = "notice-card";
    empty.innerHTML = "<p>표시할 공지가 없습니다.</p>";
    noticeList.appendChild(empty);
    return;
  }

  notices.forEach((notice) => {
    const card = document.createElement("article");
    card.className = "notice-card";
    card.innerHTML = `
      <header>
        <div>
          <h3>${escapeHtml(notice.title)}</h3>
          <span class="notice-meta">${escapeHtml(notice.time + privateNoticeTargetText(notice))}</span>
        </div>
        <span class="badge ${notice.scope}">${labels[notice.scope]}</span>
      </header>
      <p>${escapeHtml(notice.body)}</p>
    `;
    if (state.role === "teacher" && notice.noticeId && state.apiToken) {
      const menu = document.createElement("button");
      menu.className = "notice-more";
      menu.title = "공지 관리";
      menu.setAttribute("aria-label", notice.title + " 공지 관리");
      menu.textContent = "⋮";
      menu.onclick = () => manageNotice(notice);
      card.querySelector("header").append(menu);
      if (notice.status) card.querySelector("h3").prepend("[" + notice.status + "] ");
    }
    noticeList.appendChild(card);
  });
}

function renderPoints() {
  const student = students[state.activeStudent];
  renderPointProgress(student);
  renderLeaderboard();

  const list = qs("#pointHistory");
  list.innerHTML = "";
  state.history.forEach((entry) => {
    const item = document.createElement("article");
    item.className = "history-item";
    item.innerHTML = `
      <div>
        <strong>${escapeHtml(entry.reason)}</strong>
        <small>${entry.date}</small>
      </div>
      <span class="delta">${formatPointDelta(entry.amount)}</span>
    `;
    list.appendChild(item);
  });
}

function renderPointProgress(student) {
  const next = nextAvatarMilestone(student.points);
  const previousMin = rewardItems()
    .filter((item) => item.min <= student.points)
    .reduce((max, item) => Math.max(max, item.min), 0);
  const nextMin = next?.min || Math.max(student.points, previousMin + 1);
  const progress = next
    ? Math.round(((student.points - previousMin) / (nextMin - previousMin)) * 100)
    : 100;

  qs("#nextRewardText").textContent = next
    ? `${next.name}까지 ${next.min - student.points}P 남음`
    : "모든 꾸미기 보상 해제";
  qs("#pointProgressText").textContent = `${Math.max(0, Math.min(progress, 100))}%`;
  qs("#pointProgressRing").style.setProperty("--progress", `${Math.max(0, Math.min(progress, 100))}%`);
}

function rankedStudents() {
  return students
    .map((student, index) => ({ ...student, index }))
    .sort((a, b) => b.points - a.points || a.name.localeCompare(b.name, "ko"));
}

function renderLeaderboard() {
  const list = qs("#leaderboardList");
  if (!list) return;

  const ranked = rankedStudents();
  const activeRankIndex = ranked.findIndex((student) => student.index === state.activeStudent);
  const activeRank = activeRankIndex + 1;
  const visibleRows = ranked.slice(0, 5);
  const alreadyVisible = visibleRows.some((student) => student.index === state.activeStudent);

  if (!alreadyVisible && activeRankIndex >= 0) {
    visibleRows.push(ranked[activeRankIndex]);
  }

  qs("#myRankLabel").textContent = `내 순위 ${activeRank}위`;
  list.innerHTML = "";
  visibleRows.forEach((student) => {
    const rank = ranked.findIndex((item) => item.index === student.index) + 1;
    const isMe = student.index === state.activeStudent;
    const { base, clothing, background } = getAvatarParts(student);
    const row = document.createElement("article");
    row.className = `leaderboard-row ${isMe ? "is-me" : ""}`;
    row.innerHTML = `
      <span class="rank-number">${rank}</span>
      <div class="leader-avatar" aria-hidden="true">${avatarFigureMarkup(base, clothing, background)}</div>
      <div class="leader-info">
        <strong>${escapeHtml(student.name)}${isMe ? " · 나" : ""}</strong>
        <small>${escapeHtml(student.title)}</small>
      </div>
      <b>${student.points}P</b>
    `;
    list.appendChild(row);
  });
}

function getAvatarParts(student) {
  const base = avatarBases.find((item) => item.id === student.avatar.base) || avatarBases[0];
  let clothing = avatarClothing.find((item) => item.id === student.avatar.clothing) || avatarClothing[0];
  let background = avatarBackgrounds.find((item) => item.id === student.avatar.background) || avatarBackgrounds[0];

  if (clothing.min > student.points) {
    student.avatar.clothing = "basic";
    clothing = avatarClothing[0];
    saveAvatarChoices();
  }

  if (background.min > student.points) {
    student.avatar.background = "basic-bg";
    background = avatarBackgrounds[0];
    saveAvatarChoices();
  }

  return { base, clothing, background };
}

function unlockedItems(items, points) {
  return items.filter((item) => item.min <= points);
}

function rewardItems() {
  return [...avatarBackgrounds, ...avatarClothing].filter((item) => item.min > 0).sort((a, b) => a.min - b.min);
}

function nextAvatarMilestone(points) {
  return rewardItems().find((item) => item.min > points);
}

function avatarImagePath(base, clothing) {
  const asset = clothing.assetByBase?.[base.id] || (clothing.asset ? `${base.id}-${clothing.asset}` : base.asset);
  return `./assets/avatars/${asset}.png?v=${imageAssetVersion}`;
}

function backgroundImagePath(background) {
  return `./assets/backgrounds/${background.asset}.png?v=${imageAssetVersion}`;
}

function avatarFigureMarkup(base, clothing, background = avatarBackgrounds[0]) {
  const backgroundMarkup = background.asset
    ? `<img class="avatar-background-image" src="${backgroundImagePath(background)}" alt="" loading="lazy" />`
    : "";
  return `
    <div class="avatar-figure clothing-${clothing.id} background-${background.id}">
      ${backgroundMarkup}
      <img class="avatar-image" src="${avatarImagePath(base, clothing)}" alt="" loading="lazy" />
    </div>
  `;
}

function renderAvatar(selector, student) {
  const stage = qs(selector);
  if (!stage) return;

  const { base, clothing, background } = getAvatarParts(student);
  stage.innerHTML = avatarFigureMarkup(base, clothing, background);
}

function renderAvatarWorkshop() {
  const student = students[state.activeStudent];
  const { base, clothing, background } = getAvatarParts(student);
  const baseCount = avatarBases.length;
  const unlockedClothing = unlockedItems(avatarClothing, student.points);
  const unlockedBackgrounds = unlockedItems(avatarBackgrounds, student.points);
  const next = nextAvatarMilestone(student.points);

  qs("#baseUnlockLabel").textContent = `${baseCount}개 선택 가능`;
  qs("#clothingUnlockLabel").textContent = `${unlockedClothing.length}/${avatarClothing.length}개 해제`;
  qs("#backgroundUnlockLabel").textContent = `${unlockedBackgrounds.length}/${avatarBackgrounds.length}개 해제`;
  qs("#avatarMilestoneText").textContent = next
    ? `${next.name}까지 ${next.min - student.points}P 남음`
    : "모든 꾸미기 보상 해제";
  renderAvatar("#avatarPreview", student);
  renderItemList("#baseList", avatarBases, base.id, "base", student.points, base, clothing, background);
  renderItemList("#clothingList", avatarClothing, clothing.id, "clothing", student.points, base, clothing, background);
  renderItemList("#backgroundList", avatarBackgrounds, background.id, "background", student.points, base, clothing, background);
}

function renderItemList(selector, items, selectedId, category, points, base, clothing, background) {
  const list = qs(selector);
  if (!list) return;

  list.innerHTML = "";
  items.forEach((item) => {
    const isUnlocked = (item.min || 0) <= points;
    const isSelected = item.id === selectedId;
    let preview = avatarFigureMarkup(base, clothing, item);
    if (category === "base") {
      preview = avatarFigureMarkup(item, clothing, background);
    } else if (category === "clothing") {
      preview = avatarFigureMarkup(base, item, background);
    }
    const option = document.createElement("button");
    option.type = "button";
    option.className = `item-option ${isSelected ? "is-selected" : ""} ${isUnlocked ? "" : "is-locked"}`;
    option.dataset.avatarItem = item.id;
    option.dataset.avatarCategory = category;
    option.innerHTML = `
      <div class="item-preview" aria-hidden="true">${preview}</div>
      <span>
        <strong>${item.name}</strong>
        <small>${item.desc}</small>
      </span>
      <b>${isSelected ? "사용 중" : isUnlocked ? "선택" : `${item.min - points}P 남음`}</b>
    `;
    list.appendChild(option);
  });
}

function renderPolls() {
  const list = qs("#pollList");
  list.innerHTML = "";
  if (state.role === "teacher") {
    renderTeacherPollResults(list);
    return;
  }

  state.polls.forEach((poll, pollIndex) => {
    const isTextSurvey = poll.type === "text";
    const total = pollParticipationCount(poll);
    const card = document.createElement("article");
    card.className = "poll-card";
    card.innerHTML = `
      <header>
        <div>
          <h3>${escapeHtml(poll.question)}</h3>
          <span class="notice-meta">${poll.closes}</span>
        </div>
        <span class="badge">${isTextSurvey ? "주관식" : "투표"} · ${pollParticipationLabel(poll)}</span>
      </header>
      <div class="${isTextSurvey ? "survey-response" : "poll-options"}"></div>
    `;

    if (isTextSurvey) {
      const responseArea = card.querySelector(".survey-response");
      responseArea.innerHTML = `
        <textarea class="survey-textarea" rows="4" data-poll-index="${pollIndex}" placeholder="내 생각을 적어 주세요."></textarea>
        <button class="secondary-action survey-submit" type="button" data-poll-index="${pollIndex}">
          응답 추가
        </button>
      `;
    } else {
      const options = card.querySelector(".poll-options");
      poll.options.forEach((option, optionIndex) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `option-button ${poll.selected === optionIndex ? "is-selected" : ""}`;
        button.disabled = Boolean(poll.isSubmitting);
        button.dataset.pollIndex = pollIndex;
        button.dataset.optionIndex = optionIndex;
        button.dataset.optionId = option.optionId || "";
        button.innerHTML = `
          <span>${escapeHtml(option.text)}</span>
          <span class="option-count">${option.count}표</span>
        `;
        options.appendChild(button);
      });
    }
    list.appendChild(card);
  });
}

function renderTeacherPollResults(list) {
  if (!state.polls.length) {
    const empty = document.createElement("article");
    empty.className = "poll-card";
    empty.innerHTML = "<p>아직 생성된 설문이 없습니다.</p>";
    list.appendChild(empty);
    return;
  }

  state.polls.forEach((poll) => {
    const isTextSurvey = poll.type === "text";
    const total = pollParticipationCount(poll);
    const card = document.createElement("article");
    card.className = "poll-card teacher-result-card";
    card.innerHTML = `
      <header>
        <div>
          <h3>${escapeHtml(poll.question)}</h3>
          <span class="notice-meta">${escapeHtml(poll.closes || "진행 중")}</span>
        </div>
        <span class="badge">${isTextSurvey ? "주관식" : "투표"} · ${pollParticipationLabel(poll)}</span>
      </header>
      <div class="${isTextSurvey ? "survey-result-list" : "poll-result-list"}"></div>
    `;

    if (isTextSurvey) {
      renderTextSurveyResults(card.querySelector(".survey-result-list"), poll);
    } else {
      renderChoicePollResults(card.querySelector(".poll-result-list"), poll, total);
    }

    list.appendChild(card);
  });
}

function renderChoicePollResults(container, poll, total) {
  if (!poll.options.length) {
    container.innerHTML = '<p class="empty-result">선택지가 없습니다.</p>';
    return;
  }

  poll.options.forEach((option) => {
    const count = Number(option.count || 0);
    const percent = total ? Math.round((count / total) * 100) : 0;
    const row = document.createElement("article");
    row.className = "result-option";
    row.innerHTML = `
      <div class="result-option-head">
        <strong>${escapeHtml(option.text)}</strong>
        <span>${count}표 · ${percent}%</span>
      </div>
      <i aria-hidden="true" style="--value: ${percent}%"></i>
    `;
    container.appendChild(row);
  });
}

function renderTextSurveyResults(container, poll) {
  const responses = poll.responses || [];
  if (!responses.length) {
    container.innerHTML = '<p class="empty-result">아직 제출된 응답이 없습니다.</p>';
    return;
  }

  responses.forEach((response) => {
    const item = document.createElement("article");
    item.className = "text-result";
    const studentName = response.studentName || students[response.student]?.name || "학생";
    item.innerHTML = `
      <strong>${escapeHtml(studentName)}</strong>
      <p>${escapeHtml(response.text)}</p>
      ${response.updatedAt ? `<small>${escapeHtml(response.updatedAt)}</small>` : ""}
    `;
    container.appendChild(item);
  });
}

function galleryAlbums() {
  return state.gallery?.albums || [];
}

function activeGalleryAlbum() {
  if (!state.galleryActiveAlbumId) return null;
  return galleryAlbums().find((album) => album.id === state.galleryActiveAlbumId) || null;
}

function selectGalleryAlbum(albumId) {
  state.galleryActiveAlbumId = albumId;
  state.galleryActivePhotoId = "";
  renderGallery();

  const photoSection = qs("#galleryPhotoSection");
  if (!photoSection || photoSection.hidden) return;
  const behavior = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      photoSection.scrollIntoView({ behavior, block: "start" });
      photoSection.focus({ preventScroll: true });
    });
  });
}

function maybeLoadGallery() {
  if (state.activeTab === "gallery" && state.galleryStatus === "idle") {
    loadGallery();
  }
}

async function loadGallery(force = false) {
  if (!state.apiToken) {
    state.galleryStatus = "error";
    state.galleryError = "로그인이 필요합니다.";
    renderGallery();
    return;
  }
  if (state.galleryStatus === "loading") return;
  if (!force && state.galleryStatus === "ready") return;

  state.galleryStatus = "loading";
  state.galleryError = "";
  renderGallery();
  try {
    const gallery = await apiRequest("getGallery", { token: state.apiToken });
    state.gallery = galleryFromApi(gallery);
    state.galleryStatus = "ready";
    if (state.galleryActiveAlbumId && !galleryAlbums().some((album) => album.id === state.galleryActiveAlbumId)) {
      state.galleryActiveAlbumId = "";
    }
    renderGallery();
  } catch (error) {
    state.galleryStatus = "error";
    state.galleryError = error.message || "갤러리를 불러오지 못했습니다.";
    renderGallery();
  }
}

function renderGallery() {
  const warning = qs("#galleryWarning");
  const title = qs("#galleryTitle");
  const status = qs("#galleryStatus");
  const albumList = qs("#galleryAlbumList");
  const photoSection = qs("#galleryPhotoSection");
  const photoList = qs("#galleryPhotoList");
  if (!warning || !title || !status || !albumList || !photoSection || !photoList) return;

  const gallery = state.gallery;
  warning.textContent =
    gallery?.warning ||
    "이 갤러리의 사진과 영상은 동명중 1-1 학급 구성원만 보기 위한 자료입니다. 저장, 캡처, 외부 공유를 하지 말아 주세요.";
  title.textContent = gallery?.rootFolderName || "앨범";
  albumList.innerHTML = "";
  photoList.innerHTML = "";
  photoSection.hidden = true;

  if (state.galleryStatus === "idle") {
    status.textContent = "갤러리를 불러오는 중입니다.";
    return;
  }
  if (state.galleryStatus === "loading") {
    status.textContent = "갤러리를 불러오는 중입니다.";
    return;
  }
  if (state.galleryStatus === "error") {
    status.textContent = state.galleryError || "갤러리를 불러오지 못했습니다.";
    return;
  }

  const albums = galleryAlbums();
  if (!albums.length) {
    status.textContent = "아직 등록된 앨범이 없습니다.";
    return;
  }

  status.textContent = gallery?.updatedAt ? `마지막 업데이트 ${gallery.updatedAt}` : `${albums.length}개 앨범`;
  albums.forEach((album) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `gallery-album-card ${album.id === state.galleryActiveAlbumId ? "is-active" : ""}`;
    button.dataset.galleryAlbumId = album.id;
    button.innerHTML = `
      <div class="gallery-cover">
        ${
          album.coverUrl
            ? `<img src="${escapeHtml(album.coverUrl)}" alt="" loading="lazy" decoding="async" draggable="false" />`
            : "<span>자료 없음</span>"
        }
      </div>
      <strong>${escapeHtml(album.title)}</strong>
      <small>${album.photoCount}개</small>
    `;
    albumList.appendChild(button);
  });

  const album = activeGalleryAlbum();
  if (!album) return;

  photoSection.hidden = false;
  qs("#galleryAlbumTitle").textContent = album.title;
  qs("#galleryAlbumCount").textContent = `${album.photoCount}개`;
  if (!album.photos.length) {
    photoList.innerHTML = '<p class="empty-result">이 앨범에는 아직 사진이나 영상이 없습니다.</p>';
    return;
  }

  album.photos.forEach((photo) => {
    const isVideo = isGalleryVideo(photo);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "gallery-photo-card";
    button.dataset.galleryPhotoId = photo.id;
    button.innerHTML = `
      <img src="${escapeHtml(photo.thumbnailUrl)}" alt="${escapeHtml(photo.title)}" loading="lazy" decoding="async" draggable="false" />
      ${isVideo ? '<b class="media-badge">영상</b>' : ""}
      <span>${escapeHtml(photo.title)}</span>
    `;
    photoList.appendChild(button);
  });
}

function findGalleryPhoto(photoId) {
  for (const album of galleryAlbums()) {
    const photo = album.photos.find((entry) => entry.id === photoId);
    if (photo) return photo;
  }
  return null;
}

function activeGalleryPhotos() {
  return activeGalleryAlbum()?.photos || [];
}

function resetGalleryMedia() {
  const image = qs("#galleryLightboxImage");
  const video = qs("#galleryLightboxVideo");
  const videoToggle = qs("#galleryVideoToggle");
  const frame = qs("#galleryLightboxFrame");
  if (image) {
    image.removeAttribute("src");
    image.hidden = true;
  }
  if (video) {
    video.pause();
    video.removeAttribute("src");
    video.removeAttribute("controls");
    video.onerror = null;
    video.onplay = null;
    video.onpause = null;
    video.onended = null;
    video.hidden = true;
  }
  if (videoToggle) {
    videoToggle.hidden = true;
    videoToggle.textContent = "재생";
  }
  if (frame) {
    frame.removeAttribute("src");
    frame.hidden = true;
  }
}

function openGalleryPhoto(photoId) {
  const photo = findGalleryPhoto(photoId);
  const lightbox = qs("#galleryLightbox");
  if (!photo || !lightbox) return;
  const photos = activeGalleryPhotos();
  const photoIndex = photos.findIndex((entry) => entry.id === photo.id);
  if (photoIndex < 0) return;

  state.galleryActivePhotoId = photo.id;
  const image = qs("#galleryLightboxImage");
  const video = qs("#galleryLightboxVideo");
  const videoToggle = qs("#galleryVideoToggle");
  const frame = qs("#galleryLightboxFrame");
  const previousButton = qs("#galleryLightboxPrev");
  const nextButton = qs("#galleryLightboxNext");
  if (!image) return;
  resetGalleryMedia();
  const isVideo = isGalleryVideo(photo);
  const showDrivePreview = () => {
    const previewUrl = galleryPreviewUrl(photo);
    if (!previewUrl || !frame) {
      showToast("영상을 불러오지 못했습니다.");
      return;
    }
    frame.hidden = false;
    frame.src = previewUrl;
    frame.title = photo.title;
  };

  if (isVideo) {
    if (video) {
      video.setAttribute("playsinline", "");
      video.setAttribute("webkit-playsinline", "");
    }
    showDrivePreview();
  } else {
    image.hidden = false;
    image.src = photo.imageUrl;
    image.alt = photo.title;
  }
  qs("#galleryLightboxTitle").textContent = photo.title;
  qs("#galleryLightboxDate").textContent = `${isVideo ? "영상" : "사진"}${photo.createdAt ? ` · ${photo.createdAt}` : ""}`;
  qs("#galleryLightboxPosition").textContent = `${photoIndex + 1} / ${photos.length}`;
  if (previousButton) previousButton.disabled = photoIndex === 0;
  if (nextButton) nextButton.disabled = photoIndex === photos.length - 1;
  lightbox.hidden = false;
  document.body.classList.add("gallery-viewer-open");
}

function moveGalleryPhoto(direction) {
  const photos = activeGalleryPhotos();
  const currentIndex = photos.findIndex((photo) => photo.id === state.galleryActivePhotoId);
  if (currentIndex < 0) return;
  const nextIndex = currentIndex + direction;
  if (nextIndex < 0 || nextIndex >= photos.length) return;
  openGalleryPhoto(photos[nextIndex].id);
}

function closeGalleryPhoto() {
  const lightbox = qs("#galleryLightbox");
  if (!lightbox) return;
  lightbox.hidden = true;
  resetGalleryMedia();
  state.galleryActivePhotoId = "";
  document.body.classList.remove("gallery-viewer-open");
}

function toggleGalleryVideo() {
  const video = qs("#galleryLightboxVideo");
  if (!video || video.hidden || !video.src) return;
  if (video.paused || video.ended) {
    video.play().catch(() => showToast("영상을 재생하지 못했습니다."));
  } else {
    video.pause();
  }
}

function formatShopPoints(value) {
  return `${Math.floor(Number(value || 0)).toLocaleString("ko-KR")}P`;
}

function shopTone(product) {
  const seed = `${product.category}${product.productId}`;
  const total = Array.from(seed).reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return (total % 4) + 1;
}

function shopPlaceholderMarkup(product, className = "") {
  const initial = String(product.name || product.category || "P").trim().charAt(0).toUpperCase() || "P";
  return `
    <span class="shop-placeholder shop-tone-${shopTone(product)} ${className}">
      <b>${escapeHtml(initial)}</b>
      <span>${escapeHtml(product.category || "POINT MARKET")}</span>
    </span>
  `;
}

function safeShopImageUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "https:" ? url.href : "";
  } catch {
    return "";
  }
}

function shopMediaMarkup(product) {
  const imageUrl = safeShopImageUrl(product.imageUrl);
  return imageUrl
    ? `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(product.name)}" loading="lazy" decoding="async" />`
    : shopPlaceholderMarkup(product);
}

function installShopImageFallbacks(root = document) {
  root.querySelectorAll(".shop-product-media img, .shop-detail-media img").forEach((image) => {
    image.addEventListener("error", () => {
      const product = state.shop.products.find((entry) => entry.productId === image.dataset.productId);
      if (product && image.parentElement) {
        image.parentElement.innerHTML = shopPlaceholderMarkup(product);
      }
    }, { once: true });
  });
}

function shopCartQuantity(productId) {
  return state.shop.cart.find((item) => item.productId === productId)?.quantity || 0;
}

function shopProductCapacity(product) {
  const limitRemaining = product.maxPerStudent > 0
    ? Math.max(product.maxPerStudent - product.purchasedQty, 0)
    : Number.POSITIVE_INFINITY;
  return Math.max(0, Math.min(product.remainingStock, limitRemaining));
}

function shopAdditionalCapacity(product) {
  return Math.max(0, shopProductCapacity(product) - shopCartQuantity(product.productId));
}

function filteredShopProducts() {
  const search = state.shop.search.trim().toLocaleLowerCase("ko-KR");
  const products = state.shop.products.filter((product) => {
    const matchesCategory = state.shop.category === "all" || product.category === state.shop.category;
    const haystack = `${product.name} ${product.description}`.toLocaleLowerCase("ko-KR");
    return matchesCategory && (!search || haystack.includes(search));
  });
  return products.sort((a, b) => {
    if (state.shop.sort === "price-asc") return a.pricePoints - b.pricePoints || a.sortOrder - b.sortOrder;
    if (state.shop.sort === "price-desc") return b.pricePoints - a.pricePoints || a.sortOrder - b.sortOrder;
    return a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "ko");
  });
}

function renderShopCategories() {
  const list = qs("#shopCategoryList");
  if (!list) return;
  const categories = Array.from(new Set(state.shop.products.map((product) => product.category).filter(Boolean)));
  if (state.shop.category !== "all" && !categories.includes(state.shop.category)) {
    state.shop.category = "all";
  }
  list.innerHTML = ["all", ...categories].map((category) => `
    <button class="shop-category-chip ${state.shop.category === category ? "is-active" : ""}" type="button" role="tab"
      aria-selected="${state.shop.category === category}" data-shop-category="${escapeHtml(category)}">
      ${escapeHtml(category === "all" ? "전체" : category)}
    </button>
  `).join("");
}

function renderShopProducts() {
  const grid = qs("#shopProductGrid");
  const status = qs("#shopStatus");
  if (!grid || !status) return;
  grid.innerHTML = "";

  if (state.shop.status === "idle" || state.shop.status === "loading") {
    status.textContent = "상품을 불러오는 중입니다.";
    return;
  }
  if (state.shop.status === "error") {
    status.textContent = state.shop.error || "상품을 불러오지 못했습니다.";
    return;
  }

  const products = filteredShopProducts();
  if (!products.length) {
    status.textContent = state.shop.products.length ? "검색 조건에 맞는 상품이 없습니다." : "아직 등록된 상품이 없습니다.";
    return;
  }
  status.textContent = "";

  grid.innerHTML = products.map((product) => {
    const soldOut = product.remainingStock <= 0;
    const lowStock = !soldOut && product.remainingStock <= 3;
    const stockText = soldOut ? "SOLD OUT" : lowStock ? `${product.remainingStock}개 남음` : `재고 ${product.remainingStock}`;
    return `
      <button class="shop-product-card ${soldOut ? "is-sold-out" : ""} ${lowStock ? "is-low-stock" : ""}" type="button"
        data-shop-product-id="${escapeHtml(product.productId)}" ${soldOut ? "disabled" : ""}>
        <span class="shop-product-media">
          ${shopMediaMarkup(product).replace("<img ", `<img data-product-id="${escapeHtml(product.productId)}" `)}
          ${product.badge ? `<span class="shop-product-badge">${escapeHtml(product.badge)}</span>` : ""}
        </span>
        <h4>${escapeHtml(product.name)}</h4>
        <p>${escapeHtml(product.description || "상품 설명이 준비 중입니다.")}</p>
        <span class="shop-product-price">
          <strong>${formatShopPoints(product.pricePoints)}</strong>
          <span>${stockText}</span>
        </span>
      </button>
    `;
  }).join("");
  installShopImageFallbacks(grid);
}

function shopOrderStatusText(status) {
  if (status === "fulfilled") return "지급 완료";
  if (status === "cancelled") return "주문 취소";
  return "주문 완료";
}

function renderShopOrders() {
  const list = qs("#shopOrderList");
  const count = qs("#shopOrderCount");
  if (!list || !count) return;
  const groups = [];
  const byId = {};
  state.shop.orders.forEach((order) => {
    const key = order.orderId || order.orderItemId;
    if (!byId[key]) {
      byId[key] = { orderId: key, createdAt: order.createdAt, status: order.status, items: [], total: 0 };
      groups.push(byId[key]);
    }
    byId[key].items.push(order);
    byId[key].total += order.totalPoints;
    if (order.status === "fulfilled") byId[key].status = "fulfilled";
  });
  count.textContent = `${groups.length}건`;
  if (!groups.length) {
    list.innerHTML = '<p class="shop-empty">아직 구매 내역이 없습니다.</p>';
    return;
  }

  list.innerHTML = groups.map((group) => `
    <article class="shop-order-card">
      <header>
        <span>${escapeHtml(group.createdAt || "주문")}</span>
        <b>${shopOrderStatusText(group.status)}</b>
      </header>
      <ul>
        ${group.items.map((item) => `
          <li><span>${escapeHtml(item.productName)} × ${item.quantity}</span><b>${formatShopPoints(item.totalPoints)}</b></li>
        `).join("")}
      </ul>
      <footer><strong>총 ${formatShopPoints(group.total)}</strong></footer>
    </article>
  `).join("");
}

function renderShop() {
  const title = qs("#shopTitle");
  const testBadge = qs("#shopTestBadge");
  const closedNotice = qs("#shopClosedNotice");
  const walletBand = qs("#shopWalletBand");
  if (!title || !walletBand) return;

  app.classList.toggle("shop-enabled", state.role === "student" && state.shopAccess.visible);
  title.textContent = state.shopAccess.title || "POINT MARKET";
  testBadge.hidden = !state.shopAccess.testMode;
  closedNotice.hidden = state.shopAccess.open;

  const wallet = state.shop.wallet;
  walletBand.classList.toggle("is-missing", state.shop.status === "ready" && !wallet);
  qs("#shopRemainingPoints").textContent = wallet ? formatShopPoints(wallet.remainingPoints) : state.shop.status === "ready" ? "포인트 설정 필요" : "-";
  qs("#shopBudgetPoints").textContent = wallet ? formatShopPoints(wallet.budgetPoints) : "-";
  qs("#shopSpentPoints").textContent = wallet ? formatShopPoints(wallet.spentPoints) : "-";
  qs("#shopCartCount").textContent = state.shop.cart.reduce((sum, item) => sum + item.quantity, 0);
  qs("#shopCartCount").hidden = state.shop.cart.length === 0;
  qs("#shopSearchInput").value = state.shop.search;
  qs("#shopSortSelect").value = state.shop.sort;

  renderShopCategories();
  renderShopProducts();
  renderShopOrders();
  renderShopCart();
  if (!qs("#shopProductOverlay").hidden) renderShopDetail();
}

function activeShopProduct() {
  return state.shop.products.find((product) => product.productId === state.shop.activeProductId) || null;
}

function renderShopDetail() {
  const product = activeShopProduct();
  if (!product) {
    closeShopOverlay("product");
    return;
  }
  const media = qs("#shopDetailMedia");
  media.innerHTML = shopMediaMarkup(product).replace("<img ", `<img data-product-id="${escapeHtml(product.productId)}" `);
  installShopImageFallbacks(media);
  qs("#shopDetailName").textContent = product.name;
  qs("#shopDetailDescription").textContent = product.description || "상품 설명이 준비 중입니다.";
  qs("#shopDetailPrice").textContent = formatShopPoints(product.pricePoints);
  qs("#shopDetailBadge").textContent = product.badge;
  qs("#shopDetailBadge").hidden = !product.badge;

  const capacity = shopAdditionalCapacity(product);
  state.shop.detailQuantity = Math.max(1, Math.min(state.shop.detailQuantity, Math.max(capacity, 1)));
  qs("#shopDetailQuantity").textContent = state.shop.detailQuantity;
  qs("#shopDetailFacts").innerHTML = `
    <span>남은 재고<b>${product.remainingStock}개</b></span>
    <span>1인 구매 제한<b>${product.maxPerStudent > 0 ? `${product.maxPerStudent}개` : "제한 없음"}</b></span>
    <span>이미 구매<b>${product.purchasedQty}개</b></span>
    <span>추가 구매 가능<b>${capacity}개</b></span>
  `;
  qs("#shopDetailDecrease").disabled = state.shop.detailQuantity <= 1;
  qs("#shopDetailIncrease").disabled = state.shop.detailQuantity >= capacity;
  const addButton = qs("#shopAddToCartButton");
  addButton.disabled = !state.shopAccess.open || !state.shop.wallet || capacity <= 0;
  addButton.textContent = !state.shopAccess.open
    ? "현재 구매할 수 없어요"
    : !state.shop.wallet
      ? "쇼핑 포인트 설정 필요"
      : capacity <= 0
        ? "추가 구매 한도 도달"
        : "장바구니 담기";
}

function openShopProduct(productId) {
  const product = state.shop.products.find((entry) => entry.productId === productId);
  if (!product || product.remainingStock <= 0) return;
  state.shop.activeProductId = productId;
  state.shop.detailQuantity = 1;
  renderShopDetail();
  qs("#shopProductOverlay").hidden = false;
}

function closeShopOverlay(type) {
  const selectors = {
    product: "#shopProductOverlay",
    cart: "#shopCartOverlay",
    confirm: "#shopConfirmOverlay",
  };
  const overlay = qs(selectors[type]);
  if (overlay) overlay.hidden = true;
  if (type === "product") {
    state.shop.activeProductId = "";
    state.shop.detailQuantity = 1;
  }
}

function adjustShopDetailQuantity(delta) {
  const product = activeShopProduct();
  if (!product) return;
  const max = shopAdditionalCapacity(product);
  state.shop.detailQuantity = Math.max(1, Math.min(state.shop.detailQuantity + delta, Math.max(max, 1)));
  renderShopDetail();
}

function addActiveShopProductToCart() {
  const product = activeShopProduct();
  if (!product || !state.shopAccess.open || !state.shop.wallet) return;
  const capacity = shopAdditionalCapacity(product);
  if (capacity <= 0 || state.shop.detailQuantity > capacity) {
    showToast("이 상품은 더 담을 수 없어요.");
    return;
  }
  const existing = state.shop.cart.find((item) => item.productId === product.productId);
  if (existing) {
    existing.quantity += state.shop.detailQuantity;
  } else {
    state.shop.cart.push({ productId: product.productId, quantity: state.shop.detailQuantity });
  }
  state.shop.checkoutId = "";
  saveShopCart();
  closeShopOverlay("product");
  renderShop();
  showToast("장바구니에 담았습니다.");
}

function validShopCartItems() {
  return state.shop.cart.map((item) => {
    const product = state.shop.products.find((entry) => entry.productId === item.productId);
    return product ? { ...item, product } : null;
  }).filter(Boolean);
}

function shopCartTotal() {
  return validShopCartItems().reduce((sum, item) => sum + item.product.pricePoints * item.quantity, 0);
}

function renderShopCart() {
  const list = qs("#shopCartList");
  if (!list) return;
  const items = validShopCartItems();
  if (!items.length) {
    list.innerHTML = '<p class="shop-empty">장바구니가 비어 있습니다.</p>';
  } else {
    list.innerHTML = items.map(({ product, quantity }) => `
      <article class="shop-cart-item">
        <div>
          <h4>${escapeHtml(product.name)}</h4>
          <p>${formatShopPoints(product.pricePoints)} × ${quantity}</p>
        </div>
        <strong>${formatShopPoints(product.pricePoints * quantity)}</strong>
        <footer>
          <div class="shop-stepper">
            <button type="button" data-shop-cart-change="-1" data-product-id="${escapeHtml(product.productId)}" aria-label="${escapeHtml(product.name)} 수량 줄이기">−</button>
            <b>${quantity}</b>
            <button type="button" data-shop-cart-change="1" data-product-id="${escapeHtml(product.productId)}" aria-label="${escapeHtml(product.name)} 수량 늘리기">+</button>
          </div>
          <button class="shop-cart-remove" type="button" data-shop-cart-remove="${escapeHtml(product.productId)}">삭제</button>
        </footer>
      </article>
    `).join("");
  }

  const total = shopCartTotal();
  const balance = state.shop.wallet?.remainingPoints || 0;
  const after = balance - total;
  qs("#shopCartTotal").textContent = formatShopPoints(total);
  qs("#shopCartBalance").textContent = formatShopPoints(balance);
  qs("#shopCartAfterBalance").textContent = formatShopPoints(after);
  qs("#shopCartAfterBalance").style.color = after < 0 ? "#b54332" : "";
  const checkoutButton = qs("#shopCheckoutButton");
  checkoutButton.textContent = total > 0 ? `${formatShopPoints(total)}로 구매하기` : "구매하기";
  checkoutButton.disabled = !items.length || !state.shopAccess.open || !state.shop.wallet || after < 0;
}

function openShopCart() {
  if (!state.shopAccess.visible) return;
  renderShopCart();
  qs("#shopCartOverlay").hidden = false;
}

function changeShopCartQuantity(productId, delta) {
  const item = state.shop.cart.find((entry) => entry.productId === productId);
  const product = state.shop.products.find((entry) => entry.productId === productId);
  if (!item || !product) return;
  if (delta > 0 && shopAdditionalCapacity(product) <= 0) {
    showToast("재고 또는 1인 구매 한도를 확인해 주세요.");
    return;
  }
  item.quantity += delta;
  if (item.quantity <= 0) {
    state.shop.cart = state.shop.cart.filter((entry) => entry.productId !== productId);
  }
  state.shop.checkoutId = "";
  saveShopCart();
  renderShop();
}

function removeShopCartItem(productId) {
  state.shop.cart = state.shop.cart.filter((item) => item.productId !== productId);
  state.shop.checkoutId = "";
  saveShopCart();
  renderShop();
}

function createShopCheckoutId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function openShopCheckoutConfirm() {
  const items = validShopCartItems();
  const total = shopCartTotal();
  const balance = state.shop.wallet?.remainingPoints || 0;
  if (!items.length || !state.shop.wallet || total > balance || !state.shopAccess.open) return;
  state.shop.checkoutId = state.shop.checkoutId || createShopCheckoutId();
  qs("#shopConfirmText").textContent = `총 ${formatShopPoints(total)}를 사용하여 ${items.reduce((sum, item) => sum + item.quantity, 0)}개의 상품을 구매할까요?`;
  qs("#shopConfirmBalance").textContent = `구매 후 ${formatShopPoints(balance - total)} 남음`;
  qs("#shopConfirmOverlay").hidden = false;
}

function shopErrorMessage(error) {
  const messages = {
    SHOP_OUT_OF_STOCK: "앗, 방금 재고가 부족해졌어요. 장바구니를 다시 확인해 주세요.",
    SHOP_INSUFFICIENT_POINTS: "쇼핑 포인트가 부족해요.",
    SHOP_LIMIT_EXCEEDED: error?.message || "1인 구매 가능 수량을 초과했어요.",
    SHOP_CLOSED: "현재 포인트 마켓은 구매 시간이 아닙니다.",
    SHOP_WALLET_MISSING: "쇼핑 포인트가 아직 설정되지 않았습니다.",
    SHOP_PRODUCT_UNAVAILABLE: "현재 구매할 수 없는 상품이 포함되어 있어요.",
    SHOP_BUSY: "다른 주문을 처리하고 있어요. 잠시 후 다시 시도해 주세요.",
  };
  return messages[error?.code] || error?.message || "주문을 처리하지 못했습니다.";
}

async function completeShopCheckout() {
  if (!state.shop.checkoutId) return;
  const requestShop = state.shop;
  const requestToken = state.apiToken;
  const isCurrentRequest = () => state.shop === requestShop && state.apiToken === requestToken
    && state.role === "student";
  try {
    const data = await apiRequest("placeShopOrder", {
      token: state.apiToken,
      checkoutId: state.shop.checkoutId,
      items: state.shop.cart.map((item) => ({ productId: item.productId, quantity: item.quantity })),
    });
    if (!isCurrentRequest()) return;
    state.shop.cart = [];
    state.shop.checkoutId = "";
    saveShopCart();
    applyShopData(data);
    closeShopOverlay("confirm");
    closeShopOverlay("cart");
    showToast("구매 완료! 선생님 확인 후 지급됩니다.");
  } catch (error) {
    if (!isCurrentRequest()) return;
    closeShopOverlay("confirm");
    showToast(shopErrorMessage(error));
    try {
      await loadShopData(true);
    } catch {
      // 주문 오류 안내를 우선 유지합니다.
    }
  }
}

function renderGoalHistory() {
  const list = qs("#goalHistoryList");
  if (!list) return;

  const goals = state.classGoalHistory.length
    ? state.classGoalHistory
    : state.classGoal
      ? [state.classGoal]
      : [];
  list.innerHTML = "";
  if (!goals.length) {
    list.innerHTML = '<p class="empty-result">아직 기록된 공동 목표가 없습니다.</p>';
    return;
  }

  goals.forEach((goal) => {
    const progress = Math.max(0, Math.min(Number(goal.progress || 0), 100));
    const item = document.createElement("article");
    item.className = "goal-history-item";
    item.innerHTML = `
      <div class="goal-history-head">
        <strong>${escapeHtml(goal.title)}</strong>
        <span>${escapeHtml(goalStatusText(goal))}</span>
      </div>
      <div class="goal-progress compact" aria-hidden="true"><i style="--goal-progress: ${progress}%"></i></div>
      <div class="goal-history-meta">
        <span>${goal.currentPoints} / ${goal.targetPoints}P</span>
        <span>${goal.rewardName ? `보상 ${escapeHtml(goal.rewardName)}` : "보상 미입력"}</span>
      </div>
      <small>${escapeHtml(goal.updatedAt || goal.createdAt || "")}</small>
    `;
    list.appendChild(item);
  });
}

function detailStudent() {
  const selectedId = state.detailStudentId || qs("#detailStudent")?.value || students[0]?.studentId || "";
  return students.find((student) => student.studentId === selectedId) || students[0] || null;
}

function renderStudentDetail() {
  const card = qs("#studentDetailCard");
  if (!card) return;

  const student = detailStudent();
  if (!student) {
    const name = qs("#detailStudentName");
    if (!name) return;
    name.textContent = "학생";
    qs("#detailStudentPoints").textContent = "0P";
    qs("#detailStudentRank").textContent = "-";
    qs("#detailStudentLevel").textContent = "Lv.1";
    qs("#detailStudentTitle").textContent = "-";
    qs("#detailPointLogs").innerHTML = '<p class="empty-result">표시할 학생이 없습니다.</p>';
    qs("#detailPrivateNotices").innerHTML = '<p class="empty-result">표시할 학생이 없습니다.</p>';
    qs("#detailSurveyResponses").innerHTML = '<p class="empty-result">표시할 학생이 없습니다.</p>';
    return;
  }

  const studentId = student.studentId;
  qs("#detailStudentName").textContent = `${student.number}. ${student.name}`;
  qs("#detailStudentPoints").textContent = `${student.points}P`;
  qs("#detailStudentRank").textContent = student.rank ? `${student.rank}위` : "-";
  qs("#detailStudentLevel").textContent = student.level || "Lv.1";
  qs("#detailStudentTitle").textContent = student.title || "-";

  renderDetailPointLogs(studentId);
  renderDetailPrivateNotices(studentId);
  renderDetailSurveyResponses(studentId);
}

function renderDetailPointLogs(studentId) {
  const list = qs("#detailPointLogs");
  if (!list) return;
  const logs = state.pointLogs.filter((log) => log.studentId === studentId).slice(0, 5);
  list.innerHTML = "";
  if (!logs.length) {
    list.innerHTML = '<p class="empty-result">포인트 기록이 없습니다.</p>';
    return;
  }
  logs.forEach((log) => {
    const item = document.createElement("article");
    item.className = "detail-row";
    item.innerHTML = `
      <div>
        <strong>${escapeHtml(log.reason)}</strong>
        <small>${escapeHtml(log.date)}</small>
      </div>
      <b>${formatPointDelta(log.amount)}</b>
    `;
    list.appendChild(item);
  });
}

function renderDetailPrivateNotices(studentId) {
  const list = qs("#detailPrivateNotices");
  const count = qs("#detailPrivateNoticeCount");
  if (!list || !count) return;
  const notices = state.notices.filter((notice) => notice.scope === "private" && notice.targetStudentId === studentId);
  count.textContent = `${notices.length}개`;
  list.innerHTML = "";
  if (!notices.length) {
    list.innerHTML = '<p class="empty-result">개인 공지가 없습니다.</p>';
    return;
  }
  notices.slice(0, 5).forEach((notice) => {
    const item = document.createElement("article");
    item.className = "detail-row stacked";
    item.innerHTML = `
      <strong>${escapeHtml(notice.title)}</strong>
      <p>${escapeHtml(notice.body)}</p>
      <small>${escapeHtml(notice.time)}</small>
    `;
    list.appendChild(item);
  });
}

function renderDetailSurveyResponses(studentId) {
  const list = qs("#detailSurveyResponses");
  const status = qs("#detailSurveyStatus");
  if (!list || !status) return;

  const rows = state.polls.map((poll) => {
    const responses = state.surveyResponses.filter((response) => response.surveyId === poll.id && response.studentId === studentId);
    return { poll, responses };
  });
  const answered = rows.filter((row) => row.responses.length).length;
  status.textContent = `${answered}/${rows.length}개`;
  list.innerHTML = "";
  if (!rows.length) {
    list.innerHTML = '<p class="empty-result">생성된 설문이 없습니다.</p>';
    return;
  }

  rows.forEach(({ poll, responses }) => {
    const item = document.createElement("article");
    item.className = "detail-row stacked";
    let detail = "미응답";
    if (poll.type === "choice" && responses.length) {
      const latest = responses[0];
      detail = poll.options.find((option) => option.optionId === latest.optionId)?.text || "응답 완료";
    } else if (poll.type === "text" && responses.length) {
      const latest = [...responses].sort((a, b) => String(b.updatedAt || b.submittedAt).localeCompare(String(a.updatedAt || a.submittedAt)))[0];
      detail = `${responses.length}건 제출${latest?.textResponse ? ` · ${latest.textResponse}` : ""}`;
    }
    item.innerHTML = `
      <strong>${escapeHtml(poll.question)}</strong>
      <p>${escapeHtml(detail)}</p>
      <small>${poll.type === "text" ? "주관식" : "투표"}</small>
    `;
    list.appendChild(item);
  });
}

function renderAdminSelects() {
  const selects = [qs("#noticeTarget"), qs("#pointStudent"), qs("#titleStudent")];
  selects.forEach((select) => {
    select.innerHTML = "";
    students.forEach((student, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = student.name;
      select.appendChild(option);
    });
  });

  const detailSelect = qs("#detailStudent");
  if (detailSelect) {
    const previous = state.detailStudentId || detailSelect.value;
    detailSelect.innerHTML = "";
    students.forEach((student) => {
      const option = document.createElement("option");
      option.value = student.studentId || "";
      option.textContent = `${student.number}. ${student.name}`;
      detailSelect.appendChild(option);
    });
    const nextValue = students.some((student) => student.studentId === previous)
      ? previous
      : students[0]?.studentId || "";
    detailSelect.value = nextValue;
    state.detailStudentId = nextValue;
  }
  syncTitleField();
  renderStudentDetail();
}

function syncLoginButtonState() {
  const loginButton = qs("#loginButton");
  if (!loginButton) return;

  const waitingForStudents = state.role === "student" && students.length === 0;
  loginButton.disabled = waitingForStudents;
}

function renderStudentSelect() {
  const select = qs("#studentSelect");
  if (!select) return;

  const currentValue = select.value;
  select.innerHTML = "";

  if (!students.length) {
    const option = document.createElement("option");
    option.value = "";
    option.textContent = state.studentListStatus === "error" ? studentListErrorText : studentListLoadingText;
    select.appendChild(option);
    select.disabled = true;
    syncLoginButtonState();
    return;
  }

  select.disabled = false;
  students.forEach((student, index) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.dataset.studentId = student.studentId || "";
    option.textContent = student.name;
    select.appendChild(option);
  });
  if (currentValue && Number(currentValue) < students.length) {
    select.value = currentValue;
  }
  syncLoginButtonState();
}

function setAdminPanel(panel) {
  qsa(".admin-tab").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.adminTarget === panel);
  });
  qsa(".admin-panel").forEach((target) => {
    target.classList.toggle("is-active", target.dataset.adminPanel === panel);
  });
  if (panel === "goal") {
    syncClassGoalFields();
    renderGoalHistory();
  }
  if (panel === "student") {
    renderStudentDetail();
  }
}

function renderAll() {
  app.classList.toggle("teacher-mode", state.role === "teacher");
  app.classList.toggle("shop-enabled", state.role === "student" && state.shopAccess.visible);
  qs("#roleLabel").textContent = state.role === "teacher" ? "선생님 모드" : "학생 모드";
  renderHome();
  renderNotices();
  renderPoints();
  renderAvatarWorkshop();
  renderPolls();
  renderGallery();
  renderShop();
  renderGoalHistory();
  renderStudentDetail();
  renderPushStatus();
}

function syncTitleField() {
  const titleStudent = qs("#titleStudent");
  const titleText = qs("#titleText");
  if (!titleStudent || !titleText) return;

  const student = students[Number(titleStudent.value) || 0];
  titleText.value = student?.title || "";
}

function syncClassGoalFields() {
  const title = qs("#goalTitle");
  const targetPoints = qs("#goalTargetPoints");
  const rewardName = qs("#goalRewardName");
  const summary = qs("#goalCurrentSummary");
  if (!title || !targetPoints || !rewardName || !summary) return;

  const goal = state.classGoal;
  title.value = goal?.title || "";
  targetPoints.value = goal?.targetPoints || "";
  rewardName.value = goal?.rewardName || "";

  if (!goal || !goal.targetPoints) {
    summary.textContent = "아직 설정된 공동 목표가 없습니다.";
    renderGoalHistory();
    return;
  }

  summary.textContent = `현재 ${goal.currentPoints}P / 목표 ${goal.targetPoints}P · ${goal.remainingPoints > 0 ? `${goal.remainingPoints}P 남음` : "목표 달성"}`;
  renderGoalHistory();
}

async function addNotice() {
  const scope = qs("#noticeScope").value;
  const title = qs("#noticeTitle").value.trim();
  const body = qs("#noticeBody").value.trim();
  if (!title || !body) {
    showToast("제목과 내용을 입력해 주세요.");
    return;
  }

  if (state.apiToken) {
    try {
      const targetIndex = Number(qs("#noticeTarget").value);
      const dashboard = await apiRequest("addNotice", {
        token: state.apiToken,
        scope,
        title,
        body,
        targetStudentId: scope === "private" ? students[targetIndex]?.studentId : "",
      });
      applyTeacherPayload(dashboard);
      renderAll();
      showToast("공지 저장 완료");
      return;
    } catch (error) {
      showToast(error.message || "공지 저장에 실패했습니다.");
      return;
    }
  }

  state.notices.unshift({
    scope,
    title,
    body,
    time: "방금",
    target: scope === "private" ? Number(qs("#noticeTarget").value) : null,
    targetName: scope === "private" ? students[Number(qs("#noticeTarget").value)]?.name || "" : "",
    unread: true,
  });
  renderAll();
  showToast("공지가 등록되었습니다.");
}

async function addPoints() {
  const studentIndex = Number(qs("#pointStudent").value);
  const amount = Number(qs("#pointAmount").value);
  const reason = qs("#pointReason").value.trim();
  if (!amount || !reason) {
    showToast("포인트와 이유를 확인해 주세요.");
    return;
  }

  if (state.apiToken && students[studentIndex]?.studentId) {
    try {
      const dashboard = await apiRequest("addPoints", {
        token: state.apiToken,
        studentId: students[studentIndex].studentId,
        amount,
        reason,
      });
      applyTeacherPayload(dashboard);
      renderAll();
      showToast("포인트 저장 완료");
      return;
    } catch (error) {
      showToast(error.message || "포인트 저장에 실패했습니다.");
      return;
    }
  }

  students[studentIndex].points += amount;
  if (studentIndex === state.activeStudent) {
    state.history.unshift({ reason, amount, date: "방금" });
  }
  renderAll();
  showToast(`${students[studentIndex].name}님에게 ${amount}P를 반영했습니다.`);
}

async function updateStudentTitle() {
  const studentIndex = Number(qs("#titleStudent").value);
  const title = qs("#titleText").value.trim();
  if (!title) {
    showToast("칭호를 입력해 주세요.");
    return;
  }

  if (state.apiToken && students[studentIndex]?.studentId) {
    try {
      const dashboard = await apiRequest("updateStudentTitle", {
        token: state.apiToken,
        studentId: students[studentIndex].studentId,
        title,
      });
      applyTeacherPayload(dashboard);
      renderAll();
      syncTitleField();
      showToast("칭호 저장 완료");
      return;
    } catch (error) {
      showToast(error.message || "칭호 저장에 실패했습니다.");
      return;
    }
  }

  students[studentIndex].title = title;
  saveStudentProfiles();
  renderAll();
  syncTitleField();
  showToast(`${students[studentIndex].name}님의 칭호를 저장했습니다.`);
}

async function saveClassGoal(startNew = false) {
  const title = qs("#goalTitle").value.trim();
  const targetPoints = Number(qs("#goalTargetPoints").value);
  const rewardName = qs("#goalRewardName").value.trim();

  if (!title || !targetPoints || targetPoints < 1) {
    showToast("목표 이름과 목표 포인트를 확인해 주세요.");
    return;
  }

  if (startNew && state.classGoal && !confirm("현재 공동 목표를 히스토리에 보관하고 새 목표를 시작할까요?")) {
    return;
  }

  if (state.apiToken) {
    try {
      const dashboard = await apiRequest("updateClassGoal", {
        token: state.apiToken,
        goalId: state.classGoal?.goalId || "G001",
        title,
        targetPoints,
        rewardName,
        mode: startNew ? "new" : "update",
      });
      applyTeacherPayload(dashboard);
      renderAll();
      syncClassGoalFields();
      showToast(startNew ? "새 공동 목표 시작 완료" : "공동 목표 저장 완료");
      return;
    } catch (error) {
      showToast(error.message || "공동 목표 저장에 실패했습니다.");
      return;
    }
  }

  const currentPoints = students.reduce((sum, student) => sum + Number(student.points || 0), 0);
  if (startNew && state.classGoal) {
    state.classGoalHistory.unshift({
      ...state.classGoal,
      active: false,
      status: "closed",
      updatedAt: "방금",
    });
  }
  state.classGoal = classGoalFromApi({
    goalId: startNew ? `G${Date.now()}` : "G001",
    title,
    targetPoints,
    currentPoints,
    rewardName,
    active: true,
    updatedAt: "방금",
  });
  if (!startNew) {
    state.classGoalHistory = [state.classGoal, ...state.classGoalHistory.filter((goal) => goal.goalId !== state.classGoal.goalId)];
  } else {
    state.classGoalHistory.unshift(state.classGoal);
  }
  renderAll();
  syncClassGoalFields();
  showToast(startNew ? "새 공동 목표를 시작했습니다." : "공동 목표를 저장했습니다.");
}

function updateClassGoal() {
  saveClassGoal(false);
}

function startNewClassGoal() {
  saveClassGoal(true);
}

async function addPoll() {
  const type = qs("#pollType").value;
  const question = qs("#pollQuestion").value.trim();
  const options = qs("#pollOptions")
    .value.split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  if (!question) {
    showToast("질문을 입력해 주세요.");
    return;
  }

  if (type === "choice" && options.length < 2) {
    showToast("질문과 선택지 2개 이상을 입력해 주세요.");
    return;
  }

  if (state.apiToken) {
    try {
      const dashboard = await apiRequest("createSurvey", {
        token: state.apiToken,
        type,
        question,
        options,
      });
      applyTeacherPayload(dashboard);
      renderAll();
      showToast(type === "text" ? "주관식 설문 저장 완료" : "투표 저장 완료");
      return;
    } catch (error) {
      showToast(error.message || "설문 저장에 실패했습니다.");
      return;
    }
  }

  const newPoll =
    type === "text"
      ? {
          type,
          question,
          closes: "진행 중",
          responses: [],
        }
      : {
          type,
          question,
          closes: "진행 중",
          options: options.map((text) => ({ text, count: 0 })),
          selected: null,
          isSubmitting: false,
        };

  state.polls.unshift(newPoll);
  renderAll();
  showToast(type === "text" ? "주관식 설문이 열렸습니다." : "투표가 열렸습니다.");
}

function syncPollTypeFields() {
  const isChoice = qs("#pollType").value === "choice";
  qs(".poll-options-field").classList.toggle("is-hidden", !isChoice);
  qs("#addPollButton").textContent = isChoice ? "투표 열기" : "설문 열기";
}

async function submitTextSurvey(pollIndex) {
  const poll = state.polls[pollIndex];
  if (!poll || poll.type !== "text") return;

  const textarea = qs(`textarea[data-poll-index="${pollIndex}"]`);
  const text = textarea.value.trim();
  if (!text) {
    showToast("응답 내용을 입력해 주세요.");
    return;
  }

  if (state.apiToken && poll.id) {
    try {
      const home = await apiRequest("submitSurveyResponse", {
        token: state.apiToken,
        surveyId: poll.id,
        textResponse: text,
      });
      applyStudentPayload(home);
      renderAll();
      showToast("응답 저장 완료");
      return;
    } catch (error) {
      showToast(error.message || "응답 저장에 실패했습니다.");
      return;
    }
  }

  poll.responses.push({ student: state.activeStudent, text });
  renderPolls();
  showToast("주관식 응답이 추가되었습니다.");
}

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (char) => {
    return {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    }[char];
  });
}

qsa("[data-login-role]").forEach((button) => {
  button.addEventListener("click", () => setLoginRole(button.dataset.loginRole));
});

qs("#loginButton").addEventListener("click", () => withAppBusy(async () => {
  const loginButton = qs("#loginButton");
  loginButton.disabled = true;
  try {
    if (state.role === "teacher") {
      const data = await apiRequest("teacherLogin", {
        teacherCode: qs("#teacherCode").value.trim(),
      });
      state.apiToken = data.token;
      state.apiStudentId = "";
      applyTeacherPayload(data.dashboard);
      saveSession("teacher", data.token);
    } else {
      if (!students.length) {
        showToast("\uD559\uC0DD \uBA85\uB2E8\uC744 \uC544\uC9C1 \uBD88\uB7EC\uC624\uB294 \uC911\uC785\uB2C8\uB2E4.");
        return;
      }

      const selectedStudent = Number(qs("#studentSelect").value);
      const student = students[selectedStudent];
      const data = await apiRequest("studentLogin", {
        studentId: student?.studentId,
        number: student?.number,
        name: student?.name,
        password: qs("#studentPassword").value.trim(),
      });
      state.apiToken = data.token;
      state.apiStudentId = data.home?.student?.studentId || student?.studentId || "";
      applyStudentPayload(data.home);
      saveSession("student", data.token, state.apiStudentId);
    }

    setScreen("main");
    setTab("home");
    renderAll();
    return;
  } catch (error) {
    showToast(error.message || "로그인에 실패했습니다.");
    return;
  } finally {
    syncLoginButtonState();
  }

  if (state.role === "teacher" && qs("#teacherCode").value !== "1234") {
    showToast("교사용 코드를 확인해 주세요.");
    return;
  }

  const selectedStudent = Number(qs("#studentSelect").value);
  if (state.role === "student" && qs("#studentPassword").value !== students[selectedStudent].password) {
    showToast("학생 비밀번호를 확인해 주세요.");
    return;
  }

  state.activeStudent = selectedStudent;
  setScreen("main");
  setTab("home");
  renderAll();
}, "로그인 중입니다."));

qs("#logoutButton").addEventListener("click", () => {
  if (state.activeTab === "access") setTab("home");
  if (state.apiToken) {
    apiRequest("logout", { token: state.apiToken }).catch(() => {});
  }
  state.apiToken = "";
  state.apiStudentId = "";
  state.gallery = null;
  state.galleryStatus = "idle";
  state.galleryError = "";
  state.galleryActiveAlbumId = "";
  state.galleryActivePhotoId = "";
  resetShopState();
  clearSavedSession();
  disconnectPushIdentity();
  qs("#studentPassword").value = "";
  setScreen("login");
  showToast("로그아웃되었습니다.");
});

qsa("[data-tab-target]").forEach((button) => {
  button.addEventListener("click", () => setTab(button.dataset.tabTarget));
});

qsa("[data-jump-tab]").forEach((button) => {
  button.addEventListener("click", () => {
    setTab(button.dataset.jumpTab);
    if (button.dataset.adminPanel) {
      setAdminPanel(button.dataset.adminPanel);
    }
  });
});

qs("#shopSearchInput").addEventListener("input", (event) => {
  state.shop.search = event.target.value;
  renderShopProducts();
});

qs("#shopSortSelect").addEventListener("change", (event) => {
  state.shop.sort = event.target.value;
  renderShopProducts();
});

qs("#shopCategoryList").addEventListener("click", (event) => {
  const button = event.target.closest("[data-shop-category]");
  if (!button) return;
  state.shop.category = button.dataset.shopCategory;
  renderShopCategories();
  renderShopProducts();
});

qs("#shopProductGrid").addEventListener("click", (event) => {
  const button = event.target.closest("[data-shop-product-id]");
  if (!button) return;
  openShopProduct(button.dataset.shopProductId);
});

qs("#shopCartButton").addEventListener("click", openShopCart);
qsa("[data-shop-close]").forEach((button) => {
  button.addEventListener("click", () => closeShopOverlay(button.dataset.shopClose));
});
qs("#shopDetailDecrease").addEventListener("click", () => adjustShopDetailQuantity(-1));
qs("#shopDetailIncrease").addEventListener("click", () => adjustShopDetailQuantity(1));
qs("#shopAddToCartButton").addEventListener("click", addActiveShopProductToCart);
qs("#shopCartList").addEventListener("click", (event) => {
  const changeButton = event.target.closest("[data-shop-cart-change]");
  if (changeButton) {
    changeShopCartQuantity(changeButton.dataset.productId, Number(changeButton.dataset.shopCartChange));
    return;
  }
  const removeButton = event.target.closest("[data-shop-cart-remove]");
  if (removeButton) {
    removeShopCartItem(removeButton.dataset.shopCartRemove);
  }
});
qs("#shopCheckoutButton").addEventListener("click", openShopCheckoutConfirm);
qs("#shopConfirmCancel").addEventListener("click", () => closeShopOverlay("confirm"));
qs("#shopConfirmButton").addEventListener("click", () => withAppBusy(completeShopCheckout, "주문을 확인하고 있습니다."));

qs("#galleryRefreshButton").addEventListener("click", () => withAppBusy(() => loadGallery(true), "갤러리를 새로고침 중입니다."));

qs("#pushEnableButton").addEventListener("click", () => withAppBusy(async () => {
  try {
    await togglePushNotifications();
  } catch (error) {
    state.pushError = error?.message || "알림 설정에 실패했습니다.";
    renderPushStatus();
    showToast(state.pushError);
  }
}, "알림을 설정하는 중입니다."));

qs("#galleryAlbumList").addEventListener("click", (event) => {
  const button = event.target.closest("[data-gallery-album-id]");
  if (!button) return;
  selectGalleryAlbum(button.dataset.galleryAlbumId);
});

qs("#galleryPhotoList").addEventListener("click", (event) => {
  const button = event.target.closest("[data-gallery-photo-id]");
  if (!button) return;
  openGalleryPhoto(button.dataset.galleryPhotoId);
});

qs("#galleryLightboxClose").addEventListener("click", closeGalleryPhoto);
qs("#galleryLightboxPrev").addEventListener("click", () => moveGalleryPhoto(-1));
qs("#galleryLightboxNext").addEventListener("click", () => moveGalleryPhoto(1));

let gallerySwipeStartX = null;
let gallerySwipeStartY = null;
const galleryLightboxStage = qs("#galleryLightboxStage");
if (galleryLightboxStage) {
  galleryLightboxStage.addEventListener("touchstart", (event) => {
    if (event.touches.length !== 1) return;
    gallerySwipeStartX = event.touches[0].clientX;
    gallerySwipeStartY = event.touches[0].clientY;
  }, { passive: true });
  galleryLightboxStage.addEventListener("touchend", (event) => {
    if (gallerySwipeStartX === null || gallerySwipeStartY === null || !event.changedTouches.length) return;
    const deltaX = event.changedTouches[0].clientX - gallerySwipeStartX;
    const deltaY = event.changedTouches[0].clientY - gallerySwipeStartY;
    gallerySwipeStartX = null;
    gallerySwipeStartY = null;
    if (Math.abs(deltaX) < 48 || Math.abs(deltaX) <= Math.abs(deltaY)) return;
    moveGalleryPhoto(deltaX < 0 ? 1 : -1);
  }, { passive: true });
  galleryLightboxStage.addEventListener("touchcancel", () => {
    gallerySwipeStartX = null;
    gallerySwipeStartY = null;
  }, { passive: true });
}

const galleryVideoToggleButton = qs("#galleryVideoToggle");
if (galleryVideoToggleButton) {
  galleryVideoToggleButton.addEventListener("click", toggleGalleryVideo);
}

const galleryLightboxVideo = qs("#galleryLightboxVideo");
if (galleryLightboxVideo) {
  galleryLightboxVideo.addEventListener("click", toggleGalleryVideo);
}

qs("#galleryLightbox").addEventListener("click", (event) => {
  if (event.target === event.currentTarget) {
    closeGalleryPhoto();
  }
});

qs('[data-tab="gallery"]').addEventListener("contextmenu", (event) => {
  event.preventDefault();
});

qs('[data-tab="gallery"]').addEventListener("dragstart", (event) => {
  if (event.target.matches("img")) {
    event.preventDefault();
  }
});

window.addEventListener("keydown", (event) => {
  const lightbox = qs("#galleryLightbox");
  if (lightbox && !lightbox.hidden && event.key === "ArrowLeft") {
    moveGalleryPhoto(-1);
    return;
  }
  if (lightbox && !lightbox.hidden && event.key === "ArrowRight") {
    moveGalleryPhoto(1);
    return;
  }
  if (event.key === "Escape") {
    if (!qs("#shopConfirmOverlay").hidden) {
      closeShopOverlay("confirm");
      return;
    }
    if (!qs("#shopProductOverlay").hidden) {
      closeShopOverlay("product");
      return;
    }
    if (!qs("#shopCartOverlay").hidden) {
      closeShopOverlay("cart");
      return;
    }
    closeGalleryPhoto();
  }
});

qsa("[data-notice-filter]").forEach((button) => {
  button.addEventListener("click", () => {
    state.noticeFilter = button.dataset.noticeFilter;
    qsa("[data-notice-filter]").forEach((target) => {
      target.classList.toggle("is-active", target === button);
    });
    renderNotices();
  });
});

qsa(".admin-tab").forEach((button) => {
  button.addEventListener("click", () => setAdminPanel(button.dataset.adminTarget));
});

qs("#noticeScope").addEventListener("change", (event) => {
  qs(".private-target").classList.toggle("is-active", event.target.value === "private");
});

qs("#addNoticeButton").addEventListener("click", () => withAppBusy(addNotice, "공지 저장 중입니다."));
qs("#addPointButton").addEventListener("click", () => withAppBusy(addPoints, "포인트 저장 중입니다."));
qs("#pollType").addEventListener("change", syncPollTypeFields);
qs("#addPollButton").addEventListener("click", () => withAppBusy(addPoll, "설문 저장 중입니다."));
qs("#titleStudent").addEventListener("change", syncTitleField);
qs("#updateTitleButton").addEventListener("click", () => withAppBusy(updateStudentTitle, "칭호 저장 중입니다."));
qs("#updateClassGoalButton").addEventListener("click", () => withAppBusy(updateClassGoal, "공동 목표 저장 중입니다."));
qs("#startNewGoalButton").addEventListener("click", () => withAppBusy(startNewClassGoal, "새 공동 목표를 시작하는 중입니다."));
qs("#detailStudent").addEventListener("change", (event) => {
  state.detailStudentId = event.target.value;
  renderStudentDetail();
});

qs("#pollList").addEventListener("click", async (event) => {
  const submitButton = event.target.closest(".survey-submit");
  if (submitButton) {
    withAppBusy(() => submitTextSurvey(Number(submitButton.dataset.pollIndex)), "응답 저장 중입니다.");
    return;
  }

  const button = event.target.closest(".option-button");
  if (!button) return;

  const pollIndex = Number(button.dataset.pollIndex);
  const optionIndex = Number(button.dataset.optionIndex);
  const poll = state.polls[pollIndex];
  const optionId = button.dataset.optionId;
  if (!poll || poll.isSubmitting) return;

  if (poll.selected === optionIndex) {
    showToast("이미 선택한 항목입니다.");
    return;
  }

  if (state.apiToken && poll?.id && optionId) {
    await withAppBusy(async () => {
      poll.isSubmitting = true;
      renderPolls();
      try {
        const home = await apiRequest("submitSurveyResponse", {
          token: state.apiToken,
          surveyId: poll.id,
          optionId,
        });
        applyStudentPayload(home);
        renderAll();
        showToast("응답 저장 완료");
        return;
      } catch (error) {
        poll.isSubmitting = false;
        renderPolls();
        showToast(error.message || "응답 저장에 실패했습니다.");
        return;
      }
    }, "응답 저장 중입니다.");
    return;
  }

  if (poll.selected !== null) {
    poll.options[poll.selected].count -= 1;
  }
  poll.selected = optionIndex;
  poll.options[optionIndex].count += 1;
  renderPolls();
  showToast("응답이 반영되었습니다.");
});

async function handleAvatarItemSelect(event) {
  const button = event.target.closest("[data-avatar-item]");
  if (!button) return;

  const student = students[state.activeStudent];
  const category = button.dataset.avatarCategory;
  const itemsByCategory = {
    base: avatarBases,
    clothing: avatarClothing,
    background: avatarBackgrounds,
  };
  const items = itemsByCategory[category] || [];
  const item = items.find((entry) => entry.id === button.dataset.avatarItem);
  if (!item) return;

  if ((item.min || 0) > student.points) {
    showToast(`${item.name}까지 ${item.min - student.points}P 남았어요.`);
    return;
  }

  if (state.apiToken) {
    const nextAvatar = {
      baseId: category === "base" ? item.id : student.avatar.base,
      clothingId: category === "clothing" ? item.id : student.avatar.clothing,
      backgroundId: category === "background" ? item.id : student.avatar.background,
    };
    try {
      const home = await apiRequest("updateAvatar", {
        token: state.apiToken,
        ...nextAvatar,
      });
      applyStudentPayload(home);
      renderAll();
      showToast(`${item.name} 적용 완료`);
      return;
    } catch (error) {
      showToast(error.message || "아바타 저장에 실패했습니다.");
      return;
    }
  }

  if (category === "base") {
    student.avatar.base = item.id;
  } else if (category === "clothing") {
    student.avatar.clothing = item.id;
  } else if (category === "background") {
    student.avatar.background = item.id;
  }
  saveAvatarChoices();
  renderAll();
  showToast(`${item.name}을 적용했습니다.`);
}

qs("#baseList").addEventListener("click", (event) => withAppBusy(() => handleAvatarItemSelect(event), "아바타 저장 중입니다."));
qs("#clothingList").addEventListener("click", (event) => withAppBusy(() => handleAvatarItemSelect(event), "아바타 저장 중입니다."));
qs("#backgroundList").addEventListener("click", (event) => withAppBusy(() => handleAvatarItemSelect(event), "아바타 저장 중입니다."));

installNetworkLock();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js", { updateViaCache: "none" })
      .then((registration) => registration.update())
      .catch(() => {});
  });
}

renderStudentSelect();
renderAdminSelects();
syncPollTypeFields();

async function initApp() {
  if (navigator.onLine === false) return;

  const restored = await restoreSavedSession();
  if (!restored) {
    loadPublicData();
  }
}

initApp();
