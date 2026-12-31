/* =========================================================================
   GROUNDED NATURAL FOODS — app.js
   Data is now backed live by Firebase Firestore (see the FIREBASE block
   below). The `db` object still holds the exact same shape as before and
   is what every render/UI function reads from — it's now a live local
   mirror of Firestore rather than a static mock. Any mutation anywhere in
   the app eventually funnels through scheduleSave(), which pushes the
   whole relevant collection back up to Firestore (debounced), and
   Firestore's onSnapshot listeners keep every open tab/device in sync.
   ========================================================================= */

/* ---------------------------- DATE HELPERS ---------------------------- */
const DOW = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const DAY_KEYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT"]; // schedule days, Sunday added via toggle
const ALL_DAYS = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
function pad(n) {
  return n < 10 ? "0" + n : "" + n;
}
function isoDate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function todayISO() {
  return isoDate(new Date());
}
function storeWallClock(now) {
  return typeof DeliSaturday !== "undefined"
    ? DeliSaturday.wallClock(now)
    : now instanceof Date
    ? now
    : new Date();
}
function storeTodayISO() {
  return typeof DeliSaturday !== "undefined"
    ? DeliSaturday.todayISO()
    : todayISO();
}
// Small filter icon + "Date" label — used only next to actual date FILTERS
// (narrowing a list you're searching), never next to a date you're
// entering as data (pickup date, expiration date, time off dates, etc.),
// so it's a clear, consistent "this narrows what you see" signal.
const DATE_FILTER_LABEL = `<span class="date-filter-label"><svg viewBox="0 0 24 24"><path d="M3 4h18l-7 8v6l-4 2v-8z"/></svg>Date</span>`;
// A soup can only be added to cart if its day hasn't passed, and — if it's
// today's soup — only before 2:00 PM. Shared by both the homepage
// click-to-add and the "+ Soup" picker inside Place Order, so they can't
// drift out of sync with each other.
function soupIsAddable(dateISO) {
  const today = storeTodayISO();
  if (dateISO < today) return false;
  if (dateISO === today) {
    const now = storeWallClock();
    if (now.getHours() * 60 + now.getMinutes() >= 14 * 60) return false;
  }
  return true;
}
function isStoreSaturday() {
  return typeof DeliSaturday !== "undefined" && DeliSaturday.isSaturday();
}
function saturdayKitchenNoticeText() {
  return typeof DeliSaturday !== "undefined"
    ? DeliSaturday.NOTICE
    : "On Saturdays we only have Grab & Go. Paninis and Nutrition Bowls aren't available to order today.";
}
function showSaturdayKitchenNotice() {
  openModal(`<h3>Saturdays Are Grab &amp; Go</h3>
    <p class="deli-saturday-note">${escHtml(saturdayKitchenNoticeText())}</p>
    <div class="modal-actions"><button class="btn" onclick="closeModal()">Got it</button></div>`);
}
function saturdayBlocksBox(box) {
  return (
    isStoreSaturday() &&
    typeof DeliSaturday !== "undefined" &&
    DeliSaturday.isRestrictedBox(box)
  );
}
function saturdayBlocksItemId(itemId) {
  const box = db.deliBoxes.find((b) =>
    (db.deliItemLists[b.id] || []).some((i) => i.id === itemId)
  );
  return saturdayBlocksBox(box);
}
function saturdayBlocksCart(cart) {
  return (
    isStoreSaturday() &&
    typeof DeliSaturday !== "undefined" &&
    DeliSaturday.cartHasRestrictedItems(cart)
  );
}
function startOfWeekMonday(d) {
  const date = new Date(d);
  const day = date.getDay(); // 0 Sun .. 6 Sat
  const diff = day === 0 ? -6 : 1 - day;
  date.setDate(date.getDate() + diff);
  date.setHours(0, 0, 0, 0);
  return date;
}
function addDays(d, n) {
  const nd = new Date(d);
  nd.setDate(nd.getDate() + n);
  return nd;
}
function fmtShort(d) {
  return `${d.getMonth() + 1}/${d.getDate()}`;
}
function formatTime12hr(t) {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  const period = h >= 12 ? "PM" : "AM";
  let h12 = h % 12;
  if (h12 === 0) h12 = 12;
  return `${pad(h12)}:${pad(m)} ${period}`;
}
function weekKeyOf(d) {
  return isoDate(startOfWeekMonday(d));
}
// Shared carousel nav — Prev/label/Next centered on one row, with a
// "Back To Today" button on its own row below (only shown when not
// currently on today), matching the Expirations tab's carousel exactly.
// Used everywhere a Prev/Next/Today control appears, so they can't drift
// out of sync with each other visually.
function carouselNavHTML(opts) {
  return `<div class="cat-daynav" style="flex-direction:column;align-items:center;justify-content:center;gap:8px">
    <div style="display:flex;align-items:center;justify-content:center;gap:10px;width:100%;flex-wrap:wrap">
      <button class="btn small outline" onclick="${opts.prevOnclick}">${
    opts.prevLabel
  }</button>
      <span class="cat-date-label">${opts.dateLabel}</span>
      <button class="btn small outline" onclick="${opts.nextOnclick}">${
    opts.nextLabel
  }</button>
    </div>
    ${
      opts.showToday
        ? `<button class="btn small" onclick="${opts.todayOnclick}">Back To Today</button>`
        : ""
    }
  </div>`;
}
function fmtWeekRange(monday) {
  const sat = addDays(monday, 5);
  return `${MONTHS[monday.getMonth()].slice(
    0,
    3
  )} ${monday.getDate()} – ${MONTHS[sat.getMonth()].slice(
    0,
    3
  )} ${sat.getDate()}`;
}
function lastNMonthLabels(n) {
  const out = [];
  const now = new Date();
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push(MONTHS[d.getMonth()].slice(0, 3));
  }
  return out;
}
// stats.added / stats.checked / stats.pickedUp / stats.dropped / stats.traded
// are each a rolling 12-month window whose LAST index is always "this
// month" (matches lastNMonthLabels' ordering). Whenever real time has moved
// into a new month since this employee's stats were last touched, shift the
// window forward first so old months roll off correctly.
const STAT_KEYS = ["added", "checked", "pickedUp", "dropped", "traded"];
function ensureStatsCurrentMonth(emp) {
  if (!emp.stats) emp.stats = {};
  STAT_KEYS.forEach((k) => {
    if (!emp.stats[k]) emp.stats[k] = Array(12).fill(0);
  });
  const nowKey = `${new Date().getFullYear()}-${pad(
    new Date().getMonth() + 1
  )}`;
  if (emp.statsMonthKey !== nowKey) {
    if (emp.statsMonthKey) {
      const [oy, om] = emp.statsMonthKey.split("-").map(Number);
      const [ny, nm] = nowKey.split("-").map(Number);
      const monthsPassed = Math.max(
        0,
        Math.min((ny - oy) * 12 + (nm - om), 12)
      );
      for (let i = 0; i < monthsPassed; i++) {
        STAT_KEYS.forEach((k) => {
          emp.stats[k].shift();
          emp.stats[k].push(0);
        });
      }
    }
    emp.statsMonthKey = nowKey;
  }
}
// Records one item-added or item-checked-off event against the currently
// logged-in employee (master actions aren't attributed to any employee).
function recordEmployeeStat(kind) {
  if (!session || session.isMaster) return;
  const emp = db.employees.find((e) => e.id === session.employeeId);
  if (!emp) return;
  recordStatForEmployee(emp.id, kind);
}
// Same idea, but for any employee by ID — used when master approves a shift
// swap, since the stat belongs to the employees involved, not to master's
// own (nonexistent) employee record.
function recordStatForEmployee(empId, kind) {
  const emp = db.employees.find((e) => e.id === empId);
  if (!emp) return;
  ensureStatsCurrentMonth(emp);
  emp.stats[kind][11] = (emp.stats[kind][11] || 0) + 1;
  fsdb
    .collection("employees")
    .doc(emp.id)
    .update({ stats: emp.stats, statsMonthKey: emp.statsMonthKey })
    .catch((err) => console.error("Update employee stats failed:", err));
}
// Re-renders destroy and recreate every input in portal-body, which drops focus
// after a single keystroke. Any live-filter input calls this right after
// renderPortalBody() to put focus (and the cursor position) right back where
// it was, so typing feels the same as the persistent top search box.
function reFocusInput(id, cursorPos) {
  const el = document.getElementById(id);
  if (el) {
    el.focus();
    if (typeof cursorPos === "number") {
      try {
        el.setSelectionRange(cursorPos, cursorPos);
      } catch (e) {}
    }
  }
}
// openModal() fully replaces #modal-root's contents every call, which resets
// any scrollable list inside it back to the top — noticeable/annoying on
// modals that re-render themselves on every cart action (adding an item,
// changing a quantity, etc.). This wraps a render function so any
// .search-panel-list inside the modal keeps its scroll position across
// that re-render.
function rerenderModalPreservingScroll(renderFn) {
  const el = document.querySelector("#modal-root .search-panel-list");
  const scrollTop = el ? el.scrollTop : 0;
  renderFn();
  const newEl = document.querySelector("#modal-root .search-panel-list");
  if (newEl) newEl.scrollTop = scrollTop;
}
function escHtmlAttr(s) {
  return (s || "").replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}
// For freeform user text rendered as HTML *content* (not an attribute) —
// e.g. aisle tags, chat messages/events/polls — since those aren't run
// through an attribute-escaping context that already neutralizes < / >.
function escHtml(s) {
  return (s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/* ---------------------------- DATA LAYER (mock) ---------------------------- */
const db = {
  // Master/staff credentials no longer live anywhere in client code —
  // login is real Firebase Authentication now (see attemptLogin).

  settings: {
    showWeekendsSoup: false, // customer + admin soup calendar: show Sat/Sun columns
    showSunSchedule: false, // scheduling grid: show Sunday column
    customPaniniPrice: "", // base price shown on the public Custom Panini box
    customSaladPrice: "", // base price shown on the public Custom Salad box
    uncategorizedOrder: -2, // reorder position of the Uncategorized expiration category
    markdownOrder: -1, // reorder position of the Markdown expiration category
    masterChatIcon: "", // master's own chosen emoji, shown next to their name in Chat
  },

  // Master-managed list of employee roles. Fully custom — add as many as needed
  // from Add Employee or the employee detail page.
  roles: [],

  employees: [],

  categories: [],

  localUpcDb: {},

  expirationItems: [],

  soups: [],
  // Soup size/pricing tiers shown on the Weekly Deli Menu's Soups box.
  // Editable (add/rename sizes, edit price, delete) from the Soup Menu tab.
  soupSizes: [
    { id: "szsm", name: "Small", price: "" },
    { id: "szmd", name: "Medium", price: "" },
    { id: "szlg", name: "Large", price: "" },
  ],
  // soupMenu[monthKey][isoDate] = soupId   monthKey = 'YYYY-MM'
  soupMenu: {},

  // Deli boxes are dynamic — the master adds/renames/deactivates/deletes boxes
  // from the Deli Menu tab. Start blank; use "+ Add Box" to create the first one.
  deliBoxes: [],
  deliItemLists: {},

  // weeklyMenus[weekKey] = { [boxId]: {price, notes, items:[id..]} }
  weeklyMenus: {},

  produceDeals: [],

  // Custom Bar: static (no weekly calendar, like Produce Deals) list of
  // boxes/items available for Custom Panini and/or Custom Salad orders.
  customBarBoxes: [],
  customBarItems: [],

  // Customer orders placed from the public Weekly Deli page.
  orders: [],

  // Employee shift-swap requests: trade, or give-away/pick-up (both are
  // "transfer" — one shift moves from one person to another).
  shiftSwaps: [],

  // Coffee Bar: fixed categories (hot/cold), items with attachable add-ons.
  coffeeItems: [],
  coffeeAddons: [],
  coffeeMilks: [],
  coffeeFlavorCategories: [],
  coffeeFlavors: [],

  // Recipes: binders (like deli boxes) containing recipes.
  recipeBinders: [],
  recipes: [],

  // Dates the store is entirely closed — pickup disabled outright on these.
  // closedDateRecords keeps an optional display name; closedDates stays
  // the id list every existing check already uses.
  closedDates: [],
  closedDateRecords: [],

  // Weeks whose schedule master has published — unpublished weeks are
  // invisible to anyone except master, even if the shifts are already saved.
  // publishedWeekAt[weekKey] is when that week was published (server time),
  // or the document's create time for weeks published before that field
  // existed. Used to spot time-off filed after the schedule went up.
  publishedWeeks: [],
  publishedWeekAt: {},

  // schedule[weekKey][employeeId][DAY] = {start,end}
  schedule: {},
  timeOffRequests: [],
  chatMessages: [],
  siteEdits: [],

  // Meats & Cheese tracker. meatCheeseItems is the master catalog (name,
  // brand, price, notes, emoji, availableWeight rollup — the ONLY thing
  // customers' Firestore reads ever see of inventory, see firestore.rules).
  // meatCheeseSlots is the ordered, flat, per-category list of which
  // catalog item sits in which visual position in the deli case (drag to
  // reorder — see meatCheeseSlotHTML). meatCheeseBlocks are the actual
  // physical pieces (weight, sell-by date, location: "case"|"freezer") —
  // staff-only data, never exposed to customers.
  meatCheeseItems: [],
  meatCheeseSlots: [],
  meatCheeseBlocks: [],
  // Online deli counter. outOfStockAtLbs is the cutoff for availability
  // "auto": pounds at or under this are out of stock. Negative counts are
  // stored as 0 before this comparison.
  deliCounter: { outOfStockAtLbs: 0.25 },
  // Thanksgiving turkeys. Inventory is safe to show customers (no names).
  // Reservations are staff-only and are never emailed or texted.
  turkeyInventory: [],
  turkeyReservations: [],
};

/* ============================================================
   FIREBASE — connected to the "GroundedMarket" project.
   ============================================================
   These values are safe to be public in client-side code — real security
   lives in Firestore/Storage Rules (see the rules provided separately),
   not in hiding these.
   ============================================================ */
const firebaseConfig = {
  apiKey: "AIzaSyCYd08eJkPenGNUkVuRC2ozfe5nTfTye1I",
  authDomain: "groundedmarket-86e50.firebaseapp.com",
  projectId: "groundedmarket-86e50",
  storageBucket: "groundedmarket-86e50.firebasestorage.app",
  messagingSenderId: "518382046314",
  appId: "1:518382046314:web:4bd964d6bf2607cb7a8e13",
};
firebase.initializeApp(firebaseConfig);
const fsdb = firebase.firestore();
const storage = firebase.storage();
const fbauth = firebase.auth();
const fbfunctions = firebase.functions();
// Staff usernames map to synthetic emails because Firebase Auth is
// email-based — staff never see or type the email part.
const toStaffEmail = (u) =>
  `${u.trim().toLowerCase().replace(/\s+/g, "")}@groundedmarket.com`;

// Only `settings` remains a single shared document — it's just two booleans,
// not a growing list, so there's no "record" that a stale save could ever
// clobber (worst case is a flag briefly reverting, not data loss).
const FIRESTORE_COLLECTIONS = ["settings"];
// CRITICAL SAFEGUARD: a collection is only "loaded" once we've successfully
// received real data from Firestore for it (or successfully created it, if
// it was genuinely brand new). Saves are hard-blocked until every single
// collection has loaded — this is what prevents a bug (or a quota/permission
// hiccup on the very first read) from ever pushing blank local defaults up
// and overwriting real data in Firestore. Do not remove this gate.
let loadedCollections = new Set();
// RECORD_COLLECTIONS: every one of these is a real Firestore collection (one
// document per record) rather than a shared array-in-a-document. This is
// what makes it structurally impossible for any client's stale local copy
// to overwrite someone else's addition, edit, or deletion — adding/editing/
// deleting one record only ever touches that record's own document.
// Everything the app stores now lives here except `settings` (see above).
const RECORD_COLLECTIONS = [
  "employees",
  "expirationItems",
  "timeOffRequests",
  "chatMessages",
  "siteEdits",
  "categories",
  "roles",
  "soups",
  "soupSizes",
  "produce",
  "localUpcDb",
  "deliBoxes",
  "deliItems",
  "customBarBoxes",
  "customBarItems",
  "orders",
  "shiftSwaps",
  "coffeeItems",
  "coffeeAddons",
  "coffeeMilks",
  "coffeeFlavorCategories",
  "coffeeFlavors",
  "recipeBinders",
  "recipes",
  "closedDates",
  "publishedWeeks",
  "meatCheeseItems",
  "meatCheeseSlots",
  "meatCheeseBlocks",
];
let loadedRecordCollections = new Set();
// COMPOSITE_COLLECTIONS: same idea as RECORD_COLLECTIONS, but for data that's
// naturally keyed by more than one thing (a soup assignment is per-DAY; a
// weekly deli menu is per-week-per-box; a shift is per-week-per-employee-
// per-day). Each of those individual combinations gets its own document, so
// e.g. editing Monday's soup can never touch Tuesday's, and editing one
// employee's Wednesday shift can never touch anyone else's shift that week.
const COMPOSITE_COLLECTIONS = [
  "soupMenuDays",
  "deliWeeklyMenus",
  "scheduleShifts",
];
let loadedCompositeCollections = new Set();
// Listeners that errored before delivering a first snapshot. Once a
// collection has loaded, a later listener error does not hide data that
// already arrived — the public page only shows a failure message when that
// section has never successfully loaded (otherwise a dropped connection
// would wipe deals the customer can already see).
let failedFirestoreListeners = new Set();
let authBootstrapFailed = false;
function publicSectionStatus(names) {
  if (authBootstrapFailed) return "error";
  let waiting = false;
  for (const name of names) {
    const loaded =
      loadedRecordCollections.has(name) ||
      loadedCompositeCollections.has(name) ||
      loadedCollections.has(name);
    if (loaded) continue;
    if (failedFirestoreListeners.has(name)) return "error";
    waiting = true;
  }
  return waiting ? "loading" : "ready";
}
function markLoaded(name) {
  loadedCollections.add(name);
}
function allCollectionsLoaded() {
  return (
    FIRESTORE_COLLECTIONS.every((n) => loadedCollections.has(n)) &&
    RECORD_COLLECTIONS.every((n) => loadedRecordCollections.has(n)) &&
    COMPOSITE_COLLECTIONS.every((n) => loadedCompositeCollections.has(n))
  );
}

// Guards against a save→listen→save feedback loop: while we're applying data
// that just arrived FROM Firestore, scheduleSave() below is a no-op.
let applyingRemoteUpdate = false;
let saveDebounceTimer = null;
function scheduleSave() {
  if (applyingRemoteUpdate) return;
  if (!allCollectionsLoaded()) return; // never write before every collection has loaded once
  clearTimeout(saveDebounceTimer);
  saveDebounceTimer = setTimeout(saveAllToFirestore, 500);
}
// Remembers the last JSON actually written/read for each shared-doc
// collection, so we skip re-writing a document that hasn't changed. Only
// applies to `settings` now — every record/composite collection saves
// itself directly at the point of mutation instead (see each feature's own
// save/delete functions).
let lastKnownJSON = {};
function saveAllToFirestore() {
  const w = (name, payload) => {
    const json = JSON.stringify(payload);
    if (lastKnownJSON[name] === json) return;
    lastKnownJSON[name] = json;
    fsdb
      .collection("store")
      .doc(name)
      .set(payload)
      .catch((err) => console.error("Firestore save failed:", name, err));
  };
  w("settings", db.settings);
}
// Live-syncs a shared-doc collection (just `settings` now).
function bindDoc(name, applyFn, seedPayload) {
  fsdb
    .collection("store")
    .doc(name)
    .onSnapshot(
      (snap) => {
        if (snap.exists) {
          applyFn(snap.data());
          lastKnownJSON[name] = JSON.stringify(snap.data());
          markLoaded(name);
          afterFirestoreUpdate();
        } else {
          fsdb
            .collection("store")
            .doc(name)
            .set(seedPayload)
            .then(() => {
              lastKnownJSON[name] = JSON.stringify(seedPayload);
              markLoaded(name);
            })
            .catch((err) => console.error("Firestore seed failed:", name, err));
        }
      },
      (err) => {
        // Do NOT mark this collection as loaded on error — that's what keeps
        // scheduleSave() blocked until a real read actually succeeds.
        console.error("Firestore listener failed:", name, err);
      }
    );
}
// Live-syncs one of the RECORD_COLLECTIONS. applyArray receives the full
// current array of records (each with its Firestore doc ID copied onto
// `.id`) every time anything in the collection changes.
function bindRecordCollection(name, applyArray) {
  fsdb.collection(name).onSnapshot(
    (snap) => {
      applyArray(
        snap.docs.map((d) => {
          if (name === "expirationItems")
            return Expirations.withDocumentId(d.id, d.data());
          // createTime is the original publish for weeks saved before
          // publishedAt existed. A later set() does not move it.
          if (name === "publishedWeeks")
            return { id: d.id, ...d.data(), _createTime: d.createTime || null };
          return { id: d.id, ...d.data() };
        })
      );
      failedFirestoreListeners.delete(name);
      loadedRecordCollections.add(name);
      afterFirestoreUpdate();
    },
    (err) => {
      console.error(`${name} listener failed:`, err);
      failedFirestoreListeners.add(name);
      afterFirestoreUpdate();
    }
  );
}
// Orders get their own listener (rather than the generic bindRecordCollection
// above) because arriving orders need to trigger auto-print/notifications —
// but ONLY for orders that arrive after this page has already loaded, never
// for the initial batch of existing orders on page load/refresh.
let ordersLoadedOnce = false;
function bindOrdersCollection() {
  fsdb.collection("orders").onSnapshot(
    (snap) => {
      db.orders = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      loadedRecordCollections.add("orders");
      if (ordersLoadedOnce) {
        snap.docChanges().forEach((change) => {
          if (change.type === "added")
            handleNewOrderArrival({ id: change.doc.id, ...change.doc.data() });
        });
      } else {
        ordersLoadedOnce = true;
      }
      afterFirestoreUpdate();
    },
    (err) => console.error("Orders listener failed:", err)
  );
}
// A staff tab left open keeps the app.js it loaded, and an old build still
// prints a deli order as a custom salad. Every few minutes, compare the
// script versions in this document with a fresh index.html and reload
// once nobody is in the middle of something.
function scriptVersionsIn(html) {
  const versions = {};
  const re = /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let match;
  const source = String(html || "");
  while ((match = re.exec(source))) {
    const src = match[1];
    const queryAt = src.indexOf("?");
    if (queryAt < 0) continue;
    const version = /^v=(\d+)$/.exec(src.slice(queryAt + 1));
    if (!version) continue;
    const file = src.slice(0, queryAt).split("/").pop();
    if (!file || !/\.js$/i.test(file)) continue;
    versions[file] = version[1];
  }
  return versions;
}
function staleTabIsIdle() {
  if (typeof orderCart !== "undefined" && orderCart && orderCart.length) return false;
  const modal = document.getElementById("modal-root");
  if (modal && modal.innerHTML.trim()) return false;
  const active = document.activeElement;
  if (active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return false;
  return true;
}
function reloadIfNewBuild() {
  if (!staleTabIsIdle()) return;
  fetch("index.html", { cache: "no-store" })
    .then((res) => (res.ok ? res.text() : ""))
    .then((html) => {
      if (!html || !staleTabIsIdle()) return;
      const latest = scriptVersionsIn(html);
      if (!latest["app.js"]) return;
      const loaded = scriptVersionsIn(document.documentElement.outerHTML);
      const files = Object.keys(latest).concat(Object.keys(loaded));
      for (let i = 0; i < files.length; i++) {
        if (latest[files[i]] !== loaded[files[i]]) {
          location.reload();
          return;
        }
      }
    })
    .catch((err) => console.error("Build check failed:", err));
}
// Same "added since page load" pattern as bindOrdersCollection above — needed
// so a genuinely new chat message/event/poll can trigger an in-app
// notification, without also firing for the initial batch on page load, or
// for RSVP/poll-vote updates to an existing message (those are "modified"
// doc changes, not "added").
let chatLoadedOnce = false;
function bindChatMessagesCollection() {
  fsdb.collection("chatMessages").onSnapshot(
    (snap) => {
      db.chatMessages = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      loadedRecordCollections.add("chatMessages");
      if (chatLoadedOnce) {
        snap.docChanges().forEach((change) => {
          if (change.type === "added")
            handleNewChatMessage({ id: change.doc.id, ...change.doc.data() });
        });
      } else {
        chatLoadedOnce = true;
      }
      afterFirestoreUpdate();
    },
    (err) => console.error("Chat listener failed:", err)
  );
}
// Same "added since page load" pattern as chat: skip the first snapshot so
// existing pending requests do not fire a notification, then alert master
// when a pickup, swap, or time-off request actually needs a decision.
let timeOffLoadedOnce = false;
let shiftSwapsLoadedOnce = false;
function bindTimeOffRequestsCollection() {
  fsdb.collection("timeOffRequests").onSnapshot(
    (snap) => {
      const previousById = {};
      db.timeOffRequests.forEach((r) => {
        previousById[r.id] = r;
      });
      db.timeOffRequests = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      failedFirestoreListeners.delete("timeOffRequests");
      loadedRecordCollections.add("timeOffRequests");
      if (timeOffLoadedOnce) {
        snap.docChanges().forEach((change) => {
          if (change.type !== "added") return;
          const req = { id: change.doc.id, ...change.doc.data() };
          if (previousById[req.id]) return;
          handleNewTimeOffRequest(req);
        });
      } else {
        timeOffLoadedOnce = true;
      }
      afterFirestoreUpdate();
    },
    (err) => {
      console.error("timeOffRequests listener failed:", err);
      failedFirestoreListeners.add("timeOffRequests");
      afterFirestoreUpdate();
    }
  );
}
function bindShiftSwapsCollection() {
  fsdb.collection("shiftSwaps").onSnapshot(
    (snap) => {
      const previousById = {};
      db.shiftSwaps.forEach((r) => {
        previousById[r.id] = r;
      });
      db.shiftSwaps = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      failedFirestoreListeners.delete("shiftSwaps");
      loadedRecordCollections.add("shiftSwaps");
      if (shiftSwapsLoadedOnce) {
        snap.docChanges().forEach((change) => {
          const req = { id: change.doc.id, ...change.doc.data() };
          const prev = previousById[req.id];
          if (change.type === "added") {
            if (prev) return;
            handleShiftSwapForMasterNotice(req, null);
          } else if (change.type === "modified") {
            handleShiftSwapForMasterNotice(req, prev || null);
          }
        });
      } else {
        shiftSwapsLoadedOnce = true;
      }
      afterFirestoreUpdate();
    },
    (err) => {
      console.error("shiftSwaps listener failed:", err);
      failedFirestoreListeners.add("shiftSwaps");
      afterFirestoreUpdate();
    }
  );
}
// Fires for a genuinely new order: a local (in-tab) notification if
// permission's been granted, and an auto-print IF this specific device has
// a printer IP configured (see printerSetupHTML) — deliberately local to
// this browser/device rather than a shared setting, so only the one device
// actually wired to the kitchen printer ever attempts to print.
// Turns whatever was saved by Auto-Print Setup into the printer's HTTPS
// origin. Accepts a bare IP (what the setup field's placeholder asks for,
// e.g. "192.168.1.50") or a full URL if someone already typed one; falls
// back to the printer's known address if nothing's been set on this device.
// Must be https:// — the printer's built-in web server has a self-signed
// certificate, and this site is served over https, so a plain http request
// to it would be blocked by the browser as mixed content.
function resolvePrinterServerUrl() {
  const raw = (localStorage.getItem("printServerIP") || "").trim();
  if (!raw) return "https://10.0.0.82";
  if (/^https?:\/\//i.test(raw)) return raw.replace(/\/+$/, "");
  return `https://${raw}`;
}
function handleNewOrderArrival(order) {
  if (order.kind === "changeRequest") return; // not a real kitchen order — never auto-print one
  const ip = resolvePrinterServerUrl();

  if (ip && !order.autoprinted) {
    printOrderToPrinter(order, ip)
      .then(() => {
        fsdb
          .collection("orders")
          .doc(order.id)
          .update({ autoprinted: true })
          .catch((err) => console.error("Mark autoprinted failed:", err));
      })
      .catch((err) => console.error("Auto-print failed:", err));
  }
}
// Builds an Epson ePOS-Print XML ticket for one order — talks to the
// printer directly from the browser over the local network, no server
// involved.
function eposEscape(s) {
  return (s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
function eposEnvelope(body) {
  return `<?xml version="1.0" encoding="utf-8"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/">
  <s:Body>
    <epos-print xmlns="http://www.epson-pos.com/schemas/2011/03/epos-print">
      ${body}
    </epos-print>
  </s:Body>
</s:Envelope>`;
}
function eposDeliTicketBody(order) {
  const esc = eposEscape;
  const ticket = DeliCounter.formatDeliTicket(order).split("\n");
  const header = ticket[0] || "DELI ORDER — Meats & Cheese";
  const rest = ticket.slice(1).map(esc).join("&#10;");
  return `<text align="center" width="2" height="2">${esc(header)}&#10;</text>` +
    `<text align="left" width="1" height="1">${rest}&#10;&#10;</text>` +
    `<cut type="feed"/>`;
}
function buildEposPrintXML(order) {
  const esc = eposEscape;
  let body = "";
  // Deli pickup shares the orders collection. Anything that is not a menu,
  // soup, coffee, or meatcheese line used to fall through to "Custom Salad".
  // A deli-only order gets its own ticket. A mixed cart prints a kitchen
  // ticket first, then a deli ticket for the counter lines.
  if (typeof DeliCounter !== "undefined" && DeliCounter.isDeliPickupOrder(order)) {
    return eposEnvelope(eposDeliTicketBody(order));
  }
  const deliItems =
    typeof DeliCounter !== "undefined" ? DeliCounter.deliItemsOf(order) : [];
  const kitchenItems =
    typeof DeliCounter !== "undefined"
      ? DeliCounter.kitchenItemsOf(order)
      : order.items || [];
  if (kitchenItems.length) {
    body += `<text align="center" width="2" height="2">GROUNDED ORDER&#10;&#10;</text>`;
    body += `<text align="left" width="1" height="1">`;
    body += `${esc(order.customerName)}   ${esc(order.customerPhone)}&#10;`;
    body += `Pickup: ${order.pickupDate} ${formatTime12hr(
      order.pickupTime
    )}&#10;`;
    body += `------------------------------&#10;`;
    kitchenItems.forEach((item) => {
      if (
        item.kind === "menu" ||
        item.kind === "soup" ||
        item.kind === "coffee"
      ) {
        body += `x${item.qty}  ${esc(item.name)}&#10;`;
        if (item.note) body += `   note: ${esc(item.note)}&#10;`;
      } else if (item.kind === "meatcheese") {
        if (item.sliceStyle === "whole") {
          body += `${esc(DeliCounter.wholePieceLabel(item.pieceCount))}  ${esc(
            item.name
          )}&#10;`;
        } else {
          body += `${esc(mcFmtLbs(item.weightLbs))} lb ${esc(
            item.sliceStyleLabel || item.sliceStyle || ""
          )}  ${esc(item.name)}&#10;`;
        }
        if (item.note) body += `   note: ${esc(item.note)}&#10;`;
      } else if (item.kind === "custom" || item.customType) {
        body += `x${item.qty || 1}  Custom ${
          item.customType === "panini" ? "Panini" : "Salad"
        }&#10;`;
        (item.selections || []).forEach((sel) => {
          body += `   - ${esc(sel.item)}&#10;`;
        });
        if (item.note) body += `   note: ${esc(item.note)}&#10;`;
      } else {
        body += `x${item.qty || 1}  ${esc(item.name)}&#10;`;
        if (item.note) body += `   note: ${esc(item.note)}&#10;`;
      }
    });
    body += `------------------------------&#10;`;
    if (deliItems.length) {
      body += `Deli meats & cheese print on the next ticket.&#10;`;
    }
    body += `Submitted: ${new Date(
      order.submittedAt
    ).toLocaleString()}&#10;&#10;`;
    body += `</text>`;
    body += `<cut type="feed"/>`;
  }
  if (deliItems.length) {
    body += eposDeliTicketBody(Object.assign({}, order, { items: deliItems }));
  }
  return eposEnvelope(body);
}
function printOrderToPrinter(order, ip) {
  const xml = buildEposPrintXML(order);
  const url = `${ip}/cgi-bin/epos/service.cgi?devid=local_printer&timeout=10000`;
  return fetch(url, {
    method: "POST",
    headers: { "Content-Type": "text/xml; charset=utf-8" },
    body: xml,
  }).then((res) => {
    if (!res.ok) throw new Error("Printer responded with status " + res.status);
    return res.text().then((text) => {
      if (/success="false"/.test(text)) {
        const codeMatch = text.match(/code="([^"]*)"/);
        throw new Error(
          "Printer rejected the job" + (codeMatch ? ": " + codeMatch[1] : "")
        );
      }
      return res;
    });
  });
}
function manualPrintOrder(id) {
  const order = db.orders.find((o) => o.id === id);
  if (!order) return;
  const ip = resolvePrinterServerUrl();

  printOrderToPrinter(order, ip)
    .then(() => {
      fsdb
        .collection("orders")
        .doc(id)
        .update({ autoprinted: true })
        .catch(() => {});
      alert("Sent to printer.");
    })
    .catch((err) => {
      console.error("Manual print failed:", err);
      alert(
        "Couldn't reach the printer. Check the IP address and that this device is on the same WiFi network as the printer."
      );
    });
}
// Printer IP is stored per-device (localStorage), not as a shared Firestore
// setting — only set this on the ONE device actually wired to the kitchen
// printer, so no other device ever double-prints the same order.
function printerSetupHTML() {
  const ip = localStorage.getItem("printServerIP") || "";
  const printerUrl = resolvePrinterServerUrl();

  return `<div class="card">
    <h4>Auto-Print Setup (this device only)</h4>
    <p style="font-size:12.5px;color:var(--ink-soft)">If this device is on the same WiFi network as the kitchen printer, enter the printer's local IP address here (prints go straight to it — no other computer required). Only set this on the one device meant to auto-print — leave it blank everywhere else.</p>
    <div class="field" style="max-width:220px"><label>Printer IP address</label><input type="text" id="printer-ip-input" value="${ip}" placeholder="e.g. 10.0.0.82" onchange="savePrinterIP(this.value)"></div>
    <p style="font-size:12px"><a href="${printerUrl}" target="_blank" rel="noopener">Open printer's setup page →</a><br><span style="color:var(--ink-soft)">If printing suddenly stops working on this device, tap this first — you may just need to re-accept the "not private" warning to re-trust the printer's certificate.</span></p>
  </div>`;
}
function savePrinterIP(val) {
  localStorage.setItem("printServerIP", val.trim());
}

/* ============================================================
   ORDERS TAB (everyone — master, Display, and every employee)
   ============================================================ */
let ordersSearchTerm = "";
let ordersDateFilter = "";
let ordersViewMode = "all"; // 'kitchen' | 'coffee' | 'all'
function orderHasCoffee(o) {
  return (o.items || []).some((i) => i.kind === "coffee");
}
function orderHasNonCoffee(o) {
  return (o.items || []).some((i) => i.kind !== "coffee");
}
function setOrdersViewMode(mode) {
  ordersViewMode = mode;
  renderPortalBody();
}
function ordersModeToggleHTML() {
  const idx = { kitchen: 0, coffee: 1, deli: 2, all: 3 }[ordersViewMode];
  return `<div class="mode-toggle modes-4">
    <button class="mode-toggle-opt ${
      ordersViewMode === "kitchen" ? "active" : ""
    }" onclick="setOrdersViewMode('kitchen')">Kitchen</button>
    <button class="mode-toggle-opt ${
      ordersViewMode === "coffee" ? "active" : ""
    }" onclick="setOrdersViewMode('coffee')">Coffee</button>
    <button class="mode-toggle-opt ${
      ordersViewMode === "deli" ? "active" : ""
    }" onclick="setOrdersViewMode('deli')">Deli</button>
    <button class="mode-toggle-opt ${
      ordersViewMode === "all" ? "active" : ""
    }" onclick="setOrdersViewMode('all')">All</button>
    <div class="mode-toggle-thumb" style="transform:translateX(${
      idx * 100
    }%)"></div>
  </div>`;
}
// Real customer orders — every other consumer of db.orders (list, calendar,
// search, auto-print-on-arrival) must go through this instead of touching
// db.orders directly, so a customer-submitted change request (which lives
// in this same collection, see ORDER CHANGE REQUESTS below) never gets
// mistaken for a real kitchen order.
function realOrders() {
  return db.orders.filter((o) => o.kind !== "changeRequest");
}

/* ============================================================
   ORDER CHANGE REQUESTS (staff side) — a customer's proposed add/remove/
   note, submitted as its own document in the orders collection (see
   submitOrderChangeRequest). Master and every staff member can review and
   apply these, same posture as Time Off / Shift Swap requests: nothing
   ever auto-applies, a human always decides. Approving protects any item
   already marked done — those can't be silently removed by a customer
   request, no matter what was asked for.
   ============================================================ */
function pendingOrderChangeRequests() {
  return db.orders.filter((o) => o.kind === "changeRequest" && o.status === "pending");
}
function orderChangeRequestsSectionHTML() {
  const pending = pendingOrderChangeRequests();
  if (!pending.length) return "";
  return `<details style="margin-bottom:18px" open>
    <summary class="section-title" style="cursor:pointer;display:inline-flex;font-size:20px">Order Change Requests <span class="pill" style="margin-left:8px">${
      pending.length
    }</span></summary>
    ${pending.map(changeRequestCardHTML).join("")}
  </details>`;
}
function changeRequestCardHTML(r) {
  const target = db.orders.find((o) => o.id === r.targetOrderId && o.kind !== "changeRequest");
  const removedNames = (r.removeLineIds || []).map((lineId) => {
    const item = target && (target.items || []).find((i) => i.lineId === lineId);
    return item ? cartLineLabel(item) : "(item no longer on the order)";
  });
  const addedNames = (r.addItems || []).map((i) => cartLineLabel(i));
  return `<div class="card" style="border-color:var(--terracotta)">
    <strong>${escHtmlAttr(r.customerName)}</strong> <span style="font-size:12.5px;color:var(--ink-soft)">${escHtmlAttr(
    r.customerPhone
  )}</span>
    ${
      target
        ? `<p style="font-size:12.5px;color:var(--ink-soft);margin:4px 0">For order: ${target.pickupDate} ${formatTime12hr(
            target.pickupTime
          )}</p>`
        : `<p style="font-size:12.5px;color:var(--red-flag);margin:4px 0">Original order not found — it may have been deleted.</p>`
    }
    ${
      removedNames.length
        ? `<p style="font-size:13px;margin:4px 0"><strong>Remove:</strong> ${removedNames
            .map(escHtmlAttr)
            .join(", ")}</p>`
        : ""
    }
    ${
      addedNames.length
        ? `<p style="font-size:13px;margin:4px 0"><strong>Add:</strong> ${addedNames
            .map(escHtmlAttr)
            .join(", ")}</p>`
        : ""
    }
    ${
      r.note
        ? `<p style="font-size:13px;margin:4px 0"><strong>Note:</strong> ${escHtmlAttr(r.note)}</p>`
        : ""
    }
    <div class="modal-actions" style="justify-content:flex-start;margin-top:8px">
      <button class="btn small" ${
        target ? "" : "disabled"
      } onclick="respondOrderChangeRequest('${r.id}',true)">Approve</button>
      <button class="btn small danger" onclick="respondOrderChangeRequest('${r.id}',false)">Deny</button>
    </div>
  </div>`;
}
function respondOrderChangeRequest(id, approve) {
  const r = db.orders.find((o) => o.id === id);
  if (!r) return;
  const comment =
    prompt(`Add a comment for this ${approve ? "approval" : "denial"} (optional):`) || "";
  r.staffComment = comment;
  if (!approve) {
    r.status = "denied";
    fsdb
      .collection("orders")
      .doc(id)
      .update({ status: "denied", staffComment: comment })
      .catch((err) => console.error("Deny order change request failed:", err));
    renderPortalBody();
    return;
  }
  const target = db.orders.find((o) => o.id === r.targetOrderId && o.kind !== "changeRequest");
  if (!target) {
    alert("Can't find the original order anymore — it may have been deleted.");
    return;
  }
  let blockedCount = 0;
  (r.removeLineIds || []).forEach((lineId) => {
    const idx = (target.items || []).findIndex((i) => i.lineId === lineId);
    if (idx === -1) return;
    if (target.items[idx].done) {
      blockedCount++;
      return;
    }
    target.items.splice(idx, 1);
  });
  target.items = (target.items || []).concat(r.addItems || []);
  target.status = orderStatus(target) === "completed" ? "completed" : "incomplete";
  r.status = "approved";
  const batch = fsdb.batch();
  batch.update(fsdb.collection("orders").doc(target.id), {
    items: target.items,
    status: target.status,
  });
  batch.update(fsdb.collection("orders").doc(id), { status: "approved", staffComment: comment });
  batch.commit().catch((err) => console.error("Apply order change request failed:", err));
  if (blockedCount) {
    alert(
      `${blockedCount} requested removal${
        blockedCount === 1 ? "" : "s"
      } couldn't be applied because ${
        blockedCount === 1 ? "it's" : "they're"
      } already marked complete. Everything else was applied.`
    );
  }
  renderPortalBody();
}

function ordersTabHTML() {
  const term = ordersSearchTerm.toLowerCase();
  let list = realOrders();
  if (term)
    list = list.filter(
      (o) =>
        o.customerName.toLowerCase().includes(term) ||
        o.customerPhone.includes(term) ||
        (o.items || []).some((it) =>
          (it.name || "").toLowerCase().includes(term)
        )
    );
  if (ordersDateFilter)
    list = list.filter((o) => o.pickupDate === ordersDateFilter);
  // The toggle only controls what's VISIBLE/dimmed here — it never touches
  // what actually gets printed, which always includes every item regardless.
  list = ordersMatchingView(list);

  const today = todayISO();
  const upcoming = list.filter((o) => o.pickupDate >= today);
  const past = list
    .filter((o) => o.pickupDate < today)
    .sort((a, b) =>
      b.pickupDate === a.pickupDate
        ? b.pickupTime.localeCompare(a.pickupTime)
        : b.pickupDate.localeCompare(a.pickupDate)
    );

  const groups = {};
  upcoming.forEach((o) => {
    if (!groups[o.pickupDate]) groups[o.pickupDate] = [];
    groups[o.pickupDate].push(o);
  });
  Object.values(groups).forEach((g) =>
    g.sort((a, b) => a.pickupTime.localeCompare(b.pickupTime))
  );
  const dateKeys = Object.keys(groups).sort();

  let html = `<h2 class="section-title">Orders</h2>
    ${orderChangeRequestsSectionHTML()}
    ${ordersModeToggleHTML()}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
      <input type="text" id="orders-search" class="cat-search" style="margin:0;flex:1;min-width:180px" placeholder="Search name, phone, item…" value="${escHtmlAttr(
        ordersSearchTerm
      )}" oninput="const pos=this.selectionStart; ordersSearchTerm=this.value; renderPortalBody(); reFocusInput('orders-search', pos);">
      <span style="display:flex;align-items:center;gap:5px">${DATE_FILTER_LABEL}<input type="date" id="orders-date-filter" value="${ordersDateFilter}" onchange="ordersDateFilter=this.value;renderPortalBody()"></span>
      ${
        ordersDateFilter
          ? `<button class="btn small outline" onclick="ordersDateFilter='';renderPortalBody()">Clear</button>`
          : ""
      }
    </div>`;

  if (!dateKeys.length) html += '<p class="empty-note">No upcoming orders.</p>';
  dateKeys.forEach((dk) => {
    const d = new Date(dk + "T00:00");
    html += `<h3 style="margin-top:18px;font-size:15px;color:var(--brown)">${d.toDateString()}</h3>`;
    html += groups[dk].map(orderCardHTML).join("");
  });

  if (past.length)
    html += `<details style="margin-top:20px"><summary style="cursor:pointer;font-size:13px;color:var(--brown-light)">Past orders (${
      past.length
    })</summary>${past.map(orderCardHTML).join("")}</details>`;
  html += ordersCalendarHTML();
  html += customerListSectionHTML();
  if (session.isMaster || session.isDisplay)
    html += `<div style="margin-top:28px">${printerSetupHTML()}</div>`;
  return html;
}
/* ============================================================
   CUSTOMER LIST (staff side) — every customer who's ordered, grouped by
   phone number (there's no real account id in this phone+PIN design),
   searchable by first/last name as independent keywords, sorted by total
   order count by default. Clicking through shows their full order
   history, reusing the exact same order cards as everywhere else.
   ============================================================ */
let customerListSearchTerm = "";
function customerRoster() {
  const map = {};
  realOrders().forEach((o) => {
    const key = o.customerPhone;
    if (!key) return;
    if (!map[key]) map[key] = { phone: key, name: o.customerName, count: 0, lastSubmitted: "" };
    map[key].count++;
    if ((o.submittedAt || "") > map[key].lastSubmitted) {
      map[key].lastSubmitted = o.submittedAt || "";
      map[key].name = o.customerName; // keep the most recently used name on file
    }
  });
  return Object.values(map).sort((a, b) => b.count - a.count);
}
function customerListSectionHTML() {
  const term = customerListSearchTerm.trim().toLowerCase();
  const keywords = term.split(/\s+/).filter(Boolean);
  const roster = customerRoster().filter(
    (c) => !keywords.length || keywords.every((kw) => c.name.toLowerCase().includes(kw))
  );
  return `<h2 class="section-title" style="margin-top:26px">Customers</h2>
    <div class="field" style="max-width:320px"><input type="text" id="customer-list-search" placeholder="Search customer name…" value="${escAttr(
      customerListSearchTerm
    )}" oninput="const pos=this.selectionStart; customerListSearchTerm=this.value; renderPortalBody(); reFocusInput('customer-list-search', pos);"></div>
    ${
      roster.length
        ? roster
            .map(
              (c) =>
                `<div class="card" style="cursor:pointer" onclick="openCustomerHistoryModal('${escAttr(
                  c.phone
                )}')">
        <div style="display:flex;justify-content:space-between;align-items:center">
          <strong>${escHtmlAttr(c.name)}</strong>
          <span class="pill">${c.count} order${c.count === 1 ? "" : "s"}</span>
        </div>
        <span style="font-size:11.5px;color:var(--ink-soft)">${escHtmlAttr(c.phone)}</span>
      </div>`
            )
            .join("")
        : '<p class="empty-note">No customers match that search.</p>'
    }`;
}
function openCustomerHistoryModal(phone) {
  const orders = realOrders()
    .filter((o) => o.customerPhone === phone)
    .slice()
    .sort((a, b) => (b.submittedAt || "").localeCompare(a.submittedAt || ""));
  const name = orders.length ? orders[0].customerName : phone;
  openModal(`<h3>${escHtmlAttr(name)}</h3>
    <p style="font-size:12.5px;color:var(--ink-soft)">${escHtmlAttr(phone)} · ${
    orders.length
  } order${orders.length === 1 ? "" : "s"}</p>
    <div style="max-height:60vh;overflow-y:auto">${
      orders.length
        ? orders.map(orderCardHTML).join("")
        : '<p class="empty-note">No orders found.</p>'
    }</div>`);
}
let ordersCalMonthOffset = 0;
function ordersCalendarHTML() {
  const base = new Date();
  base.setDate(1);
  base.setMonth(base.getMonth() + ordersCalMonthOffset);
  const monthKey = `${base.getFullYear()}-${pad(base.getMonth() + 1)}`;
  return `<h2 class="section-title" style="margin-top:26px">Orders Calendar</h2>
    ${carouselNavHTML({
      prevLabel: "← Prev",
      nextLabel: "Next →",
      dateLabel: `${MONTHS[base.getMonth()]} ${base.getFullYear()}`,
      prevOnclick: "ordersCalMonthOffset--;renderPortalBody()",
      nextOnclick: "ordersCalMonthOffset++;renderPortalBody()",
      todayOnclick: "ordersCalMonthOffset=0;renderPortalBody()",
      showToday: ordersCalMonthOffset !== 0,
    })}
    <div class="soup-cal-dow cols-7">${dowHeaderHTML(true)}</div>
    <div class="soup-cal cols-7">${buildOrdersCalHTML(monthKey)}</div>`;
}
function buildOrdersCalHTML(monthKey) {
  const [y, m] = monthKey.split("-").map(Number);
  const last = new Date(y, m, 0);
  let cells = "";
  let leadingPlaced = false;
  for (let d = 1; d <= last.getDate(); d++) {
    const date = new Date(y, m - 1, d);
    let dow = date.getDay();
    dow = dow === 0 ? 6 : dow - 1;
    if (!leadingPlaced) { for (let i = 0; i < dow; i++) cells += `<div class="soup-cell empty"></div>`; leadingPlaced = true; }
    const iso = isoDate(date);
    const dayOrders = ordersMatchingView(realOrders()).filter((o) => o.pickupDate === iso);
    const total = dayOrders.length;
    const doneCount = dayOrders.filter((o) => orderStatus(o) === "completed").length;
    const notDoneCount = total - doneCount;
    cells += `<div class="soup-cell">
      <div class="d">${d}</div>
      ${total ? `<div class="exp-cal-count" onclick="openOrdersDayModal('${iso}')">${total}</div>` : ""}
      ${doneCount || notDoneCount ? `<div class="exp-cal-subcounts">
        ${doneCount ? `<span class="exp-cal-done" onclick="event.stopPropagation();openOrdersDayModal('${iso}','done')">${doneCount}</span>` : ""}
        ${notDoneCount ? `<span class="exp-cal-notdone" onclick="event.stopPropagation();openOrdersDayModal('${iso}','notdone')">${notDoneCount}</span>` : ""}
      </div>` : ""}
    </div>`;
  }
  return cells;
}
function ordersMatchingView(list) {
  const source = list || realOrders();
  if (ordersViewMode === "kitchen")
    return source.filter((o) => o.channel !== "deliCounter" && orderHasNonCoffee(o));
  else if (ordersViewMode === "coffee")
    return source.filter((o) => o.channel !== "deliCounter" && orderHasCoffee(o));
  else if (ordersViewMode === "deli")
    return source.filter(
      (o) =>
        o.channel === "deliCounter" ||
        (typeof DeliCounter !== "undefined" &&
          DeliCounter.deliItemsOf(o).length > 0)
    );
  return source.slice();
}
function openOrdersDayModal(dateISO, filterMode) {
  let list = ordersMatchingView(realOrders()).filter((o) => o.pickupDate === dateISO);
  let title = `Orders — ${dateISO}`;
  if (filterMode === "done") { list = list.filter((o) => orderStatus(o) === "completed"); title = `Completed — ${dateISO}`; }
  else if (filterMode === "notdone") { list = list.filter((o) => orderStatus(o) !== "completed"); title = `Not Completed — ${dateISO}`; }
  list = list.slice().sort((a, b) => a.pickupTime.localeCompare(b.pickupTime));
  openModal(`<h3>${title}</h3>
    <div class="search-panel-list" style="max-height:400px">
      ${list.length ? list.map((o) => `<div class="search-panel-row" style="display:block" onclick="closeModal();openOrderDetail('${o.id}')">${formatTime12hr(o.pickupTime)} — ${escHtmlAttr(o.customerName)} <span style="color:var(--ink-soft);font-size:12px">(${orderPillLabel(o)})</span></div>`).join("") : '<div class="search-panel-row">No orders.</div>'}
    </div>`);
}
// Completion is tracked per-ITEM now (item.done), not just per-order, so a
// kitchen-only or coffee-only "mark complete" can genuinely mean it without
// falsely completing the other half of the order. Falls back to the old
// order-level status for orders placed before this existed (no item.done
// data at all yet), so nothing already in the system breaks.
function orderStatus(o) {
  if (
    o &&
    (o.channel === "deliCounter" ||
      (typeof DeliCounter !== "undefined" && DeliCounter.isDeliPickupOrder(o)))
  ) {
    if (o.deliStatus === "pickedUp") return "completed";
    if (o.deliStatus === "ready") return "partial";
    return "incomplete";
  }
  const items = o.items || [];
  if (!items.length)
    return o.status === "completed" ? "completed" : "incomplete";
  const anyItemHasDoneField = items.some((i) => i.done !== undefined);
  if (!anyItemHasDoneField)
    return o.status === "completed" ? "completed" : "incomplete";
  const doneCount = items.filter((i) => i.done).length;
  if (doneCount === 0) return "incomplete";
  if (doneCount === items.length) return "completed";
  return "partial";
}
const ORDER_STATUS_LABEL = {
  completed: "Completed",
  partial: "Partially Complete",
  incomplete: "Incomplete",
};
function orderPillLabel(o) {
  if (
    o &&
    (o.channel === "deliCounter" ||
      (typeof DeliCounter !== "undefined" && DeliCounter.isDeliPickupOrder(o)))
  ) {
    if (o.deliStatus === "pickedUp") return "Deli · Picked Up";
    if (o.deliStatus === "ready") return "Deli · Ready";
    return "Deli · New";
  }
  return ORDER_STATUS_LABEL[orderStatus(o)];
}
function orderCardHTML(o) {
  const status = orderStatus(o);
  const cardClass =
    status === "completed"
      ? ""
      : status === "partial"
      ? "order-partial"
      : "order-incomplete";
  return `<div class="card ${cardClass}" onclick="openOrderDetail('${
    o.id
  }')" style="cursor:pointer">
    <div style="display:flex;justify-content:space-between;align-items:center">
      <strong>${formatTime12hr(o.pickupTime)} — ${escHtmlAttr(
    o.customerName
  )}</strong>
      <span class="pill">${orderPillLabel(o)}</span>
    </div>
    <div style="font-size:12.5px;color:var(--ink-soft)">${
      typeof DeliCounter !== "undefined" && DeliCounter.isDeliPickupOrder(o)
        ? "Deli pickup · "
        : typeof DeliCounter !== "undefined" &&
          DeliCounter.deliItemsOf(o).length
        ? "Includes deli pickup · "
        : ""
    }${escHtmlAttr(
      o.customerPhone
    )} · ${(o.items || []).length} item${
    (o.items || []).length === 1 ? "" : "s"
  }</div>
  </div>`;
}
// dimmed lets the toggle visually de-emphasize items that don't match the
// current Kitchen/Coffee focus, without hiding them — staff can still see
// the whole order, just at a glance which part is theirs to make. A ✓
// shows next to any item already marked done.
function orderItemLineHTML(item, dimmed, orderId, idx) {
  const styleParts = ["display:flex", "align-items:flex-start", "gap:8px"];
  if (dimmed) styleParts.push("opacity:0.4");
  const styleAttr = ` style="${styleParts.join(";")}"`;
  const checkbox = `<input type="checkbox" ${item.done ? "checked" : ""} onchange="toggleOrderItemDone('${orderId}',${idx})" style="margin-top:3px;flex-shrink:0">`;
  let content;
  if (item.kind === "menu" || item.kind === "soup" || item.kind === "coffee") {
    content = `<div><strong>×${item.qty} ${escHtmlAttr(item.name)}</strong>${item.note ? `<br><span style="font-size:12px;color:var(--ink-soft)">Note: ${escHtmlAttr(item.note)}</span>` : ""}</div>`;
  } else if (item.kind === "meatcheese" || item.catalog === "counter") {
    const amount =
      item.sliceStyle === "whole" && typeof DeliCounter !== "undefined"
        ? DeliCounter.wholePieceLabel(item.pieceCount)
        : `${mcFmtLbs(item.weightLbs)} lb ${escHtmlAttr(
            item.sliceStyleLabel || item.sliceStyle || ""
          )}`;
    content = `<div><strong>${amount} — ${escHtmlAttr(item.name)}</strong>${
      item.wholePieceBlockId ? ' <span style="font-size:11px;color:var(--terracotta)">(whole piece)</span>' : ""
    }${item.note ? `<br><span style="font-size:12px;color:var(--ink-soft)">Note: ${escHtmlAttr(item.note)}</span>` : ""}</div>`;
  } else if (item.kind === "custom" || item.customType) {
    const sels = (item.selections || []).map((s) => s.item).join(", ");
    content = `<div><strong>×${item.qty || 1} Custom ${item.customType === "panini" ? "Panini" : "Salad"}</strong><br><span style="font-size:12.5px">${escHtmlAttr(sels)}</span>${item.note ? `<br><span style="font-size:12px;color:var(--ink-soft)">Note: ${escHtmlAttr(item.note)}</span>` : ""}</div>`;
  } else {
    content = `<div><strong>×${item.qty || 1} ${escHtmlAttr(item.name || "Item")}</strong>${item.note ? `<br><span style="font-size:12px;color:var(--ink-soft)">Note: ${escHtmlAttr(item.note)}</span>` : ""}</div>`;
  }
  return `<div class="search-panel-row"${styleAttr}>${checkbox}${content}</div>`;
}
function toggleOrderItemDone(orderId, idx) {
  const o = db.orders.find((x) => x.id === orderId);
  if (!o || !o.items || !o.items[idx]) return;
  const item = o.items[idx];
  item.done = !item.done;
  // Meat & Cheese stock is only ever adjusted at this one moment — marking
  // the line done deducts it (whole-piece removes that exact block; a
  // loose weight is drawn FIFO off the soonest-expiring case blocks),
  // unmarking it restores exactly what was taken. See allocateMeatCheeseStock
  // / restoreMeatCheeseStock below.
  if (item.kind === "meatcheese" && item.catalog !== "counter") {
    if (item.done) allocateMeatCheeseStock(item);
    else restoreMeatCheeseStock(item);
  }
  if (
    typeof DeliCounter !== "undefined" &&
    DeliCounter.isCounterDeliLine(item)
  ) {
    applyCounterDeliStock(item, item.done);
  }
  o.status = orderStatus(o) === "completed" ? "completed" : "incomplete";
  fsdb.collection("orders").doc(orderId).update({ items: o.items, status: o.status }).catch((err) => console.error("Update order item failed:", err));
  openOrderDetail(orderId);
}
function applyCounterDeliStock(item, take) {
  if (
    typeof DeliCounter === "undefined" ||
    !DeliCounter.isCounterDeliLine(item) ||
    item.sliceStyle === "whole"
  )
    return;
  const cat =
    typeof deliFind === "function" ? deliFind(item.itemId) : null;
  if (!cat) return;
  const weight = DeliCounter.normalizeLbs(item.weightLbs);
  if (weight <= 0) return;
  if (take) {
    if (item.stockTakenLbs) return;
    const next = DeliCounter.normalizeLbs(
      Math.max(0, (Number(cat.lbsOnHand) || 0) - weight)
    );
    cat.lbsOnHand = next;
    cat.inStock = DeliCounter.effectiveInStock(
      DeliCounter.availabilityOf(cat),
      next,
      typeof deliThreshold === "function" ? deliThreshold() : 0.25
    );
    item.stockTakenLbs = weight;
  } else if (item.stockTakenLbs) {
    const next = DeliCounter.normalizeLbs(
      (Number(cat.lbsOnHand) || 0) + item.stockTakenLbs
    );
    cat.lbsOnHand = next;
    cat.inStock = DeliCounter.effectiveInStock(
      DeliCounter.availabilityOf(cat),
      next,
      typeof deliThreshold === "function" ? deliThreshold() : 0.25
    );
    delete item.stockTakenLbs;
  } else {
    return;
  }
  if (typeof deliPersistItems === "function") {
    deliPersistItems([
      { id: cat.id, lbsOnHand: cat.lbsOnHand, inStock: cat.inStock },
    ]).catch((err) => console.error("Update deli stock failed:", err));
  }
}
function openOrderDetail(id) {
  const o = db.orders.find((x) => x.id === id);
  if (!o) return;
  if (o.channel === "deliCounter" && typeof deliOpenStaffOrder === "function") {
    deliOpenStaffOrder(o);
    return;
  }
  const items = o.items || [];
  let scope, scopeLabel;
  if (ordersViewMode === "kitchen") {
    scope = items.filter((i) => i.kind !== "coffee");
    scopeLabel = "Kitchen";
  } else if (ordersViewMode === "coffee") {
    scope = items.filter((i) => i.kind === "coffee");
    scopeLabel = "Coffee";
  } else {
    scope = items;
    scopeLabel = "All";
  }
  const allScopeDone = scope.length > 0 && scope.every((i) => i.done);
  const itemsHTML = items
    .map((item, idx) => {
      const isDeliLine =
        typeof DeliCounter !== "undefined" &&
        DeliCounter.isCounterDeliLine(item);
      const dim =
        (ordersViewMode === "kitchen" &&
          (item.kind === "coffee" || isDeliLine)) ||
        (ordersViewMode === "coffee" && item.kind !== "coffee") ||
        (ordersViewMode === "deli" && !isDeliLine);
      return orderItemLineHTML(item, dim, o.id, idx);
    })
    .join("");
  openModal(`<h3>Order — ${escHtmlAttr(o.customerName)}</h3>
    <p style="font-size:13px;color:var(--ink-soft)">${escHtmlAttr(
      o.customerPhone
    )} · Pickup ${o.pickupDate} ${formatTime12hr(
    o.pickupTime
  )}<br>Submitted ${new Date(
    o.submittedAt
  ).toLocaleString()}<br>Status: <strong>${
    ORDER_STATUS_LABEL[orderStatus(o)]
  }</strong>${
    typeof DeliCounter !== "undefined" && DeliCounter.deliItemsOf(o).length
      ? "<br>Meats and cheeses are paid at pickup. Marking those lines done takes pounds off the online case."
      : ""
  }</p>
    <div class="search-panel-list" style="max-height:320px;margin:10px 0">
      ${itemsHTML || '<div class="search-panel-row">No items.</div>'}
    </div>
    <div class="modal-actions" style="justify-content:space-between">
      <button class="btn danger" onclick="deleteOrder('${id}')">Delete</button>
      <button class="btn outline" onclick="manualPrintOrder('${id}')">🖨️ Print</button>
      <button class="btn ${allScopeDone ? "outline" : ""}" ${
    scope.length === 0 ? "disabled" : ""
  } onclick="toggleOrderCompletion('${id}')">${
    allScopeDone
      ? `Mark ${scopeLabel} Incomplete`
      : `Mark ${scopeLabel} Complete`
  }</button>
    </div>`);
}
function deleteOrder(id) {
  const existing = db.orders.find((o) => o.id === id);
  if (
    existing &&
    (existing.channel === "deliCounter" ||
      (typeof DeliCounter !== "undefined" &&
        DeliCounter.deliItemsOf(existing).length))
  ) {
    alert("Deli pickup orders stay on record. Mark the order Picked Up, or mark the deli lines done, instead of deleting it.");
    return;
  }
  if (!confirm("Delete this order? This cannot be undone.")) return;
  db.orders = db.orders.filter((o) => o.id !== id);
  fsdb
    .collection("orders")
    .doc(id)
    .delete()
    .catch((err) => console.error("Delete order failed:", err));
  closeModal();
  renderPortalBody();
}
// Only touches the items in the CURRENT toggle's scope — marking an order
// complete while in Kitchen mode never marks its coffee items, and vice
// versa. In All mode it marks (or clears) every item.
function toggleOrderCompletion(id) {
  const o = db.orders.find((x) => x.id === id);
  if (!o) return;
  const items = o.items || [];
  let scope;
  if (ordersViewMode === "kitchen")
    scope = items.filter((i) => i.kind !== "coffee");
  else if (ordersViewMode === "coffee")
    scope = items.filter((i) => i.kind === "coffee");
  else scope = items;
  if (!scope.length) return;
  const allDone = scope.every((i) => i.done);
  scope.forEach((i) => {
    const nextDone = !allDone;
    if (
      typeof DeliCounter !== "undefined" &&
      DeliCounter.isCounterDeliLine(i) &&
      !!i.done !== nextDone
    ) {
      applyCounterDeliStock(i, nextDone);
    }
    i.done = nextDone;
  });
  // Keep the legacy order-level status roughly in sync too, in case
  // anything still reads it directly — the real UI always uses
  // orderStatus(), which is item-driven.
  o.status = orderStatus(o) === "completed" ? "completed" : "incomplete";
  fsdb
    .collection("orders")
    .doc(id)
    .update({ items: o.items, status: o.status })
    .catch((err) => console.error("Update order status failed:", err));
  closeModal();
  renderPortalBody();
}
// Live-syncs one of the COMPOSITE_COLLECTIONS. applyDocs receives the raw
// list of {id, ...data} documents (id is the composite key, e.g. a date, or
// "weekKey__boxId") — each collection's own rebuild function turns that
// back into the nested shape the rest of the app reads from `db`.
function bindCompositeCollection(name, applyDocs) {
  fsdb.collection(name).onSnapshot(
    (snap) => {
      applyDocs(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      failedFirestoreListeners.delete(name);
      loadedCompositeCollections.add(name);
      afterFirestoreUpdate();
    },
    (err) => {
      console.error(`${name} listener failed:`, err);
      failedFirestoreListeners.add(name);
      afterFirestoreUpdate();
    }
  );
}
// One-time migration: if a record collection's data still lives in its old
// shared document (from before this change), and the new collection is
// empty, copy every record over automatically so nobody has to re-enter
// anything. Safe to call on every load — it's a no-op once the new
// collection already has data in it, and it's also a no-op if the old
// document was itself already empty (nothing to recover in that case).
function migrateRecordCollectionIfNeeded(
  collectionName,
  oldDocName,
  extractList
) {
  fsdb
    .collection(collectionName)
    .limit(1)
    .get()
    .then((snap) => {
      if (!snap.empty) return;
      fsdb
        .collection("store")
        .doc(oldDocName)
        .get()
        .then((oldDoc) => {
          if (!oldDoc.exists) return;
          const list = extractList(oldDoc.data() || {}) || [];
          if (!list.length) return;
          const batch = fsdb.batch();
          list.forEach((item) => {
            const { id, ...rest } = item;
            if (id) batch.set(fsdb.collection(collectionName).doc(id), rest);
          });
          batch
            .commit()
            .catch((err) =>
              console.error(`${collectionName} migration failed:`, err)
            );
        })
        .catch((err) =>
          console.error(`${collectionName} migration read failed:`, err)
        );
    })
    .catch((err) =>
      console.error(`${collectionName} migration check failed:`, err)
    );
}
// Same idea, but for the RECORD_COLLECTIONS keyed by a natural string (like
// a role name or a UPC) rather than a generated id.
function migrateKeyedRecordCollectionIfNeeded(
  collectionName,
  oldDocName,
  extractMap
) {
  fsdb
    .collection(collectionName)
    .limit(1)
    .get()
    .then((snap) => {
      if (!snap.empty) return;
      fsdb
        .collection("store")
        .doc(oldDocName)
        .get()
        .then((oldDoc) => {
          if (!oldDoc.exists) return;
          const map = extractMap(oldDoc.data() || {}) || {};
          const keys = Object.keys(map);
          if (!keys.length) return;
          const batch = fsdb.batch();
          keys.forEach((k) => {
            batch.set(fsdb.collection(collectionName).doc(k), map[k]);
          });
          batch
            .commit()
            .catch((err) =>
              console.error(`${collectionName} migration failed:`, err)
            );
        })
        .catch((err) =>
          console.error(`${collectionName} migration read failed:`, err)
        );
    })
    .catch((err) =>
      console.error(`${collectionName} migration check failed:`, err)
    );
}
// Migrates the old `roles` shared doc (array of plain strings) into the new
// per-role collection, keyed by role name.
function migrateRolesIfNeeded() {
  fsdb
    .collection("roles")
    .limit(1)
    .get()
    .then((snap) => {
      if (!snap.empty) return;
      fsdb
        .collection("store")
        .doc("roles")
        .get()
        .then((oldDoc) => {
          if (!oldDoc.exists) return;
          const list = (oldDoc.data() || {}).list || [];
          if (!list.length) return;
          const batch = fsdb.batch();
          list.forEach((name) => {
            if (name) batch.set(fsdb.collection("roles").doc(name), {});
          });
          batch
            .commit()
            .catch((err) => console.error("roles migration failed:", err));
        })
        .catch((err) => console.error("roles migration read failed:", err));
    })
    .catch((err) => console.error("roles migration check failed:", err));
}
// Migrates the old `soupMenu` shared doc (nested monthKey -> dateISO ->
// soupId) into the new per-day collection, keyed by the date itself.
function migrateSoupMenuIfNeeded() {
  fsdb
    .collection("soupMenuDays")
    .limit(1)
    .get()
    .then((snap) => {
      if (!snap.empty) return;
      fsdb
        .collection("store")
        .doc("soupMenu")
        .get()
        .then((oldDoc) => {
          if (!oldDoc.exists) return;
          const nested = (oldDoc.data() || {}).data || {};
          const batch = fsdb.batch();
          let any = false;
          Object.values(nested).forEach((monthObj) => {
            Object.entries(monthObj || {}).forEach(([dateISO, soupId]) => {
              if (!soupId) return;
              batch.set(fsdb.collection("soupMenuDays").doc(dateISO), {
                soupId,
              });
              any = true;
            });
          });
          if (any)
            batch
              .commit()
              .catch((err) => console.error("soupMenu migration failed:", err));
        })
        .catch((err) => console.error("soupMenu migration read failed:", err));
    })
    .catch((err) => console.error("soupMenu migration check failed:", err));
}
// Migrates the old `deli` shared doc (boxes + itemLists + weeklyMenus all
// bundled together) into three separate collections.
function migrateDeliIfNeeded() {
  fsdb
    .collection("deliBoxes")
    .limit(1)
    .get()
    .then((snap) => {
      if (!snap.empty) return;
      fsdb
        .collection("store")
        .doc("deli")
        .get()
        .then((oldDoc) => {
          if (!oldDoc.exists) return;
          const data = oldDoc.data() || {};
          const boxes = data.boxes || [];
          const itemLists = data.itemLists || {};
          const weeklyMenus = data.weeklyMenus || {};
          const batch = fsdb.batch();
          let any = false;
          boxes.forEach((b) => {
            const { id, ...rest } = b;
            if (id) {
              batch.set(fsdb.collection("deliBoxes").doc(id), rest);
              any = true;
            }
          });
          Object.entries(itemLists).forEach(([boxId, items]) => {
            (items || []).forEach((item) => {
              const { id, ...rest } = item;
              if (id) {
                batch.set(fsdb.collection("deliItems").doc(id), {
                  ...rest,
                  boxId,
                });
                any = true;
              }
            });
          });
          Object.entries(weeklyMenus).forEach(([weekKey, boxMap]) => {
            Object.entries(boxMap || {}).forEach(([boxId, menuData]) => {
              batch.set(
                fsdb.collection("deliWeeklyMenus").doc(`${weekKey}__${boxId}`),
                menuData
              );
              any = true;
            });
          });
          if (any)
            batch
              .commit()
              .catch((err) => console.error("deli migration failed:", err));
        })
        .catch((err) => console.error("deli migration read failed:", err));
    })
    .catch((err) => console.error("deli migration check failed:", err));
}
// Migrates the old `schedule` shared doc (nested weekKey -> empId -> dayKey
// -> shift) into the new per-shift collection.
function migrateScheduleIfNeeded() {
  fsdb
    .collection("scheduleShifts")
    .limit(1)
    .get()
    .then((snap) => {
      if (!snap.empty) return;
      fsdb
        .collection("store")
        .doc("schedule")
        .get()
        .then((oldDoc) => {
          if (!oldDoc.exists) return;
          const data = (oldDoc.data() || {}).data || {};
          const batch = fsdb.batch();
          let any = false;
          Object.entries(data).forEach(([weekKey, empMap]) => {
            Object.entries(empMap || {}).forEach(([empId, dayMap]) => {
              Object.entries(dayMap || {}).forEach(([dayKey, shift]) => {
                batch.set(
                  fsdb
                    .collection("scheduleShifts")
                    .doc(`${weekKey}__${empId}__${dayKey}`),
                  shift
                );
                any = true;
              });
            });
          });
          if (any)
            batch
              .commit()
              .catch((err) => console.error("schedule migration failed:", err));
        })
        .catch((err) => console.error("schedule migration read failed:", err));
    })
    .catch((err) => console.error("schedule migration check failed:", err));
}
// Rebuild helpers: turn the flat list of composite documents back into the
// nested shape the rest of the app already reads from `db`.
function rebuildSoupMenu(docs) {
  const nested = {};
  docs.forEach((d) => {
    const dateISO = d.id;
    const monthKey = dateISO.slice(0, 7);
    if (!nested[monthKey]) nested[monthKey] = {};
    nested[monthKey][dateISO] = d.soupId;
  });
  db.soupMenu = nested;
}
function rebuildDeliWeeklyMenus(docs) {
  const nested = {};
  docs.forEach((d) => {
    const sep = d.id.indexOf("__");
    const weekKey = d.id.slice(0, sep),
      boxId = d.id.slice(sep + 2);
    if (!nested[weekKey]) nested[weekKey] = {};
    nested[weekKey][boxId] = {
      price: d.price || "",
      notes: d.notes || "",
      items: d.items || [],
      itemOrder: d.itemOrder || null,
    };
  });
  db.weeklyMenus = nested;
}
function rebuildSchedule(docs) {
  const nested = {};
  docs.forEach((d) => {
    const [weekKey, empId, dayKey] = d.id.split("__");
    if (!nested[weekKey]) nested[weekKey] = {};
    if (!nested[weekKey][empId]) nested[weekKey][empId] = {};
    nested[weekKey][empId][dayKey] = {
      start: d.start,
      end: d.end,
      notes: d.notes || "",
      role: d.role || "", // only ever set on open-shift pseudo entries; harmless no-op elsewhere
    };
  });
  db.schedule = nested;
}
function rebuildDeliItemLists(docs) {
  const map = {};
  docs.forEach((d) => {
    const { boxId, ...item } = d;
    if (!map[boxId]) map[boxId] = [];
    map[boxId].push(item);
  });
  db.deliItemLists = map;
}
function initFirebaseSync() {
  bindDoc(
    "settings",
    (d) => {
      db.settings = {
        showWeekendsSoup: !!d.showWeekendsSoup,
        showSunSchedule: !!d.showSunSchedule,
        customPaniniPrice: d.customPaniniPrice || "",
        customSaladPrice: d.customSaladPrice || "",
        uncategorizedOrder:
          d.uncategorizedOrder != null ? d.uncategorizedOrder : -2,
        markdownOrder: d.markdownOrder != null ? d.markdownOrder : -1,
        masterChatIcon: d.masterChatIcon || "",
      };
    },
    db.settings
  );

  migrateRecordCollectionIfNeeded("employees", "employees", (d) => d.list);
  bindRecordCollection("employees", (arr) => {
    db.employees = arr.sort(
      (a, b) =>
        (a.order != null ? a.order : 0) - (b.order != null ? b.order : 0)
    );
    runAutoDeactivations();
  });
  migrateRecordCollectionIfNeeded(
    "expirationItems",
    "expirations",
    (d) => d.items
  );
  bindRecordCollection("expirationItems", (arr) => {
    db.expirationItems = arr;
  });
  migrateRecordCollectionIfNeeded(
    "timeOffRequests",
    "timeOffRequests",
    (d) => d.list
  );
  bindTimeOffRequestsCollection();
  migrateRecordCollectionIfNeeded("chatMessages", "chat", (d) => d.list);
  bindChatMessagesCollection();
  bindRecordCollection("siteEdits", (arr) => {
    db.siteEdits = arr;
  });
  migrateRecordCollectionIfNeeded("categories", "categories", (d) => d.list);
  bindRecordCollection("categories", (arr) => {
    db.categories = arr.sort(
      (a, b) =>
        (a.order != null ? a.order : 0) - (b.order != null ? b.order : 0)
    );
  });
  migrateRecordCollectionIfNeeded("soups", "soups", (d) => d.list);
  bindRecordCollection("soups", (arr) => {
    db.soups = arr;
  });
  migrateRecordCollectionIfNeeded("soupSizes", "soupSizes", (d) => d.list);
  bindRecordCollection("soupSizes", (arr) => {
    db.soupSizes = arr.sort(
      (a, b) =>
        (a.order != null ? a.order : 0) - (b.order != null ? b.order : 0)
    );
  });
  migrateRecordCollectionIfNeeded("produce", "produce", (d) => d.list);
  // One flat list. `order` is optional; a deal without it stays where this
  // snapshot already put it (document id), which is the ad's old layout.
  bindRecordCollection("produce", (arr) => {
    db.produceDeals = ProduceOrder.orderProduceDeals(arr);
  });
  bindRecordCollection("customBarBoxes", (arr) => {
    db.customBarBoxes = arr.sort(
      (a, b) =>
        (a.order != null ? a.order : 0) - (b.order != null ? b.order : 0)
    );
  });
  bindRecordCollection("customBarItems", (arr) => {
    db.customBarItems = arr;
  });
  bindOrdersCollection();
  setInterval(reloadIfNewBuild, 5 * 60 * 1000);
  bindShiftSwapsCollection();
  bindRecordCollection("coffeeItems", (arr) => {
    db.coffeeItems = arr;
  });
  bindRecordCollection("coffeeAddons", (arr) => {
    db.coffeeAddons = arr;
  });
  bindRecordCollection("coffeeMilks", (arr) => {
    db.coffeeMilks = arr;
  });
  bindRecordCollection("coffeeFlavorCategories", (arr) => {
    db.coffeeFlavorCategories = arr.sort(
      (a, b) =>
        (a.order != null ? a.order : 0) - (b.order != null ? b.order : 0)
    );
  });
  bindRecordCollection("coffeeFlavors", (arr) => {
    db.coffeeFlavors = arr;
  });
  bindRecordCollection("recipeBinders", (arr) => {
    db.recipeBinders = arr.sort(
      (a, b) =>
        (a.order != null ? a.order : 0) - (b.order != null ? b.order : 0)
    );
  });
  bindRecordCollection("recipes", (arr) => {
    db.recipes = arr;
  });
  bindRecordCollection("closedDates", (arr) => {
    db.closedDateRecords = arr.map((d) => ({
      id: d.id,
      name: typeof d.name === "string" ? d.name.trim() : "",
    }));
    db.closedDates = db.closedDateRecords.map((d) => d.id);
  });
  bindRecordCollection("publishedWeeks", (arr) => {
    db.publishedWeeks = arr.map((d) => d.id);
    const publishedAt = {};
    arr.forEach((d) => {
      publishedAt[d.id] = d.publishedAt || d._createTime || null;
    });
    db.publishedWeekAt = publishedAt;
  });
  bindRecordCollection("meatCheeseItems", (arr) => {
    db.meatCheeseItems = arr;
  });
  bindRecordCollection("meatCheeseSlots", (arr) => {
    db.meatCheeseSlots = arr.sort(
      (a, b) =>
        (a.order != null ? a.order : 0) - (b.order != null ? b.order : 0)
    );
  });
  bindRecordCollection("meatCheeseBlocks", (arr) => {
    db.meatCheeseBlocks = arr;
  });
  if (typeof deliBindSettings === "function") deliBindSettings();
  migrateKeyedRecordCollectionIfNeeded(
    "localUpcDb",
    "localUpcDb",
    (d) => d.map
  );
  bindRecordCollection("localUpcDb", (arr) => {
    const map = {};
    arr.forEach((r) => {
      map[r.id] = { brand: r.brand, description: r.description };
    });
    db.localUpcDb = map;
  });
  migrateRolesIfNeeded();
  bindRecordCollection("roles", (arr) => {
    db.roles = arr.map((r) => r.id);
  });

  migrateDeliIfNeeded();
  bindRecordCollection("deliBoxes", (arr) => {
    db.deliBoxes = arr.sort(
      (a, b) =>
        (a.order != null ? a.order : 0) - (b.order != null ? b.order : 0)
    );
  });
  bindRecordCollection("deliItems", (arr) => {
    rebuildDeliItemLists(arr);
  });
  bindCompositeCollection("deliWeeklyMenus", (docs) => {
    rebuildDeliWeeklyMenus(docs);
  });

  migrateSoupMenuIfNeeded();
  bindCompositeCollection("soupMenuDays", (docs) => {
    rebuildSoupMenu(docs);
  });

  migrateScheduleIfNeeded();
  bindCompositeCollection("scheduleShifts", (docs) => {
    rebuildSchedule(docs);
    runAutoDeactivations();
  });
}
// Re-renders whatever's currently on screen after data arrives from another
// device/tab. Restores the employee-detail sub-view instead of bouncing
// back to the list, if that's what was open.
function afterFirestoreUpdate() {
  applyingRemoteUpdate = true;
  // If an employee session restored before the employees collection loaded,
  // fill in their real name the moment it arrives.
  if (session && session.employeeId && session.name === "…") {
    const emp = db.employees.find((e) => e.id === session.employeeId);
    if (emp) {
      session.name = emp.name;
      const el = document.getElementById("portal-user");
      if (el) el.textContent = emp.name;
    }
  }
  if (session && document.getElementById("portal-tabs")) {
    if (session.isMaster) {
      renderPortalTabs();
    } else {
      const showTurkeys = typeof canSeeTurkeys === "function" && canSeeTurkeys();
      const hasTurkeys = !!document.querySelector('.portal-tab[data-tab="Turkeys"]');
      if (showTurkeys !== hasTurkeys) renderPortalTabs();
    }
  }
  ensureTurkeyPortal();
  if (!document.getElementById("view-public").classList.contains("hidden")) {
    renderPublic();
  }
  if (
    session &&
    !document.getElementById("view-portal").classList.contains("hidden")
  ) {
    if (activeTab === "Employees" && viewingEmployeeId) {
      if (db.employees.find((e) => e.id === viewingEmployeeId))
        openEmployeeDetail(viewingEmployeeId);
      else {
        viewingEmployeeId = null;
        renderPortalBody();
      }
    } else {
      renderPortalBody();
    }
  }
  if (typeof deliRefreshManageIfWaiting === "function") deliRefreshManageIfWaiting();
  applyingRemoteUpdate = false;
}

function newId(prefix) {
  return prefix + Math.random().toString(36).slice(2, 9);
}
// Time-off requests hold a date RANGE (startDate/endDate). Older records
// only had a single `date` field — this falls back gracefully so nothing
// existing breaks.
function reqDateRange(r) {
  const startDate = r.startDate || r.date;
  const endDate = r.endDate || r.date || r.startDate;
  return { startDate, endDate };
}
function fmtReqDateRange(r) {
  const { startDate, endDate } = reqDateRange(r);
  return startDate === endDate ? startDate : `${startDate} → ${endDate}`;
}
function reqCoversDate(r, dateISO) {
  const { startDate, endDate } = reqDateRange(r);
  return startDate <= dateISO && dateISO <= endDate;
}
// Which time-off requests the portal will show. Documents stay in Firestore.
//
// Hidden when:
//   - Delete wrote `deleted: true`. Master can update a request, but the
//     security rules do not allow delete, so a hard delete was rejected,
//     the live listener put the row back, and it looked like nothing
//     happened. The flag is an update the master is already allowed to make.
//   - kind is "absence". Those are Sick / Call Off records (see
//     confirmCallOff), kept in this same collection so no new Firestore
//     collection is required. They render on the employee page's
//     Attendance / Call-off History, not in any time-off list, and they
//     must not paint a day as "Off" on the schedule.
//   - employeeId matches nobody (the account was deleted). Those render
//     as a blank name ("— —").
//   - the employee is inactive and has no deactivation date.
//   - a deactivation date is on file and the request does not end before
//     that date. Deactivate sets the date to today and takes them off the
//     schedule from that day on; a future date does the same once it
//     arrives. Requests that finished earlier stay. Anything that touches
//     the cutoff day or runs past it is hidden, including requests filed
//     before they left.
function isAbsenceRecord(r) {
  return !!(r && r.kind === "absence");
}
function absenceReasonLabel(reason) {
  if (reason === "sick") return "Sick";
  if (reason === "calloff") return "Call Off";
  return "Call Off";
}
function timeOffRequestVisible(r) {
  if (!r || r.deleted || isAbsenceRecord(r)) return false;
  const emp = db.employees.find((e) => e.id === r.employeeId);
  if (!emp) return false;
  const cutoff = emp.deactivateDate || "";
  if (cutoff) {
    const { endDate } = reqDateRange(r);
    return !!endDate && endDate < cutoff;
  }
  return emp.active !== false;
}
function visibleTimeOffRequests() {
  return db.timeOffRequests.filter(timeOffRequestVisible);
}
// Sick / Call Off entries for one employee, newest shift date first.
// Shown on the employee page even after the person is inactive — this is
// a record of what happened, not a request still in play. Deleted rows
// stay in Firestore (same `deleted` flag as time off) and drop out here.
function visibleAbsencesForEmployee(empId) {
  return db.timeOffRequests
    .filter(
      (r) => r && !r.deleted && isAbsenceRecord(r) && r.employeeId === empId
    )
    .sort((a, b) => {
      const byDate = (b.startDate || "").localeCompare(a.startDate || "");
      if (byDate) return byDate;
      return (b.createdAt || "").localeCompare(a.createdAt || "");
    });
}
function absenceHistoryHTML(empId) {
  const rows = visibleAbsencesForEmployee(empId);
  if (!rows.length)
    return '<p class="empty-note">No call-offs recorded.</p>';
  return rows
    .map((r) => {
      const past = (r.startDate || "") < todayISO();
      const note = (r.comment || "").trim();
      return `<div class="timeoff-list-item" style="opacity:${past ? 0.55 : 1}">
        ${escHtml(r.startDate || "—")} ${formatTime12hr(r.start)} - ${formatTime12hr(
          r.end
        )} <span class="absence-reason">${absenceReasonLabel(r.reason)}</span>
        ${
          note
            ? `<br><span style="font-size:12.5px;color:var(--ink-soft)">Note: ${escHtml(
                note
              )}</span>`
            : ""
        }
        <br><span style="font-size:12.5px;color:var(--ink-soft)">Recorded by ${escHtml(
          r.recordedByName || "Master"
        )}</span>
        <div class="modal-actions" style="justify-content:flex-start;margin-top:8px">
          <button class="btn small outline" onclick="deleteAbsenceRecord('${
            r.id
          }')">Remove</button>
        </div>
      </div>`;
    })
    .join("");
}
function deleteAbsenceRecord(id) {
  if (
    !confirm(
      "Remove this call-off from their history? This does not put them back on the shift."
    )
  )
    return;
  const r = db.timeOffRequests.find((x) => x.id === id);
  if (!r || !isAbsenceRecord(r)) return;
  r.deleted = true;
  if (viewingEmployeeId) openEmployeeDetail(viewingEmployeeId);
  fsdb
    .collection("timeOffRequests")
    .doc(id)
    .update({ deleted: true })
    .catch((err) => {
      console.error("Remove call-off failed:", err);
      const current = db.timeOffRequests.find((x) => x.id === id);
      if (current) delete current.deleted;
      alert(
        "Couldn't remove this call-off — please try again." +
          (err && err.message ? " (" + err.message + ")" : "")
      );
      if (viewingEmployeeId) openEmployeeDetail(viewingEmployeeId);
    });
}

/* Role picker: a select of existing roles plus a "+ Add new role…" option that
   reveals a text field. Used identically on Add Employee and the employee
   detail page, so any custom role typed in either place is saved to
   db.roles and immediately available everywhere else. */
function roleSelectHTML(prefix, currentRole) {
  const opts = db.roles
    .map(
      (r) =>
        `<option value="${r}" ${
          r === currentRole ? "selected" : ""
        }>${r}</option>`
    )
    .join("");
  const noRolesYet = db.roles.length === 0;
  return `<select id="${prefix}-role-select" onchange="toggleNewRoleInput('${prefix}')">${opts}<option value="__new__" ${
    noRolesYet ? "selected" : ""
  }>+ Add new role…</option></select>
    <input type="text" id="${prefix}-role-new" class="${
    noRolesYet ? "" : "hidden"
  }" placeholder="New role name" style="margin-top:6px">`;
}
function toggleNewRoleInput(prefix) {
  const sel = document.getElementById(`${prefix}-role-select`);
  const inp = document.getElementById(`${prefix}-role-new`);
  inp.classList.toggle("hidden", sel.value !== "__new__");
  if (sel.value === "__new__") inp.focus();
}
function resolveRole(prefix) {
  const sel = document.getElementById(`${prefix}-role-select`);
  if (sel.value === "__new__") {
    const val = document.getElementById(`${prefix}-role-new`).value.trim();
    if (val && !db.roles.includes(val)) {
      db.roles.push(val);
      fsdb
        .collection("roles")
        .doc(val)
        .set({})
        .catch((err) => console.error("Save role failed:", err));
    }
    return val || "General";
  }
  return sel.value;
}

function blankMenuTemplate() {
  const t = {};
  db.deliBoxes.forEach((b) => {
    t[b.id] = { price: "", notes: "", items: [] };
  });
  return t;
}
function weeklyMenu(weekKey) {
  if (!db.weeklyMenus[weekKey]) {
    const keys = Object.keys(db.weeklyMenus).sort();
    const prev = keys.length ? db.weeklyMenus[keys[keys.length - 1]] : null;
    const base = prev ? JSON.parse(JSON.stringify(prev)) : blankMenuTemplate();
    db.deliBoxes.forEach((b) => {
      if (!base[b.id]) base[b.id] = { price: "", notes: "", items: [] };
    });
    db.weeklyMenus[weekKey] = base;
  }
  return db.weeklyMenus[weekKey];
}
// Weekly `items` is the current order. `itemOrder` is an optional
// id -> number map written by the ↑ / ↓ buttons. Ids missing from that
// map stay where they already are, so a menu that has never been
// reordered does not jump when this first loads.
function orderedDeliMenuIds(data) {
  const ids = (data && data.items) || [];
  if (typeof MenuOrder === "undefined") return ids.slice();
  return MenuOrder.orderMenuItemIds(ids, data && data.itemOrder);
}
// Saves one week+box's menu data to its own composite document — this is
// the actual atomic unit of the deli menu now, so editing one box in one
// week can never touch any other week or box.
function saveDeliWeeklyMenuDoc(weekKey, boxId) {
  const data = weeklyMenu(weekKey)[boxId];
  if (!data) return;
  // Local preview renders the editor without a staff login. Never write
  // that fixture menu over the live one.
  if (window.__deliPreview) return;
  const payload = {
    price: data.price,
    notes: data.notes,
    items: data.items,
  };
  if (data.itemOrder) payload.itemOrder = data.itemOrder;
  fsdb
    .collection("deliWeeklyMenus")
    .doc(`${weekKey}__${boxId}`)
    .set(payload)
    .catch((err) => console.error("Save deli menu failed:", err));
}
// When items are added/removed for a given week+box, every already-generated
// future week mirrors that change. Past weeks are never touched. Item order
// travels with the same copy so a reorder shows up next week too.
function cascadeDeliChangeForward(weekKey, boxId) {
  const data = weeklyMenu(weekKey)[boxId];
  const items = data.items.slice();
  const price = data.price;
  const itemOrder = data.itemOrder ? Object.assign({}, data.itemOrder) : null;
  Object.keys(db.weeklyMenus)
    .filter((k) => k > weekKey)
    .sort()
    .forEach((k) => {
      const target = db.weeklyMenus[k][boxId];
      if (!target) return;
      target.items = items.slice();
      target.price = price;
      if (itemOrder) target.itemOrder = Object.assign({}, itemOrder);
      else delete target.itemOrder;
      saveDeliWeeklyMenuDoc(k, boxId);
    });
}
// Restores whatever's currently the admin-viewed week from the prior week's
// menu, box by box — a fast recovery path if a week's menu ever ends up
// blank or wrong. The copy itself then cascades forward exactly like any
// other menu edit, so already-generated future weeks pick it up too.
function copyLastWeekDeliMenu() {
  const monday = addDays(
    startOfWeekMonday(new Date()),
    deliAdminWeekOffset * 7
  );
  const weekKey = weekKeyOf(monday);
  const prevWeekKey = weekKeyOf(addDays(monday, -7));
  const prevMenu = db.weeklyMenus[prevWeekKey];
  if (!prevMenu) {
    alert("No menu data found for the previous week to copy from.");
    return;
  }
  if (
    !confirm(
      "Copy last week's menu into this week? This overwrites this week's prices, notes, and items for every box."
    )
  )
    return;
  weeklyMenu(weekKey); // ensure this week exists before we start writing into it
  db.deliBoxes.forEach((b) => {
    const src = prevMenu[b.id];
    if (!src) return;
    db.weeklyMenus[weekKey][b.id] = {
      price: src.price,
      notes: src.notes,
      items: src.items.slice(),
    };
    if (src.itemOrder) {
      db.weeklyMenus[weekKey][b.id].itemOrder = Object.assign({}, src.itemOrder);
    }
    saveDeliWeeklyMenuDoc(weekKey, b.id);
    cascadeDeliChangeForward(weekKey, b.id);
  });
  renderPortalBody();
}

function monthSoupMenu(monthKey) {
  if (!db.soupMenu[monthKey]) db.soupMenu[monthKey] = {};
  return db.soupMenu[monthKey];
}

/* ---------------------------- SESSION ---------------------------- */
let session = null; // {isMaster, employeeId, name}
let activeTab = "Expirations";
let expSubView = "items"; // 'items' | 'categories' (master only)
let viewingEmployeeId = null; // set while an employee detail sub-view is open
let employeeSearchTerm = ""; // filters the Employees list by name

/* expirations carousel state */
let catDayOffset = {}; // catId -> integer days from today
let catSearchTerm = {}; // catId -> string, used by the category search modal
let catDateFilter = {}; // catId -> ISO date string, used by the category search modal
let soupListSearchTerm = "";
let soupListDietFilter = { df: false, gf: false, v: false };
let soupPickerDietFilter = { df: false, gf: false, v: false };
function matchesDietFilter(soup, filter) {
  if (filter.df && !soup.df) return false;
  if (filter.gf && !soup.gf) return false;
  if (filter.v && !soup.v) return false;
  return true;
}
function updateSoupListDietFilter(key, val) {
  soupListDietFilter[key] = val;
  renderPortalBody();
}
function updateSoupPickerDietFilter(dateISO, key, val) {
  soupPickerDietFilter[key] = val;
  openSoupDayPicker(
    dateISO,
    document.getElementById("soup-filter")
      ? document.getElementById("soup-filter").value
      : ""
  );
}

/* public + admin carousel offsets */
let publicDeliWeekOffset = 0;
let deliAdminWeekOffset = 0;
let publicSoupMonthOffset = 0;
let soupAdminMonthOffset = 0;
let scheduleWeekOffset = 0;

let activeScanReader = null;

/* ---------------------------- ROUTER ---------------------------- */
function showView(id) {
  document.querySelectorAll(".view").forEach((v) => v.classList.add("hidden"));
  document.getElementById(id).classList.remove("hidden");
}

/* ============================================================
   PUBLIC PAGE RENDER
   ============================================================ */
function renderPublic() {
  publicDeliWeekOffset = 0;
  publicSoupMonthOffset = 0;
  renderLeadStory();
  renderDeliPanel();
  renderSoupPanel();
  renderMeatCheesePublic();
  renderProduceList("produce-list", false);
}
// Deterministic (not Math.random) string hash, used to pick a stable
// "random" item per calendar day — see renderLeadStory below.
function dateSeedHash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}
// Front-page lead story — the "Special from the Kitchen Today" spot.
// Picks one thing that's actually orderable right now (today's soup, if
// it's on the calendar and not sold out, plus every available item across
// this week's active deli boxes) and highlights it; never a fabricated
// feature, and nothing sold-out is ever picked. The pick is seeded by
// today's date rather than Math.random() so it rotates once a day — every
// visitor sees the same special today, and a different one tomorrow —
// instead of reshuffling on every page load/reload.
function renderLeadStory() {
  const headlineEl = document.getElementById("np-lead-headline");
  const dekEl = document.getElementById("np-lead-dek");
  if (!headlineEl || !dekEl) return;
  const today = new Date();
  const dateISO = isoDate(today);
  const pool = [];

  const mk = `${today.getFullYear()}-${pad(today.getMonth() + 1)}`;
  const sid = monthSoupMenu(mk)[dateISO];
  const soup = db.soups.find((s) => s.id === sid);
  if (soup && !soup.soldOut) {
    pool.push({
      name: soup.name,
      dek: `Today's soup — simmering now${
        soupSizePriceLabel() ? " — " + soupSizePriceLabel() : ""
      }. Order ahead and it'll be ready when you walk in.`,
    });
  }

  const menu = weeklyMenu(weekKeyOf(startOfWeekMonday(today)));
  db.deliBoxes
    .filter((b) => b.active)
    .forEach((b) => {
      const data = menu[b.id];
      if (!data) return;
      const list = db.deliItemLists[b.id] || [];
      orderedDeliMenuIds(data).forEach((id) => {
        const item = list.find((l) => l.id === id);
        if (!item || item.soldOut) return;
        const priceLabel =
          b.individualPricing && item.price ? ` — $${item.price}` : "";
        pool.push({
          name: item.name,
          dek: `From the ${b.title}${priceLabel}.${
            item.desc ? " " + item.desc : ""
          } Order ahead and it'll be ready when you walk in.`,
        });
      });
    });

  if (pool.length) {
    const pick = pool[dateSeedHash(dateISO) % pool.length];
    headlineEl.textContent = pick.name;
    dekEl.textContent = pick.dek;
  } else {
    headlineEl.textContent = "The Weekly Deli Is In";
    dekEl.textContent =
      "Fresh sandwiches, salads, and the custom bar — browse this week's full lineup below.";
  }
}

function diettags(o) {
  let out = "";
  if (o.df) out += '<span class="tag tag-df" title="Dairy Free"></span>';
  if (o.gf) out += '<span class="tag tag-gf" title="Gluten Free"></span>';
  if (o.v) out += '<span class="tag tag-v" title="Vegetarian"></span>';
  return out;
}
function soupSizePriceLabel() {
  const priced = (db.soupSizes || []).filter((s) => s.price);
  return priced.length
    ? priced.map((s) => `${s.name} $${s.price}`).join(" · ")
    : "";
}

/* ---- Deli (public) ---- */
function renderDeliPanel() {
  const monday = addDays(
    startOfWeekMonday(storeWallClock()),
    publicDeliWeekOffset * 7
  );
  document.getElementById("deli-week-range").textContent = fmtWeekRange(monday);
  document
    .getElementById("deli-today-btn")
    .classList.toggle("hidden", publicDeliWeekOffset === 0);
  renderDeliGrid(monday);
}
function renderDeliGrid(monday) {
  const weekKey = weekKeyOf(monday);
  const menu = weeklyMenu(weekKey);

  const soupStatus = publicSectionStatus(["soups", "soupMenuDays"]);
  const soupRows =
    soupStatus === "loading"
      ? marketLoadingHTML("Loading Soups")
      : soupStatus === "error"
      ? marketErrorHTML(
          "Couldn't load the soup menu. Check your connection and refresh."
        )
      : ["MON", "TUE", "WED", "THU", "FRI"].map((label, i) => {
      const date = addDays(monday, i);
      const dateISO = isoDate(date);
      const mk = `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
      const mm = monthSoupMenu(mk);
      const sid = mm[dateISO];
      const soup = db.soups.find((s) => s.id === sid);
      const clickAttrs =
        soup && !soup.soldOut && soupIsAddable(dateISO)
          ? isStoreSaturday()
            ? ` style="cursor:pointer" onclick="showSaturdayKitchenNotice()"`
            : ` style="cursor:pointer" onclick="quickAddSoup('${dateISO}','${label}','${soup.id}')"`
          : "";
      const soldOutTag =
        soup && soup.soldOut
          ? ' <span class="sold-out-tag">Sold Out</span>'
          : "";
      return `<div class="soup-day-row"${clickAttrs}><span class="dow">${label}</span><span>${
        soup ? soup.name + " " + diettags(soup) + soldOutTag : "—"
      }</span></div>`;
    })
    .join("");

  function box(boxDef) {
    const data = menu[boxDef.id];
    const list = db.deliItemLists[boxDef.id] || [];
    if (!data) return "";
    const items = orderedDeliMenuIds(data)
      .map((id) => {
        const item = list.find((l) => l.id === id);
        if (!item) return "";
        const itemPrice =
          boxDef.individualPricing && item.price
            ? `<span class="price">$${item.price}</span>`
            : "";
        const inspectBtn = `<button type="button" class="np-inspect-btn" onclick="event.stopPropagation();inspectDeliItem('${
          boxDef.id
        }','${item.id}')" aria-label="Inspect ${escHtmlAttr(
          item.name
        )}" title="Inspect">🔍</button>`;
        if (item.soldOut) {
          return `<div class="deli-item sold-out-item"><div class="deli-item-name">${
            item.name
          } ${diettags(
            item
          )} ${itemPrice} <span class="sold-out-tag">Sold Out</span>${inspectBtn}</div><div class="deli-item-desc">${
            item.desc
          }</div></div>`;
        }
        if (saturdayBlocksBox(boxDef)) {
          return `<div class="deli-item saturday-held-item" style="cursor:pointer" onclick="showSaturdayKitchenNotice()"><div class="deli-item-name">${
            item.name
          } ${diettags(
            item
          )} ${itemPrice} <span class="saturday-held-tag">Monday–Friday</span>${inspectBtn}</div><div class="deli-item-desc">${
            item.desc
          }</div></div>`;
        }
        return `<div class="deli-item" style="cursor:pointer" onclick="quickAddToCart('${
          item.id
        }')"><div class="deli-item-name">${item.name} ${diettags(
          item
        )} ${itemPrice}${inspectBtn}</div><div class="deli-item-desc">${
          item.desc
        }</div></div>`;
      })
      .join("");
    const headerPrice =
      !boxDef.individualPricing && data.price
        ? `<span class="price">$${data.price}</span>`
        : "";
    return `<div class="deli-box"><h3>${boxDef.title} ${headerPrice}</h3>${
      items || '<p class="empty-note">Nothing on the menu this week.</p>'
    }${data.notes ? `<div class="deli-notes">${data.notes}</div>` : ""}</div>`;
  }
  function customOrderBoxHTML(type) {
    const price =
      type === "panini"
        ? db.settings.customPaniniPrice
        : db.settings.customSaladPrice;
    const title = type === "panini" ? "Custom Panini" : "Custom Salad";
    const saturdayHold = isStoreSaturday();
    return `<div class="deli-box"><h3>${title} ${
      price ? `<span class="price">$${price}</span>` : ""
    }</h3>
      <p class="empty-note">${
        saturdayHold
          ? "The custom bar is Monday–Friday. Saturdays are Grab & Go only."
          : "Build your own from our custom bar."
      }</p>
      <button class="btn small" onclick="${
        saturdayHold
          ? "showSaturdayKitchenNotice()"
          : `openCustomBuilderModal('${type}')`
      }">${saturdayHold ? "Saturday: Grab &amp; Go only" : "Customize"}</button>
    </div>`;
  }

  const activeBoxes = db.deliBoxes.filter((b) => b.active);
  const mid = Math.ceil(activeBoxes.length / 2) || 1;
  const colA = activeBoxes.slice(0, mid),
    colB = activeBoxes.slice(mid);

  document.getElementById("deli-grid").innerHTML = `
    <div class="deli-col">
      <div class="deli-box"><h3>Soups ${
        soupSizePriceLabel()
          ? `<span class="price">${soupSizePriceLabel()}</span>`
          : ""
      }</h3>${soupRows}</div>
      ${colA.map(box).join("")}
    </div>
    <div class="deli-col">
      ${colB.map(box).join("")}
      ${customOrderBoxHTML("panini")}
      ${customOrderBoxHTML("salad")}
    </div>`;
}

// ---- "Inspect the Evidence" overlays — a read-first detail view opened by
// the 🔍 button, separate from the one-tap quick-add on the row itself.
// Opening one never changes the cart; only its own explicit Add button does.
function inspectDeliItem(boxId, itemId) {
  const boxDef = db.deliBoxes.find((b) => b.id === boxId);
  const item = (db.deliItemLists[boxId] || []).find((i) => i.id === itemId);
  if (!boxDef || !item) return;
  const monday = addDays(startOfWeekMonday(storeWallClock()), publicDeliWeekOffset * 7);
  const data = (weeklyMenu(weekKeyOf(monday)) || {})[boxId];
  const priceLabel = boxDef.individualPricing
    ? item.price
      ? `$${item.price} each`
      : ""
    : data && data.price
    ? `$${data.price} for the ${escHtml(boxDef.title)}`
    : "";
  openModal(`<div class="evidence-doc">
    <div class="evidence-tag">Exhibit — ${escHtml(boxDef.title)}</div>
    <h3 class="evidence-title">${escHtml(item.name)}</h3>
    <div class="evidence-tags">${diettags(item)}</div>
    ${
      item.soldOut
        ? '<p class="evidence-status evidence-sold-out">Sold out this week</p>'
        : ""
    }
    ${priceLabel ? `<p class="evidence-price">${priceLabel}</p>` : ""}
    ${
      item.desc
        ? `<p class="evidence-desc">${escHtml(item.desc)}</p>`
        : '<p class="evidence-desc evidence-desc-empty">No further notes on file.</p>'
    }
    <div class="modal-actions">
      <button class="btn outline" onclick="closeModal()">Close</button>
      ${
        item.soldOut
          ? `<button class="btn" disabled>Sold Out</button>`
          : saturdayBlocksBox(boxDef)
            ? `<button class="btn" onclick="closeModal();showSaturdayKitchenNotice()">Saturday: Grab &amp; Go only</button>`
            : `<button class="btn" onclick="closeModal();quickAddToCart('${item.id}')">Add to Cart</button>`
      }
    </div>
  </div>`);
}
function inspectProduceItem(id) {
  const p = db.produceDeals.find((x) => x.id === id);
  if (!p) return;
  let iconKey = p.icon || "";
  if (window.ProduceIcons && !ProduceIcons.icons[iconKey]) iconKey = ProduceIcons.guess(p.name);
  const iconSvg =
    !p.img && window.ProduceIcons && iconKey
      ? ProduceIcons.svg(iconKey, "evidence-sprout")
      : "";
  const displayName = window.ProduceIcons ? ProduceIcons.stripEmoji(p.name) : p.name;
  openModal(`<div class="evidence-doc evidence-produce">
    <div class="evidence-tag">Produce Deal</div>
    <h3 class="evidence-title">${escHtml(displayName || p.name)}</h3>
    ${
      p.img
        ? `<img class="evidence-photo" src="${p.img}" alt="${escHtmlAttr(p.name)}">`
        : iconSvg
    }
    <p class="evidence-price">$${p.price} / ${escHtml(p.unit)}</p>
    <p class="evidence-desc">${p.organic ? "Organic" : "Conventional"}</p>
    ${
      ProduceSeason.isInSeason(p)
        ? `<p class="evidence-desc">In season</p>`
        : ""
    }
    <div class="modal-actions"><button class="btn outline" onclick="closeModal()">Close</button></div>
  </div>`);
}

/* ============================================================
   CUSTOMER ORDERING — cart, custom panini/salad builder, checkout.
   Orders write straight to Firestore (same open-access pattern as the
   rest of this app) and staff see them show up live on the Orders tab.
   ============================================================ */
let orderCart = [];
let customBuilderState = null; // { type:'panini'|'salad', selections:[...], note }
// Set while the "Place an Order" cart modal is being reused to stage items
// being ADDED to an order change request instead of a fresh order — see
// startAddingItemsToRequest/finishAddingItemsToRequest further down.
// cartBeforeEditingOrder stashes whatever was already in orderCart so it
// can be restored afterward instead of silently discarded.
let editingOrderId = null;
let cartBeforeEditingOrder = null;

// There is exactly one open ordering week at any moment — it rolls forward
// automatically the instant Saturday 2pm passes (that's when the kitchen
// crew wraps up for the week and the next week's prep planning begins).
// No manual toggle, no "only on Sundays" special case — this fully
// replaces that older system.
function currentOrderWeekMonday() {
  const now = storeWallClock();
  const thisMonday = startOfWeekMonday(now);
  const rollover = addDays(thisMonday, 5); // Saturday of this week
  rollover.setHours(14, 0, 0, 0);
  if (now >= rollover) return addDays(thisMonday, 7);
  return thisMonday;
}

function openPlaceOrderModal() {
  renderPlaceOrderModal();
}
function renderPlaceOrderModal() {
  rerenderModalPreservingScroll(_renderPlaceOrderModal);
}
function _renderPlaceOrderModal() {
  const monday = currentOrderWeekMonday();
  const weekKey = weekKeyOf(monday);
  const menu = weeklyMenu(weekKey);
  const boxes = db.deliBoxes.filter((b) => b.active);
  const stagingRequest = editingOrderId === "REQUEST";
  openModal(`<h3>${stagingRequest ? "Add Items to Your Request" : "Place an Order"}</h3>
    <p style="font-size:12.5px;color:var(--ink-soft);margin-top:-4px">${
      stagingRequest
        ? "These get added to your change request, not a new order."
        : `Ordering for pickup ${fmtWeekRange(monday)}`
    }</p>
    ${
      isStoreSaturday() && !stagingRequest
        ? `<p class="deli-saturday-note">${escHtml(saturdayKitchenNoticeText())}</p>`
        : ""
    }
    <div class="modal-actions" style="justify-content:flex-start;flex-wrap:wrap;margin-bottom:10px">
      <button class="btn small outline" onclick="openSoupOrderModal()">+ Soup</button>
      <button class="btn small outline" onclick="openCustomBuilderModal('panini')">+ Custom Panini</button>
      <button class="btn small outline" onclick="openCustomBuilderModal('salad')">+ Custom Salad</button>
      <button class="btn small outline" onclick="openCoffeeOrderModal(true)">+ Coffee Bar</button>
      <button class="btn small outline" onclick="openMeatCheeseOrderPickerModal()">+ Meat &amp; Cheese</button>
    </div>
    <div class="search-panel-list" style="max-height:280px">
      ${
        boxes
          .map((box) => {
            const data = menu[box.id];
            const list = db.deliItemLists[box.id] || [];
            if (!data || !data.items.length) return "";
            const boxPrice =
              !box.individualPricing && data.price ? ` — $${data.price}` : "";
            return (
              `<div style="padding:8px 4px 2px;font-weight:600;font-size:13px;color:var(--brown-light)">${box.title}${boxPrice}</div>` +
              orderedDeliMenuIds(data)
                .map((id) => {
                  const item = list.find((l) => l.id === id);
                  if (!item) return "";
                  const itemPrice =
                    box.individualPricing && item.price
                      ? ` <span style="color:var(--terracotta);font-size:12px">$${item.price}</span>`
                      : "";
                  if (item.soldOut) {
                    return `<div class="search-panel-row" style="display:flex;justify-content:space-between;align-items:center;opacity:0.6">
                <span>${item.name} ${diettags(item)}${itemPrice}</span>
                <span style="color:var(--red-flag);font-size:12px;font-weight:700">Sold Out</span>
              </div>`;
                  }
                  if (saturdayBlocksBox(box)) {
                    return `<div class="search-panel-row" style="display:flex;justify-content:space-between;align-items:center;opacity:0.7">
                <span>${item.name} ${diettags(item)}${itemPrice}</span>
                <button class="btn small outline" onclick="showSaturdayKitchenNotice()">Saturday: Grab &amp; Go only</button>
              </div>`;
                  }
                  return `<div class="search-panel-row" style="display:flex;justify-content:space-between;align-items:center">
              <span>${item.name} ${diettags(item)}${itemPrice}</span>
              <button class="btn small" onclick="addToOrderCart('${
                item.id
              }')">+ Add</button>
            </div>`;
                })
                .join("")
            );
          })
          .join("") ||
        '<div class="search-panel-row">No menu items this week.</div>'
      }
    </div>
    ${orderCartSummaryHTML()}
    <div class="modal-actions">
      <button class="btn outline" onclick="${
        stagingRequest ? "cancelAddingItemsToRequest()" : "closeModal()"
      }">Cancel</button>
      ${
        stagingRequest
          ? `<button class="btn" ${
              orderCart.length === 0 ? "disabled" : ""
            } onclick="finishAddingItemsToRequest()">Add to Request (${
              orderCart.length
            })</button>`
          : `<button class="btn" ${
              orderCart.length === 0 ? "disabled" : ""
            } onclick="openOrderCheckoutModal()">Checkout (${
              orderCart.length
            })</button>`
      }
    </div>`);
}
function cartLineLabel(line) {
  if (line.kind === "menu" || line.kind === "soup" || line.kind === "coffee")
    return line.name;
  if (line.kind === "meatcheese") {
    if (line.sliceStyle === "whole" && typeof DeliCounter !== "undefined") {
      return `${DeliCounter.wholePieceLabel(line.pieceCount)} — ${line.name}`;
    }
    return `${mcFmtLbs(line.weightLbs)} lb ${
      line.sliceStyleLabel || line.sliceStyle
    } — ${line.name}`;
  }
  return `Custom ${line.customType === "panini" ? "Panini" : "Salad"} (${(
    line.selections || []
  )
    .map((s) => s.item)
    .join(", ")})`;
}
// Meat & Cheese lines are weight-based, not count-based — a "qty" stepper
// doesn't mean anything for "1.5 lb, shaved" (and would be nonsensical for
// a whole-piece line, which is exactly one specific physical block), so
// those lines show their weight as plain text instead of a qty input.
function cartQtyCellHTML(line, i, onchangeFnName, qtyClass) {
  if (line.kind === "meatcheese") {
    if (line.sliceStyle === "whole" && typeof DeliCounter !== "undefined") {
      return `<span class="cart-mc-weight">${escHtml(
        DeliCounter.wholePieceLabel(line.pieceCount)
      )}</span>`;
    }
    return `<span class="cart-mc-weight">${mcFmtLbs(line.weightLbs)} lb</span>`;
  }
  return `<input type="number" min="1" value="${line.qty}"${
    qtyClass ? ` class="${qtyClass}"` : ""
  } onchange="${onchangeFnName}(${i},this.value)">`;
}
function orderCartSummaryHTML() {
  if (!orderCart.length) return "";
  return `<div class="clipping-board">
    <h4 class="clipping-board-title">Collected So Far</h4>
    <div class="clipping-board-items">
      ${orderCart
        .map(
          (line, i) => `<div class="clipping-item">
        <div class="clipping-item-row">
          <span class="clipping-item-label">${cartLineLabel(line)}</span>
          ${cartQtyCellHTML(line, i, "updateCartQty", "clipping-item-qty")}
          <button class="clipping-item-remove" onclick="removeCartLine(${i})" aria-label="Remove">✕</button>
        </div>
        <input type="text" placeholder="Note for this item (optional)" value="${escHtmlAttr(
          line.note || ""
        )}" class="clipping-item-note" onchange="updateCartNote(${i},this.value)">
      </div>`
        )
        .join("")}
    </div>
  </div>`;
}
function addItemToCartCore(itemId) {
  const box = db.deliBoxes.find((b) =>
    (db.deliItemLists[b.id] || []).some((i) => i.id === itemId)
  );
  const item = box
    ? (db.deliItemLists[box.id] || []).find((i) => i.id === itemId)
    : null;
  if (!item || item.soldOut) return null;
  if (saturdayBlocksBox(box)) {
    showSaturdayKitchenNotice();
    return null;
  }
  const existing = orderCart.find(
    (l) => l.kind === "menu" && l.itemId === itemId
  );
  if (existing) existing.qty++;
  else
    orderCart.push({
      kind: "menu",
      itemId,
      name: `${box.title}: ${item.name}`,
      boxTitle: box.title,
      followsPaniniRules: !!box.followsPaniniRules,
      qty: 1,
      note: "",
    });
  return item;
}
// Called from inside the "Place an Order" modal.
function addToOrderCart(itemId) {
  if (saturdayBlocksItemId(itemId)) {
    showSaturdayKitchenNotice();
    return;
  }
  addItemToCartCore(itemId);
  renderPlaceOrderModal();
  renderPublicCartWidget();
}
// Called from clicking an item directly on the public menu — same cart,
// no modal involved, just updates the persistent cart widget.
// Customers can only add items from the single currently-open ordering
// week (see currentOrderWeekMonday) — browsing a different week on the
// public grid doesn't make it orderable.
function isOrderableDeliWeekOffset(offset) {
  const browsedMonday = addDays(startOfWeekMonday(storeWallClock()), offset * 7);
  const openMonday = currentOrderWeekMonday();
  return isoDate(browsedMonday) === isoDate(openMonday);
}
function quickAddToCart(itemId) {
  if (!isOrderableDeliWeekOffset(publicDeliWeekOffset)) {
    showWrongDeliWeekNotice();
    return;
  }
  if (saturdayBlocksItemId(itemId)) {
    showSaturdayKitchenNotice();
    return;
  }
  const item = addItemToCartCore(itemId);
  if (item) renderPublicCartWidget();
}
function showWrongDeliWeekNotice() {
  openModal(`<h3>That Menu Isn't Orderable Right Now</h3>
    <p style="color:var(--ink-soft)">You're browsing a different week than what's currently open for ordering. Please switch to this week's menu to add items to your cart.</p>
    <div class="modal-actions"><button class="btn" onclick="closeModal();publicDeliWeekOffset=0;renderDeliPanel();">Go to This Week's Menu</button></div>`);
}
function updateCartQty(idx, val) {
  const q = parseInt(val, 10);
  if (q > 0) orderCart[idx].qty = q;
  renderPlaceOrderModal();
  renderPublicCartWidget();
}
function updateCartNote(idx, val) {
  orderCart[idx].note = val;
}
function removeCartLine(idx) {
  orderCart.splice(idx, 1);
  renderPlaceOrderModal();
  renderPublicCartWidget();
}
// The persistent cart widget shown at the top of the public page — an
// alternative to the "Place Order" modal flow; both read/write the exact
// same `orderCart`, so items added either way always show up in both.
function renderPublicCartWidget() {
  const el = document.getElementById("public-cart-widget");
  if (!el) return;
  if (!orderCart.length) {
    el.innerHTML = "";
    el.classList.add("hidden");
    return;
  }
  el.classList.remove("hidden");
  el.innerHTML = `<div class="public-cart-box">
    <h4>🛒 Your Cart (${orderCart.length})</h4>
    ${orderCart
      .map(
        (line, i) => `<div class="public-cart-line-wrap">
      <div class="public-cart-line">
        <span>${cartLineLabel(line)}</span>
        ${cartQtyCellHTML(line, i, "updatePublicCartQty")}
        <button class="btn small danger" onclick="removePublicCartLine(${i})">✕</button>
      </div>
      <input type="text" class="public-cart-note" placeholder="Note for this item (optional)" value="${escHtmlAttr(
        line.note || ""
      )}" onchange="updateCartNote(${i},this.value)">
    </div>`
      )
      .join("")}
    <button class="btn small outline" onclick="openCoffeeOrderModal(false)">+ Add Coffee</button>
    <button class="btn small" onclick="openOrderCheckoutModal()">Checkout</button>
  </div>`;
}
function updatePublicCartQty(idx, val) {
  const q = parseInt(val, 10);
  if (q > 0) orderCart[idx].qty = q;
  renderPublicCartWidget();
}
function removePublicCartLine(idx) {
  orderCart.splice(idx, 1);
  renderPublicCartWidget();
}

/* ---- Coffee Bar ordering ---- */
// true when opened from inside the Place Order modal (so "Done"/adding an
// item returns there instead of just closing) — false when opened directly
// from the homepage button or the cart widget's "+ Add Coffee".
let coffeeReturnToPlaceOrder = false;
let coffeeFlowState = null; // { itemId, selectedAddons }
function openCoffeeOrderModal(returnToPlaceOrder) {
  coffeeReturnToPlaceOrder = !!returnToPlaceOrder;
  const hot = db.coffeeItems.filter((i) => i.category === "hot");
  const cold = db.coffeeItems.filter((i) => i.category === "cold");
  const backAction = coffeeReturnToPlaceOrder
    ? "renderPlaceOrderModal()"
    : "closeModal()";
  openModal(`<h3>Coffee Bar</h3>
    <div class="search-panel-list" style="max-height:320px">
      ${
        hot.length
          ? `<div style="padding:8px 4px 2px;font-weight:600;font-size:13px;color:var(--brown-light)">Hot Items</div>${hot
              .map(coffeeItemPickerRowHTML)
              .join("")}`
          : ""
      }
      ${
        cold.length
          ? `<div style="padding:8px 4px 2px;font-weight:600;font-size:13px;color:var(--brown-light)">Cold Items</div>${cold
              .map(coffeeItemPickerRowHTML)
              .join("")}`
          : ""
      }
      ${
        !hot.length && !cold.length
          ? '<div class="search-panel-row">No coffee items available right now.</div>'
          : ""
      }
    </div>
    <div class="modal-actions"><button class="btn outline" onclick="${backAction}">${
    coffeeReturnToPlaceOrder ? "Back to Order" : "Close"
  }</button></div>`);
}
function coffeeItemPickerRowHTML(item) {
  return `<div class="search-panel-row" style="display:flex;justify-content:space-between;align-items:center">
    <span>${item.name}${item.price ? ` — $${item.price}` : ""}</span>
    <button class="btn small" onclick="openCoffeeItemAddonPicker('${
      item.id
    }')">+ Add</button>
  </div>`;
}
function openCoffeeItemAddonPicker(itemId) {
  const item = db.coffeeItems.find((i) => i.id === itemId);
  if (!item) return;
  const addons = (item.addonIds || [])
    .map((id) => db.coffeeAddons.find((a) => a.id === id))
    .filter(Boolean);
  const needsMilk = !!item.takesMilk && db.coffeeMilks.length > 0;
  const availableFlavors = db.coffeeFlavors.filter((f) =>
    (item.flavorCategoryIds || []).includes(f.categoryId)
  );
  if (!addons.length && !needsMilk && !availableFlavors.length) {
    addCoffeeToCart(itemId, {}, "", []);
    return;
  }
  coffeeFlowState = {
    itemId,
    addonQuantities: {},
    milkId: needsMilk ? db.coffeeMilks[0].id : "",
    selectedFlavorIds: [],
  };
  renderCoffeeAddonPicker();
}
function renderCoffeeAddonPicker() {
  const item = db.coffeeItems.find((i) => i.id === coffeeFlowState.itemId);
  if (!item) {
    openCoffeeOrderModal(coffeeReturnToPlaceOrder);
    return;
  }
  const addons = (item.addonIds || [])
    .map((id) => db.coffeeAddons.find((a) => a.id === id))
    .filter(Boolean);
  const needsMilk = !!item.takesMilk && db.coffeeMilks.length > 0;
  // Only the flavor CATEGORIES this item is assigned to, and only if they
  // actually have flavors in them — matches hot/cold naturally since each
  // item is already one or the other with its own specific assignments.
  const flavorCats = db.coffeeFlavorCategories.filter(
    (c) =>
      (item.flavorCategoryIds || []).includes(c.id) &&
      db.coffeeFlavors.some((f) => f.categoryId === c.id)
  );
  openModal(`<h3>${item.name}</h3>
    ${
      needsMilk
        ? `<div class="field"><label>Milk</label><select id="coffee-milk-select" onchange="coffeeFlowState.milkId=this.value">
      ${db.coffeeMilks
        .map(
          (m) =>
            `<option value="${m.id}" ${
              coffeeFlowState.milkId === m.id ? "selected" : ""
            }>${m.name}${m.price ? ` (+$${m.price})` : ""}</option>`
        )
        .join("")}
    </select></div>`
        : ""
    }
    ${
      flavorCats.length
        ? `<div style="margin-top:${needsMilk ? "12px" : "0"}">
      <p style="font-size:12.5px;color:var(--ink-soft);margin-bottom:4px">Flavors:</p>
      ${flavorCats
        .map((cat) => {
          const flavors = db.coffeeFlavors.filter(
            (f) => f.categoryId === cat.id
          );
          return `<div style="margin-bottom:8px">
          <span style="font-size:12px;font-weight:600;color:var(--brown-light)">${
            cat.name
          }</span>
          ${flavors
            .map((f) => {
              const picked = coffeeFlowState.selectedFlavorIds.includes(f.id);
              return `<label style="display:block;font-size:13px;margin:2px 0 2px 8px"><input type="checkbox" ${
                picked ? "checked" : ""
              } onchange="toggleCoffeeFlavor('${f.id}')"> ${f.name}</label>`;
            })
            .join("")}
        </div>`;
        })
        .join("")}
    </div>`
        : ""
    }
    ${
      addons.length
        ? `<p style="font-size:12.5px;color:var(--ink-soft);margin-top:${
            needsMilk || flavorCats.length ? "12px" : "0"
          }">Add-ons:</p>
    ${addons
      .map((a) => {
        const qty = coffeeFlowState.addonQuantities[a.id] || 0;
        return `<div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0">
        <span>${a.name}${a.price ? ` (+$${a.price} each)` : ""}</span>
        <span style="display:flex;align-items:center;gap:8px">
          <button class="btn small outline" onclick="adjustCoffeeAddonQty('${
            a.id
          }',-1)">−</button>
          <span style="min-width:16px;text-align:center">${qty}</span>
          <button class="btn small outline" onclick="adjustCoffeeAddonQty('${
            a.id
          }',1)">+</button>
        </span>
      </div>`;
      })
      .join("")}`
        : ""
    }
    <div class="modal-actions">
      <button class="btn outline" onclick="openCoffeeOrderModal(coffeeReturnToPlaceOrder)">Cancel</button>
      <button class="btn" onclick="addCoffeeToCart('${
        item.id
      }', coffeeFlowState.addonQuantities, coffeeFlowState.milkId, coffeeFlowState.selectedFlavorIds)">Add to Cart</button>
    </div>`);
}
function toggleCoffeeFlavor(flavorId) {
  const idx = coffeeFlowState.selectedFlavorIds.indexOf(flavorId);
  if (idx >= 0) coffeeFlowState.selectedFlavorIds.splice(idx, 1);
  else coffeeFlowState.selectedFlavorIds.push(flavorId);
  renderCoffeeAddonPicker();
}
function adjustCoffeeAddonQty(addonId, delta) {
  const cur = coffeeFlowState.addonQuantities[addonId] || 0;
  const next = Math.max(0, cur + delta);
  if (next === 0) delete coffeeFlowState.addonQuantities[addonId];
  else coffeeFlowState.addonQuantities[addonId] = next;
  renderCoffeeAddonPicker();
}
function addCoffeeToCart(itemId, addonQuantities, milkId, flavorIds) {
  const item = db.coffeeItems.find((i) => i.id === itemId);
  if (!item) return;
  const addonParts = Object.entries(addonQuantities || {})
    .map(([id, qty]) => {
      const a = db.coffeeAddons.find((x) => x.id === id);
      if (!a || !qty) return null;
      return qty > 1 ? `${a.name} x${qty}` : a.name;
    })
    .filter(Boolean);
  const milk = milkId ? db.coffeeMilks.find((m) => m.id === milkId) : null;
  const flavorNames = (flavorIds || [])
    .map((id) => db.coffeeFlavors.find((f) => f.id === id))
    .filter(Boolean)
    .map((f) => f.name);
  const extras = [...(milk ? [milk.name] : []), ...flavorNames, ...addonParts];
  const label = `${item.category === "hot" ? "Hot" : "Cold"}: ${item.name}${
    extras.length ? ` (${extras.join(", ")})` : ""
  }`;
  orderCart.push({
    kind: "coffee",
    name: label,
    itemId,
    addonQuantities: { ...(addonQuantities || {}) },
    milkId: milkId || "",
    flavorIds: [...(flavorIds || [])],
    qty: 1,
    note: "",
  });
  coffeeFlowState = null;
  renderPublicCartWidget();
  if (coffeeReturnToPlaceOrder) renderPlaceOrderModal();
  else closeModal();
}

function openSoupOrderModal() {
  if (isStoreSaturday()) {
    showSaturdayKitchenNotice();
    return;
  }
  const monday = currentOrderWeekMonday();
  const options = [];
  for (let i = 0; i < 5; i++) {
    const date = addDays(monday, i);
    const dateISO = isoDate(date);
    if (!soupIsAddable(dateISO)) continue; // never offer a day that's already passed, or today's soup after 2pm
    const mk = `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
    const mm = monthSoupMenu(mk);
    const sid = mm[dateISO];
    const soup = db.soups.find((s) => s.id === sid);
    if (soup && !soup.soldOut)
      options.push({ dateISO, dayLabel: DAY_KEYS[i], soup });
  }
  openModal(`<h3>Add Soup</h3>
    <p style="font-size:12px;color:var(--ink-soft)">Each soup is only pickupable on or after the day it's made.</p>
    <div class="search-panel-list" style="max-height:300px">
      ${
        options.length
          ? options
              .map(
                (o) => `
        <div style="padding:8px 4px 2px;font-weight:600;font-size:13px;color:var(--brown-light)">${
          o.dayLabel
        } ${fmtShort(new Date(o.dateISO + "T00:00"))} — ${
                  o.soup.name
                } ${diettags(o.soup)}</div>
        ${
          db.soupSizes.length
            ? db.soupSizes
                .map(
                  (
                    sz
                  ) => `<div class="search-panel-row" style="display:flex;justify-content:space-between;align-items:center">
          <span>${sz.name}${sz.price ? ` — $${sz.price}` : ""}</span>
          <button class="btn small" onclick="addSoupToCart('${o.dateISO}','${
                    o.dayLabel
                  }','${escAttr(o.soup.name)}','${escAttr(sz.name)}','${
                    sz.price || ""
                  }')">+ Add</button>
        </div>`
                )
                .join("")
            : `<div class="search-panel-row"><span>Add to order</span><button class="btn small" onclick="addSoupToCart('${
                o.dateISO
              }','${o.dayLabel}','${escAttr(
                o.soup.name
              )}','','')">+ Add</button></div>`
        }
      `
              )
              .join("")
          : '<div class="search-panel-row">No upcoming soups on the calendar right now.</div>'
      }
    </div>
    <div class="modal-actions"><button class="btn outline" onclick="renderPlaceOrderModal()">Back to Order</button></div>`);
}
function addSoupToCartCore(dateISO, dayLabel, soupName, sizeName, price) {
  if (isStoreSaturday()) {
    showSaturdayKitchenNotice();
    return;
  }
  const label = `${soupName}${
    sizeName ? ` (${sizeName})` : ""
  } — ${dayLabel}'s soup`;
  orderCart.push({ kind: "soup", name: label, day: dateISO, qty: 1, note: "" });
}
// Called from the "+ Soup" picker inside the Place Order modal.
function addSoupToCart(dateISO, dayLabel, soupName, sizeName, price) {
  if (isStoreSaturday()) {
    showSaturdayKitchenNotice();
    return;
  }
  addSoupToCartCore(dateISO, dayLabel, soupName, sizeName, price);
  renderPlaceOrderModal();
  renderPublicCartWidget();
}
// Called from clicking a soup directly on the public homepage — same cart,
// but shouldn't force-open the Place Order modal if it isn't already open.
function quickAddSoupWithSize(dateISO, dayLabel, soupName, sizeName, price) {
  if (isStoreSaturday()) {
    showSaturdayKitchenNotice();
    return;
  }
  addSoupToCartCore(dateISO, dayLabel, soupName, sizeName, price);
  closeModal();
  renderPublicCartWidget();
}
// Clicking a soup on the homepage — shows the size picker (or adds
// directly if no sizes are configured).
function quickAddSoup(dateISO, dayLabel, soupId) {
  if (!isOrderableDeliWeekOffset(publicDeliWeekOffset)) {
    showWrongDeliWeekNotice();
    return;
  }
  if (isStoreSaturday()) {
    showSaturdayKitchenNotice();
    return;
  }
  const soup = db.soups.find((s) => s.id === soupId);
  if (!soup) return;
  if (soup.soldOut) {
    alert("Sorry, that soup is sold out right now.");
    return;
  }
  if (!soupIsAddable(dateISO)) {
    alert(
      "That soup isn't available to order anymore — please refresh the page to see what's currently offered."
    );
    return;
  }
  if (!db.soupSizes.length) {
    addSoupToCartCore(dateISO, dayLabel, soup.name, "", "");
    renderPublicCartWidget();
    return;
  }
  openModal(`<h3>${soup.name} — ${dayLabel}</h3>
    <p style="font-size:13px;color:var(--ink-soft)">Choose a size:</p>
    <div class="search-panel-list">
      ${db.soupSizes
        .map(
          (
            sz
          ) => `<div class="search-panel-row" style="display:flex;justify-content:space-between;align-items:center">
        <span>${sz.name}${sz.price ? ` — $${sz.price}` : ""}</span>
        <button class="btn small" onclick="quickAddSoupWithSize('${dateISO}','${dayLabel}','${escAttr(
            soup.name
          )}','${escAttr(sz.name)}','${sz.price || ""}')">+ Add</button>
      </div>`
        )
        .join("")}
    </div>
    <div class="modal-actions"><button class="btn outline" onclick="closeModal()">Cancel</button></div>`);
}
function openCustomBuilderModal(type) {
  if (isStoreSaturday()) {
    showSaturdayKitchenNotice();
    return;
  }
  customBuilderState = { type, selections: [], note: "" };
  renderCustomBuilderModal();
}
function renderCustomBuilderModal() {
  rerenderModalPreservingScroll(_renderCustomBuilderModal);
}
function _renderCustomBuilderModal() {
  const type = customBuilderState.type;
  const boxes = db.customBarBoxes.filter((b) => b[type]);
  openModal(`<h3>Build Your Custom ${
    type === "panini" ? "Panini" : "Salad"
  }</h3>
    <div class="search-panel-list" style="max-height:280px">
      ${
        boxes
          .map((box) => {
            const items = db.customBarItems.filter(
              (i) => i.boxId === box.id && i[type]
            );
            if (!items.length) return "";
            return (
              `<div style="padding:8px 4px 2px;font-weight:600;font-size:13px;color:var(--brown-light)">${box.title}</div>` +
              items
                .map((item) => {
                  const picked = customBuilderState.selections.some(
                    (s) => s.itemId === item.id
                  );
                  return `<div class="search-panel-row" style="display:flex;justify-content:space-between;align-items:center">
              <span>${item.name}${
                    item.upcharge
                      ? ` <span style="color:var(--terracotta);font-size:12px">+$${item.upcharge}</span>`
                      : ""
                  }</span>
              <button class="btn small ${
                picked ? "" : "outline"
              }" onclick="toggleCustomSelection('${box.id}','${item.id}')">${
                    picked
                      ? type === "salad"
                        ? "🥗 Added"
                        : "✓ Added"
                      : "+ Add"
                  }</button>
            </div>`;
                })
                .join("")
            );
          })
          .join("") ||
        '<div class="search-panel-row">Nothing available right now.</div>'
      }
    </div>
    <div class="field" style="margin-top:10px"><label>Note (optional)</label><input type="text" id="custom-builder-note" value="${escHtmlAttr(
      customBuilderState.note
    )}" onchange="customBuilderState.note=this.value"></div>
    <div class="modal-actions">
      <button class="btn outline" onclick="renderPlaceOrderModal()">Cancel</button>
      <button class="btn" ${
        customBuilderState.selections.length === 0 ? "disabled" : ""
      } onclick="addCustomToCart()">Add to Cart</button>
    </div>`);
}
function toggleCustomSelection(boxId, itemId) {
  const box = db.customBarBoxes.find((b) => b.id === boxId);
  const item = db.customBarItems.find((i) => i.id === itemId);
  if (!box || !item) return;
  const idx = customBuilderState.selections.findIndex(
    (s) => s.itemId === itemId
  );
  if (idx >= 0) customBuilderState.selections.splice(idx, 1);
  else
    customBuilderState.selections.push({
      boxId,
      box: box.title,
      itemId,
      item: item.name,
      upcharge: parseFloat(item.upcharge) || 0,
    });
  renderCustomBuilderModal();
}
function addCustomToCart() {
  if (isStoreSaturday()) {
    showSaturdayKitchenNotice();
    return;
  }
  const totalUpcharge = customBuilderState.selections.reduce(
    (sum, s) => sum + (s.upcharge || 0),
    0
  );
  orderCart.push({
    kind: "custom",
    customType: customBuilderState.type,
    selections: customBuilderState.selections.map((s) => ({
      box: s.box,
      item: s.item,
    })),
    upcharge: totalUpcharge,
    note: customBuilderState.note,
    qty: 1,
  });
  customBuilderState = null;
  renderPlaceOrderModal();
  renderPublicCartWidget();
}

function cartHasCounterDeli() {
  return (
    typeof DeliCounter !== "undefined" &&
    orderCart.some((line) => DeliCounter.isCounterDeliLine(line))
  );
}
function cartHasKitchenItems() {
  return orderCart.some(
    (line) =>
      typeof DeliCounter === "undefined" ||
      !DeliCounter.isCounterDeliLine(line)
  );
}
function checkoutTimeValue(raw) {
  const match = String(raw || "").match(/^(\d{1,2}):(\d{2})/);
  if (!match) return String(raw || "");
  return String(match[1]).padStart(2, "0") + ":" + match[2];
}
function checkoutDeliTimes(dateISO, needsPaniniWindow) {
  if (!dateISO || typeof DeliCounter === "undefined") return [];
  const now = storeWallClock();
  const closed = db.closedDates || [];
  const settings =
    typeof deliRuntimeSettings === "function" ? deliRuntimeSettings() : {};
  let times = DeliCounter.pickupTimes(dateISO, now, closed, settings);
  if (needsPaniniWindow) {
    const dow = new Date(dateISO + "T00:00").getDay();
    if (dow !== 6) {
      times = times.filter((time) => {
        const [h, m] = time.split(":").map(Number);
        const minutes = h * 60 + m;
        return minutes >= 11 * 60 && minutes <= 14 * 60;
      });
    }
  }
  return times;
}
function checkoutDeliDates(weekMin, weekMax, deliOnly) {
  if (typeof DeliCounter === "undefined") return [];
  const now = storeWallClock();
  const closed = db.closedDates || [];
  const settings =
    typeof deliRuntimeSettings === "function" ? deliRuntimeSettings() : {};
  let dates = DeliCounter.pickupDates(now, closed, 21, settings);
  if (!deliOnly) dates = dates.filter((iso) => iso >= weekMin && iso <= weekMax);
  return dates;
}
function updateOrderCheckoutTimes(dateISO) {
  const sel = document.getElementById("ord-time");
  if (!sel || sel.tagName !== "SELECT") return;
  const needsPaniniWindow = orderCart.some(
    (l) =>
      l.kind === "custom" ||
      l.kind === "soup" ||
      (l.kind === "menu" && l.followsPaniniRules)
  );
  const times = checkoutDeliTimes(dateISO, needsPaniniWindow);
  sel.innerHTML = times.length
    ? times
        .map(
          (time) =>
            `<option value="${time}">${escHtml(formatTime12hr(time))}</option>`
        )
        .join("")
    : '<option value="">No times open</option>';
}
function openOrderCheckoutModal() {
  if (saturdayBlocksCart(orderCart)) {
    showSaturdayKitchenNotice();
    return;
  }
  const monday = currentOrderWeekMonday();
  const weekMin = isoDate(monday);
  const weekMax = isoDate(addDays(monday, 6));
  const accounts = localCustomerSession ? loadCustomerAccounts() : {};
  const account = localCustomerSession ? accounts[localCustomerSession.phone] : null;
  const hasDeli = cartHasCounterDeli();
  const hasKitchen = cartHasKitchenItems();
  const deliOnly = hasDeli && !hasKitchen;
  const needsPaniniWindow = orderCart.some(
    (l) =>
      l.kind === "custom" ||
      l.kind === "soup" ||
      (l.kind === "menu" && l.followsPaniniRules)
  );
  let dateTimeHTML;
  let hint = "";
  if (hasDeli) {
    hint = `<p class="mc-public-intro">Meats and cheeses are paid at the counter. ${escHtml(
      typeof deliHoursCopy === "function"
        ? deliHoursCopy()
        : DeliCounter.HOURS_COPY
    )}${
      hasKitchen
        ? " Pickup also has to fall in this menu week."
        : ""
    }</p>`;
    const dates = checkoutDeliDates(weekMin, weekMax, deliOnly);
    const date0 = dates[0] || "";
    const times = checkoutDeliTimes(date0, needsPaniniWindow);
    dateTimeHTML = `<div class="field"><label>Pickup Date</label><select id="ord-date" onchange="updateOrderCheckoutTimes(this.value)">${
      dates.length
        ? dates
            .map(
              (iso) =>
                `<option value="${iso}">${iso}</option>`
            )
            .join("")
        : '<option value="">No open days</option>'
    }</select></div>
    <div class="field"><label>Pickup Time</label><select id="ord-time">${
      times.length
        ? times
            .map(
              (time) =>
                `<option value="${time}">${escHtml(
                  formatTime12hr(time)
                )}</option>`
            )
            .join("")
        : '<option value="">No times open</option>'
    }</select></div>
    <div class="field"><label>Note for the counter (optional)</label><textarea id="ord-notes" maxlength="300"></textarea></div>`;
  } else {
    dateTimeHTML = `<div class="field"><label>Pickup Date</label><input type="date" id="ord-date" min="${weekMin}" max="${weekMax}"></div>
    <div class="field"><label>Pickup Time</label><input type="time" id="ord-time"></div>`;
  }
  openModal(`<h3>Checkout</h3>
    ${
      account
        ? `<p style="font-size:12.5px;color:var(--green-deep);font-weight:600">✓ Logged in as ${escHtmlAttr(
            account.name || ""
          )}</p>`
        : ""
    }
    ${hint}
    ${
      isStoreSaturday()
        ? `<p class="deli-saturday-note">${escHtml(saturdayKitchenNoticeText())}</p>`
        : ""
    }
    <div class="field"><label>Name</label><input type="text" id="ord-name" value="${
      account ? escHtmlAttr(account.name || "") : ""
    }"></div>
    <div class="field"><label>Phone</label><input type="tel" id="ord-phone" value="${
      localCustomerSession ? escHtmlAttr(localCustomerSession.phone) : ""
    }"></div>
    ${dateTimeHTML}
    <div class="modal-actions">
      <button class="btn outline" onclick="renderPlaceOrderModal()">← Back to Cart</button>
      <button class="btn" id="place-order-btn" onclick="submitOrder('${weekMin}','${weekMax}')">Place Order</button>
    </div>`);
}
// Store pickup hours: Mon-Fri 9am-6pm, Sat 9am-2pm, closed Sunday. Same-day
// pickup must be ordered before 4pm. Custom Panini/Salad orders are further
// restricted to an 11am-2pm pickup window on top of the above.
function validatePickup(dateISO, timeStr, needsPaniniWindow) {
  const closedMsg = StoreClosures.closurePickupMessage(dateISO, storeClosureRecords());
  if (closedMsg) return closedMsg;
  const d = new Date(dateISO + "T00:00");
  const dow = d.getDay(); // 0=Sun..6=Sat
  if (dow === 0)
    return "We're closed Sundays for pickup — please choose a Monday through Saturday date.";
  const [h, m] = timeStr.split(":").map(Number);
  const minutes = h * 60 + m;

  // Store pickup hours — same for every item type. The constraint on WHICH
  // items can be ordered when is entirely about staff prep windows below,
  // not about when the customer can walk in.
  if (dow === 6) {
    if (minutes < 9 * 60 || minutes > 14 * 60)
      return "Saturday pickup hours are 9:00 AM to 2:00 PM.";
  } else {
    if (minutes < 9 * 60 || minutes > 18 * 60)
      return "Pickup hours are 9:00 AM to 6:00 PM, Monday through Friday.";
  }

  const isToday = dateISO === storeTodayISO();
  const now = storeWallClock();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const nowDow = now.getDay();

  if (needsPaniniWindow) {
    // Custom Panini/Salad, our featured panini, AND soup all share this
    // window now — staffed 11am-2pm, Monday through Friday only, never
    // made fresh on Saturday. A Saturday pickup is still allowed (it's
    // just held over from Friday's batch), but since nothing gets made
    // that day, the order has to have been placed by Friday 2pm — the
    // last real chance for the kitchen to make it in time.
    if (dow === 6) {
      if (nowDow === 6)
        return "Panini, Custom Salad, and Soup orders for Saturday pickup have to be placed by Friday at 2:00 PM — that window has already passed for this Saturday. Please choose a weekday pickup instead.";
      if (nowDow === 5 && nowMinutes >= 14 * 60)
        return "Panini, Custom Salad, and Soup orders for Saturday pickup have to be placed by Friday at 2:00 PM.";
    } else {
      if (minutes < 11 * 60)
        return "Panini, Custom Salad, and Soup pickups need to be 11:00 AM or later — that's when our kitchen has them ready.";
      if (isToday && nowMinutes >= 14 * 60) {
        return "Panini, Custom Salad, and Soup orders for today have to be placed before 2:00 PM — that's when the kitchen wraps that station up for the day. You can still order now for pickup tomorrow or later.";
      }
    }
  } else {
    // Kitchen preps everything else 9am-4pm weekdays, 9am-2pm Saturday.
    if (isToday) {
      const prepCloses = dow === 6 ? 14 * 60 : 16 * 60;
      if (nowMinutes >= prepCloses) {
        return `Same-day orders need to be placed before ${
          dow === 6 ? "2:00 PM" : "4:00 PM"
        } — that's when our kitchen wraps up prep for the day. You can still order now for pickup another day.`;
      }
    }
  }
  return null;
}

function submitOrder(weekMin, weekMax) {
  const name = document.getElementById("ord-name").value.trim();
  const phone = document.getElementById("ord-phone").value.trim();
  const date = document.getElementById("ord-date").value;
  const time = checkoutTimeValue(document.getElementById("ord-time").value);
  const notesEl = document.getElementById("ord-notes");
  const notes = notesEl ? notesEl.value.trim() : "";
  if (!name || !phone || !date || !time) {
    alert("Please fill in your name, phone, pickup date, and pickup time.");
    return;
  }
  const hasDeli = cartHasCounterDeli();
  const hasKitchen = cartHasKitchenItems();
  const btn = document.getElementById("place-order-btn");
  if (hasDeli && !hasKitchen) {
    submitDeliOnlyFromCart({ name, phone, date, time, notes, btn });
    return;
  }
  const saturdayMessage =
    typeof DeliSaturday !== "undefined"
      ? DeliSaturday.saturdayOrderMessage(orderCart)
      : "";
  if (saturdayMessage) {
    showSaturdayKitchenNotice();
    return;
  }
  if (date < weekMin || date > weekMax) {
    alert(`Pickup has to be between ${weekMin} and ${weekMax} for this order — that's the week this menu covers. Please pick a date in that range.`);
    return;
  }
  const needsPaniniWindow = orderCart.some((l) => l.kind === "custom" || l.kind === "soup" || (l.kind === "menu" && l.followsPaniniRules));
  const pickupError = validatePickup(date, time, needsPaniniWindow);
  if (pickupError) {
    alert(pickupError);
    return;
  }
  if (hasDeli) {
    const when = DeliCounter.validatePickup(date, time, {
      now: storeWallClock(),
      closedDates: db.closedDates || [],
      settings: typeof deliRuntimeSettings === "function" ? deliRuntimeSettings() : {},
    });
    if (when) {
      alert(when);
      return;
    }
  }
  const earlySoup = orderCart.find((l) => l.kind === "soup" && l.day && date < l.day);
  if (earlySoup) {
    const soupDate = new Date(earlySoup.day + "T00:00");
    const dayName = soupDate.toLocaleDateString("en-US", { weekday: "long" });
    alert(`${earlySoup.name} won't be ready until ${dayName} at 9:00 AM at the earliest — it hasn't been made yet. Either change your pickup date to ${dayName} (${fmtShort(soupDate)}) or later, or remove that soup from this order and place a separate order for it closer to ${dayName}.`);
    return;
  }
  const monday = currentOrderWeekMonday();
  const weekKey = weekKeyOf(monday);
  if (hasDeli) {
    submitMixedFromCart({ name, phone, date, time, notes, weekKey, btn });
    return;
  }
  const order = {
    customerName: name,
    customerPhone: phone,
    pickupDate: date,
    pickupTime: time,
    weekKey,
    items: orderCart.map((l) => ({ lineId: newId("li"), ...l })),
    status: "incomplete",
    submittedAt: new Date().toISOString(),
    autoprinted: false,
  };
  writePublicOrder(order, btn, {});
}

function deliBuildFromCart(name, phone, date, time, notes) {
  return DeliCounter.buildOrder({
    customerName: name,
    customerPhone: phone,
    pickupDate: date,
    pickupTime: time,
    notes: notes || "",
    now: storeWallClock(),
    closedDates: db.closedDates || [],
    threshold: typeof deliThreshold === "function" ? deliThreshold() : 0.25,
    settings: typeof deliRuntimeSettings === "function" ? deliRuntimeSettings() : {},
    itemsById: typeof deliItemsById === "function" ? deliItemsById() : {},
    lines: orderCart
      .filter((line) => DeliCounter.isCounterDeliLine(line))
      .map((line) => ({
        itemId: line.itemId,
        weightLbs: line.weightLbs,
        sliceStyle: line.sliceStyle,
        pieceCount: line.pieceCount,
        note: line.note,
        lineId: newId("li"),
      })),
  });
}

function submitDeliOnlyFromCart({ name, phone, date, time, notes, btn }) {
  const built = deliBuildFromCart(name, phone, date, time, notes);
  if (!built.ok) {
    alert(built.error);
    return;
  }
  const closureMessage = StoreClosures.closurePickupMessage(
    built.order.pickupDate,
    storeClosureRecords()
  );
  if (closureMessage) {
    alert(closureMessage);
    return;
  }
  writePublicOrder(built.order, btn, { payAtPickup: true });
}

function submitMixedFromCart({ name, phone, date, time, notes, weekKey, btn }) {
  const built = deliBuildFromCart(name, phone, date, time, notes);
  if (!built.ok) {
    alert(built.error);
    return;
  }
  const kitchenItems = orderCart
    .filter((line) => !DeliCounter.isCounterDeliLine(line))
    .map((line) => ({ lineId: newId("li"), ...line }));
  const order = {
    customerName: name,
    customerPhone: phone,
    pickupDate: date,
    pickupTime: time,
    weekKey,
    items: built.order.items.concat(kitchenItems),
    status: "incomplete",
    submittedAt: new Date().toISOString(),
    autoprinted: false,
    notes: notes || "",
    payAtPickup: true,
    stockDecremented: false,
  };
  writePublicOrder(order, btn, { payAtPickup: true });
}

function publicOrderErrorMessage(err) {
  const code = String((err && err.code) || "");
  let message = String((err && err.message) || "").trim();
  if (!/failed-precondition|invalid-argument/.test(code)) {
    return "Something went wrong submitting your order — please check your connection and try again.";
  }
  message = message.replace(
    /^(?:FirebaseError:\s*)?(?:functions\/)?(?:failed-precondition|invalid-argument):\s*/i,
    ""
  );
  return message || "We couldn't place that order. Please check the items and try again.";
}

function submitPublicOrderCallable(order) {
  const call = () => fbfunctions.httpsCallable("submitPublicOrder")({ order });
  const ready = fbauth.currentUser ? Promise.resolve() : fbauth.signInAnonymously();
  return ready.then(call).then((res) => {
    const id = res && res.data && res.data.id;
    if (!id) throw new Error("The order was not saved.");
    return id;
  });
}

function writePublicOrder(order, btn, opts) {
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Placing Order…";
  }
  const finish = (id) => {
    if (typeof recordOrderLocally === "function") {
      recordOrderLocally(order.customerName, order.customerPhone, { id, ...order });
    }
    orderCart = [];
    closeModal();
    renderPublicCartWidget();
    showOrderConfirmation(opts);
  };
  if (window.__deliPreview) {
    const id = newId("o");
    db.orders = db.orders || [];
    db.orders.push(Object.assign({ id }, order));
    finish(id);
    return;
  }
  submitPublicOrderCallable(order).then(finish).catch((err) => {
    console.error("Save order failed:", err);
    alert(publicOrderErrorMessage(err));
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Place Order";
    }
  });
}

function showOrderConfirmation(opts) {
  const payAtPickup = opts && opts.payAtPickup;
  openModal(`<div style="text-align:center;padding:10px 0">
    <div style="font-size:44px;margin-bottom:6px">🥗</div>
    <h3>Your Order's In!</h3>
    <p style="color:var(--ink-soft)">${
      payAtPickup
        ? "We'll have it ready at your pickup time. Meats and cheeses are paid at the counter."
        : "Your order has been planted and is sprouting in our kitchen. We'll have it fresh and ready at your pickup time!"
    }</p>
    <div class="modal-actions" style="justify-content:center"><button class="btn" onclick="closeModal()">Sounds Good</button></div>
  </div>`);
  fireConfetti();
}
// Small, purely decorative burst of veggie/fruit/leaf emoji — no library,
// just a handful of absolutely-positioned spans with a CSS fall animation,
// removed from the DOM once it's finished.
function fireConfetti() {
  const emojis = ["🥕", "🥬", "🍅", "🍓", "🌽", "🫑", "🍇", "🥒", "🍆"];
  const container = document.createElement("div");
  container.className = "confetti-burst";
  for (let i = 0; i < 22; i++) {
    const span = document.createElement("span");
    span.textContent = emojis[Math.floor(Math.random() * emojis.length)];
    span.style.left = 50 + (Math.random() * 70 - 35) + "%";
    span.style.animationDelay = Math.random() * 0.15 + "s";
    span.style.animationDuration = 1.1 + Math.random() * 0.6 + "s";
    span.style.setProperty("--rot", Math.random() * 360 + "deg");
    container.appendChild(span);
  }
  document.body.appendChild(container);
  setTimeout(() => container.remove(), 2200);
}

/* ---- Soup (public) ---- */
function dowHeaderHTML(showWeekends) {
  const days = showWeekends
    ? ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]
    : ["MON", "TUE", "WED", "THU", "FRI"];
  return days.map((d) => `<span>${d}</span>`).join("");
}
function renderSoupPanel() {
  const base = new Date();
  base.setDate(1);
  base.setMonth(base.getMonth() + publicSoupMonthOffset);
  const monthKey = `${base.getFullYear()}-${pad(base.getMonth() + 1)}`;
  document.getElementById("soup-month-title").textContent = `${
    MONTHS[base.getMonth()]
  } ${base.getFullYear()}`;
  document
    .getElementById("soup-today-btn")
    .classList.toggle("hidden", publicSoupMonthOffset === 0);
  const sw = db.settings.showWeekendsSoup;
  const dowEl = document.getElementById("soup-cal-dow");
  dowEl.className = `soup-cal-dow cols-${sw ? 7 : 5}`;
  dowEl.innerHTML = dowHeaderHTML(sw);
  const calEl = document.getElementById("soup-cal");
  calEl.className = `soup-cal cols-${sw ? 7 : 5}`;
  calEl.innerHTML = buildSoupCalHTML(monthKey, sw, false); // never show Source publicly
}
// Downloadable .ics file for the month currently being viewed — one all-day
// event per scheduled soup. Both Apple Calendar and Google Calendar can
// import a standard .ics file directly, so one export covers either choice.
function escapeICS(str) {
  return (str || "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n");
}
function exportSoupMenuICS() {
  const base = new Date();
  base.setDate(1);
  base.setMonth(base.getMonth() + publicSoupMonthOffset);
  const monthKey = `${base.getFullYear()}-${pad(base.getMonth() + 1)}`;
  const mm = monthSoupMenu(monthKey);
  const dates = Object.keys(mm).sort();
  if (!dates.length) {
    alert("No soups are scheduled for this month yet.");
    return;
  }
  const now = new Date();
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(
    now.getDate()
  )}T${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}Z`;
  let ics =
    "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Grounded Natural Foods//Soup Menu//EN\r\nCALSCALE:GREGORIAN\r\n";
  dates.forEach((dateISO) => {
    const soup = db.soups.find((s) => s.id === mm[dateISO]);
    if (!soup) return;
    const dtstart = dateISO.replace(/-/g, "");
    const dtend = isoDate(addDays(new Date(dateISO + "T00:00"), 1)).replace(
      /-/g,
      ""
    );
    const tags = [
      soup.df ? "Dairy Free" : "",
      soup.gf ? "Gluten Free" : "",
      soup.v ? "Vegetarian" : "",
    ]
      .filter(Boolean)
      .join(", ");
    ics += "BEGIN:VEVENT\r\n";
    ics += `UID:soup-${dateISO}@groundedmarket.com\r\n`;
    ics += `DTSTAMP:${stamp}\r\n`;
    ics += `DTSTART;VALUE=DATE:${dtstart}\r\n`;
    ics += `DTEND;VALUE=DATE:${dtend}\r\n`;
    ics += `SUMMARY:${escapeICS(soup.name + " Soup")}\r\n`;
    if (tags) ics += `DESCRIPTION:${escapeICS(tags)}\r\n`;
    ics += `LOCATION:${escapeICS(
      "Grounded Natural Foods, 435 S US HWY 231, Jasper IN"
    )}\r\n`;
    ics += "END:VEVENT\r\n";
  });
  ics += "END:VCALENDAR\r\n";
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `grounded-soup-menu-${MONTHS[
    base.getMonth()
  ].toLowerCase()}-${base.getFullYear()}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// canSeeSoupSource — Source is a master/Kitchen-staff-only detail, never shown
// to customers or to employees in other roles.
function canSeeSoupSource() {
  if (!session) return false;
  if (session.isMaster) return true;
  const emp = db.employees.find((e) => e.id === session.employeeId);
  return !!(emp && (emp.role === "Kitchen" || emp.role === "Kitchen & Floor"));
}
// Online deli catalog edits: master, or an employee whose role contains
// "management" — the same people who run Turkeys. Kitchen still sees the
// case and can process orders, but does not change the online menu.
function canManageOnlineDeli() {
  if (!session) return false;
  if (session.isMaster) return true;
  const emp = db.employees.find((e) => e.id === session.employeeId);
  return !!(emp && typeof emp.role === "string" && /management/i.test(emp.role));
}
// Meats & Cheese tab: master, Kitchen / Kitchen & Floor, and management.
function hasMeatCheeseAccess() {
  if (!session) return false;
  if (session.isMaster) return true;
  const emp = db.employees.find((e) => e.id === session.employeeId);
  if (!emp) return false;
  if (emp.role === "Kitchen" || emp.role === "Kitchen & Floor") return true;
  return typeof emp.role === "string" && /management/i.test(emp.role);
}
function buildSoupCalHTML(monthKey, showWeekends, showSource) {
  const [y, m] = monthKey.split("-").map(Number);
  const last = new Date(y, m, 0);
  const mm = monthSoupMenu(monthKey);
  let cells = "";
  let leadingPlaced = false;
  for (let d = 1; d <= last.getDate(); d++) {
    const date = new Date(y, m - 1, d);
    let dow = date.getDay();
    dow = dow === 0 ? 6 : dow - 1; // 0=Mon..6=Sun
    if (!showWeekends && dow >= 5) continue; // skip Sat/Sun entirely
    if (!leadingPlaced) {
      for (let i = 0; i < dow; i++)
        cells += `<div class="soup-cell empty"></div>`;
      leadingPlaced = true;
    }
    const iso = isoDate(date);
    const soup = db.soups.find((s) => s.id === mm[iso]);
    cells += `<div class="soup-cell" data-date="${iso}">
      <div class="d">${d}</div>
      ${
        soup
          ? `<div class="s-name">${
              soup.name
            }</div><div class="s-tags">${diettags(soup)}</div>${
              showSource && soup.source
                ? `<div class="s-source">${soup.source}</div>`
                : ""
            }`
          : ""
      }
    </div>`;
  }
  return cells;
}

// The apple graphic is the letter "o" cut from groundedtitle.png — the
// store logotype — so the loading state uses the real mark, not a stand-in.
function marketLoadingHTML(label) {
  return `<p class="empty-note market-loading" role="status"><img class="market-loading-apple" src="grounded-apple.png" alt="" width="34" height="34"><span>${label}</span></p>`;
}
function marketErrorHTML(message) {
  return `<p class="empty-note" role="status">${message}</p>`;
}
function renderProduceList(targetId, editable) {
  const wrap = document.getElementById(targetId);
  if (!wrap) return;
  const produceStatus = publicSectionStatus(["produce"]);
  if (produceStatus === "loading") {
    wrap.innerHTML = marketLoadingHTML("Loading Deals");
    return;
  }
  if (produceStatus === "error") {
    wrap.innerHTML = marketErrorHTML(
      "Couldn't load deals. Check your connection and refresh."
    );
    return;
  }
  if (!db.produceDeals.length) {
    wrap.innerHTML = '<p class="empty-note" role="status">No current deals.</p>';
    return;
  }
  const deals = db.produceDeals;
  wrap.innerHTML = deals
    .map((p, i) => {
      const inSeason = ProduceSeason.isInSeason(p);
      const grip = editable
        ? `<button type="button" class="produce-drag-handle" aria-label="Drag ${escHtmlAttr(
            p.name
          )} to a new spot" title="Drag to reorder" onpointerdown="produceDragStart(event)"><span aria-hidden="true">⋮⋮</span></button>`
        : "";
      const seasonToggle = editable
        ? `<label class="produce-in-season"><input type="checkbox" ${
            inSeason ? "checked" : ""
          } onchange="toggleProduceInSeason(this.closest('.produce-admin-row').dataset.produceId, this.checked)" aria-label="Mark ${escHtmlAttr(
            p.name
          )} in season"> In season</label> `
        : "";
      const stamp =
        !editable && inSeason
          ? `<span class="ledger-season ledger-stampin" aria-hidden="true">In<br>season</span>`
          : "";
      const actions = editable
        ? `<span class="produce-admin-actions">${seasonToggle}<button type="button" class="btn small outline produce-move-up" onclick="moveProduceDeal(this.closest('.produce-admin-row').dataset.produceId,-1)" ${
            i === 0 ? "disabled" : ""
          } title="Move up" aria-label="Move ${escHtmlAttr(
            p.name
          )} up">Up</button> <button type="button" class="btn small outline produce-move-down" onclick="moveProduceDeal(this.closest('.produce-admin-row').dataset.produceId,1)" ${
            i === deals.length - 1 ? "disabled" : ""
          } title="Move down" aria-label="Move ${escHtmlAttr(
            p.name
          )} down">Down</button> <button class="btn small outline" onclick="editProduceDeal('${
            p.id
          }')">Edit</button> <button class="btn small danger" onclick="deleteProduceDeal('${
            p.id
          }')">Delete</button></span>`
        : "";
      const open = editable
        ? `data-produce-id="${escHtmlAttr(p.id)}"`
        : `onclick="inspectProduceItem('${p.id}')" style="cursor:pointer" role="button" tabindex="0" aria-label="Inspect ${escHtmlAttr(
            p.name
          )}${inSeason ? ", in season" : ""}" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();inspectProduceItem('${
            p.id
          }')}"`;
      return `
    <div class="produce-row${
      editable ? " produce-admin-row" : ""
    }" data-icon="${escHtmlAttr(p.icon || "")}" ${open}>
      ${grip}
      <div class="produce-left">
        <span class="produce-name">${p.name}</span>
        <span class="${
          p.organic ? "produce-organic" : "produce-conventional"
        }">${p.organic ? "Organic" : "Conventional"}</span>
      </div>
      <span class="price-tag">$${p.price} / ${p.unit}</span>
      ${
        p.img
          ? `<img class="produce-img" src="${p.img}" alt="${p.name}">`
          : editable
          ? ""
          : "<span></span>"
      }
      ${actions}
      ${stamp}
    </div>`;
    })
    .join("");
}

/* ============================================================
   AUTH
   ============================================================ */
async function attemptLogin() {
  const u = document.getElementById("login-username").value.trim();
  const p = document.getElementById("login-password").value;
  const errEl = document.getElementById("login-error");
  const btn = document.getElementById("login-submit-btn");
  if (!u || !p) {
    errEl.classList.remove("hidden");
    return;
  }
  btn.disabled = true;
  btn.textContent = "Signing in…";
  try {
    await fbauth.signInWithEmailAndPassword(toStaffEmail(u), p);
    // Reload so the whole app boots cleanly in staff mode — every Firestore
    // listener re-attaches with the new (authorized) identity. Instant on a
    // static site, and far more robust than re-binding everything live.
    location.reload();
  } catch (err) {
    console.error("Login failed:", err);
    errEl.classList.remove("hidden");
    btn.disabled = false;
    btn.textContent = "Log In";
    // Fall back to the anonymous customer identity so the public site keeps working
    if (!fbauth.currentUser) fbauth.signInAnonymously().catch(() => {});
  }
}
// Builds the in-app session from the signed-in user's server-set role claim.
async function buildSessionFromAuthUser(user) {
  const token = await user.getIdTokenResult();
  const role = token.claims.role;
  if (role === "master") {
    session = { isMaster: true, name: "Gordon (Master)" };
    return true;
  }
  if (role === "display") {
    session = {
      isMaster: false,
      isDisplay: true,
      employeeId: null,
      name: "Orders Terminal",
    };
    return true;
  }
  if (role === "employee") {
    const empId = token.claims.employeeId;
    const emp = db.employees.find((e) => e.id === empId);
    session = {
      isMaster: false,
      employeeId: empId,
      name: emp ? emp.name : "…",
    };
    return true;
  }
  return false; // anonymous customer — no portal session
}
document.getElementById("login-form").addEventListener("submit", (e) => {
  e.preventDefault();
  attemptLogin();
});
document.getElementById("login-submit-btn").addEventListener("click", (e) => {
  e.preventDefault();
  attemptLogin();
});

function enterPortal() {
  activeTab = session.isDisplay
    ? "Orders"
    : session.isMaster
    ? "Scheduling"
    : "Schedule";
  expSubView = "items";
  document.body.classList.toggle("display-mode", !!session.isDisplay);
  document.getElementById("portal-user").textContent = session.name;
  renderPortalTabs();
  updatePortalStickyState();
  renderPortalBody();
  ensureTurkeyPortal();
  showView("view-portal");
}

function logout() {
  fbauth.signOut().finally(() => location.reload());
}

/* ============================================================
   CUSTOMER ACCOUNTS — deliberately NOT tied to Firebase Auth, so this
   works with zero backend deploy. A customer "logs in" with a phone
   number and an optional PIN they set themselves; both are checked only
   against a copy of their order history saved in this browser's
   localStorage, never against any server. That's an honest tradeoff, not
   an oversight — it means:
     - Order history only exists on whichever device/browser the order was
       actually placed from (nothing to sync from elsewhere).
     - The PIN is a "don't let someone else on this shared device casually
       open my orders" lock, not real authentication — it's never
       transmitted or verified anywhere but this browser.
   Every order placed from this browser gets appended automatically,
   whether or not the customer bothered to "log in" first — logging in
   just unlocks VIEWING that history (and reordering from it) rather than
   gating whether it gets recorded at all.
   ============================================================ */
const CUSTOMER_STORAGE_KEY = "groundedCustomerAccounts";
let localCustomerSession = null; // { phone } — resets on page reload by design, see file header note
function normalizePhone(phone) {
  return (phone || "").replace(/\D/g, "");
}
function loadCustomerAccounts() {
  try {
    return JSON.parse(localStorage.getItem(CUSTOMER_STORAGE_KEY) || "{}");
  } catch (err) {
    console.error("Read local customer accounts failed:", err);
    return {};
  }
}
function saveCustomerAccounts(accounts) {
  try {
    localStorage.setItem(CUSTOMER_STORAGE_KEY, JSON.stringify(accounts));
  } catch (err) {
    console.error("Save local customer accounts failed:", err);
  }
}
// Re-fetches every order (and every change request submitted against it)
// this device remembers for `phone`, directly from Firestore by their
// exact document IDs — allowed under firestore.rules' `get` permission
// even for an anonymous customer, since knowing the ID is itself the
// access key (see the ORDERS rule comment). Orders that no longer exist
// (deleted by staff) are dropped locally; everything else gets its live
// items/status, and each change request gets its real
// pending/approved/denied outcome instead of a static local flag.
function refreshLocalOrdersFromFirestore(phone) {
  const accounts = loadCustomerAccounts();
  const account = accounts[phone];
  if (!account || !account.orders.length) return Promise.resolve();
  const orderFetches = account.orders.map((o) =>
    fsdb
      .collection("orders")
      .doc(o.id)
      .get()
      .then((snap) => ({ type: "order", orderId: o.id, snap }))
      .catch((err) => {
        console.error("Refresh order failed:", o.id, err);
        return null;
      })
  );
  const requestFetches = [];
  account.orders.forEach((o) => {
    (o.changeRequests || []).forEach((cr) => {
      requestFetches.push(
        fsdb
          .collection("orders")
          .doc(cr.id)
          .get()
          .then((snap) => ({ type: "request", orderId: o.id, requestId: cr.id, snap }))
          .catch((err) => {
            console.error("Refresh change request failed:", cr.id, err);
            return null;
          })
      );
    });
  });
  return Promise.all([...orderFetches, ...requestFetches]).then((results) => {
    const fresh = loadCustomerAccounts();
    const freshAccount = fresh[phone];
    if (!freshAccount) return;
    const kept = [];
    freshAccount.orders.forEach((o) => {
      const orderResult = results.find((r) => r && r.type === "order" && r.orderId === o.id);
      if (orderResult) {
        if (!orderResult.snap.exists) return; // deleted upstream — drop it from local history
        Object.assign(o, orderResult.snap.data());
      }
      (o.changeRequests || []).forEach((cr) => {
        const reqResult = results.find(
          (r) => r && r.type === "request" && r.requestId === cr.id
        );
        if (reqResult && reqResult.snap.exists) {
          const d = reqResult.snap.data();
          cr.status = d.status;
          cr.staffComment = d.staffComment || "";
        }
      });
      kept.push(o);
    });
    freshAccount.orders = kept;
    saveCustomerAccounts(fresh);
  });
}
// Called right after an order is successfully placed — appends a local
// copy to that phone's history, creating the account record if this is
// the first order ever placed under that number from this browser.
function recordOrderLocally(name, phone, order) {
  const key = normalizePhone(phone);
  if (!key) return;
  const accounts = loadCustomerAccounts();
  if (!accounts[key]) accounts[key] = { pin: "", name, orders: [] };
  accounts[key].name = name; // keep the most recently used name on file
  accounts[key].orders.unshift(order);
  accounts[key].orders = accounts[key].orders.slice(0, 50); // reasonable cap, not a hard limit anyone will hit casually
  saveCustomerAccounts(accounts);
}
function openCustomerLoginModal() {
  openModal(`<h3>My Orders</h3>
    <p style="font-size:12.5px;color:var(--ink-soft)">Pulls up the order history saved on this device — enter the phone number you used when ordering.</p>
    <div class="field"><label>Phone Number</label><input type="tel" id="cl-phone" autocomplete="tel"></div>
    <div class="field"><label>PIN</label><input type="password" inputmode="numeric" id="cl-pin" placeholder="Only if you set one" autocomplete="off"></div>
    <p class="login-error hidden" id="cl-error"></p>
    <div class="modal-actions"><button class="btn" onclick="attemptCustomerLogin()">View My Orders</button></div>`);
}
function attemptCustomerLogin() {
  const phone = document.getElementById("cl-phone").value.trim();
  const pin = document.getElementById("cl-pin").value.trim();
  const errEl = document.getElementById("cl-error");
  const key = normalizePhone(phone);
  if (!key) {
    errEl.textContent = "Enter a phone number.";
    errEl.classList.remove("hidden");
    return;
  }
  const accounts = loadCustomerAccounts();
  const account = accounts[key];
  if (!account || !account.orders.length) {
    errEl.textContent = "No orders found for that phone number on this device.";
    errEl.classList.remove("hidden");
    return;
  }
  if (account.pin && account.pin !== pin) {
    errEl.textContent = "That PIN doesn't match.";
    errEl.classList.remove("hidden");
    return;
  }
  localCustomerSession = { phone: key };
  openCustomerOrdersModal();
}
// Opens "My Orders" and immediately refreshes every order (and change
// request) this device knows about against the real Firestore data —
// dropping anything that's been deleted and pulling in the current
// items/status, including whether a change request was approved or
// denied. See refreshLocalOrdersFromFirestore.
function openCustomerOrdersModal() {
  if (!localCustomerSession) return;
  openModal(`<h3>My Orders</h3><p class="empty-note">Checking for the latest status…</p>`);
  refreshLocalOrdersFromFirestore(localCustomerSession.phone).finally(() => {
    renderCustomerOrdersModalContent();
  });
}
function renderCustomerOrdersModalContent() {
  if (!localCustomerSession) return;
  const accounts = loadCustomerAccounts();
  const account = accounts[localCustomerSession.phone] || { pin: "", orders: [] };
  openModal(`<h3>My Orders</h3>
    <div class="modal-actions" style="justify-content:flex-start;flex-wrap:wrap;margin-bottom:12px">
      <button class="btn small outline" onclick="openSetCustomerPinFlow()">${
        account.pin ? "Change PIN" : "Set a PIN"
      }</button>
      <button class="btn small outline" onclick="localCustomerSession=null;closeModal()">Log Out</button>
    </div>
    ${
      account.orders.length
        ? account.orders.map(localOrderCardHTML).join("")
        : '<p class="empty-note">No orders yet.</p>'
    }`);
}
const CHANGE_REQUEST_STATUS_LABEL = { pending: "Pending Review", approved: "Approved", denied: "Denied" };
function localOrderCardHTML(order) {
  const canRequestChanges =
    order.channel !== "deliCounter" && order.pickupDate >= todayISO();
  const statusLabel = orderPillLabel(order);
  return `<div class="card">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
      <strong>${order.pickupDate} · ${formatTime12hr(order.pickupTime)}</strong>
      <span class="pill">${statusLabel}</span>
    </div>
    <div style="margin:8px 0;font-size:13.5px">${(order.items || [])
      .map((item) => `×${item.qty || 1} ${escHtmlAttr(cartLineLabel(item))}`)
      .join("<br>")}</div>
    ${
      (order.changeRequests || []).length
        ? `<div style="margin:6px 0">${order.changeRequests
            .map(
              (cr) =>
                `<div style="font-size:12px;color:var(--ink-soft)">Change request: <strong>${
                  CHANGE_REQUEST_STATUS_LABEL[cr.status] || cr.status
                }</strong>${
                  cr.staffComment
                    ? ` — ${escHtmlAttr(cr.staffComment)}`
                    : ""
                }</div>`
            )
            .join("")}</div>`
        : ""
    }
    <div class="modal-actions" style="justify-content:flex-start;flex-wrap:wrap">
      ${
        order.channel === "deliCounter"
          ? ""
          : `<button class="btn small outline" onclick="reorderLocalOrder('${order.id}')">Reorder</button>`
      }
      ${
        canRequestChanges
          ? `<button class="btn small outline" onclick="openOrderChangeRequestFlow('${order.id}')">Request Changes</button>`
          : ""
      }
    </div>
  </div>`;
}

/* ============================================================
   ORDER CHANGE REQUESTS — a customer proposes adding/removing items (or a
   free-text note, e.g. "please cancel this order") on an order that
   hasn't been picked up yet. Submitted as a document in the SAME `orders`
   collection real orders live in, tagged kind:"changeRequest" so staff
   review it and apply it by hand instead of it ever being auto-applied.
   Checkout itself goes through submitPublicOrder. A change request is
   still a direct create, and it still needs no further rule change.
   Staff approving/denying is a mirror of Time Off / Shift Swap requests.
   Note: since a customer's browser can never read back from Firestore,
   there's no way to show them the outcome here — the local "Change
   Requested" tag just means it was SENT, not that it was approved.
   ============================================================ */
let orderChangeRequestState = null; // { orderId, order, removedLineIds:Set, addedItems:[] }
function openOrderChangeRequestFlow(orderId) {
  const accounts = loadCustomerAccounts();
  const account = accounts[localCustomerSession.phone];
  const order = account && account.orders.find((o) => o.id === orderId);
  if (!order) return;
  orderChangeRequestState = { orderId, order, removedLineIds: new Set(), addedItems: [] };
  renderOrderChangeRequestModal();
}
function renderOrderChangeRequestModal() {
  const st = orderChangeRequestState;
  if (!st) return;
  openModal(`<h3>Request Changes</h3>
    <p style="font-size:12.5px;color:var(--ink-soft)">Sent to the store for review — they'll make sure nothing already being prepared is affected. This device won't show you the outcome; call the store if you want to confirm sooner.</p>
    <h4 style="margin:10px 0 4px">Current Items</h4>
    ${
      (st.order.items || []).length
        ? st.order.items
            .map((item) => {
              const removed = st.removedLineIds.has(item.lineId);
              return `<div class="search-panel-row" style="display:flex;align-items:center;gap:8px;${
                removed ? "opacity:0.45;text-decoration:line-through" : ""
              }">
              <span style="flex:1">×${item.qty || 1} ${escHtmlAttr(cartLineLabel(item))}</span>
              <button class="btn small ${
                removed ? "outline" : "danger"
              }" onclick="toggleRemoveRequestedItem('${item.lineId}')">${
                removed ? "Undo" : "Remove"
              }</button>
            </div>`;
            })
            .join("")
        : '<p class="empty-note">No items on this order.</p>'
    }
    ${
      st.addedItems.length
        ? `<h4 style="margin:14px 0 4px">Items You're Adding</h4>${st.addedItems
            .map(
              (item, i) =>
                `<div class="search-panel-row" style="display:flex;align-items:center;gap:8px">
              <span style="flex:1">×${item.qty || 1} ${escHtmlAttr(cartLineLabel(item))}</span>
              <button class="btn small danger" onclick="removeAddedRequestItem(${i})">Remove</button>
            </div>`
            )
            .join("")}`
        : ""
    }
    <div class="modal-actions" style="justify-content:flex-start;margin:10px 0">
      <button class="btn small outline" onclick="startAddingItemsToRequest()">+ Add Items</button>
    </div>
    <div class="field"><label>Note for the store (optional)</label><textarea id="ocr-note" placeholder="e.g. please cancel this order entirely">${
      escHtmlAttr(st.note || "")
    }</textarea></div>
    <div class="modal-actions">
      <button class="btn outline" onclick="orderChangeRequestState=null;closeModal()">Cancel</button>
      <button class="btn" onclick="submitOrderChangeRequest()">Send Request</button>
    </div>`);
}
function toggleRemoveRequestedItem(lineId) {
  const st = orderChangeRequestState;
  if (st.removedLineIds.has(lineId)) st.removedLineIds.delete(lineId);
  else st.removedLineIds.add(lineId);
  renderOrderChangeRequestModal();
}
function removeAddedRequestItem(idx) {
  orderChangeRequestState.addedItems.splice(idx, 1);
  renderOrderChangeRequestModal();
}
function startAddingItemsToRequest() {
  orderChangeRequestState.note = document.getElementById("ocr-note")
    ? document.getElementById("ocr-note").value
    : orderChangeRequestState.note;
  editingOrderId = "REQUEST";
  cartBeforeEditingOrder = orderCart;
  orderCart = [];
  closeModal();
  showView("view-public");
  renderPublic();
  openPlaceOrderModal();
}
function cancelAddingItemsToRequest() {
  editingOrderId = null;
  orderCart = cartBeforeEditingOrder || [];
  cartBeforeEditingOrder = null;
  closeModal();
  renderOrderChangeRequestModal();
}
function finishAddingItemsToRequest() {
  if (saturdayBlocksCart(orderCart)) {
    showSaturdayKitchenNotice();
    return;
  }
  orderChangeRequestState.addedItems = orderChangeRequestState.addedItems.concat(
    orderCart.map((l) => ({ lineId: newId("li"), ...l }))
  );
  editingOrderId = null;
  orderCart = cartBeforeEditingOrder || [];
  cartBeforeEditingOrder = null;
  closeModal();
  renderOrderChangeRequestModal();
}
function submitOrderChangeRequest() {
  const st = orderChangeRequestState;
  if (!st) return;
  const note = document.getElementById("ocr-note").value.trim();
  const hasRemovals = st.removedLineIds.size > 0;
  if (!hasRemovals && !st.addedItems.length && !note) {
    alert("Remove or add at least one item, or leave a note, before sending.");
    return;
  }
  const req = {
    kind: "changeRequest",
    targetOrderId: st.orderId,
    customerName: st.order.customerName,
    customerPhone: st.order.customerPhone,
    removeLineIds: Array.from(st.removedLineIds),
    addItems: st.addedItems,
    note,
    status: "pending",
    staffComment: "",
    submittedAt: new Date().toISOString(),
  };
  const id = newId("cr");
  fsdb
    .collection("orders")
    .doc(id)
    .set(req)
    .then(() => {
      recordLocalChangeRequest(st.orderId, id, req);
      orderChangeRequestState = null;
      closeModal();
      openModal(`<div style="text-align:center;padding:10px 0">
        <h3>Request Sent</h3>
        <p style="color:var(--ink-soft)">The store will review it and apply anything they can before your pickup time. Reopen My Orders any time to check whether it's been approved.</p>
        <div class="modal-actions" style="justify-content:center"><button class="btn" onclick="closeModal()">OK</button></div>
      </div>`);
    })
    .catch((err) => {
      console.error("Save order change request failed:", err);
      alert("Something went wrong sending that request — please check your connection and try again.");
    });
}
// Remembers the request's real doc ID (not just a boolean flag) so
// refreshLocalOrdersFromFirestore can look up its actual approved/denied
// outcome later instead of the order being stuck showing "requested"
// forever.
function recordLocalChangeRequest(orderId, requestId, req) {
  const accounts = loadCustomerAccounts();
  const account = accounts[localCustomerSession.phone];
  if (!account) return;
  const order = account.orders.find((o) => o.id === orderId);
  if (order) {
    if (!order.changeRequests) order.changeRequests = [];
    order.changeRequests.push({
      id: requestId,
      status: "pending",
      staffComment: "",
      submittedAt: req.submittedAt,
    });
  }
  saveCustomerAccounts(accounts);
}
function openSetCustomerPinFlow() {
  const accounts = loadCustomerAccounts();
  const account = accounts[localCustomerSession.phone] || {};
  openModal(`<h3>${account.pin ? "Change" : "Set"} PIN</h3>
    <p style="font-size:12.5px;color:var(--ink-soft)">Optional — just a local lock on this device, not verified by any server, so don't reuse a PIN you use elsewhere.</p>
    <div class="field"><label>New PIN (leave blank to remove it)</label><input type="password" inputmode="numeric" id="sp-pin" value="${escHtmlAttr(
      account.pin || ""
    )}"></div>
    <div class="modal-actions"><button class="btn" onclick="saveCustomerPin()">Save</button></div>`);
}
function saveCustomerPin() {
  const pin = document.getElementById("sp-pin").value.trim();
  const accounts = loadCustomerAccounts();
  if (!accounts[localCustomerSession.phone])
    accounts[localCustomerSession.phone] = { pin: "", name: "", orders: [] };
  accounts[localCustomerSession.phone].pin = pin;
  saveCustomerAccounts(accounts);
  openCustomerOrdersModal();
}
// Checks one order item against the CURRENT week's menu, returning either
// the (possibly date-adjusted, for soup) reorderable item, or null if
// nothing matching it is offered this week anymore.
function reorderableItem(item, weekKey) {
  if (item.kind === "menu") {
    const menu = db.weeklyMenus[weekKey] || {};
    return Object.values(menu).some((boxData) => (boxData.items || []).includes(item.itemId))
      ? item
      : null;
  }
  if (item.kind === "coffee") {
    return db.coffeeItems.some((i) => i.id === item.itemId) ? item : null;
  }
  if (item.kind === "soup") {
    const monday = mondayFromWeekKeyLocal(weekKey);
    for (let i = 0; i < 7; i++) {
      const dateISO = isoDate(addDays(monday, i));
      const monthKey = dateISO.slice(0, 7);
      const soupId = (db.soupMenu[monthKey] || {})[dateISO];
      const soup = db.soups.find((s) => s.id === soupId);
      if (soup && soup.name === item.name) return { ...item, day: dateISO };
    }
    return null;
  }
  if (item.kind === "custom") {
    const ok = (item.selections || []).every((sel) =>
      db.customBarItems.some(
        (i) =>
          i.name === sel.item &&
          (db.customBarBoxes.find((b) => b.id === i.boxId) || {}).title === sel.box
      )
    );
    return ok ? item : null;
  }
  return null;
}
function mondayFromWeekKeyLocal(weekKey) {
  const [y, m, d] = weekKey.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function reorderLocalOrder(orderId) {
  const accounts = loadCustomerAccounts();
  const account = accounts[localCustomerSession.phone];
  const order = account && account.orders.find((o) => o.id === orderId);
  if (!order) return;
  const monday = currentOrderWeekMonday();
  const weekKey = weekKeyOf(monday);
  const rebuilt = [];
  let skipped = 0;
  (order.items || []).forEach((item) => {
    const match = reorderableItem(item, weekKey);
    if (match && !saturdayBlocksCart([match])) {
      const clean = { ...match };
      delete clean.done;
      rebuilt.push(clean);
    } else {
      skipped++;
    }
  });
  if (!rebuilt.length && isStoreSaturday() && (order.items || []).some((item) => DeliSaturday.isRestrictedLine(item))) {
    showSaturdayKitchenNotice();
    return;
  }
  if (!rebuilt.length) {
    alert("None of the items from that order are on this week's menu anymore.");
    return;
  }
  orderCart = rebuilt;
  closeModal();
  showView("view-public");
  renderPublic();
  renderPublicCartWidget();
  openPlaceOrderModal();
  if (skipped) {
    setTimeout(
      () =>
        alert(
          `${skipped} item${skipped === 1 ? " isn't" : "s aren't"} on this week's menu anymore and ${
            skipped === 1 ? "was" : "were"
          } skipped — the rest are in your cart.`
        ),
      200
    );
  }
}

/* ============================================================
   PORTAL SHELL
   ============================================================ */
function renderPortalTabs() {
  let tabs;
  if (session.isDisplay) {
    tabs = [
      "Orders",
      "Schedule",
      "Expirations",
      "Soup Menu",
      "Recipes",
      "Chat",
    ];
  } else if (session.isMaster) {
    tabs = [
      "Scheduling",
      "Employees",
      "Expirations",
      "Orders",
      "Turkeys",
      "Deli Menu",
      "Meats & Cheese",
      "Coffee Bar",
      "Soup Menu",
      "Custom Bar",
      "Produce Deals",
      "Publishing",
      "Recipes",
      "Chat",
    ];
  } else {
    tabs = ["Schedule", "Expirations", "Orders", "Chat"];
    const emp = db.employees.find((e) => e.id === session.employeeId);
    if (emp && (emp.role === "Kitchen" || emp.role === "Kitchen & Floor")) {
      tabs.splice(3, 0, "Soup Menu");
      tabs.splice(4, 0, "Meats & Cheese");
    }
    if (canManageOnlineDeli() && tabs.indexOf("Meats & Cheese") === -1) {
      tabs.splice(3, 0, "Meats & Cheese");
    }
    if (typeof canSeeTurkeys === "function" && canSeeTurkeys()) {
      tabs.unshift("Turkeys");
    }
  }
  const pendingScheduling = pendingSchedulingRequestCount();
  document.getElementById("portal-tabs").innerHTML = tabs
    .map((t) => {
      const badge =
        t === "Scheduling" && pendingScheduling
          ? ` <span class="portal-tab-badge" aria-label="${pendingScheduling} pending scheduling request${
              pendingScheduling === 1 ? "" : "s"
            }">${pendingScheduling}</span>`
          : "";
      return `<button class="portal-tab ${
        t === activeTab ? "active" : ""
      }" data-tab="${t}">${t}${badge}</button>`;
    })
    .join("");
}

function updatePortalStickyState() {
  const sub = document.getElementById("portal-exp-subheader");
  const catBtn = document.getElementById("categories-quick-btn");
  if (activeTab === "Expirations") {
    sub.classList.remove("hidden");
    catBtn.classList.toggle("hidden", !session.isMaster);
    catBtn.textContent =
      expSubView === "categories" ? "← Back to Items" : "Categories";
  } else {
    sub.classList.add("hidden");
  }
}

function setTab(t) {
  activeTab = t;
  expSubView = "items";
  viewingEmployeeId = null;
  recipesView = { binderId: null, searchTerm: "" };
  ordersViewMode = "all";
  renderPortalTabs();
  updatePortalStickyState();
  renderPortalBody();
}

// Open/closed state of the request sections on the Scheduling tab.
// null = "use the section default" (time off starts closed; shift swaps,
// including open-shift pickups, start open only while something is still
// pending). A real boolean is the last choice we must keep.
//
// renderPortalBody() rebuilds the whole tab from scratch, and the Firestore
// snapshot that follows an approve/deny writes does it again. Those <details>
// otherwise snap back to the default — closed, in the time-off case, and
// closed for shift swaps once the last pending item is decided. The weekly
// schedule sits directly underneath, so the collapse slides it up into the
// viewport and it looks like the master was sent to the Schedule view.
let scheduleRequestSectionsOpen = {
  timeOff: null,
  timeOffPast: null,
  pickupRequests: null,
  shiftSwap: null,
  shiftSwapPast: null,
};
// Set by the approve/deny paths so the re-render they trigger restores the
// scroll position from BEFORE the comment prompt, not whatever the dialog
// left the page at. Null means "keep the scroll position as of this render".
let pendingScheduleScrollRestore = null;
function pageScrollY() {
  return (
    window.scrollY ||
    document.documentElement.scrollTop ||
    document.body.scrollTop ||
    0
  );
}
function restorePageScroll(y) {
  // 0 is a real position (the master was already at the top of the requests).
  // Skipping it let the comment prompt's focus scroll stick.
  if (typeof y !== "number" || Number.isNaN(y)) return;
  window.scrollTo(0, y);
}
function scheduleDetailsOpenAttr(key, defaultOpen) {
  const stored = scheduleRequestSectionsOpen[key];
  const open = typeof stored === "boolean" ? stored : !!defaultOpen;
  return open ? "open" : "";
}
// summary's click fires before the browser flips details.open, so the state
// to remember is the one the section is heading toward.
function noteScheduleSectionToggle(key, detailsEl) {
  scheduleRequestSectionsOpen[key] = !detailsEl.open;
}
function rerenderKeepingSchedulePlace(scrollY) {
  pendingScheduleScrollRestore = scrollY;
  try {
    renderPortalBody();
  } finally {
    pendingScheduleScrollRestore = null;
  }
  // The comment prompt can scroll the page after this stack unwinds
  // (focus restoration). Put the master back where they were once that
  // settles, without doing it on every unrelated re-render.
  restorePageScroll(scrollY);
  requestAnimationFrame(() => restorePageScroll(scrollY));
  setTimeout(() => restorePageScroll(scrollY), 0);
}

function renderPortalBody() {
  const el = document.getElementById("portal-body");
  const onSchedule = activeTab === "Scheduling" || activeTab === "Schedule";
  const scrollY =
    pendingScheduleScrollRestore != null
      ? pendingScheduleScrollRestore
      : onSchedule
        ? pageScrollY()
        : 0;
  updatePortalStickyState();
  // Chat gets a fullscreen layout (see the body.chat-active rules in
  // styles.css) instead of sitting in the normal padded/max-width column —
  // toggled here, once, rather than duplicated in every place activeTab
  // can change.
  document.body.classList.toggle("chat-active", activeTab === "Chat");
  switch (activeTab) {
    case "Expirations":
      el.innerHTML =
        expSubView === "categories" && session.isMaster
          ? categoriesHTML()
          : expirationsHTML();
      break;
    case "Deli Menu":
      el.innerHTML = deliMenuAdminHTML();
      break;
    case "Meats & Cheese":
      el.innerHTML = meatCheeseHTML();
      break;
    case "Custom Bar":
      el.innerHTML = customBarHTML();
      break;
    case "Coffee Bar":
      el.innerHTML = coffeeBarHTML();
      break;
    case "Recipes":
      el.innerHTML = recipesHTML();
      break;
    case "Orders":
      el.innerHTML = ordersTabHTML();
      break;
    case "Soup Menu":
      el.innerHTML = soupMenuAdminHTML();
      break;
    case "Produce Deals":
      el.innerHTML = produceAdminHTML();
      renderProduceList("produce-admin-list", true);
      break;
    case "Employees":
      el.innerHTML = employeesHTML();
      break;
    case "Scheduling":
    case "Schedule":
      el.innerHTML = scheduleHTML();
      break;
    case "Publishing":
      el.innerHTML = publishingHTML();
      renderPublishingPoster();
      break;
    case "Turkeys":
      el.innerHTML = turkeysTabHTML();
      break;
    case "Chat":
      el.innerHTML = chatHTML();
      if (hasSiteEditsAccess() && chatSubView === "siteEdits") renderSiteEditsList();
      else renderChatMessages();
      break;
    default:
      el.innerHTML = "";
  }
  scheduleSave();
  // Rebuilding #portal-body drops the open request sections (see
  // scheduleRequestSectionsOpen) and can clamp window scroll when the
  // weekly schedule slides up. Put the scroll position back on every
  // schedule render, including the Firestore snapshot that follows an
  // approve or deny.
  if (onSchedule) {
    restorePageScroll(scrollY);
    requestAnimationFrame(placeClosureLanes);
  }
}

/* ============================================================
   MODALS
   ============================================================ */
// Remembers whatever had focus before a modal opened, so closing it returns
// focus there instead of silently dropping it back to the document body.
let modalTriggerEl = null;
function openModal(html) {
  modalTriggerEl =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  document.getElementById("modal-root").innerHTML = `
    <div class="modal-overlay" onclick="if(event.target===this) closeModal()">
      <div class="modal-box" role="dialog" aria-modal="true" tabindex="-1">
        <button class="modal-close" onclick="closeModal()" aria-label="Close">✕</button>
        ${html}
      </div>
    </div>`;
  document.body.classList.add("modal-open");
  const box = document.querySelector("#modal-root .modal-box");
  if (box) box.focus({ preventScroll: true });
}
function closeModal() {
  stopScan();
  document.getElementById("modal-root").innerHTML = "";
  document.body.classList.remove("modal-open");
  if (modalTriggerEl && document.contains(modalTriggerEl)) {
    modalTriggerEl.focus({ preventScroll: true });
  }
  modalTriggerEl = null;
}
// Escape closes whatever modal is open, from anywhere — registered once at
// load rather than per-modal.
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && document.getElementById("modal-root").innerHTML.trim())
    closeModal();
});

/* ============================================================
   EXPIRATION TRACKER
   ============================================================ */
// A synthetic "category" that always appears at the top of Expirations,
// showing any item whose categoryId doesn't match a real category anymore
// (e.g. the category it belonged to was deleted). Reuses the normal
// category box UI below — categoryItems() special-cases this id.
const UNCATEGORIZED_ID = "__uncategorized__";
const UNCATEGORIZED_CAT = {
  id: UNCATEGORIZED_ID,
  emoji: "❓",
  name: "Uncategorized",
};
const MARKDOWN_ID = "__markdown__";
const MARKDOWN_CAT = { id: MARKDOWN_ID, emoji: "🏷️", name: "Markdown" };
function categoryItems(catId) {
  if (catId === UNCATEGORIZED_ID) {
    const validIds = new Set(db.categories.map((c) => c.id));
    return db.expirationItems
      .filter((i) => !validIds.has(i.categoryId))
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  if (catId === MARKDOWN_ID) {
    return db.expirationItems
      .filter((i) => i.flagged)
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  return db.expirationItems
    .filter((i) => i.categoryId === catId)
    .sort((a, b) => a.date.localeCompare(b.date));
}
function expItemLabel(i) {
  const aisles = (i.aisles || [])
    .map((a) => `<span class="pill aisle-pill">${escHtml(a)}</span>`)
    .join("");
  return `${i.brand} | ${i.description} | ${i.upc} <span class="pill">×${i.count}</span>${aisles}`;
}
// Optional multi-aisle tag picker shared by the Add Item and Edit Item
// modals. Not tied to any admin-managed list — staff can type whatever
// aisle name/number they want, add as many as apply, or leave it empty
// (the default). `aisleDraft` holds the in-progress selection while a
// modal is open; the calling flow reads it at submit time.
let aisleDraft = [];
function aislesFieldHTML(prefix) {
  return `<div class="field">
    <label>Aisle(s) <span style="font-weight:400;color:var(--ink-soft)">(optional)</span></label>
    <div id="${prefix}-aisle-chips" class="aisle-chips"></div>
    <div style="display:flex;gap:6px;margin-top:4px">
      <input type="text" id="${prefix}-aisle-input" placeholder="e.g. Aisle 3" style="flex:1" onkeydown="if(event.key==='Enter'){event.preventDefault();addAisleDraft('${prefix}')}">
      <button type="button" class="btn small outline" onclick="addAisleDraft('${prefix}')">Add</button>
    </div>
  </div>`;
}
function renderAisleChips(prefix) {
  const el = document.getElementById(prefix + "-aisle-chips");
  if (!el) return;
  el.innerHTML = aisleDraft.length
    ? aisleDraft
        .map(
          (a, idx) =>
            `<span class="pill aisle-chip">${escHtml(
              a
            )} <button type="button" onclick="removeAisleDraft(${idx},'${prefix}')" aria-label="Remove ${escHtmlAttr(
              a
            )}">×</button></span>`
        )
        .join("")
    : '<span class="empty-note">None selected</span>';
}
function addAisleDraft(prefix) {
  const input = document.getElementById(prefix + "-aisle-input");
  const val = input.value.trim();
  if (!val) return;
  if (!aisleDraft.some((a) => a.toLowerCase() === val.toLowerCase()))
    aisleDraft.push(val);
  input.value = "";
  renderAisleChips(prefix);
}
function removeAisleDraft(idx, prefix) {
  aisleDraft.splice(idx, 1);
  renderAisleChips(prefix);
}
// Uncategorized and Markdown are reorderable right alongside real categories
// (master's request) — their positions live in `settings` (two small
// numbers) since they're not real Firestore category records. This builds
// the full sorted list — used both for rendering the Expirations tab and
// for the Categories management screen's reorder buttons.
function combinedCategoryList() {
  const uncatOrder =
    db.settings.uncategorizedOrder != null
      ? db.settings.uncategorizedOrder
      : -2;
  const mdOrder =
    db.settings.markdownOrder != null ? db.settings.markdownOrder : -1;
  const list = [
    { ...UNCATEGORIZED_CAT, special: "uncategorized", order: uncatOrder },
    { ...MARKDOWN_CAT, special: "markdown", order: mdOrder },
    ...db.categories,
  ];
  return list.sort(
    (a, b) => (a.order != null ? a.order : 0) - (b.order != null ? b.order : 0)
  );
}
function moveCategoryOrSpecial(id, direction) {
  const list = combinedCategoryList();
  const idx = list.findIndex((c) => c.id === id);
  const swapIdx = idx + direction;
  if (idx < 0 || swapIdx < 0 || swapIdx >= list.length) return;
  const tmp = list[idx];
  list[idx] = list[swapIdx];
  list[swapIdx] = tmp;
  const batch = fsdb.batch();
  let settingsChanged = false;
  list.forEach((entry, i) => {
    if (entry.id === UNCATEGORIZED_ID) {
      db.settings.uncategorizedOrder = i;
      settingsChanged = true;
    } else if (entry.id === MARKDOWN_ID) {
      db.settings.markdownOrder = i;
      settingsChanged = true;
    } else {
      const realCat = db.categories.find((c) => c.id === entry.id);
      if (realCat) realCat.order = i;
      batch.set(
        fsdb.collection("categories").doc(entry.id),
        { order: i },
        { merge: true }
      );
    }
  });
  batch
    .commit()
    .catch((err) => console.error("Update category order failed:", err));
  if (settingsChanged) scheduleSave();
  db.categories.sort(
    (a, b) => (a.order != null ? a.order : 0) - (b.order != null ? b.order : 0)
  );
  renderPortalBody();
}

function expirationsHTML() {
  const list = combinedCategoryList();
  let html = list.map((cat) => categoryBoxHTML(cat)).join("");
  html += expirationCalendarHTML();
  return html;
}

let expCalMonthOffset = 0;
function expirationCalendarHTML() {
  const base = new Date();
  base.setDate(1);
  base.setMonth(base.getMonth() + expCalMonthOffset);
  const monthKey = `${base.getFullYear()}-${pad(base.getMonth() + 1)}`;
  return `<h2 class="section-title" style="margin-top:26px">Expiration Calendar</h2>
    ${carouselNavHTML({
      prevLabel: "← Prev",
      nextLabel: "Next →",
      dateLabel: `${MONTHS[base.getMonth()]} ${base.getFullYear()}`,
      prevOnclick: "expCalMonthOffset--;renderPortalBody()",
      nextOnclick: "expCalMonthOffset++;renderPortalBody()",
      todayOnclick: "expCalMonthOffset=0;renderPortalBody()",
      showToday: expCalMonthOffset !== 0,
    })}
    <div class="soup-cal-dow cols-7">${dowHeaderHTML(true)}</div>
    <div class="soup-cal cols-7">${buildExpirationCalHTML(monthKey)}</div>`;
}
function buildExpirationCalHTML(monthKey) {
  const [y, m] = monthKey.split("-").map(Number);
  const last = new Date(y, m, 0);
  let cells = "";
  let leadingPlaced = false;
  for (let d = 1; d <= last.getDate(); d++) {
    const date = new Date(y, m - 1, d);
    let dow = date.getDay();
    dow = dow === 0 ? 6 : dow - 1;
    if (!leadingPlaced) {
      for (let i = 0; i < dow; i++)
        cells += `<div class="soup-cell empty"></div>`;
      leadingPlaced = true;
    }
    const iso = isoDate(date);
    const dayItems = db.expirationItems.filter((i) => i.date === iso);
    const total = dayItems.length;
    const doneCount = dayItems.filter((i) => expirationIsCrossedOff(i)).length;
    const notDoneCount = total - doneCount;
    const flaggedCount = dayItems.filter((i) => i.flagged).length;
    cells += `<div class="soup-cell">
      <div class="d">${d}</div>
      ${
        total
          ? `<div class="exp-cal-count" onclick="openExpDayModal('${iso}')">${total}</div>`
          : ""
      }
      ${
        doneCount || notDoneCount || flaggedCount
          ? `<div class="exp-cal-subcounts">
        ${
          doneCount
            ? `<span class="exp-cal-done" onclick="event.stopPropagation();openExpDayModal('${iso}','done')">${doneCount}</span>`
            : ""
        }
        ${
          notDoneCount
            ? `<span class="exp-cal-notdone" onclick="event.stopPropagation();openExpDayModal('${iso}','notdone')">${notDoneCount}</span>`
            : ""
        }
        ${
          flaggedCount
            ? `<span class="exp-cal-flagged" onclick="event.stopPropagation();openExpDayModal('${iso}','flagged')">🚩${flaggedCount}</span>`
            : ""
        }
      </div>`
          : ""
      }
    </div>`;
  }
  return cells;
}
// Every item due on the tapped day, grouped by category (including
// Uncategorized and Markdown), optionally narrowed to just done/not-done/
// flagged items when clicked from one of the calendar's colored sub-counts.
function openExpDayModal(dateISO, filterMode) {
  let items = db.expirationItems.filter((i) => i.date === dateISO);
  let title = `Expiring ${dateISO}`;
  if (filterMode === "done") {
    items = items.filter((i) => expirationIsCrossedOff(i));
    title = `Checked Off — ${dateISO}`;
  } else if (filterMode === "notdone") {
    items = items.filter((i) => !expirationIsCrossedOff(i));
    title = `Not Checked Off — ${dateISO}`;
  } else if (filterMode === "flagged") {
    items = items.filter((i) => i.flagged);
    title = `Marked Down — ${dateISO}`;
  }
  const groups = {};
  items.forEach((i) => {
    const cat = db.categories.find((c) => c.id === i.categoryId);
    const key = cat ? cat.id : UNCATEGORIZED_ID;
    if (!groups[key])
      groups[key] = {
        label: cat
          ? `${cat.emoji} ${cat.name}`
          : `${UNCATEGORIZED_CAT.emoji} ${UNCATEGORIZED_CAT.name}`,
        items: [],
      };
    groups[key].items.push(i);
  });
  const keys = Object.keys(groups).sort((a, b) =>
    groups[a].label.localeCompare(groups[b].label)
  );
  openModal(`<h3>${title}</h3>
    <div class="search-panel-list" style="max-height:400px">
      ${
        keys.length
          ? keys
              .map(
                (k) => `
        <div style="padding:10px 4px 4px;font-weight:600;font-size:13px;color:var(--brown-light)">${
          groups[k].label
        }</div>
        ${groups[k].items
          .map(
            (i) =>
              `<div class="search-panel-row" style="display:block">${expItemRow(
                i,
                expirationOverdue(i),
                true
              )}</div>`
          )
          .join("")}
      `
              )
              .join("")
          : '<div class="search-panel-row">No items.</div>'
      }
    </div>`);
}

function categoryBoxHTML(cat) {
  const items = categoryItems(cat.id);
  const offset = catDayOffset[cat.id] || 0;
  const viewDate = isoDate(addDays(new Date(), offset));
  const viewLabel =
    offset === 0 ? "Today" : new Date(viewDate + "T00:00").toDateString();

  const sections = Expirations.sectionsForCategory(items, viewDate, todayISO());
  const overdueRows = sections.overdue;
  const dayItems = sections.day;
  let inner = "";
  if (overdueRows.length) {
    inner += `<div class="day-group"><div class="day-label" style="color:var(--red-flag)">PAST DUE</div>${overdueRows
      .map((i) => expItemRow(i, true, true))
      .join("")}</div>`;
  }

  inner += carouselNavHTML({
    prevLabel: "← Prev Day",
    nextLabel: "Next Day →",
    dateLabel: viewLabel,
    prevOnclick: `catDayOffset['${cat.id}']=(catDayOffset['${cat.id}']||0)-1;renderPortalBody()`,
    nextOnclick: `catDayOffset['${cat.id}']=(catDayOffset['${cat.id}']||0)+1;renderPortalBody()`,
    todayOnclick: `catDayOffset['${cat.id}']=0;renderPortalBody()`,
    showToday: offset !== 0,
  });
  inner += `<div class="day-group">${
    dayItems.length
      ? dayItems.map((i) => expItemRow(i, expirationOverdue(i))).join("")
      : '<p class="empty-note">Nothing expiring this day.</p>'
  }</div>`;

  return `<div class="category-box" data-cat="${cat.id}">
    <div class="category-head">
      <h3>${cat.emoji} ${cat.name}</h3>
      <span style="display:flex;align-items:center;gap:10px">
        <span class="exp-count">${items.length} tracked</span>
        <button class="search-icon-btn" title="Search this category" onclick="openCategorySearchModal('${cat.id}')"><svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><line x1="15.3" y1="15.3" x2="21" y2="21"/></svg></button>
      </span>
    </div>
    <div style="padding:4px 18px 14px">${inner}</div>
  </div>`;
}

// Focused search for one category — keyword and/or date, sorted newest-first.
// Replaces the old inline "Show more (full list)" toggle with a lighter popup.
function openCategorySearchModal(catId, term) {
  if (term !== undefined) catSearchTerm[catId] = term;
  const cat =
    catId === UNCATEGORIZED_ID
      ? UNCATEGORIZED_CAT
      : catId === MARKDOWN_ID
      ? MARKDOWN_CAT
      : db.categories.find((c) => c.id === catId);
  const t = (catSearchTerm[catId] || "").toLowerCase();
  const dateVal = catDateFilter[catId] || "";
  const items = categoryItems(catId);
  const hasFilter = !!(t || dateVal);
  const filtered = hasFilter
    ? items
        .filter((i) => {
          const textOk =
            !t ||
            (i.brand + " " + i.description + " " + i.upc)
              .toLowerCase()
              .includes(t);
          const dateOk = !dateVal || i.date === dateVal;
          return textOk && dateOk;
        })
        .sort((a, b) => b.date.localeCompare(a.date))
    : [];
  openModal(`<h3>Search ${cat ? cat.emoji + " " + cat.name : "Category"}</h3>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
      <input type="text" id="cat-modal-search" style="flex:1;min-width:160px;margin:0;padding:9px 11px;border:1px solid var(--line);border-radius:8px;background:var(--cream)"
        placeholder="Search this category…" value="${escHtmlAttr(
          catSearchTerm[catId] || ""
        )}"
        oninput="const pos=this.selectionStart; openCategorySearchModal('${catId}', this.value); reFocusInput('cat-modal-search', pos);">
      <span style="display:flex;align-items:center;gap:5px">${DATE_FILTER_LABEL}<input type="date" id="cat-modal-date" style="margin:0;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--cream)"
        value="${dateVal}" onchange="catDateFilter['${catId}']=this.value; openCategorySearchModal('${catId}');"></span>
    </div>
    <div class="search-panel-list" style="max-height:360px">
      ${
        hasFilter
          ? filtered.length
            ? filtered
                .map(
                  (i) =>
                    `<div class="search-panel-row" style="display:block">${expItemRow(
                      i,
                      expirationOverdue(i),
                      true
                    )}</div>`
                )
                .join("")
            : '<div class="search-panel-row">No matches.</div>'
          : '<div class="search-panel-row">Type a keyword or pick a date to search.</div>'
      }
    </div>`);
  setTimeout(() => {
    const el = document.getElementById("cat-modal-search");
    if (el) {
      el.focus();
      el.selectionStart = el.selectionEnd = el.value.length;
    }
  }, 0);
}

// Master, or an employee whose role contains "management" — the same check
// as Turkeys and the online deli. Floor and Kitchen are general employees.
function canManageExpirations() {
  if (!session) return false;
  if (session.isMaster) return true;
  const emp = db.employees.find((e) => e.id === session.employeeId);
  return !!(emp && typeof emp.role === "string" && /management/i.test(emp.role));
}
// Existing items are marked done. crossedOff is the same mark, written
// alongside done so a document that only has one of them still shows the
// strikethrough everyone already sees.
function expirationIsCrossedOff(item) {
  return Expirations.isCrossedOff(item);
}
function expirationOverdue(item) {
  return !!(item && item.date < todayISO() && !expirationIsCrossedOff(item));
}
function expItemRow(item, overdue, showDate) {
  const crossed = expirationIsCrossedOff(item);
  const classes = ["exp-item"];
  if (crossed) classes.push("done");
  if (overdue && !crossed) classes.push("overdue");
  const flagSvg = `<svg class="flag-icon ${
    item.flagged ? "flag-on" : "flag-off"
  }" viewBox="0 0 24 24"><path d="M6 3v18h2v-7h9l-1.5-3.5L17 7H8V3z"/></svg>`;
  const dateLabel = showDate
    ? `<span class="exp-date-label">${item.date}</span>`
    : "";
  return `<div class="${classes.join(" ")}">
    <button class="link-chain" title="Search image" onclick="searchImage('${
      item.upc
    }','${escAttr(item.brand)}','${escAttr(item.description)}')">🔗</button>
    <span class="exp-text" title="${
      crossed ? "Put back on the list" : "Cross off"
    }" onclick="toggleDone('${item.id}')">${dateLabel}${expItemLabel(item)}</span>
    <button class="icon-edit-btn" title="Edit item" onclick="event.stopPropagation();openEditExpItem('${item.id}')">✎</button>
    <button class="flag-btn" title="Markdown flag" onclick="toggleFlag('${item.id}')">${flagSvg}</button>
  </div>`;
}

function openEditExpItem(id) {
  const i = db.expirationItems.find((x) => x.id === id);
  aisleDraft = (i.aisles || []).slice();
  const hasMatch = db.categories.some((c) => c.id === i.categoryId);
  const catOptions =
    (hasMatch
      ? ""
      : '<option value="" selected disabled>— choose a category —</option>') +
    db.categories
      .map(
        (c) =>
          `<option value="${c.id}" ${c.id === i.categoryId ? "selected" : ""}>${
            c.emoji
          } ${c.name}</option>`
      )
      .join("");
  openModal(`<h3>Edit Item</h3>
    <div class="field"><label>Brand</label><input type="text" id="eex-brand" value="${escHtmlAttr(
      i.brand
    )}"></div>
    <div class="field"><label>Description</label><input type="text" id="eex-desc" value="${escHtmlAttr(
      i.description
    )}"></div>
    <div class="field"><label>UPC</label><input type="text" id="eex-upc" value="${escHtmlAttr(
      i.upc
    )}"></div>
    <div class="field"><label>Category</label><select id="eex-cat">${catOptions}</select></div>
    <div class="field"><label>Expiration date</label><input type="date" id="eex-date" value="${
      i.date
    }"></div>
    <div class="field"><label>Count on hand</label><input type="number" id="eex-count" min="1" value="${
      i.count
    }"></div>
    ${aislesFieldHTML("eex")}
    <p style="font-size:11.5px;color:var(--ink-soft)">Logged ${
      i.loggedDate || "—"
    }${session.isMaster ? ` · Added by ${i.addedBy || "—"}` : ""}</p>
    <div class="modal-actions" style="justify-content:${
      canManageExpirations() ? "space-between" : "flex-end"
    }">
      ${
        canManageExpirations()
          ? `<button class="btn danger" onclick="deleteExpItem('${id}')">Delete</button>`
          : ""
      }
      <button class="btn" onclick="saveEditExpItem('${id}')">Save</button>
    </div>`);
  renderAisleChips("eex");
}
function saveExpItemDoc(item) {
  const { id, ...rest } = item;
  fsdb
    .collection("expirationItems")
    .doc(id)
    .set(rest)
    .catch((err) => console.error("Save expiration item failed:", err));
}
function deleteExpItemDoc(id) {
  fsdb
    .collection("expirationItems")
    .doc(id)
    .delete()
    .catch((err) => console.error("Delete expiration item failed:", err));
}
function saveEditExpItem(id) {
  const i = db.expirationItems.find((x) => x.id === id);
  i.brand = document.getElementById("eex-brand").value.trim() || i.brand;
  i.description =
    document.getElementById("eex-desc").value.trim() || i.description;
  i.upc = document.getElementById("eex-upc").value.trim() || i.upc;
  i.categoryId = document.getElementById("eex-cat").value || i.categoryId;
  i.date = document.getElementById("eex-date").value || i.date;
  const count = parseInt(document.getElementById("eex-count").value, 10);
  if (count > 0) i.count = count;
  i.aisles = aisleDraft.slice();
  saveExpItemDoc(i);
  closeModal();
  renderPortalBody();
}
function deleteExpItem(id) {
  if (!canManageExpirations()) return;
  if (!id) return;
  if (!confirm("Delete this expiration entry? This cannot be undone.")) return;
  const removed = db.expirationItems.find((x) => x && x.id === id);
  if (!removed) return;
  db.expirationItems = Expirations.removeOne(db.expirationItems, removed.id);
  deleteExpItemDoc(removed.id);
  closeModal();
  renderPortalBody();
}

function expirationActorName() {
  if (!session) return "";
  return session.isMaster ? "Master" : session.name || "";
}
function toggleDone(id) {
  const i = db.expirationItems.find((x) => x.id === id);
  if (!i) return;
  const wasDone = expirationIsCrossedOff(i);
  const nowDone = !wasDone;
  i.done = nowDone;
  i.crossedOff = nowDone;
  i.crossedOffBy = nowDone ? expirationActorName() : "";
  i.crossedOffAt = nowDone ? new Date().toISOString() : "";
  if (!wasDone && nowDone) recordEmployeeStat("checked");
  fsdb
    .collection("expirationItems")
    .doc(i.id)
    .update({
      done: i.done,
      crossedOff: i.crossedOff,
      crossedOffBy: i.crossedOffBy,
      crossedOffAt: i.crossedOffAt,
    })
    .catch((err) => console.error("Update expiration cross-off failed:", err));
  renderPortalBody();
}
function escAttr(s) {
  return (s || "").replace(/'/g, "\\'");
}
// Short notes display as plain text under the shift time; longer ones would
// wrap and break the compact cell layout, so those show a small icon
// instead that opens the full note on tap.
const SCHED_NOTE_INLINE_MAX = 18;
function scheduleNoteHTML(notes) {
  if (!notes) return "";
  if (notes.length <= SCHED_NOTE_INLINE_MAX)
    return `<div class="sched-note-inline">${notes}</div>`;
  return `<button class="sched-note-btn" title="View note" onclick="event.stopPropagation();viewShiftNote('${escAttr(
    notes
  )}')"><svg viewBox="0 0 24 24"><path d="M6 3h9l5 5v13a1 1 0 01-1 1H6a1 1 0 01-1-1V4a1 1 0 011-1z"/><path d="M14 3v5h5" fill="none" stroke-width="1.3"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="8" y1="15.5" x2="16" y2="15.5"/></svg></button>`;
}
function viewShiftNote(note) {
  openModal(
    `<h3>Shift Note</h3><p style="white-space:pre-wrap">${note}</p><div class="modal-actions"><button class="btn" onclick="closeModal()">Close</button></div>`
  );
}
function searchImage(upc, brand, desc) {
  const q = encodeURIComponent(`${upc} ${brand} ${desc}`);
  window.open(`https://www.google.com/search?tbm=isch&q=${q}`, "_blank");
}
function toggleFlag(id) {
  const item = db.expirationItems.find((x) => x.id === id);
  if (!item.flagged) {
    openModal(`<h3>Mark down: ${item.description}</h3><p>How much longer should this item run?</p>
      <div class="modal-actions">
        <button class="btn" onclick="applyMarkdown('${id}',14)">+14 Days</button>
        <button class="btn" onclick="applyMarkdown('${id}',30)">+30 Days</button>
      </div>
      <div class="field" style="margin-top:14px">
        <label>Or enter a custom number of days</label>
        <div style="display:flex;gap:8px">
          <input type="number" id="custom-md-days" min="1" placeholder="e.g. 21" style="flex:1">
          <button class="btn outline" onclick="applyCustomMarkdown('${id}')">+Custom</button>
        </div>
      </div>`);
  } else {
    item.flagged = false;
    saveExpItemDoc(item);
    renderPortalBody();
  }
}
function applyCustomMarkdown(id) {
  const val = parseInt(document.getElementById("custom-md-days").value, 10);
  if (!val || val < 1) return;
  applyMarkdown(id, val);
}
function applyMarkdown(id, days) {
  const item = db.expirationItems.find((x) => x.id === id);
  const base = new Date(item.date + "T00:00");
  item.date = isoDate(addDays(base, days));
  item.flagged = true;
  saveExpItemDoc(item);
  closeModal();
  renderPortalBody();
}

/* --- Add item flow (barcode scan via ZXing — works in Safari/iOS, unlike BarcodeDetector) --- */
function addItemFlow() {
  aisleDraft = [];
  const catOptions = db.categories
    .map((c) => `<option value="${c.id}">${c.emoji} ${c.name}</option>`)
    .join("");
  openModal(`
    <h3>Add Item</h3>
    <div id="scan-area">
      <button class="btn" id="start-scan-btn" onclick="startScan()">📷 Scan UPC</button>
      <p style="font-size:12.5px;color:var(--ink-soft);margin-top:8px">Uses your device camera. Works in Safari/iOS. Otherwise, enter details manually below.</p>
    </div>
    <form id="add-item-form" onsubmit="submitAddItem(event)">
      <div class="field"><label>UPC</label><input type="text" id="ai-upc" required></div>
      <div class="field"><label>Brand</label><input type="text" id="ai-brand" required></div>
      <div class="field"><label>Description</label><input type="text" id="ai-desc" required></div>
      <div class="field"><label>Count on hand</label><input type="number" id="ai-count" min="1" value="1" required></div>
      <div class="field"><label>Expiration date</label><input type="date" id="ai-date" required></div>
      <div class="field"><label>Category</label><select id="ai-cat">${catOptions}</select></div>
      ${aislesFieldHTML("ai")}
      <div class="modal-actions"><button type="submit" class="btn">Add Item</button></div>
    </form>`);
  document.getElementById("ai-upc").addEventListener("change", lookupUpc);
  renderAisleChips("ai");
}

function lookupUpc() {
  const upc = document.getElementById("ai-upc").value.trim();
  if (!upc) return;
  if (db.localUpcDb[upc]) {
    document.getElementById("ai-brand").value = db.localUpcDb[upc].brand;
    document.getElementById("ai-desc").value = db.localUpcDb[upc].description;
    return;
  }
  fetch(`https://world.openfoodfacts.org/api/v2/product/${upc}.json`)
    .then((r) => r.json())
    .then((data) => {
      if (data && data.product) {
        document.getElementById("ai-brand").value = data.product.brands || "";
        document.getElementById("ai-desc").value =
          data.product.product_name || "";
      }
    })
    .catch(() => {
      /* fall back silently to manual entry */
    });
}

function startScan() {
  const area = document.getElementById("scan-area");
  if (typeof ZXing === "undefined") {
    alert("Barcode scanner didn't load. Enter the UPC manually below.");
    return;
  }
  area.innerHTML = `<video id="scan-video" style="width:100%;border-radius:8px;background:#000" muted playsinline autoplay></video>
    <p style="font-size:12px;color:var(--ink-soft);margin-top:6px">Point the camera at a barcode…</p>`;
  const codeReader = new ZXing.BrowserMultiFormatReader();
  activeScanReader = codeReader;
  codeReader
    .decodeFromConstraints(
      { video: { facingMode: "environment" } },
      "scan-video",
      (result, err) => {
        if (result) {
          const text = result.getText();
          stopScan();
          document.getElementById("ai-upc").value = text;
          lookupUpc();
          area.innerHTML = `<p style="color:var(--green-deep)">✓ UPC captured: ${text}</p>`;
        }
      }
    )
    .catch(() => {
      alert("Camera access was denied or unavailable. Enter the UPC manually.");
    });
}
function stopScan() {
  if (activeScanReader) {
    try {
      activeScanReader.reset();
    } catch (e) {}
    activeScanReader = null;
  }
}

function submitAddItem(e) {
  e.preventDefault();
  const upc = document.getElementById("ai-upc").value.trim();
  const brand = document.getElementById("ai-brand").value.trim();
  const desc = document.getElementById("ai-desc").value.trim();
  const count = parseInt(document.getElementById("ai-count").value, 10);
  const date = document.getElementById("ai-date").value;
  const categoryId = document.getElementById("ai-cat").value;

  db.localUpcDb[upc] = { brand, description: desc }; // save for next time
  if (upc)
    fsdb
      .collection("localUpcDb")
      .doc(upc)
      .set({ brand, description: desc })
      .catch((err) => console.error("Save UPC cache failed:", err));

  const dup = db.expirationItems.find((i) => i.upc === upc && i.date === date);
  if (dup) {
    closeModal();
    setTimeout(() => {
      openModal(`<h3>Possible duplicate</h3><p>${brand} — ${desc} already has an entry expiring ${date}. Add it anyway?</p>
        <div class="modal-actions"><button class="btn outline" onclick="closeModal()">Cancel</button>
        <button class="btn" onclick="finishAddItem('${upc}','${escAttr(
        brand
      )}','${escAttr(
        desc
      )}',${count},'${date}','${categoryId}')">Add Anyway</button></div>`);
    }, 50);
    return;
  }
  finishAddItem(upc, brand, desc, count, date, categoryId);
}
function finishAddItem(upc, brand, desc, count, date, categoryId) {
  const item = {
    id: newId("x"),
    categoryId,
    upc,
    brand,
    description: desc,
    count,
    date,
    done: false,
    crossedOff: false,
    crossedOffBy: "",
    crossedOffAt: "",
    flagged: false,
    aisles: aisleDraft.slice(),
    loggedDate: todayISO(),
    addedBy: session.isMaster ? "Master" : session.name,
  };
  db.expirationItems.push(item);
  saveExpItemDoc(item);
  recordEmployeeStat("added");
  closeModal();
  openModal(
    `<h3>✓ Added</h3><p>${brand} — ${desc} was added to expirations.</p><div class="modal-actions"><button class="btn" onclick="closeModal();renderPortalBody();">Done</button></div>`
  );
}

/* ============================================================
   UPC BARCODE SCANNER (Expirations search) — reuses the same ZXing setup
   and activeScanReader/stopScan() pattern already used by the Add Item
   flow (ZXing is loaded once, synchronously, in index.html).
   ============================================================ */
function openBarcodeScanner() {
  openModal(`<h3>Scan Barcode</h3>
    <div id="scanner-status" style="font-size:12.5px;color:var(--ink-soft);margin-bottom:8px">Starting camera…</div>
    <video id="scanner-video" style="width:100%;border-radius:10px;background:#000" autoplay playsinline muted></video>
    <div class="modal-actions"><button class="btn outline" onclick="closeModal()">Cancel</button></div>`);
  if (typeof ZXing === "undefined") {
    document.getElementById("scanner-status").textContent =
      "Couldn't load the barcode scanner. Please type the UPC manually.";
    return;
  }
  document.getElementById("scanner-status").textContent =
    "Point the camera at a barcode…";
  const codeReader = new ZXing.BrowserMultiFormatReader();
  activeScanReader = codeReader;
  codeReader
    .decodeFromConstraints(
      { video: { facingMode: "environment" } },
      "scanner-video",
      (result, err) => {
        if (result) {
          const code = result.getText();
          stopScan();
          closeModal();
          document.getElementById("portal-search").value = code;
          portalSearch();
        }
        // fires repeatedly with a "not found" error on every frame with no
        // barcode in view — that's normal, only a real result should do anything
      }
    )
    .catch(() => {
      const el = document.getElementById("scanner-status");
      if (el)
        el.textContent =
          "Couldn't access the camera — check that camera permission is allowed for this site, or type the UPC manually.";
    });
}

function portalSearch() {
  const term = document
    .getElementById("portal-search")
    .value.trim()
    .toLowerCase();
  const dateVal = document.getElementById("portal-search-date").value;
  if (!term && !dateVal) {
    renderPortalBody();
    return;
  }
  const matches = db.expirationItems
    .filter((i) => {
      const cat = db.categories.find((c) => c.id === i.categoryId);
      const catName = cat ? cat.name.toLowerCase() : "";
      const textOk =
        !term ||
        i.brand.toLowerCase().includes(term) ||
        i.description.toLowerCase().includes(term) ||
        i.upc.includes(term) ||
        catName.includes(term);
      const dateOk = !dateVal || i.date === dateVal;
      return textOk && dateOk;
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  activeTab = "Expirations";
  expSubView = "items";
  renderPortalTabs();
  updatePortalStickyState();
  const label =
    term && dateVal
      ? `"${term}" on ${dateVal}`
      : term
      ? `"${term}"`
      : `expiring ${dateVal}`;
  const el = document.getElementById("portal-body");
  el.innerHTML =
    `<h2 class="section-title">Search results for ${label}</h2>` +
    (matches.length
      ? matches
          .map(
            (i) =>
              `<div class="card">${expItemRow(
                i,
                expirationOverdue(i),
                true
              )}</div>`
          )
          .join("")
      : '<p class="empty-note">No matches.</p>');
}

/* ============================================================
   CATEGORIES (master only — nested inside Expirations tab)
   ============================================================ */
function categoriesHTML() {
  const list = combinedCategoryList();
  return `<h2 class="section-title">Categories <button class="btn" onclick="addCategoryFlow()">+ Add Category</button></h2>
    <p style="font-size:12.5px;color:var(--ink-soft);margin-bottom:10px">Use ↑ / ↓ to set the order categories appear in on the Expirations tab. Uncategorized and Markdown can be reordered too, but not renamed or deleted — they're built-in.</p>
    ${list
      .map(
        (
          c,
          i
        ) => `<div class="card" style="display:flex;justify-content:space-between;align-items:center">
      <span style="font-size:18px">${c.emoji} ${c.name}</span>
      <span>
        <button class="btn small outline" onclick="moveCategoryOrSpecial('${
          c.id
        }',-1)" ${i === 0 ? "disabled" : ""}>↑</button>
        <button class="btn small outline" onclick="moveCategoryOrSpecial('${
          c.id
        }',1)" ${i === list.length - 1 ? "disabled" : ""}>↓</button>
        ${
          c.special
            ? ""
            : `<button class="btn small outline" onclick="editCategory('${c.id}')">Rename</button> <button class="btn small danger" onclick="deleteCategory('${c.id}')">Delete</button>`
        }
      </span>
    </div>`
      )
      .join("")}`;
}
// Swaps this category's `order` value with the adjacent one, same pattern
// as reordering employees.
// Shared reorder logic for any list that supports ↑/↓ (categories, deli
// boxes, employees). Reassigns a clean, sequential order (0,1,2...) to
// EVERY item in the list on every move — not just the two being swapped —
// so there's never a leftover unset order value that can collide with
// something else and produce inconsistent results later.
function reorderList(arr, id, direction, collectionName) {
  const idx = arr.findIndex((x) => x.id === id);
  const swapIdx = idx + direction;
  if (idx < 0 || swapIdx < 0 || swapIdx >= arr.length) return false;
  const tmp = arr[idx];
  arr[idx] = arr[swapIdx];
  arr[swapIdx] = tmp;
  const batch = fsdb.batch();
  arr.forEach((item, i) => {
    item.order = i;
    batch.set(
      fsdb.collection(collectionName).doc(item.id),
      { order: i },
      { merge: true }
    );
  });
  batch
    .commit()
    .catch((err) =>
      console.error(`Update ${collectionName} order failed:`, err)
    );
  return true;
}
function addCategoryFlow() {
  openModal(`<h3>Add Category</h3>
    <div class="field"><label>Emoji</label><input type="text" id="cat-emoji" maxlength="4" placeholder="🥫"></div>
    <div class="field"><label>Name</label><input type="text" id="cat-name" placeholder="Aisle 5 — Snacks"></div>
    <div class="modal-actions"><button class="btn" onclick="saveCategory()">Save</button></div>`);
}
function saveCategory() {
  const emoji = document.getElementById("cat-emoji").value.trim() || "📦";
  const name = document.getElementById("cat-name").value.trim();
  if (!name) return;
  const id = newId("c");
  const order =
    db.categories.reduce(
      (max, c) => Math.max(max, c.order != null ? c.order : 0),
      0
    ) + 1;
  db.categories.push({ id, emoji, name, order });
  fsdb
    .collection("categories")
    .doc(id)
    .set({ emoji, name, order })
    .catch((err) => console.error("Save category failed:", err));
  closeModal();
  renderPortalBody();
}
function editCategory(id) {
  const c = db.categories.find((x) => x.id === id);
  openModal(`<h3>Edit Category</h3>
    <div class="field"><label>Emoji</label><input type="text" id="cat-emoji" maxlength="4" value="${c.emoji}"></div>
    <div class="field"><label>Name</label><input type="text" id="cat-name" value="${c.name}"></div>
    <div class="modal-actions"><button class="btn" onclick="updateCategory('${id}')">Save</button></div>`);
}
function updateCategory(id) {
  const c = db.categories.find((x) => x.id === id);
  c.emoji = document.getElementById("cat-emoji").value.trim() || c.emoji;
  c.name = document.getElementById("cat-name").value.trim() || c.name;
  fsdb
    .collection("categories")
    .doc(id)
    .update({ emoji: c.emoji, name: c.name })
    .catch((err) => console.error("Update category failed:", err));
  closeModal();
  renderPortalBody();
}
function deleteCategory(id) {
  if (!confirm("Delete this category and unassign its items?")) return;
  db.categories = db.categories.filter((c) => c.id !== id);
  fsdb
    .collection("categories")
    .doc(id)
    .delete()
    .catch((err) => console.error("Delete category failed:", err));
  renderPortalBody();
}

/* ============================================================
   DELI MENU ADMIN (master only)
   ============================================================ */
function deliMenuAdminHTML() {
  const monday = addDays(
    startOfWeekMonday(new Date()),
    deliAdminWeekOffset * 7
  );
  const weekKey = weekKeyOf(monday);
  weeklyMenu(weekKey); // ensure it exists

  const boxes = db.deliBoxes;
  const mid = Math.ceil(boxes.length / 2) || 1;
  const colA = boxes.slice(0, mid),
    colB = boxes.slice(mid);

  return `<h2 class="section-title">Deli Menu <button class="btn small" onclick="addDeliBoxFlow()">+ Add Box</button> <button class="btn small outline" onclick="copyLastWeekDeliMenu()">Copy Last Week's Menu</button></h2>
    ${carouselNavHTML({
      prevLabel: "← Prev",
      nextLabel: "Next →",
      dateLabel: fmtWeekRange(monday),
      prevOnclick: "deliAdminWeekOffset--;renderPortalBody()",
      nextOnclick: "deliAdminWeekOffset++;renderPortalBody()",
      todayOnclick: "deliAdminWeekOffset=0;renderPortalBody()",
      showToday: deliAdminWeekOffset !== 0,
    })}
    <p style="font-size:12.5px;color:var(--ink-soft);margin:10px 0">Adding or removing an item from a week's menu automatically carries that change forward into every future week you've already generated. Past weeks are never changed. Use ↑ / ↓ on an item to change the order customers see — that order is saved the same way.</p>
    <div class="deli-grid">
      <div class="deli-col">${colA
        .map((b) => editorBox(weekKey, b.id))
        .join("")}</div>
      <div class="deli-col">${colB
        .map((b) => editorBox(weekKey, b.id))
        .join("")}</div>
    </div>`;
}

function editorBox(weekKey, boxId) {
  const boxDef = db.deliBoxes.find((b) => b.id === boxId);
  const list = db.deliItemLists[boxId] || [];
  const data = weeklyMenu(weekKey)[boxId];
  if (!boxDef || !data) return "";
  const idx = db.deliBoxes.findIndex((b) => b.id === boxId);
  const indiv = !!boxDef.individualPricing;
  const orderedIds = orderedDeliMenuIds(data);
  const menuRows = orderedIds
    .map((id) => ({ id, item: list.find((l) => l.id === id) }))
    .filter((row) => row.item);
  return `<div class="card ${boxDef.active ? "" : "box-inactive"}">
      <h4>${boxDef.title}${boxDef.active ? "" : " (inactive)"} ${
    indiv
      ? ""
      : `<span class="price">$<input type="text" style="width:60px" value="${data.price}" onchange="updatePrice('${weekKey}','${boxId}',this.value)"></span>`
  }</h4>
      <label style="display:flex;align-items:center;gap:6px;font-size:12.5px;color:var(--ink-soft);margin-bottom:8px">
        <input type="checkbox" ${
          indiv ? "checked" : ""
        } onchange="toggleIndividualPricing('${boxId}',this.checked)"> Price items individually (instead of one price for the whole box)
      </label>
      <label style="display:flex;align-items:center;gap:6px;font-size:12.5px;color:var(--ink-soft);margin-bottom:8px">
        <input type="checkbox" ${
          boxDef.followsPaniniRules ? "checked" : ""
        } onchange="togglePaniniRules('${boxId}',this.checked)"> Follows Custom Panini prep rules (11am-2pm Mon-Fri only, never Saturday)
      </label>
      ${menuRows
        .map((row, i) => {
          const id = row.id;
          const item = row.item;
          const priceInput = indiv
            ? `<span class="price">$<input type="text" style="width:50px" value="${
                item.price || ""
              }" onchange="updateDeliItemPrice('${boxId}','${id}',this.value)"></span>`
            : "";
          const soldOutTag = item.soldOut
            ? ' <span style="color:var(--red-flag);font-size:11px;font-weight:700">SOLD OUT</span>'
            : "";
          return `<div class="deli-item"><div class="deli-item-name" style="flex-wrap:wrap">${
            item.name
          }${soldOutTag} ${diettags(
            item
          )} ${priceInput} <button class="btn small outline" style="margin-left:auto" title="Move up" onclick="moveDeliMenuItem('${weekKey}','${boxId}','${id}',-1)" ${
            i === 0 ? "disabled" : ""
          }>↑</button> <button class="btn small outline" title="Move down" onclick="moveDeliMenuItem('${weekKey}','${boxId}','${id}',1)" ${
            i === menuRows.length - 1 ? "disabled" : ""
          }>↓</button> <button class="btn small ${
            item.soldOut ? "" : "outline"
          }" onclick="toggleDeliItemSoldOutInline('${boxId}','${id}')">${
            item.soldOut ? "Mark Available" : "Mark Sold Out"
          }</button> <button class="btn small danger" onclick="removeMenuItem('${weekKey}','${boxId}','${id}')">Delete</button></div><div class="deli-item-desc">${
            item.desc
          }</div></div>`;
        })
        .join("")}
      <div style="margin-top:8px">
        <button class="btn small" onclick="openDeliItemPicker('${weekKey}','${boxId}')">+ Add Item (search)</button>
        <button class="btn small outline" onclick="manageDeliItemsFlow('${boxId}')">Manage Items</button>
      </div>
      <div class="field" style="margin-top:10px"><label>Notes shown to customers</label><textarea onchange="updateNotes('${weekKey}','${boxId}',this.value)">${
    data.notes
  }</textarea></div>
      <div class="box-admin-row" style="margin-top:10px;border-top:1px dashed var(--line);padding-top:10px">
        <button class="btn small outline" onclick="moveDeliBox('${boxId}',-1)" ${
    idx === 0 ? "disabled" : ""
  }>↑</button>
        <button class="btn small outline" onclick="moveDeliBox('${boxId}',1)" ${
    idx === db.deliBoxes.length - 1 ? "disabled" : ""
  }>↓</button>
        <button class="btn small outline" onclick="renameDeliBox('${boxId}')">Rename</button>
        <button class="btn small outline" onclick="toggleDeliBoxActive('${boxId}')">${
    boxDef.active ? "Deactivate" : "Reactivate"
  }</button>
        <button class="btn small danger" onclick="deleteDeliBox('${boxId}')">Delete Box</button>
      </div>
    </div>`;
}
function toggleIndividualPricing(boxId, val) {
  const b = db.deliBoxes.find((x) => x.id === boxId);
  b.individualPricing = val;
  fsdb
    .collection("deliBoxes")
    .doc(boxId)
    .update({ individualPricing: val })
    .catch((err) => console.error("Update box pricing mode failed:", err));
  renderPortalBody();
}
function togglePaniniRules(boxId, val) {
  const b = db.deliBoxes.find((x) => x.id === boxId);
  b.followsPaniniRules = val;
  fsdb
    .collection("deliBoxes")
    .doc(boxId)
    .update({ followsPaniniRules: val })
    .catch((err) => console.error("Update box panini rules failed:", err));
  renderPortalBody();
}
function updateDeliItemPrice(boxId, itemId, val) {
  const item = (db.deliItemLists[boxId] || []).find((i) => i.id === itemId);
  if (!item) return;
  item.price = val;
  fsdb
    .collection("deliItems")
    .doc(itemId)
    .update({ price: val })
    .catch((err) => console.error("Update item price failed:", err));
}
// Swaps this box's `order` value with the adjacent one, same pattern as
// reordering employees/categories.
function moveDeliBox(id, direction) {
  if (reorderList(db.deliBoxes, id, direction, "deliBoxes")) renderPortalBody();
}
// Same ↑ / ↓ step as boxes, categories, and the custom bar. The week's
// item list is rewritten to the new order and itemOrder is saved on that
// week's menu document, which master can already write.
function moveDeliMenuItem(weekKey, boxId, itemId, direction) {
  const data = weeklyMenu(weekKey)[boxId];
  if (!data || typeof MenuOrder === "undefined") return;
  const list = db.deliItemLists[boxId] || [];
  const known = {};
  list.forEach((item) => {
    known[item.id] = true;
  });
  const ordered = orderedDeliMenuIds(data);
  const visible = ordered.filter((id) => known[id]);
  const dangling = ordered.filter((id) => !known[id]);
  const nextVisible = MenuOrder.moveMenuItem(visible, itemId, direction);
  if (!nextVisible) return;
  const next = nextVisible.concat(dangling);
  data.items = next;
  data.itemOrder = MenuOrder.savedOrderMap(next);
  saveDeliWeeklyMenuDoc(weekKey, boxId);
  cascadeDeliChangeForward(weekKey, boxId);
  renderPortalBody();
}
function updatePrice(weekKey, boxId, val) {
  weeklyMenu(weekKey)[boxId].price = val;
  saveDeliWeeklyMenuDoc(weekKey, boxId);
  cascadeDeliChangeForward(weekKey, boxId);
}
function updateNotes(weekKey, boxId, val) {
  weeklyMenu(weekKey)[boxId].notes = val;
  saveDeliWeeklyMenuDoc(weekKey, boxId);
}

function openDeliItemPicker(weekKey, boxId) {
  renderDeliPickerModal(weekKey, boxId, "");
}
function renderDeliPickerModal(weekKey, boxId, term) {
  const list = db.deliItemLists[boxId] || [];
  const data = weeklyMenu(weekKey)[boxId];
  const t = term.toLowerCase();
  const options = list.filter(
    (i) =>
      !data.items.includes(i.id) && (!t || i.name.toLowerCase().includes(t))
  );
  openModal(`<h3>Add item to ${
    db.deliBoxes.find((b) => b.id === boxId).title
  }</h3>
    <div class="field"><input type="text" id="deli-pick-search" placeholder="Search items…" value="${escAttr(
      term
    )}" oninput="renderDeliPickerModal('${weekKey}','${boxId}', this.value)"></div>
    <div class="search-panel-list">${
      options.length
        ? options
            .map(
              (i) =>
                `<div class="search-panel-row" onclick="pickDeliItem('${weekKey}','${boxId}','${
                  i.id
                }')"><span>${i.name}</span>${diettags(i)}</div>`
            )
            .join("")
        : '<div class="search-panel-row">No matches.</div>'
    }</div>
    <div class="modal-actions"><button class="btn outline" onclick="newListItemFlow('${boxId}','${weekKey}')">+ New Item</button></div>`);
  setTimeout(() => {
    const el = document.getElementById("deli-pick-search");
    if (el) {
      el.focus();
      el.selectionStart = el.selectionEnd = el.value.length;
    }
  }, 0);
}
function pickDeliItem(weekKey, boxId, itemId) {
  const data = weeklyMenu(weekKey)[boxId];
  if (!data.items.includes(itemId)) data.items.push(itemId);
  saveDeliWeeklyMenuDoc(weekKey, boxId);
  cascadeDeliChangeForward(weekKey, boxId);
  closeModal();
  renderPortalBody();
}
function removeMenuItem(weekKey, boxId, id) {
  const data = weeklyMenu(weekKey)[boxId];
  data.items = data.items.filter((x) => x !== id);
  saveDeliWeeklyMenuDoc(weekKey, boxId);
  cascadeDeliChangeForward(weekKey, boxId);
  renderPortalBody();
}
function newListItemFlow(boxId, weekKey) {
  openModal(`<h3>New item</h3>
    <div class="field"><label>Name</label><input type="text" id="ni-name"></div>
    <div class="field"><label>Description</label><textarea id="ni-desc"></textarea></div>
    <div class="toggle-row">
      <label><input type="checkbox" id="ni-df"> Dairy Free</label>
      <label><input type="checkbox" id="ni-gf"> Gluten Free</label>
      <label><input type="checkbox" id="ni-v"> Vegetarian</label>
    </div>
    <div class="modal-actions"><button class="btn" onclick="saveNewListItem('${boxId}','${
    weekKey || ""
  }')">Save</button></div>`);
}
function saveNewListItem(boxId, weekKey) {
  const name = document.getElementById("ni-name").value.trim();
  if (!name) return;
  const id = newId("i");
  const item = {
    name,
    desc: document.getElementById("ni-desc").value.trim(),
    df: document.getElementById("ni-df").checked,
    gf: document.getElementById("ni-gf").checked,
    v: document.getElementById("ni-v").checked,
    img: "",
  };
  if (!db.deliItemLists[boxId]) db.deliItemLists[boxId] = [];
  db.deliItemLists[boxId].push({ id, ...item });
  fsdb
    .collection("deliItems")
    .doc(id)
    .set({ ...item, boxId })
    .catch((err) => console.error("Save deli item failed:", err));
  if (weekKey) {
    const data = weeklyMenu(weekKey)[boxId];
    data.items.push(id);
    saveDeliWeeklyMenuDoc(weekKey, boxId);
    cascadeDeliChangeForward(weekKey, boxId);
  }
  closeModal();
  renderPortalBody();
}

// Manage the master item list for a box directly — edit or permanently
// delete items, independent of any single week's menu.
function manageDeliItemsFlow(boxId) {
  const list = db.deliItemLists[boxId] || [];
  const boxTitle = (db.deliBoxes.find((b) => b.id === boxId) || {}).title || "";
  openModal(`<h3>Manage ${boxTitle} Items</h3>
    <div class="search-panel-list" style="max-height:320px">
      ${
        list.length
          ? list
              .map(
                (
                  item
                ) => `<div class="search-panel-row" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
        <span>${item.name} ${diettags(item)}${
                  item.soldOut
                    ? ' <span style="color:var(--red-flag);font-size:11px;font-weight:700">SOLD OUT</span>'
                    : ""
                }</span>
        <span><button class="btn small ${
          item.soldOut ? "" : "outline"
        }" onclick="toggleDeliItemSoldOut('${boxId}','${item.id}')">${
                  item.soldOut ? "Mark Available" : "Mark Sold Out"
                }</button> <button class="btn small outline" onclick="editDeliListItem('${boxId}','${
                  item.id
                }')">Edit</button> <button class="btn small danger" onclick="deleteDeliListItem('${boxId}','${
                  item.id
                }')">Delete</button></span>
      </div>`
              )
              .join("")
          : '<div class="search-panel-row">No items yet.</div>'
      }
    </div>
    <div class="modal-actions"><button class="btn outline" onclick="closeModal()">Close</button><button class="btn" onclick="newListItemFlow('${boxId}','')">+ New Item</button></div>`);
}
function setDeliItemSoldOut(boxId, itemId, soldOut) {
  const item = (db.deliItemLists[boxId] || []).find((i) => i.id === itemId);
  if (!item) return;
  item.soldOut = soldOut;
  fsdb
    .collection("deliItems")
    .doc(itemId)
    .update({ soldOut })
    .catch((err) => console.error("Update sold-out status failed:", err));
}
function toggleDeliItemSoldOut(boxId, itemId) {
  const item = (db.deliItemLists[boxId] || []).find((i) => i.id === itemId);
  if (!item) return;
  setDeliItemSoldOut(boxId, itemId, !item.soldOut);
  manageDeliItemsFlow(boxId);
  renderPortalBody();
}
// Same toggle, used from the weekly Deli Menu editor (editorBox) instead of
// the Manage Items modal — just re-renders the tab instead of reopening
// that modal.
function toggleDeliItemSoldOutInline(boxId, itemId) {
  const item = (db.deliItemLists[boxId] || []).find((i) => i.id === itemId);
  if (!item) return;
  setDeliItemSoldOut(boxId, itemId, !item.soldOut);
  renderPortalBody();
}
function editDeliListItem(boxId, itemId) {
  const item = (db.deliItemLists[boxId] || []).find((i) => i.id === itemId);
  if (!item) return;
  openModal(`<h3>Edit Item</h3>
    <div class="field"><label>Name</label><input type="text" id="edi-name" value="${escHtmlAttr(
      item.name
    )}"></div>
    <div class="field"><label>Description</label><textarea id="edi-desc">${
      item.desc || ""
    }</textarea></div>
    <div class="toggle-row">
      <label><input type="checkbox" id="edi-df" ${
        item.df ? "checked" : ""
      }> Dairy Free</label>
      <label><input type="checkbox" id="edi-gf" ${
        item.gf ? "checked" : ""
      }> Gluten Free</label>
      <label><input type="checkbox" id="edi-v" ${
        item.v ? "checked" : ""
      }> Vegetarian</label>
    </div>
    <div class="toggle-row"><label><input type="checkbox" id="edi-soldout" ${
      item.soldOut ? "checked" : ""
    }> Sold Out (hidden from ordering, still shown on the menu)</label></div>
    <div class="modal-actions">
      <button class="btn danger" onclick="deleteDeliListItem('${boxId}','${itemId}')">Delete</button>
      <button class="btn" onclick="saveDeliListItem('${boxId}','${itemId}')">Save</button>
    </div>`);
}
function saveDeliListItem(boxId, itemId) {
  const item = (db.deliItemLists[boxId] || []).find((i) => i.id === itemId);
  if (!item) return;
  item.name = document.getElementById("edi-name").value.trim() || item.name;
  item.desc = document.getElementById("edi-desc").value;
  item.df = document.getElementById("edi-df").checked;
  item.gf = document.getElementById("edi-gf").checked;
  item.v = document.getElementById("edi-v").checked;
  item.soldOut = document.getElementById("edi-soldout").checked;
  fsdb
    .collection("deliItems")
    .doc(itemId)
    .update({
      name: item.name,
      desc: item.desc,
      df: item.df,
      gf: item.gf,
      v: item.v,
      soldOut: item.soldOut,
    })
    .catch((err) => console.error("Update deli item failed:", err));
  closeModal();
  renderPortalBody();
}
function deleteDeliListItem(boxId, itemId) {
  if (
    !confirm(
      "Delete this item entirely? It will be removed from every week's menu that uses it."
    )
  )
    return;
  db.deliItemLists[boxId] = (db.deliItemLists[boxId] || []).filter(
    (i) => i.id !== itemId
  );
  fsdb
    .collection("deliItems")
    .doc(itemId)
    .delete()
    .catch((err) => console.error("Delete deli item failed:", err));
  Object.keys(db.weeklyMenus).forEach((wk) => {
    const data = db.weeklyMenus[wk][boxId];
    if (data && data.items.includes(itemId)) {
      data.items = data.items.filter((id) => id !== itemId);
      saveDeliWeeklyMenuDoc(wk, boxId);
    }
  });
  closeModal();
  renderPortalBody();
}

function addDeliBoxFlow() {
  openModal(`<h3>Add Deli Box</h3>
    <div class="field"><label>Box title</label><input type="text" id="box-new-title" placeholder="e.g. Smoothies"></div>
    <p style="font-size:12px;color:var(--ink-soft)">If a box with this exact name already exists (even if it's currently inactive), it'll be reused — with all its existing items — instead of creating a duplicate.</p>
    <div class="modal-actions"><button class="btn" onclick="saveAddDeliBox()">Create</button></div>`);
}
function saveAddDeliBox() {
  const title = document.getElementById("box-new-title").value.trim();
  if (!title) return;
  // Reuse an existing box (active or inactive) with the same name instead of
  // creating a blank duplicate — its item list and weekly menu data are
  // already intact, so this just brings it back into view.
  const existing = db.deliBoxes.find(
    (b) => b.title.trim().toLowerCase() === title.toLowerCase()
  );
  if (existing) {
    if (!existing.active) {
      existing.active = true;
      fsdb
        .collection("deliBoxes")
        .doc(existing.id)
        .update({ active: true })
        .catch((err) => console.error("Reactivate deli box failed:", err));
    }
    closeModal();
    renderPortalBody();
    return;
  }
  const id = newId("box");
  const order =
    db.deliBoxes.reduce(
      (max, b) => Math.max(max, b.order != null ? b.order : 0),
      0
    ) + 1;
  db.deliBoxes.push({ id, title, active: true, order });
  db.deliItemLists[id] = [];
  fsdb
    .collection("deliBoxes")
    .doc(id)
    .set({ title, active: true, order })
    .catch((err) => console.error("Save deli box failed:", err));
  // A brand new box only ever cascades forward — it gets added to the
  // current week and every already-generated future week, but never to
  // weeks that have already passed.
  const todayWeekKey = weekKeyOf(startOfWeekMonday(new Date()));
  const futureWeeks = Object.keys(db.weeklyMenus).filter(
    (k) => k >= todayWeekKey
  );
  if (futureWeeks.length) {
    const batch = fsdb.batch();
    futureWeeks.forEach((k) => {
      db.weeklyMenus[k][id] = { price: "", notes: "", items: [] };
      batch.set(fsdb.collection("deliWeeklyMenus").doc(`${k}__${id}`), {
        price: "",
        notes: "",
        items: [],
      });
    });
    batch
      .commit()
      .catch((err) => console.error("Save deli box weekly menus failed:", err));
  }
  closeModal();
  renderPortalBody();
}
function renameDeliBox(id) {
  const b = db.deliBoxes.find((x) => x.id === id);
  openModal(`<h3>Rename Box</h3><div class="field"><input type="text" id="box-rename" value="${b.title}"></div>
    <div class="modal-actions"><button class="btn" onclick="saveRenameDeliBox('${id}')">Save</button></div>`);
}
function saveRenameDeliBox(id) {
  const b = db.deliBoxes.find((x) => x.id === id);
  const v = document.getElementById("box-rename").value.trim();
  if (v) b.title = v;
  fsdb
    .collection("deliBoxes")
    .doc(id)
    .update({ title: b.title })
    .catch((err) => console.error("Rename deli box failed:", err));
  closeModal();
  renderPortalBody();
}
function toggleDeliBoxActive(id) {
  const b = db.deliBoxes.find((x) => x.id === id);
  b.active = !b.active;
  fsdb
    .collection("deliBoxes")
    .doc(id)
    .update({ active: b.active })
    .catch((err) => console.error("Update deli box failed:", err));
  renderPortalBody();
}
function deleteDeliBox(id) {
  if (!confirm("Delete this box and all its menu data? This cannot be undone."))
    return;
  db.deliBoxes = db.deliBoxes.filter((b) => b.id !== id);
  const itemsToDelete = db.deliItemLists[id] || [];
  const weeksWithBox = Object.keys(db.weeklyMenus).filter(
    (k) => db.weeklyMenus[k][id]
  );
  delete db.deliItemLists[id];
  weeksWithBox.forEach((k) => {
    delete db.weeklyMenus[k][id];
  });
  const batch = fsdb.batch();
  batch.delete(fsdb.collection("deliBoxes").doc(id));
  itemsToDelete.forEach((item) =>
    batch.delete(fsdb.collection("deliItems").doc(item.id))
  );
  weeksWithBox.forEach((k) =>
    batch.delete(fsdb.collection("deliWeeklyMenus").doc(`${k}__${id}`))
  );
  batch.commit().catch((err) => console.error("Delete deli box failed:", err));
  renderPortalBody();
}

/* ============================================================
   CUSTOM BAR (master only) — static list (no weekly calendar, like
   Produce Deals) of boxes/items available for Custom Panini and/or
   Custom Salad orders. Each box AND each item carries its own
   Panini/Salad checkboxes and an optional upcharge.
   ============================================================ */
/* ============================================================
   COFFEE BAR (master only) — fixed categories (Hot/Cold Items), each item
   can have any number of add-ons attached, add-ons managed separately.
   ============================================================ */
function coffeeBarHTML() {
  return `<h2 class="section-title">Coffee Bar</h2>
    <div class="card">
      <h4>Add-Ons <button class="btn small" onclick="addCoffeeAddonFlow()">+ Add Add-On</button></h4>
      <p style="font-size:12.5px;color:var(--ink-soft)">These can be attached to any hot or cold item below.</p>
      ${
        db.coffeeAddons.length
          ? db.coffeeAddons
              .map(
                (
                  a
                ) => `<div class="deli-item" style="display:flex;justify-content:space-between;align-items:center">
        <span>${a.name}${a.price ? ` — $${a.price}` : ""}</span>
        <span><button class="btn small outline" onclick="editCoffeeAddonFlow('${
          a.id
        }')">Edit</button> <button class="btn small danger" onclick="deleteCoffeeAddon('${
                  a.id
                }')">Delete</button></span>
      </div>`
              )
              .join("")
          : '<p class="empty-note">No add-ons yet.</p>'
      }
    </div>
    <div class="card">
      <h4>Milks <button class="btn small" onclick="addCoffeeMilkFlow()">+ Add Milk</button></h4>
      <p style="font-size:12.5px;color:var(--ink-soft)">Available choices for any item marked "Takes milk" below.</p>
      ${
        db.coffeeMilks.length
          ? db.coffeeMilks
              .map(
                (
                  m
                ) => `<div class="deli-item" style="display:flex;justify-content:space-between;align-items:center">
        <span>${m.name}${m.price ? ` — $${m.price}` : ""}</span>
        <span><button class="btn small outline" onclick="editCoffeeMilkFlow('${
          m.id
        }')">Edit</button> <button class="btn small danger" onclick="deleteCoffeeMilk('${
                  m.id
                }')">Delete</button></span>
      </div>`
              )
              .join("")
          : '<p class="empty-note">No milk options yet.</p>'
      }
    </div>
    <div class="card">
      <h4>Flavors <button class="btn small" onclick="addFlavorCategoryFlow()">+ Add Flavor Category</button></h4>
      <p style="font-size:12.5px;color:var(--ink-soft)">Group flavors into categories (e.g. "Classic Syrups"), then choose which categories each item offers below.</p>
      ${
        db.coffeeFlavorCategories.length
          ? db.coffeeFlavorCategories
              .map((c, i) => coffeeFlavorCategoryHTML(c, i))
              .join("")
          : '<p class="empty-note">No flavor categories yet.</p>'
      }
    </div>
    ${coffeeCategorySectionHTML("hot", "Hot Items")}
    ${coffeeCategorySectionHTML("cold", "Cold Items")}`;
}
function coffeeFlavorCategoryHTML(cat, idx) {
  const flavors = db.coffeeFlavors.filter((f) => f.categoryId === cat.id);
  return `<div style="border-top:1px dashed var(--line);padding:10px 0 4px">
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
      <strong>${cat.name}</strong>
      <span>
        <button class="btn small outline" onclick="moveFlavorCategory('${
          cat.id
        }',-1)" ${idx === 0 ? "disabled" : ""}>↑</button>
        <button class="btn small outline" onclick="moveFlavorCategory('${
          cat.id
        }',1)" ${
    idx === db.coffeeFlavorCategories.length - 1 ? "disabled" : ""
  }>↓</button>
        <button class="btn small outline" onclick="renameFlavorCategoryFlow('${
          cat.id
        }')">Rename</button>
        <button class="btn small danger" onclick="deleteFlavorCategory('${
          cat.id
        }')">Delete</button>
      </span>
    </div>
    <div style="margin-top:6px">
      ${
        flavors.length
          ? flavors
              .map(
                (
                  f
                ) => `<div class="deli-item" style="display:flex;justify-content:space-between;align-items:center">
        <span>${f.name}</span>
        <span><button class="btn small outline" onclick="editFlavorFlow('${f.id}')">Edit</button> <button class="btn small danger" onclick="deleteFlavor('${f.id}')">Delete</button></span>
      </div>`
              )
              .join("")
          : '<p class="empty-note">No flavors in this category yet.</p>'
      }
    </div>
    <button class="btn small" style="margin-top:6px" onclick="addFlavorFlow('${
      cat.id
    }')">+ Add Flavor</button>
  </div>`;
}
function addFlavorCategoryFlow() {
  openModal(`<h3>Add Flavor Category</h3><div class="field"><label>Category name</label><input type="text" id="fc-name" placeholder="e.g. Classic Syrups"></div>
    <div class="modal-actions"><button class="btn" onclick="saveFlavorCategory()">Save</button></div>`);
}
function saveFlavorCategory() {
  const name = document.getElementById("fc-name").value.trim();
  if (!name) return;
  const id = newId("fc");
  const order =
    db.coffeeFlavorCategories.reduce(
      (max, c) => Math.max(max, c.order != null ? c.order : 0),
      0
    ) + 1;
  db.coffeeFlavorCategories.push({ id, name, order });
  fsdb
    .collection("coffeeFlavorCategories")
    .doc(id)
    .set({ name, order })
    .catch((err) => console.error("Save flavor category failed:", err));
  closeModal();
  renderPortalBody();
}
function renameFlavorCategoryFlow(id) {
  const c = db.coffeeFlavorCategories.find((x) => x.id === id);
  if (!c) return;
  openModal(`<h3>Rename Category</h3><div class="field"><input type="text" id="fc-rename" value="${escHtmlAttr(
    c.name
  )}"></div>
    <div class="modal-actions"><button class="btn" onclick="saveRenameFlavorCategory('${id}')">Save</button></div>`);
}
function saveRenameFlavorCategory(id) {
  const c = db.coffeeFlavorCategories.find((x) => x.id === id);
  if (!c) return;
  const v = document.getElementById("fc-rename").value.trim();
  if (v) c.name = v;
  fsdb
    .collection("coffeeFlavorCategories")
    .doc(id)
    .update({ name: c.name })
    .catch((err) => console.error("Rename flavor category failed:", err));
  closeModal();
  renderPortalBody();
}
function moveFlavorCategory(id, direction) {
  if (
    reorderList(
      db.coffeeFlavorCategories,
      id,
      direction,
      "coffeeFlavorCategories"
    )
  )
    renderPortalBody();
}
function deleteFlavorCategory(id) {
  if (
    !confirm(
      "Delete this flavor category and all its flavors? It will be removed from every item that offers it."
    )
  )
    return;
  const flavorsToDelete = db.coffeeFlavors.filter((f) => f.categoryId === id);
  db.coffeeFlavorCategories = db.coffeeFlavorCategories.filter(
    (c) => c.id !== id
  );
  db.coffeeFlavors = db.coffeeFlavors.filter((f) => f.categoryId !== id);
  db.coffeeItems.forEach((item) => {
    if (item.flavorCategoryIds && item.flavorCategoryIds.includes(id)) {
      item.flavorCategoryIds = item.flavorCategoryIds.filter(
        (cid) => cid !== id
      );
      fsdb
        .collection("coffeeItems")
        .doc(item.id)
        .update({ flavorCategoryIds: item.flavorCategoryIds })
        .catch(() => {});
    }
  });
  const batch = fsdb.batch();
  batch.delete(fsdb.collection("coffeeFlavorCategories").doc(id));
  flavorsToDelete.forEach((f) =>
    batch.delete(fsdb.collection("coffeeFlavors").doc(f.id))
  );
  batch
    .commit()
    .catch((err) => console.error("Delete flavor category failed:", err));
  renderPortalBody();
}
function addFlavorFlow(categoryId) {
  openModal(`<h3>Add Flavor</h3><div class="field"><label>Flavor name</label><input type="text" id="fl-name" placeholder="e.g. Vanilla"></div>
    <div class="modal-actions"><button class="btn" onclick="saveFlavor('${categoryId}')">Save</button></div>`);
}
function saveFlavor(categoryId) {
  const name = document.getElementById("fl-name").value.trim();
  if (!name) return;
  const id = newId("fl");
  db.coffeeFlavors.push({ id, categoryId, name });
  fsdb
    .collection("coffeeFlavors")
    .doc(id)
    .set({ categoryId, name })
    .catch((err) => console.error("Save flavor failed:", err));
  closeModal();
  renderPortalBody();
}
function editFlavorFlow(id) {
  const f = db.coffeeFlavors.find((x) => x.id === id);
  if (!f) return;
  openModal(`<h3>Edit Flavor</h3><div class="field"><label>Flavor name</label><input type="text" id="fl-rename" value="${escHtmlAttr(
    f.name
  )}"></div>
    <div class="modal-actions">
      <button class="btn danger" onclick="deleteFlavor('${id}')">Delete</button>
      <button class="btn" onclick="saveRenameFlavor('${id}')">Save</button>
    </div>`);
}
function saveRenameFlavor(id) {
  const f = db.coffeeFlavors.find((x) => x.id === id);
  if (!f) return;
  const v = document.getElementById("fl-rename").value.trim();
  if (v) f.name = v;
  fsdb
    .collection("coffeeFlavors")
    .doc(id)
    .update({ name: f.name })
    .catch((err) => console.error("Rename flavor failed:", err));
  closeModal();
  renderPortalBody();
}
function deleteFlavor(id) {
  if (!confirm("Delete this flavor?")) return;
  db.coffeeFlavors = db.coffeeFlavors.filter((x) => x.id !== id);
  fsdb
    .collection("coffeeFlavors")
    .doc(id)
    .delete()
    .catch((err) => console.error("Delete flavor failed:", err));
  closeModal();
  renderPortalBody();
}
function addCoffeeMilkFlow() {
  openModal(`<h3>Add Milk</h3>
    <div class="field"><label>Name</label><input type="text" id="cm-name" placeholder="e.g. Oat Milk"></div>
    <div class="field"><label>Price (optional)</label><div style="display:flex;align-items:center;gap:4px">$<input type="text" id="cm-price" style="width:80px" placeholder="0.75"></div></div>
    <div class="modal-actions"><button class="btn" onclick="saveCoffeeMilk()">Save</button></div>`);
}
function saveCoffeeMilk() {
  const name = document.getElementById("cm-name").value.trim();
  if (!name) return;
  const price = document.getElementById("cm-price").value.trim();
  const id = newId("cm");
  db.coffeeMilks.push({ id, name, price });
  fsdb
    .collection("coffeeMilks")
    .doc(id)
    .set({ name, price })
    .catch((err) => console.error("Save milk failed:", err));
  closeModal();
  renderPortalBody();
}
function editCoffeeMilkFlow(id) {
  const m = db.coffeeMilks.find((x) => x.id === id);
  if (!m) return;
  openModal(`<h3>Edit Milk</h3>
    <div class="field"><label>Name</label><input type="text" id="cm-name" value="${escHtmlAttr(
      m.name
    )}"></div>
    <div class="field"><label>Price (optional)</label><div style="display:flex;align-items:center;gap:4px">$<input type="text" id="cm-price" style="width:80px" value="${
      m.price || ""
    }"></div></div>
    <div class="modal-actions">
      <button class="btn danger" onclick="deleteCoffeeMilk('${id}')">Delete</button>
      <button class="btn" onclick="updateCoffeeMilk('${id}')">Save</button>
    </div>`);
}
function updateCoffeeMilk(id) {
  const m = db.coffeeMilks.find((x) => x.id === id);
  if (!m) return;
  m.name = document.getElementById("cm-name").value.trim() || m.name;
  m.price = document.getElementById("cm-price").value.trim();
  fsdb
    .collection("coffeeMilks")
    .doc(id)
    .update({ name: m.name, price: m.price })
    .catch((err) => console.error("Update milk failed:", err));
  closeModal();
  renderPortalBody();
}
function deleteCoffeeMilk(id) {
  if (!confirm("Delete this milk option?")) return;
  db.coffeeMilks = db.coffeeMilks.filter((x) => x.id !== id);
  fsdb
    .collection("coffeeMilks")
    .doc(id)
    .delete()
    .catch((err) => console.error("Delete milk failed:", err));
  closeModal();
  renderPortalBody();
}
function coffeeCategorySectionHTML(cat, title) {
  const items = db.coffeeItems.filter((i) => i.category === cat);
  return `<div class="card">
    <h4>${title} <button class="btn small" onclick="addCoffeeItemFlow('${cat}')">+ Add Item</button></h4>
    ${
      items.length
        ? items
            .map(
              (
                i
              ) => `<div class="deli-item" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap">
      <span>${i.name}${i.price ? ` — $${i.price}` : ""}${
                i.takesMilk
                  ? ' <span style="font-size:11px;color:var(--ink-soft)">(milk)</span>'
                  : ""
              }${
                i.addonIds && i.addonIds.length
                  ? ` <span style="font-size:11px;color:var(--ink-soft)">(${
                      i.addonIds.length
                    } add-on${i.addonIds.length === 1 ? "" : "s"})</span>`
                  : ""
              }</span>
      <span><button class="btn small outline" onclick="editCoffeeItemFlow('${
        i.id
      }')">Edit</button> <button class="btn small danger" onclick="deleteCoffeeItem('${
                i.id
              }')">Delete</button></span>
    </div>`
            )
            .join("")
        : '<p class="empty-note">No items yet.</p>'
    }
  </div>`;
}
function coffeeAddonCheckboxesHTML(selectedIds) {
  if (!db.coffeeAddons.length)
    return '<p class="empty-note">No add-ons created yet — add some above first.</p>';
  return db.coffeeAddons
    .map(
      (a) =>
        `<label style="display:block;font-size:13px;margin:3px 0"><input type="checkbox" value="${
          a.id
        }" class="ci-addon-cb" ${
          (selectedIds || []).includes(a.id) ? "checked" : ""
        }> ${a.name}${a.price ? ` (+$${a.price})` : ""}</label>`
    )
    .join("");
}
function coffeeFlavorCategoryCheckboxesHTML(selectedIds) {
  if (!db.coffeeFlavorCategories.length)
    return '<p class="empty-note">No flavor categories created yet — add some above first.</p>';
  return db.coffeeFlavorCategories
    .map(
      (c) =>
        `<label style="display:block;font-size:13px;margin:3px 0"><input type="checkbox" value="${
          c.id
        }" class="ci-flavorcat-cb" ${
          (selectedIds || []).includes(c.id) ? "checked" : ""
        }> ${c.name}</label>`
    )
    .join("");
}
function addCoffeeItemFlow(category) {
  openModal(`<h3>Add ${category === "hot" ? "Hot" : "Cold"} Item</h3>
    <div class="field"><label>Name</label><input type="text" id="ci-name"></div>
    <div class="field"><label>Price</label><div style="display:flex;align-items:center;gap:4px">$<input type="text" id="ci-price" style="width:80px"></div></div>
    <div class="toggle-row"><label><input type="checkbox" id="ci-milk"> Takes milk</label></div>
    <div class="field"><label>Available Add-Ons</label>${coffeeAddonCheckboxesHTML(
      []
    )}</div>
    <div class="field"><label>Available Flavor Categories</label>${coffeeFlavorCategoryCheckboxesHTML(
      []
    )}</div>
    <div class="modal-actions"><button class="btn" onclick="saveCoffeeItem('${category}')">Save</button></div>`);
}
function saveCoffeeItem(category) {
  const name = document.getElementById("ci-name").value.trim();
  if (!name) return;
  const price = document.getElementById("ci-price").value.trim();
  const takesMilk = document.getElementById("ci-milk").checked;
  const addonIds = Array.from(
    document.querySelectorAll(".ci-addon-cb:checked")
  ).map((cb) => cb.value);
  const flavorCategoryIds = Array.from(
    document.querySelectorAll(".ci-flavorcat-cb:checked")
  ).map((cb) => cb.value);
  const id = newId("ci");
  const item = {
    name,
    price,
    category,
    takesMilk,
    addonIds,
    flavorCategoryIds,
  };
  db.coffeeItems.push({ id, ...item });
  fsdb
    .collection("coffeeItems")
    .doc(id)
    .set(item)
    .catch((err) => console.error("Save coffee item failed:", err));
  closeModal();
  renderPortalBody();
}
function editCoffeeItemFlow(id) {
  const item = db.coffeeItems.find((i) => i.id === id);
  if (!item) return;
  openModal(`<h3>Edit Item</h3>
    <div class="field"><label>Name</label><input type="text" id="ci-name" value="${escHtmlAttr(
      item.name
    )}"></div>
    <div class="field"><label>Price</label><div style="display:flex;align-items:center;gap:4px">$<input type="text" id="ci-price" style="width:80px" value="${
      item.price || ""
    }"></div></div>
    <div class="toggle-row"><label><input type="checkbox" id="ci-milk" ${
      item.takesMilk ? "checked" : ""
    }> Takes milk</label></div>
    <div class="field"><label>Available Add-Ons</label>${coffeeAddonCheckboxesHTML(
      item.addonIds
    )}</div>
    <div class="field"><label>Available Flavor Categories</label>${coffeeFlavorCategoryCheckboxesHTML(
      item.flavorCategoryIds
    )}</div>
    <div class="modal-actions">
      <button class="btn danger" onclick="deleteCoffeeItem('${id}')">Delete</button>
      <button class="btn" onclick="updateCoffeeItem('${id}')">Save</button>
    </div>`);
}
function updateCoffeeItem(id) {
  const item = db.coffeeItems.find((i) => i.id === id);
  if (!item) return;
  item.name = document.getElementById("ci-name").value.trim() || item.name;
  item.price = document.getElementById("ci-price").value.trim();
  item.takesMilk = document.getElementById("ci-milk").checked;
  item.addonIds = Array.from(
    document.querySelectorAll(".ci-addon-cb:checked")
  ).map((cb) => cb.value);
  item.flavorCategoryIds = Array.from(
    document.querySelectorAll(".ci-flavorcat-cb:checked")
  ).map((cb) => cb.value);
  fsdb
    .collection("coffeeItems")
    .doc(id)
    .update({
      name: item.name,
      price: item.price,
      takesMilk: item.takesMilk,
      addonIds: item.addonIds,
      flavorCategoryIds: item.flavorCategoryIds,
    })
    .catch((err) => console.error("Update coffee item failed:", err));
  closeModal();
  renderPortalBody();
}
function deleteCoffeeItem(id) {
  if (!confirm("Delete this item?")) return;
  db.coffeeItems = db.coffeeItems.filter((i) => i.id !== id);
  fsdb
    .collection("coffeeItems")
    .doc(id)
    .delete()
    .catch((err) => console.error("Delete coffee item failed:", err));
  closeModal();
  renderPortalBody();
}
function addCoffeeAddonFlow() {
  openModal(`<h3>Add Add-On</h3>
    <div class="field"><label>Name</label><input type="text" id="ca-name" placeholder="e.g. Oat Milk"></div>
    <div class="field"><label>Price</label><div style="display:flex;align-items:center;gap:4px">$<input type="text" id="ca-price" style="width:80px" placeholder="0.75"></div></div>
    <div class="modal-actions"><button class="btn" onclick="saveCoffeeAddon()">Save</button></div>`);
}
function saveCoffeeAddon() {
  const name = document.getElementById("ca-name").value.trim();
  if (!name) return;
  const price = document.getElementById("ca-price").value.trim();
  const id = newId("ca");
  db.coffeeAddons.push({ id, name, price });
  fsdb
    .collection("coffeeAddons")
    .doc(id)
    .set({ name, price })
    .catch((err) => console.error("Save add-on failed:", err));
  closeModal();
  renderPortalBody();
}
function editCoffeeAddonFlow(id) {
  const a = db.coffeeAddons.find((x) => x.id === id);
  if (!a) return;
  openModal(`<h3>Edit Add-On</h3>
    <div class="field"><label>Name</label><input type="text" id="ca-name" value="${escHtmlAttr(
      a.name
    )}"></div>
    <div class="field"><label>Price</label><div style="display:flex;align-items:center;gap:4px">$<input type="text" id="ca-price" style="width:80px" value="${
      a.price || ""
    }"></div></div>
    <div class="modal-actions">
      <button class="btn danger" onclick="deleteCoffeeAddon('${id}')">Delete</button>
      <button class="btn" onclick="updateCoffeeAddon('${id}')">Save</button>
    </div>`);
}
function updateCoffeeAddon(id) {
  const a = db.coffeeAddons.find((x) => x.id === id);
  if (!a) return;
  a.name = document.getElementById("ca-name").value.trim() || a.name;
  a.price = document.getElementById("ca-price").value.trim();
  fsdb
    .collection("coffeeAddons")
    .doc(id)
    .update({ name: a.name, price: a.price })
    .catch((err) => console.error("Update add-on failed:", err));
  closeModal();
  renderPortalBody();
}
function deleteCoffeeAddon(id) {
  if (
    !confirm(
      "Delete this add-on? It will be removed from every item that offers it."
    )
  )
    return;
  db.coffeeAddons = db.coffeeAddons.filter((x) => x.id !== id);
  db.coffeeItems.forEach((item) => {
    if (item.addonIds && item.addonIds.includes(id)) {
      item.addonIds = item.addonIds.filter((aid) => aid !== id);
      fsdb
        .collection("coffeeItems")
        .doc(item.id)
        .update({ addonIds: item.addonIds })
        .catch(() => {});
    }
  });
  fsdb
    .collection("coffeeAddons")
    .doc(id)
    .delete()
    .catch((err) => console.error("Delete add-on failed:", err));
  closeModal();
  renderPortalBody();
}

/* ============================================================
   RECIPES (master + Display) — binders (like deli boxes) containing
   recipes. Master can create/edit/delete everything; Display gets the
   same view but no editing controls. Search works both scoped to the
   currently-open binder and globally across all binders.
   ============================================================ */
let recipesView = { binderId: null, searchTerm: "" };
function recipesHTML() {
  const editable = session.isMaster;
  if (recipesView.binderId)
    return recipeBinderDetailHTML(recipesView.binderId, editable);
  return recipesBinderListHTML(editable);
}
function recipeSearchBarHTML() {
  return `<input type="text" id="recipe-search" class="cat-search" placeholder="Search recipes…" value="${escHtmlAttr(
    recipesView.searchTerm
  )}" oninput="const pos=this.selectionStart; recipesView.searchTerm=this.value; renderPortalBody(); reFocusInput('recipe-search', pos);">`;
}
function recipesBinderListHTML(editable) {
  const term = recipesView.searchTerm.trim().toLowerCase();
  let html = `<h2 class="section-title">Recipes ${
    editable
      ? `<button class="btn small" onclick="addBinderFlow()">+ Add Binder</button>`
      : ""
  }</h2>${recipeSearchBarHTML()}`;
  if (term) {
    const matches = db.recipes.filter((r) =>
      r.name.toLowerCase().includes(term)
    );
    html += `<div class="card"><h4>Search Results</h4>
      ${
        matches.length
          ? matches.map((r) => recipeListRowHTML(r)).join("")
          : '<p class="empty-note">No matching recipes.</p>'
      }
    </div>`;
    return html;
  }
  html += db.recipeBinders.length
    ? db.recipeBinders
        .map(
          (
            b,
            i
          ) => `<div class="card" style="display:flex;justify-content:space-between;align-items:center;cursor:pointer" onclick="openBinder('${
            b.id
          }')">
      <span style="font-size:17px">📖 ${b.title}</span>
      <span onclick="event.stopPropagation()">
        ${
          editable
            ? `<button class="btn small outline" onclick="moveBinder('${
                b.id
              }',-1)" ${i === 0 ? "disabled" : ""}>↑</button>
        <button class="btn small outline" onclick="moveBinder('${b.id}',1)" ${
                i === db.recipeBinders.length - 1 ? "disabled" : ""
              }>↓</button>
        <button class="btn small outline" onclick="renameBinderFlow('${
          b.id
        }')">Rename</button>
        <button class="btn small danger" onclick="deleteBinder('${
          b.id
        }')">Delete</button>`
            : ""
        }
      </span>
    </div>`
        )
        .join("")
    : '<p class="empty-note">No binders yet.</p>';
  return html;
}
function recipeBinderDetailHTML(binderId, editable) {
  const binder = db.recipeBinders.find((b) => b.id === binderId);
  if (!binder) {
    recipesView.binderId = null;
    return recipesBinderListHTML(editable);
  }
  const term = recipesView.searchTerm.trim().toLowerCase();
  let recipes = db.recipes.filter((r) => r.binderId === binderId);
  if (term)
    recipes = recipes.filter((r) => r.name.toLowerCase().includes(term));
  return `<h2 class="section-title"><button class="btn small outline" onclick="closeBinder()">← Binders</button> ${
    binder.title
  } ${
    editable
      ? `<button class="btn small" onclick="addRecipeFlow('${binderId}')">+ Add Recipe</button>`
      : ""
  }</h2>
    ${recipeSearchBarHTML()}
    ${
      recipes.length
        ? recipes.map((r) => recipeListRowHTML(r)).join("")
        : '<p class="empty-note">No recipes match.</p>'
    }`;
}
function openBinder(id) {
  recipesView = { binderId: id, searchTerm: "" };
  renderPortalBody();
}
function closeBinder() {
  recipesView = { binderId: null, searchTerm: "" };
  renderPortalBody();
}
function recipeListRowHTML(r) {
  return `<div class="card" style="cursor:pointer" onclick="viewRecipe('${
    r.id
  }')"><strong>${r.name}</strong> ${diettags(r)}</div>`;
}
function viewRecipe(id) {
  const r = db.recipes.find((x) => x.id === id);
  if (!r) return;
  const editable = session.isMaster;
  openModal(`<h3>${r.name} ${diettags(r)}</h3>
    <h4 style="margin-top:10px">Ingredients</h4>
    <p style="white-space:pre-wrap;font-size:14px">${escHtmlAttr(
      r.ingredients || ""
    )}</p>
    <h4 style="margin-top:10px">Instructions</h4>
    <p style="white-space:pre-wrap;font-size:14px">${escHtmlAttr(
      r.instructions || ""
    )}</p>
    <div class="modal-actions" style="justify-content:space-between">
      ${
        editable
          ? `<span><button class="btn danger" onclick="deleteRecipe('${id}')">Delete</button> <button class="btn outline" onclick="editRecipeFlow('${id}')">Edit</button></span>`
          : "<span></span>"
      }
      <button class="btn" onclick="closeModal()">Close</button>
    </div>`);
}
function addBinderFlow() {
  openModal(`<h3>Add Binder</h3><div class="field"><label>Binder name</label><input type="text" id="bd-title" placeholder="e.g. Soups & Sauces"></div>
    <div class="modal-actions"><button class="btn" onclick="saveBinder()">Save</button></div>`);
}
function saveBinder() {
  const title = document.getElementById("bd-title").value.trim();
  if (!title) return;
  const id = newId("bd");
  const order =
    db.recipeBinders.reduce(
      (max, b) => Math.max(max, b.order != null ? b.order : 0),
      0
    ) + 1;
  db.recipeBinders.push({ id, title, order });
  fsdb
    .collection("recipeBinders")
    .doc(id)
    .set({ title, order })
    .catch((err) => console.error("Save binder failed:", err));
  closeModal();
  renderPortalBody();
}
function renameBinderFlow(id) {
  const b = db.recipeBinders.find((x) => x.id === id);
  if (!b) return;
  openModal(`<h3>Rename Binder</h3><div class="field"><input type="text" id="bd-rename" value="${escHtmlAttr(
    b.title
  )}"></div>
    <div class="modal-actions"><button class="btn" onclick="saveRenameBinder('${id}')">Save</button></div>`);
}
function saveRenameBinder(id) {
  const b = db.recipeBinders.find((x) => x.id === id);
  if (!b) return;
  const v = document.getElementById("bd-rename").value.trim();
  if (v) b.title = v;
  fsdb
    .collection("recipeBinders")
    .doc(id)
    .update({ title: b.title })
    .catch((err) => console.error("Rename binder failed:", err));
  closeModal();
  renderPortalBody();
}
function moveBinder(id, direction) {
  if (reorderList(db.recipeBinders, id, direction, "recipeBinders"))
    renderPortalBody();
}
function deleteBinder(id) {
  if (!confirm("Delete this binder and all its recipes?")) return;
  const recipesToDelete = db.recipes.filter((r) => r.binderId === id);
  db.recipeBinders = db.recipeBinders.filter((b) => b.id !== id);
  db.recipes = db.recipes.filter((r) => r.binderId !== id);
  const batch = fsdb.batch();
  batch.delete(fsdb.collection("recipeBinders").doc(id));
  recipesToDelete.forEach((r) =>
    batch.delete(fsdb.collection("recipes").doc(r.id))
  );
  batch.commit().catch((err) => console.error("Delete binder failed:", err));
  recipesView = { binderId: null, searchTerm: "" };
  renderPortalBody();
}
function recipeFormFieldsHTML(r) {
  r = r || {};
  return `<div class="field"><label>Recipe Name</label><input type="text" id="rc-name" value="${escHtmlAttr(
    r.name || ""
  )}"></div>
    <div class="field"><label>Ingredients</label><textarea id="rc-ingredients" style="min-height:100px">${
      r.ingredients || ""
    }</textarea></div>
    <div class="field"><label>Instructions</label><textarea id="rc-instructions" style="min-height:120px">${
      r.instructions || ""
    }</textarea></div>
    <div class="toggle-row">
      <label><input type="checkbox" id="rc-gf" ${
        r.gf ? "checked" : ""
      }> Gluten Free</label>
      <label><input type="checkbox" id="rc-df" ${
        r.df ? "checked" : ""
      }> Dairy Free</label>
      <label><input type="checkbox" id="rc-v" ${
        r.v ? "checked" : ""
      }> Vegetarian</label>
    </div>`;
}
function addRecipeFlow(binderId) {
  openModal(`<h3>Add Recipe</h3>${recipeFormFieldsHTML()}
    <div class="modal-actions"><button class="btn" onclick="saveRecipe('${binderId}')">Save</button></div>`);
}
function saveRecipe(binderId) {
  const name = document.getElementById("rc-name").value.trim();
  if (!name) return;
  const recipe = {
    binderId,
    name,
    ingredients: document.getElementById("rc-ingredients").value,
    instructions: document.getElementById("rc-instructions").value,
    gf: document.getElementById("rc-gf").checked,
    df: document.getElementById("rc-df").checked,
    v: document.getElementById("rc-v").checked,
  };
  const id = newId("rc");
  db.recipes.push({ id, ...recipe });
  fsdb
    .collection("recipes")
    .doc(id)
    .set(recipe)
    .catch((err) => console.error("Save recipe failed:", err));
  closeModal();
  renderPortalBody();
}
function editRecipeFlow(id) {
  const r = db.recipes.find((x) => x.id === id);
  if (!r) return;
  openModal(`<h3>Edit Recipe</h3>${recipeFormFieldsHTML(r)}
    <div class="modal-actions">
      <button class="btn danger" onclick="deleteRecipe('${id}')">Delete</button>
      <button class="btn" onclick="updateRecipe('${id}')">Save</button>
    </div>`);
}
function updateRecipe(id) {
  const r = db.recipes.find((x) => x.id === id);
  if (!r) return;
  r.name = document.getElementById("rc-name").value.trim() || r.name;
  r.ingredients = document.getElementById("rc-ingredients").value;
  r.instructions = document.getElementById("rc-instructions").value;
  r.gf = document.getElementById("rc-gf").checked;
  r.df = document.getElementById("rc-df").checked;
  r.v = document.getElementById("rc-v").checked;
  fsdb
    .collection("recipes")
    .doc(id)
    .update({
      name: r.name,
      ingredients: r.ingredients,
      instructions: r.instructions,
      gf: r.gf,
      df: r.df,
      v: r.v,
    })
    .catch((err) => console.error("Update recipe failed:", err));
  closeModal();
  renderPortalBody();
}
function deleteRecipe(id) {
  if (!confirm("Delete this recipe?")) return;
  db.recipes = db.recipes.filter((x) => x.id !== id);
  fsdb
    .collection("recipes")
    .doc(id)
    .delete()
    .catch((err) => console.error("Delete recipe failed:", err));
  closeModal();
  renderPortalBody();
}

function customBarHTML() {
  return `<h2 class="section-title">Custom Bar <button class="btn" onclick="addCustomBarBoxFlow()">+ Add Box</button></h2>
    <p style="font-size:12.5px;color:var(--ink-soft);margin-bottom:12px">Manage what's available for Custom Paninis and Custom Salads. Check which order type(s) can use each box or item, and set an optional upcharge.</p>
    <div class="card">
      <h4>Custom Panini &amp; Salad Pricing</h4>
      <p style="font-size:12.5px;color:var(--ink-soft)">These base prices are shown on the public Weekly Deli page. Item-level upcharges (set below) add on top of this.</p>
      <div class="field" style="max-width:200px"><label>Custom Panini price</label><div style="display:flex;align-items:center;gap:4px">$<input type="text" style="width:80px" value="${
        db.settings.customPaniniPrice || ""
      }" placeholder="6.50" onchange="updateCustomOrderPrice('panini',this.value)"></div></div>
      <div class="field" style="max-width:200px"><label>Custom Salad price</label><div style="display:flex;align-items:center;gap:4px">$<input type="text" style="width:80px" value="${
        db.settings.customSaladPrice || ""
      }" placeholder="7.50" onchange="updateCustomOrderPrice('salad',this.value)"></div></div>
    </div>
    ${
      db.customBarBoxes.length
        ? db.customBarBoxes.map((box) => customBarBoxHTML(box)).join("")
        : '<p class="empty-note">No boxes yet.</p>'
    }`;
}
function updateCustomOrderPrice(type, val) {
  if (type === "panini") db.settings.customPaniniPrice = val;
  else db.settings.customSaladPrice = val;
  scheduleSave();
}
function customBarBoxHTML(box) {
  const items = db.customBarItems.filter((i) => i.boxId === box.id).sort((a, b) => (a.order != null ? a.order : 0) - (b.order != null ? b.order : 0));
  const idx = db.customBarBoxes.findIndex((b) => b.id === box.id);
  return `<div class="card">
    <h4>${box.title}</h4>
    <div class="toggle-row" style="margin:6px 0">
      <label><input type="checkbox" ${box.panini ? "checked" : ""} onchange="updateCustomBarBoxFlag('${box.id}','panini',this.checked)"> Offer for Custom Panini</label>
      <label><input type="checkbox" ${box.salad ? "checked" : ""} onchange="updateCustomBarBoxFlag('${box.id}','salad',this.checked)"> Offer for Custom Salad</label>
    </div>
    <div style="margin-top:12px">
      ${items.length ? items.map((item, i) => `<div class="deli-item" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <span>${item.name}</span>
        <span style="display:flex;align-items:center;gap:10px;font-size:12.5px;flex-wrap:wrap">
          <label><input type="checkbox" ${item.panini ? "checked" : ""} onchange="updateCustomBarItemFlag('${item.id}','panini',this.checked)"> Panini</label>
          <label><input type="checkbox" ${item.salad ? "checked" : ""} onchange="updateCustomBarItemFlag('${item.id}','salad',this.checked)"> Salad</label>
          $<input type="text" style="width:50px" value="${item.upcharge || ""}" placeholder="0.00" onchange="updateCustomBarItemField('${item.id}','upcharge',this.value)">
          <button class="btn small outline" onclick="moveCustomBarItem('${box.id}','${item.id}',-1)" ${i === 0 ? "disabled" : ""}>↑</button>
          <button class="btn small outline" onclick="moveCustomBarItem('${box.id}','${item.id}',1)" ${i === items.length - 1 ? "disabled" : ""}>↓</button>
          <button class="btn small danger" onclick="deleteCustomBarItem('${item.id}')">Delete</button>
        </span>
      </div>`).join("") : '<p class="empty-note">No items in this box yet.</p>'}
    </div>
    <div class="box-admin-row" style="margin-top:10px;border-top:1px dashed var(--line);padding-top:10px">
      <button class="btn small" onclick="addCustomBarItemFlow('${box.id}')">+ Add Item</button>
      <button class="btn small outline" onclick="moveCustomBarBox('${box.id}',-1)" ${idx === 0 ? "disabled" : ""}>↑</button>
      <button class="btn small outline" onclick="moveCustomBarBox('${box.id}',1)" ${idx === db.customBarBoxes.length - 1 ? "disabled" : ""}>↓</button>
      <button class="btn small outline" onclick="renameCustomBarBox('${box.id}')">Rename</button>
      <button class="btn small danger" onclick="deleteCustomBarBox('${box.id}')">Delete Box</button>
    </div>
  </div>`;
}
function moveCustomBarItem(boxId, id, direction) {
  const items = db.customBarItems.filter((i) => i.boxId === boxId).sort((a, b) => (a.order != null ? a.order : 0) - (b.order != null ? b.order : 0));
  if (reorderList(items, id, direction, "customBarItems")) renderPortalBody();
}

function moveCustomBarBox(id, direction) {
  if (reorderList(db.customBarBoxes, id, direction, "customBarBoxes"))
    renderPortalBody();
}
function addCustomBarBoxFlow() {
  openModal(`<h3>Add Box</h3><div class="field"><label>Box name</label><input type="text" id="cbb-title" placeholder="e.g. Meats"></div>
    <div class="modal-actions"><button class="btn" onclick="saveCustomBarBox()">Save</button></div>`);
}
function saveCustomBarBox() {
  const title = document.getElementById("cbb-title").value.trim();
  if (!title) return;
  const id = newId("cbb");
  const order =
    db.customBarBoxes.reduce(
      (max, b) => Math.max(max, b.order != null ? b.order : 0),
      0
    ) + 1;
  const box = { title, panini: false, salad: false, order };
  db.customBarBoxes.push({ id, ...box });
  fsdb
    .collection("customBarBoxes")
    .doc(id)
    .set(box)
    .catch((err) => console.error("Save custom bar box failed:", err));
  closeModal();
  renderPortalBody();
}
function renameCustomBarBox(id) {
  const b = db.customBarBoxes.find((x) => x.id === id);
  openModal(`<h3>Rename Box</h3><div class="field"><input type="text" id="cbb-rename" value="${b.title}"></div>
    <div class="modal-actions"><button class="btn" onclick="saveRenameCustomBarBox('${id}')">Save</button></div>`);
}
function saveRenameCustomBarBox(id) {
  const b = db.customBarBoxes.find((x) => x.id === id);
  const v = document.getElementById("cbb-rename").value.trim();
  if (v) b.title = v;
  fsdb
    .collection("customBarBoxes")
    .doc(id)
    .update({ title: b.title })
    .catch((err) => console.error("Rename custom bar box failed:", err));
  closeModal();
  renderPortalBody();
}
function updateCustomBarBoxFlag(id, field, val) {
  const b = db.customBarBoxes.find((x) => x.id === id);
  b[field] = val;
  fsdb
    .collection("customBarBoxes")
    .doc(id)
    .update({ [field]: val })
    .catch((err) => console.error("Update custom bar box failed:", err));
  renderPortalBody();
}
function deleteCustomBarBox(id) {
  if (!confirm("Delete this box and all its items?")) return;
  const itemsToDelete = db.customBarItems.filter((i) => i.boxId === id);
  db.customBarBoxes = db.customBarBoxes.filter((b) => b.id !== id);
  db.customBarItems = db.customBarItems.filter((i) => i.boxId !== id);
  const batch = fsdb.batch();
  batch.delete(fsdb.collection("customBarBoxes").doc(id));
  itemsToDelete.forEach((item) =>
    batch.delete(fsdb.collection("customBarItems").doc(item.id))
  );
  batch
    .commit()
    .catch((err) => console.error("Delete custom bar box failed:", err));
  renderPortalBody();
}
function addCustomBarItemFlow(boxId) {
  openModal(`<h3>Add Item</h3><div class="field"><label>Item name</label><input type="text" id="cbi-name" placeholder="e.g. Chicken Breast"></div>
    <div class="modal-actions"><button class="btn" onclick="saveCustomBarItem('${boxId}')">Save</button></div>`);
}
function saveCustomBarItem(boxId) {
  const name = document.getElementById("cbi-name").value.trim();
  if (!name) return;
  const id = newId("cbi");
  const order = db.customBarItems.filter((i) => i.boxId === boxId).reduce((max, i) => Math.max(max, i.order != null ? i.order : 0), 0) + 1;
  const item = { boxId, name, panini: false, salad: false, upcharge: "", order };
  db.customBarItems.push({ id, ...item });
  fsdb
    .collection("customBarItems")
    .doc(id)
    .set(item)
    .catch((err) => console.error("Save custom bar item failed:", err));
  closeModal();
  renderPortalBody();
}
function updateCustomBarItemFlag(id, field, val) {
  const item = db.customBarItems.find((x) => x.id === id);
  item[field] = val;
  fsdb
    .collection("customBarItems")
    .doc(id)
    .update({ [field]: val })
    .catch((err) => console.error("Update custom bar item failed:", err));
  renderPortalBody();
}
function updateCustomBarItemField(id, field, val) {
  const item = db.customBarItems.find((x) => x.id === id);
  item[field] = val;
  fsdb
    .collection("customBarItems")
    .doc(id)
    .update({ [field]: val })
    .catch((err) => console.error("Update custom bar item failed:", err));
}
function deleteCustomBarItem(id) {
  if (!confirm("Delete this item?")) return;
  db.customBarItems = db.customBarItems.filter((x) => x.id !== id);
  fsdb
    .collection("customBarItems")
    .doc(id)
    .delete()
    .catch((err) => console.error("Delete custom bar item failed:", err));
  renderPortalBody();
}

/* ============================================================
   SOUP MENU ADMIN (master edits; Kitchen / Kitchen & Floor employees view only)
   ============================================================ */
function soupMenuAdminHTML() {
  const editable = session.isMaster;
  const base = new Date();
  base.setDate(1);
  base.setMonth(base.getMonth() + soupAdminMonthOffset);
  const monthKey = `${base.getFullYear()}-${pad(base.getMonth() + 1)}`;
  const sw = db.settings.showWeekendsSoup;
  return `<h2 class="section-title">Soup Menu Calendar</h2>
    ${carouselNavHTML({
      prevLabel: "← Prev",
      nextLabel: "Next →",
      dateLabel: `${MONTHS[base.getMonth()]} ${base.getFullYear()}`,
      prevOnclick: "soupAdminMonthOffset--;renderPortalBody()",
      nextOnclick: "soupAdminMonthOffset++;renderPortalBody()",
      todayOnclick: "soupAdminMonthOffset=0;renderPortalBody()",
      showToday: soupAdminMonthOffset !== 0,
    })}
    ${
      editable
        ? `<label class="weekend-toggle"><input type="checkbox" ${
            sw ? "checked" : ""
          } onchange="db.settings.showWeekendsSoup=this.checked;renderPortalBody()"> Show Weekends (Sat &amp; Sun)</label>`
        : ""
    }
    <div class="soup-cal-wrap">
      <div class="soup-cal-dow cols-${sw ? 7 : 5}">${dowHeaderHTML(sw)}</div>
      <div class="soup-cal cols-${
        sw ? 7 : 5
      }" id="soup-admin-cal">${buildSoupCalHTML(
    monthKey,
    sw,
    canSeeSoupSource()
  )}</div>
    </div>
    ${
      editable
        ? `<p style="font-size:12.5px;color:var(--ink-soft);margin-top:10px">Click any day to set its soup.</p>`
        : `<p style="font-size:12.5px;color:var(--ink-soft);margin-top:10px">View only.</p>`
    }

    <h2 class="section-title" style="margin-top:26px">Soup List ${
      editable
        ? `<button class="btn" onclick="addSoupFlow()">+ Add Soup</button>`
        : ""
    }</h2>
    <input type="text" id="soup-list-search" class="cat-search" style="margin:0 0 10px" placeholder="Search soups…"
      value="${escHtmlAttr(soupListSearchTerm)}"
      oninput="const pos=this.selectionStart; soupListSearchTerm=this.value; renderPortalBody(); reFocusInput('soup-list-search', pos);">
    <div class="toggle-row" style="margin-bottom:12px">
      <label><input type="checkbox" ${
        soupListDietFilter.df ? "checked" : ""
      } onchange="updateSoupListDietFilter('df',this.checked)"> Dairy Free</label>
      <label><input type="checkbox" ${
        soupListDietFilter.gf ? "checked" : ""
      } onchange="updateSoupListDietFilter('gf',this.checked)"> Gluten Free</label>
      <label><input type="checkbox" ${
        soupListDietFilter.v ? "checked" : ""
      } onchange="updateSoupListDietFilter('v',this.checked)"> Vegetarian</label>
    </div>
    ${
      db.soups
        .filter(
          (s) =>
            (!soupListSearchTerm ||
              s.name
                .toLowerCase()
                .includes(soupListSearchTerm.toLowerCase())) &&
            matchesDietFilter(s, soupListDietFilter)
        )
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(
          (
            s
          ) => `<div class="card" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
      <span>${s.name} ${diettags(s)}${
            s.soldOut
              ? ' <span style="color:var(--red-flag);font-size:11px;font-weight:700">SOLD OUT</span>'
              : ""
          }</span>
      ${
        editable
          ? `<span><button class="btn small ${
              s.soldOut ? "" : "outline"
            }" onclick="toggleSoupSoldOut('${s.id}')">${
              s.soldOut ? "Mark Available" : "Mark Sold Out"
            }</button> <button class="btn small outline" onclick="editSoup('${
              s.id
            }')">Edit</button> <button class="btn small danger" onclick="deleteSoup('${
              s.id
            }')">Delete</button></span>`
          : ""
      }
    </div>`
        )
        .join("") || '<p class="empty-note">No soups match that search.</p>'
    }
    ${editable ? soupSizesAdminHTML() : ""}`;
}
function toggleSoupSoldOut(id) {
  const s = db.soups.find((x) => x.id === id);
  if (!s) return;
  s.soldOut = !s.soldOut;
  fsdb
    .collection("soups")
    .doc(id)
    .update({ soldOut: s.soldOut })
    .catch((err) => console.error("Update sold-out status failed:", err));
  renderPortalBody();
}
function soupSizesAdminHTML() {
  return `<h2 class="section-title" style="margin-top:26px">Soup Sizes &amp; Pricing <button class="btn" onclick="addSoupSizeFlow()">+ Add Size</button></h2>
    <p style="font-size:12.5px;color:var(--ink-soft);margin-bottom:10px">Shown on the Weekly Deli Menu's Soups box. Use ↑ / ↓ to set display order.</p>
    ${
      db.soupSizes.length
        ? db.soupSizes
            .map(
              (
                s,
                i
              ) => `<div class="card" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
      <input type="text" style="width:130px" value="${escHtmlAttr(
        s.name
      )}" onchange="updateSoupSizeName('${s.id}',this.value)">
      <span style="display:flex;align-items:center;gap:6px">
        $<input type="text" style="width:70px" value="${
          s.price
        }" onchange="updateSoupSizePrice('${s.id}',this.value)">
        <button class="btn small outline" onclick="moveSoupSize('${
          s.id
        }',-1)" ${i === 0 ? "disabled" : ""}>↑</button>
        <button class="btn small outline" onclick="moveSoupSize('${s.id}',1)" ${
                i === db.soupSizes.length - 1 ? "disabled" : ""
              }>↓</button>
        <button class="btn small danger" onclick="deleteSoupSize('${
          s.id
        }')">Delete</button>
      </span>
    </div>`
            )
            .join("")
        : '<p class="empty-note">No sizes yet.</p>'
    }`;
}
function addSoupSizeFlow() {
  openModal(`<h3>Add Soup Size</h3>
    <div class="field"><label>Size name</label><input type="text" id="ss-name" placeholder="e.g. Extra Large"></div>
    <div class="field"><label>Price</label><input type="text" id="ss-price" placeholder="6.00"></div>
    <div class="modal-actions"><button class="btn" onclick="saveSoupSize()">Save</button></div>`);
}
function saveSoupSize() {
  const name = document.getElementById("ss-name").value.trim();
  if (!name) return;
  const id = newId("sz");
  const price = document.getElementById("ss-price").value.trim();
  const order =
    db.soupSizes.reduce(
      (max, s) => Math.max(max, s.order != null ? s.order : 0),
      0
    ) + 1;
  db.soupSizes.push({ id, name, price, order });
  fsdb
    .collection("soupSizes")
    .doc(id)
    .set({ name, price, order })
    .catch((err) => console.error("Save soup size failed:", err));
  closeModal();
  renderPortalBody();
}
function updateSoupSizeName(id, val) {
  const s = db.soupSizes.find((x) => x.id === id);
  if (!s) return;
  const v = val.trim();
  if (v) s.name = v;
  fsdb
    .collection("soupSizes")
    .doc(id)
    .update({ name: s.name })
    .catch((err) => console.error("Rename soup size failed:", err));
}
function moveSoupSize(id, direction) {
  if (reorderList(db.soupSizes, id, direction, "soupSizes")) renderPortalBody();
}
function updateSoupSizePrice(id, val) {
  const s = db.soupSizes.find((x) => x.id === id);
  if (!s) return;
  s.price = val;
  fsdb
    .collection("soupSizes")
    .doc(id)
    .update({ price: val })
    .catch((err) => console.error("Update soup size failed:", err));
}
function deleteSoupSize(id) {
  if (!confirm("Delete this size?")) return;
  db.soupSizes = db.soupSizes.filter((s) => s.id !== id);
  fsdb
    .collection("soupSizes")
    .doc(id)
    .delete()
    .catch((err) => console.error("Delete soup size failed:", err));
  renderPortalBody();
}
function sourceDatalistHTML() {
  const sources = [...new Set(db.soups.map((s) => s.source).filter(Boolean))];
  return `<datalist id="soup-source-list">${sources
    .map((s) => `<option value="${escHtmlAttr(s)}">`)
    .join("")}</datalist>`;
}
function addSoupFlow() {
  openModal(`<h3>Add Soup</h3>
    <div class="field"><label>Name</label><input type="text" id="sp-name"></div>
    <div class="toggle-row">
      <label><input type="checkbox" id="sp-df"> Dairy Free</label>
      <label><input type="checkbox" id="sp-gf"> Gluten Free</label>
      <label><input type="checkbox" id="sp-v"> Vegetarian</label>
    </div>
    <div class="field"><label>Source (optional)</label><input type="text" id="sp-source" list="soup-source-list">${sourceDatalistHTML()}</div>
    <div class="field"><label>Notes</label><textarea id="sp-notes"></textarea></div>
    <div class="modal-actions"><button class="btn" onclick="saveSoup()">Save</button></div>`);
}
function saveSoup() {
  const name = document.getElementById("sp-name").value.trim();
  if (!name) return;
  const id = newId("s");
  const soup = {
    name,
    df: document.getElementById("sp-df").checked,
    gf: document.getElementById("sp-gf").checked,
    v: document.getElementById("sp-v").checked,
    source: document.getElementById("sp-source").value.trim(),
    notes: document.getElementById("sp-notes").value,
  };
  db.soups.push({ id, ...soup });
  fsdb
    .collection("soups")
    .doc(id)
    .set(soup)
    .catch((err) => console.error("Save soup failed:", err));
  closeModal();
  renderPortalBody();
}
function editSoup(id) {
  const s = db.soups.find((x) => x.id === id);
  openModal(`<h3>Edit Soup</h3>
    <div class="field"><label>Name</label><input type="text" id="sp-name" value="${
      s.name
    }"></div>
    <div class="toggle-row">
      <label><input type="checkbox" id="sp-df" ${
        s.df ? "checked" : ""
      }> Dairy Free</label>
      <label><input type="checkbox" id="sp-gf" ${
        s.gf ? "checked" : ""
      }> Gluten Free</label>
      <label><input type="checkbox" id="sp-v" ${
        s.v ? "checked" : ""
      }> Vegetarian</label>
    </div>
    <div class="field"><label>Source (optional)</label><input type="text" id="sp-source" list="soup-source-list" value="${escHtmlAttr(
      s.source || ""
    )}">${sourceDatalistHTML()}</div>
    <div class="field"><label>Notes</label><textarea id="sp-notes">${
      s.notes || ""
    }</textarea></div>
    <div class="modal-actions"><button class="btn" onclick="updateSoup('${id}')">Save</button></div>`);
}
function updateSoup(id) {
  const s = db.soups.find((x) => x.id === id);
  s.name = document.getElementById("sp-name").value.trim() || s.name;
  s.df = document.getElementById("sp-df").checked;
  s.gf = document.getElementById("sp-gf").checked;
  s.v = document.getElementById("sp-v").checked;
  s.source = document.getElementById("sp-source").value.trim();
  s.notes = document.getElementById("sp-notes").value;
  fsdb
    .collection("soups")
    .doc(id)
    .update({
      name: s.name,
      df: s.df,
      gf: s.gf,
      v: s.v,
      source: s.source,
      notes: s.notes,
    })
    .catch((err) => console.error("Update soup failed:", err));
  closeModal();
  renderPortalBody();
}
function deleteSoup(id) {
  if (!confirm("Delete this soup?")) return;
  db.soups = db.soups.filter((s) => s.id !== id);
  fsdb
    .collection("soups")
    .doc(id)
    .delete()
    .catch((err) => console.error("Delete soup failed:", err));
  renderPortalBody();
}

document.getElementById("portal-body").addEventListener("click", (e) => {
  const cell = e.target.closest("#soup-admin-cal .soup-cell");
  if (cell && cell.dataset.date && session.isMaster)
    openSoupDayPicker(cell.dataset.date);
});
function dateISOHasSoup(dateISO) {
  return !!monthSoupMenu(dateISO.slice(0, 7))[dateISO];
}
function openSoupDayPicker(dateISO, term) {
  term = term || "";
  const t = term.toLowerCase();
  const options = db.soups.filter(
    (s) =>
      (!t || s.name.toLowerCase().includes(t)) &&
      matchesDietFilter(s, soupPickerDietFilter)
  );
  openModal(`<h3>Soup for ${dateISO}</h3>
    <div class="field"><input type="text" id="soup-filter" placeholder="Search soups…" value="${escAttr(
      term
    )}" oninput="openSoupDayPicker('${dateISO}', this.value)"></div>
    <div class="toggle-row" style="margin-bottom:10px">
      <label><input type="checkbox" ${
        soupPickerDietFilter.df ? "checked" : ""
      } onchange="updateSoupPickerDietFilter('${dateISO}','df',this.checked)"> Dairy Free</label>
      <label><input type="checkbox" ${
        soupPickerDietFilter.gf ? "checked" : ""
      } onchange="updateSoupPickerDietFilter('${dateISO}','gf',this.checked)"> Gluten Free</label>
      <label><input type="checkbox" ${
        soupPickerDietFilter.v ? "checked" : ""
      } onchange="updateSoupPickerDietFilter('${dateISO}','v',this.checked)"> Vegetarian</label>
    </div>
    <div class="search-panel-list">
      ${
        options.length
          ? options
              .map(
                (s) =>
                  `<div class="search-panel-row" onclick="setSoupDay('${dateISO}','${
                    s.id
                  }')"><span>${s.name}</span>${diettags(s)}</div>`
              )
              .join("")
          : '<div class="search-panel-row">No matches.</div>'
      }
      ${
        dateISOHasSoup(dateISO)
          ? `<div class="search-panel-row" style="color:var(--red-flag)" onclick="clearSoupDay('${dateISO}')">✕ Clear this day</div>`
          : ""
      }
    </div>`);
  setTimeout(() => {
    const el = document.getElementById("soup-filter");
    if (el) {
      el.focus();
      el.selectionStart = el.selectionEnd = el.value.length;
    }
  }, 0);
}
function setSoupDay(dateISO, soupId) {
  monthSoupMenu(dateISO.slice(0, 7))[dateISO] = soupId;
  fsdb
    .collection("soupMenuDays")
    .doc(dateISO)
    .set({ soupId })
    .catch((err) => console.error("Save soup day failed:", err));
  closeModal();
  renderPortalBody();
}
function clearSoupDay(dateISO) {
  delete monthSoupMenu(dateISO.slice(0, 7))[dateISO];
  fsdb
    .collection("soupMenuDays")
    .doc(dateISO)
    .delete()
    .catch((err) => console.error("Clear soup day failed:", err));
  closeModal();
  renderPortalBody();
}

/* ============================================================
   MEATS & CHEESE (master + Kitchen / Kitchen & Floor employees).
   Three collections:
     - meatCheeseItems  : the catalog (name, brand, price, notes, emoji,
                           availableWeight rollup). availableWeight is the
                           ONLY inventory number customers' Firestore reads
                           can ever see (see firestore.rules) — it's kept
                           in sync by recalcMeatCheeseAvailableWeight()
                           every time a block changes.
     - meatCheeseSlots  : an older manual layout. The staff case no
                           longer reads it. The documents stay in
                           Firestore so nothing already saved is deleted.
     - meatCheeseBlocks : the actual physical pieces (weight, sell-by
                           date, location "case"|"freezer") — staff-only,
                           never exposed to customers.
   ============================================================ */
const MC_SLOTS_PER_ROW = 6;
const MC_CATEGORIES = [
  { id: "meat", label: "Meats", plural: "meats" },
  { id: "cheese", label: "Cheeses", plural: "cheeses" },
];
const MC_SLICE_STYLES = [
  { id: "chipped", label: "Chipped" },
  { id: "shaved", label: "Shaved" },
  { id: "thin", label: "Thin" },
  { id: "medium", label: "Medium" },
  { id: "large", label: "Large" },
  { id: "thick", label: "Thick" },
  { id: "whole", label: "Whole Piece" },
];
const MC_SLICE_BAR_COUNTS = { shaved: 9, thin: 6, medium: 4, large: 3, thick: 2 };
// A little stack-of-slices graphic (bar height = cut thickness) rather than
// a mismatched emoji — "chipped" gets scattered shards, "whole piece" gets
// one solid block, everything else gets N horizontal bars.
function mcSliceIconHTML(styleId, catClass) {
  if (styleId === "whole")
    return `<span class="mc-slice-icon mc-slice-block ${catClass}" aria-hidden="true"></span>`;
  if (styleId === "chipped")
    return `<span class="mc-slice-icon mc-slice-chips ${catClass}" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>`;
  const n = MC_SLICE_BAR_COUNTS[styleId] || 4;
  return `<span class="mc-slice-icon mc-slice-bars ${catClass}" aria-hidden="true">${Array.from(
    { length: n },
    () => "<i></i>"
  ).join("")}</span>`;
}
function mcCatLabel(cat) {
  return (MC_CATEGORIES.find((c) => c.id === cat) || {}).label || cat;
}
function mcCatSingular(cat) {
  return cat === "meat" ? "Meat" : "Cheese";
}
function mcCatalog(cat) {
  return db.meatCheeseItems.filter((i) => i.category === cat);
}
function mcSlotsFor(cat) {
  return db.meatCheeseSlots.filter((s) => s.category === cat);
}
function mcItem(itemId) {
  return db.meatCheeseItems.find((i) => i.id === itemId);
}
function mcCaseBlocksFor(itemId) {
  return db.meatCheeseBlocks.filter(
    (b) => b.itemId === itemId && b.location === "case"
  );
}
function mcGridSlotCount(filledCount) {
  let rows = Math.max(2, Math.ceil(filledCount / MC_SLOTS_PER_ROW));
  if (filledCount > 0 && filledCount % MC_SLOTS_PER_ROW === 0) rows += 1;
  return rows * MC_SLOTS_PER_ROW;
}
function mcFmtLbs(n) {
  if (typeof DeliCounter !== "undefined" && DeliCounter.formatWeight) return DeliCounter.formatWeight(n);
  const v = Math.round((Number(n) || 0) * 1000) / 1000;
  return String(v);
}
function mcFmtDate(iso) {
  if (!iso) return "";
  return fmtShort(new Date(iso + "T00:00"));
}

let mcShowOutOfStock = false;
function mcToggleOutOfStock() {
  mcShowOutOfStock = !mcShowOutOfStock;
  renderPortalBody();
}
function meatCheeseHTML() {
  if (typeof deliMaybeSeed === "function") deliMaybeSeed();
  return `<h2 class="section-title">Meats &amp; Cheese</h2>
    ${typeof deliCounterToolbarHTML === "function" ? deliCounterToolbarHTML() : ""}
    ${mcCaseHTML("meat")}
    ${mcCaseHTML("cheese")}
    ${mcFreezerHTML()}`;
}

/* ---------------- deli case grid ---------------- */
function mcStaffGroups() {
  if (typeof DeliCounter !== "undefined" && DeliCounter.staffCaseGroups) {
    return DeliCounter.staffCaseGroups(db.meatCheeseItems || [], {
      showOutOfStock: mcShowOutOfStock,
    });
  }
  return { meats: [], cheeses: [] };
}
function mcStaffPounds(item) {
  if (!item) return 0;
  if (item.catalog === "counter" || item.lbsOnHand != null) return Number(item.lbsOnHand) || 0;
  return Number(item.availableWeight) || 0;
}
function mcCaseEmptyNote(cat) {
  if (mcShowOutOfStock) {
    return `No ${cat === "meat" ? "meats" : "cheeses"} left besides discontinued items. Manage online deli still has the full list.`;
  }
  return `Nothing in stock here. Show out of stock, or open Manage online deli for the full list.`;
}
function mcCaseHTML(cat) {
  const grouped = mcStaffGroups();
  let body = "";
  if (cat === "meat") {
    body = grouped.meats.length
      ? grouped.meats
          .map(
            (group) => `<div class="mc-freezer-group">
          <h4>${escHtml(group.label)}</h4>
          <div class="mc-grid" style="--mc-cols:${MC_SLOTS_PER_ROW}">${group.items
            .map((item) => mcCatalogTileHTML(item))
            .join("")}</div>
        </div>`
          )
          .join("")
      : `<p class="empty-note">${mcCaseEmptyNote(cat)}</p>`;
  } else {
    body = grouped.cheeses.length
      ? `<div class="mc-grid" style="--mc-cols:${MC_SLOTS_PER_ROW}">${grouped.cheeses
          .map((item) => mcCatalogTileHTML(item))
          .join("")}</div>`
      : `<p class="empty-note">${mcCaseEmptyNote(cat)}</p>`;
  }
  return `<div class="mc-case">
    <div class="mc-case-head">
      <h3>${mcCatLabel(cat)}</h3>
      ${
        canManageOnlineDeli()
          ? `<button class="btn small outline" onclick="manageMeatCheeseItemsFlow('${cat}')">Online menu</button>`
          : ""
      }
    </div>
    ${body}
  </div>`;
}
function mcCatalogTileHTML(item) {
  const cat = item.category === "cheese" ? "cheese" : "meat";
  const hidden = !!item.hiddenOnline;
  const pounds = mcStaffPounds(item);
  const out = !(pounds > 0) && item.inStock !== true;
  let label = "";
  if (hidden) label = "Hidden online";
  else if (out) label = "Out of stock";
  else if (item.catalog === "counter" && typeof deliOnlineLabel === "function") label = deliOnlineLabel(item);
  const mark = typeof deliItemMarkHTML === "function"
    ? deliItemMarkHTML(item)
    : `<span class="mc-tile-emoji">${escHtml(item.emoji || (cat === "meat" ? "🥩" : "🧀"))}</span>`;
  const hasPhoto = mark.indexOf("deli-photo") !== -1;
  return `<button type="button" class="mc-tile mc-tile-filled mc-cat-${cat}${
    hasPhoto ? " has-photo" : ""
  }${hidden ? " mc-tile-hidden" : ""
  }${out && !hidden ? " mc-tile-out" : ""}" onclick="mcTileClick(event,'${cat}','${item.id}')">
    ${mark}
    <span class="mc-tile-name">${escHtml(item.displayName || item.name)}</span>
    <span class="mc-tile-weight">${mcFmtLbs(pounds)} lb</span>
    ${label ? `<span class="mc-tile-online">${escHtml(label)}</span>` : ""}
  </button>`;
}
function mcEmptySlotTileHTML(cat, isNext) {
  return `<button type="button" class="mc-tile mc-tile-empty" ${
    isNext
      ? `onclick="assignMeatCheeseSlotFlow('${cat}')"`
      : "disabled aria-hidden=\"true\""
  }>${isNext ? "+" : ""}</button>`;
}

/* ---- pointer-events drag reorder (works on touch/iPad, not just mouse;
   native HTML5 drag-and-drop is unreliable on iPadOS, which is this app's
   primary device) ---- */
let mcDragState = null; // {cat, slotId, itemId, startX, startY, tile, ghostEl, offsetX, offsetY, width, height}
let mcPointerHandledClick = false;
function mcTilePointerDown(e, cat, slotId, itemId) {
  if (e.pointerType === "mouse" && e.button !== 0) return;
  const tile = e.currentTarget;
  const rect = tile.getBoundingClientRect();
  mcDragState = {
    cat,
    slotId,
    itemId,
    startX: e.clientX,
    startY: e.clientY,
    tile,
    ghostEl: null,
    offsetX: e.clientX - rect.left,
    offsetY: e.clientY - rect.top,
    width: rect.width,
    height: rect.height,
  };
  tile.setPointerCapture(e.pointerId);
  tile.addEventListener("pointermove", mcTilePointerMove);
  tile.addEventListener("pointerup", mcTilePointerUp);
  tile.addEventListener("pointercancel", mcTilePointerUp);
}
function mcTilePointerMove(e) {
  if (!mcDragState) return;
  const st = mcDragState;
  const dx = e.clientX - st.startX,
    dy = e.clientY - st.startY;
  if (!st.ghostEl && Math.hypot(dx, dy) > 8) {
    st.tile.classList.add("mc-tile-dragging");
    const ghost = st.tile.cloneNode(true);
    ghost.classList.add("mc-tile-ghost");
    ghost.style.width = st.width + "px";
    ghost.style.height = st.height + "px";
    document.body.appendChild(ghost);
    st.ghostEl = ghost;
  }
  if (st.ghostEl) {
    st.ghostEl.style.left = e.clientX - st.offsetX + "px";
    st.ghostEl.style.top = e.clientY - st.offsetY + "px";
    document
      .querySelectorAll(".mc-tile-over")
      .forEach((t) => t.classList.remove("mc-tile-over"));
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const overTile =
      el && el.closest(`.mc-tile-filled[data-cat="${st.cat}"]`);
    if (overTile && overTile !== st.tile) overTile.classList.add("mc-tile-over");
  }
}
function mcTilePointerUp(e) {
  if (!mcDragState) return;
  const st = mcDragState;
  st.tile.removeEventListener("pointermove", mcTilePointerMove);
  st.tile.removeEventListener("pointerup", mcTilePointerUp);
  st.tile.removeEventListener("pointercancel", mcTilePointerUp);
  st.tile.classList.remove("mc-tile-dragging");
  document
    .querySelectorAll(".mc-tile-over")
    .forEach((t) => t.classList.remove("mc-tile-over"));
  const moved = !!st.ghostEl;
  if (st.ghostEl) {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const overTile =
      el && el.closest(`.mc-tile-filled[data-cat="${st.cat}"]`);
    if (overTile && overTile.dataset.slotId !== st.slotId) {
      reorderMeatCheeseSlot(st.cat, st.slotId, overTile.dataset.slotId);
    }
    st.ghostEl.remove();
  }
  mcDragState = null;
  if (!moved) {
    mcPointerHandledClick = true;
    openMeatCheeseSlotPopup(st.cat, st.itemId);
    setTimeout(() => {
      mcPointerHandledClick = false;
    }, 0);
  }
}
// Fallback for keyboard activation (Enter/Space on the focused button never
// fires a pointerdown/up pair) — suppressed when the pointer handler above
// already opened the popup for this same interaction.
function mcTileClick(e, cat, itemId) {
  if (mcPointerHandledClick) return;
  openMeatCheeseSlotPopup(cat, itemId);
}
function reorderMeatCheeseSlot(cat, draggedId, targetId) {
  const arr = mcSlotsFor(cat);
  const fromIdx = arr.findIndex((s) => s.id === draggedId);
  const toIdx = arr.findIndex((s) => s.id === targetId);
  if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;
  const [moved] = arr.splice(fromIdx, 1);
  arr.splice(toIdx, 0, moved);
  const batch = fsdb.batch();
  arr.forEach((s, i) => {
    s.order = i;
    batch.set(
      fsdb.collection("meatCheeseSlots").doc(s.id),
      { order: i },
      { merge: true }
    );
  });
  db.meatCheeseSlots.sort(
    (a, b) => (a.order != null ? a.order : 0) - (b.order != null ? b.order : 0)
  );
  batch
    .commit()
    .catch((err) => console.error("Reorder meat/cheese slots failed:", err));
  renderPortalBody();
}
function assignMeatCheeseSlotFlow(cat) {
  const assignedIds = new Set(mcSlotsFor(cat).map((s) => s.itemId));
  const options = mcCatalog(cat).filter((i) => !assignedIds.has(i.id));
  openModal(`<h3>Stock a ${mcCatSingular(cat)} Slot</h3>
    <div class="search-panel-list" style="max-height:320px">
      ${
        options.length
          ? options
              .map(
                (i) =>
                  `<div class="search-panel-row" onclick="saveAssignMeatCheeseSlot('${cat}','${
                    i.id
                  }')"><span>${escHtml(i.emoji || "")} ${escHtml(
                    i.name
                  )}</span>${
                    i.brand
                      ? `<span style="font-size:12px;color:var(--ink-soft)">${escHtml(
                          i.brand
                        )}</span>`
                      : ""
                  }</div>`
              )
              .join("")
          : `<div class="search-panel-row">${
              session.isMaster
                ? "No more catalog items to add — create one first."
                : "No catalog items available — ask the master account to add one."
            }</div>`
      }
    </div>
    <div class="modal-actions">${
      session.isMaster
        ? `<button class="btn outline" onclick="newMeatCheeseItemFlow('${cat}',true)">+ New Item</button>`
        : ""
    }<button class="btn outline" onclick="closeModal()">Cancel</button></div>`);
}
function saveAssignMeatCheeseSlot(cat, itemId) {
  const id = newId("mcs");
  const order = mcSlotsFor(cat).length;
  const payload = { category: cat, itemId, order };
  db.meatCheeseSlots.push({ id, ...payload });
  fsdb
    .collection("meatCheeseSlots")
    .doc(id)
    .set(payload)
    .catch((err) => console.error("Assign meat/cheese slot failed:", err));
  closeModal();
  renderPortalBody();
}
function ensureMeatCheeseSlotForItem(itemId) {
  const item = mcItem(itemId);
  if (!item || db.meatCheeseSlots.some((s) => s.itemId === itemId)) return;
  const id = newId("mcs");
  const order = mcSlotsFor(item.category).length;
  const payload = { category: item.category, itemId, order };
  db.meatCheeseSlots.push({ id, ...payload });
  fsdb
    .collection("meatCheeseSlots")
    .doc(id)
    .set(payload)
    .catch((err) => console.error("Create meat/cheese slot failed:", err));
}

/* ---------------- catalog management (master only) ---------------- */
function manageMeatCheeseItemsFlow(cat) {
  if (typeof deliManageCatalog === "function") {
    deliManageCatalog(cat);
    return;
  }
  const items = mcCatalog(cat);
  openModal(`<h3>Manage ${mcCatLabel(cat)}</h3>
    <div class="search-panel-list" style="max-height:340px">
      ${
        items.length
          ? items
              .map(
                (i) => `<div class="search-panel-row" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px">
          <span>${escHtml(i.emoji || "")} <strong>${escHtml(i.name)}</strong>${
                  i.brand
                    ? ` <span style="font-size:12px;color:var(--ink-soft)">${escHtml(
                        i.brand
                      )}</span>`
                    : ""
                }${
                  i.price
                    ? ` <span style="font-size:12px;color:var(--terracotta)">$${escHtml(
                        i.price
                      )}/lb</span>`
                    : ""
                }</span>
          <span><button class="btn small outline" onclick="editMeatCheeseItemFlow('${
            i.id
          }')">Edit</button> <button class="btn small danger" onclick="deleteMeatCheeseItemFlow('${
                  i.id
                }')">Delete</button></span>
        </div>`
              )
              .join("")
          : '<div class="search-panel-row">No items yet.</div>'
      }
    </div>
    <div class="modal-actions"><button class="btn outline" onclick="closeModal()">Close</button><button class="btn" onclick="newMeatCheeseItemFlow('${cat}',false)">+ New Item</button></div>`);
}
function newMeatCheeseItemFlow(cat, returnToAssign) {
  openModal(`<h3>New ${mcCatSingular(cat)}</h3>
    <div class="field"><label>Item Name</label><input type="text" id="mci-name"></div>
    <div class="field"><label>Brand</label><input type="text" id="mci-brand"></div>
    <div class="field"><label>Price ($/lb)</label><input type="text" id="mci-price"></div>
    <div class="field"><label>Emoji</label><input type="text" id="mci-emoji" maxlength="16" style="font-size:24px;text-align:center" placeholder="${
      cat === "meat" ? "🥩" : "🧀"
    }"></div>
    <div class="field"><label>Notes</label><textarea id="mci-notes"></textarea></div>
    <p id="mci-emoji-error" style="color:var(--red-flag);font-size:12.5px;display:none">Please enter exactly one emoji (or leave it blank).</p>
    <div class="modal-actions"><button class="btn" onclick="saveNewMeatCheeseItem('${cat}',${
    returnToAssign ? "true" : "false"
  })">Save</button></div>`);
}
function saveNewMeatCheeseItem(cat, returnToAssign) {
  const name = document.getElementById("mci-name").value.trim();
  if (!name) return;
  const emoji = document.getElementById("mci-emoji").value.trim();
  if (emoji && !isSingleEmoji(emoji)) {
    document.getElementById("mci-emoji-error").style.display = "block";
    return;
  }
  const id = newId("mci");
  const priceText = document.getElementById("mci-price").value.trim();
  const pricePerLb = Number(priceText);
  const payload = {
    category: cat,
    name,
    displayName: name,
    displayNameCustom: true,
    brand: document.getElementById("mci-brand").value.trim(),
    price: priceText,
    pricePerLb: isFinite(pricePerLb) && pricePerLb >= 0 ? Math.round(pricePerLb * 100) / 100 : 0,
    notes: document.getElementById("mci-notes").value.trim(),
    emoji,
    availableWeight: 0,
    catalog: "counter",
    lbsOnHand: 0,
    inStock: false,
    availability: "out",
    discontinued: false,
    posSource: "manual",
    toastItemId: "",
    sku: "",
    toastName: "",
    meatType: cat === "meat" && typeof DeliCounter !== "undefined" ? DeliCounter.detectMeatType(name) : "",
    meatTypeEdited: false,
  };
  db.meatCheeseItems.push({ id, ...payload });
  fsdb
    .collection("meatCheeseItems")
    .doc(id)
    .set(payload)
    .catch((err) => console.error("Save meat/cheese item failed:", err));
  closeModal();
  if (returnToAssign) assignMeatCheeseSlotFlow(cat);
  else manageMeatCheeseItemsFlow(cat);
  renderPortalBody();
}
function editMeatCheeseItemFlow(itemId) {
  if (typeof deliEditItem === "function") {
    deliEditItem(itemId);
    return;
  }
  const item = mcItem(itemId);
  if (!item) return;
  openModal(`<h3>Edit ${mcCatSingular(item.category)}</h3>
    <div class="field"><label>Item Name</label><input type="text" id="mci-name" value="${escHtmlAttr(
      item.name
    )}"></div>
    <div class="field"><label>Brand</label><input type="text" id="mci-brand" value="${escHtmlAttr(
      item.brand || ""
    )}"></div>
    <div class="field"><label>Price ($/lb)</label><input type="text" id="mci-price" value="${escHtmlAttr(
      item.price || ""
    )}"></div>
    <div class="field"><label>Emoji</label><input type="text" id="mci-emoji" maxlength="16" style="font-size:24px;text-align:center" value="${escHtmlAttr(
      item.emoji || ""
    )}"></div>
    <div class="field"><label>Notes</label><textarea id="mci-notes">${
      item.notes || ""
    }</textarea></div>
    <p id="mci-emoji-error" style="color:var(--red-flag);font-size:12.5px;display:none">Please enter exactly one emoji (or leave it blank).</p>
    <div class="modal-actions">
      <button class="btn danger" onclick="deleteMeatCheeseItemFlow('${itemId}')">Delete</button>
      <button class="btn" onclick="saveMeatCheeseItem('${itemId}')">Save</button>
    </div>`);
}
function saveMeatCheeseItem(itemId) {
  const item = mcItem(itemId);
  if (!item) return;
  const name = document.getElementById("mci-name").value.trim();
  if (!name) return;
  const emoji = document.getElementById("mci-emoji").value.trim();
  if (emoji && !isSingleEmoji(emoji)) {
    document.getElementById("mci-emoji-error").style.display = "block";
    return;
  }
  item.name = name;
  item.brand = document.getElementById("mci-brand").value.trim();
  item.price = document.getElementById("mci-price").value.trim();
  item.notes = document.getElementById("mci-notes").value.trim();
  item.emoji = emoji;
  fsdb
    .collection("meatCheeseItems")
    .doc(itemId)
    .update({
      name: item.name,
      brand: item.brand,
      price: item.price,
      notes: item.notes,
      emoji: item.emoji,
    })
    .catch((err) => console.error("Update meat/cheese item failed:", err));
  closeModal();
  renderPortalBody();
}
function deleteMeatCheeseItemFlow(itemId) {
  const item = mcItem(itemId);
  if (!item) return;
  if (
    !confirm(
      `Delete "${item.name}" entirely? This also removes its case slot and every tracked piece (case and freezer) for it.`
    )
  )
    return;
  const batch = fsdb.batch();
  db.meatCheeseSlots
    .filter((s) => s.itemId === itemId)
    .forEach((s) => batch.delete(fsdb.collection("meatCheeseSlots").doc(s.id)));
  db.meatCheeseBlocks
    .filter((b) => b.itemId === itemId)
    .forEach((b) => batch.delete(fsdb.collection("meatCheeseBlocks").doc(b.id)));
  batch.delete(fsdb.collection("meatCheeseItems").doc(itemId));
  batch
    .commit()
    .catch((err) => console.error("Delete meat/cheese item failed:", err));
  db.meatCheeseItems = db.meatCheeseItems.filter((i) => i.id !== itemId);
  db.meatCheeseSlots = db.meatCheeseSlots.filter((s) => s.itemId !== itemId);
  db.meatCheeseBlocks = db.meatCheeseBlocks.filter((b) => b.itemId !== itemId);
  closeModal();
  renderPortalBody();
}

/* ---------------- block popup: the physical pieces in one slot ---------------- */
function openMeatCheeseSlotPopup(cat, itemId) {
  const item = mcItem(itemId);
  if (!item) return;
  const blocks = mcCaseBlocksFor(itemId)
    .slice()
    .sort((a, b) => (a.sellByDate || "9999-99-99").localeCompare(b.sellByDate || "9999-99-99"));
  const totalWeight = blocks.reduce((s, b) => s + (b.weightCurrent || 0), 0);
  const canEdit = typeof canEditOnlineDeli === "function" && canEditOnlineDeli();
  const hidden = !!item.hiddenOnline;
  const discontinued = typeof DeliCounter !== "undefined" && DeliCounter.availabilityOf(item) === "discontinued";
  const onlineLine = hidden
    ? "Hidden from the customer site."
    : discontinued
      ? "Discontinued. It stays off the website."
      : "On the customer site while it is in stock.";
  openModal(`<h3>${escHtml(item.displayName || item.name)}</h3>
    <p style="font-size:12.5px;color:var(--ink-soft);margin:-6px 0 10px">${escHtml(onlineLine)} Hide online takes it off the website. The pieces below are only the physical case.${
      item.brand ? " " + escHtml(item.brand) + "." : ""
    } ${mcFmtLbs(totalWeight)} lb in the case.</p>
    ${
      canEdit
        ? `<div class="modal-actions">
        <button type="button" class="btn" onclick="deliEditItem('${itemId}')">Edit online item</button>
        ${
          hidden
            ? `<button type="button" class="btn outline" onclick="deliShowOnline('${itemId}')">Show on the website</button>`
            : `<button type="button" class="btn outline" onclick="deliAskHide('${itemId}')">Hide online</button>`
        }
        <button type="button" class="btn outline" onclick="deliAskDiscontinue('${itemId}')">${discontinued ? "Restore" : "Discontinue"}</button>
      </div>
      <div id="deli-confirm-slot" class="deli-confirm" hidden></div>`
        : `<p class="mc-public-intro">A manager takes items off the website.</p>`
    }
    <div class="mc-block-row">
      ${blocks.map((b) => mcBlockTileHTML(b)).join("")}
      <button type="button" class="mc-block-tile mc-block-add" onclick="addMeatCheeseBlockFlow('${itemId}')">+ Add</button>
    </div>
    <div class="modal-actions"><button class="btn outline" onclick="closeModal()">Close</button></div>`);
}
function mcBlockTileHTML(b) {
  const pct = b.weightInitial
    ? Math.max(0, Math.min(100, (b.weightCurrent / b.weightInitial) * 100))
    : 100;
  return `<button type="button" class="mc-block-tile mc-cat-${
    b.category
  }" onclick="editMeatCheeseBlockFlow('${b.id}')">
    <span class="mc-block-fill" style="height:${pct}%"></span>
    <span class="mc-block-weight">${mcFmtLbs(b.weightCurrent)} lb</span>
  </button>`;
}
function addMeatCheeseBlockFlow(itemId) {
  const item = mcItem(itemId);
  if (!item) return;
  openModal(`<h3>Add ${escHtml(item.name)}</h3>
    <div class="field"><label>Weight (lb)</label><input type="number" step="0.01" min="0.01" id="mcb-weight"></div>
    <div class="field"><label>Sell-By Date</label><input type="date" id="mcb-sellby"></div>
    <div class="modal-actions"><button class="btn outline" onclick="openMeatCheeseSlotPopup('${
      item.category
    }','${itemId}')">Cancel</button><button class="btn" onclick="saveNewMeatCheeseBlock('${itemId}')">Add</button></div>`);
  setTimeout(() => {
    const el = document.getElementById("mcb-weight");
    if (el) el.focus();
  }, 0);
}
function saveNewMeatCheeseBlock(itemId) {
  const item = mcItem(itemId);
  if (!item) return;
  const weight = parseFloat(document.getElementById("mcb-weight").value);
  const sellBy = document.getElementById("mcb-sellby").value;
  if (!weight || weight <= 0) {
    alert("Enter a weight greater than 0.");
    return;
  }
  const id = newId("mcb");
  const payload = {
    itemId,
    category: item.category,
    weightInitial: weight,
    weightCurrent: weight,
    sellByDate: sellBy,
    location: "case",
    dateAdded: isoDate(new Date()),
  };
  db.meatCheeseBlocks.push({ id, ...payload });
  fsdb
    .collection("meatCheeseBlocks")
    .doc(id)
    .set(payload)
    .catch((err) => console.error("Add meat/cheese block failed:", err));
  recalcMeatCheeseAvailableWeight(itemId);
  openMeatCheeseSlotPopup(item.category, itemId);
  renderPortalBody();
}
function editMeatCheeseBlockFlow(blockId) {
  const b = db.meatCheeseBlocks.find((x) => x.id === blockId);
  if (!b) return;
  const item = mcItem(b.itemId);
  openModal(`<h3>${escHtml((item && item.name) || "Block")}</h3>
    <div class="field"><label>Weight remaining (lb)</label><input type="number" step="0.01" min="0" id="mcb-edit-weight" value="${
      b.weightCurrent
    }"></div>
    <p style="font-size:12px;color:var(--ink-soft)">Added at ${mcFmtLbs(
      b.weightInitial
    )} lb${b.dateAdded ? " on " + mcFmtDate(b.dateAdded) : ""}.</p>
    <div class="field"><label>Sell-By Date</label><input type="date" id="mcb-edit-sellby" value="${
      b.sellByDate || ""
    }"></div>
    <div class="modal-actions">
      <button class="btn danger" onclick="deleteMeatCheeseBlockFlow('${blockId}')">Delete</button>
      <button class="btn outline" onclick="moveMeatCheeseBlock('${blockId}','${
    b.location === "case" ? "freezer" : "case"
  }')">${b.location === "case" ? "Move to Freezer" : "Move to Case"}</button>
      <button class="btn" onclick="saveMeatCheeseBlockWeight('${blockId}')">Save</button>
    </div>`);
}
function saveMeatCheeseBlockWeight(blockId) {
  const b = db.meatCheeseBlocks.find((x) => x.id === blockId);
  if (!b) return;
  const newWeight = parseFloat(document.getElementById("mcb-edit-weight").value);
  const sellBy = document.getElementById("mcb-edit-sellby").value;
  if (isNaN(newWeight) || newWeight < 0) {
    alert("Enter a valid weight.");
    return;
  }
  if (
    newWeight > b.weightCurrent &&
    !confirm(
      `That's more than what's currently on record (${mcFmtLbs(
        b.weightCurrent
      )} lb). Are you sure this is correct?`
    )
  )
    return;
  b.weightCurrent = newWeight;
  b.sellByDate = sellBy;
  fsdb
    .collection("meatCheeseBlocks")
    .doc(blockId)
    .update({ weightCurrent: newWeight, sellByDate: sellBy })
    .catch((err) => console.error("Update meat/cheese block failed:", err));
  recalcMeatCheeseAvailableWeight(b.itemId);
  closeModal();
  renderPortalBody();
}
function moveMeatCheeseBlock(blockId, newLocation) {
  const b = db.meatCheeseBlocks.find((x) => x.id === blockId);
  if (!b) return;
  b.location = newLocation;
  fsdb
    .collection("meatCheeseBlocks")
    .doc(blockId)
    .update({ location: newLocation })
    .catch((err) => console.error("Move meat/cheese block failed:", err));
  if (newLocation === "case") ensureMeatCheeseSlotForItem(b.itemId);
  recalcMeatCheeseAvailableWeight(b.itemId);
  closeModal();
  renderPortalBody();
}
function deleteMeatCheeseBlockFlow(blockId) {
  const b = db.meatCheeseBlocks.find((x) => x.id === blockId);
  if (!b) return;
  if (!confirm("Delete this piece? This can't be undone.")) return;
  db.meatCheeseBlocks = db.meatCheeseBlocks.filter((x) => x.id !== blockId);
  fsdb
    .collection("meatCheeseBlocks")
    .doc(blockId)
    .delete()
    .catch((err) => console.error("Delete meat/cheese block failed:", err));
  recalcMeatCheeseAvailableWeight(b.itemId);
  closeModal();
  renderPortalBody();
}
function recalcMeatCheeseAvailableWeight(itemId) {
  const item = mcItem(itemId);
  if (!item) return;
  const total = mcCaseBlocksFor(itemId).reduce(
    (s, b) => s + (b.weightCurrent || 0),
    0
  );
  const rounded = Math.round(total * 100) / 100;
  item.availableWeight = rounded;
  fsdb
    .collection("meatCheeseItems")
    .doc(itemId)
    .update({ availableWeight: rounded })
    .catch((err) =>
      console.error("Update meat/cheese available weight failed:", err)
    );
}

/* ---------------- freezer: auto-sorted by soonest sell-by date ---------------- */
function mcFreezerHTML() {
  const groups = MC_CATEGORIES.map((c) => {
    const blocks = db.meatCheeseBlocks
      .filter((b) => b.category === c.id && b.location === "freezer")
      .slice()
      .sort((a, b) =>
        (a.sellByDate || "9999-99-99").localeCompare(b.sellByDate || "9999-99-99")
      );
    return { cat: c, blocks };
  });
  return `<div class="mc-case mc-freezer">
    <div class="mc-case-head"><h3>❄️ Freezer</h3></div>
    ${groups
      .map(
        (g) => `<div class="mc-freezer-group">
        <h4>${g.cat.label}</h4>
        ${
          g.blocks.length
            ? `<div class="mc-grid" style="--mc-cols:${MC_SLOTS_PER_ROW}">${g.blocks
                .map((b) => mcFreezerTileHTML(b))
                .join("")}</div>`
            : '<p class="empty-note">Nothing in the freezer.</p>'
        }
      </div>`
      )
      .join("")}
  </div>`;
}
function mcFreezerTileHTML(b) {
  const item = mcItem(b.itemId);
  return `<button type="button" class="mc-tile mc-tile-filled mc-cat-${
    b.category
  }" onclick="editMeatCheeseBlockFlow('${b.id}')">
    <span class="mc-tile-emoji">${escHtml(
      (item && item.emoji) || (b.category === "meat" ? "🥩" : "🧀")
    )}</span>
    ${
      b.sellByDate
        ? `<span class="mc-tile-date">${mcFmtDate(b.sellByDate)}</span>`
        : ""
    }
    <span class="mc-tile-name">${escHtml((item && item.name) || "")}</span>
    <span class="mc-tile-weight">${mcFmtLbs(b.weightCurrent)} lb</span>
  </button>`;
}

/* ---------------- customer-facing public section + ordering ---------------- */
function renderMeatCheesePublic() {
  try {
    if (typeof deliRenderPublicLists === "function") {
      deliRenderPublicLists();
      return;
    }
  } catch (err) {
    console.error("Meats & cheese public render failed:", err);
  }
  const el = document.getElementById("mc-public-case");
  if (el) el.innerHTML = '<p class="empty-note">Nothing available right now.</p>';
}
function mcPublicTileHTML(item) {
  return `<div class="mc-public-tile mc-cat-${
    item.category
  }" onclick="openMeatCheeseOrderModal('${item.id}')">
    <span class="mc-tile-emoji">${escHtml(
      item.emoji || (item.category === "meat" ? "🥩" : "🧀")
    )}</span>
    <div class="mc-public-tile-info">
      <strong>${escHtml(item.name)}</strong>${
    item.brand
      ? ` <span class="mc-public-brand">${escHtml(item.brand)}</span>`
      : ""
  }
      <div class="mc-public-tile-sub">${mcFmtLbs(
        item.availableWeight
      )} lb available${item.price ? ` · $${escHtml(item.price)}/lb` : ""}</div>
    </div>
  </div>`;
}
function openMeatCheeseOrderPickerModal() {
  if (typeof deliOpenGroupedPicker === "function") {
    deliOpenGroupedPicker();
    return;
  }
  const mcStatus = publicSectionStatus(["meatCheeseItems"]);
  if (mcStatus === "loading") {
    openModal(`<h3>Order Meat &amp; Cheese</h3>
      ${marketLoadingHTML("Loading Meats & Cheese")}
      <div class="modal-actions"><button class="btn outline" onclick="closeModal()">Close</button></div>`);
    return;
  }
  if (mcStatus === "error") {
    openModal(`<h3>Order Meat &amp; Cheese</h3>
      ${marketErrorHTML(
        "Couldn't load meats and cheese. Check your connection and refresh."
      )}
      <div class="modal-actions"><button class="btn outline" onclick="closeModal()">Close</button></div>`);
    return;
  }
  const available = db.meatCheeseItems.filter((i) => i.availableWeight > 0);
  openModal(`<h3>Order Meat &amp; Cheese</h3>
    <div class="search-panel-list" style="max-height:340px">
      ${
        available.length
          ? available
              .map(
                (i) =>
                  `<div class="search-panel-row" onclick="openMeatCheeseOrderModal('${
                    i.id
                  }')"><span>${escHtml(i.emoji || "")} ${escHtml(
                    i.name
                  )}</span><span style="font-size:12px;color:var(--ink-soft)">${mcFmtLbs(
                    i.availableWeight
                  )} lb</span></div>`
              )
              .join("")
          : '<div class="search-panel-row">Nothing available right now — check back soon.</div>'
      }
    </div>
    <div class="modal-actions"><button class="btn outline" onclick="closeModal()">Close</button></div>`);
}
let mcOrderState = null; // {itemId, weightLbs, sliceStyle, wholePieceBlockId, pickingWhole}
function openMeatCheeseOrderModal(itemId) {
  const item = mcItem(itemId);
  if (!item) return;
  if (item.catalog === "counter" && typeof deliOpenItem === "function") {
    deliOpenItem(itemId);
    return;
  }
  mcOrderState = {
    itemId,
    weightLbs: "",
    sliceStyle: null,
    wholePieceBlockId: null,
    pickingWhole: false,
  };
  renderMeatCheeseOrderModal();
}
function renderMeatCheeseOrderModal() {
  const st = mcOrderState;
  if (!st) return;
  const item = mcItem(st.itemId);
  if (!item) {
    closeModal();
    return;
  }
  const catClass = `mc-cat-${item.category}`;

  if (st.pickingWhole) {
    const blocks = mcCaseBlocksFor(item.id).filter((b) => b.weightCurrent > 0);
    openModal(`<h3>Choose a Whole Piece</h3>
      <p style="font-size:12.5px;color:var(--ink-soft)">${escHtml(
        item.name
      )} — pick the piece you'd like. You'll get the whole thing at its current weight.</p>
      <div class="search-panel-list" style="max-height:300px">
        ${
          blocks.length
            ? blocks
                .map(
                  (b) =>
                    `<div class="search-panel-row" onclick="pickMeatCheeseWholeBlock('${
                      b.id
                    }')"><span>Piece — ${mcFmtLbs(
                      b.weightCurrent
                    )} lb</span></div>`
                )
                .join("")
            : '<div class="search-panel-row">No whole pieces available right now — pick a different style.</div>'
        }
      </div>
      <div class="modal-actions"><button class="btn outline" onclick="mcOrderState.pickingWhole=false;renderMeatCheeseOrderModal()">Back</button></div>`);
    return;
  }

  const canAdd = st.sliceStyle && parseFloat(st.weightLbs) > 0;
  openModal(`<h3>${escHtml(item.emoji || "")} ${escHtml(item.name)}</h3>
    <p style="font-size:12.5px;color:var(--ink-soft);margin:-6px 0 10px">${mcFmtLbs(
      item.availableWeight
    )} lb available${item.price ? ` · $${escHtml(item.price)}/lb` : ""}</p>
    <div class="field">
      <label>Amount (lb)</label>
      <input type="number" step="0.1" min="0.1" id="mco-weight" value="${escHtmlAttr(
        String(st.weightLbs)
      )}" ${
    st.sliceStyle === "whole" ? "readonly" : ""
  } oninput="mcOrderState.weightLbs=this.value;renderMeatCheeseOrderModalButtonsOnly()">
    </div>
    <div class="field">
      <label>Slice Style</label>
      <div class="mc-slice-grid">
        ${MC_SLICE_STYLES.filter((s) => item.category !== "cheese" || s.id !== "shaved").map(
          (s) =>
            `<button type="button" class="mc-slice-btn ${
              st.sliceStyle === s.id ? "is-on" : ""
            }" onclick="pickMeatCheeseSliceStyle('${s.id}')">${mcSliceIconHTML(
              s.id,
              catClass
            )}<span>${s.label}</span></button>`
        ).join("")}
      </div>
    </div>
    ${
      st.sliceStyle === "whole" && st.wholePieceBlockId
        ? `<p style="font-size:12.5px;color:var(--ink-soft)">Whole piece selected — ${mcFmtLbs(
            st.weightLbs
          )} lb.</p>`
        : ""
    }
    <div class="modal-actions"><button class="btn outline" onclick="mcOrderState=null;closeModal()">Cancel</button><button class="btn" id="mco-add-btn" ${
    canAdd ? "" : "disabled"
  } onclick="confirmAddMeatCheeseToCart()">Add to Cart</button></div>`);
}
// Typing a weight shouldn't re-render the whole modal (loses focus/cursor
// position in the input) — just flip the Add button's disabled state.
function renderMeatCheeseOrderModalButtonsOnly() {
  const st = mcOrderState;
  const btn = document.getElementById("mco-add-btn");
  if (!st || !btn) return;
  btn.disabled = !(st.sliceStyle && parseFloat(st.weightLbs) > 0);
}
function pickMeatCheeseSliceStyle(styleId) {
  if (!mcOrderState) return;
  mcOrderState.sliceStyle = styleId;
  if (styleId === "whole") {
    mcOrderState.pickingWhole = true;
    mcOrderState.wholePieceBlockId = null;
    mcOrderState.weightLbs = "";
  } else {
    mcOrderState.wholePieceBlockId = null;
  }
  renderMeatCheeseOrderModal();
}
function pickMeatCheeseWholeBlock(blockId) {
  const b = db.meatCheeseBlocks.find((x) => x.id === blockId);
  if (!b || !mcOrderState) return;
  mcOrderState.wholePieceBlockId = blockId;
  mcOrderState.weightLbs = String(b.weightCurrent);
  mcOrderState.pickingWhole = false;
  renderMeatCheeseOrderModal();
}
function confirmAddMeatCheeseToCart() {
  const st = mcOrderState;
  if (!st) return;
  const item = mcItem(st.itemId);
  const weight = parseFloat(st.weightLbs);
  if (!item || !st.sliceStyle || !weight || weight <= 0) return;
  if (
    st.sliceStyle !== "whole" &&
    weight > item.availableWeight &&
    !confirm(
      `Only ${mcFmtLbs(
        item.availableWeight
      )} lb is currently showing as available. Add this order anyway?`
    )
  )
    return;
  const styleLabel =
    (MC_SLICE_STYLES.find((s) => s.id === st.sliceStyle) || {}).label ||
    st.sliceStyle;
  orderCart.push({
    kind: "meatcheese",
    itemId: item.id,
    name: `${mcCatSingular(item.category)}: ${item.name}`,
    sliceStyle: st.sliceStyle,
    sliceStyleLabel: styleLabel,
    weightLbs: weight,
    wholePieceBlockId: st.wholePieceBlockId || null,
    qty: 1,
    note: "",
  });
  mcOrderState = null;
  closeModal();
  renderPublicCartWidget();
}

/* ---------------- stock allocation on order fulfillment ----------------
   Stock is only ever adjusted at the moment staff mark a meatcheese order
   line "done" in the Orders tab (toggleOrderItemDone) — never when the
   order is placed. A whole-piece line removes that exact block; a loose
   weight is drawn FIFO off the case blocks with the soonest sell-by date,
   deleting any block it empties. Every amount taken is recorded on the
   line itself (stockAllocations) so unmarking "done" restores precisely
   what was taken — recreating a deleted block if it hasn't been reused for
   something else since. ---------------------------------------------- */
function allocateMeatCheeseStock(item) {
  const allocations = [];
  if (item.wholePieceBlockId) {
    const b = db.meatCheeseBlocks.find(
      (x) => x.id === item.wholePieceBlockId && x.location === "case"
    );
    if (b) {
      allocations.push({
        blockId: b.id,
        weightTaken: b.weightCurrent,
        blockSnapshot: {
          itemId: b.itemId,
          category: b.category,
          weightInitial: b.weightInitial,
          sellByDate: b.sellByDate,
          dateAdded: b.dateAdded,
        },
      });
      db.meatCheeseBlocks = db.meatCheeseBlocks.filter((x) => x.id !== b.id);
      fsdb
        .collection("meatCheeseBlocks")
        .doc(b.id)
        .delete()
        .catch((err) =>
          console.error("Deduct meat/cheese whole piece failed:", err)
        );
    } else {
      alert(
        `The exact piece for "${item.name}" isn't in the case anymore — stock wasn't adjusted automatically. Check Meats & Cheese and update it by hand if needed.`
      );
    }
  } else {
    const blocks = mcCaseBlocksFor(item.itemId)
      .slice()
      .sort((a, b) =>
        (a.sellByDate || "9999-99-99").localeCompare(b.sellByDate || "9999-99-99")
      );
    let remaining = item.weightLbs;
    blocks.forEach((b) => {
      if (remaining <= 0) return;
      const take = Math.min(remaining, b.weightCurrent);
      if (take <= 0) return;
      allocations.push({
        blockId: b.id,
        weightTaken: take,
        blockSnapshot: {
          itemId: b.itemId,
          category: b.category,
          weightInitial: b.weightInitial,
          sellByDate: b.sellByDate,
          dateAdded: b.dateAdded,
        },
      });
      const newWeight = Math.round((b.weightCurrent - take) * 100) / 100;
      remaining = Math.round((remaining - take) * 100) / 100;
      if (newWeight <= 0) {
        db.meatCheeseBlocks = db.meatCheeseBlocks.filter((x) => x.id !== b.id);
        fsdb
          .collection("meatCheeseBlocks")
          .doc(b.id)
          .delete()
          .catch((err) => console.error("Deduct meat/cheese stock failed:", err));
      } else {
        b.weightCurrent = newWeight;
        fsdb
          .collection("meatCheeseBlocks")
          .doc(b.id)
          .update({ weightCurrent: newWeight })
          .catch((err) => console.error("Deduct meat/cheese stock failed:", err));
      }
    });
    if (remaining > 0.001) {
      alert(
        `Only ${mcFmtLbs(
          item.weightLbs - remaining
        )} lb of "${item.name}" was available to deduct automatically (${mcFmtLbs(
          remaining
        )} lb short). Check Meats & Cheese and update stock by hand if needed.`
      );
    }
  }
  item.stockAllocations = allocations;
  recalcMeatCheeseAvailableWeight(item.itemId);
}
function restoreMeatCheeseStock(item) {
  (item.stockAllocations || []).forEach((a) => {
    const b = db.meatCheeseBlocks.find((x) => x.id === a.blockId);
    if (b) {
      const newWeight = Math.round((b.weightCurrent + a.weightTaken) * 100) / 100;
      b.weightCurrent = newWeight;
      fsdb
        .collection("meatCheeseBlocks")
        .doc(b.id)
        .update({ weightCurrent: newWeight })
        .catch((err) => console.error("Restore meat/cheese stock failed:", err));
    } else {
      const snap = a.blockSnapshot || {};
      const restored = {
        id: a.blockId,
        itemId: snap.itemId || item.itemId,
        category: snap.category || "meat",
        weightInitial: snap.weightInitial != null ? snap.weightInitial : a.weightTaken,
        weightCurrent: a.weightTaken,
        sellByDate: snap.sellByDate || "",
        location: "case",
        dateAdded: snap.dateAdded || isoDate(new Date()),
      };
      db.meatCheeseBlocks.push(restored);
      const { id, ...payload } = restored;
      fsdb
        .collection("meatCheeseBlocks")
        .doc(id)
        .set(payload)
        .catch((err) => console.error("Restore meat/cheese block failed:", err));
    }
  });
  recalcMeatCheeseAvailableWeight(item.itemId);
  item.stockAllocations = null;
}

/* ============================================================
   PUBLISHING (master only) — auto-generates square images for posting
   elsewhere: this week's Deli Menu + Soup, a Weekly Soup Menu on its own,
   and a Monthly Soup Menu. Coffee Bar and Produce Deals are intentionally
   left out of the deli poster: neither is a week-specific menu. Each
   poster is built as real DOM (reusing the ledger/newspaper CSS directly)
   and rasterized client-side with html2canvas, rather than hand-drawn on
   a <canvas> — that way it never drifts from the site's own look.
   ============================================================ */
function publishingHTML() {
  const weekKey = weekKeyOf(startOfWeekMonday(new Date()));
  const today = new Date();
  const monthKey = `${today.getFullYear()}-${pad(today.getMonth() + 1)}`;
  return `<h2 class="section-title">Publishing</h2>
    <p class="pub-intro">Generates square images styled to match the site, ready to download and post.</p>

    <h3 class="pub-section-title">This Week's Menu</h3>
    <p class="pub-note">Deli Menu + Soup of the Day. Coffee Bar and Produce Deals aren't week-specific menus, so they're left off — say so if you'd like either added.</p>
    <div class="pub-stage"><div id="pub-poster-deli" class="pub-poster"></div></div>
    <div class="pub-actions"><button class="btn" onclick="downloadPosterImage('pub-poster-deli','grounded-weekly-menu-${weekKey}')">Download Image</button></div>

    <h3 class="pub-section-title">Weekly Soup Menu</h3>
    <div class="pub-stage"><div id="pub-poster-soup-week" class="pub-poster"></div></div>
    <div class="pub-actions"><button class="btn" onclick="downloadPosterImage('pub-poster-soup-week','grounded-soup-week-${weekKey}')">Download Image</button></div>

    <h3 class="pub-section-title">Monthly Soup Menu</h3>
    <div class="pub-stage"><div id="pub-poster-soup-month" class="pub-poster"></div></div>
    <div class="pub-actions"><button class="btn" onclick="downloadPosterImage('pub-poster-soup-month','grounded-soup-month-${monthKey}')">Download Image</button></div>

    <p class="pub-note">Text shrinks on its own to fit a busy week or month in. If a square is still too dense once posted, trim a couple of items, or ask for a multi-image version that spreads the menu across a few squares.</p>`;
}
function renderPublishingPoster() {
  renderPosterInto("pub-poster-deli", publishingDeliPosterContentHTML());
  renderPosterInto("pub-poster-soup-week", publishingSoupWeekPosterContentHTML());
  renderPosterInto("pub-poster-soup-month", publishingSoupMonthPosterContentHTML());
}
function renderPosterInto(elId, html) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.innerHTML = html;
  fitPosterText(elId);
  // Web fonts can still be mid-swap on first paint, which changes text
  // wrapping/height after we've already measured — re-fit once they're in.
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      if (document.getElementById(elId)) fitPosterText(elId);
    });
  }
}
// A busy week/month can run longer than the fixed 540x540 square. Rather
// than silently clip items off the bottom, shrink the body text in small
// steps until it fits, down to a legibility floor — past that point it's
// genuinely too much for one square and the UI copy already says so.
function fitPosterText(elId) {
  const poster = document.getElementById(elId);
  const body = poster && poster.querySelector(".pub-body");
  if (!poster || !body) return;
  let scale = 1;
  poster.style.setProperty("--pub-scale", scale);
  let guard = 0;
  while (body.scrollHeight > body.clientHeight + 1 && scale > 0.6 && guard < 20) {
    scale = Math.round((scale - 0.04) * 100) / 100;
    poster.style.setProperty("--pub-scale", scale);
    guard++;
  }
}
function publishingLogoHTML() {
  return `<img class="pub-logo" src="groundedtitle.png" alt="Grounded Natural Foods" onerror="this.onerror=null;this.replaceWith(Object.assign(document.createElement('div'),{className:'pub-logo-fallback',textContent:'grounded'}));">`;
}
function publishingDeliPosterContentHTML() {
  const monday = startOfWeekMonday(new Date());
  const menu = weeklyMenu(weekKeyOf(monday));
  const boxesHTML = db.deliBoxes
    .filter((b) => b.active)
    .map((b) => {
      const data = menu[b.id];
      const list = db.deliItemLists[b.id] || [];
      if (!data) return "";
      const names = orderedDeliMenuIds(data)
        .map((id) => list.find((l) => l.id === id))
        .filter((item) => item && !item.soldOut)
        .map((item) => escHtml(item.name));
      if (!names.length) return "";
      return `<div class="pub-box"><h3>${escHtml(
        b.title
      )}</h3><p>${names.join(" &middot; ")}</p></div>`;
    })
    .join("");
  const soupLines = ["Mon", "Tue", "Wed", "Thu", "Fri"]
    .map((label, i) => {
      const date = addDays(monday, i);
      const dateISO = isoDate(date);
      const mk = `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
      const sid = monthSoupMenu(mk)[dateISO];
      const soup = db.soups.find((s) => s.id === sid);
      return soup && !soup.soldOut ? `${label}: ${escHtml(soup.name)}` : "";
    })
    .filter(Boolean);
  const soupHTML = soupLines.length
    ? `<div class="pub-box pub-soups"><h3>Soup of the Day</h3><p>${soupLines.join(
        " &middot; "
      )}</p></div>`
    : "";
  return `<div class="ledger-tape l" aria-hidden="true"></div>
    <div class="ledger-tape r" aria-hidden="true"></div>
    <div class="pub-head">
      ${publishingLogoHTML()}
      <div class="ledger-stamp pub-stamp"><small>Week of</small><b>${escHtml(
        fmtWeekRange(monday)
      )}</b></div>
    </div>
    <h2 class="pub-title">This Week at the Deli</h2>
    <div class="pub-body">${boxesHTML}${soupHTML}</div>
    <div class="pub-foot">established jasper, indiana</div>`;
}
function publishingSoupWeekPosterContentHTML() {
  const monday = startOfWeekMonday(new Date());
  const rows = ["Mon", "Tue", "Wed", "Thu", "Fri"]
    .map((label, i) => {
      const date = addDays(monday, i);
      const dateISO = isoDate(date);
      const mk = `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
      const sid = monthSoupMenu(mk)[dateISO];
      const soup = db.soups.find((s) => s.id === sid);
      if (!soup || soup.soldOut) return "";
      return `<div class="pub-soup-row"><span class="pub-soup-day">${label}</span><span class="pub-soup-name">${escHtml(
        soup.name
      )} ${diettags(soup)}</span></div>`;
    })
    .join("");
  const bodyHTML = rows
    ? `<div class="pub-soup-list">${rows}</div>`
    : `<p class="pub-empty-note">No soups on the calendar for this week yet.</p>`;
  return `<div class="ledger-tape l" aria-hidden="true"></div>
    <div class="ledger-tape r" aria-hidden="true"></div>
    <div class="pub-head">
      ${publishingLogoHTML()}
      <div class="ledger-stamp pub-stamp"><small>Week of</small><b>${escHtml(
        fmtWeekRange(monday)
      )}</b></div>
    </div>
    <h2 class="pub-title">This Week's Soup</h2>
    <div class="pub-body">${bodyHTML}</div>
    <div class="pub-foot">established jasper, indiana</div>`;
}
function publishingSoupMonthPosterContentHTML() {
  const today = new Date();
  const year = today.getFullYear(),
    month = today.getMonth();
  const mk = `${year}-${pad(month + 1)}`;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const menu = monthSoupMenu(mk);
  const rows = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const dateISO = isoDate(new Date(year, month, d));
    const soup = db.soups.find((s) => s.id === menu[dateISO]);
    if (!soup || soup.soldOut) continue;
    rows.push(
      `<div class="pub-month-row"><span class="pub-month-date">${
        month + 1
      }/${d}</span><span class="pub-month-soup">${escHtml(
        soup.name
      )}</span></div>`
    );
  }
  const bodyHTML = rows.length
    ? `<div class="pub-month-grid">${rows.join("")}</div>`
    : `<p class="pub-empty-note">No soups on the calendar for this month yet.</p>`;
  return `<div class="ledger-tape l" aria-hidden="true"></div>
    <div class="ledger-tape r" aria-hidden="true"></div>
    <div class="pub-head">
      ${publishingLogoHTML()}
      <div class="ledger-stamp pub-stamp"><small>Month of</small><b>${escHtml(
        MONTHS[month]
      )} ${year}</b></div>
    </div>
    <h2 class="pub-title">This Month's Soup</h2>
    <div class="pub-body">${bodyHTML}</div>
    <div class="pub-foot">established jasper, indiana</div>`;
}
// Renders the poster to a PNG and hands it off so it actually lands
// somewhere — on iOS/iPadOS Safari, a plain <a download> on a canvas data
// URL just shows a share-sheet-less "tap to download" popup that doesn't
// save to Photos. navigator.share() with a real file opens the native
// share sheet instead, which has a genuine "Save Image" action; desktop
// browsers (which mostly don't support sharing files) fall back to the
// classic blob-URL download link.
function downloadPosterImage(elId, filenameBase) {
  const el = document.getElementById(elId);
  if (!el || typeof html2canvas !== "function") {
    alert("The image generator didn't load — check your connection and try again.");
    return;
  }
  const filename = `${filenameBase}.png`;
  html2canvas(el, { scale: 2, useCORS: true })
    .then(
      (canvas) =>
        new Promise((resolve, reject) => {
          canvas.toBlob((blob) => {
            if (blob) resolve(blob);
            else reject(new Error("toBlob returned null"));
          }, "image/png");
        })
    )
    .then((blob) => {
      const file = new File([blob], filename, { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: filename }).catch((err) => {
          if (err && err.name === "AbortError") return; // user cancelled the share sheet
          console.error("Share failed, falling back to direct download:", err);
          triggerBlobDownload(blob, filename);
        });
      } else {
        triggerBlobDownload(blob, filename);
      }
    })
    .catch((err) => {
      console.error("Poster image generation failed:", err);
      alert("Couldn't generate the image. Please try again.");
    });
}
function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = filename;
  link.href = url;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/* ============================================================
   PRODUCE DEALS ADMIN (master only)
   ============================================================ */
function produceAdminHTML() {
  return `<h2 class="section-title">Produce Deals <button class="btn" onclick="addProduceFlow()">+ Add Deal</button></h2>
    <p class="produce-order-note" id="produce-order-note">Drag a deal by the grip, or tap Up and Down, to change the order customers see on the website. Check In season to put that stamp on a deal.</p>
    <div id="produce-admin-list" aria-describedby="produce-order-note"></div>`;
}
function uploadProduceImage(inputEl) {
  return new Promise((resolve) => {
    const file = inputEl && inputEl.files && inputEl.files[0];
    if (!file) {
      resolve("");
      return;
    }
    const path =
      "produce/" + Date.now() + "-" + file.name.replace(/[^a-z0-9.]+/gi, "_");
    const ref = storage.ref().child(path);
    ref
      .put(file)
      .then((snap) => snap.ref.getDownloadURL())
      .then((url) => resolve(url))
      .catch((err) => {
        console.error("Image upload failed:", err);
        alert(
          "Photo upload failed — the deal will save without a photo. Check your connection and Storage Rules."
        );
        resolve("");
      });
  });
}
function addProduceFlow() {
  openModal(`<h3>Add Produce Deal</h3>
    <div class="field"><label>Produce name</label><input type="text" id="pd-name"></div>
    <div class="field"><label>Price</label><input type="text" id="pd-price" placeholder="2.49"></div>
    <div class="field"><label>Unit</label><input type="text" id="pd-unit" placeholder="lb, pk, ea."></div>
    <div class="toggle-row"><label><input type="checkbox" id="pd-organic"> Organic (unchecked = Conventional)</label></div>
    <div class="toggle-row"><label><input type="checkbox" id="pd-in-season"> In season</label></div>
    <div class="field"><label>Icon</label><input type="hidden" id="pd-icon" value=""><div id="pd-icon-picker" class="icon-picker"></div></div>
    <div class="field"><label>Photo (optional)</label><input type="file" accept="image/*" id="pd-img-file"></div>
    <div class="modal-actions"><button class="btn" onclick="saveProduce()">Save</button></div>`);
  if (window.ProduceIcons) ProduceIcons.mountPicker("pd-icon-picker", "pd-icon", "pd-name");
}
async function saveProduce() {
  const name = document.getElementById("pd-name").value.trim();
  if (!name) return;
  const img = await uploadProduceImage(document.getElementById("pd-img-file"));
  const id = newId("p");
  const deal = {
    name,
    price: document.getElementById("pd-price").value.trim(),
    unit: document.getElementById("pd-unit").value.trim(),
    organic: document.getElementById("pd-organic").checked,
    inSeason: document.getElementById("pd-in-season").checked,
    img,
    icon: (document.getElementById("pd-icon") || {}).value || "",
  };
  db.produceDeals.push({ id, ...deal });
  fsdb
    .collection("produce")
    .doc(id)
    .set(deal)
    .catch((err) => console.error("Save produce deal failed:", err));
  closeModal();
  renderPortalBody();
}
function editProduceDeal(id) {
  const p = db.produceDeals.find((x) => x.id === id);
  window.__clearProduceImg = false;
  openModal(`<h3>Edit Deal</h3>
    <div class="field"><label>Produce name</label><input type="text" id="pd-name" value="${
      p.name
    }"></div>
    <div class="field"><label>Price</label><input type="text" id="pd-price" value="${
      p.price
    }"></div>
    <div class="field"><label>Unit</label><input type="text" id="pd-unit" value="${
      p.unit
    }"></div>
    <div class="toggle-row"><label><input type="checkbox" id="pd-organic" ${
      p.organic ? "checked" : ""
    }> Organic (unchecked = Conventional)</label></div>
    <div class="toggle-row"><label><input type="checkbox" id="pd-in-season" ${
      ProduceSeason.isInSeason(p) ? "checked" : ""
    }> In season</label></div>
    ${
      p.img
        ? `<img src="${p.img}" class="produce-img" style="margin-bottom:8px" id="pd-img-preview">`
        : ""
    }
    <div class="field"><label>Icon</label><input type="hidden" id="pd-icon" value="${escHtmlAttr(
      p.icon || ""
    )}"><div id="pd-icon-picker" class="icon-picker"></div></div>
    <div class="field"><label>Replace photo (optional)</label><input type="file" accept="image/*" id="pd-img-file"></div>
    <div class="modal-actions">
      ${
        p.img
          ? `<button class="btn outline" onclick="window.__clearProduceImg=true;const el=document.getElementById('pd-img-preview');if(el)el.remove();">Remove Photo</button>`
          : ""
      }
      <button class="btn" onclick="updateProduce('${id}')">Save</button>
    </div>`);
  if (window.ProduceIcons) ProduceIcons.mountPicker("pd-icon-picker", "pd-icon", "pd-name");
}
async function updateProduce(id) {
  const p = db.produceDeals.find((x) => x.id === id);
  p.name = document.getElementById("pd-name").value.trim() || p.name;
  p.price = document.getElementById("pd-price").value.trim();
  p.unit = document.getElementById("pd-unit").value.trim();
  p.organic = document.getElementById("pd-organic").checked;
  p.inSeason = document.getElementById("pd-in-season").checked;
  p.icon = (document.getElementById("pd-icon") || {}).value || "";
  const fileEl = document.getElementById("pd-img-file");
  if (fileEl.files && fileEl.files[0]) {
    p.img = await uploadProduceImage(fileEl);
  } else if (window.__clearProduceImg) {
    p.img = "";
  }
  window.__clearProduceImg = false;
  fsdb
    .collection("produce")
    .doc(id)
    .update({
      name: p.name,
      price: p.price,
      unit: p.unit,
      organic: p.organic,
      inSeason: p.inSeason,
      img: p.img,
      icon: p.icon,
    })
    .catch((err) => console.error("Update produce deal failed:", err));
  closeModal();
  renderPortalBody();
}
function toggleProduceInSeason(id, checked) {
  const p = db.produceDeals.find((x) => x.id === id);
  if (!p) return;
  p.inSeason = checked === true;
  fsdb
    .collection("produce")
    .doc(id)
    .set({ inSeason: p.inSeason }, { merge: true })
    .catch((err) => console.error("Update produce in season failed:", err));
  if (document.getElementById("produce-list"))
    renderProduceList("produce-list", false);
}
function deleteProduceDeal(id) {
  if (!confirm("Delete this deal?")) return;
  db.produceDeals = db.produceDeals.filter((p) => p.id !== id);
  fsdb
    .collection("produce")
    .doc(id)
    .delete()
    .catch((err) => console.error("Delete produce deal failed:", err));
  renderPortalBody();
}
// Writes a clean 0, 1, 2… onto every deal. Merge keeps the name, price,
// photo, and the other fields; only `order` is added. Masters already
// have write access on these documents, so no rules change is required.
let produceDrag = null;
function applyProduceOrder(next, focusId, focusDir) {
  if (!next) return;
  const ordered = ProduceOrder.withSequentialOrder(next);
  db.produceDeals = ordered;
  const batch = fsdb.batch();
  ordered.forEach((item) => {
    batch.set(
      fsdb.collection("produce").doc(item.id),
      { order: item.order },
      { merge: true }
    );
  });
  batch
    .commit()
    .catch((err) => console.error("Update produce order failed:", err));
  const scrollY = window.pageYOffset;
  if (document.getElementById("produce-list"))
    renderProduceList("produce-list", false);
  if (document.getElementById("produce-admin-list")) {
    renderPortalBody();
    window.scrollTo(0, scrollY);
  }
  if (focusId) focusProduceMoveButton(focusId, focusDir);
}
function focusProduceMoveButton(id, direction) {
  let row = null;
  document.querySelectorAll(".produce-admin-row").forEach((el) => {
    if (el.dataset.produceId === id) row = el;
  });
  if (!row) return;
  const primary = row.querySelector(
    direction < 0 ? ".produce-move-up" : ".produce-move-down"
  );
  const other = row.querySelector(
    direction < 0 ? ".produce-move-down" : ".produce-move-up"
  );
  const target = primary && !primary.disabled ? primary : other;
  if (target) target.focus();
}
function moveProduceDeal(id, direction) {
  if (!id) return;
  applyProduceOrder(
    ProduceOrder.moveProduceDeal(db.produceDeals, id, direction),
    id,
    direction
  );
}
function moveProduceDealTo(draggedId, targetId) {
  applyProduceOrder(
    ProduceOrder.reorderProduceDeal(db.produceDeals, draggedId, targetId)
  );
}
// Pointer events, not HTML5 drag-and-drop: a finger on an iPhone can drag
// the grip, and the Up / Down buttons still work when a drag is awkward.
function produceDragStart(e) {
  if (produceDrag) return;
  if (e.pointerType === "mouse" && e.button !== 0) return;
  const handle = e.currentTarget;
  if (!handle || !handle.classList || !handle.classList.contains("produce-drag-handle"))
    return;
  const row = handle.closest(".produce-admin-row");
  if (!row) return;
  e.preventDefault();
  const rect = row.getBoundingClientRect();
  produceDrag = {
    id: row.dataset.produceId,
    startX: e.clientX,
    startY: e.clientY,
    row: row,
    handle: handle,
    ghostEl: null,
    offsetX: e.clientX - rect.left,
    offsetY: e.clientY - rect.top,
    width: rect.width,
    height: rect.height,
  };
  try {
    handle.setPointerCapture(e.pointerId);
  } catch (err) {
    /* capture can fail if the pointer already ended; the listeners below still run */
  }
  handle.addEventListener("pointermove", produceDragMove);
  handle.addEventListener("pointerup", produceDragEnd);
  handle.addEventListener("pointercancel", produceDragEnd);
}
function produceRowUnderPoint(x, y, skipRow) {
  if (!document.elementsFromPoint) return null;
  const stack = document.elementsFromPoint(x, y);
  for (let i = 0; i < stack.length; i++) {
    const el = stack[i];
    if (!el || !el.closest) continue;
    if (el.classList && el.classList.contains("produce-row-ghost")) continue;
    const under = el.closest(".produce-admin-row");
    if (under && under !== skipRow) return under;
  }
  return null;
}
function produceDragMove(e) {
  const st = produceDrag;
  if (!st) return;
  const dx = e.clientX - st.startX;
  const dy = e.clientY - st.startY;
  if (!st.ghostEl && Math.hypot(dx, dy) > 6) {
    st.row.classList.add("produce-row-dragging");
    const ghost = st.row.cloneNode(true);
    ghost.classList.add("produce-row-ghost");
    ghost.querySelectorAll(".produce-drag-handle").forEach((el) => {
      el.removeAttribute("onpointerdown");
    });
    ghost.style.width = st.width + "px";
    ghost.style.left = e.clientX - st.offsetX + "px";
    ghost.style.top = e.clientY - st.offsetY + "px";
    document.body.appendChild(ghost);
    st.ghostEl = ghost;
    document.body.classList.add("produce-dragging");
  }
  if (!st.ghostEl) return;
  st.ghostEl.style.left = e.clientX - st.offsetX + "px";
  st.ghostEl.style.top = e.clientY - st.offsetY + "px";
  const edge = 72;
  if (e.clientY < edge) window.scrollBy(0, -14);
  else if (e.clientY > window.innerHeight - edge) window.scrollBy(0, 14);
  document.querySelectorAll(".produce-row-over").forEach((el) => {
    el.classList.remove("produce-row-over");
  });
  const over = produceRowUnderPoint(e.clientX, e.clientY, st.row);
  if (over) over.classList.add("produce-row-over");
}
function produceDragEnd(e) {
  const st = produceDrag;
  if (!st) return;
  st.handle.removeEventListener("pointermove", produceDragMove);
  st.handle.removeEventListener("pointerup", produceDragEnd);
  st.handle.removeEventListener("pointercancel", produceDragEnd);
  st.row.classList.remove("produce-row-dragging");
  document.body.classList.remove("produce-dragging");
  document.querySelectorAll(".produce-row-over").forEach((el) => {
    el.classList.remove("produce-row-over");
  });
  let targetId = null;
  if (st.ghostEl && e.type !== "pointercancel") {
    const over = produceRowUnderPoint(e.clientX, e.clientY, st.row);
    if (over && over.dataset.produceId && over.dataset.produceId !== st.id)
      targetId = over.dataset.produceId;
    st.ghostEl.remove();
  } else if (st.ghostEl) {
    st.ghostEl.remove();
  }
  produceDrag = null;
  if (targetId) moveProduceDealTo(st.id, targetId);
}

/* ============================================================
   EMPLOYEES (master only)
   ============================================================ */
// Matches on first AND last name as independent keywords — searching
// "smith" finds a last name match, "john smith" requires both words to
// appear somewhere in the name (in either order), all case-insensitive.
function matchesEmployeeSearch(emp, term) {
  const t = term.trim().toLowerCase();
  if (!t) return true;
  const name = emp.name.toLowerCase();
  return t.split(/\s+/).every((kw) => name.includes(kw));
}
function updateEmployeeSearch(val) {
  employeeSearchTerm = val;
  renderPortalBody();
}
function employeesHTML() {
  const filtered = db.employees.filter((e) =>
    matchesEmployeeSearch(e, employeeSearchTerm)
  );
  return `<h2 class="section-title">Employees <button class="btn" onclick="addEmployeeFlow()">+ Add Employee</button></h2>
    <div class="field" style="max-width:320px"><input type="text" id="employee-search" placeholder="Search by name…" value="${escAttr(
      employeeSearchTerm
    )}" oninput="const pos=this.selectionStart; updateEmployeeSearch(this.value); reFocusInput('employee-search', pos);"></div>
    <p style="font-size:12.5px;color:var(--ink-soft);margin-bottom:10px">Use ↑ / ↓ to set the order employees appear in on the Weekly Schedule (within each role group).</p>
    ${
      filtered.length
        ? filtered
            .map((e) => {
              const i = db.employees.indexOf(e);
              return `<div class="card">
      <h4>${e.keyholder ? "🔑 " : ""}${e.name} ${
                !e.active ? '<span class="pill inactive">Inactive</span>' : ""
              }</h4>
      <p class="pill">${
        e.role
      }</p><p style="font-size:13px;color:var(--ink-soft)">${
                e.phone || "No phone on file"
              }</p>
      <button class="btn small outline" onclick="moveEmployee('${e.id}',-1)" ${
                i === 0 ? "disabled" : ""
              }>↑</button>
      <button class="btn small outline" onclick="moveEmployee('${e.id}',1)" ${
                i === db.employees.length - 1 ? "disabled" : ""
              }>↓</button>
      <button class="btn small outline" onclick="openEmployeeDetail('${
        e.id
      }')">View Details</button>
      <button class="btn small outline" onclick="masterAddTimeOffFlow('${
        e.id
      }')">Time Off</button>
      <button class="btn small ${
        e.active ? "danger" : ""
      }" onclick="toggleEmployeeActive('${e.id}')">${
                e.active ? "Deactivate" : "Reactivate"
              }</button>
      <button class="btn small danger" onclick="deleteEmployee('${
        e.id
      }')">Delete</button>
    </div>`;
            })
            .join("")
        : `<p class="empty-note">No employees match "${escHtmlAttr(
            employeeSearchTerm
          )}".</p>`
    }`;
}
// Swaps this employee's `order` value with the adjacent one so the Weekly
// Schedule (and this list) can be arranged in any order the master wants.
function moveEmployee(id, direction) {
  if (reorderList(db.employees, id, direction, "employees")) renderPortalBody();
}
// Master can log a time-off entry on an employee's behalf — auto-approved,
// since it's management adding it directly rather than the employee asking.
function masterAddTimeOffFlow(empId) {
  const emp = db.employees.find((e) => e.id === empId);
  openModal(`<h3>Add Time Off — ${emp.name}</h3>
    <div class="field"><label>Start Date</label><input type="date" id="mto-start-date"></div>
    <div class="field"><label>End Date</label><input type="date" id="mto-end-date"></div>
    <div class="field"><label>Start</label><input type="time" id="mto-start" value="09:00"></div>
    <div class="field"><label>End</label><input type="time" id="mto-end" value="17:00"></div>
    <div class="field"><label>Comments (optional)</label><textarea id="mto-comment"></textarea></div>
    <div class="modal-actions"><button class="btn" onclick="submitMasterTimeOff('${empId}')">Add (Auto-Approved)</button></div>`);
}
function submitMasterTimeOff(empId) {
  const startDate = document.getElementById("mto-start-date").value;
  let endDate = document.getElementById("mto-end-date").value || startDate;
  if (!startDate) return;
  if (endDate < startDate) endDate = startDate;
  const req = {
    id: newId("r"),
    employeeId: empId,
    startDate,
    endDate,
    start: document.getElementById("mto-start").value,
    end: document.getElementById("mto-end").value,
    comment: document.getElementById("mto-comment").value,
    status: "approved",
    responseComment: "Added by management",
    weekKeys: ScheduleRequests.rangeWeeks(startDate, endDate).weeks,
  };
  db.timeOffRequests.push(req);
  const { id, ...rest } = req;
  fsdb
    .collection("timeOffRequests")
    .doc(id)
    .set({
      ...rest,
      submittedAt: firebase.firestore.FieldValue.serverTimestamp(),
    })
    .catch((err) => {
      console.error("Save time off request failed:", err);
      alert("Couldn't save this time off entry — please try again.");
    });
  closeModal();
  renderPortalBody();
}
function addEmployeeFlow() {
  openModal(`<h3>Add Employee</h3>
    <div class="field"><label>Name</label><input type="text" id="em-name"></div>
    <div class="field"><label>Username</label><input type="text" id="em-user"></div>
    <div class="field"><label>Password</label><input type="text" id="em-pass"></div>
    <div class="field"><label>Role</label>${roleSelectHTML(
      "em",
      db.roles[0]
    )}</div>
    <div class="field"><label>Phone</label><input type="text" id="em-phone"></div>
    <div class="toggle-row"><label><input type="checkbox" id="em-key"> 🔑 Keyholder</label></div>
    <div class="field"><label>Notes</label><textarea id="em-notes"></textarea></div>
    <div class="modal-actions"><button class="btn" onclick="saveEmployee()">Save</button></div>`);
}
async function saveEmployee() {
  const name = document.getElementById("em-name").value.trim();
  const username = document.getElementById("em-user").value.trim();
  const password = document.getElementById("em-pass").value || "changeme1";
  if (!name || !username) return;
  if (password.length < 6) {
    alert("Password needs to be at least 6 characters (Firebase requirement).");
    return;
  }
  const id = newId("e");
  const nextOrder =
    db.employees.reduce(
      (max, e) => Math.max(max, e.order != null ? e.order : 0),
      0
    ) + 1;
  // Profile only — the password goes to Firebase Auth via the Cloud
  // Function below, never into Firestore.
  const emp = {
    name,
    username,
    role: resolveRole("em"),
    keyholder: document.getElementById("em-key").checked,
    deactivateDate: "",
    phone: document.getElementById("em-phone").value.trim(),
    notes: document.getElementById("em-notes").value,
    active: true,
    order: nextOrder,
    typicalSchedule: {},
    stats: {
      added: Array(12).fill(0),
      checked: Array(12).fill(0),
      pickedUp: Array(12).fill(0),
      dropped: Array(12).fill(0),
      traded: Array(12).fill(0),
    },
    statsMonthKey: `${new Date().getFullYear()}-${pad(
      new Date().getMonth() + 1
    )}`,
    createdAt: todayISO(),
  };
  db.employees.push({ id, ...emp }); // optimistic local update for instant feedback
  closeModal();
  renderPortalBody();
  try {
    await fsdb.collection("employees").doc(id).set(emp);
    await fbfunctions.httpsCallable("createEmployeeAuth")({
      username,
      password,
      employeeId: id,
    });
  } catch (err) {
    console.error("Create employee failed:", err);
    alert(
      `Employee profile saved, but creating their login failed: ${err.message}. Setting a password on their page will create the login.`
    );
  }
}
function toggleEmployeeActive(id) {
  const e = db.employees.find((x) => x.id === id);
  if (!e) return;
  e.active = !e.active;
  if (!e.active) {
    // Manual deactivation: the cutoff is "right now", overriding whatever
    // future deactivation date (if any) was already on file — pressing this
    // button IS the deactivation event.
    e.deactivateDate = todayISO();
    removeEmployeeFromScheduleFrom(id, e.deactivateDate);
  } else {
    // Reactivating clears any cutoff so they're schedulable again going forward.
    e.deactivateDate = "";
  }
  fsdb
    .collection("employees")
    .doc(id)
    .update({ active: e.active, deactivateDate: e.deactivateDate })
    .catch((err) => console.error("Update employee failed:", err));
  // Also disable/enable their actual login, so "inactive" really means locked out
  fbfunctions
    .httpsCallable("updateEmployeeAuth")({
      employeeId: id,
      disabled: !e.active,
    })
    .catch((err) => console.error("Update login status failed:", err));
  renderPortalBody();
}
// Employees whose deactivation date has arrived get flipped inactive and
// pulled off the schedule automatically — same end state as pressing
// "Deactivate" by hand, just triggered by the clock instead of a click.
// Also re-checks already-inactive employees with a deactivateDate on file,
// which self-heals any account that was deactivated before shift removal
// actually worked.
function runAutoDeactivations() {
  const today = todayISO();
  db.employees.forEach((e) => {
    if (!e.deactivateDate) return;
    if (e.active && e.deactivateDate <= today) {
      e.active = false;
      fsdb
        .collection("employees")
        .doc(e.id)
        .update({ active: false })
        .catch((err) => console.error("Auto-deactivate employee failed:", err));
      fbfunctions
        .httpsCallable("updateEmployeeAuth")({
          employeeId: e.id,
          disabled: true,
        })
        .catch((err) => console.error("Update login status failed:", err));
    }
    if (!e.active) removeEmployeeFromScheduleFrom(e.id, e.deactivateDate);
  });
}
// Actually deletes (not just visually hides) an employee's shifts, locally
// and in Firestore, for every date on or after cutoffISO across every week
// currently loaded. Backs up the schedule's per-day blanking for
// deactivated employees so no stale shift data can linger underneath or
// get counted toward weekly hours. Dates before the cutoff are left alone,
// so past shift history stays intact.
function removeEmployeeFromScheduleFrom(empId, cutoffISO) {
  const batch = fsdb.batch();
  let any = false;
  Object.keys(db.schedule).forEach((weekKey) => {
    const empSched = db.schedule[weekKey][empId];
    if (!empSched) return;
    const monday = mondayFromWeekKey(weekKey);
    Object.keys(empSched).forEach((dayKey) => {
      const dayIdx = ALL_DAYS.indexOf(dayKey);
      if (dayIdx < 0) return;
      const dateISO = isoDate(addDays(monday, dayIdx));
      if (dateISO >= cutoffISO) {
        delete empSched[dayKey];
        batch.delete(
          fsdb.collection("scheduleShifts").doc(`${weekKey}__${empId}__${dayKey}`)
        );
        any = true;
      }
    });
  });
  if (any)
    batch
      .commit()
      .catch((err) => console.error("Remove future shifts failed:", err));
}
function mondayFromWeekKey(weekKey) {
  const [y, m, d] = weekKey.split("-").map(Number);
  return new Date(y, m - 1, d);
}
// Firestore only re-fires the employees/schedule listeners on a real data
// change, so a deactivation date reached purely because the clock rolled
// over to a new day (nothing else changed) wouldn't otherwise get picked up
// in a tab left open overnight. This catches that case.
setInterval(runAutoDeactivations, 60 * 60 * 1000);
function deleteEmployee(id) {
  if (!confirm("Delete this employee account?")) return;
  db.employees = db.employees.filter((e) => e.id !== id);
  fbfunctions
    .httpsCallable("deleteEmployeeAuth")({ employeeId: id })
    .catch((err) => console.error("Delete login failed:", err));
  fsdb
    .collection("employees")
    .doc(id)
    .delete()
    .catch((err) => console.error("Delete employee failed:", err));
  renderPortalBody();
}

function employeeInfoEditHTML(e) {
  return `<div class="card">
    <h4>Account Info</h4>
    <div class="field"><label>Name</label><input type="text" value="${e.name}" onchange="updateEmployeeField('${e.id}','name',this.value)"></div>
    <div class="field"><label>Username</label><input type="text" value="${e.username}" onchange="updateEmployeeField('${e.id}','username',this.value)"></div>
    <div class="field"><label>Set New Password</label><input type="text" placeholder="Leave blank to keep current" onchange="setEmployeePassword('${e.id}',this.value)"></div>
    <div class="field"><label>Role</label>${roleSelectHTML("ei", e.role)}
      <button class="btn small outline" style="margin-top:8px" onclick="saveEmployeeRole('${e.id}')">Update Role</button></div>
    <div class="field"><label>Phone</label><input type="text" value="${e.phone || ""}" onchange="updateEmployeeField('${e.id}','phone',this.value)"></div>
    <div class="toggle-row"><label><input type="checkbox" ${e.keyholder ? "checked" : ""} onchange="updateEmployeeField('${e.id}','keyholder',this.checked)"> 🔑 Keyholder</label></div>
    <div class="field"><label>Deactivation Date (optional)</label><input type="date" value="${e.deactivateDate || ""}" onchange="updateEmployeeField('${e.id}','deactivateDate',this.value)">
      <p style="font-size:11.5px;color:var(--ink-soft);margin:4px 0 0">Once this date arrives, the employee is automatically marked Inactive, their login is locked out, and they're removed from the schedule starting this date and every day after (past shifts stay in their history). Leave blank for no automatic cutoff.</p>
    </div>
    <div class="field"><label>Notes</label><textarea onchange="updateEmployeeField('${e.id}','notes',this.value)">${e.notes || ""}</textarea></div>
  </div>`;
}

function saveEmployeeRole(id) {
  updateEmployeeField(id, "role", resolveRole("ei"));
  openEmployeeDetail(id);
}
function updateEmployeeField(id, field, value) {
  const e = db.employees.find((x) => x.id === id);
  if (!e) return;
  e[field] = value;
  const title = document.getElementById("emp-detail-title");
  if (title) title.textContent = `${e.keyholder ? "🔑 " : ""}${e.name}`;
  fsdb
    .collection("employees")
    .doc(id)
    .update({ [field]: value })
    .catch((err) => console.error("Update employee failed:", err));
  // A username change must also update their actual login credential
  if (field === "username") {
    fbfunctions
      .httpsCallable("updateEmployeeAuth")({ employeeId: id, username: value })
      .catch((err) => {
        console.error("Update login username failed:", err);
        alert(
          `Profile updated, but their login username couldn't be changed: ${err.message}`
        );
      });
  }
}
function setEmployeePassword(id, value) {
  const pw = (value || "").trim();
  if (!pw) return;
  if (pw.length < 6) {
    alert("Password needs to be at least 6 characters (Firebase requirement).");
    return;
  }
  fbfunctions
    .httpsCallable("updateEmployeeAuth")({ employeeId: id, password: pw })
    .then(() => alert("Password updated."))
    .catch((err) => {
      console.error("Set password failed:", err);
      alert(`Couldn't update the password: ${err.message}`);
    });
}

// A typical-schedule day entry is either a working shift ({start,end,notes})
// or an unavailability marker ({unavailable:true, allDay, [start,end]}).
// This turns the latter into the short label shown on both the typical grid
// and as a heads-up flag on the real weekly schedule.
function typicalUnavailableLabel(t) {
  if (!t || !t.unavailable) return "";
  return t.allDay
    ? "Not Available"
    : `Not avail ${formatTime12hr(t.start)}-${formatTime12hr(t.end)}`;
}
function typicalScheduleGridHTML(emp) {
  return `<div class="sched-grid with-sun" style="grid-template-columns:110px repeat(7,1fr);min-width:560px">
    <div class="sched-head">Day</div>${ALL_DAYS.map(
      (d) => `<div class="sched-head">${d}</div>`
    ).join("")}
    <div class="sched-name">Hours</div>
    ${ALL_DAYS.map((d) => {
      const t = emp.typicalSchedule[d];
      const unavailLabel = typicalUnavailableLabel(t);
      const noteText = scheduleNoteHTML(t && !t.unavailable && t.notes);
      const label = unavailLabel
        ? unavailLabel
        : t
        ? `${formatTime12hr(t.start)} - ${formatTime12hr(t.end)}`
        : "";
      return `<div class="sched-cell${
        unavailLabel ? " unavail-cell" : ""
      }" onclick="editTypicalCell('${emp.id}','${d}')">${label}${noteText}</div>`;
    }).join("")}
  </div>`;
}
function editTypicalCell(empId, dayKey) {
  const emp = db.employees.find((e) => e.id === empId);
  const cur = emp.typicalSchedule[dayKey];
  const isUnavail = !!(cur && cur.unavailable);
  const isAllDay = isUnavail ? cur.allDay !== false : true;
  openModal(`<h3>${emp.name} — Typical ${dayKey}</h3>
    <div class="toggle-row" style="margin-bottom:10px">
      <label><input type="radio" name="tc-mode" value="working" ${
        isUnavail ? "" : "checked"
      } onchange="toggleTypicalCellMode(this.value)"> Working</label>
      <label><input type="radio" name="tc-mode" value="unavailable" ${
        isUnavail ? "checked" : ""
      } onchange="toggleTypicalCellMode(this.value)"> Not Available</label>
    </div>
    <div id="tc-working-fields" class="${isUnavail ? "hidden" : ""}">
      <div class="field"><label>Start</label><input type="time" id="tc-start" value="${
        cur && !isUnavail ? cur.start : "09:00"
      }"></div>
      <div class="field"><label>End</label><input type="time" id="tc-end" value="${
        cur && !isUnavail ? cur.end : "17:00"
      }"></div>
      <div class="field"><label>Note (optional)</label><textarea id="tc-notes" placeholder="e.g. Usually closes on this day…">${
        cur && !isUnavail && cur.notes ? escHtmlAttr(cur.notes) : ""
      }</textarea></div>
      <p style="font-size:12px;color:var(--ink-soft)">This note carries over automatically whenever the 🪄 wand fills a week from this typical schedule.</p>
    </div>
    <div id="tc-unavail-fields" class="${isUnavail ? "" : "hidden"}">
      <label style="display:flex;align-items:center;gap:6px;font-size:13px;margin-bottom:10px"><input type="checkbox" id="tc-allday" ${
        isAllDay ? "checked" : ""
      } onchange="toggleTypicalAllDay(this.checked)"> Entire day</label>
      <div id="tc-unavail-times" class="${isAllDay ? "hidden" : ""}">
        <div class="field"><label>Unavailable from</label><input type="time" id="tc-unavail-start" value="${
          isUnavail && !isAllDay && cur.start ? cur.start : "09:00"
        }"></div>
        <div class="field"><label>Unavailable until</label><input type="time" id="tc-unavail-end" value="${
          isUnavail && !isAllDay && cur.end ? cur.end : "17:00"
        }"></div>
      </div>
      <p style="font-size:12px;color:var(--ink-soft)">Shows as a heads-up on the weekly schedule when building shifts. The master account can still schedule over it if needed.</p>
    </div>
    <div class="modal-actions">
      ${
        cur
          ? `<button class="btn danger" onclick="clearTypicalCell('${empId}','${dayKey}')">Clear</button>`
          : ""
      }
      <button class="btn" onclick="saveTypicalCell('${empId}','${dayKey}')">Save</button>
    </div>`);
}
function toggleTypicalCellMode(mode) {
  document
    .getElementById("tc-working-fields")
    .classList.toggle("hidden", mode !== "working");
  document
    .getElementById("tc-unavail-fields")
    .classList.toggle("hidden", mode !== "unavailable");
}
function toggleTypicalAllDay(checked) {
  document.getElementById("tc-unavail-times").classList.toggle("hidden", checked);
}
function saveTypicalCell(empId, dayKey) {
  const emp = db.employees.find((e) => e.id === empId);
  const mode = document.querySelector('input[name="tc-mode"]:checked').value;
  if (mode === "unavailable") {
    const allDay = document.getElementById("tc-allday").checked;
    emp.typicalSchedule[dayKey] = allDay
      ? { unavailable: true, allDay: true }
      : {
          unavailable: true,
          allDay: false,
          start: document.getElementById("tc-unavail-start").value,
          end: document.getElementById("tc-unavail-end").value,
        };
  } else {
    emp.typicalSchedule[dayKey] = {
      start: document.getElementById("tc-start").value,
      end: document.getElementById("tc-end").value,
      notes: document.getElementById("tc-notes").value.trim(),
    };
  }
  fsdb
    .collection("employees")
    .doc(empId)
    .update({ typicalSchedule: emp.typicalSchedule })
    .catch((err) => console.error("Update employee failed:", err));
  closeModal();
  openEmployeeDetail(empId);
}
function clearTypicalCell(empId, dayKey) {
  const emp = db.employees.find((e) => e.id === empId);
  delete emp.typicalSchedule[dayKey];
  fsdb
    .collection("employees")
    .doc(empId)
    .update({ typicalSchedule: emp.typicalSchedule })
    .catch((err) => console.error("Update employee failed:", err));
  closeModal();
  openEmployeeDetail(empId);
}

function statChartHTML(values, color) {
  const total = values.reduce((a, b) => a + b, 0);
  const monthLabels = lastNMonthLabels(12);
  const max = Math.max(1, ...values);
  return `<div style="font-family:var(--font-mono);font-size:12px;color:var(--brown-light);margin-bottom:6px">Total: <strong style="color:var(--ink);font-size:14px">${total}</strong></div>
    <div class="chart-wrap">
      ${values
        .map(
          (v, i) =>
            `<div class="chart-col"><div class="chart-bar" style="height:${
              (v / max) * 50 + 4
            }px;background:${color}" title="${v}"></div><div class="chart-bar-label">${
              monthLabels[i]
            } · ${v}</div></div>`
        )
        .join("")}
    </div>`;
}

function chatCommentsHTML(e) {
  // Only plain text messages read as "quotes" here — events/polls/photos
  // don't have a .text worth showing in this kind of log.
  const comments = db.chatMessages
    .filter((m) => m.empId === e.id && !m.kind && m.text)
    .slice()
    .sort((a, b) => a.ts - b.ts);
  return comments.length
    ? comments
        .map(
          (c) =>
            `<p style="font-size:13.5px">${new Date(
              c.ts
            ).toLocaleDateString()} — "${escHtml(c.text)}"</p>`
        )
        .join("")
    : '<p class="empty-note">No comments yet.</p>';
}

function openEmployeeDetail(id) {
  viewingEmployeeId = id;
  const e = db.employees.find((x) => x.id === id);
  const daysSince = Math.max(
    1,
    Math.round((Date.now() - new Date(e.createdAt)) / 86400000)
  );
  const requests = visibleTimeOffRequests().filter((r) => r.employeeId === id);
  const daysRequested = requests.length;
  const pct = ((daysRequested / daysSince) * 100).toFixed(1);
  const approved = requests.filter((r) => r.status === "approved").length;
  const denied = requests.filter((r) => r.status === "denied").length;
  const totalDecided = approved + denied || 1;

  const el = document.getElementById("portal-body");
  el.innerHTML = `
    <button class="btn small outline" onclick="viewingEmployeeId=null;renderPortalBody()">← Back to Employees</button>
    <h2 class="section-title" id="emp-detail-title" style="margin-top:14px">${
      e.keyholder ? "🔑 " : ""
    }${e.name}</h2>
    ${employeeInfoEditHTML(e)}
    <div class="card">
      <h4>Typical Schedule</h4>
      <p style="font-size:12.5px;color:var(--ink-soft)">Click a day to set or clear this employee's usual hours. The 🪄 wand on the Scheduling tab fills a week from this.</p>
      <div class="sched-scroll">${typicalScheduleGridHTML(e)}</div>
    </div>
    <div class="card">
      <h4>Items Added (last 12 months)</h4>
      ${statChartHTML(e.stats.added, "var(--green-moss)")}
      <h4 style="margin-top:16px">Items Checked Off (last 12 months)</h4>
      ${statChartHTML(e.stats.checked, "var(--terracotta)")}
      <h4 style="margin-top:16px">Hours Scheduled (last 12 months)</h4>
      ${statChartHTML(hoursScheduledLast12Months(e.id), "var(--brown)")}
      <h4 style="margin-top:16px">Shifts Picked Up (last 12 months)</h4>
      ${statChartHTML(
        e.stats.pickedUp || Array(12).fill(0),
        "var(--green-deep)"
      )}
      <h4 style="margin-top:16px">Shifts Dropped (last 12 months)</h4>
      ${statChartHTML(e.stats.dropped || Array(12).fill(0), "var(--red-flag)")}
      <h4 style="margin-top:16px">Shifts Traded (last 12 months)</h4>
      ${statChartHTML(e.stats.traded || Array(12).fill(0), "var(--blue-flag)")}
    </div>
    <div class="card stat-row">
      <div class="stat-block"><div class="stat-num">${daysRequested}</div><div class="stat-label">TIME OFF REQUESTS · ${pct}% OF DAYS SINCE HIRE</div></div>
      <div class="stat-block">
        <div class="stat-num" style="color:var(--green-moss)">${approved} <span style="color:var(--red-flag);font-size:20px">/ ${denied}</span></div>
        <div class="stat-label">APPROVED / DENIED</div>
        <div class="bar"><div class="approved" style="width:${
          (approved / totalDecided) * 100
        }%"></div><div class="denied" style="width:${
    (denied / totalDecided) * 100
  }%"></div></div>
      </div>
    </div>
    <div class="card">
      <h4>Chat Comments</h4>
      ${chatCommentsHTML(e)}
    </div>
    <div class="card">
      <h4>Time Off History</h4>
      ${
        requests.length
          ? requests
              .slice()
              .sort((a, b) =>
                reqDateRange(b).startDate.localeCompare(
                  reqDateRange(a).startDate
                )
              )
              .map(
                (r) =>
                  `<p style="opacity:${
                    new Date(reqDateRange(r).startDate) < new Date() ? 0.55 : 1
                  }">${fmtReqDateRange(r)} ${formatTime12hr(
                    r.start
                  )} - ${formatTime12hr(r.end)} — <strong>${
                    r.status
                  }</strong> <button class="btn small outline" onclick="editTimeOffRequestFlow('${
                    r.id
                  }')">Edit</button> ${timeOffSubmittedHTML(r)} ${
                    r.responseComment
                      ? `<br><span style="font-size:12.5px;color:var(--ink-soft)">${r.responseComment}</span>`
                      : ""
                  }</p>`
              )
              .join("")
          : '<p class="empty-note">No requests yet.</p>'
      }
    </div>
    <div class="card">
      <h4>Attendance / Call-off History</h4>
      <p style="font-size:12.5px;color:var(--ink-soft)">Sick and Call Off entries recorded from the schedule. Removing one only clears this history — it does not put the shift back.</p>
      ${absenceHistoryHTML(id)}
    </div>`;
  scheduleSave();
}

/* ============================================================
   SCHEDULING
   ============================================================ */
function weekSchedule(weekKey) {
  if (!db.schedule[weekKey]) db.schedule[weekKey] = {};
  return db.schedule[weekKey];
}
function scheduleDayKeys() {
  return db.settings.showSunSchedule ? [...DAY_KEYS, "SUN"] : DAY_KEYS;
}
function hoursForShift(shift) {
  if (!shift || !shift.start || !shift.end) return 0;
  const [sh, sm] = shift.start.split(":").map(Number);
  const [eh, em] = shift.end.split(":").map(Number);
  let mins = eh * 60 + em - (sh * 60 + sm);
  if (mins < 0) mins += 24 * 60; // safety net for an overnight shift
  return mins / 60;
}
function round1(n) {
  return Math.round(n * 10) / 10;
}
// Opening trigger: 9am, Monday through Saturday (store doesn't open Sunday
// per the pickup-hours rules already in place elsewhere). Closing trigger:
// 6pm Monday-Friday, 2pm Saturday.
function isOpeningShift(dayKey, shift) {
  if (!shift || dayKey === "SUN") return false;
  const [sh, sm] = shift.start.split(":").map(Number);
  const [eh, em] = shift.end.split(":").map(Number);
  const startMin = sh * 60 + sm,
    endMin = eh * 60 + em;
  return startMin <= 9 * 60 && endMin > 9 * 60;
}
function isClosingShift(dayKey, shift) {
  if (!shift || dayKey === "SUN") return false;
  const [sh, sm] = shift.start.split(":").map(Number);
  const [eh, em] = shift.end.split(":").map(Number);
  const startMin = sh * 60 + sm,
    endMin = eh * 60 + em;
  const closeTrigger = dayKey === "SAT" ? 14 * 60 : 18 * 60;
  return startMin < closeTrigger && endMin >= closeTrigger;
}
// If empIdLosingShift is a keyholder whose shift that day covers opening
// and/or closing, and NO OTHER active keyholder covers that same trigger
// that day, giving up this shift would leave the store without a keyholder
// at open/close. Returns a human-readable warning, or '' if no conflict.
function checkKeyholderConflict(weekKey, dayKey, empIdLosingShift) {
  const emp = db.employees.find((e) => e.id === empIdLosingShift);
  if (!emp || !emp.keyholder) return "";
  const myShift = (weekSchedule(weekKey)[empIdLosingShift] || {})[dayKey];
  if (!myShift) return "";
  const opening = isOpeningShift(dayKey, myShift);
  const closing = isClosingShift(dayKey, myShift);
  if (!opening && !closing) return "";
  const otherCovers = (checkFn) =>
    db.employees.some((e) => {
      if (e.id === empIdLosingShift || !e.keyholder || !e.active) return false;
      const s = (weekSchedule(weekKey)[e.id] || {})[dayKey];
      return s && checkFn(dayKey, s);
    });
  const issues = [];
  if (opening && !otherCovers(isOpeningShift)) issues.push("opening (9 AM)");
  if (closing && !otherCovers(isClosingShift)) issues.push("closing");
  return issues.length
    ? `${emp.name} is the only scheduled keyholder covering ${issues.join(
        " and "
      )} that day.`
    : "";
}
function weeklyHoursForEmployee(weekKey, empId) {
  const sched = (db.schedule[weekKey] || {})[empId] || {};
  return Object.values(sched).reduce(
    (sum, shift) => sum + hoursForShift(shift),
    0
  );
}
// Hours scheduled in a given calendar month — computed live from the actual
// schedule data (not a running counter), so it's always accurate even after
// shifts are added, moved, or removed weeks after the fact. Correctly
// handles a week that spans two different months.
function hoursScheduledForMonth(empId, year, month) {
  const first = new Date(year, month, 1);
  const last = new Date(year, month + 1, 0);
  let total = 0;
  let cursor = new Date(first);
  while (cursor <= last) {
    const wk = weekKeyOf(cursor);
    const monday = startOfWeekMonday(cursor);
    const dayIdx = Math.round((cursor - monday) / 86400000); // 0=Mon..6=Sun
    const dayKey = ALL_DAYS[dayIdx];
    const shift = ((db.schedule[wk] || {})[empId] || {})[dayKey];
    total += hoursForShift(shift);
    cursor = addDays(cursor, 1);
  }
  return total;
}
function hoursScheduledLast12Months(empId) {
  const out = [];
  const now = new Date();
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push(
      round1(hoursScheduledForMonth(empId, d.getFullYear(), d.getMonth()))
    );
  }
  return out;
}

// Only regular employees (not master, not Display) get a customizable
// section order — master's admin view and the Display's view-only screen
// are fixed, since "customize my homescreen" only makes sense for someone
// with their own personal schedule to look at.
function getDefaultScheduleSectionOrder() {
  return ["mySchedule", "myTimeOff", "shiftSwap", "weeklySchedule", "openShifts"];
}
function getScheduleSectionOrder() {
  const emp = db.employees.find((e) => e.id === session.employeeId);
  const saved =
    emp && Array.isArray(emp.scheduleSectionOrder) ? emp.scheduleSectionOrder : [];
  const known = getDefaultScheduleSectionOrder();
  const order = saved.filter((k) => known.includes(k));
  known.forEach((k) => {
    if (!order.includes(k)) order.push(k);
  });
  return order;
}
function moveScheduleSection(key, dir) {
  const order = getScheduleSectionOrder();
  const i = order.indexOf(key);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return;
  [order[i], order[j]] = [order[j], order[i]];
  const emp = db.employees.find((e) => e.id === session.employeeId);
  if (emp) emp.scheduleSectionOrder = order;
  fsdb
    .collection("employees")
    .doc(session.employeeId)
    .update({ scheduleSectionOrder: order })
    .catch((err) => console.error("Save schedule layout failed:", err));
  renderPortalBody();
}
function scheduleSectionWrap(key, order, innerHtml) {
  if (!innerHtml) return "";
  const i = order.indexOf(key);
  const upDisabled = i <= 0 ? "disabled" : "";
  const downDisabled = i === order.length - 1 ? "disabled" : "";
  return `<div class="schedule-section" data-section="${key}">
    <div class="schedule-section-reorder">
      <button class="btn small outline" ${upDisabled} onclick="moveScheduleSection('${key}',-1)" title="Move section up">↑</button>
      <button class="btn small outline" ${downDisabled} onclick="moveScheduleSection('${key}',1)" title="Move section down">↓</button>
    </div>
    ${innerHtml}
  </div>`;
}
function scheduleHTML() {
  if (session.isDisplay) {
    // Bare view-only schedule — not tied to any employee, and not a master
    // admin view, so neither "My Schedule" nor Time Off management applies.
    const monday = addDays(startOfWeekMonday(new Date()), scheduleWeekOffset * 7);
    const weekKey = weekKeyOf(monday);
    let html = `<h2 class="section-title" style="margin-top:22px">Weekly Schedule</h2>
      ${carouselNavHTML({
        prevLabel: "← Prev Week",
        nextLabel: "Next Week →",
        dateLabel: fmtWeekRange(monday),
        prevOnclick: "scheduleWeekOffset--;renderPortalBody()",
        nextOnclick: "scheduleWeekOffset++;renderPortalBody()",
        todayOnclick: "scheduleWeekOffset=0;renderPortalBody()",
        showToday: scheduleWeekOffset !== 0,
      })}
      <div style="margin:10px 0">
        <button class="btn small outline" onclick="printSchedule();">🖨️ Print Schedule</button>
      </div>`;
    html += weekBoxHTML(weekKey, monday);
    return html;
  }
  if (session.isMaster) {
    let html = `${chatNotifPermissionHTML()}<label class="weekend-toggle"><input type="checkbox" ${
      db.settings.showSunSchedule ? "checked" : ""
    } onchange="db.settings.showSunSchedule=this.checked;renderPortalBody()"> Show SUN (Sundays)</label>`;
    // Only still-unapproved requests live above the schedule. Approving
    // one takes it off this list; the entry itself stays in Firestore and
    // shows on that employee's Time Off History.
    const pendingTimeOff = visibleTimeOffRequests()
      .filter((r) => r.status === "pending")
      .sort((a, b) =>
        reqDateRange(a).startDate.localeCompare(reqDateRange(b).startDate)
      );
    html += `<div class="schedule-request-boards">`;
    html += `<details ${scheduleDetailsOpenAttr("timeOff", false)} style="margin-top:10px">
      <summary class="section-title" style="cursor:pointer;display:inline-flex" onclick="noteScheduleSectionToggle('timeOff', this.parentElement)">Time Off Requests${
        pendingTimeOff.length
          ? ` <span class="pill" style="margin-left:8px">${pendingTimeOff.length}</span>`
          : ""
      }</summary>
      <p style="font-size:12.5px;color:var(--ink-soft);margin:8px 0">Pending requests only. Approved and denied requests are kept on each employee's page.</p>`;
    html += pendingTimeOff.length
      ? pendingTimeOff
          .map((r) => {
            const emp = db.employees.find((e) => e.id === r.employeeId);
            return `<div class="card"><strong>${
              emp ? emp.name : "—"
            }</strong> — ${fmtReqDateRange(r)} ${formatTime12hr(
              r.start
            )} - ${formatTime12hr(r.end)} — <strong>${r.status}</strong>
        ${
          r.comment
            ? `<br><span style="font-size:12.5px;color:var(--ink-soft)">${r.comment}</span>`
            : ""
        }
        ${timeOffSubmittedHTML(r)}
        <div class="modal-actions" style="justify-content:flex-start;margin-top:8px">
          <button class="btn small" onclick="respondRequest('${r.id}','approved')">Approve</button><button class="btn small danger" onclick="respondRequest('${r.id}','denied')">Deny</button>
          <button class="btn small outline" onclick="editTimeOffRequestFlow('${
            r.id
          }')">Edit</button>
        </div></div>`;
          })
          .join("")
      : '<p class="empty-note">No pending requests.</p>';
    html += `</details>`;
    html += pickupRequestsSectionHTML();
    html += `</div>`;
    html += shiftSwapSectionHTML();

    const monday = addDays(startOfWeekMonday(new Date()), scheduleWeekOffset * 7);
    const weekKey = weekKeyOf(monday);
    const published = isWeekPublished(weekKey);
    html += `<h2 class="section-title" style="margin-top:22px">Weekly Schedule</h2>
      ${carouselNavHTML({
        prevLabel: "← Prev Week",
        nextLabel: "Next Week →",
        dateLabel: fmtWeekRange(monday),
        prevOnclick: "scheduleWeekOffset--;renderPortalBody()",
        nextOnclick: "scheduleWeekOffset++;renderPortalBody()",
        todayOnclick: "scheduleWeekOffset=0;renderPortalBody()",
        showToday: scheduleWeekOffset !== 0,
      })}
      <div style="margin:10px 0">
        <button class="btn small ${
          published ? "outline" : ""
        }" onclick="toggleWeekPublished('${weekKey}')">${
      published ? "✓ Published — Unpublish" : "📢 Publish This Week"
    }</button>
        <button class="btn small outline" onclick="printSchedule();">🖨️ Print Schedule</button>
      </div>`;
    html += weekBoxHTML(weekKey, monday);
    html += openShiftsAdminHTML(weekKey, monday);
    html += closedDatesCalendarHTML();
    return html;
  }

  // Regular employee — sections are reorderable and the order is saved to
  // their own employee record (see getScheduleSectionOrder/moveScheduleSection).
  const monday = addDays(startOfWeekMonday(new Date()), scheduleWeekOffset * 7);
  const weekKey = weekKeyOf(monday);
  const sections = {
    mySchedule: () =>
      `<h2 class="section-title">My Schedule <button class="btn small" onclick="requestTimeOffFlow()">Time Off Request</button> <button class="btn small outline" onclick="openShiftSwapFlow()">Request Shift Swap</button></h2>${myUpcomingScheduleHTML()}`,
    myTimeOff: () =>
      `<details style="margin-top:22px"><summary class="section-title" style="cursor:pointer;display:inline-flex;font-size:22px">My Time Off Requests</summary>${myTimeOffListHTML(
        true
      )}</details>`,
    shiftSwap: () => shiftSwapSectionHTML(),
    weeklySchedule: () =>
      `<h2 class="section-title" style="margin-top:22px">Weekly Schedule</h2>
      ${carouselNavHTML({
        prevLabel: "← Prev Week",
        nextLabel: "Next Week →",
        dateLabel: fmtWeekRange(monday),
        prevOnclick: "scheduleWeekOffset--;renderPortalBody()",
        nextOnclick: "scheduleWeekOffset++;renderPortalBody()",
        todayOnclick: "scheduleWeekOffset=0;renderPortalBody()",
        showToday: scheduleWeekOffset !== 0,
      })}
      <div style="margin:10px 0">
        <button class="btn small outline" onclick="exportMyScheduleICS()">📅 Add My Shifts to Calendar</button>
        <button class="btn small outline" onclick="printSchedule();">🖨️ Print Schedule</button>
      </div>
      ${weekBoxHTML(weekKey, monday)}`,
    openShifts: () => myOpenShiftsHTML(weekKey),
  };
  const order = getScheduleSectionOrder();
  return order
    .map((key) => scheduleSectionWrap(key, order, sections[key] ? sections[key]() : ""))
    .join("");
}

/* ============================================================
   OPEN SHIFTS — shifts posted with no employee attached, that any employee
   can request to pick up; master approves or denies exactly like a Time
   Off or Shift Swap request. Built on top of the EXISTING scheduleShifts
   and shiftSwaps collections instead of a new collection:
     - An open shift "slot" is just a normal scheduleShifts doc, stored
       under a reserved pseudo employee id ("OPEN" + random) instead of a
       real one — master already has unrestricted read/write on this
       collection. Every other feature walks the schedule by a real
       employee id, so a slot never appears as someone's shift. The Open
       Shifts lists and the schedule grid's Available row are the only
       readers that look these ids up on purpose. Calling someone off
       (confirmCallOff) posts the vacated hours as one of these slots, so
       pickup is the same path as "+ Add Open Shift". The absence itself
       is a timeOffRequests doc with kind "absence" (master can already
       create those) — not a new collection.
     - A request to pick one up is an ordinary shiftSwaps "transfer" doc
       (requesterId = the real employee, targetId = the pseudo slot id,
       targetShiftRef = {weekKey,dayKey}) submitted straight into
       "pending_master" status, skipping the normal target-employee
       approval stage since there's no real target employee. The existing
       respondShiftSwapAsMaster/applyShiftSwap functions handle the rest
       completely unmodified — approving it deletes the pseudo slot doc and
       creates the real employee's shift, exactly like approving a normal
       shift transfer already does.
   ============================================================ */
const OPEN_SHIFT_PREFIX = "OPEN";
function isOpenShiftId(empId) {
  return typeof empId === "string" && empId.startsWith(OPEN_SHIFT_PREFIX);
}
function openShiftsForWeek(weekKey) {
  const wk = db.schedule[weekKey] || {};
  const out = [];
  Object.keys(wk).forEach((empId) => {
    if (!isOpenShiftId(empId)) return;
    Object.keys(wk[empId]).forEach((dayKey) => {
      out.push({ pseudoId: empId, dayKey, ...wk[empId][dayKey] });
    });
  });
  return out.sort((a, b) =>
    a.dayKey === b.dayKey
      ? a.start.localeCompare(b.start)
      : ALL_DAYS.indexOf(a.dayKey) - ALL_DAYS.indexOf(b.dayKey)
  );
}
// Pending (not yet decided) pickup requests targeting a given open slot.
function pendingRequestsForOpenShift(pseudoId, weekKey, dayKey) {
  return db.shiftSwaps.filter(
    (r) =>
      r.status === "pending_master" &&
      r.targetId === pseudoId &&
      r.targetShiftRef &&
      r.targetShiftRef.weekKey === weekKey &&
      r.targetShiftRef.dayKey === dayKey
  );
}
function openShiftsAdminHTML(weekKey, monday) {
  const shifts = openShiftsForWeek(weekKey);
  return `<h2 class="section-title" style="margin-top:22px">Open Shifts <button class="btn small" onclick="addOpenShiftFlow()">+ Add Open Shift</button></h2>
    <p style="font-size:12.5px;color:var(--ink-soft);margin-bottom:10px">Any employee can request one of these from their Schedule tab once this week is published — you get final say, same as Time Off and Shift Swap requests. Posting one doesn't change which week you're viewing here — pick any date in the form, including future weeks.</p>
    ${
      shifts.length
        ? shifts
            .map((s) => {
              const pending = pendingRequestsForOpenShift(s.pseudoId, weekKey, s.dayKey);
              return `<div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
          <strong>${s.dayKey} ${formatTime12hr(s.start)} - ${formatTime12hr(
                s.end
              )}${s.role ? ` · ${escHtmlAttr(s.role)}` : ""}</strong>
          <span class="pill ${pending.length ? "" : "inactive"}">${
                pending.length
                  ? `${pending.length} request${pending.length === 1 ? "" : "s"} pending`
                  : "OPEN"
              }</span>
        </div>
        ${
          s.notes
            ? `<p style="font-size:12.5px;color:var(--ink-soft);margin:4px 0 0">${escHtmlAttr(
                s.notes
              )}</p>`
            : ""
        }
        <div class="modal-actions" style="justify-content:flex-start;margin-top:8px">
          <button class="btn small danger" onclick="deleteOpenShift('${weekKey}','${
                s.pseudoId
              }','${s.dayKey}')">Delete</button>
        </div>
      </div>`;
            })
            .join("")
        : '<p class="empty-note">No open shifts posted for this week.</p>'
    }`;
}
// Sun=0..Sat=6 (native Date.getDay()) mapped onto this app's day-key
// convention, so a picked calendar date lands in the right weekly bucket
// regardless of which week is currently being viewed.
function dayKeyForDate(dateISO) {
  const map = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
  return map[new Date(dateISO + "T00:00:00").getDay()];
}
function addOpenShiftFlow() {
  openModal(`<h3>Add Open Shift</h3>
    <div class="field"><label>Date</label><input type="date" id="os-date" value="${todayISO()}"></div>
    <div class="field"><label>Start</label><input type="time" id="os-start" value="09:00"></div>
    <div class="field"><label>End</label><input type="time" id="os-end" value="17:00"></div>
    <div class="field"><label>Role (optional)</label><input type="text" id="os-role" placeholder="e.g. Kitchen"></div>
    <div class="field"><label>Notes (optional)</label><textarea id="os-notes"></textarea></div>
    <div class="modal-actions"><button class="btn" onclick="saveOpenShift()">Post Shift</button></div>`);
}
function saveOpenShift() {
  const dateISO = document.getElementById("os-date").value;
  if (!dateISO) {
    alert("Pick a date.");
    return;
  }
  const closure = closureForScheduleDate(dateISO);
  if (closure) {
    alert(
      closure.name
        ? `The store is closed ${dateISO} (${closure.name}). This shift was not posted.`
        : `The store is closed ${dateISO}. This shift was not posted.`
    );
    return;
  }
  const dayKey = dayKeyForDate(dateISO);
  const weekKey = weekKeyOf(new Date(dateISO + "T00:00:00"));
  const start = document.getElementById("os-start").value;
  const end = document.getElementById("os-end").value;
  const role = document.getElementById("os-role").value.trim();
  const notes = document.getElementById("os-notes").value.trim();
  const pseudoId = newId(OPEN_SHIFT_PREFIX);
  const shift = { start, end, notes, role };
  if (!db.schedule[weekKey]) db.schedule[weekKey] = {};
  db.schedule[weekKey][pseudoId] = { [dayKey]: shift };
  fsdb
    .collection("scheduleShifts")
    .doc(`${weekKey}__${pseudoId}__${dayKey}`)
    .set(shift)
    .catch((err) => console.error("Save open shift failed:", err));
  closeModal();
  renderPortalBody();
}
function deleteOpenShift(weekKey, pseudoId, dayKey) {
  const pending = pendingRequestsForOpenShift(pseudoId, weekKey, dayKey);
  if (
    !confirm(
      pending.length
        ? `${pending.length} pending request${
            pending.length === 1 ? "" : "s"
          } for this shift will be denied. Delete it anyway?`
        : "Delete this open shift?"
    )
  )
    return;
  if (db.schedule[weekKey] && db.schedule[weekKey][pseudoId]) {
    delete db.schedule[weekKey][pseudoId][dayKey];
  }
  fsdb
    .collection("scheduleShifts")
    .doc(`${weekKey}__${pseudoId}__${dayKey}`)
    .delete()
    .catch((err) => console.error("Delete open shift failed:", err));
  pending.forEach((r) => {
    r.status = "denied_by_master";
    r.masterComment = "Shift removed.";
    fsdb
      .collection("shiftSwaps")
      .doc(r.id)
      .update({ status: r.status, masterComment: r.masterComment })
      .catch((err) => console.error("Auto-deny stale open shift request failed:", err));
  });
  renderPortalBody();
}
// Employee-facing: open shifts for the week being viewed, once it's
// published (same gate as the real schedule grid). Requesting one creates
// a normal shift-swap "transfer" request pointed at the pseudo slot, which
// then shows up in the existing Shift Swap Requests list below, waiting on
// the master exactly like any other request.
function myOpenShiftsHTML(weekKey) {
  if (!isWeekPublished(weekKey)) return "";
  const shifts = openShiftsForWeek(weekKey);
  if (!shifts.length) return "";
  return `<h2 class="section-title" style="margin-top:22px">Open Shifts</h2>
    <p style="font-size:12.5px;color:var(--ink-soft);margin-bottom:10px">Request one below — the master account gives final approval, same as a shift swap.</p>
    ${shifts
      .map((s) => {
        const actionHTML = openShiftPickupActionHTML(weekKey, s);
        return `<div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
            <strong>${s.dayKey} ${formatTime12hr(s.start)} - ${formatTime12hr(
          s.end
        )}${s.role ? ` · ${escHtmlAttr(s.role)}` : ""}</strong>
            ${actionHTML}
          </div>
          ${
            s.notes
              ? `<p style="font-size:12.5px;color:var(--ink-soft);margin:4px 0 0">${escHtmlAttr(
                  s.notes
                )}</p>`
              : ""
          }
        </div>`;
      })
      .join("")}`;
}
// Same eligibility the Open Shifts list uses, so a click on the schedule's
// Available row offers the identical pickup — not a second mechanism.
function openShiftPickupActionHTML(weekKey, s) {
  const myId = session.employeeId;
  if (!myId) return "";
  const monday = mondayFromWeekKey(weekKey);
  const dayIdx = ALL_DAYS.indexOf(s.dayKey);
  const dateISO = isoDate(addDays(monday, dayIdx));
  const alreadyScheduled = !!((db.schedule[weekKey] || {})[myId] || {})[s.dayKey];
  const onTimeOff = db.timeOffRequests.some(
    (r) =>
      r.employeeId === myId &&
      timeOffRequestVisible(r) &&
      reqCoversDate(r, dateISO) &&
      r.status !== "denied"
  );
  const myPending = db.shiftSwaps.some(
    (r) =>
      r.requesterId === myId &&
      r.targetId === s.pseudoId &&
      r.targetShiftRef &&
      r.targetShiftRef.weekKey === weekKey &&
      r.targetShiftRef.dayKey === s.dayKey &&
      r.status === "pending_master"
  );
  if (myPending) return `<span class="pill">Request Pending</span>`;
  if (alreadyScheduled)
    return `<span class="pill inactive">Already scheduled that day</span>`;
  if (onTimeOff)
    return `<span class="pill inactive">You have time off that day</span>`;
  return `<button class="btn small" onclick="requestOpenShift('${weekKey}','${s.pseudoId}','${s.dayKey}')">Request This Shift</button>`;
}
function requestOpenShift(weekKey, pseudoId, dayKey) {
  const dateISO = StoreClosures.scheduleDateForDay(weekKey, dayKey);
  const closure = closureForScheduleDate(dateISO);
  if (closure) {
    alert(
      closure.name
        ? `The store is closed ${dateISO} (${closure.name}). That shift can't be requested.`
        : `The store is closed ${dateISO}. That shift can't be requested.`
    );
    return;
  }
  if (!confirm("Request this shift? The master account will need to approve it before it's on your schedule.")) return;
  closeModal();
  const req = {
    kind: "transfer",
    requesterId: session.employeeId,
    targetId: pseudoId,
    requesterShiftRef: null,
    targetShiftRef: { weekKey, dayKey },
    status: "pending_master",
    requesterComment: "",
    targetComment: "",
    masterComment: "",
    keyholderConflict: "",
    createdAt: new Date().toISOString(),
  };
  const id = newId("sw");
  db.shiftSwaps.push({ id, ...req });
  fsdb
    .collection("shiftSwaps")
    .doc(id)
    .set(req)
    .catch((err) => rejectShiftSwapWrite(id, err));
  renderPortalBody();
}

let closedDatesMonthOffset = 0;
function storeClosureRecords() {
  if (db.closedDateRecords && db.closedDateRecords.length) return db.closedDateRecords;
  return db.closedDates || [];
}
function closureForScheduleDate(dateISO) {
  return StoreClosures.closureForDate(dateISO, storeClosureRecords());
}
function isStoreClosedOn(dateISO) {
  return db.closedDates.includes(dateISO);
}
function toggleClosedDate(dateISO) {
  const idx = db.closedDates.indexOf(dateISO);
  if (idx >= 0) {
    db.closedDates.splice(idx, 1);
    db.closedDateRecords = (db.closedDateRecords || []).filter((r) => r.id !== dateISO);
    fsdb
      .collection("closedDates")
      .doc(dateISO)
      .delete()
      .catch((err) => console.error("Remove closed date failed:", err));
  } else {
    db.closedDates.push(dateISO);
    if (!db.closedDateRecords) db.closedDateRecords = [];
    db.closedDateRecords.push({ id: dateISO, name: "" });
    fsdb
      .collection("closedDates")
      .doc(dateISO)
      .set({ closed: true })
      .catch((err) => console.error("Add closed date failed:", err));
  }
  renderPortalBody();
}
function closedDatesCalendarHTML() {
  const base = new Date();
  base.setDate(1);
  base.setMonth(base.getMonth() + closedDatesMonthOffset);
  const monthKey = `${base.getFullYear()}-${pad(base.getMonth() + 1)}`;
  return `<h2 class="section-title" style="margin-top:26px">Store Closures</h2>
    <p style="font-size:12.5px;color:var(--ink-soft)">Click a date to toggle the store closed. Pickup is disabled entirely on closed dates — click again if it's toggled by accident.</p>
    ${carouselNavHTML({
      prevLabel: "← Prev",
      nextLabel: "Next →",
      dateLabel: `${MONTHS[base.getMonth()]} ${base.getFullYear()}`,
      prevOnclick: "closedDatesMonthOffset--;renderPortalBody()",
      nextOnclick: "closedDatesMonthOffset++;renderPortalBody()",
      todayOnclick: "closedDatesMonthOffset=0;renderPortalBody()",
      showToday: closedDatesMonthOffset !== 0,
    })}
    <div class="soup-cal-dow cols-7">${dowHeaderHTML(true)}</div>
    <div class="soup-cal cols-7">${buildClosedDatesCalHTML(monthKey)}</div>`;
}
function buildClosedDatesCalHTML(monthKey) {
  const [y, m] = monthKey.split("-").map(Number);
  const last = new Date(y, m, 0);
  let cells = "";
  let leadingPlaced = false;
  for (let d = 1; d <= last.getDate(); d++) {
    const date = new Date(y, m - 1, d);
    let dow = date.getDay();
    dow = dow === 0 ? 6 : dow - 1;
    if (!leadingPlaced) {
      for (let i = 0; i < dow; i++)
        cells += `<div class="soup-cell empty"></div>`;
      leadingPlaced = true;
    }
    const iso = isoDate(date);
    const closure = closureForScheduleDate(iso);
    cells += `<div class="soup-cell ${
      closure ? "closed-date" : ""
    }" style="cursor:pointer" onclick="toggleClosedDate('${iso}')">
      <div class="d">${d}</div>
      ${
        closure
          ? `<div class="closed-label">Closed</div>${
              closure.name
                ? `<div class="closed-name">${escHtml(closure.name)}</div>`
                : ""
            }`
          : ""
      }
    </div>`;
  }
  return cells;
}

// Lists the logged-in employee's own shifts (today onward) across the
// current + next week, in "DAY | DATE | START to END | Notes" form.
function myUpcomingScheduleHTML() {
  const rows = [];
  for (let w = 0; w < 2; w++) {
    const monday = addDays(startOfWeekMonday(new Date()), w * 7);
    const weekKey = weekKeyOf(monday);
    if (!isWeekPublished(weekKey)) continue; // this function is only ever called for employees — never leak a draft week here
    const mySched = weekSchedule(weekKey)[session.employeeId] || {};
    scheduleDayKeys().forEach((dk, i) => {
      const date = addDays(monday, i);
      const iso = isoDate(date);
      if (iso < todayISO()) return;
      const shift = mySched[dk];
      if (shift) rows.push({ weekKey, date, iso, dk, shift });
    });
  }
  rows.sort((a, b) => a.iso.localeCompare(b.iso));
  return `<div class="card">
    <h4>My Upcoming Shifts (next 2 weeks)</h4>
    ${
      rows.length
        ? rows
            .map(
              (
                r
              ) => `<p style="font-size:13.5px;margin:6px 0;display:flex;align-items:center;gap:6px">
      <span>${r.dk} | ${fmtShort(r.date)} | ${formatTime12hr(
                r.shift.start
              )} to ${formatTime12hr(r.shift.end)}${
                r.shift.notes ? ` | ${r.shift.notes}` : ""
              }</span>
      <button class="crew-btn" title="Who's working with me" onclick="openCrewModal('${
        r.weekKey
      }','${
                r.dk
              }')"><svg viewBox="0 0 24 24"><circle cx="12" cy="7" r="4"/><path d="M4 21v-1a8 8 0 0116 0v1"/></svg></button>
    </p>`
            )
            .join("")
        : '<p class="empty-note">No upcoming shifts scheduled.</p>'
    }
  </div>`;
}
// Anyone else (besides me) scheduled that same day whose shift overlaps in
// time with mine — used by the crew button next to each upcoming shift.
function crewForShift(weekKey, dayKey, empId) {
  const sched = weekSchedule(weekKey);
  const myShift = (sched[empId] || {})[dayKey];
  if (!myShift) return [];
  const [msh, msm] = myShift.start.split(":").map(Number);
  const [meh, mem] = myShift.end.split(":").map(Number);
  const myStart = msh * 60 + msm,
    myEnd = meh * 60 + mem;
  const crew = [];
  db.employees
    .filter((e) => e.active && e.id !== empId)
    .forEach((e) => {
      const s = (sched[e.id] || {})[dayKey];
      if (!s) return;
      const [sh, sm] = s.start.split(":").map(Number);
      const [eh, em] = s.end.split(":").map(Number);
      const start = sh * 60 + sm,
        end = eh * 60 + em;
      if (start < myEnd && end > myStart) crew.push({ emp: e, shift: s });
    });
  return crew;
}
function openCrewModal(weekKey, dayKey) {
  const crew = crewForShift(weekKey, dayKey, session.employeeId);
  openModal(`<h3>Working With You — ${refDateLabel({ weekKey, dayKey })}</h3>
    <div class="search-panel-list">
      ${
        crew.length
          ? crew
              .map(
                (c) => `<div class="search-panel-row" style="display:block">
        <strong>${c.emp.name}</strong> — ${formatTime12hr(
                  c.shift.start
                )} to ${formatTime12hr(c.shift.end)}
      </div>`
              )
              .join("")
          : '<div class="search-panel-row">Nobody else scheduled at the same time that day.</div>'
      }
    </div>
    <div class="modal-actions"><button class="btn" onclick="closeModal()">Close</button></div>`);
}

// Same shape as myUpcomingScheduleHTML's data-gathering, but reusable for
// any employee — needed for the shift-swap picker to show both "my shifts"
// and "their shifts".
function getUpcomingShiftsForEmployee(empId) {
  const rows = [];
  for (let w = 0; w < 2; w++) {
    const monday = addDays(startOfWeekMonday(new Date()), w * 7);
    const weekKey = weekKeyOf(monday);
    if (!isWeekPublished(weekKey)) continue; // never offer a draft week's shifts for trading
    const sched = weekSchedule(weekKey)[empId] || {};
    scheduleDayKeys().forEach((dk, i) => {
      const date = addDays(monday, i);
      const iso = isoDate(date);
      if (iso < todayISO()) return;
      const shift = sched[dk];
      if (shift) rows.push({ weekKey, dayKey: dk, iso, date, shift });
    });
  }
  rows.sort((a, b) => a.iso.localeCompare(b.iso));
  return rows;
}
function refDateLabel(ref) {
  if (!ref) return "";
  const monday = new Date(ref.weekKey + "T00:00");
  const idx = ALL_DAYS.indexOf(ref.dayKey);
  const date = addDays(monday, idx);
  return `${ref.dayKey} ${fmtShort(date)}`;
}

/* ---- Creating a swap request ---- */
let swapFlowState = null;
function openShiftSwapFlow() {
  swapFlowState = {
    type: "trade",
    targetId: "",
    requesterShift: null,
    targetShift: null,
    comment: "",
  };
  renderShiftSwapFlow();
}
function renderShiftSwapFlow() {
  const others = db.employees.filter(
    (e) => e.active && e.id !== session.employeeId
  );
  openModal(`<h3>Request Shift Swap</h3>
    <div class="field"><label>Type</label><select id="ss-type" onchange="swapFlowState.type=this.value;swapFlowState.requesterShift=null;swapFlowState.targetShift=null;renderShiftSwapFlow()">
      <option value="trade" ${
        swapFlowState.type === "trade" ? "selected" : ""
      }>Trade shifts</option>
      <option value="giveaway" ${
        swapFlowState.type === "giveaway" ? "selected" : ""
      }>Give away my shift</option>
      <option value="pickup" ${
        swapFlowState.type === "pickup" ? "selected" : ""
      }>Request their shift</option>
    </select></div>
    <div class="field"><label>Other employee</label><select id="ss-target" onchange="swapFlowState.targetId=this.value;swapFlowState.requesterShift=null;swapFlowState.targetShift=null;renderShiftSwapFlow()">
      <option value="">— choose —</option>
      ${others
        .map(
          (e) =>
            `<option value="${e.id}" ${
              swapFlowState.targetId === e.id ? "selected" : ""
            }>${e.name}</option>`
        )
        .join("")}
    </select></div>
    ${swapFlowState.targetId ? shiftPickerSectionHTML() : ""}
    <div class="field"><label>Comment (optional)</label><input type="text" id="ss-comment" value="${escHtmlAttr(
      swapFlowState.comment
    )}" onchange="swapFlowState.comment=this.value"></div>
    <div class="modal-actions">
      <button class="btn outline" onclick="closeModal()">Cancel</button>
      <button class="btn" ${
        canSubmitSwap() ? "" : "disabled"
      } onclick="submitShiftSwap()">Send Request</button>
    </div>`);
}
function shiftPickerSectionHTML() {
  const type = swapFlowState.type;
  let html = "";
  if (type === "trade" || type === "giveaway") {
    const mine = getUpcomingShiftsForEmployee(session.employeeId);
    html += `<div class="field"><label>My shift</label>
      <div class="search-panel-list" style="max-height:150px">
        ${
          mine.length
            ? mine
                .map((r) => {
                  const picked =
                    swapFlowState.requesterShift &&
                    swapFlowState.requesterShift.weekKey === r.weekKey &&
                    swapFlowState.requesterShift.dayKey === r.dayKey;
                  return `<div class="search-panel-row" style="${
                    picked ? "background:var(--green-pale)" : ""
                  }" onclick="selectSwapShift('requesterShift','${
                    r.weekKey
                  }','${r.dayKey}')">${r.dayKey} ${fmtShort(
                    r.date
                  )} — ${formatTime12hr(r.shift.start)} to ${formatTime12hr(
                    r.shift.end
                  )}</div>`;
                })
                .join("")
            : '<div class="search-panel-row">No upcoming shifts.</div>'
        }
      </div>
    </div>`;
  }
  if (type === "trade" || type === "pickup") {
    const theirs = getUpcomingShiftsForEmployee(swapFlowState.targetId);
    html += `<div class="field"><label>Their shift</label>
      <div class="search-panel-list" style="max-height:150px">
        ${
          theirs.length
            ? theirs
                .map((r) => {
                  const picked =
                    swapFlowState.targetShift &&
                    swapFlowState.targetShift.weekKey === r.weekKey &&
                    swapFlowState.targetShift.dayKey === r.dayKey;
                  return `<div class="search-panel-row" style="${
                    picked ? "background:var(--green-pale)" : ""
                  }" onclick="selectSwapShift('targetShift','${r.weekKey}','${
                    r.dayKey
                  }')">${r.dayKey} ${fmtShort(r.date)} — ${formatTime12hr(
                    r.shift.start
                  )} to ${formatTime12hr(r.shift.end)}</div>`;
                })
                .join("")
            : '<div class="search-panel-row">No upcoming shifts.</div>'
        }
      </div>
    </div>`;
  }
  return html;
}
function selectSwapShift(field, weekKey, dayKey) {
  swapFlowState[field] = { weekKey, dayKey };
  renderShiftSwapFlow();
}
function canSubmitSwap() {
  if (!swapFlowState || !swapFlowState.targetId) return false;
  if (swapFlowState.type === "trade")
    return !!(swapFlowState.requesterShift && swapFlowState.targetShift);
  if (swapFlowState.type === "giveaway") return !!swapFlowState.requesterShift;
  if (swapFlowState.type === "pickup") return !!swapFlowState.targetShift;
  return false;
}
function submitShiftSwap() {
  if (!canSubmitSwap()) return;
  const kind = swapFlowState.type === "trade" ? "trade" : "transfer";
  const req = {
    kind,
    requesterId: session.employeeId,
    targetId: swapFlowState.targetId,
    requesterShiftRef: swapFlowState.requesterShift || null,
    targetShiftRef: swapFlowState.targetShift || null,
    status: "pending_employee",
    requesterComment: swapFlowState.comment || "",
    targetComment: "",
    masterComment: "",
    keyholderConflict: "",
    createdAt: new Date().toISOString(),
  };
  const id = newId("sw");
  db.shiftSwaps.push({ id, ...req });
  fsdb
    .collection("shiftSwaps")
    .doc(id)
    .set(req)
    .catch((err) => rejectShiftSwapWrite(id, err));
  swapFlowState = null;
  closeModal();
  renderPortalBody();
}

/* ---- Responding to a swap request ---- */
// The other employee approves/denies first. Denying ends it right there —
// nothing goes to master. Approving forwards it to master, and that's the
// point the keyholder-coverage conflict actually gets checked (against
// whichever shift(s) are actually being given up).
function respondShiftSwapAsEmployee(id, approve) {
  const r = db.shiftSwaps.find((x) => x.id === id);
  if (!r) return;
  const comment =
    prompt(
      `Add a comment for this ${approve ? "approval" : "denial"} (optional):`
    ) || "";
  const previous = {
    status: r.status,
    targetComment: r.targetComment,
    keyholderConflict: r.keyholderConflict,
  };
  r.targetComment = comment;
  if (!approve) {
    r.status = "denied_by_employee";
  } else {
    r.status = "pending_master";
    const conflicts = [];
    if (r.requesterShiftRef) {
      const c = checkKeyholderConflict(
        r.requesterShiftRef.weekKey,
        r.requesterShiftRef.dayKey,
        r.requesterId
      );
      if (c) conflicts.push(c);
    }
    if (r.targetShiftRef) {
      const c = checkKeyholderConflict(
        r.targetShiftRef.weekKey,
        r.targetShiftRef.dayKey,
        r.targetId
      );
      if (c) conflicts.push(c);
    }
    r.keyholderConflict = conflicts.join(" ");
  }
  fsdb
    .collection("shiftSwaps")
    .doc(id)
    .update({
      status: r.status,
      targetComment: r.targetComment,
      keyholderConflict: r.keyholderConflict,
    })
    .catch((err) => {
      console.error("Update shift swap failed:", err);
      const current = db.shiftSwaps.find((x) => x.id === id);
      if (current) {
        current.status = previous.status;
        current.targetComment = previous.targetComment;
        current.keyholderConflict = previous.keyholderConflict;
      }
      alert("Couldn't save this response — please try again.");
      renderPortalBody();
    });
  renderPortalBody();
}
// Master has final say. Approving actually changes the schedule; denying
// just closes the request out with nothing changed.
function respondShiftSwapAsMaster(id, approve) {
  const r = db.shiftSwaps.find((x) => x.id === id);
  if (!r) return;
  if (approve) {
    const hits = StoreClosures.closuresTouchedBySwap(r, storeClosureRecords());
    if (hits.length) {
      const names = hits
        .map((h) => (h.name ? `${h.date} (${h.name})` : h.date))
        .join(", ");
      alert(
        `Can't move a shift onto a store closure: ${names}. Nothing was changed.`
      );
      return;
    }
  }
  const scrollY = pageScrollY();
  const comment =
    prompt(
      `Add a comment for this ${approve ? "approval" : "denial"} (optional):`
    ) || "";
  r.masterComment = comment;
  // Open-shift pickups are ordinary shiftSwaps and land here too. Pin the
  // section open before the write so this re-render AND the snapshot
  // re-render from applyShiftSwap's schedule update both leave it open —
  // including when this decision clears the last pending request, which
  // used to fall back to the closed default and reveal the weekly schedule.
  scheduleRequestSectionsOpen.shiftSwap = true;
  if (isOpenShiftId(r.targetId)) scheduleRequestSectionsOpen.pickupRequests = true;
  if (!approve) {
    r.status = "denied_by_master";
    fsdb
      .collection("shiftSwaps")
      .doc(id)
      .update({ status: r.status, masterComment: r.masterComment })
      .catch((err) => console.error("Update shift swap failed:", err));
    rerenderKeepingSchedulePlace(scrollY);
    return;
  }
  r.status = "approved";
  applyShiftSwap(r);
  fsdb
    .collection("shiftSwaps")
    .doc(id)
    .update({ status: r.status, masterComment: r.masterComment })
    .catch((err) => console.error("Update shift swap failed:", err));
  rerenderKeepingSchedulePlace(scrollY);
}
// Actually moves the shift(s) on the schedule. A trade swaps two shifts
// between the two employees; a transfer moves one shift from whoever has
// it to whoever's picking it up. Records the matching stat on each
// employee involved (traded / dropped+pickedUp).
function applyShiftSwap(r) {
  const batch = fsdb.batch();
  if (r.kind === "trade") {
    const reqRef = r.requesterShiftRef,
      tgtRef = r.targetShiftRef;
    const reqShift = (weekSchedule(reqRef.weekKey)[r.requesterId] || {})[
      reqRef.dayKey
    ];
    const tgtShift = (weekSchedule(tgtRef.weekKey)[r.targetId] || {})[
      tgtRef.dayKey
    ];
    if (!reqShift || !tgtShift) return; // one side's shift changed/vanished since the request was made — bail safely, nothing applied
    if (!weekSchedule(reqRef.weekKey)[r.targetId])
      weekSchedule(reqRef.weekKey)[r.targetId] = {};
    if (!weekSchedule(tgtRef.weekKey)[r.requesterId])
      weekSchedule(tgtRef.weekKey)[r.requesterId] = {};
    delete weekSchedule(reqRef.weekKey)[r.requesterId][reqRef.dayKey];
    delete weekSchedule(tgtRef.weekKey)[r.targetId][tgtRef.dayKey];
    weekSchedule(tgtRef.weekKey)[r.requesterId][tgtRef.dayKey] = tgtShift;
    weekSchedule(reqRef.weekKey)[r.targetId][reqRef.dayKey] = reqShift;
    batch.delete(
      fsdb
        .collection("scheduleShifts")
        .doc(`${reqRef.weekKey}__${r.requesterId}__${reqRef.dayKey}`)
    );
    batch.delete(
      fsdb
        .collection("scheduleShifts")
        .doc(`${tgtRef.weekKey}__${r.targetId}__${tgtRef.dayKey}`)
    );
    batch.set(
      fsdb
        .collection("scheduleShifts")
        .doc(`${tgtRef.weekKey}__${r.requesterId}__${tgtRef.dayKey}`),
      tgtShift
    );
    batch.set(
      fsdb
        .collection("scheduleShifts")
        .doc(`${reqRef.weekKey}__${r.targetId}__${reqRef.dayKey}`),
      reqShift
    );
    batch
      .commit()
      .catch((err) => console.error("Apply shift trade failed:", err));
    recordStatForEmployee(r.requesterId, "traded");
    recordStatForEmployee(r.targetId, "traded");
  } else {
    const giving = r.requesterShiftRef ? r.requesterId : r.targetId;
    const receiving = r.requesterShiftRef ? r.targetId : r.requesterId;
    const ref = r.requesterShiftRef || r.targetShiftRef;
    const shift = (weekSchedule(ref.weekKey)[giving] || {})[ref.dayKey];
    if (!shift) return; // shift changed/vanished since the request was made
    if (!weekSchedule(ref.weekKey)[receiving])
      weekSchedule(ref.weekKey)[receiving] = {};
    delete weekSchedule(ref.weekKey)[giving][ref.dayKey];
    weekSchedule(ref.weekKey)[receiving][ref.dayKey] = shift;
    batch.delete(
      fsdb
        .collection("scheduleShifts")
        .doc(`${ref.weekKey}__${giving}__${ref.dayKey}`)
    );
    batch.set(
      fsdb
        .collection("scheduleShifts")
        .doc(`${ref.weekKey}__${receiving}__${ref.dayKey}`),
      shift
    );
    batch
      .commit()
      .catch((err) => console.error("Apply shift transfer failed:", err));
    recordStatForEmployee(giving, "dropped");
    recordStatForEmployee(receiving, "pickedUp");
  }
}

/* ---- Rendering ---- */
function shiftSwapDescription(r) {
  const reqEmp = db.employees.find((e) => e.id === r.requesterId);
  const tgtEmp = db.employees.find((e) => e.id === r.targetId);
  const reqName = reqEmp ? reqEmp.name : "—",
    tgtName = tgtEmp ? tgtEmp.name : "—";
  if (isOpenShiftId(r.targetId))
    return `${reqName} requests the open ${refDateLabel(r.targetShiftRef)} shift`;
  if (r.kind === "trade")
    return `${reqName} ↔ ${tgtName}: trade ${refDateLabel(
      r.requesterShiftRef
    )} for ${refDateLabel(r.targetShiftRef)}`;
  if (r.requesterShiftRef)
    return `${reqName} gives their ${refDateLabel(
      r.requesterShiftRef
    )} shift to ${tgtName}`;
  return `${reqName} requests ${tgtName}'s ${refDateLabel(
    r.targetShiftRef
  )} shift`;
}
const SWAP_STATUS_LABEL = {
  pending_employee: "Waiting on employee",
  pending_master: "Waiting on management",
  approved: "Approved",
  denied_by_employee: "Denied by employee",
  denied_by_master: "Denied by management",
};
function shiftSwapCardHTML(r) {
  const reqEmp = db.employees.find((e) => e.id === r.requesterId);
  const tgtEmp = db.employees.find((e) => e.id === r.targetId);
  const desc = shiftSwapDescription(r);
  const isTargetWaitingOnMe =
    !session.isMaster &&
    r.status === "pending_employee" &&
    r.targetId === session.employeeId;
  const isMasterWaiting = session.isMaster && r.status === "pending_master";
  let actions = "";
  if (isTargetWaitingOnMe)
    actions = `<button class="btn small" onclick="respondShiftSwapAsEmployee('${r.id}',true)">Approve</button> <button class="btn small danger" onclick="respondShiftSwapAsEmployee('${r.id}',false)">Deny</button>`;
  else if (isMasterWaiting)
    actions = `<button class="btn small" onclick="respondShiftSwapAsMaster('${r.id}',true)">Approve</button> <button class="btn small danger" onclick="respondShiftSwapAsMaster('${r.id}',false)">Deny</button>`;
  return `<div class="card" style="${
    r.status === "pending_master" ? "border-color:var(--terracotta)" : ""
  }">
    <strong>${desc}</strong><br><span style="font-size:12.5px;color:var(--ink-soft)">${
    SWAP_STATUS_LABEL[r.status] || r.status
  }</span>
    ${
      r.requesterComment
        ? `<br><span style="font-size:12.5px;color:var(--ink-soft)">${
            reqEmp ? reqEmp.name : ""
          }: ${escHtmlAttr(r.requesterComment)}</span>`
        : ""
    }
    ${
      r.targetComment
        ? `<br><span style="font-size:12.5px;color:var(--ink-soft)">${
            tgtEmp ? tgtEmp.name : ""
          }: ${escHtmlAttr(r.targetComment)}</span>`
        : ""
    }
    ${
      r.masterComment
        ? `<br><span style="font-size:12.5px;color:var(--ink-soft)">Management: ${escHtmlAttr(
            r.masterComment
          )}</span>`
        : ""
    }
    ${
      r.keyholderConflict && session.isMaster
        ? `<br><span style="font-size:12.5px;color:var(--red-flag)">🔑 ${escHtmlAttr(
            r.keyholderConflict
          )}</span>`
        : ""
    }
    ${
      actions
        ? `<div class="modal-actions" style="justify-content:flex-start;margin-top:8px">${actions}</div>`
        : ""
    }
  </div>`;
}
function isOpenShiftPickup(r) {
  return !!(r && isOpenShiftId(r.targetId));
}
function pendingPickupRequests() {
  return db.shiftSwaps
    .filter((r) => isOpenShiftPickup(r) && r.status === "pending_master")
    .sort((a, b) => {
      const aDate = a.targetShiftRef
        ? StoreClosures.scheduleDateForDay(a.targetShiftRef.weekKey, a.targetShiftRef.dayKey)
        : "";
      const bDate = b.targetShiftRef
        ? StoreClosures.scheduleDateForDay(b.targetShiftRef.weekKey, b.targetShiftRef.dayKey)
        : "";
      return aDate.localeCompare(bDate);
    });
}
function pickupShiftWhenLabel(r) {
  const ref = r && r.targetShiftRef;
  if (!ref || !ref.weekKey || !ref.dayKey) return "Shift unavailable";
  const dateISO = StoreClosures.scheduleDateForDay(ref.weekKey, ref.dayKey);
  const shift = (((db.schedule[ref.weekKey] || {})[r.targetId] || {})[ref.dayKey]) || null;
  const timeLabel = shift
    ? ` ${formatTime12hr(shift.start)} - ${formatTime12hr(shift.end)}`
    : "";
  return `${dateISO}${timeLabel}`;
}
function pickupRequestCardHTML(r) {
  const emp = db.employees.find((e) => e.id === r.requesterId);
  return `<div class="card"><strong>${
    emp ? emp.name : "—"
  }</strong> — ${pickupShiftWhenLabel(r)} — <strong>pending</strong>
        ${timeOffSubmittedHTML(r)}
        <div class="modal-actions" style="justify-content:flex-start;margin-top:8px">
          <button class="btn small" onclick="respondShiftSwapAsMaster('${r.id}',true)">Approve</button><button class="btn small danger" onclick="respondShiftSwapAsMaster('${r.id}',false)">Deny</button>
        </div></div>`;
}
function pickupRequestsSectionHTML() {
  const pending = pendingPickupRequests();
  return `<details ${scheduleDetailsOpenAttr(
    "pickupRequests",
    pending.length > 0
  )} style="margin-top:10px">
      <summary class="section-title" style="cursor:pointer;display:inline-flex" onclick="noteScheduleSectionToggle('pickupRequests', this.parentElement)">Pickup Requests${
        pending.length
          ? ` <span class="pill" style="margin-left:8px">${pending.length}</span>`
          : ""
      }</summary>
      <p style="font-size:12.5px;color:var(--ink-soft);margin:8px 0">Pending open-shift pickup requests. Approve to put the shift on that employee's schedule.</p>
      ${
        pending.length
          ? pending.map(pickupRequestCardHTML).join("")
          : '<p class="empty-note">No pending pickup requests.</p>'
      }
    </details>`;
}
function shiftSwapSectionHTML() {
  if (session.isDisplay) return "";
  const mine = session.isMaster
    ? db.shiftSwaps.filter((r) => !isOpenShiftPickup(r) || r.status !== "pending_master")
    : db.shiftSwaps.filter(
        (r) =>
          r.requesterId === session.employeeId ||
          r.targetId === session.employeeId
      );
  if (!mine.length) return "";
  const active = mine.filter((r) =>
    session.isMaster
      ? r.status === "pending_master"
      : r.status === "pending_employee" || r.status === "pending_master"
  );
  const past = mine.filter((r) => !active.includes(r));
  let html = `<details style="margin-top:16px" ${scheduleDetailsOpenAttr("shiftSwap", active.length > 0)}>
    <summary class="section-title" style="cursor:pointer;display:inline-flex;font-size:20px" onclick="noteScheduleSectionToggle('shiftSwap', this.parentElement)">Shift Swap Requests${
      active.length
        ? ` <span class="pill" style="margin-left:8px">${active.length}</span>`
        : ""
    }</summary>`;
  html += active.length
    ? active.map(shiftSwapCardHTML).join("")
    : '<p class="empty-note">Nothing pending.</p>';
  if (past.length)
    html += `<details style="margin-top:8px" ${scheduleDetailsOpenAttr("shiftSwapPast", false)}><summary style="cursor:pointer;font-size:13px;color:var(--brown-light)" onclick="noteScheduleSectionToggle('shiftSwapPast', this.parentElement)">Past requests (${
      past.length
    })</summary>${past.map(shiftSwapCardHTML).join("")}</details>`;
  html += `</details>`;
  return html;
}

function myTimeOffListHTML(skipHeading) {
  const mine = visibleTimeOffRequests().filter(
    (r) => r.employeeId === session.employeeId
  );
  const upcoming = mine
    .filter((r) => reqDateRange(r).endDate >= todayISO())
    .sort((a, b) =>
      reqDateRange(a).startDate.localeCompare(reqDateRange(b).startDate)
    );
  const past = mine
    .filter((r) => reqDateRange(r).endDate < todayISO())
    .sort((a, b) =>
      reqDateRange(b).startDate.localeCompare(reqDateRange(a).startDate)
    );
  return `${
    skipHeading ? "" : '<h2 class="section-title">My Time Off Requests</h2>'
  }
    ${
      upcoming.length
        ? upcoming.map(timeOffRowHTML).join("")
        : '<p class="empty-note">No upcoming requests.</p>'
    }
    ${
      past.length
        ? `<details style="margin-top:8px"><summary style="cursor:pointer;font-size:13px;color:var(--brown-light)">Past requests (${
            past.length
          })</summary>${past.map(timeOffRowHTML).join("")}</details>`
        : ""
    }`;
}
function timeOffSubmittedHTML(r) {
  const label = ScheduleRequests.formatSubmitted(r && (r.submittedAt || r.createdAt));
  const late = !!(r && ScheduleRequests.isAfterPublish(r, db.publishedWeekAt || {}));
  return `<br><span class="timeoff-submitted">${escHtml(label)}</span>${
    late
      ? ` <span class="pill after-publish" title="Submitted after this schedule was published">After publish</span>`
      : ""
  }`;
}
function timeOffRowHTML(r) {
  return `<div class="timeoff-list-item">${fmtReqDateRange(r)} ${formatTime12hr(
    r.start
  )} - ${formatTime12hr(r.end)} <span class="timeoff-status ${r.status}">${
    r.status
  }</span>
    ${timeOffSubmittedHTML(r)}
    ${
      r.comment
        ? `<br><span style="font-size:12px;color:var(--ink-soft)">Reason: ${r.comment}</span>`
        : ""
    }
    ${
      r.responseComment
        ? `<br><span style="font-size:12px;color:var(--ink-soft)">Manager: ${r.responseComment}</span>`
        : ""
    }</div>`;
}

function isWeekPublished(weekKey) {
  return db.publishedWeeks.includes(weekKey);
}
function toggleWeekPublished(weekKey) {
  const idx = db.publishedWeeks.indexOf(weekKey);
  if (idx >= 0) {
    db.publishedWeeks.splice(idx, 1);
    if (db.publishedWeekAt) delete db.publishedWeekAt[weekKey];
    fsdb
      .collection("publishedWeeks")
      .doc(weekKey)
      .delete()
      .catch((err) => console.error("Unpublish week failed:", err));
  } else {
    db.publishedWeeks.push(weekKey);
    fsdb
      .collection("publishedWeeks")
      .doc(weekKey)
      .set({
        published: true,
        publishedAt: firebase.firestore.FieldValue.serverTimestamp(),
      })
      .catch((err) => console.error("Publish week failed:", err));
  }
  renderPortalBody();
}
// An employee's ROW still appears in a week's schedule if they're
// currently active, OR — even if they're now fully inactive — if they
// have real shift data recorded for this exact week. That second case is
// what keeps past shift history visible after deactivating someone,
// instead of erasing it from the schedule retroactively (the old bug).
function employeeShowsInWeek(emp, weekKey) {
  if (emp.active) return true;
  const sched = (db.schedule[weekKey] || {})[emp.id];
  return !!(sched && Object.keys(sched).length);
}
function closureConflictHTML(timeLabel, extraHtml) {
  return `<div class="closure-conflicts"><div class="shift-card conflict"><span class="conflict-tag">⚠ On closed day</span>${timeLabel}${
    extraHtml || ""
  }</div></div>`;
}
function columnHasShift(weekKey, dayKey) {
  const sched = db.schedule[weekKey] || {};
  return Object.keys(sched).some((empId) => sched[empId] && sched[empId][dayKey]);
}
function weekBoxHTML(weekKey, monday, hideHours) {
  if (!session.isMaster && !isWeekPublished(weekKey)) {
    return `<p class="empty-note" style="padding:14px 4px">The schedule for this week hasn't been published yet — check back soon.</p>`;
  }
  const sched = weekSchedule(weekKey);
  const days = scheduleDayKeys();
  const roles = [...new Set(db.employees.filter((e) => employeeShowsInWeek(e, weekKey)).map((e) => e.role))];
  let rows = "";
  const closures = days.map((dk, i) => closureForScheduleDate(isoDate(addDays(monday, i))));
  roles.forEach((role) => {
    rows += `<div class="sched-role-row"><span class="sched-role-label">${escHtml(role)}</span></div>`;
    db.employees.filter((e) => employeeShowsInWeek(e, weekKey) && e.role === role).forEach((emp, empIndex) => {
      const canEditRow = session.isMaster || (!session.isMaster && session.employeeId === emp.id);
      const isSelf = !session.isMaster && session.employeeId === emp.id;
      const selfClass = isSelf ? " own-row" : "";
      const shade = empIndex % 2 === 1 ? " print-shade" : "";
      const showHours = !hideHours && (session.isMaster || isSelf);
      const hoursLabel = showHours ? `<span class="sched-hours-label">${round1(weeklyHoursForEmployee(weekKey, emp.id))} hrs</span>` : "";
      rows += `<div class="sched-name${selfClass}${shade}"><div class="sched-name-row">${session.isMaster && !hideHours ? `<button class="magic-btn" title="Fill typical schedule" onclick="magicFill('${weekKey}','${emp.id}')">🪄</button>` : ""}${emp.keyholder ? `<span class="sched-keyholder">🔑 </span>` : ""}<span style="cursor:pointer" onclick="showProfile('${emp.id}')">${emp.name}</span></div>${hoursLabel}</div>`;
      days.forEach((dk, i) => {
        const date = addDays(monday, i);
        const dateISO = isoDate(date);
        const closure = closures[i];
        const closedClass = closure ? " is-closed" : "";
        if (emp.deactivateDate && dateISO >= emp.deactivateDate) {
          rows += `<div class="sched-cell${closedClass}${shade}${isSelf ? " own-row" : ""}" data-day-col="${
            i + 2
          }"></div>`;
          return;
        }
        const cellData = (sched[emp.id] || {})[dk];
        const req = db.timeOffRequests.find((r) => r.employeeId === emp.id && timeOffRequestVisible(r) && reqCoversDate(r, dateISO) && r.status !== "denied");
        const isReq = !!req;
        const hasShift = !!cellData;
        const timeOffDot = isReq
          ? ` <span title="Time off also ${req.status} for part of this day" style="color:var(--terracotta)">•</span>`
          : "";
        const noteText = scheduleNoteHTML(hasShift && cellData.notes);
        let label = "";
        if (closure && hasShift) {
          label = closureConflictHTML(
            `${formatTime12hr(cellData.start)} - ${formatTime12hr(cellData.end)}`,
            `${timeOffDot}${noteText}`
          );
        } else if (closure) {
          label = "";
        } else if (hasShift) {
          label = `${formatTime12hr(cellData.start)} - ${formatTime12hr(cellData.end)}${timeOffDot}`;
        } else if (isReq) {
          label = `Off${req.status === "pending" ? " ?" : ""}`;
        }
        const clickable = hideHours ? "" : session.isMaster ? `onclick="editCell('${weekKey}','${emp.id}','${dk}','${dateISO}')"` : canEditRow ? `onclick="employeeCellClick('${weekKey}','${emp.id}','${dk}','${dateISO}')"` : "";
        // Heads-up flag: shown whenever the employee's typical schedule marks
        // this day of the week unavailable, whether or not a shift ended up
        // scheduled anyway (the master can still schedule over it on purpose).
        const unavailLabel = typicalUnavailableLabel((emp.typicalSchedule || {})[dk]);
        const unavailFlag = unavailLabel && !closure
          ? `<div class="sched-unavail-flag" title="${escAttr(
              `${emp.name} marked: ${unavailLabel}`
            )}">🚫${hasShift ? "" : ` <span class="sched-unavail-text">${unavailLabel}</span>`}</div>`
          : "";
        const openNote = closure ? "" : noteText;
        rows += `<div class="sched-cell${closedClass}${shade}${!closure && isReq && !hasShift ? " request" : ""}${!closure && unavailLabel && !hasShift ? " unavail-heads-up" : ""}${isSelf ? " own-row" : ""}" data-day-col="${
          i + 2
        }" ${clickable}>${label}${unavailFlag}${openNote}</div>`;
      });
    });
  });
  rows += availableShiftsRowHTML(weekKey, days, hideHours);
  const gridClass = days.length === 7 ? "sched-grid with-sun" : "sched-grid";
  const lanes = closures
    .map((closure, i) =>
      closure
        ? StoreClosures.closureLaneHTML(
            closure,
            i + 2,
            columnHasShift(weekKey, days[i])
          )
        : ""
    )
    .join("");
  return `<div class="week-box"><div class="week-label">${fmtWeekRange(monday)}</div>
    <div class="sched-scroll"><div class="${gridClass}">
      <div class="sched-head"><span class="sched-head-date">Employee</span><div class="hhol" aria-hidden="true"></div></div>${days
        .map((d, i) => {
          const closure = closures[i];
          const date = addDays(monday, i);
          const aria = closure
            ? ` aria-label="${escHtmlAttr(StoreClosures.closureAriaLabel(closure, d))}"`
            : "";
          const note = closure
            ? `<div class="hhol">${escHtml(
                closure.name ? `${closure.name} · Closed` : "Closed"
              )}</div>`
            : `<div class="hhol" aria-hidden="true"></div>`;
          return `<div class="sched-head${
            closure ? " is-closed" : ""
          }" data-day-col="${i + 2}"${aria}><span class="sched-head-date">${d} ${fmtShort(
            date
          )}</span>${note}</div>`;
        })
        .join("")}
      ${lanes}
      ${rows}
    </div></div></div>`;
}
function placeClosureLanes() {
  document.querySelectorAll(".week-box .sched-grid").forEach((grid) => {
    const gridRect = grid.getBoundingClientRect();
    grid.querySelectorAll(".closure-art").forEach((art) => {
      const col = art.getAttribute("data-grid-column");
      const header = grid.querySelector(`.sched-head[data-day-col="${col}"]`);
      const cells = [...grid.querySelectorAll(`.sched-cell[data-day-col="${col}"]`)];
      if (!header || !cells.length) return;
      const headRect = header.getBoundingClientRect();
      const first = cells[0].getBoundingClientRect();
      const last = cells[cells.length - 1].getBoundingClientRect();
      const bodyStart = first.top - gridRect.top;
      const bodyEnd = last.bottom - gridRect.top;
      const blocked = cells
        .filter((cell) => cell.querySelector(".closure-conflicts"))
        .map((cell) => {
          const rect = cell.getBoundingClientRect();
          return { start: rect.top - gridRect.top, end: rect.bottom - gridRect.top };
        });
      const gap = StoreClosures.largestFreeSpan(bodyStart, bodyEnd, blocked);
      const span = gap || { start: bodyStart, end: bodyEnd };
      art.style.gridRow = "auto";
      art.style.gridColumn = "auto";
      art.style.left = headRect.left - gridRect.left + "px";
      art.style.width = headRect.width + "px";
      art.style.top = span.start + "px";
      art.style.height = Math.max(0, span.end - span.start) + "px";
      art.classList.toggle("is-tight", span.end - span.start < 200);
    });
  });
}

function showProfile(empId) {
  const e = db.employees.find((x) => x.id === empId);
  openModal(
    `<div class="profile-pop"><h3>${e.keyholder ? "🔑 " : ""}${e.name}</h3><p>${
      e.phone || "No phone on file"
    }</p><p class="pill">${e.role}</p></div>`
  );
}

function editCell(weekKey, empId, dayKey, dateISO) {
  const emp = db.employees.find((e) => e.id === empId);
  const typical = (emp.typicalSchedule || {})[dayKey];
  const isTypicalWorking = !!(typical && !typical.unavailable);
  const unavailLabel = typicalUnavailableLabel(typical);
  const current = (weekSchedule(weekKey)[empId] || {})[dayKey];
  const closure = closureForScheduleDate(dateISO);
  openModal(`<h3>${emp.name} — ${dayKey} ${dateISO}</h3>
    ${
      closure
        ? `<p class="closure-editor-note"><strong>Closed${
            closure.name ? ` — ${escHtml(closure.name)}` : ""
          }.</strong> New or edited shifts can't be saved on a store closure.${
            current ? " The shift already on this day is still here." : ""
          }</p>`
        : ""
    }
    ${
      !closure && unavailLabel
        ? `<p style="font-size:12.5px;color:var(--red-flag)">🚫 ${emp.name} is marked "${unavailLabel}" on their typical schedule for this day. You can still schedule them if needed.</p>`
        : ""
    }
    ${
      !closure && isTypicalWorking
        ? `<button class="btn small outline" onclick="applyTypical('${weekKey}','${empId}','${dayKey}')">Use typical: ${formatTime12hr(
            typical.start
          )} - ${formatTime12hr(typical.end)}</button><br><br>`
        : ""
    }
    <div class="field"><label>Start</label><input type="time" id="cell-start" value="${
      current ? current.start : isTypicalWorking ? typical.start : "09:00"
    }"></div>
    <div class="field"><label>End</label><input type="time" id="cell-end" value="${
      current ? current.end : isTypicalWorking ? typical.end : "17:00"
    }"></div>
    <div class="field"><label>Note (optional)</label><textarea id="cell-notes" placeholder="e.g. Covering for Dana, closing shift…">${
      current && current.notes ? escHtmlAttr(current.notes) : ""
    }</textarea></div>
    ${
      current
        ? `<div class="calloff-box">
      <p class="calloff-kicker">Called in?</p>
      <p class="calloff-help">Sick or Call Off records it on their page, takes them off this shift, and posts these hours for someone else to pick up.</p>
      <div class="modal-actions" style="justify-content:flex-start;margin-top:8px">
        <button class="btn small outline" onclick="openCallOffConfirm('${weekKey}','${empId}','${dayKey}','${dateISO}','sick')">Sick</button>
        <button class="btn small outline" onclick="openCallOffConfirm('${weekKey}','${empId}','${dayKey}','${dateISO}','calloff')">Call Off</button>
      </div>
    </div>`
        : ""
    }
    <div class="modal-actions">
      ${
        current
          ? `<button class="btn danger" onclick="clearCell('${weekKey}','${empId}','${dayKey}')">Clear</button>`
          : ""
      }
      ${
        closure
          ? ""
          : `<button class="btn" onclick="saveCell('${weekKey}','${empId}','${dayKey}')">Save</button>`
      }
    </div>`);
}
function saveCell(weekKey, empId, dayKey) {
  const dateISO = StoreClosures.scheduleDateForDay(weekKey, dayKey);
  const closure = closureForScheduleDate(dateISO);
  if (closure) {
    alert(
      closure.name
        ? `The store is closed ${dateISO} (${closure.name}). This shift was not saved.`
        : `The store is closed ${dateISO}. This shift was not saved.`
    );
    return;
  }
  const sched = weekSchedule(weekKey);
  if (!sched[empId]) sched[empId] = {};
  const notes = document.getElementById("cell-notes").value.trim();
  const shift = {
    start: document.getElementById("cell-start").value,
    end: document.getElementById("cell-end").value,
    notes,
  };
  sched[empId][dayKey] = shift;
  fsdb
    .collection("scheduleShifts")
    .doc(`${weekKey}__${empId}__${dayKey}`)
    .set(shift)
    .catch((err) => console.error("Save shift failed:", err));
  closeModal();
  renderPortalBody();
}
function clearCell(weekKey, empId, dayKey) {
  delete weekSchedule(weekKey)[empId][dayKey];
  fsdb
    .collection("scheduleShifts")
    .doc(`${weekKey}__${empId}__${dayKey}`)
    .delete()
    .catch((err) => console.error("Clear shift failed:", err));
  closeModal();
  renderPortalBody();
}
// Bottom row of the weekly grid. Only drawn when this week actually has
// open slots, and only for days the grid is currently showing (Sunday
// stays hidden until Show SUN is on, same as everyone else's row).
function availableShiftsRowHTML(weekKey, days, hideHours) {
  const open = openShiftsForWeek(weekKey).filter((s) => days.includes(s.dayKey));
  if (!open.length) return "";
  const monday = mondayFromWeekKey(weekKey);
  let html = `<div class="sched-role-row"><span class="sched-role-label">Open for pickup</span></div>`;
  html += `<div class="sched-name open-available-name"><span class="sched-open-tag">Available</span></div>`;
  days.forEach((dk, i) => {
    const dateISO = isoDate(addDays(monday, i));
    const closure = closureForScheduleDate(dateISO);
    const dayShifts = open.filter((s) => s.dayKey === dk);
    const closedClass = closure ? " is-closed" : "";
    if (!dayShifts.length) {
      html += `<div class="sched-cell open-available empty${closedClass}" data-day-col="${
        i + 2
      }"></div>`;
      return;
    }
    const click = hideHours
      ? ""
      : `onclick="openAvailableDay('${weekKey}','${dk}')"`;
    if (closure) {
      const cards = dayShifts
        .map(
          (s) =>
            `<div class="shift-card">${formatTime12hr(s.start)} - ${formatTime12hr(
              s.end
            )}${s.role ? ` · ${escHtml(s.role)}` : ""}</div>`
        )
        .join("");
      html += `<div class="sched-cell open-available is-closed" data-day-col="${
        i + 2
      }" ${click}><div class="closure-conflicts">${cards
        .replaceAll(
          '<div class="shift-card">',
          '<div class="shift-card conflict"><span class="conflict-tag">⚠ On closed day</span>'
        )}</div></div>`;
      return;
    }
    const chips = dayShifts
      .map((s) => {
        const role = s.role
          ? `<span class="open-shift-role">${escHtml(s.role)}</span>`
          : "";
        return `<span class="open-shift-time">${formatTime12hr(
          s.start
        )} - ${formatTime12hr(s.end)}</span>${role}`;
      })
      .join("");
    html += `<div class="sched-cell open-available" data-day-col="${
      i + 2
    }" ${click}><span class="sched-open-tag">open</span>${chips}</div>`;
  });
  return html;
}
function openAvailableDay(weekKey, dayKey) {
  const shifts = openShiftsForWeek(weekKey).filter((s) => s.dayKey === dayKey);
  if (!shifts.length) {
    closeModal();
    renderPortalBody();
    return;
  }
  const monday = mondayFromWeekKey(weekKey);
  const dateISO = isoDate(addDays(monday, ALL_DAYS.indexOf(dayKey)));
  const body = shifts
    .map((s) => {
      let action = "";
      if (session.isMaster) {
        action = `<button class="btn small danger" onclick="deleteListedOpenShift('${weekKey}','${s.pseudoId}','${s.dayKey}')">Delete</button>`;
      } else if (session.employeeId) {
        action = openShiftPickupActionHTML(weekKey, s);
      }
      return `<div class="card" style="margin-bottom:8px">
        <strong>${formatTime12hr(s.start)} - ${formatTime12hr(s.end)}${
          s.role ? ` · ${escHtml(s.role)}` : ""
        }</strong>
        ${
          s.notes
            ? `<p style="font-size:12.5px;color:var(--ink-soft);margin:4px 0 0">${escHtml(
                s.notes
              )}</p>`
            : ""
        }
        <div class="modal-actions" style="justify-content:flex-start;margin-top:8px">${action}</div>
      </div>`;
    })
    .join("");
  openModal(
    `<h3>Available — ${dayKey} ${dateISO}</h3>${body}<div class="modal-actions"><button class="btn outline" onclick="closeModal()">Close</button></div>`
  );
}
function deleteListedOpenShift(weekKey, pseudoId, dayKey) {
  deleteOpenShift(weekKey, pseudoId, dayKey);
  const still = openShiftsForWeek(weekKey).some(
    (s) => s.pseudoId === pseudoId && s.dayKey === dayKey
  );
  if (still) return;
  const left = openShiftsForWeek(weekKey).filter((s) => s.dayKey === dayKey);
  if (left.length) openAvailableDay(weekKey, dayKey);
  else closeModal();
}
// One confirm does all three: write the absence on the employee's record,
// take them off the shift, and post those hours as an open slot.
function openCallOffConfirm(weekKey, empId, dayKey, dateISO, reason) {
  if (reason !== "sick" && reason !== "calloff") return;
  if (!session || !session.isMaster) return;
  const emp = db.employees.find((e) => e.id === empId);
  const shift = (weekSchedule(weekKey)[empId] || {})[dayKey];
  if (!emp || !shift) {
    alert("That shift is no longer on the schedule.");
    closeModal();
    renderPortalBody();
    return;
  }
  const label = absenceReasonLabel(reason);
  const conflict = checkKeyholderConflict(weekKey, dayKey, empId);
  const closure = closureForScheduleDate(dateISO);
  openModal(`<h3>${label} — ${escHtml(emp.name)}</h3>
    <p>${dayKey} ${dateISO}<br><strong>${formatTime12hr(
      shift.start
    )} - ${formatTime12hr(shift.end)}</strong></p>
    <p style="font-size:13.5px;color:var(--ink-soft)">Confirming records this on ${escHtml(
      emp.name
    )}'s page and removes them from the shift${
      closure
        ? ". The store is closed that day, so the hours are not posted for pickup."
        : ", and posts the same hours as available for pickup."
    }</p>
    ${
      conflict
        ? `<p style="font-size:13.5px;color:var(--red-flag)">${escHtml(
            conflict
          )} You can still call them off.</p>`
        : ""
    }
    <div class="field"><label>Note (optional)</label><textarea id="calloff-note" placeholder="e.g. Called at 7:40, fever"></textarea></div>
    <div class="modal-actions">
      <button class="btn outline" onclick="editCell('${weekKey}','${empId}','${dayKey}','${dateISO}')">Back</button>
      <button class="btn" onclick="confirmCallOff('${weekKey}','${empId}','${dayKey}','${dateISO}','${reason}')">Confirm ${label}</button>
    </div>`);
}
function confirmCallOff(weekKey, empId, dayKey, dateISO, reason) {
  if (reason !== "sick" && reason !== "calloff") return;
  if (!session || !session.isMaster) return;
  const emp = db.employees.find((e) => e.id === empId);
  const sched = weekSchedule(weekKey);
  const shift = (sched[empId] || {})[dayKey];
  if (!emp || !shift) {
    alert("That shift is no longer on the schedule.");
    closeModal();
    renderPortalBody();
    return;
  }
  const noteEl = document.getElementById("calloff-note");
  const note = noteEl ? noteEl.value.trim() : "";
  const closure = closureForScheduleDate(dateISO);
  const pseudoId = closure ? "" : newId(OPEN_SHIFT_PREFIX);
  const openShift = {
    start: shift.start,
    end: shift.end,
    notes: shift.notes || "",
    role: emp.role || "",
  };
  const keptShift = { ...shift };
  const absenceId = newId("ab");
  const absence = {
    kind: "absence",
    employeeId: empId,
    startDate: dateISO,
    endDate: dateISO,
    start: shift.start,
    end: shift.end,
    reason,
    comment: note,
    recordedByName: session.name || "Master",
    createdAt: new Date().toISOString(),
    status: "recorded",
    responseComment: "",
  };
  delete sched[empId][dayKey];
  if (!closure) sched[pseudoId] = { [dayKey]: openShift };
  db.timeOffRequests.push({ id: absenceId, ...absence });
  const batch = fsdb.batch();
  batch.delete(
    fsdb.collection("scheduleShifts").doc(`${weekKey}__${empId}__${dayKey}`)
  );
  if (!closure) {
    batch.set(
      fsdb.collection("scheduleShifts").doc(`${weekKey}__${pseudoId}__${dayKey}`),
      openShift
    );
  }
  batch.set(fsdb.collection("timeOffRequests").doc(absenceId), absence);
  batch.commit().catch((err) => {
    console.error("Call-off failed:", err);
    const current = weekSchedule(weekKey);
    if (!current[empId]) current[empId] = {};
    current[empId][dayKey] = keptShift;
    if (pseudoId && current[pseudoId]) delete current[pseudoId][dayKey];
    db.timeOffRequests = db.timeOffRequests.filter((r) => r.id !== absenceId);
    alert(
      "Couldn't record this call-off — please try again." +
        (err && err.message ? " (" + err.message + ")" : "")
    );
    renderPortalBody();
  });
  closeModal();
  renderPortalBody();
}
// Exports the logged-in employee's own shifts for the currently-viewed
// week as a downloadable .ics file — same universal-file approach as the
// soup menu export, works with both Apple Calendar and Google Calendar.
// Uses floating local time (no timezone conversion), which is correct for
// a single-location business.
function exportMyScheduleICS() {
  if (session.isMaster) return;
  const monday = addDays(startOfWeekMonday(new Date()), scheduleWeekOffset * 7);
  const weekKey = weekKeyOf(monday);
  if (!isWeekPublished(weekKey)) {
    alert("This week's schedule hasn't been published yet.");
    return;
  }
  const mySched = weekSchedule(weekKey)[session.employeeId] || {};
  const entries = Object.entries(mySched);
  if (!entries.length) {
    alert("No shifts scheduled for you this week.");
    return;
  }
  const now = new Date();
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(
    now.getDate()
  )}T${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}Z`;
  let ics =
    "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Grounded Natural Foods//Schedule//EN\r\nCALSCALE:GREGORIAN\r\n";
  entries.forEach(([dayKey, shift]) => {
    const dayIdx = ALL_DAYS.indexOf(dayKey);
    if (dayIdx < 0) return;
    const dateISO = isoDate(addDays(monday, dayIdx));
    const dtStart = `${dateISO.replace(/-/g, "")}T${shift.start.replace(
      ":",
      ""
    )}00`;
    const dtEnd = `${dateISO.replace(/-/g, "")}T${shift.end.replace(
      ":",
      ""
    )}00`;
    ics += "BEGIN:VEVENT\r\n";
    ics += `UID:shift-${weekKey}-${dayKey}-${session.employeeId}@groundedmarket.com\r\n`;
    ics += `DTSTAMP:${stamp}\r\n`;
    ics += `DTSTART:${dtStart}\r\n`;
    ics += `DTEND:${dtEnd}\r\n`;
    ics += `SUMMARY:${escapeICS("Work Shift — Grounded Natural Foods")}\r\n`;
    if (shift.notes) ics += `DESCRIPTION:${escapeICS(shift.notes)}\r\n`;
    ics += `LOCATION:${escapeICS(
      "Grounded Natural Foods, 435 S US HWY 231, Jasper IN"
    )}\r\n`;
    ics += "END:VEVENT\r\n";
  });
  ics += "END:VCALENDAR\r\n";
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `my-shifts-${weekKey}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// Builds a printable copy of the currently-viewed week in the same grid
// look as the on-screen Weekly Schedule, then opens the browser print
// dialog on this click. "Save as PDF" is a destination in that dialog, so
// this covers both print and export. Hours totals stay off the printed
// page, since a posted copy is visible to everyone.
// Letter portrait content box: 8.5in by 11in, minus the 0.35in page margin.
const PRINT_PAGE_WIDTH = 7.8 * 96;
const PRINT_PAGE_HEIGHT = 10.3 * 96;
function fitPrintedSchedule(container) {
  const inner = container.querySelector(".print-scale");
  if (!inner) return;
  inner.style.transform = "none";
  inner.style.width = PRINT_PAGE_WIDTH + "px";
  container.style.height = "";
  container.style.overflow = "";
  container.classList.add("measuring");
  placeClosureLanes();
  let height = inner.scrollHeight || PRINT_PAGE_HEIGHT;
  let scale = Math.min(1, PRINT_PAGE_HEIGHT / height);
  if (scale < 0.995) {
    inner.style.width = PRINT_PAGE_WIDTH / scale + "px";
    placeClosureLanes();
    height = inner.scrollHeight || height;
    scale = Math.min(1, PRINT_PAGE_HEIGHT / height);
    inner.style.transformOrigin = "top left";
    inner.style.transform = "scale(" + (Math.round(scale * 1000) / 1000) + ")";
    container.style.height = Math.ceil(height * scale) + "px";
    container.style.overflow = "hidden";
  } else {
    inner.style.width = "100%";
    placeClosureLanes();
  }
  container.classList.remove("measuring");
}
// Home Screen (standalone) has no print sheet. A normal Safari tab does,
// as long as window.print() runs in the tap, before any focus change.
function scheduleIsHomeScreen() {
  if (typeof navigator !== "undefined" && navigator.standalone === true) return true;
  if (typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(display-mode: standalone)").matches;
}
// iPadOS 13+ reports as MacIntel, so touch points are what separate an iPad
// from a desktop Mac. These devices can ignore a script-driven print sheet.
function scheduleIsAppleTouch() {
  if (scheduleIsHomeScreen()) return true;
  const ua = (typeof navigator !== "undefined" && navigator.userAgent) || "";
  if (/iPad|iPhone|iPod/.test(ua)) return true;
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}
function printPreviewToolbarHTML() {
  return `<div class="print-toolbar">
    <button type="button" class="btn" onclick="window.print();">Print</button>
    <button type="button" class="btn outline" onclick="closePrintSchedule();">Back to Schedule</button>
  </div>`;
}
function closePrintSchedule() {
  const container = document.getElementById("print-schedule-container");
  if (container) {
    container.classList.remove("print-preview-open");
    container.innerHTML = "";
  }
  document.body.classList.remove("printing-schedule");
  document.body.classList.remove("print-preview-open");
}
function openPrintPreview(container) {
  container.classList.add("print-preview-open");
  document.body.classList.add("print-preview-open");
  container.style.height = "";
  container.style.overflow = "auto";
  placeClosureLanes();
}
function printSchedule() {
  const monday = addDays(startOfWeekMonday(new Date()), scheduleWeekOffset * 7);
  const weekKey = weekKeyOf(monday);
  const gridHTML = weekBoxHTML(weekKey, monday, true);
  const container = document.getElementById("print-schedule-container");
  const appleTouch = scheduleIsAppleTouch();
  container.innerHTML = `${appleTouch ? printPreviewToolbarHTML() : ""}<div class="print-scale"><h2>${fmtWeekRange(
    monday
  )}</h2>${gridHTML}</div>`;
  document.body.classList.add("printing-schedule");
  fitPrintedSchedule(container);
  // Home Screen / iPadOS can ignore window.print() and, in standalone mode,
  // opening a blank window replaces the portal with a bare print page and
  // no way back. Show the printable week with Print and Back to Schedule.
  // Print calls window.print() from that later tap. Desktop still prints
  // immediately from this click.
  if (appleTouch) {
    openPrintPreview(container);
    return;
  }
  window.print();
}
function applyTypical(weekKey, empId, dayKey) {
  const emp = db.employees.find((e) => e.id === empId);
  const t = emp.typicalSchedule[dayKey];
  document.getElementById("cell-start").value = t.start;
  document.getElementById("cell-end").value = t.end;
  const notesEl = document.getElementById("cell-notes");
  if (notesEl) notesEl.value = t.notes || "";
}
function magicFill(weekKey, empId) {
  const emp = db.employees.find((e) => e.id === empId);
  if (!emp) return;
  const sched = weekSchedule(weekKey);
  const existing = Object.assign({}, sched[empId] || {});
  const plan = StoreClosures.planTypicalFill({
    weekMondayISO: weekKey,
    typicalSchedule: emp.typicalSchedule || {},
    closedDates: storeClosureRecords(),
    timeOffRequests: db.timeOffRequests,
    employeeId: empId,
    existingShifts: existing,
  });
  if (!sched[empId]) sched[empId] = {};
  const entries = Object.entries(plan.writes);
  if (entries.length) {
    const batch = fsdb.batch();
    entries.forEach(([day, shift]) => {
      sched[empId][day] = shift;
      batch.set(
        fsdb.collection("scheduleShifts").doc(`${weekKey}__${empId}__${day}`),
        shift
      );
    });
    batch.commit().catch((err) => console.error("Magic fill save failed:", err));
  }
  const message = StoreClosures.magicFillSkipMessage(emp.name, plan);
  if (message) alert(message);
  renderPortalBody();
}
function employeeCellClick(weekKey, empId, dayKey, dateISO) {
  openModal(`<h3>${dayKey} ${dateISO}</h3>
    <div class="modal-actions" style="justify-content:flex-start"><button class="btn" onclick="requestTimeOffFlow('${dateISO}')">Request Time Off</button></div>`);
}
// A time-off request belongs to every Monday–Sunday week its dates touch.
// Once that week is published, employees file it with Christy instead.
// Master can still add or edit, including on a published week.
function timeOffLateBlockMessage(startDate, endDate) {
  if (session && session.isMaster) return "";
  return ScheduleRequests.lateTimeOffMessage(
    startDate,
    endDate,
    db.publishedWeeks || [],
    todayISO()
  );
}
function refreshTimeOffLateNote() {
  const startEl = document.getElementById("to-start-date");
  const endEl = document.getElementById("to-end-date");
  const note = document.getElementById("to-late-note");
  const btn = document.getElementById("to-submit");
  if (!startEl || !note) return;
  const startDate = startEl.value;
  let endDate = (endEl && endEl.value) || startDate;
  if (startDate && endDate < startDate) endDate = startDate;
  const message = startDate ? timeOffLateBlockMessage(startDate, endDate) : "";
  note.textContent = message;
  note.style.display = message ? "block" : "none";
  if (btn) btn.disabled = !!message;
}
function requestTimeOffFlow(prefillDate) {
  openModal(`<h3>Request Time Off</h3>
    <div class="field"><label>Start Date</label><input type="date" id="to-start-date" value="${
      prefillDate || ""
    }" onchange="refreshTimeOffLateNote()" oninput="refreshTimeOffLateNote()"></div>
    <div class="field"><label>End Date</label><input type="date" id="to-end-date" value="${
      prefillDate || ""
    }" onchange="refreshTimeOffLateNote()" oninput="refreshTimeOffLateNote()"></div>
    <div class="field"><label>Start</label><input type="time" id="to-start" value="09:00"></div>
    <div class="field"><label>End</label><input type="time" id="to-end" value="17:00"></div>
    <div class="field"><label>Comments</label><textarea id="to-comment" placeholder="Reason for request…"></textarea></div>
    <p id="to-late-note" class="timeoff-late-note" style="display:none"></p>
    <div class="modal-actions"><button class="btn" id="to-submit" onclick="submitTimeOff()">Submit Request</button></div>`);
  refreshTimeOffLateNote();
}
function rejectTimeOffWrite(id, err) {
  console.error("Save time off request failed:", err);
  db.timeOffRequests = db.timeOffRequests.filter((r) => r.id !== id);
  const denied =
    err && (err.code === "permission-denied" || err.code === "permission_denied");
  alert(
    denied
      ? "Couldn't save this request. If that week is already published, talk to Christy directly. Otherwise reload the page and try again."
      : "Couldn't save this time off request — please try again."
  );
  renderPortalBody();
}
function rejectShiftSwapWrite(id, err) {
  console.error("Save shift request failed:", err);
  db.shiftSwaps = db.shiftSwaps.filter((r) => r.id !== id);
  const denied =
    err && (err.code === "permission-denied" || err.code === "permission_denied");
  alert(
    denied
      ? "Couldn't save this request. Reload the page and try again. If it still fails, talk to Christy directly."
      : "Couldn't save this shift request — please try again."
  );
  renderPortalBody();
}
function submitTimeOff() {
  const startDate = document.getElementById("to-start-date").value;
  let endDate = document.getElementById("to-end-date").value || startDate;
  if (!startDate) return;
  if (endDate < startDate) endDate = startDate;
  if (timeOffLateBlockMessage(startDate, endDate)) {
    refreshTimeOffLateNote();
    return;
  }
  const req = {
    id: newId("r"),
    employeeId: session.employeeId,
    startDate,
    endDate,
    start: document.getElementById("to-start").value,
    end: document.getElementById("to-end").value,
    comment: document.getElementById("to-comment").value,
    status: "pending",
    responseComment: "",
    // Mondays the dates touch. Rules require this list and reject the
    // create if any of those weeks is already published.
    weekKeys: ScheduleRequests.rangeWeeks(startDate, endDate).weeks,
  };
  db.timeOffRequests.push(req);
  const { id, ...rest } = req;
  fsdb
    .collection("timeOffRequests")
    .doc(id)
    .set({
      ...rest,
      submittedAt: firebase.firestore.FieldValue.serverTimestamp(),
    })
    .catch((err) => rejectTimeOffWrite(id, err));
  closeModal();
  renderPortalBody();
}
function respondRequest(id, status) {
  const scrollY = pageScrollY();
  const r = db.timeOffRequests.find((x) => x.id === id);
  const comment =
    prompt(
      `Add a comment for this ${
        status === "approved" ? "approval" : "denial"
      } (optional):`
    ) || "";
  r.status = status;
  r.responseComment = comment;
  // Time Off Requests is closed by default. Approving or denying used to
  // rebuild the tab with it shut, which is what jumped the master down to
  // the weekly schedule. Keep this section open across that rebuild and
  // the snapshot that the update() below triggers.
  scheduleRequestSectionsOpen.timeOff = true;
  fsdb
    .collection("timeOffRequests")
    .doc(id)
    .update({ status, responseComment: comment })
    .catch((err) => console.error("Update time off request failed:", err));
  rerenderKeepingSchedulePlace(scrollY);
}
// Master can fully edit a time-off entry at any point — before or after it's
// been approved/denied — since plans change and requests need adjusting.
function editTimeOffRequestFlow(id) {
  const r = db.timeOffRequests.find((x) => x.id === id);
  if (!r) return;
  const emp = db.employees.find((e) => e.id === r.employeeId);
  const { startDate, endDate } = reqDateRange(r);
  openModal(`<h3>Edit Time Off — ${emp ? emp.name : "—"}</h3>
    <div class="field"><label>Start Date</label><input type="date" id="eto-start-date" value="${startDate}"></div>
    <div class="field"><label>End Date</label><input type="date" id="eto-end-date" value="${endDate}"></div>
    <div class="field"><label>Start</label><input type="time" id="eto-start" value="${
      r.start
    }"></div>
    <div class="field"><label>End</label><input type="time" id="eto-end" value="${
      r.end
    }"></div>
    <div class="field"><label>Status</label><select id="eto-status">
      <option value="pending" ${
        r.status === "pending" ? "selected" : ""
      }>Pending</option>
      <option value="approved" ${
        r.status === "approved" ? "selected" : ""
      }>Approved</option>
      <option value="denied" ${
        r.status === "denied" ? "selected" : ""
      }>Denied</option>
    </select></div>
    <div class="field"><label>Employee's Comment</label><textarea id="eto-comment">${escHtmlAttr(
      r.comment || ""
    )}</textarea></div>
    <div class="field"><label>Manager Comment</label><textarea id="eto-response">${escHtmlAttr(
      r.responseComment || ""
    )}</textarea></div>
    <div class="modal-actions">
      <button class="btn danger" onclick="deleteTimeOffRequest('${id}')">Delete</button>
      <button class="btn" onclick="saveTimeOffRequestEdit('${id}')">Save</button>
    </div>`);
}
function saveTimeOffRequestEdit(id) {
  const r = db.timeOffRequests.find((x) => x.id === id);
  if (!r) return;
  const { startDate, endDate } = reqDateRange(r);
  r.startDate = document.getElementById("eto-start-date").value || startDate;
  r.endDate = document.getElementById("eto-end-date").value || endDate;
  if (r.endDate < r.startDate) r.endDate = r.startDate;
  delete r.date; // fully migrated to startDate/endDate now that it's been edited
  r.start = document.getElementById("eto-start").value || r.start;
  r.end = document.getElementById("eto-end").value || r.end;
  r.status = document.getElementById("eto-status").value;
  r.comment = document.getElementById("eto-comment").value;
  r.responseComment = document.getElementById("eto-response").value;
  r.weekKeys = ScheduleRequests.rangeWeeks(r.startDate, r.endDate).weeks;
  fsdb
    .collection("timeOffRequests")
    .doc(id)
    .set({
      startDate: r.startDate,
      endDate: r.endDate,
      employeeId: r.employeeId,
      start: r.start,
      end: r.end,
      status: r.status,
      comment: r.comment,
      responseComment: r.responseComment,
      weekKeys: r.weekKeys,
      ...(r.submittedAt ? { submittedAt: r.submittedAt } : {}),
      ...(r.createdAt ? { createdAt: r.createdAt } : {}),
    })
    .catch((err) => console.error("Update time off request failed:", err));
  closeModal();
  if (viewingEmployeeId) openEmployeeDetail(viewingEmployeeId);
  else renderPortalBody();
}
function deleteTimeOffRequest(id) {
  if (!confirm("Delete this time off entry? This cannot be undone.")) return;
  const r = db.timeOffRequests.find((x) => x.id === id);
  if (!r) return;
  // Rules let master update a time-off doc and do not allow delete, for a
  // request with an employee or without one. .delete() was rejected, the
  // listener restored the row, and the only trace was a console error.
  r.deleted = true;
  closeModal();
  if (viewingEmployeeId) openEmployeeDetail(viewingEmployeeId);
  else renderPortalBody();
  fsdb
    .collection("timeOffRequests")
    .doc(id)
    .update({ deleted: true })
    .catch((err) => {
      console.error("Delete time off request failed:", err);
      const current = db.timeOffRequests.find((x) => x.id === id);
      if (current) delete current.deleted;
      alert(
        "Couldn't delete this time off entry — please try again." +
          (err && err.message ? " (" + err.message + ")" : "")
      );
      if (viewingEmployeeId) openEmployeeDetail(viewingEmployeeId);
      else renderPortalBody();
    });
}

/* ============================================================
   CHAT
   ============================================================ */
// A person's chat icon lives wherever their identity already lives: an
// employee's own record (self-updatable, see firestore.rules) for staff,
// or db.settings (master already owns that doc outright) for the single
// master account — there's no employees doc for "master" to attach it to.
function myChatIcon() {
  if (session.isMaster) return db.settings.masterChatIcon || "";
  const emp = db.employees.find((e) => e.id === session.employeeId);
  return (emp && emp.chatIcon) || "";
}
function chatIconFor(m) {
  if (m.empId) {
    const emp = db.employees.find((e) => e.id === m.empId);
    return emp && emp.chatIcon;
  }
  return db.settings.masterChatIcon;
}
function isOwnChatMessage(m) {
  return session.isMaster ? m.empId == null : m.empId === session.employeeId;
}
// RSVPs/poll votes are keyed by employeeId, with a fixed "master" key for
// the one master account (mirrors the empId:null convention messages
// already use for master-authored content).
function myChatVoterKey() {
  return session.isMaster ? "master" : session.employeeId;
}
// Any single emoji is allowed — not a curated list — but it has to
// actually BE one emoji (not plain text, not several emoji in a row).
// Intl.Segmenter splits the input into user-perceived characters
// ("grapheme clusters"), which correctly treats a multi-codepoint emoji
// (skin tones, flags, ZWJ sequences like family emoji) as a single unit;
// Array.from is the fallback for the rare browser without Segmenter
// support (it still works for the vast majority of ordinary emoji, just
// not multi-codepoint ZWJ sequences).
function isSingleEmoji(str) {
  if (!str) return false;
  let graphemes;
  if (typeof Intl !== "undefined" && Intl.Segmenter) {
    const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    graphemes = Array.from(seg.segment(str), (s) => s.segment);
  } else {
    graphemes = Array.from(str);
  }
  if (graphemes.length !== 1) return false;
  return /\p{Extended_Pictographic}|\p{Emoji_Presentation}|\p{Regional_Indicator}/u.test(
    graphemes[0]
  );
}
function openChatIconPicker() {
  openModal(`<h3>Pick Your Chat Icon</h3>
    <p style="font-size:12.5px;color:var(--ink-soft)">Enter any single emoji — shows next to your name in Chat. Change it anytime.</p>
    <div class="field"><label>Emoji</label><input type="text" id="chat-icon-input" maxlength="16" style="font-size:28px;text-align:center" placeholder="🙂" value="${escHtmlAttr(
      myChatIcon()
    )}"></div>
    <p id="chat-icon-error" style="color:var(--red-flag);font-size:12.5px;display:none">Please enter exactly one emoji (not text, not more than one).</p>
    <div class="modal-actions"><button class="btn outline" onclick="closeModal()">Cancel</button><button class="btn" onclick="submitChatIcon()">Save</button></div>`);
}
function submitChatIcon() {
  const val = document.getElementById("chat-icon-input").value.trim();
  if (!isSingleEmoji(val)) {
    document.getElementById("chat-icon-error").style.display = "block";
    return;
  }
  setChatIcon(val);
}
function setChatIcon(emoji) {
  if (session.isMaster) {
    db.settings.masterChatIcon = emoji;
    fsdb
      .collection("store")
      .doc("settings")
      .set(db.settings)
      .catch((err) => console.error("Save master chat icon failed:", err));
  } else {
    const emp = db.employees.find((e) => e.id === session.employeeId);
    if (emp) emp.chatIcon = emoji;
    fsdb
      .collection("employees")
      .doc(session.employeeId)
      .update({ chatIcon: emoji })
      .catch((err) => console.error("Save chat icon failed:", err));
  }
  closeModal();
  renderPortalBody();
}

// In-app notifications only — a real background push (arriving with the
// app fully closed) needs a server holding a private credential to trigger
// it, which is exactly the kind of thing this whole app deliberately avoids
// needing. This fires instantly while a tab is open, using the same
// "added since load" pattern as bindChatMessagesCollection/handleNewChatMessage.
// Note: iOS Safari only supports the Notification API for a site added to
// the Home Screen (iOS 16.4+) — a normal browser tab won't show these on
// iPhone/iPad, though it works in any regular tab on Android.
function chatNotifPermissionHTML() {
  if (typeof Notification === "undefined") return "";
  if (Notification.permission === "granted")
    return `<p style="font-size:11.5px;color:var(--ink-soft)">🔔 Notifications are on for this device.</p>`;
  if (Notification.permission === "denied")
    return `<p style="font-size:11.5px;color:var(--ink-soft)">Notifications are blocked for this site in your browser's settings.</p>`;
  return `<button class="btn small outline" onclick="enableChatNotifications()">🔔 Enable Notifications</button>`;
}
function enableChatNotifications() {
  if (typeof Notification === "undefined") {
    alert("Notifications aren't supported in this browser.");
    return;
  }
  Notification.requestPermission().then(() => renderPortalBody());
}
function handleNewChatMessage(m) {
  if (isOwnChatMessage(m)) return;
  if (typeof Notification === "undefined" || Notification.permission !== "granted")
    return;
  let body;
  if (m.kind === "event") body = `📅 New event: ${m.title}`;
  else if (m.kind === "poll") body = `📊 New poll: ${m.question}`;
  else if (m.imageUrl && !m.text) body = "📷 sent a photo";
  else body = m.text;
  try {
    new Notification(m.who, { body });
  } catch (err) {
    console.error("Notification failed:", err);
  }
}
function pendingSchedulingRequestCount() {
  if (!session || !session.isMaster) return 0;
  const timeOff = visibleTimeOffRequests().filter((r) => r.status === "pending").length;
  const swaps = db.shiftSwaps.filter((r) => r.status === "pending_master").length;
  return timeOff + swaps;
}
function employeeNameById(id) {
  const emp = db.employees.find((e) => e.id === id);
  return emp && emp.name ? emp.name : "An employee";
}
function notifyMasterScheduling(title, body) {
  if (!session || !session.isMaster) return;
  if (typeof Notification === "undefined" || Notification.permission !== "granted")
    return;
  try {
    new Notification(title, { body });
  } catch (err) {
    console.error("Notification failed:", err);
  }
}
function handleNewTimeOffRequest(r) {
  if (!r || r.status !== "pending" || isAbsenceRecord(r) || r.deleted) return;
  notifyMasterScheduling(
    "Time off request",
    `${employeeNameById(r.employeeId)} requested time off`
  );
}
function handleShiftSwapForMasterNotice(r, previous) {
  if (!r || r.status !== "pending_master") return;
  if (previous && previous.status === "pending_master") return;
  const who = employeeNameById(r.requesterId);
  const body = isOpenShiftId(r.targetId)
    ? `${who} requested an open shift`
    : `${who} has a shift swap waiting for approval`;
  notifyMasterScheduling("Scheduling request", body);
}

// ---- "Site Edits" checklist, tucked under the Chat tab ----
// Master + one specific employee only (gated in the UI here, not by
// Firestore rules — see the comment on the siteEdits rule). A running
// to-do list for requested changes to the site itself, separate from the
// regular chat stream.
let chatSubView = "messages"; // "messages" | "siteEdits"
let siteEditsShowCompleted = false;
let siteEditsSearchTerm = "";
function hasSiteEditsAccess() {
  if (session.isMaster) return true;
  const name = (session.name || "").trim().toLowerCase();
  return name === "dimitry" || name.startsWith("dimitry ");
}
function setChatSubView(view) {
  chatSubView = view;
  renderPortalBody();
}
function siteEditsActorId() {
  return session.isMaster ? "master" : session.employeeId;
}
function siteEditsActorName() {
  return session.isMaster ? "Master" : session.name;
}
function addSiteEditFlow() {
  openModal(`<h3>New Site Edit</h3>
    <div class="field"><label>What needs to change?</label><textarea id="se-text" rows="3" placeholder="Describe the edit…"></textarea></div>
    <div class="modal-actions"><button class="btn" onclick="submitSiteEdit()">Add</button></div>`);
}
function submitSiteEdit() {
  const text = document.getElementById("se-text").value.trim();
  if (!text) return;
  const item = {
    id: newId("se"),
    text,
    done: false,
    createdBy: siteEditsActorId(),
    createdByName: siteEditsActorName(),
    createdAt: Date.now(),
    completedBy: null,
    completedByName: null,
    completedAt: null,
  };
  db.siteEdits.push(item);
  const { id, ...rest } = item;
  fsdb
    .collection("siteEdits")
    .doc(id)
    .set(rest)
    .catch((err) => console.error("Save site edit failed:", err));
  closeModal();
  renderPortalBody();
}
function toggleSiteEditDone(id) {
  const item = db.siteEdits.find((x) => x.id === id);
  if (!item) return;
  const nowDone = !item.done;
  item.done = nowDone;
  item.completedBy = nowDone ? siteEditsActorId() : null;
  item.completedByName = nowDone ? siteEditsActorName() : null;
  item.completedAt = nowDone ? Date.now() : null;
  fsdb
    .collection("siteEdits")
    .doc(id)
    .update({
      done: item.done,
      completedBy: item.completedBy,
      completedByName: item.completedByName,
      completedAt: item.completedAt,
    })
    .catch((err) => console.error("Update site edit failed:", err));
  renderPortalBody();
}
function toggleSiteEditsCompletedSection() {
  siteEditsShowCompleted = !siteEditsShowCompleted;
  renderPortalBody();
}
function siteEditRowHTML(item) {
  const created = new Date(item.createdAt).toLocaleDateString();
  let meta = `Added ${created} by ${escHtml(item.createdByName || "—")}`;
  if (item.done)
    meta += ` · Completed ${new Date(item.completedAt).toLocaleDateString()} by ${escHtml(
      item.completedByName || "—"
    )}`;
  return `<div class="site-edit-row ${item.done ? "done" : ""}">
    <button type="button" class="site-edit-check" onclick="toggleSiteEditDone('${
      item.id
    }')" aria-label="${item.done ? "Mark incomplete" : "Mark complete"}">${
    item.done ? "✅" : "⬜"
  }</button>
    <div class="site-edit-body">
      <div class="site-edit-text">${escHtml(item.text)}</div>
      <div class="site-edit-meta">${meta}</div>
    </div>
  </div>`;
}
function siteEditsHTML() {
  return `<div class="chat-box">
    <div class="chat-messages" id="site-edits-scroll">
      <div id="site-edits-incomplete"></div>
      <div class="site-edits-completed-section">
        <button type="button" class="site-edits-completed-toggle" onclick="toggleSiteEditsCompletedSection()">${
          siteEditsShowCompleted ? "▾" : "▸"
        } Completed (<span id="site-edits-completed-count">0</span>)</button>
        ${
          siteEditsShowCompleted
            ? `<div class="field" style="margin:8px 0 0"><input type="search" id="site-edits-search" placeholder="Search completed…" value="${escHtmlAttr(
                siteEditsSearchTerm
              )}"></div>`
            : ""
        }
        <div id="site-edits-completed-list"></div>
      </div>
    </div>
    <div class="chat-input-row">
      <button class="btn" onclick="addSiteEditFlow()">+ Add Task</button>
    </div>
  </div>`;
}
// Only the completed-list portion gets touched on every search keystroke
// (via the listener wired below), so the search input itself is never
// recreated mid-typing and never loses focus — same reason the main
// Expirations search lives outside the re-rendered tab body.
function updateSiteEditsCompletedList() {
  const el = document.getElementById("site-edits-completed-list");
  if (!el) return;
  if (!siteEditsShowCompleted) {
    el.innerHTML = "";
    return;
  }
  const term = siteEditsSearchTerm.trim().toLowerCase();
  const completed = db.siteEdits
    .filter((x) => x.done)
    .filter((x) => !term || x.text.toLowerCase().includes(term))
    .sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
  el.innerHTML = completed.length
    ? completed.map(siteEditRowHTML).join("")
    : '<p class="empty-note">No matches.</p>';
}
function renderSiteEditsList() {
  const incompleteEl = document.getElementById("site-edits-incomplete");
  if (!incompleteEl) return;
  const incomplete = db.siteEdits
    .filter((x) => !x.done)
    .sort((a, b) => b.createdAt - a.createdAt);
  incompleteEl.innerHTML = incomplete.length
    ? incomplete.map(siteEditRowHTML).join("")
    : '<p class="empty-note">No open site edits — nice.</p>';
  const countEl = document.getElementById("site-edits-completed-count");
  if (countEl) countEl.textContent = db.siteEdits.filter((x) => x.done).length;
  updateSiteEditsCompletedList();
  const searchInput = document.getElementById("site-edits-search");
  if (searchInput && !searchInput._wired) {
    searchInput._wired = true;
    searchInput.addEventListener("input", () => {
      siteEditsSearchTerm = searchInput.value;
      updateSiteEditsCompletedList();
    });
  }
  scheduleSave();
}
function chatHTML() {
  const showToggle = hasSiteEditsAccess();
  const subNav = showToggle
    ? `<div class="chat-subnav">
        <button class="btn small ${
          chatSubView === "messages" ? "" : "outline"
        }" onclick="setChatSubView('messages')">💬 Messages</button>
        <button class="btn small ${
          chatSubView === "siteEdits" ? "" : "outline"
        }" onclick="setChatSubView('siteEdits')">✅ Site Edits</button>
      </div>`
    : "";
  if (showToggle && chatSubView === "siteEdits") {
    return `<h2 class="section-title">Site Edits</h2>${subNav}${siteEditsHTML()}`;
  }
  return `<h2 class="section-title">Chat</h2>${subNav}
    ${session.isDisplay ? "" : chatNotifPermissionHTML()}
    <div class="chat-box">
      <div class="chat-messages" id="chat-messages"></div>
      ${
        session.isDisplay
          ? ""
          : `<div class="chat-toolbar">
        <button class="btn small outline" onclick="openChatIconPicker()">${
          myChatIcon() || "🙂"
        } My Icon</button>
        <button class="btn small outline" onclick="createEventFlow()">📅 Event</button>
        <button class="btn small outline" onclick="createPollFlow()">📊 Poll</button>
        <button class="btn small outline" id="chat-photo-btn" onclick="triggerChatImagePicker()">📷 Photo</button>
        <input type="file" id="chat-image-input" accept="image/*" style="display:none" onchange="handleChatImageSelected(this)">
      </div>
      <div class="chat-input-row">
        <input type="text" id="chat-input" placeholder="Write a message…" onkeydown="if(event.key==='Enter') sendChat()">
        <button class="btn" onclick="sendChat()">Send</button>
      </div>`
      }
    </div>`;
}
function chatAvatarHTML(m) {
  return chatIconOrInitialHTML(chatIconFor(m), m.who);
}
function chatBarRowHTML(label, count, pct, kind) {
  return `<div class="chat-bar-row">
    <span class="chat-bar-label">${escHtml(label)}</span>
    <div class="chat-bar-track"><div class="chat-bar-fill ${kind}" style="width:${pct}%"></div></div>
    <span class="chat-bar-count">${count}</span>
  </div>`;
}
function eventCardHTML(m) {
  const rsvps = m.rsvps || {};
  const vals = Object.values(rsvps);
  const going = vals.filter((v) => v === "going").length;
  const notGoing = vals.filter((v) => v === "notGoing").length;
  const total = going + notGoing;
  const pct = (n) => (total ? Math.round((n / total) * 100) : 0);
  const mine = rsvps[myChatVoterKey()];
  const dateLabel = m.eventDate
    ? new Date(m.eventDate + "T00:00:00").toLocaleDateString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
      })
    : "";
  return `<div class="chat-card chat-event">
    <div class="chat-card-title">📅 ${escHtml(m.title)}</div>
    <div class="chat-card-meta">${dateLabel}${
    m.eventTime ? " · " + formatTime12hr(m.eventTime) : ""
  }</div>
    ${m.notes ? `<div class="chat-card-notes">${escHtml(m.notes)}</div>` : ""}
    <div class="chat-rsvp-buttons">
      <button type="button" class="btn small ${
        mine === "going" ? "" : "outline"
      }" onclick="event.stopPropagation();rsvpEvent('${m.id}','going')">✅ I'm Going</button>
      <button type="button" class="btn small ${
        mine === "notGoing" ? "danger" : "outline"
      }" onclick="event.stopPropagation();rsvpEvent('${m.id}','notGoing')">❌ Won't Make It</button>
    </div>
    ${chatBarRowHTML("Going", going, pct(going), "going")}
    ${chatBarRowHTML("Not Going", notGoing, pct(notGoing), "notgoing")}
  </div>`;
}
function rsvpEvent(msgId, choice) {
  const m = db.chatMessages.find((x) => x.id === msgId);
  if (!m) return;
  const rsvps = Object.assign({}, m.rsvps || {});
  rsvps[myChatVoterKey()] = choice;
  m.rsvps = rsvps;
  fsdb
    .collection("chatMessages")
    .doc(msgId)
    .update({ rsvps })
    .catch((err) => console.error("RSVP failed:", err));
  renderChatMessages();
}
function pollCardHTML(m) {
  const votes = m.pollVotes || {};
  const counts = m.options.map(
    (_, idx) => Object.values(votes).filter((v) => v === idx).length
  );
  const total = counts.reduce((a, b) => a + b, 0);
  const myVote = votes[myChatVoterKey()];
  const rows = m.options
    .map((opt, idx) => {
      const pct = total ? Math.round((counts[idx] / total) * 100) : 0;
      const active = myVote === idx ? "active" : "";
      return `<button type="button" class="chat-poll-option ${active}" onclick="event.stopPropagation();votePoll('${
        m.id
      }',${idx})">
        <span class="chat-poll-option-label">${escHtml(opt)}${
        myVote === idx ? " ✓" : ""
      }</span>
        <div class="chat-bar-track"><div class="chat-bar-fill poll" style="width:${pct}%"></div></div>
        <span class="chat-bar-count">${counts[idx]} (${pct}%)</span>
      </button>`;
    })
    .join("");
  return `<div class="chat-card chat-poll">
    <div class="chat-card-title">📊 ${escHtml(m.question)}</div>
    ${rows}
    <div class="chat-card-meta">${total} vote${total === 1 ? "" : "s"}</div>
  </div>`;
}
function votePoll(msgId, optionIdx) {
  const m = db.chatMessages.find((x) => x.id === msgId);
  if (!m) return;
  const pollVotes = Object.assign({}, m.pollVotes || {});
  pollVotes[myChatVoterKey()] = optionIdx;
  m.pollVotes = pollVotes;
  fsdb
    .collection("chatMessages")
    .doc(msgId)
    .update({ pollVotes })
    .catch((err) => console.error("Poll vote failed:", err));
  renderChatMessages();
}
// Likes — one per person per message, toggleable, own messages likeable too.
// Keyed the same way as rsvps/pollVotes (myChatVoterKey()) so it reuses the
// exact same Firestore rule carve-out.
// `openLikesMsgId` is deliberately NOT reset by incidental re-renders (a new
// message arriving, someone else's like) — only toggleShowLikers() changes
// it, so the open likers panel stays open until the user acts on it.
let openLikesMsgId = null;
// `justLikedMsgId` is the opposite: reset immediately after the one render
// pass that uses it, so the little pop animation plays exactly once per
// like tap and never replays on a later, unrelated re-render (including the
// Firestore echo of this same write coming back a moment later).
let justLikedMsgId = null;
function toggleLikeChat(msgId) {
  const m = db.chatMessages.find((x) => x.id === msgId);
  if (!m) return;
  const likes = Object.assign({}, m.likes || {});
  const key = myChatVoterKey();
  const nowLiked = !likes[key];
  if (nowLiked) likes[key] = true;
  else delete likes[key];
  m.likes = likes;
  fsdb
    .collection("chatMessages")
    .doc(msgId)
    .update({ likes })
    .catch((err) => console.error("Like failed:", err));
  if (nowLiked) {
    justLikedMsgId = msgId;
    triggerLikeHaptics();
  }
  renderChatMessages();
}
// Vibration API — no-op on iOS Safari (Apple has never implemented it), but
// works fine on Android. There's no way to fake haptics on iOS from a web
// page, so this is a best-effort enhancement, not a guarantee.
function triggerLikeHaptics() {
  if (navigator.vibrate) {
    try {
      navigator.vibrate(15);
    } catch (err) {}
  }
}
function toggleShowLikers(msgId) {
  openLikesMsgId = openLikesMsgId === msgId ? null : msgId;
  renderChatMessages();
}
// Shared by the main avatar (chatAvatarHTML) and the likers row — an emoji
// if that person's chosen one, otherwise their initial in a colored circle.
function chatIconOrInitialHTML(icon, name) {
  if (icon) return `<span class="chat-avatar">${icon}</span>`;
  const initial = (name || "?").trim().charAt(0).toUpperCase();
  return `<span class="chat-avatar chat-avatar-fallback">${initial || "?"}</span>`;
}
function chatLikeButtonHTML(m) {
  const likes = m.likes || {};
  const count = Object.keys(likes).length;
  const iLiked = !!likes[myChatVoterKey()];
  const justLiked = justLikedMsgId === m.id;
  return `<button type="button" class="chat-like-btn ${
    iLiked ? "liked" : ""
  } ${justLiked ? "like-pop" : ""}" onclick="event.stopPropagation();toggleLikeChat('${
    m.id
  }')" aria-label="${iLiked ? "Unlike" : "Like"}"><span class="chat-like-heart">${
    iLiked ? "❤️" : "🤍"
  }</span>${count ? `<span class="chat-like-count">${count}</span>` : ""}</button>`;
}
function chatLikersRowHTML(m) {
  const keys = Object.keys(m.likes || {});
  if (!keys.length) return "";
  const items = keys
    .map((key) => {
      if (key === "master")
        return chatIconOrInitialHTML(db.settings.masterChatIcon, "Master");
      const emp = db.employees.find((e) => e.id === key);
      return chatIconOrInitialHTML(emp && emp.chatIcon, emp && emp.name);
    })
    .join("");
  return `<div class="chat-likers-row">${items}</div>`;
}
function renderChatMessages() {
  const el = document.getElementById("chat-messages");
  if (!el) return;
  const sorted = db.chatMessages.slice().sort((a, b) => a.ts - b.ts);
  el.innerHTML = sorted
    .map((m) => {
      const mine = isOwnChatMessage(m);
      const avatar = chatAvatarHTML(m);
      const nameHtml = m.empId
        ? `<button onclick="showProfile('${m.empId}')">${escHtml(m.who)}</button>`
        : escHtml(m.who);
      let bodyHtml;
      if (m.kind === "event") bodyHtml = eventCardHTML(m);
      else if (m.kind === "poll") bodyHtml = pollCardHTML(m);
      else {
        bodyHtml = "";
        if (m.imageUrl)
          bodyHtml += `<a href="${m.imageUrl}" target="_blank" rel="noopener"><img class="chat-img" src="${m.imageUrl}" alt="Shared photo"></a>`;
        if (m.text) bodyHtml += `<div class="chat-bubble">${escHtml(m.text)}</div>`;
      }
      return `<div class="chat-row ${mine ? "mine" : "theirs"}">
        ${mine ? "" : avatar}
        <div class="chat-row-body">
          <div class="who">${nameHtml} · ${new Date(m.ts).toLocaleString()}</div>
          <div class="chat-content" onclick="toggleShowLikers('${m.id}')">${bodyHtml}</div>
          <div class="chat-like-row">${chatLikeButtonHTML(m)}</div>
          ${openLikesMsgId === m.id ? chatLikersRowHTML(m) : ""}
        </div>
        ${mine ? avatar : ""}
      </div>`;
    })
    .join("");
  el.scrollTop = el.scrollHeight;
  justLikedMsgId = null;
  scheduleSave();
}
function sendChat() {
  if (session.isDisplay) return;
  const input = document.getElementById("chat-input");
  const text = input.value.trim();
  if (!text) return;
  const msg = {
    id: newId("m"),
    who: session.name.replace(" (Master)", ""),
    empId: session.isMaster ? null : session.employeeId,
    text,
    ts: Date.now(),
  };
  db.chatMessages.push(msg);
  const { id, ...rest } = msg;
  fsdb
    .collection("chatMessages")
    .doc(id)
    .set(rest)
    .catch((err) => console.error("Save chat message failed:", err));
  input.value = "";
  renderChatMessages();
}
function createEventFlow() {
  openModal(`<h3>New Event</h3>
    <div class="field"><label>Title</label><input type="text" id="ev-title"></div>
    <div class="field"><label>Date</label><input type="date" id="ev-date"></div>
    <div class="field"><label>Time</label><input type="time" id="ev-time"></div>
    <div class="field"><label>Notes</label><textarea id="ev-notes" rows="3"></textarea></div>
    <div class="modal-actions"><button class="btn" onclick="submitEventFlow()">Post Event</button></div>`);
}
function submitEventFlow() {
  const title = document.getElementById("ev-title").value.trim();
  const eventDate = document.getElementById("ev-date").value;
  const eventTime = document.getElementById("ev-time").value;
  const notes = document.getElementById("ev-notes").value.trim();
  if (!title || !eventDate) {
    alert("Enter at least a title and date.");
    return;
  }
  const msg = {
    id: newId("m"),
    who: session.name.replace(" (Master)", ""),
    empId: session.isMaster ? null : session.employeeId,
    kind: "event",
    title,
    eventDate,
    eventTime,
    notes,
    rsvps: {},
    ts: Date.now(),
  };
  db.chatMessages.push(msg);
  const { id, ...rest } = msg;
  fsdb
    .collection("chatMessages")
    .doc(id)
    .set(rest)
    .catch((err) => console.error("Save event failed:", err));
  closeModal();
  renderChatMessages();
}
let pollOptionsDraft = [];
function pollOptionRowHTML(val, idx) {
  return `<div class="field" style="display:flex;gap:6px;align-items:center">
    <input type="text" value="${escHtmlAttr(
      val
    )}" placeholder="Option ${idx + 1}" oninput="updatePollOptionDraft(${idx},this.value)" style="flex:1">
    ${
      pollOptionsDraft.length > 2
        ? `<button type="button" class="btn small danger" onclick="removePollOptionDraft(${idx})">✕</button>`
        : ""
    }
  </div>`;
}
function renderPollOptionsWrap() {
  const el = document.getElementById("poll-options-wrap");
  if (el) el.innerHTML = pollOptionsDraft.map(pollOptionRowHTML).join("");
}
function addPollOptionDraft() {
  pollOptionsDraft.push("");
  renderPollOptionsWrap();
}
function removePollOptionDraft(idx) {
  if (pollOptionsDraft.length <= 2) return;
  pollOptionsDraft.splice(idx, 1);
  renderPollOptionsWrap();
}
function updatePollOptionDraft(idx, val) {
  pollOptionsDraft[idx] = val;
}
function createPollFlow() {
  pollOptionsDraft = ["", ""];
  openModal(`<h3>New Poll</h3>
    <div class="field"><label>Question</label><input type="text" id="poll-question"></div>
    <div id="poll-options-wrap"></div>
    <button type="button" class="btn small outline" onclick="addPollOptionDraft()">+ Add Option</button>
    <div class="modal-actions"><button class="btn" onclick="submitPollFlow()">Post Poll</button></div>`);
  renderPollOptionsWrap();
}
function submitPollFlow() {
  const question = document.getElementById("poll-question").value.trim();
  const options = pollOptionsDraft.map((o) => o.trim()).filter(Boolean);
  if (!question || options.length < 2) {
    alert("Enter a question and at least 2 options.");
    return;
  }
  const msg = {
    id: newId("m"),
    who: session.name.replace(" (Master)", ""),
    empId: session.isMaster ? null : session.employeeId,
    kind: "poll",
    question,
    options,
    pollVotes: {},
    ts: Date.now(),
  };
  db.chatMessages.push(msg);
  const { id, ...rest } = msg;
  fsdb
    .collection("chatMessages")
    .doc(id)
    .set(rest)
    .catch((err) => console.error("Save poll failed:", err));
  closeModal();
  renderChatMessages();
}
function triggerChatImagePicker() {
  document.getElementById("chat-image-input").click();
}
function handleChatImageSelected(inputEl) {
  const file = inputEl.files && inputEl.files[0];
  if (!file) return;
  const btn = document.getElementById("chat-photo-btn");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Uploading…";
  }
  const path =
    "chatImages/" + Date.now() + "-" + file.name.replace(/[^a-z0-9.]+/gi, "_");
  storage
    .ref()
    .child(path)
    .put(file)
    .then((snap) => snap.ref.getDownloadURL())
    .then((url) => {
      const msg = {
        id: newId("m"),
        who: session.name.replace(" (Master)", ""),
        empId: session.isMaster ? null : session.employeeId,
        text: "",
        imageUrl: url,
        ts: Date.now(),
      };
      db.chatMessages.push(msg);
      const { id, ...rest } = msg;
      return fsdb.collection("chatMessages").doc(id).set(rest);
    })
    .catch((err) => {
      console.error("Chat image upload failed:", err);
      alert(
        "Photo upload failed — check your connection and try again. (If this keeps happening, Storage Rules may need to allow staff writes to chatImages/.)"
      );
    })
    .finally(() => {
      inputEl.value = "";
      if (btn) {
        btn.disabled = false;
        btn.textContent = "📷 Photo";
      }
      renderChatMessages();
    });
}

/* ============================================================
   GLOBAL EVENT WIRING
   ============================================================ */
document.body.addEventListener("click", (e) => {
  const actionEl = e.target.closest("[data-action]");
  if (actionEl) {
    const action = actionEl.dataset.action;
    if (action === "login") showView("view-login");
    if (action === "my-orders") {
      if (localCustomerSession) openCustomerOrdersModal();
      else openCustomerLoginModal();
    }
    if (action === "back-public") showView("view-public");
    if (action === "logout") logout();
    if (action === "toggle-dark") toggleDarkMode();
    if (action === "add-item") addItemFlow();
    if (action === "scan-barcode") openBarcodeScanner();
    if (action === "toggle-categories") {
      expSubView = expSubView === "categories" ? "items" : "categories";
      renderPortalBody();
    }
    if (action === "deli-prev") {
      publicDeliWeekOffset--;
      renderDeliPanel();
    }
    if (action === "deli-today") {
      publicDeliWeekOffset = 0;
      renderDeliPanel();
    }
    if (action === "place-order") openPlaceOrderModal();
    if (action === "order-coffee") openCoffeeOrderModal(false);
    if (action === "deli-next") {
      publicDeliWeekOffset++;
      renderDeliPanel();
    }
    if (action === "soup-prev") {
      publicSoupMonthOffset--;
      renderSoupPanel();
    }
    if (action === "soup-today") {
      publicSoupMonthOffset = 0;
      renderSoupPanel();
    }
    if (action === "soup-next") {
      publicSoupMonthOffset++;
      renderSoupPanel();
    }
    if (action === "soup-export") exportSoupMenuICS();
  }
  const tabEl = e.target.closest(".portal-tab");
  if (tabEl) setTab(tabEl.dataset.tab);
});
document
  .getElementById("portal-search")
  .addEventListener("input", () => portalSearch());
document
  .getElementById("portal-search-date")
  .addEventListener("input", () => portalSearch());

/* ---------------------------- DARK MODE ---------------------------- */
// Sun/moon icon-only toggle, available to everyone (public + portal).
// Preference is remembered per-browser via localStorage.
const SUN_ICON =
  '<svg viewBox="0 0 24 24"><path d="M12 4a1 1 0 011 1v1a1 1 0 11-2 0V5a1 1 0 011-1zm0 14a1 1 0 011 1v1a1 1 0 11-2 0v-1a1 1 0 011-1zm8-6a1 1 0 01-1 1h-1a1 1 0 110-2h1a1 1 0 011 1zM6 12a1 1 0 01-1 1H4a1 1 0 110-2h1a1 1 0 011 1zm11.66 6.66a1 1 0 01-1.42 0l-.7-.71a1 1 0 111.42-1.41l.7.7a1 1 0 010 1.42zM7.46 7.46a1 1 0 01-1.42 0l-.7-.71A1 1 0 016.75 5.34l.71.7a1 1 0 010 1.42zm10.2-1.42a1 1 0 010 1.42l-.7.7a1 1 0 11-1.42-1.41l.7-.7a1 1 0 011.42 0zM6.75 18.66a1 1 0 010-1.42l.71-.7a1 1 0 111.41 1.41l-.7.71a1 1 0 01-1.42 0zM12 7a5 5 0 100 10 5 5 0 000-10z"/></svg>';
const MOON_ICON =
  '<svg viewBox="0 0 24 24"><path d="M20.7 15.5A8.7 8.7 0 019.5 3.3a1 1 0 00-1.2-1.3A10.7 10.7 0 1022 16.7a1 1 0 00-1.3-1.2z"/></svg>';
function updateDarkModeIcons() {
  const isDark = document.body.classList.contains("dark-mode");
  document.querySelectorAll(".dark-toggle-icon").forEach((el) => {
    el.innerHTML = isDark ? SUN_ICON : MOON_ICON;
  });
}
function toggleDarkMode() {
  document.body.classList.toggle("dark-mode");
  localStorage.setItem(
    "groundedDarkMode",
    document.body.classList.contains("dark-mode") ? "1" : "0"
  );
  updateDarkModeIcons();
}
function initDarkMode() {
  if (localStorage.getItem("groundedDarkMode") === "1")
    document.body.classList.add("dark-mode");
  updateDarkModeIcons();
}

/* ---------------------------- INIT ---------------------------- */
// Paint immediately with the local seed defaults so the page is never blank.
// Firestore listeners attach only AFTER auth resolves, so every listener
// carries the right identity: staff sessions restore automatically across
// reloads from their server-set role claim, and everyone else (customers)
// gets a silent anonymous sign-in — enough identity to load menus and place
// orders under the security rules, nothing more.
initDarkMode();
window.addEventListener("resize", () => {
  if (document.querySelector(".closure-art")) placeClosureLanes();
});
// Scroll events do not bubble. Capture marks a schedule scroller once its
// name column is covering later days, so the hairline uses the existing
// line color only then. The pinned cells themselves are CSS sticky.
document.addEventListener(
  "scroll",
  (e) => {
    const box = e.target;
    if (!box || !box.classList || !box.classList.contains("sched-scroll")) return;
    box.classList.toggle("is-scrolled-x", box.scrollLeft > 1);
  },
  true
);
renderPublic();
showView("view-public");
let bootDone = false;
if (typeof deliPreviewEnabled === "function" && deliPreviewEnabled()) {
  deliBootPreview();
} else fbauth.onAuthStateChanged(async (user) => {
  if (bootDone) return;
  if (!user) {
    fbauth.signInAnonymously().catch((err) => {
      console.error("Anonymous sign-in failed:", err);
      authBootstrapFailed = true;
      if (!document.getElementById("view-public").classList.contains("hidden"))
        renderPublic();
    });
    return; // onAuthStateChanged fires again once anonymous sign-in lands
  }
  bootDone = true;
  authBootstrapFailed = false;
  const isStaff = await buildSessionFromAuthUser(user).catch(() => false);
  initFirebaseSync();
  if (isStaff) enterPortal();
});
