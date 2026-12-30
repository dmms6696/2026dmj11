const HEADER_ROW = 4;
const FIRST_DATA_ROW = HEADER_ROW + 1;
const SESSION_TTL_SECONDS = 6 * 60 * 60;
const DEFAULT_TIMEZONE = "Asia/Seoul";
const DEFAULT_GALLERY_ROOT_FOLDER_ID = "1JJsSQX4QAI3YjKDljieR6Le_N38vrRAA";
const DEFAULT_GALLERY_WARNING = "이 갤러리의 사진과 영상은 동명중 1-1 학급 구성원만 보기 위한 자료입니다. 저장, 캡처, 외부 공유를 하지 말아 주세요.";
const GALLERY_CACHE_SECONDS = 5 * 60;
const ONESIGNAL_API_URL = "https://api.onesignal.com/notifications?c=push";
const PUSH_APP_ID_PROPERTY = "ONESIGNAL_APP_ID";
const PUSH_API_KEY_PROPERTY = "ONESIGNAL_REST_API_KEY";
const PUSH_APP_URL_PROPERTY = "CLASSROOM_APP_URL";
const PUSH_IDENTITY_SECRET_PROPERTY = "PUSH_IDENTITY_SECRET";
const GALLERY_FOLDER_STATE_PROPERTY = "PUSH_GALLERY_FOLDER_IDS";
const AVATAR_UNLOCK_STATE_PREFIX = "PUSH_AVATAR_UNLOCKS:";
const SCHEDULED_NOTIFICATION_HANDLER = "checkScheduledNotifications";
const SHOP_DEFAULT_TITLE = "POINT MARKET";
let requestCache_ = {};

function doGet(e) {
  return handleRequest_(e, "GET");
}

function doPost(e) {
  return handleRequest_(e, "POST");
}

function doOptions(e) {
  return json_({
    ok: true,
    data: {
      message: "Use POST with text/plain JSON to avoid browser preflight.",
    },
  });
}

function setupCheck() {
  const data = pingData_();
  Logger.log(JSON.stringify(data, null, 2));
  return data;
}

function authorizeGalleryAccess() {
  const data = galleryData_();
  Logger.log(JSON.stringify({
    rootFolderName: data.rootFolderName,
    albumCount: data.albums.length,
    updatedAt: data.updatedAt,
  }, null, 2));
  return data;
}

function setupPushNotifications() {
  requestCache_ = {};
  const config = privatePushConfig_();
  if (!config.appId || !config.apiKey) {
    throw appError_("PUSH_CONFIG_REQUIRED", "Set ONESIGNAL_APP_ID and ONESIGNAL_REST_API_KEY in Script Properties first.");
  }

  pushIdentitySecret_();
  seedGalleryFolderState_();
  seedAvatarUnlockState_();

  ScriptApp.getProjectTriggers()
    .filter((trigger) => trigger.getHandlerFunction() === SCHEDULED_NOTIFICATION_HANDLER)
    .forEach((trigger) => ScriptApp.deleteTrigger(trigger));
  ScriptApp.newTrigger(SCHEDULED_NOTIFICATION_HANDLER).timeBased().everyMinutes(5).create();

  const result = {
    configured: true,
    appId: config.appId,
    appUrl: config.appUrl,
    scheduledHandler: SCHEDULED_NOTIFICATION_HANDLER,
    intervalMinutes: 5,
  };
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

function setupShopSchema() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    throw appError_("SHOP_BUSY", "잠시 후 다시 실행해 주세요.");
  }
  try {
    return setupShopSchemaLocked_();
  } finally {
    lock.releaseLock();
  }
}

function setupShopSchemaLocked_() {
  requestCache_ = {};
  const sheets = [
    {
      name: "ShopProducts",
      title: "Point Market Products",
      description: "포인트 마켓 상품과 최초 재고를 관리합니다.",
      headers: [
        "product_id", "category", "name", "description", "price_points", "stock_qty",
        "max_per_student", "badge", "image_url", "active", "visibility", "sort_order",
      ],
    },
    {
      name: "ShopWallets",
      title: "Point Market Wallets",
      description: "학생별 쇼핑 전용 예산을 관리합니다. 기존 누적 포인트와는 독립적입니다.",
      headers: ["student_id", "budget_points", "active", "memo", "updated_at"],
    },
    {
      name: "ShopOrders",
      title: "Point Market Orders",
      description: "포인트 마켓 주문 상품별 기록입니다.",
      headers: [
        "order_item_id", "order_id", "student_id", "product_id", "product_name_snapshot",
        "quantity", "unit_price_points", "total_points", "status", "created_at", "fulfilled_at", "memo",
      ],
    },
  ];

  sheets.forEach((definition) => ensureShopSheet_(definition));
  requestCache_ = {};
  const settingsAdded = ensureShopSettings_();
  const productsAdded = seedShopProducts_();
  const walletAdded = seedShopTestWallet_();
  SpreadsheetApp.flush();

  const result = {
    configured: true,
    sheets: sheets.map((definition) => definition.name),
    settingsAdded,
    productsAdded,
    walletAdded,
  };
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

function snapshotShopWalletsFromCurrentPoints() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    throw appError_("SHOP_BUSY", "Shop wallet snapshot is already running.");
  }

  try {
    requestCache_ = {};
    const existingOrders = shopOrders_().filter((order) => order.status !== "cancelled");
    if (existingOrders.length) {
      throw appError_(
        "SHOP_ORDERS_EXIST",
        "Existing shop orders were found. Wallet budgets were not changed. Cancel or archive the test orders before taking a final snapshot."
      );
    }

    const now = nowString_();
    let inserted = 0;
    let updated = 0;
    activeStudentRows_().forEach((studentRow) => {
      const studentId = rowText_(studentRow, "student_id");
      const fields = {
        budget_points: totalPoints_(studentRow.record),
        active: "Y",
        memo: `최종 포인트 스냅샷 ${now}`,
        updated_at: now,
      };
      const walletRow = findRowByField_("ShopWallets", "student_id", studentId);
      if (walletRow) {
        setRecordFields_("ShopWallets", walletRow.rowNumber, fields);
        updated += 1;
      } else {
        appendRecord_("ShopWallets", { student_id: studentId, ...fields });
        inserted += 1;
      }
    });
    SpreadsheetApp.flush();
    const result = { snapshotted: true, inserted, updated, completedAt: now };
    Logger.log(JSON.stringify(result, null, 2));
    return result;
  } finally {
    lock.releaseLock();
  }
}

function ensureShopSheet_(definition) {
  let sheet = ss_().getSheetByName(definition.name);
  if (!sheet) {
    sheet = ss_().insertSheet(definition.name);
  }
  if (sheet.getMaxColumns() < definition.headers.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), definition.headers.length - sheet.getMaxColumns());
  }

  if (!text_(sheet.getRange(1, 1).getDisplayValue())) {
    sheet.getRange(1, 1).setValue(definition.title);
  }
  if (!text_(sheet.getRange(2, 1).getDisplayValue())) {
    sheet.getRange(2, 1).setValue(definition.description);
  }

  const lastColumn = Math.max(sheet.getLastColumn(), definition.headers.length);
  const existingHeaders = sheet.getRange(HEADER_ROW, 1, 1, lastColumn).getDisplayValues()[0].map(text_);
  if (!existingHeaders.some(Boolean)) {
    sheet.getRange(HEADER_ROW, 1, 1, definition.headers.length).setValues([definition.headers]);
  } else {
    const missing = definition.headers.filter((header) => existingHeaders.indexOf(header) === -1);
    if (missing.length) {
      const firstEmptyColumn = existingHeaders.reduce((last, header, index) => header ? index + 2 : last, 1);
      if (sheet.getMaxColumns() < firstEmptyColumn + missing.length - 1) {
        sheet.insertColumnsAfter(sheet.getMaxColumns(), firstEmptyColumn + missing.length - 1 - sheet.getMaxColumns());
      }
      sheet.getRange(HEADER_ROW, firstEmptyColumn, 1, missing.length).setValues([missing]);
    }
  }

  sheet.setFrozenRows(HEADER_ROW);
  sheet.getRange(HEADER_ROW, 1, 1, Math.max(sheet.getLastColumn(), definition.headers.length))
    .setFontWeight("bold")
    .setBackground("#e9f7f2");
}

function ensureShopSettings_() {
  const definitions = [
    ["shop_mode", "test", "쇼핑몰 공개 모드: off / test / all"],
    ["shop_test_student_id", "S16", "테스트 모드에서 접근 가능한 학생 ID"],
    ["shop_open", "Y", "포인트 마켓 구매 가능 여부"],
    ["shop_title", SHOP_DEFAULT_TITLE, "쇼핑몰 표시 이름"],
  ];
  let added = 0;
  definitions.forEach(([key, value, description]) => {
    if (!findRowByField_("Settings", "key", key)) {
      appendRecord_("Settings", { key, value, description });
      added += 1;
    }
  });
  return added;
}

function seedShopProducts_() {
  if (table_("ShopProducts").rows.length) return 0;
  const products = [
    ["TEST01", "간식", "TEST ITEM 01", "상품 표시와 일반 구매를 확인하는 테스트 상품입니다.", 100, 8, 0, "NEW", "", "Y", "test", 10],
    ["TEST02", "문구", "TEST ITEM 02", "1인 구매 제한을 확인하는 테스트 상품입니다.", 180, 5, 1, "", "", "Y", "test", 20],
    ["TEST03", "랜덤", "TEST ITEM 03", "재고가 한 개일 때 주문 처리를 확인합니다.", 250, 1, 1, "LIMITED", "", "Y", "test", 30],
    ["TEST04", "리미티드", "TEST ITEM 04", "품절 상태 표시를 확인하는 테스트 상품입니다.", 300, 0, 1, "SOLD OUT", "", "Y", "test", 40],
    ["TEST05", "간식", "TEST ITEM 05", "낮은 포인트 가격 정렬을 확인합니다.", 50, 20, 4, "BEST", "", "Y", "test", 50],
    ["TEST06", "문구", "TEST ITEM 06 LONG NAME", "긴 상품명과 잔액 부족 상태를 확인하는 고가 테스트 상품입니다.", 1200, 3, 1, "", "", "Y", "test", 60],
  ];
  products.forEach((values) => appendRecord_("ShopProducts", {
    product_id: values[0],
    category: values[1],
    name: values[2],
    description: values[3],
    price_points: values[4],
    stock_qty: values[5],
    max_per_student: values[6],
    badge: values[7],
    image_url: values[8],
    active: values[9],
    visibility: values[10],
    sort_order: values[11],
  }));
  return products.length;
}

function seedShopTestWallet_() {
  if (findRowByField_("ShopWallets", "student_id", "S16")) return 0;
  appendRecord_("ShopWallets", {
    student_id: "S16",
    budget_points: 1000,
    active: "Y",
    memo: "쇼핑몰 개발 테스트용",
    updated_at: nowString_(),
  });
  return 1;
}

function checkScheduledNotifications() {
  requestCache_ = {};
  const result = {
    gallery: checkGalleryFolderNotifications_(),
    avatarUnlocks: checkAvatarUnlockNotifications_(),
    checkedAt: nowString_(),
  };
  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

function handleRequest_(e, method) {
  requestCache_ = {};
  try {
    const req = parseRequest_(e);
    const action = text_(req.action || "ping");
    const data = route_(action, req, method);
    return json_({ ok: true, data });
  } catch (error) {
    return json_({
      ok: false,
      error: {
        code: error.code || "SERVER_ERROR",
        message: error.message || String(error),
      },
    });
  }
}

function route_(action, req, method) {
  switch (action) {
    case "ping":
      return pingData_();
    case "getPublicData":
      return getPublicData_();
    case "studentLogin":
      return studentLogin_(req);
    case "teacherLogin":
      return teacherLogin_(req);
    case "getStudentHome":
      return getStudentHome_(req);
    case "getTeacherDashboard":
      return getTeacherDashboard_(req);
    case "getAccessReport":
      return accessReport_(req);
    case "studentResume":
      requireStudent_(req.token);
      return { ok: true };
    case "getGallery":
      return getGallery_(req);
    case "getShopData":
      return getShopData_(req);
    case "placeShopOrder":
      return placeShopOrder_(req);
    case "updateAvatar":
      return updateAvatar_(req);
    case "submitSurveyResponse":
      return submitSurveyResponse_(req);
    case "addNotice":
      return addNotice_(req);
    case "manageNotice":
      return manageNotice_(req);
    case "addPoints":
      return addPoints_(req);
    case "updateStudentTitle":
      return updateStudentTitle_(req);
    case "createSurvey":
      return createSurvey_(req);
    case "updateClassGoal":
      return updateClassGoal_(req);
    case "logout":
      return logout_(req);
    default:
      throw appError_("UNKNOWN_ACTION", `Unknown action: ${action}`);
  }
}

function parseRequest_(e) {
  const req = {};
  if (e && e.parameter) {
    Object.keys(e.parameter).forEach((key) => {
      req[key] = e.parameter[key];
    });
  }

  if (e && e.postData && e.postData.contents) {
    const raw = e.postData.contents;
    try {
      const body = JSON.parse(raw);
      Object.keys(body).forEach((key) => {
        req[key] = body[key];
      });
    } catch (error) {
      req.rawBody = raw;
    }
  }

  return req;
}

function pingData_() {
  return {
    app: "Classroom HQ API",
    spreadsheetName: ss_().getName(),
    time: nowString_(),
    timezone: timezone_(),
  };
}

function getPublicData_() {
  return {
    settings: publicSettings_(),
    students: activeStudentRows_().map((row) => publicStudent_(row.record)),
    classGoal: classGoal_(),
    pushConfig: publicPushConfig_(),
  };
}

function getGallery_(req) {
  const session = requireSession_(req.token);
  if (session.type === "student") {
    const row = findStudentRowById_(session.subjectId);
    if (!row || !isTruthy_(row.record.active)) {
      throw appError_("STUDENT_SESSION_INVALID", "Student session is no longer valid.");
    }
  }
  return galleryData_();
}

function studentLogin_(req) {
  const login = text_(req.studentId || req.student_id || req.number || req.name);
  const password = text_(req.password || req.passwordCode || req.password_code);
  if (!login || !password) {
    throw appError_("LOGIN_REQUIRED", "Student login and password are required.");
  }

  const row = findStudentForLogin_(login);
  if (!row || !isTruthy_(row.record.active)) {
    throw appError_("STUDENT_NOT_FOUND", "Student was not found or is inactive.");
  }

  const expected = rowText_(row, "password_code");
  if (password !== expected) {
    throw appError_("INVALID_PASSWORD", "Student password is incorrect.");
  }

  const studentId = rowText_(row, "student_id");
  const token = createSession_("student", studentId);
  return {
    token,
    home: studentPayload_(studentId),
  };
}

function teacherLogin_(req) {
  const teacherCode = text_(req.teacherCode || req.teacher_code || req.password);
  if (!teacherCode) {
    throw appError_("TEACHER_CODE_REQUIRED", "Teacher code is required.");
  }

  const settings = settings_();
  if (teacherCode !== text_(settings.teacher_code)) {
    throw appError_("INVALID_TEACHER_CODE", "Teacher code is incorrect.");
  }

  const token = createSession_("teacher", "teacher");
  return {
    token,
    dashboard: teacherPayload_(),
  };
}

function getStudentHome_(req) {
  const auth = requireStudent_(req.token);
  return studentPayload_(auth.studentId);
}

function getTeacherDashboard_(req) {
  requireTeacher_(req.token);
  return teacherPayload_();
}

function getShopData_(req) {
  const auth = requireStudent_(req.token);
  requireShopAccess_(auth.studentId, false);
  return shopDataForStudent_(auth.studentId);
}

function placeShopOrder_(req) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    throw appError_("SHOP_BUSY", "다른 주문을 처리하고 있어요. 잠시 후 다시 시도해 주세요.");
  }

  try {
    requestCache_ = {};
    const auth = requireStudent_(req.token);
    requireShopAccess_(auth.studentId, true);
    return placeShopOrderLocked_(auth.studentId, req);
  } finally {
    lock.releaseLock();
  }
}

function placeShopOrderLocked_(studentId, req) {
  const rawItems = Array.isArray(req.items) ? req.items : [];
  if (!rawItems.length) {
    throw appError_("SHOP_CART_EMPTY", "장바구니에 상품을 먼저 담아 주세요.");
  }

  const quantities = Object.create(null);
  rawItems.forEach((item) => {
    const productId = text_(item && (item.productId || item.product_id));
    const quantity = Number(item && item.quantity);
    if (!productId || !Number.isSafeInteger(quantity) || quantity <= 0) {
      throw appError_("SHOP_INVALID_QUANTITY", "상품 수량을 다시 확인해 주세요.");
    }
    quantities[productId] = (quantities[productId] || 0) + quantity;
    if (!Number.isSafeInteger(quantities[productId])) {
      throw appError_("SHOP_INVALID_QUANTITY", "상품 수량을 다시 확인해 주세요.");
    }
  });

  const access = requireShopAccess_(studentId, true);
  const mode = access.testMode ? "test" : "all";
  const products = shopProducts_();
  const productById = Object.create(null);
  products.forEach((product) => {
    productById[product.productId] = product;
  });
  const orders = shopOrders_();
  const activeOrders = orders.filter((order) => order.status !== "cancelled");
  const walletRow = shopWalletRow_(studentId);
  if (!walletRow || !walletRow.active) {
    throw appError_("SHOP_WALLET_MISSING", "쇼핑 포인트가 아직 설정되지 않았습니다.");
  }

  const checkoutId = text_(req.checkoutId || req.checkout_id).slice(0, 80);
  const checkoutMemo = checkoutId ? `checkout:${checkoutId}` : "";
  if (checkoutMemo) {
    const previous = orders.find((order) => order.studentId === studentId && order.memo === checkoutMemo);
    if (previous) {
      return shopDataForStudent_(studentId);
    }
  }

  const validated = [];
  let checkoutTotal = 0;
  Object.keys(quantities).forEach((productId) => {
    const product = productById[productId];
    if (!product || !product.active || !shopProductVisibleInMode_(product, mode)) {
      throw appError_("SHOP_PRODUCT_UNAVAILABLE", "현재 구매할 수 없는 상품이 포함되어 있어요.");
    }

    const quantity = quantities[productId];
    const soldQty = activeOrders
      .filter((order) => order.productId === productId)
      .reduce((sum, order) => sum + order.quantity, 0);
    const purchasedQty = activeOrders
      .filter((order) => order.studentId === studentId && order.productId === productId)
      .reduce((sum, order) => sum + order.quantity, 0);
    const remainingStock = product.stockQty - soldQty;
    if (quantity > remainingStock) {
      throw appError_("SHOP_OUT_OF_STOCK", "앗, 방금 재고가 부족해졌어요. 장바구니를 다시 확인해 주세요.");
    }
    if (product.maxPerStudent > 0 && purchasedQty + quantity > product.maxPerStudent) {
      throw appError_(
        "SHOP_LIMIT_EXCEEDED",
        `이 상품은 1인당 최대 ${product.maxPerStudent}개까지 구매할 수 있어요.`
      );
    }

    const totalPoints = product.pricePoints * quantity;
    checkoutTotal += totalPoints;
    if (!Number.isSafeInteger(checkoutTotal) || checkoutTotal < 0) {
      throw appError_("SHOP_PRODUCT_UNAVAILABLE", "상품 포인트 설정을 확인해 주세요.");
    }
    validated.push({ product, quantity, totalPoints });
  });

  const spentPoints = activeOrders
    .filter((order) => order.studentId === studentId)
    .reduce((sum, order) => sum + order.totalPoints, 0);
  const remainingPoints = walletRow.budgetPoints - spentPoints;
  if (checkoutTotal > remainingPoints) {
    throw appError_("SHOP_INSUFFICIENT_POINTS", "쇼핑 포인트가 부족해요.");
  }

  const createdAt = nowString_();
  const orderId = `SO-${Utilities.formatDate(new Date(), timezone_(), "yyyyMMddHHmmss")}-${Utilities.getUuid().slice(0, 8)}`;
  const orderRecords = validated.map(({ product, quantity, totalPoints }) => ({
    order_item_id: `SOI-${Utilities.getUuid()}`,
    order_id: orderId,
    student_id: studentId,
    product_id: product.productId,
    product_name_snapshot: product.name,
    quantity,
    unit_price_points: product.pricePoints,
    total_points: totalPoints,
    status: "ordered",
    created_at: createdAt,
    fulfilled_at: "",
    memo: checkoutMemo,
  }));

  const orderTable = table_("ShopOrders");
  const rowValues = orderRecords.map((record) => orderTable.headers.map((header) => (
    Object.prototype.hasOwnProperty.call(record, header) ? record[header] : ""
  )));
  const nextRow = Math.max(orderTable.sheet.getLastRow() + 1, FIRST_DATA_ROW);
  orderTable.sheet.getRange(nextRow, 1, rowValues.length, orderTable.headers.length).setValues(rowValues);
  SpreadsheetApp.flush();
  requestCache_ = {};
  return shopDataForStudent_(studentId);
}

function shopAccessForStudent_(studentId) {
  const settings = settings_();
  const mode = ["off", "test", "all"].includes(text_(settings.shop_mode).toLowerCase())
    ? text_(settings.shop_mode).toLowerCase()
    : "off";
  const testerId = text_(settings.shop_test_student_id);
  const visible = mode === "all" || (mode === "test" && text_(studentId) === testerId);
  return {
    visible,
    open: visible && isTruthy_(settings.shop_open),
    title: text_(settings.shop_title || SHOP_DEFAULT_TITLE),
    testMode: visible && mode === "test",
  };
}

function requireShopAccess_(studentId, requireOpen) {
  const access = shopAccessForStudent_(studentId);
  if (!access.visible) {
    throw appError_("SHOP_NOT_AVAILABLE", "현재 이용할 수 없는 메뉴입니다.");
  }
  if (requireOpen && !access.open) {
    throw appError_("SHOP_CLOSED", "현재 포인트 마켓은 구매 시간이 아닙니다.");
  }
  return access;
}

function shopProductVisibleInMode_(product, mode) {
  const visibility = text_(product.visibility).toLowerCase();
  if (mode === "test") {
    return visibility === "test" || visibility === "all";
  }
  return mode === "all" && visibility === "all";
}

function shopProducts_() {
  return table_("ShopProducts").rows.map((row) => ({
    productId: rowText_(row, "product_id"),
    category: text_(row.record.category),
    name: text_(row.record.name),
    description: text_(row.record.description),
    pricePoints: Math.max(0, Math.floor(toNumber_(row.record.price_points))),
    stockQty: Math.max(0, Math.floor(toNumber_(row.record.stock_qty))),
    maxPerStudent: Math.max(0, Math.floor(toNumber_(row.record.max_per_student))),
    badge: text_(row.record.badge),
    imageUrl: text_(row.record.image_url),
    active: isTruthy_(row.record.active),
    visibility: text_(row.record.visibility).toLowerCase(),
    sortOrder: toNumber_(row.record.sort_order),
  }));
}

function shopOrders_() {
  return table_("ShopOrders").rows.map((row) => ({
    orderItemId: rowText_(row, "order_item_id"),
    orderId: rowText_(row, "order_id"),
    studentId: rowText_(row, "student_id"),
    productId: rowText_(row, "product_id"),
    productName: text_(row.record.product_name_snapshot),
    quantity: Math.max(0, Math.floor(toNumber_(row.record.quantity))),
    unitPricePoints: Math.max(0, Math.floor(toNumber_(row.record.unit_price_points))),
    totalPoints: Math.max(0, Math.floor(toNumber_(row.record.total_points))),
    status: text_(row.record.status || "ordered").toLowerCase(),
    createdAt: displayDate_(row.record.created_at),
    fulfilledAt: displayDate_(row.record.fulfilled_at),
    memo: text_(row.record.memo),
  }));
}

function shopWalletRow_(studentId) {
  const row = findRowByField_("ShopWallets", "student_id", studentId);
  if (!row) return null;
  return {
    studentId: rowText_(row, "student_id"),
    budgetPoints: Math.max(0, Math.floor(toNumber_(row.record.budget_points))),
    active: isTruthy_(row.record.active),
    updatedAt: displayDate_(row.record.updated_at),
  };
}

function shopDataForStudent_(studentId) {
  const access = requireShopAccess_(studentId, false);
  const mode = access.testMode ? "test" : "all";
  const orders = shopOrders_();
  const activeOrders = orders.filter((order) => order.status !== "cancelled");
  const studentOrders = orders
    .filter((order) => order.studentId === studentId)
    .sort((a, b) => compareDesc_(a.createdAt, b.createdAt));
  const spentPoints = activeOrders
    .filter((order) => order.studentId === studentId)
    .reduce((sum, order) => sum + order.totalPoints, 0);
  const walletRow = shopWalletRow_(studentId);
  const wallet = walletRow && walletRow.active
    ? {
        budgetPoints: walletRow.budgetPoints,
        spentPoints,
        remainingPoints: walletRow.budgetPoints - spentPoints,
        updatedAt: walletRow.updatedAt,
      }
    : null;

  const products = shopProducts_()
    .filter((product) => product.active && shopProductVisibleInMode_(product, mode))
    .map((product) => {
      const soldQty = activeOrders
        .filter((order) => order.productId === product.productId)
        .reduce((sum, order) => sum + order.quantity, 0);
      const purchasedQty = activeOrders
        .filter((order) => order.studentId === studentId && order.productId === product.productId)
        .reduce((sum, order) => sum + order.quantity, 0);
      return {
        ...product,
        remainingStock: Math.max(product.stockQty - soldQty, 0),
        purchasedQty,
      };
    })
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

  return {
    access,
    wallet,
    products,
    orders: studentOrders.map((order) => ({
      orderItemId: order.orderItemId,
      orderId: order.orderId,
      productId: order.productId,
      productName: order.productName,
      quantity: order.quantity,
      unitPricePoints: order.unitPricePoints,
      totalPoints: order.totalPoints,
      status: order.status,
      createdAt: order.createdAt,
      fulfilledAt: order.fulfilledAt,
    })),
  };
}

function updateAvatar_(req) {
  const auth = requireStudent_(req.token);
  const studentRow = auth.row;
  const points = totalPoints_(studentRow.record);

  const baseId = text_(req.baseId || req.avatarBaseId || req.avatar_base_id || rowText_(studentRow, "avatar_base_id") || "boy");
  const clothingId = text_(req.clothingId || req.clothingItemId || req.clothing_item_id || rowText_(studentRow, "clothing_item_id") || "basic");
  const backgroundId = text_(req.backgroundId || req.backgroundItemId || req.background_item_id || rowText_(studentRow, "background_item_id") || "basic-bg");
  assertAvatarChoice_(baseId, "base", points);
  assertAvatarChoice_(clothingId, "clothing", points);
  assertAvatarChoice_(backgroundId, "background", points);

  setRecordFields_("Students", studentRow.rowNumber, {
    avatar_base_id: baseId,
    clothing_item_id: clothingId,
    background_item_id: backgroundId,
  });

  SpreadsheetApp.flush();
  return studentPayload_(auth.studentId);
}

function submitSurveyResponse_(req) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(10000)) {
    throw appError_("REQUEST_BUSY", "Another survey response is being saved. Please try again.");
  }
  try {
    return submitSurveyResponseLocked_(req);
  } finally {
    lock.releaseLock();
  }
}

function submitSurveyResponseLocked_(req) {
  const auth = requireStudent_(req.token);
  const studentId = auth.studentId;
  const surveyId = text_(req.surveyId || req.survey_id);
  if (!surveyId) {
    throw appError_("SURVEY_ID_REQUIRED", "Survey ID is required.");
  }

  const surveyRow = findRowByField_("Surveys", "survey_id", surveyId);
  if (!surveyRow || text_(surveyRow.record.status).toLowerCase() !== "open") {
    throw appError_("SURVEY_CLOSED", "Survey is not open.");
  }
  if (!isWithinDateWindow_(surveyRow.record.opens_at, surveyRow.record.closes_at)) {
    throw appError_("SURVEY_NOT_AVAILABLE", "Survey is outside its open period.");
  }

  const type = text_(surveyRow.record.type).toLowerCase() === "text" ? "text" : "choice";
  const existing = type === "choice" ? findSurveyResponse_(surveyId, studentId) : null;

  let optionId = "";
  let textResponse = "";
  if (type === "choice") {
    optionId = text_(req.optionId || req.option_id);
    if (!optionId) {
      throw appError_("OPTION_REQUIRED", "Choice survey requires an option ID.");
    }
    assertSurveyOption_(surveyId, optionId);
  } else {
    textResponse = text_(req.textResponse || req.text_response);
    if (!textResponse) {
      throw appError_("TEXT_RESPONSE_REQUIRED", "Text survey requires a response.");
    }
  }

  const now = nowString_();
  if (existing) {
    setRecordFields_("SurveyResponses", existing.rowNumber, {
      option_id: optionId,
      text_response: textResponse,
      updated_at: now,
    });
  } else {
    appendRecord_("SurveyResponses", {
      response_id: nextId_("A"),
      survey_id: surveyId,
      student_id: studentId,
      option_id: optionId,
      text_response: textResponse,
      submitted_at: now,
      updated_at: now,
    });
  }

  SpreadsheetApp.flush();
  return studentPayload_(studentId);
}

function noticeFields_(req) {
  const scope = text_(req.scope || "class").toLowerCase();
  if (["school", "class", "private"].indexOf(scope) === -1) {
    throw appError_("INVALID_SCOPE", "Notice scope must be school, class, or private.");
  }

  const title = text_(req.title);
  const body = text_(req.body);
  if (!title || !body) {
    throw appError_("NOTICE_REQUIRED", "Notice title and body are required.");
  }

  const targetStudentId = text_(req.targetStudentId || req.target_student_id);
  if (scope === "private" && !findStudentRowById_(targetStudentId)) {
    throw appError_("TARGET_STUDENT_REQUIRED", "Private notice requires a valid target student.");
  }

  const literal = value => value.startsWith("=") ? "'" + value : value;
  return { scope, target_student_id: scope === "private" ? targetStudentId : "",
    title: literal(title), body: literal(body) };
}

function manageNotice_(req) {
  requireTeacher_(req.token);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const id = text_(req.noticeId);
    const matches = table_("Notices").rows.filter(row => id && rowText_(row, "notice_id") === id);
    if (matches.length !== 1) throw appError_("NOTICE_ID", "공지 번호를 확인해 주세요.");
    const row = matches[0];
    const deleted = rowText_(row, "is_active") === "deleted";
    const active = isTruthy_(row.record.is_active);
    let fields;
    if (req.operation === "edit" && !deleted) {
      fields = noticeFields_(req);
    } else if (req.operation === "hide" && active) {
      fields = { is_active: false };
    } else if (req.operation === "delete" && !deleted) {
      fields = { is_active: "deleted" };
    } else if (req.operation === "restore" && !active) {
      fields = { is_active: true };
    } else {
      throw appError_("NOTICE_STATE", "공지 상태가 변경되었습니다. 새로고침해 주세요.");
    }
    setRecordFields_("Notices", row.rowNumber, fields);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
  return teacherPayload_();
}

function addNotice_(req) {
  requireTeacher_(req.token);
  const fields = noticeFields_(req);
  const { scope, target_student_id: targetStudentId } = fields;
  const title = text_(req.title);
  const isActive = req.isActive === undefined && req.is_active === undefined ? true : isTruthy_(req.isActive || req.is_active);

  appendRecord_("Notices", {
    notice_id: nextId_("N"),
    ...fields,
    publish_at: text_(req.publishAt || req.publish_at) || nowString_(),
    expires_at: text_(req.expiresAt || req.expires_at),
    is_active: isActive,
    created_by: "teacher",
  });

  SpreadsheetApp.flush();
  if (isActive) {
    const recipientIds = scope === "private" ? [targetStudentId] : activeStudentIds_();
    const pushBody = scope === "private" ? "앱에서 개인 공지를 확인해 주세요." : `${title} 공지를 확인해 주세요.`;
    sendPushSafely_(recipientIds, "새 공지가 등록되었어요", pushBody, { type: "notice", scope });
  }
  return teacherPayload_();
}

function addPoints_(req) {
  requireTeacher_(req.token);

  const studentId = text_(req.studentId || req.student_id);
  const studentRow = findStudentRowById_(studentId);
  if (!studentRow) {
    throw appError_("STUDENT_NOT_FOUND", "Student was not found.");
  }

  const amount = toNumber_(req.pointsDelta || req.points_delta || req.amount);
  const reason = text_(req.reason);
  if (!reason || amount === 0) {
    throw appError_("POINT_LOG_REQUIRED", "Point reason and non-zero amount are required.");
  }

  const pointsBefore = totalPoints_(studentRow.record);
  ensureAvatarUnlockBaseline_(studentId, pointsBefore);

  appendRecord_("PointLogs", {
    log_id: nextId_("P"),
    student_id: studentId,
    reason,
    points_delta: amount,
    source: text_(req.source || "teacher"),
    created_at: text_(req.createdAt || req.created_at) || nowString_(),
    created_by: "teacher",
    memo: text_(req.memo),
  });

  SpreadsheetApp.flush();
  const pointsAfter = totalPoints_(studentRow.record);
  sendPushSafely_([studentId], "포인트가 업데이트되었어요", "앱에서 새로운 포인트 내역을 확인해 보세요.", { type: "points" });
  notifyEligibleAvatarUnlocks_(studentId, pointsAfter);
  return teacherPayload_();
}

function updateStudentTitle_(req) {
  requireTeacher_(req.token);

  const studentId = text_(req.studentId || req.student_id);
  const title = text_(req.title);
  const row = findStudentRowById_(studentId);
  if (!row) {
    throw appError_("STUDENT_NOT_FOUND", "Student was not found.");
  }
  if (!title) {
    throw appError_("TITLE_REQUIRED", "Student title is required.");
  }

  setRecordFields_("Students", row.rowNumber, { title });
  SpreadsheetApp.flush();
  return teacherPayload_();
}

function createSurvey_(req) {
  requireTeacher_(req.token);

  const type = text_(req.type || "choice").toLowerCase() === "text" ? "text" : "choice";
  const question = text_(req.question);
  if (!question) {
    throw appError_("QUESTION_REQUIRED", "Survey question is required.");
  }

  const surveyId = nextId_("SV");
  const status = text_(req.status || "open").toLowerCase();
  appendRecord_("Surveys", {
    survey_id: surveyId,
    type,
    question,
    status,
    opens_at: text_(req.opensAt || req.opens_at) || nowString_(),
    closes_at: text_(req.closesAt || req.closes_at),
    allow_edit: req.allowEdit === undefined && req.allow_edit === undefined ? true : isTruthy_(req.allowEdit || req.allow_edit),
    created_by: "teacher",
    created_at: nowString_(),
  });

  if (type === "choice") {
    const options = parseOptions_(req.options);
    if (options.length < 2) {
      throw appError_("OPTIONS_REQUIRED", "Choice survey requires at least two options.");
    }
    options.forEach((optionText, index) => {
      appendRecord_("SurveyOptions", {
        option_id: nextId_("O"),
        survey_id: surveyId,
        option_order: index + 1,
        option_text: optionText,
        active: true,
      });
    });
  }

  SpreadsheetApp.flush();
  if (status === "open") {
    const heading = type === "choice" ? "새 투표가 열렸어요" : "새 설문이 열렸어요";
    sendPushSafely_(activeStudentIds_(), heading, "앱에서 질문을 확인하고 참여해 주세요.", { type: "survey", surveyId });
  }
  return teacherPayload_();
}

function updateClassGoal_(req) {
  requireTeacher_(req.token);

  const mode = text_(req.mode || "").toLowerCase();
  const startNewGoal = mode === "new" || isTruthy_(req.startNewGoal || req.start_new_goal);
  const goalId = text_(req.goalId || req.goal_id || "G001");
  const title = text_(req.title);
  const targetPoints = toNumber_(req.targetPoints || req.target_points);
  const rewardName = text_(req.rewardName || req.reward_name);
  const hasCurrentPoints = req.currentPoints !== undefined || req.current_points !== undefined;
  const activeValue =
    req.active === undefined && req.isActive === undefined && req.is_active === undefined
      ? true
      : isTruthy_(req.active || req.isActive || req.is_active);

  if (!title || targetPoints < 1) {
    throw appError_("CLASS_GOAL_REQUIRED", "Class goal title and target points are required.");
  }

  if (startNewGoal) {
    closeOpenClassGoals_();
  }

  const fields = {
    goal_id: startNewGoal ? nextId_("G") : goalId,
    title,
    target_points: targetPoints,
    reward_name: rewardName,
    status: text_(req.status || "open").toLowerCase(),
    active: activeValue,
    updated_at: nowString_(),
  };
  if (hasCurrentPoints) {
    fields.current_points = toNumber_(req.currentPoints || req.current_points);
  }
  if (req.memo !== undefined) {
    fields.memo = text_(req.memo);
  }

  const existing = startNewGoal ? null : findRowByField_("ClassGoals", "goal_id", goalId);
  if (existing) {
    setRecordFields_("ClassGoals", existing.rowNumber, fields);
  } else {
    fields.created_at = nowString_();
    if (!hasCurrentPoints) {
      fields.current_points = "";
    }
    if (fields.memo === undefined) {
      fields.memo = "";
    }
    appendRecord_("ClassGoals", fields);
  }

  SpreadsheetApp.flush();
  return teacherPayload_();
}

function closeOpenClassGoals_() {
  const currentPoints = totalClassPoints_();
  table_("ClassGoals").rows.forEach((row) => {
    const status = text_(row.record.status || "open").toLowerCase();
    if (isTruthy_(row.record.active) && status !== "closed") {
      setRecordFields_("ClassGoals", row.rowNumber, {
        current_points: text_(row.record.current_points) ? toNumber_(row.record.current_points) : currentPoints,
        status: "closed",
        active: false,
        updated_at: nowString_(),
      });
    }
  });
}

function logout_(req) {
  const token = text_(req.token);
  if (token) {
    CacheService.getScriptCache().remove(sessionKey_(token));
    PropertiesService.getScriptProperties().deleteProperty(sessionKey_(token));
  }
  return { loggedOut: true };
}

function studentPayload_(studentId) {
  const row = findStudentRowById_(studentId);
  if (!row) {
    throw appError_("STUDENT_NOT_FOUND", "Student was not found.");
  }

  return {
    settings: publicSettings_(),
    student: studentForStudent_(row.record),
    notices: visibleNoticesForStudent_(studentId),
    pointHistory: pointHistoryForStudent_(studentId),
    surveys: surveysForStudent_(studentId),
    leaderboard: leaderboard_(),
    classGoal: classGoal_(),
    avatarItems: avatarItems_(),
    rewards: rewards_(),
    shopAccess: shopAccessForStudent_(studentId),
    pushConfig: studentPushConfig_(studentId),
  };
}

function teacherPayload_() {
  return {
    settings: publicSettings_(),
    students: studentRows_().map((row) => studentForTeacher_(row.record)),
    notices: notices_(false),
    pointLogs: pointLogs_(),
    pointRules: pointRules_(),
    surveys: surveySummariesForTeacher_(),
    surveyOptions: surveyOptions_(),
    surveyResponses: surveyResponses_(),
    classGoal: classGoal_(),
    classGoalHistory: classGoalHistory_(),
    avatarItems: avatarItems_(),
    rewards: rewards_(),
    pushConfig: publicPushConfig_(),
  };
}

function visibleNoticesForStudent_(studentId) {
  return notices_(true).filter((notice) => {
    if (notice.scope === "private") {
      return notice.targetStudentId === studentId;
    }
    return notice.scope === "school" || notice.scope === "class";
  });
}

function notices_(activeOnly) {
  return table_("Notices").rows
    .filter((row) => !activeOnly || isTruthy_(row.record.is_active))
    .filter((row) => !activeOnly || isWithinDateWindow_(row.record.publish_at, row.record.expires_at))
    .map((row) => ({
      noticeId: rowText_(row, "notice_id"),
      isDeleted: rowText_(row, "is_active") === "deleted",
      scope: text_(row.record.scope),
      targetStudentId: text_(row.record.target_student_id),
      targetStudentName: rowText_(row, "target_student_id") ? studentNameById_(rowText_(row, "target_student_id")) : "",
      title: text_(row.record.title),
      body: text_(row.record.body),
      publishAt: displayDate_(row.record.publish_at),
      expiresAt: displayDate_(row.record.expires_at),
      isActive: isTruthy_(row.record.is_active),
      createdBy: text_(row.record.created_by),
    }))
    .sort((a, b) => compareDesc_(a.publishAt, b.publishAt));
}

function pointHistoryForStudent_(studentId) {
  return pointLogs_()
    .filter((log) => log.studentId === studentId)
    .sort((a, b) => compareDesc_(a.createdAt, b.createdAt))
    .slice(0, 30);
}

function pointLogs_() {
  return table_("PointLogs").rows.map((row) => ({
    rowNumber: row.rowNumber,
    logId: rowText_(row, "log_id"),
    studentId: rowText_(row, "student_id"),
    reason: text_(row.record.reason),
    pointsDelta: toNumber_(row.record.points_delta),
    source: text_(row.record.source),
    createdAt: displayDate_(row.record.created_at),
    createdBy: text_(row.record.created_by),
    memo: text_(row.record.memo),
  })).sort((a, b) => compareDesc_(a.createdAt, b.createdAt) || toNumber_(b.rowNumber) - toNumber_(a.rowNumber));
}

function pointRules_() {
  return table_("PointRules").rows.map((row) => ({
    ruleId: rowText_(row, "rule_id"),
    category: text_(row.record.category),
    reason: text_(row.record.reason),
    defaultPoints: toNumber_(row.record.default_points),
    active: isTruthy_(row.record.active),
    memo: text_(row.record.memo),
  }));
}

function surveysForStudent_(studentId) {
  const options = surveyOptions_();
  const responses = surveyResponses_();
  return table_("Surveys").rows
    .filter((row) => text_(row.record.status).toLowerCase() === "open")
    .filter((row) => isWithinDateWindow_(row.record.opens_at, row.record.closes_at))
    .map((row) => {
      const surveyId = rowText_(row, "survey_id");
      const type = text_(row.record.type).toLowerCase() === "text" ? "text" : "choice";
      const surveyOptions = options.filter((option) => option.surveyId === surveyId && option.active);
      const surveyResponses = responses.filter((response) => response.surveyId === surveyId);
      const myResponse = surveyResponses.find((response) => response.studentId === studentId);
      const payload = {
        surveyId,
        type,
        question: text_(row.record.question),
        status: text_(row.record.status),
        opensAt: displayDate_(row.record.opens_at),
        closesAt: displayDate_(row.record.closes_at),
        allowEdit: isTruthy_(row.record.allow_edit),
        responseCount: surveyResponses.length,
      };

      if (type === "choice") {
        payload.options = surveyOptions.map((option) => ({
          optionId: option.optionId,
          optionText: option.optionText,
          count: surveyResponses.filter((response) => response.optionId === option.optionId).length,
        }));
        payload.selectedOptionId = myResponse ? myResponse.optionId : "";
      } else {
        payload.myResponseCount = surveyResponses.filter((response) => response.studentId === studentId).length;
      }
      return payload;
    })
    .sort((a, b) => compareDesc_(a.opensAt, b.opensAt));
}

function surveySummariesForTeacher_() {
  const options = surveyOptions_();
  const responses = surveyResponses_();
  return table_("Surveys").rows.map((row) => {
    const surveyId = rowText_(row, "survey_id");
    const type = text_(row.record.type).toLowerCase() === "text" ? "text" : "choice";
    const surveyResponses = responses.filter((response) => response.surveyId === surveyId);
    const payload = {
      surveyId,
      type,
      question: text_(row.record.question),
      status: text_(row.record.status),
      opensAt: displayDate_(row.record.opens_at),
      closesAt: displayDate_(row.record.closes_at),
      allowEdit: isTruthy_(row.record.allow_edit),
      createdBy: text_(row.record.created_by),
      createdAt: displayDate_(row.record.created_at),
      responseCount: surveyResponses.length,
    };
    if (type === "choice") {
      payload.options = options
        .filter((option) => option.surveyId === surveyId)
        .map((option) => ({
          optionId: option.optionId,
          optionText: option.optionText,
          active: option.active,
          count: surveyResponses.filter((response) => response.optionId === option.optionId).length,
        }));
    } else {
      payload.responses = surveyResponses
        .filter((response) => response.textResponse)
        .map((response) => ({
          studentId: response.studentId,
          studentName: studentNameById_(response.studentId),
          textResponse: response.textResponse,
          updatedAt: response.updatedAt,
        }));
    }
    return payload;
  });
}

function surveyOptions_() {
  return table_("SurveyOptions").rows
    .map((row) => ({
      optionId: rowText_(row, "option_id"),
      surveyId: rowText_(row, "survey_id"),
      optionOrder: toNumber_(row.record.option_order),
      optionText: text_(row.record.option_text),
      active: isTruthy_(row.record.active),
    }))
    .sort((a, b) => a.optionOrder - b.optionOrder);
}

function surveyResponses_() {
  const responses = table_("SurveyResponses").rows.map((row) => ({
    rowNumber: row.rowNumber,
    responseId: rowText_(row, "response_id"),
    surveyId: rowText_(row, "survey_id"),
    studentId: rowText_(row, "student_id"),
    optionId: rowText_(row, "option_id"),
    textResponse: text_(row.record.text_response),
    submittedAt: displayDate_(row.record.submitted_at),
    updatedAt: displayDate_(row.record.updated_at),
  }));
  return latestChoiceResponsesAndAllTextResponses_(responses);
}

function latestChoiceResponsesAndAllTextResponses_(responses) {
  const surveyTypes = surveyTypeById_();
  const latestChoiceByStudent = {};
  const textResponses = [];
  responses.forEach((response) => {
    if (!response.surveyId || !response.studentId) return;
    const type = surveyTypes[response.surveyId] || (response.textResponse ? "text" : "choice");
    if (type === "text") {
      textResponses.push(response);
      return;
    }
    const key = `${response.surveyId}::${response.studentId}`;
    const existing = latestChoiceByStudent[key];
    if (!existing || compareSurveyResponseRecency_(response, existing) > 0) {
      latestChoiceByStudent[key] = response;
    }
  });
  return textResponses.concat(Object.keys(latestChoiceByStudent).map((key) => latestChoiceByStudent[key]));
}

function surveyTypeById_() {
  const types = {};
  table_("Surveys").rows.forEach((row) => {
    const surveyId = rowText_(row, "survey_id");
    if (!surveyId) return;
    types[surveyId] = text_(row.record.type).toLowerCase() === "text" ? "text" : "choice";
  });
  return types;
}

function compareSurveyResponseRecency_(a, b) {
  const timeA = surveyResponseTime_(a);
  const timeB = surveyResponseTime_(b);
  if (timeA !== timeB) {
    return timeA - timeB;
  }
  return toNumber_(a.rowNumber) - toNumber_(b.rowNumber);
}

function surveyResponseTime_(response) {
  const date = parseDate_(response.updatedAt || response.submittedAt);
  return date ? date.getTime() : 0;
}

function avatarItems_() {
  return table_("AvatarItems").rows.map((row) => ({
    itemId: rowText_(row, "item_id"),
    category: text_(row.record.category),
    name: text_(row.record.name),
    unlockPoints: toNumber_(row.record.unlock_points),
    assetKey: text_(row.record.asset_key),
    description: text_(row.record.description),
    active: isTruthy_(row.record.active),
  }));
}

function rewards_() {
  return table_("Rewards").rows
    .map((row) => ({
      rewardId: rowText_(row, "reward_id"),
      thresholdPoints: toNumber_(row.record.threshold_points),
      rewardType: text_(row.record.reward_type),
      rewardName: text_(row.record.reward_name),
      description: text_(row.record.description),
      active: isTruthy_(row.record.active),
    }))
    .sort((a, b) => a.thresholdPoints - b.thresholdPoints);
}

function classGoal_() {
  const row = table_("ClassGoals").rows.find((entry) => {
    const status = text_(entry.record.status || "open").toLowerCase();
    return isTruthy_(entry.record.active) && status !== "closed";
  });
  if (!row) {
    return null;
  }

  const targetPoints = toNumber_(row.record.target_points);
  const currentPoints = text_(row.record.current_points)
    ? toNumber_(row.record.current_points)
    : totalClassPoints_();
  const progress = targetPoints ? Math.round((currentPoints / targetPoints) * 100) : 0;

  return {
    goalId: rowText_(row, "goal_id"),
    title: text_(row.record.title),
    targetPoints,
    currentPoints,
    progress: Math.max(0, Math.min(progress, 100)),
    remainingPoints: Math.max(targetPoints - currentPoints, 0),
    rewardName: text_(row.record.reward_name),
    status: text_(row.record.status || "open"),
    active: isTruthy_(row.record.active),
    updatedAt: displayDate_(row.record.updated_at),
    memo: text_(row.record.memo),
  };
}

function classGoalHistory_() {
  return table_("ClassGoals").rows
    .map((row) => classGoalFromRow_(row))
    .filter((goal) => goal.title || goal.targetPoints)
    .sort((a, b) => compareDesc_(a.updatedAt, b.updatedAt) || compareDesc_(a.createdAt, b.createdAt));
}

function classGoalFromRow_(row) {
  const targetPoints = toNumber_(row.record.target_points);
  const currentPoints = text_(row.record.current_points)
    ? toNumber_(row.record.current_points)
    : totalClassPoints_();
  const progress = targetPoints ? Math.round((currentPoints / targetPoints) * 100) : 0;
  const status = text_(row.record.status || "open");
  const active = isTruthy_(row.record.active);
  return {
    goalId: rowText_(row, "goal_id"),
    title: text_(row.record.title),
    targetPoints,
    currentPoints,
    progress: Math.max(0, Math.min(progress, 100)),
    remainingPoints: Math.max(targetPoints - currentPoints, 0),
    rewardName: text_(row.record.reward_name),
    status,
    active,
    updatedAt: displayDate_(row.record.updated_at),
    createdAt: displayDate_(row.record.created_at),
    memo: text_(row.record.memo),
  };
}

function totalClassPoints_() {
  return activeStudentRows_().reduce((sum, row) => sum + totalPoints_(row.record), 0);
}

function leaderboard_() {
  return activeStudentRows_()
    .map((row) => studentForStudent_(row.record))
    .sort((a, b) => b.points - a.points || a.number - b.number)
    .map((student) => {
      student.rank = rankByStudent_()[student.studentId] || student.rank;
      return student;
    });
}

function studentForStudent_(record) {
  const studentId = text_(record.student_id);
  const points = totalPoints_(record);
  return {
    studentId,
    number: toNumber_(record.number),
    name: text_(record.name),
    active: isTruthy_(record.active),
    points,
    rank: rankByStudent_()[studentId] || 0,
    level: levelForPoints_(points),
    title: text_(record.title),
    avatar: {
      baseId: text_(record.avatar_base_id || "boy"),
      clothingItemId: text_(record.clothing_item_id || "basic"),
      backgroundItemId: text_(record.background_item_id || "basic-bg"),
    },
  };
}

function studentForTeacher_(record) {
  const student = studentForStudent_(record);
  student.startingPoints = toNumber_(record.starting_points);
  student.pointDelta = pointDeltaForStudent_(student.studentId);
  student.memo = text_(record.memo);
  return student;
}

function publicStudent_(record) {
  return {
    studentId: text_(record.student_id),
    number: toNumber_(record.number),
    name: text_(record.name),
  };
}

function galleryData_() {
  const rootFolderId = galleryRootFolderId_();
  const warning = galleryWarning_();
  if (!rootFolderId) {
    return {
      warning,
      albums: [],
      updatedAt: nowString_(),
      message: "Gallery folder is not configured.",
    };
  }

  const cacheKey = `gallery:v4:${rootFolderId}`;
  const cached = CacheService.getScriptCache().get(cacheKey);
  if (cached) {
    return JSON.parse(cached);
  }

  const root = DriveApp.getFolderById(rootFolderId);
  const albums = [];
  const folders = root.getFolders();
  while (folders.hasNext()) {
    const folder = folders.next();
    const photos = galleryPhotosInFolder_(folder);
    const folderUpdatedAt = folder.getLastUpdated();
    const latestPhotoUpdatedAt = photos.reduce((latest, photo) => Math.max(latest, photo.updatedTimestamp || 0), 0);
    const updatedTimestamp = Math.max(folderUpdatedAt.getTime(), latestPhotoUpdatedAt);
    albums.push({
      albumId: folder.getId(),
      title: folder.getName(),
      photoCount: photos.length,
      coverUrl: photos.length ? photos[0].thumbnailUrl : "",
      updatedAt: displayDate_(new Date(updatedTimestamp)),
      updatedTimestamp,
      photos,
    });
  }

  albums.sort((a, b) => b.updatedTimestamp - a.updatedTimestamp || a.title.localeCompare(b.title, "ko"));
  const data = {
    warning,
    rootFolderId,
    rootFolderName: root.getName(),
    albums,
    updatedAt: nowString_(),
    cacheSeconds: GALLERY_CACHE_SECONDS,
  };

  try {
    const payload = JSON.stringify(data);
    if (payload.length < 95000) {
      CacheService.getScriptCache().put(cacheKey, payload, GALLERY_CACHE_SECONDS);
    }
  } catch (error) {
    // Gallery still works without cache.
  }
  return data;
}

function publicPushConfig_() {
  const config = privatePushConfig_();
  return {
    enabled: Boolean(config.appId && config.apiKey),
    appId: config.appId,
  };
}

function studentPushConfig_(studentId) {
  const config = publicPushConfig_();
  return {
    enabled: config.enabled,
    appId: config.appId,
    externalId: config.enabled ? pushExternalId_(studentId) : "",
  };
}

function privatePushConfig_() {
  const props = PropertiesService.getScriptProperties();
  return {
    appId: text_(props.getProperty(PUSH_APP_ID_PROPERTY)),
    apiKey: text_(props.getProperty(PUSH_API_KEY_PROPERTY)),
    appUrl: text_(props.getProperty(PUSH_APP_URL_PROPERTY)),
  };
}

function pushIdentitySecret_() {
  const props = PropertiesService.getScriptProperties();
  let secret = text_(props.getProperty(PUSH_IDENTITY_SECRET_PROPERTY));
  if (!secret) {
    secret = `${Utilities.getUuid()}${Utilities.getUuid()}`.replace(/-/g, "");
    props.setProperty(PUSH_IDENTITY_SECRET_PROPERTY, secret);
  }
  return secret;
}

function pushExternalId_(studentId) {
  const signature = Utilities.computeHmacSha256Signature(text_(studentId), pushIdentitySecret_());
  return `student-${Utilities.base64EncodeWebSafe(signature).replace(/=+$/g, "")}`;
}

function activeStudentIds_() {
  return activeStudentRows_().map((row) => rowText_(row, "student_id")).filter(Boolean);
}

function sendPushSafely_(studentIds, heading, body, data) {
  try {
    return sendPushNotification_(studentIds, heading, body, data);
  } catch (error) {
    console.error(`Push notification failed: ${error.message || error}`);
    return false;
  }
}

function sendPushNotification_(studentIds, heading, body, data) {
  const config = privatePushConfig_();
  if (!config.appId || !config.apiKey) return false;

  const externalIds = Array.from(new Set((studentIds || []).map((studentId) => text_(studentId)).filter(Boolean)))
    .map((studentId) => pushExternalId_(studentId));
  if (!externalIds.length) return false;

  const payload = {
    app_id: config.appId,
    include_aliases: { external_id: externalIds },
    target_channel: "push",
    headings: { en: text_(heading), ko: text_(heading) },
    contents: { en: text_(body), ko: text_(body) },
    data: data || {},
  };
  if (/^https:\/\//i.test(config.appUrl)) {
    payload.url = config.appUrl;
  }

  const response = UrlFetchApp.fetch(ONESIGNAL_API_URL, {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: `Key ${config.apiKey}` },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  });
  const code = response.getResponseCode();
  if (code < 200 || code >= 300) {
    throw appError_("PUSH_SEND_FAILED", `OneSignal returned ${code}: ${response.getContentText().slice(0, 500)}`);
  }
  return true;
}

function avatarUnlockStateKey_(studentId) {
  return `${AVATAR_UNLOCK_STATE_PREFIX}${text_(studentId)}`;
}

function avatarItemsUnlockedAt_(points) {
  return avatarItems_().filter((item) => item.active && item.unlockPoints <= points);
}

function ensureAvatarUnlockBaseline_(studentId, points) {
  if (!publicPushConfig_().enabled) return;
  const props = PropertiesService.getScriptProperties();
  const key = avatarUnlockStateKey_(studentId);
  if (props.getProperty(key) !== null) return;
  props.setProperty(key, JSON.stringify(avatarItemsUnlockedAt_(points).map((item) => item.itemId)));
}

function notifyEligibleAvatarUnlocks_(studentId, points) {
  if (!publicPushConfig_().enabled) return [];
  const props = PropertiesService.getScriptProperties();
  const key = avatarUnlockStateKey_(studentId);
  const raw = props.getProperty(key);
  if (raw === null) {
    ensureAvatarUnlockBaseline_(studentId, points);
    return [];
  }

  let seenIds = [];
  try {
    seenIds = JSON.parse(raw) || [];
  } catch (error) {
    seenIds = [];
  }
  const seen = new Set(seenIds);
  const unlocked = avatarItemsUnlockedAt_(points).filter((item) => item.itemId && !seen.has(item.itemId));
  if (!unlocked.length) return [];

  const body = unlocked.length === 1
    ? `${unlocked[0].name} 아이템을 꾸미기 탭에서 확인해 보세요.`
    : `새 아바타 아이템 ${unlocked.length}개를 꾸미기 탭에서 확인해 보세요.`;
  const sent = sendPushSafely_([studentId], "새 아바타 아이템이 해금되었어요", body, { type: "avatar-unlock" });
  if (!sent) return [];

  unlocked.forEach((item) => seen.add(item.itemId));
  props.setProperty(key, JSON.stringify(Array.from(seen)));
  return unlocked;
}

function seedAvatarUnlockState_() {
  activeStudentRows_().forEach((row) => {
    const studentId = rowText_(row, "student_id");
    ensureAvatarUnlockBaseline_(studentId, totalPoints_(row.record));
  });
}

function checkAvatarUnlockNotifications_() {
  let notifiedStudents = 0;
  let unlockedItems = 0;
  activeStudentRows_().forEach((row) => {
    const unlocked = notifyEligibleAvatarUnlocks_(rowText_(row, "student_id"), totalPoints_(row.record));
    if (unlocked.length) notifiedStudents += 1;
    unlockedItems += unlocked.length;
  });
  return { notifiedStudents, unlockedItems };
}

function galleryFolderSnapshot_() {
  const rootFolderId = galleryRootFolderId_();
  if (!rootFolderId) return [];
  const folders = DriveApp.getFolderById(rootFolderId).getFolders();
  const snapshot = [];
  while (folders.hasNext()) {
    const folder = folders.next();
    snapshot.push({ id: folder.getId(), title: folder.getName() });
  }
  return snapshot;
}

function seedGalleryFolderState_() {
  const ids = galleryFolderSnapshot_().map((folder) => folder.id);
  PropertiesService.getScriptProperties().setProperty(GALLERY_FOLDER_STATE_PROPERTY, JSON.stringify(ids));
  return ids.length;
}

function checkGalleryFolderNotifications_() {
  const props = PropertiesService.getScriptProperties();
  const snapshot = galleryFolderSnapshot_();
  const currentIds = snapshot.map((folder) => folder.id);
  const raw = props.getProperty(GALLERY_FOLDER_STATE_PROPERTY);
  if (raw === null) {
    props.setProperty(GALLERY_FOLDER_STATE_PROPERTY, JSON.stringify(currentIds));
    return { seeded: true, newFolderCount: 0 };
  }

  let knownIds = [];
  try {
    knownIds = JSON.parse(raw) || [];
  } catch (error) {
    knownIds = [];
  }
  const known = new Set(knownIds);
  const newFolders = snapshot.filter((folder) => !known.has(folder.id));
  if (!newFolders.length) {
    props.setProperty(GALLERY_FOLDER_STATE_PROPERTY, JSON.stringify(currentIds));
    return { seeded: false, newFolderCount: 0 };
  }

  const body = newFolders.length === 1
    ? `${newFolders[0].title} 앨범을 갤러리에서 확인해 보세요.`
    : `갤러리에 새 앨범 ${newFolders.length}개가 추가되었어요.`;
  const sent = sendPushSafely_(activeStudentIds_(), "갤러리에 새 앨범이 생겼어요", body, { type: "gallery" });
  if (sent) {
    props.setProperty(GALLERY_FOLDER_STATE_PROPERTY, JSON.stringify(currentIds));
    CacheService.getScriptCache().remove(`gallery:v4:${galleryRootFolderId_()}`);
  }
  return { seeded: false, newFolderCount: newFolders.length, sent };
}

function galleryPhotosInFolder_(folder) {
  const photos = [];
  const files = folder.getFiles();
  while (files.hasNext()) {
    const file = files.next();
    if (!isGalleryMedia_(file)) continue;
    const fileId = file.getId();
    const mediaType = galleryMediaType_(file);
    photos.push({
      photoId: fileId,
      title: galleryPhotoTitle_(file.getName()),
      fileName: file.getName(),
      mimeType: file.getMimeType(),
      mediaType,
      thumbnailUrl: driveImageUrl_(fileId, 640),
      imageUrl: mediaType === "video" ? drivePreviewUrl_(fileId) : driveImageUrl_(fileId, 1600),
      videoUrl: mediaType === "video" ? driveDownloadUrl_(fileId) : "",
      downloadUrl: mediaType === "video" ? driveDownloadUrl_(fileId) : "",
      previewUrl: drivePreviewUrl_(fileId),
      viewUrl: file.getUrl(),
      createdAt: displayDate_(file.getDateCreated()),
      updatedAt: displayDate_(file.getLastUpdated()),
      updatedTimestamp: file.getLastUpdated().getTime(),
    });
  }
  return photos.sort((a, b) => compareDesc_(a.createdAt, b.createdAt) || a.title.localeCompare(b.title, "ko"));
}

function isGalleryMedia_(file) {
  const mimeType = text_(file.getMimeType()).toLowerCase();
  return mimeType.indexOf("image/") === 0 || mimeType.indexOf("video/") === 0;
}

function galleryMediaType_(file) {
  const mimeType = text_(file.getMimeType()).toLowerCase();
  return mimeType.indexOf("video/") === 0 ? "video" : "image";
}

function galleryPhotoTitle_(name) {
  return text_(name).replace(/\.[^.]+$/, "") || "자료";
}

function driveImageUrl_(fileId, width) {
  const id = encodeURIComponent(fileId);
  return `https://drive.google.com/thumbnail?id=${id}&sz=w${width}`;
}

function drivePreviewUrl_(fileId) {
  const id = encodeURIComponent(fileId);
  return `https://drive.google.com/file/d/${id}/preview`;
}

function driveDownloadUrl_(fileId) {
  const id = encodeURIComponent(fileId);
  return `https://drive.google.com/uc?export=download&id=${id}`;
}

function galleryRootFolderId_() {
  const settings = settings_();
  return text_(settings.gallery_folder_id || DEFAULT_GALLERY_ROOT_FOLDER_ID);
}

function galleryWarning_() {
  const settings = settings_();
  return text_(settings.gallery_warning || DEFAULT_GALLERY_WARNING);
}

function settings_() {
  const out = {};
  table_("Settings").rows.forEach((row) => {
    const key = rowText_(row, "key");
    if (key) {
      out[key] = rowText_(row, "value");
    }
  });
  return out;
}

function publicSettings_() {
  const settings = settings_();
  return {
    appName: text_(settings.app_name || "Classroom HQ"),
    schoolYear: text_(settings.school_year),
    semester: text_(settings.semester),
    className: text_(settings.class_name),
    timezone: text_(settings.timezone || DEFAULT_TIMEZONE),
  };
}

function timezone_() {
  try {
    const settings = settings_();
    return text_(settings.timezone) || Session.getScriptTimeZone() || DEFAULT_TIMEZONE;
  } catch (error) {
    return Session.getScriptTimeZone() || DEFAULT_TIMEZONE;
  }
}

function totalPoints_(record) {
  const studentId = text_(record.student_id);
  if (studentId) {
    return toNumber_(record.starting_points) + pointDeltaForStudent_(studentId);
  }
  return toNumber_(record.total_points || record.starting_points || 0);
}

function pointDeltaForStudent_(studentId) {
  return pointDeltaByStudent_()[text_(studentId)] || 0;
}

function pointDeltaByStudent_() {
  if (requestCache_.pointDeltas) {
    return requestCache_.pointDeltas;
  }

  const deltas = {};
  pointLogs_().forEach((log) => {
    if (!log.studentId) return;
    deltas[log.studentId] = (deltas[log.studentId] || 0) + log.pointsDelta;
  });
  requestCache_.pointDeltas = deltas;
  return deltas;
}

function rankByStudent_() {
  if (requestCache_.ranks) {
    return requestCache_.ranks;
  }

  const sorted = activeStudentRows_()
    .map((row) => ({
      studentId: rowText_(row, "student_id"),
      number: toNumber_(row.record.number),
      points: totalPoints_(row.record),
    }))
    .sort((a, b) => b.points - a.points || a.number - b.number);

  const ranks = {};
  let currentRank = 0;
  let previousPoints = null;
  sorted.forEach((student, index) => {
    if (student.points !== previousPoints) {
      currentRank = index + 1;
      previousPoints = student.points;
    }
    ranks[student.studentId] = currentRank;
  });
  requestCache_.ranks = ranks;
  return ranks;
}

function levelForPoints_(points) {
  const value = toNumber_(points);
  if (value >= 180) return "Lv.5";
  if (value >= 150) return "Lv.4";
  if (value >= 100) return "Lv.3";
  if (value >= 50) return "Lv.2";
  return "Lv.1";
}

function activeStudentRows_() {
  return studentRows_().filter((row) => isTruthy_(row.record.active));
}

function studentRows_() {
  return table_("Students").rows;
}

function findStudentForLogin_(login) {
  return activeStudentRows_().find((row) => {
    return (
      rowText_(row, "student_id") === login ||
      rowText_(row, "number") === login ||
      rowText_(row, "name") === login
    );
  });
}

function findStudentRowById_(studentId) {
  const id = text_(studentId);
  if (!id) {
    return null;
  }
  return studentRows_().find((row) => rowText_(row, "student_id") === id) || null;
}

function studentNameById_(studentId) {
  const row = findStudentRowById_(studentId);
  return row ? text_(row.record.name) : studentId;
}

function findSurveyResponse_(surveyId, studentId) {
  const rows = table_("SurveyResponses").rows.filter((row) => {
    return rowText_(row, "survey_id") === surveyId && rowText_(row, "student_id") === studentId;
  });
  if (!rows.length) {
    return null;
  }
  rows.sort((a, b) => compareSurveyResponseRowRecency_(b, a));
  return rows[0];
}

function compareSurveyResponseRowRecency_(a, b) {
  const timeA = surveyResponseRowTime_(a);
  const timeB = surveyResponseRowTime_(b);
  if (timeA !== timeB) {
    return timeA - timeB;
  }
  return toNumber_(a.rowNumber) - toNumber_(b.rowNumber);
}

function surveyResponseRowTime_(row) {
  const date = parseDate_(row.record.updated_at || row.record.submitted_at);
  return date ? date.getTime() : 0;
}

function assertSurveyOption_(surveyId, optionId) {
  const option = table_("SurveyOptions").rows.find((row) => {
    return rowText_(row, "survey_id") === surveyId && rowText_(row, "option_id") === optionId && isTruthy_(row.record.active);
  });
  if (!option) {
    throw appError_("INVALID_OPTION", "Survey option is invalid.");
  }
}

function assertAvatarChoice_(itemId, category, points) {
  const item = avatarItems_().find((entry) => entry.itemId === itemId && entry.category === category && entry.active);
  if (!item) {
    throw appError_("INVALID_AVATAR_ITEM", `Invalid avatar ${category}: ${itemId}`);
  }
  if (item.unlockPoints > points) {
    throw appError_("AVATAR_ITEM_LOCKED", `${item.name} requires ${item.unlockPoints} points.`);
  }
}

function parseOptions_(value) {
  if (Array.isArray(value)) {
    return value.map((entry) => text_(entry)).filter(Boolean);
  }
  return text_(value)
    .split(/\r?\n|,/)
    .map((entry) => text_(entry))
    .filter(Boolean);
}

function createSession_(type, subjectId) {
  const token = `${Utilities.getUuid()}-${Utilities.getUuid()}`.replace(/-/g, "");
  const payload = {
    type,
    subjectId,
    createdAt: nowString_(),
    lastSeenAt: nowString_(),
  };
  saveSession_(token, payload);
  return token;
}

function requireStudent_(token) {
  const session = requireSession_(token, "student");
  const row = findStudentRowById_(session.subjectId);
  if (!row || !isTruthy_(row.record.active)) {
    throw appError_("STUDENT_SESSION_INVALID", "Student session is no longer valid.");
  }
  return {
    session,
    studentId: session.subjectId,
    row,
  };
}

function requireTeacher_(token) {
  return requireSession_(token, "teacher");
}

function requireSession_(token, type) {
  const cleanToken = text_(token);
  if (!cleanToken) {
    throw appError_("AUTH_REQUIRED", "Login token is required.");
  }
  const cached = CacheService.getScriptCache().get(sessionKey_(cleanToken));
  let session = cached ? JSON.parse(cached) : null;
  if (!session) {
    const stored = PropertiesService.getScriptProperties().getProperty(sessionKey_(cleanToken));
    if (stored) {
      session = JSON.parse(stored);
    }
  }
  if (!session) {
    throw appError_("SESSION_EXPIRED", "Login session expired. Please log in again.");
  }
  if (type && session.type !== type) {
    throw appError_("FORBIDDEN", "This action is not allowed for the current session.");
  }
  const previousSeen = session.lastSeenAt;
  session.lastSeenAt = nowString_();
  saveSession_(cleanToken, session, previousSeen);
  return session;
}

function webPushState_(response) {
  const code = response.getResponseCode();
  if (code === 404) return "none";
  if (code !== 200) return "unknown";
  const { subscriptions } = JSON.parse(response.getContentText());
  if (!Array.isArray(subscriptions)) return "unknown";
  const push = subscriptions.filter(s => /Push$/i.test(s.type));
  if (!push.length) return "none";
  if (push.some(s => s.enabled === true && Number(s.notification_types) > 0)) return "on";
  if (push.some(s => s.enabled !== false && (s.notification_types == null ||
      !Number.isFinite(Number(s.notification_types)) || Number(s.notification_types) > 0))) return "unknown";
  return push.every(s => [0, -99].includes(Number(s.notification_types))) ? "none" : "off";
}

function attachPushStates_(records) {
  const { appId, apiKey } = privatePushConfig_();
  if (!appId || !apiKey || !records.size) return;
  const ids = Array.from(records.keys());
  const requests = ids.map(id => ({
    url: "https://api.onesignal.com/apps/" + encodeURIComponent(appId) +
      "/users/by/external_id/" + encodeURIComponent(pushExternalId_(id)),
    headers: { Authorization: "Key " + apiKey },
    followRedirects: false,
    muteHttpExceptions: true
  }));
  UrlFetchApp.fetchAll(requests).forEach((response, i) => {
    try { records.get(ids[i]).push = webPushState_(response); }
    catch (_) { records.get(ids[i]).push = "unknown"; }
  });
}

function accessReport_(req) {
  requireTeacher_(req.token);
  const props = PropertiesService.getScriptProperties().getProperties();
  const testId = text_(settings_().shop_test_student_id || "S16");
  const records = new Map();
  activeStudentRows_().forEach(row => {
    const id = rowText_(row, "student_id");
    if (!id || id === testId) return;
    const saved = JSON.parse(props["studentAccess:" + id] || "{}");
    records.set(id, { number: rowText_(row, "number"), name: rowText_(row, "name"),
      last: saved.last || "", days: new Set(saved.days || []) });
  });
  // Older sessions retain only their creation and most recent request times.
  Object.keys(props).filter(key => key.startsWith(sessionKey_(""))).forEach(key => {
    const session = JSON.parse(props[key]);
    const record = records.get(session.subjectId);
    if (session.type !== "student" || !record) return;
    [session.createdAt, session.lastSeenAt].filter(Boolean).forEach(time => {
      record.days.add(time.slice(0, 10));
      if (time > record.last) record.last = time;
    });
  });
  try { attachPushStates_(records); } catch (_) { console.warn("Push status lookup failed"); }
  return { asOf: nowString_(), students: Array.from(records.values(), r => ({
    number: r.number, name: r.name, last: r.last, days: r.days.size, push: r.push || "unknown"
  })) };
}

function recordAccess_(session, previousSeen) {
  const props = PropertiesService.getScriptProperties();
  const key = "studentAccess:" + session.subjectId;
  const current = JSON.parse(props.getProperty(key) || "{}");
  const days = new Set(current.days || []);
  if (previousSeen) days.add(previousSeen.slice(0, 10));
  days.add(session.createdAt.slice(0, 10));
  days.add(session.lastSeenAt.slice(0, 10));
  const last = current.last > session.lastSeenAt ? current.last : session.lastSeenAt;
  if (last !== current.last || days.size !== current.days.length) {
    props.setProperty(key, JSON.stringify({ last, days: Array.from(days) }));
  }
}

function saveSession_(token, session, previousSeen) {
  const key = sessionKey_(token);
  const payload = JSON.stringify(session);
  CacheService.getScriptCache().put(key, payload, SESSION_TTL_SECONDS);
  PropertiesService.getScriptProperties().setProperty(key, payload);
  if (session.type === "student") {
    try { recordAccess_(session, previousSeen); } catch (error) { console.warn("Student access tracking failed"); }
  }
}

function sessionKey_(token) {
  return `classroom-hq-session:${token}`;
}

function table_(sheetName) {
  if (!requestCache_.tables) {
    requestCache_.tables = {};
  }
  if (requestCache_.tables[sheetName]) {
    return requestCache_.tables[sheetName];
  }

  const sheet = sheet_(sheetName);
  const lastColumn = sheet.getLastColumn();
  if (lastColumn < 1) {
    throw appError_("EMPTY_SHEET", `Sheet is empty: ${sheetName}`);
  }

  const rawHeaderRow = sheet.getRange(HEADER_ROW, 1, 1, lastColumn).getDisplayValues()[0].map((header) => text_(header));
  let columnCount = rawHeaderRow.length;
  while (columnCount > 0 && !rawHeaderRow[columnCount - 1]) {
    columnCount -= 1;
  }
  if (columnCount === 0) {
    throw appError_("HEADER_NOT_FOUND", `Header row was not found in sheet: ${sheetName}`);
  }

  const headers = rawHeaderRow.slice(0, columnCount);
  const lastRow = sheet.getLastRow();
  const rows = [];
  if (lastRow >= FIRST_DATA_ROW) {
    const rowCount = lastRow - HEADER_ROW;
    const rawValues = sheet.getRange(FIRST_DATA_ROW, 1, rowCount, columnCount).getValues();
    const displayValues = sheet.getRange(FIRST_DATA_ROW, 1, rowCount, columnCount).getDisplayValues();
    rawValues.forEach((values, index) => {
      if (!text_(displayValues[index][0] || values[0])) {
        return;
      }
      rows.push({
        rowNumber: FIRST_DATA_ROW + index,
        record: recordFromValues_(headers, values),
        displayRecord: recordFromValues_(headers, displayValues[index]),
      });
    });
  }

  const table = {
    sheet,
    headers,
    rows,
  };
  requestCache_.tables[sheetName] = table;
  return table;
}

function recordFromValues_(headers, values) {
  const record = {};
  headers.forEach((header, index) => {
    record[header] = values[index];
  });
  return record;
}

function appendRecord_(sheetName, record) {
  const table = table_(sheetName);
  const rowValues = table.headers.map((header) => {
    if (Object.prototype.hasOwnProperty.call(record, header)) {
      return record[header];
    }
    return "";
  });
  const nextRow = Math.max(table.sheet.getLastRow() + 1, FIRST_DATA_ROW);
  table.sheet.getRange(nextRow, 1, 1, table.headers.length).setValues([rowValues]);
  clearTableCache_(sheetName);
  return nextRow;
}

function setRecordFields_(sheetName, rowNumber, fields) {
  const table = table_(sheetName);
  Object.keys(fields).forEach((fieldName) => {
    const columnIndex = table.headers.indexOf(fieldName);
    if (columnIndex === -1) {
      throw appError_("FIELD_NOT_FOUND", `Field was not found: ${sheetName}.${fieldName}`);
    }
    table.sheet.getRange(rowNumber, columnIndex + 1).setValue(fields[fieldName]);
  });
  clearTableCache_(sheetName);
}

function clearTableCache_(sheetName) {
  if (requestCache_.tables) {
    delete requestCache_.tables[sheetName];
  }
  if (sheetName === "PointLogs" || sheetName === "Students") {
    requestCache_.pointDeltas = null;
    requestCache_.ranks = null;
  }
}

function findRowByField_(sheetName, fieldName, value) {
  const target = text_(value);
  return table_(sheetName).rows.find((row) => rowText_(row, fieldName) === target) || null;
}

function nextId_(prefix) {
  const cleanPrefix = text_(prefix);
  if (!cleanPrefix) {
    throw appError_("ID_PREFIX_REQUIRED", "ID prefix is required.");
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const props = PropertiesService.getScriptProperties();
    const key = `classroom-hq-next-id:${cleanPrefix}`;
    const current = Math.max(toNumber_(props.getProperty(key)), latestIdNumber_(cleanPrefix));
    const next = current + 1;
    props.setProperty(key, String(next));
    return `${cleanPrefix}${String(next).padStart(3, "0")}`;
  } finally {
    lock.releaseLock();
  }
}

function latestIdNumber_(prefix) {
  const pattern = new RegExp(`^${escapeRegExp_(prefix)}(\\d+)$`);
  let max = 0;

  ss_().getSheets().forEach((sheet) => {
    const lastRow = sheet.getLastRow();
    if (lastRow < FIRST_DATA_ROW) {
      return;
    }

    const values = sheet.getRange(FIRST_DATA_ROW, 1, lastRow - HEADER_ROW, 1).getDisplayValues();
    values.forEach(([value]) => {
      const match = text_(value).match(pattern);
      if (match) {
        max = Math.max(max, Number(match[1]));
      }
    });
  });

  return max;
}

function escapeRegExp_(value) {
  return text_(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function sheet_(name) {
  const sheet = ss_().getSheetByName(name);
  if (!sheet) {
    throw appError_("SHEET_NOT_FOUND", `Sheet was not found: ${name}`);
  }
  return sheet;
}

function ss_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function isWithinDateWindow_(startValue, endValue) {
  const now = new Date();
  const start = parseDate_(startValue);
  const end = parseDate_(endValue);
  if (start && now < start) {
    return false;
  }
  if (end && now > end) {
    return false;
  }
  return true;
}

function parseDate_(value) {
  if (!value) {
    return null;
  }
  if (Object.prototype.toString.call(value) === "[object Date]" && !isNaN(value.getTime())) {
    return value;
  }

  const raw = text_(value);
  if (!raw) {
    return null;
  }

  const match = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{1,2}))?/);
  if (match) {
    return new Date(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      Number(match[4] || 0),
      Number(match[5] || 0),
      0,
    );
  }

  const parsed = new Date(raw);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function displayDate_(value) {
  if (!value) {
    return "";
  }
  const date = parseDate_(value);
  if (!date) {
    return text_(value);
  }
  return Utilities.formatDate(date, timezone_(), "yyyy-MM-dd HH:mm");
}

function nowString_() {
  return Utilities.formatDate(new Date(), timezone_(), "yyyy-MM-dd HH:mm");
}

function compareDesc_(a, b) {
  const dateA = parseDate_(a);
  const dateB = parseDate_(b);
  if (dateA && dateB) {
    return dateB.getTime() - dateA.getTime();
  }
  return text_(b).localeCompare(text_(a));
}

function rowText_(row, fieldName) {
  if (row.displayRecord && row.displayRecord[fieldName] !== undefined && text_(row.displayRecord[fieldName]) !== "") {
    return text_(row.displayRecord[fieldName]);
  }
  return text_(row.record[fieldName]);
}

function text_(value) {
  if (value === null || value === undefined) {
    return "";
  }
  return String(value).trim();
}

function toNumber_(value) {
  if (typeof value === "number" && !isNaN(value)) {
    return value;
  }
  const parsed = Number(text_(value).replace(/,/g, ""));
  return isNaN(parsed) ? 0 : parsed;
}

function isTruthy_(value) {
  if (value === true) {
    return true;
  }
  if (value === false || value === null || value === undefined) {
    return false;
  }
  if (typeof value === "number") {
    return value !== 0;
  }
  const normalized = text_(value).toUpperCase();
  return ["Y", "YES", "TRUE", "1", "ON"].indexOf(normalized) !== -1;
}

function appError_(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function json_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}
