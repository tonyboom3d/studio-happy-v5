/**
 * Wix Custom Element: workshops-dashboard
 * ----------------------------------------
 *
 * הוראות התקנה בוויקס:
 * 1. בעורך וויקס: הוסף רכיב "Custom Element" (Elements Panel > Embed > Custom Element).
 * 2. בהגדרות הרכיב, הגדר "Tag Name" בדיוק לפי הערך: workshops-dashboard
 * 3. העלה קובץ זה תחת "Source: Upload a file" (או ארח אותו ב-URL חיצוני ותן שם קובץ עם סיומת .js).
 * 4. אין צורך בשום קוד נוסף ב-Velo - כל הלוגיקה עצמאית בתוך הקובץ.
 *
 * הערות חשובות:
 * - האלמנט משתמש ב"Light DOM" (ללא Shadow DOM) כדי לאפשר לטיילווינד (Tailwind Play CDN),
 *   לפונט Heebo ולאייקוני Phosphor להיטען כרגיל ולפעול על כל האלמנטים שבתוכו.
 * - כתוצאה מכך, אם תשתמש ביותר ממופע אחד של הרכיב הזה באותו עמוד, יתכנו התנגשויות
 *   של מזהי ID (getElementById) - הרכיב תוכנן לשימוש כמופע יחיד בעמוד.
 * - הנתונים (mockWorkshops, mockOrders, waTemplates) הם נתוני דמה (mock) בדיוק כמו בקובץ
 *   המקורי. כדי לחבר לנתונים אמיתיים מוויקס, יש להחליף את מקורות הנתונים האלו בקריאות אמיתיות.
 * - חשוב: וויקס טוען את קובץ ה-Custom Element כ-ES module (לא כ-script רגיל), ובתוך
 *   module, הצהרות פונקציה ברמה העליונה *אינן* נהיות אוטומטית properties של window.
 *   תגי onclick="..." בתוך ה-HTML תמיד רצים מול ה-scope הגלובלי (window) - ולכן בסוף
 *   הקובץ יש בלוק מפורש שמצמיד כל פונקציה שנקראת מ-onclick אל window, כדי שזה יעבוד
 *   בוודאות גם ב-module וגם ב-script רגיל.
 */

// ============================================================
// ===================  תבנית ה-HTML של האלמנט  ===================
// ============================================================
var __wdTemplateHtml = `
    <!-- Header -->
    <header class="wd-header bg-white border-b border-gray-200 px-6 py-3 flex justify-between items-center shrink-0 shadow-sm z-10 relative">
        <div class="flex items-center gap-3">
            <div class="wd-header-logo bg-primary text-white p-2 rounded-lg">
                <i class="ph ph-palette text-xl"></i>
            </div>
            <h1 class="wd-header-title text-xl font-bold text-gray-900">ניהול סדנאות</h1>
            <nav class="wd-header-tabs flex items-center gap-1 mr-4 bg-gray-100 p-1 rounded-lg" id="wdMainTabsNav">
                <button id="wdTabOrdersBtn" onclick="switchDashboardTab('orders')" class="px-3 py-1.5 rounded-md text-sm font-semibold bg-white text-primary shadow-sm">הזמנות</button>
                <button id="wdTabPickupBtn" onclick="switchDashboardTab('pickup')" class="px-3 py-1.5 rounded-md text-sm font-semibold text-gray-600 hover:bg-white/60 transition-colors">איסוף פריטים</button>
                <button id="wdTabStaffBtn" onclick="switchDashboardTab('staff')" class="hidden px-3 py-1.5 rounded-md text-sm font-semibold text-gray-600 hover:bg-white/60 transition-colors">צוות ומשמרות</button>
            </nav>
        </div>
        
        <div class="flex items-center gap-4">
            <button id="templatesManagerBtn" onclick="openTemplatesManager()" class="text-sm font-medium text-gray-600 hover:text-primary transition-colors flex items-center gap-1.5 bg-gray-50 px-3 py-1.5 rounded-md border border-gray-200 hover:bg-white">
                <i class="ph ph-whatsapp-logo text-lg text-green-500"></i>
                <span class="wd-header-btn-text">תבניות הודעה</span>
            </button>
            <div class="wd-header-divider h-6 w-px bg-gray-200"></div>
            <div class="relative">
                <div id="headerUserMenuTrigger" onclick="toggleHeaderUserMenu(event)" class="flex items-center gap-2 cursor-pointer hover:bg-gray-50 p-1.5 rounded-lg transition-colors">
                    <div id="headerUserInitials" class="w-8 h-8 rounded-full bg-gradient-to-tr from-indigo-500 to-purple-500 text-white flex items-center justify-center font-bold text-sm shadow-sm">
                        ?
                    </div>
                    <div class="wd-header-user-text text-right">
                        <p id="headerUserName" class="text-sm font-semibold leading-tight">משתמש/ת</p>
                        <p id="headerUserRole" class="text-xs text-gray-500 leading-tight"></p>
                    </div>
                    <i class="wd-header-user-text ph ph-caret-down text-gray-400 text-xs"></i>
                </div>
                <div id="headerUserMenu" class="hidden absolute left-0 top-full mt-2 w-44 bg-white rounded-lg shadow-lg border border-gray-200 py-1 z-50">
                    <button onclick="logoutFromDashboard()" class="w-full text-right px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 transition-colors flex items-center gap-2">
                        <i class="ph ph-sign-out text-base"></i>
                        <span>התנתק</span>
                    </button>
                </div>
            </div>
        </div>
    </header>

    <!-- Main Layout -->
    <main id="wdOrdersMain" class="flex-1 overflow-hidden flex flex-col p-6 bg-gray-100 relative">
        
        <!-- Alerts Bar -->
        <div id="alertsContainer" class="mb-4 hidden shrink-0">
            <div class="bg-red-50 border border-red-200 rounded-lg p-3 flex items-center justify-between shadow-sm cursor-pointer hover:bg-red-100 transition-colors" onclick="toggleAlertFilter()">
                <div class="flex items-center gap-3 text-red-700">
                    <i class="ph-fill ph-warning-circle text-xl text-red-500"></i>
                    <p class="text-sm font-medium" id="alertText">ישנן הזמנות ללא סקיצה ב-6 הימים הקרובים!</p>
                </div>
                <button class="text-xs bg-red-100 text-red-700 px-3 py-1 rounded-md font-medium hover:bg-red-200 transition-colors" id="alertFilterBtn">
                    סנן תצוגה
                </button>
            </div>
        </div>

        <div id="ordersDebugBanner" class="mb-4 hidden shrink-0"></div>

        <!-- Reschedule requests (customer submitted "שינוי מועד" via WhatsApp) -->
        <div id="rescheduleRequestsBanner" class="mb-4 hidden shrink-0"></div>

        <!-- Today's customer pickups -->
        <div id="todayPickupsBanner" class="mb-4 hidden shrink-0"></div>

        <!-- Filters Bar -->
        <section class="wd-filters-panel" aria-label="סינון הזמנות">
            <div class="wd-filters-header">
                <div class="wd-filters-title">
                    <span class="wd-filters-icon"><i class="ph ph-funnel-simple"></i></span>
                    <div>
                        <h2>סינון הזמנות</h2>
                        <p id="workshopsCount">מציג 0 סדנאות</p>
                    </div>
                </div>
                <div class="wd-filters-actions">
                    <button onclick="clearFilters()" class="wd-clear-filters hidden" id="clearFiltersBtn">
                        <i class="ph ph-x"></i>
                        איפוס
                    </button>
                    <span id="lastDataRefreshLabel" class="wd-refresh-label" title="עדכון נתונים אחרון">עודכן לאחרונה: —</span>
                    <button id="refreshDataBtn" onclick="refreshDashboard()" class="wd-refresh-button" title="רענן נתונים">
                        <i id="refreshDataIcon" class="ph ph-arrows-clockwise"></i>
                    </button>
                    <button id="wdFiltersToggleBtn" onclick="toggleFiltersPanel()" class="wd-filters-toggle-button" title="הצג/הסתר סינון">
                        <i class="ph ph-caret-down" id="wdFiltersToggleIcon"></i>
                    </button>
                </div>
            </div>

            <div class="wd-filters-body" id="wdFiltersBody">
            <div class="wd-filters-grid">
                <label class="wd-filter-field wd-filter-search">
                    <span>חיפוש הזמנות (שם / טלפון / מס׳ הזמנה)</span>
                    <div class="wd-filter-control">
                        <i class="ph ph-magnifying-glass" id="searchInputIcon"></i>
                        <input type="text" id="searchInput" placeholder="שם, טלפון או מספר הזמנה..." onkeyup="onSearchInputChange()">
                    </div>
                </label>

                <label class="wd-filter-field">
                    <span>סוג סדנה</span>
                    <select id="typeFilter" onchange="onFilterInputChange()">
                        <option value="">הכול</option>
                    </select>
                </label>

                <label class="wd-filter-field">
                    <span>מדריך</span>
                    <select id="instructorFilter" onchange="onFilterInputChange()">
                        <option value="">כולם</option>
                    </select>
                </label>

                <fieldset class="wd-date-field">
                    <legend>טווח תאריכים</legend>
                    <div class="wd-date-controls">
                        <label>
                            <span>מתאריך</span>
                            <input type="date" id="dateRangeFromFilter" onchange="onDateRangeFilterChange()">
                        </label>
                        <i class="ph ph-arrow-left"></i>
                        <label>
                            <span>עד תאריך</span>
                            <input type="date" id="dateRangeToFilter" onchange="onDateRangeFilterChange()">
                        </label>
                    </div>
                </fieldset>
            </div>

            <div class="wd-filters-footer">
                <div class="wd-filter-toggles">
                    <label class="wd-toggle">
                        <input type="checkbox" id="missingSketchesFilter" onchange="onFilterInputChange()">
                        <span class="wd-toggle-track"></span>
                        <span>חסרות סקיצות</span>
                    </label>
                    <label class="wd-toggle" title="כולל הזמנות ישנות שאינן שמורות ב-CMS">
                        <input type="checkbox" id="showAllOrdersToggle" onchange="onShowAllOrdersChange()">
                        <span class="wd-toggle-track"></span>
                        <span>כולל הזמנות ישנות</span>
                    </label>
                    <label class="wd-toggle" title="הצג גם הזמנות שבוטלו דרך Wix Bookings">
                        <input type="checkbox" id="showCancelledOrdersFilter" onchange="onFilterInputChange()">
                        <span class="wd-toggle-track"></span>
                        <span>כולל מבוטלות</span>
                    </label>
                    <label class="wd-toggle" title="הצג סדנאות שהסתיימו ב-30 הימים האחרונים (לפי שעון ישראל)">
                        <input type="checkbox" id="showPastWorkshopsFilter" onchange="onShowPastWorkshopsChange()">
                        <span class="wd-toggle-track"></span>
                        <span>סדנאות שעברו</span>
                    </label>
                </div>
                <div class="wd-selected-range">
                    <i class="ph ph-calendar-check"></i>
                    <span>הטווח שנבחר:</span>
                    <strong id="dateRangeLabel">—</strong>
                </div>
            </div>
            </div>
        </section>

        <!-- Workshops Table -->
        <div class="relative flex-1 min-h-0">
            <div class="wd-ws-table-wrap h-full overflow-auto bg-white border border-gray-200 rounded-xl shadow-sm">
                <table class="wd-ws-table w-full text-right divide-y divide-gray-200">
                    <thead class="bg-gray-50 sticky top-0 z-10 shadow-sm">
                        <tr>
                            <th scope="col" class="px-6 py-4 text-sm font-semibold text-gray-600">תאריך ושעות</th>
                            <th scope="col" class="px-6 py-4 text-sm font-semibold text-gray-600">סוג סדנה</th>
                            <th scope="col" class="px-6 py-4 text-sm font-semibold text-gray-600">צוות מדריכים</th>
                            <th scope="col" class="px-6 py-4 text-sm font-semibold text-gray-600">תפוסה וקבוצות</th>
                            <th scope="col" class="px-6 py-4 text-sm font-semibold text-gray-600 w-48 text-center">התקדמות סקיצות</th>
                        </tr>
                    </thead>
                    <tbody id="workshopsTableBody" class="divide-y divide-gray-100 bg-white">
                        <!-- Rows injected here -->
                    </tbody>
                </table>
            </div>
            <div id="tableFilterOverlay" class="wd-table-filter-overlay" style="display:none;">
                <div class="wd-spinner" style="width:36px;height:36px;border-width:3px;"></div>
                <p class="wd-loading-text" style="font-size:15px;">מסנן נתונים...</p>
            </div>
        </div>

        <!-- Pagination -->
        <div id="workshopsPagination" class="flex items-center justify-between gap-3 pt-3 shrink-0 hidden">
            <span class="text-sm text-gray-500 font-medium" id="paginationInfo"></span>
            <div class="flex items-center gap-2">
                <button onclick="__wdGoToPage(-1)" id="paginationPrevBtn" class="px-3 py-1.5 rounded-md border border-gray-200 bg-white text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1">
                    <i class="ph ph-caret-right"></i> הקודם
                </button>
                <span class="text-sm font-semibold text-gray-700" id="paginationPageLabel"></span>
                <button onclick="__wdGoToPage(1)" id="paginationNextBtn" class="px-3 py-1.5 rounded-md border border-gray-200 bg-white text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1">
                    הבא <i class="ph ph-caret-left"></i>
                </button>
            </div>
        </div>
    </main>

    <!-- "איסוף פריטים" tab — paid tufting (incl. טאפטינג שבת) / ceramics orders
         whose workshop already ended, within the last 60 days -->
    <section id="wdPickupSection" class="hidden flex-1 overflow-hidden flex flex-col p-6 bg-gray-100 relative gap-4">
        <div class="flex items-center justify-between shrink-0 flex-wrap gap-3">
            <div>
                <h2 class="text-lg font-bold text-gray-900 flex items-center gap-2"><i class="ph-fill ph-package text-amber-500"></i> איסוף פריטים</h2>
                <p class="text-xs text-gray-500 mt-0.5" id="pickupQueueCount">טוען…</p>
            </div>
            <div class="flex items-center gap-3 flex-wrap">
                <label class="wd-toggle" title="הצג גם הזמנות שכל הפריטים שלהן כבר נאספו">
                    <input type="checkbox" id="pickupQueueIncludeCollectedToggle" onchange="onPickupQueueIncludeCollectedChange()">
                    <span class="wd-toggle-track"></span>
                    <span>כולל שנאספו</span>
                </label>
                <div class="wd-filter-control" style="min-width:220px;">
                    <i class="ph ph-magnifying-glass"></i>
                    <input type="text" id="pickupQueueSearchInput" placeholder="חיפוש: שם / טלפון / מס׳ הזמנה" onkeyup="onPickupQueueSearchChange()">
                </div>
                <button onclick="refreshPickupQueueTab()" class="text-sm font-medium text-gray-600 hover:text-primary flex items-center gap-1.5 bg-white px-3 py-1.5 rounded-md border border-gray-200">
                    <i id="pickupQueueRefreshIcon" class="ph ph-arrows-clockwise"></i> רענן
                </button>
            </div>
        </div>
        <div class="flex items-center gap-2 flex-wrap shrink-0" id="pickupQueueFilters"></div>
        <div class="flex-1 overflow-auto flex flex-col gap-2.5" id="pickupQueueList"></div>
    </section>

    <!-- Staff & Shifts tab (Phase 2, Module B core) -->
    <section id="wdStaffAdminSection" class="wd-staff-section hidden flex-1 overflow-hidden flex flex-col p-6 bg-gray-100 relative gap-4">
        <div class="wd-staff-toolbar flex items-center justify-between shrink-0">
            <div class="flex items-center gap-3">
                <h2 class="text-lg font-bold text-gray-900">צוות ומשמרות</h2>
                <div class="wd-staff-view-tabs flex items-center gap-1 bg-gray-200/70 p-1 rounded-lg">
                    <button id="saViewListBtn" onclick="setStaffAdminView('list')" class="px-3 py-1 rounded-md text-xs font-semibold bg-white shadow-sm text-primary">רשימה</button>
                    <button id="saViewHeatmapBtn" onclick="setStaffAdminView('heatmap')" class="px-3 py-1 rounded-md text-xs font-semibold text-gray-600 hover:bg-white/60">מפת חום</button>
                    <button id="saViewEmployeesBtn" onclick="setStaffAdminView('employees')" class="px-3 py-1 rounded-md text-xs font-semibold text-gray-600 hover:bg-white/60">עובדים</button>
                </div>
            </div>
            <div class="flex items-center gap-2">
                <input type="month" id="saMonthPicker" onchange="onStaffAdminMonthChange()" class="compact-input bg-white text-sm">
                <button onclick="refreshStaffAdminTab()" class="text-sm font-medium text-gray-600 hover:text-primary flex items-center gap-1.5 bg-white px-3 py-1.5 rounded-md border border-gray-200">
                    <i class="ph ph-arrows-clockwise"></i> <span class="wd-header-btn-text">רענן</span>
                </button>
            </div>
        </div>

        <div class="flex-1 overflow-auto bg-white border border-gray-200 rounded-xl shadow-sm p-4" id="saContentContainer">
            <p class="text-sm text-gray-400 text-center py-10" id="saLoadingLabel">טוען נתוני צוות...</p>
        </div>
    </section>

    <!-- Nudge Modal (Staff Admin) -->
    <div id="saNudgeModal" class="modal fixed inset-0 z-[60] items-center justify-center p-4">
        <div class="bg-white rounded-xl shadow-2xl w-full max-w-md modal-content border border-gray-200">
            <div class="px-5 py-3 border-b flex justify-between items-center bg-green-50 rounded-t-xl">
                <h3 class="font-bold text-green-800 flex items-center gap-2"><i class="ph-fill ph-whatsapp-logo text-green-500"></i> שליחת תזכורת זמינות</h3>
                <button onclick="closeModal('saNudgeModal')" class="text-gray-400 hover:text-gray-700"><i class="ph ph-x"></i></button>
            </div>
            <div class="p-5 flex flex-col gap-4">
                <p class="text-sm text-gray-600" id="saNudgeTargetLabel"></p>
                <textarea id="saNudgeText" rows="5" class="compact-input w-full resize-none bg-gray-50" style="direction: rtl;" placeholder="טקסט ההודעה..."></textarea>
                <button onclick="sendStaffNudge()" class="w-full bg-green-500 hover:bg-green-600 text-white font-medium py-2 rounded-lg transition-colors flex items-center justify-center gap-2">
                    <i class="ph ph-paper-plane-right"></i> שלח עכשיו
                </button>
            </div>
        </div>
    </div>

    <!-- Employee Edit Modal (Staff Admin) -->
    <div id="saEmployeeModal" class="modal fixed inset-0 z-[60] items-center justify-center p-4">
        <div class="bg-white rounded-xl shadow-2xl w-full max-w-md modal-content border border-gray-200">
            <div class="px-5 py-3 border-b flex justify-between items-center">
                <h3 class="font-bold text-gray-800" id="saEmployeeModalTitle">עריכת עובד/ת</h3>
                <button onclick="closeModal('saEmployeeModal')" class="text-gray-400 hover:text-gray-700"><i class="ph ph-x"></i></button>
            </div>
            <div class="p-5 flex flex-col gap-3">
                <input type="hidden" id="saEmpId">
                <label class="text-xs font-medium text-gray-700">מכסת משמרות מינימלית לחודש
                    <input type="number" id="saEmpMinShifts" min="0" class="compact-input w-full bg-gray-50 mt-1">
                </label>
                <label class="text-xs font-medium text-gray-700">מינימום שעות למשמרת
                    <input type="number" id="saEmpMinHours" min="0" step="0.5" class="compact-input w-full bg-gray-50 mt-1">
                </label>
                <label class="text-xs font-medium text-gray-700">צבע
                    <input type="color" id="saEmpColor" class="w-full h-9 bg-gray-50 mt-1 rounded">
                </label>
                <label class="text-xs font-medium text-gray-700">דירוג עדיפות (פנימי, לא גלוי לעובד)
                    <input type="number" id="saEmpPriorityRank" min="1" class="compact-input w-full bg-gray-50 mt-1">
                </label>
                <label class="text-xs font-medium text-gray-700">טלפון (לוואטסאפ)
                    <input type="text" id="saEmpPhone" class="compact-input w-full bg-gray-50 mt-1" style="direction: ltr;">
                </label>
                <label class="flex items-center gap-2 text-xs font-medium text-gray-700 mt-1">
                    <input type="checkbox" id="saEmpActive"> פעיל/ה
                </label>
                <button onclick="saveStaffEmployee()" class="w-full bg-primary hover:bg-primary-hover text-white font-medium py-2 rounded-lg mt-2">שמור</button>
            </div>
        </div>
    </div>

    <!-- Side Panel Overlay -->
    <div id="sidePanelOverlay" class="fixed inset-0 bg-gray-900/20 backdrop-blur-sm z-40 hidden opacity-0 transition-opacity duration-300" onclick="closeSidePanel()"></div>

    <!-- Side Panel -->
    <div id="sidePanel" class="wd-side-panel fixed top-0 left-0 h-full w-[1000px] max-w-full bg-white shadow-2xl z-50 transform -translate-x-full transition-transform duration-300 flex flex-col border-r border-gray-200">
        
        <!-- Side Panel Header -->
        <div class="wd-sp-header px-8 py-6 border-b border-gray-100 flex justify-between items-start shrink-0 bg-gray-50/50">
            <div class="flex flex-col gap-2">
                <div class="flex items-center gap-3">
                    <h2 class="text-2xl font-bold text-gray-800" id="spTitle">סדנת טאפטינג בוקר</h2>
                    <span id="spTag" class="px-2.5 py-1 rounded-md text-xs font-semibold">טאפטינג</span>
                </div>
                <div class="wd-sp-meta flex items-center gap-5 text-sm text-gray-600 font-medium">
                    <span class="flex items-center gap-1.5"><i class="ph ph-calendar-blank text-gray-400"></i> <span id="spDate">15/08/2026</span></span>
                    <span class="flex items-center gap-1.5"><i class="ph ph-clock text-gray-400"></i> <span id="spTime">10:00</span></span>
                    <span class="flex items-center gap-1.5"><i class="ph ph-users text-gray-400"></i> <span id="spCapacity">0/15 משתתפים</span></span>
                </div>
            </div>
            <button onclick="closeSidePanel()" class="p-2 text-gray-400 hover:text-gray-800 hover:bg-gray-200 rounded-full transition-colors bg-white shadow-sm border border-gray-200">
                <i class="ph ph-x text-lg"></i>
            </button>
        </div>

        <!-- Side Panel Body (Orders List - Accordion Style) -->
        <div class="wd-sp-body flex-1 overflow-y-auto overflow-x-hidden p-0 bg-white">
            <table class="wd-orders-table w-full divide-y divide-gray-200 table-fixed">
                <thead class="bg-white sticky top-0 shadow-sm z-10">
                    <tr>
                        <th scope="col" class="px-8 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider w-[40%]">לקוח ופרטים</th>
                        <th scope="col" id="spProgressHeader" class="px-6 py-3 text-right text-xs font-semibold text-gray-500 uppercase tracking-wider w-[30%]">התקדמות סקיצות</th>
                        <th scope="col" id="spItemsHeader" class="px-8 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider w-[30%]">סקיצות</th>
                    </tr>
                </thead>
                <tbody id="ordersTableBody" class="bg-white divide-y divide-gray-100">
                    <!-- Orders will be injected here -->
                </tbody>
            </table>
        </div>
    </div>

    <!-- Modals Background Overlay -->
    <div id="modalOverlay" class="fixed inset-0 bg-gray-900/40 backdrop-blur-sm z-[55] hidden opacity-0 transition-opacity duration-300"></div>

    <!-- Fullscreen Image Modal -->
    <div id="imageModal" class="modal fixed inset-0 z-[80] items-center justify-center p-4 bg-gray-900/90 backdrop-blur-sm cursor-pointer transition-opacity duration-300" onclick="closeModal('imageModal')">
        <div class="relative max-w-5xl w-full max-h-[90vh] p-2 flex flex-col items-center justify-center" onclick="event.stopPropagation()">
            <button onclick="closeModal('imageModal')" class="absolute -top-10 right-0 bg-white/20 hover:bg-white/40 text-white rounded-full p-2 transition-colors"><i class="ph ph-x text-xl"></i></button>
            <img id="fullscreenImg" src="" class="max-w-full max-h-[85vh] rounded-lg shadow-2xl object-contain border border-white/20">
        </div>
    </div>

    <!-- WhatsApp Modal -->
    <div id="waModal" class="modal fixed inset-0 z-[60] items-center justify-center p-4">
        <div class="bg-white rounded-xl shadow-2xl w-full max-w-md modal-content border border-gray-200">
            <div class="px-5 py-3 border-b flex justify-between items-center bg-green-50 rounded-t-xl">
                <h3 class="font-bold text-green-800 flex items-center gap-2"><i class="ph-fill ph-whatsapp-logo text-green-500"></i> שליחת הודעה</h3>
                <button onclick="closeModal('waModal')" class="text-gray-400 hover:text-gray-700"><i class="ph ph-x"></i></button>
            </div>
            <div class="p-5 flex flex-col gap-4">
                <p class="text-sm text-gray-600">שליחה ללקוח: <strong id="waCustomerName"></strong></p>
                <div>
                    <p class="text-xs font-medium text-gray-700 mb-1">תצוגה מקדימה — הודעת "אישור הזמנה":</p>
                    <div id="waTemplatesList" class="flex flex-col gap-2 max-h-48 overflow-y-auto"></div>
                </div>
                <p class="text-xs text-gray-500">Meta לא מאפשרת שליחת טקסט חופשי מהדשבורד — הכפתור למטה שולח את תבנית "אישור הזמנה" המאושרת בלבד.</p>
                <button onclick="sendWhatsApp()" class="w-full bg-green-500 hover:bg-green-600 text-white font-medium py-2 rounded-lg transition-colors flex items-center justify-center gap-2">
                    <i class="ph ph-paper-plane-right"></i> שלח עכשיו
                </button>
            </div>
        </div>
    </div>

    <!-- Order match debug -->
    <div id="orderDebugModal" class="modal fixed inset-0 z-[70] items-center justify-center p-4">
        <div class="bg-white rounded-xl shadow-2xl w-full max-w-2xl modal-content border border-gray-200 max-h-[90vh] flex flex-col">
            <div class="px-5 py-3 border-b flex justify-between items-center bg-slate-50 rounded-t-xl shrink-0">
                <h3 class="font-bold text-slate-800 flex items-center gap-2"><i class="ph ph-bug text-amber-600"></i> דיבאג הזמנה / קבוצות</h3>
                <button onclick="closeModal('orderDebugModal')" class="text-gray-400 hover:text-gray-700"><i class="ph ph-x"></i></button>
            </div>
            <div class="p-5 overflow-y-auto custom-scrollbar" id="orderDebugBody"></div>
        </div>
    </div>

    <!-- Add Note Modal -->
    <div id="noteModal" class="modal fixed inset-0 z-[60] items-center justify-center p-4">
        <div class="bg-white rounded-xl shadow-2xl w-full max-w-sm modal-content">
            <div class="px-5 py-3 border-b flex justify-between items-center">
                <h3 class="font-bold text-gray-800">הערות הזמנה</h3>
                <button onclick="closeModal('noteModal')" class="text-gray-400"><i class="ph ph-x"></i></button>
            </div>
            <div class="p-5 flex flex-col gap-3">
                <textarea id="newNoteText" rows="3" class="compact-input w-full bg-gray-50" placeholder="הקלד הערה כאן..."></textarea>
                <button id="saveNoteBtn" onclick="saveNote()" class="bg-primary hover:bg-primary-hover text-white font-medium py-2 rounded-lg">שמור הערה</button>
            </div>
        </div>
    </div>

    <!-- Today's pickups modal -->
    <div id="todayPickupsModal" class="modal fixed inset-0 z-[70] items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
        <div class="bg-white rounded-xl shadow-2xl w-full max-w-2xl modal-content border border-gray-200 max-h-[90vh] flex flex-col">
            <div class="px-5 py-3 border-b flex justify-between items-center bg-red-50 rounded-t-xl shrink-0">
                <h3 class="font-bold text-red-800 flex items-center gap-2"><i class="ph-fill ph-package text-red-500"></i> איסופים להיום</h3>
                <button onclick="closeModal('todayPickupsModal')" class="text-gray-400 hover:text-gray-700"><i class="ph ph-x"></i></button>
            </div>
            <div id="todayPickupsBody" class="p-5 flex flex-col gap-3 overflow-y-auto custom-scrollbar"></div>
        </div>
    </div>
    <!-- Sketch size change modal (admin) -->
    <div id="sketchSizeModal" class="modal fixed inset-0 z-[70] items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
        <div class="bg-white rounded-xl shadow-2xl w-full max-w-sm modal-content">
            <div class="px-5 py-3 border-b flex justify-between items-center">
                <h3 class="font-bold text-gray-800">שינוי גודל סקיצה</h3>
                <button onclick="closeModal('sketchSizeModal')" class="text-gray-400"><i class="ph ph-x"></i></button>
            </div>
            <div class="p-5 flex flex-col gap-3">
                <p id="sketchSizeCurrent" class="text-xs text-gray-500"></p>
                <label id="sketchSize35Row" class="hidden flex items-center gap-2 border border-gray-200 rounded-lg p-2.5 cursor-pointer text-sm"><input type="radio" name="sketchSizeChoice" value="35x35" onchange="refreshSketchSizeChoice()"><span dir="ltr">35x35</span></label>
                <label class="flex items-center gap-2 border border-gray-200 rounded-lg p-2.5 cursor-pointer text-sm"><input type="radio" name="sketchSizeChoice" value="60x60" onchange="refreshSketchSizeChoice()"><span dir="ltr">60x60</span></label>
                <label class="flex items-center gap-2 border border-gray-200 rounded-lg p-2.5 cursor-pointer text-sm"><input type="radio" name="sketchSizeChoice" value="90x90" onchange="refreshSketchSizeChoice()"><span dir="ltr">90x90</span><span id="sketchSizePaidHint" class="text-[11px] text-gray-500">(יסומן כשולם)</span></label>
                <textarea id="sketchSizeNote" rows="2" maxlength="300" class="compact-input w-full bg-gray-50" placeholder="הערה (למשל: שולם דרך הביט)"></textarea>
                <button id="saveSketchSizeBtn" onclick="saveSketchSize()" class="bg-primary hover:bg-primary-hover text-white font-medium py-2 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed">שמור שינוי</button>
            </div>
        </div>
    </div>
    <!-- Sketch upload window override modal -->
    <div id="sketchUnlockModal" class="modal fixed inset-0 z-[60] items-center justify-center p-4">
        <div class="bg-white rounded-xl shadow-2xl w-full max-w-sm modal-content">
            <div class="px-5 py-3 border-b flex justify-between items-center">
                <h3 class="font-bold text-gray-800">פתיחת העלאת סקיצות</h3>
                <button onclick="closeModal('sketchUnlockModal')" class="text-gray-400"><i class="ph ph-x"></i></button>
            </div>
            <div class="p-5 flex flex-col gap-3">
                <p id="sketchUnlockModalStatus" class="text-xs text-gray-500"></p>
                <label class="text-sm font-medium text-gray-700" for="sketchUnlockUntil">לאפשר העלאה עד:</label>
                <input id="sketchUnlockUntil" type="datetime-local" class="compact-input w-full bg-gray-50" dir="ltr">
                <div id="sketchUnlockReadyChoice" class="hidden space-y-2 bg-amber-50 border border-amber-100 rounded-lg p-3 text-sm text-amber-900">
                    <strong class="text-xs">יש סקיצות מוכנות בהזמנה. לאפשר עריכה שלהן?</strong>
                    <label class="flex items-start gap-2"><input type="radio" name="sketchReadyMode" value="allow" onchange="refreshSketchUnlockChoice()"><span>כן — הסקיצות המוכנות יוחזרו ל"פתוח לשינויים"</span></label>
                    <label class="flex items-start gap-2"><input type="radio" name="sketchReadyMode" value="keep" onchange="refreshSketchUnlockChoice()"><span>לא — ניתן לערוך רק סקיצות בסטטוס "פתוח לשינויים"</span></label>
                    <p id="sketchUnlockChoiceWarn" class="hidden text-xs text-red-600">אין סקיצה בסטטוס "פתוח לשינויים". יש לשנות לפחות סקיצה אחת לסטטוס זה כדי להמשיך.</p>
                </div>
                <button id="saveSketchUnlockBtn" onclick="saveSketchUnlock()" class="bg-primary hover:bg-primary-hover text-white font-medium py-2 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed">פתח העלאה</button>
                <button id="clearSketchUnlockBtn" onclick="clearSketchUnlock()" class="hidden bg-white border border-gray-200 text-gray-700 hover:bg-gray-50 font-medium py-2 rounded-lg">בטל פתיחה (חזרה למועד המקורי)</button>
            </div>
        </div>
    </div>

    <!-- Unapproved Sketch Modal — step 1: delete warning -->
    <div id="unapprovedModal" class="modal fixed inset-0 z-[70] items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
        <div class="bg-white rounded-xl shadow-2xl w-full max-w-md modal-content p-6">
            <div class="flex justify-between items-center mb-4">
                <h3 class="text-xl font-bold text-gray-800">פסילת סקיצה</h3>
                <button onclick="closeUnapprovedModal()" class="text-gray-400 hover:text-gray-700"><i class="ph ph-x"></i></button>
            </div>
            <div class="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-800 mb-4 flex gap-2 items-start">
                <i class="ph-fill ph-warning text-red-500 text-lg mt-0.5"></i>
                <div>
                    <p class="font-semibold mb-1">פעולה זו תמחק את הסקיצה שנבחרה.</p>
                    <p>הלקוח יוכל לבחור סקיצה חדשה לאחר המחיקה. לא ניתן לבטל פעולה זו.</p>
                </div>
            </div>
            <div class="flex gap-3 mt-6">
                <button onclick="closeUnapprovedModal()" class="flex-1 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium rounded-lg transition-colors">ביטול</button>
                <button onclick="confirmUnapprovedDeleteWarning()" class="flex-1 py-2 bg-red-500 hover:bg-red-600 text-white font-medium rounded-lg transition-colors">המשך</button>
            </div>
        </div>
    </div>

    <!-- Sketch image upload / replace -->
    <div id="sketchUploadModal" class="modal fixed inset-0 z-[70] items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
        <div class="bg-white rounded-2xl shadow-2xl w-full max-w-lg modal-content overflow-hidden max-h-[92vh] flex flex-col">
            <div class="px-6 py-4 bg-gradient-to-l from-purple-600 to-purple-800 text-white flex items-center justify-between shrink-0">
                <div class="flex items-center gap-3">
                    <div class="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center"><i class="ph-bold ph-upload-simple text-xl"></i></div>
                    <div>
                        <h3 id="sketchUploadTitle" class="text-lg font-bold leading-tight">העלאת תמונת סקיצה</h3>
                        <p id="sketchUploadContext" class="text-xs text-purple-100"></p>
                    </div>
                </div>
                <button onclick="closeSketchUploadModal()" class="text-white/70 hover:text-white text-xl"><i class="ph ph-x"></i></button>
            </div>

            <div id="sketchUploadFormStep" class="p-6 overflow-y-auto flex flex-col gap-5">
                <div>
                    <label class="flex items-center gap-2 text-sm font-bold text-gray-800 mb-2"><span class="w-5 h-5 rounded-full bg-purple-100 text-purple-700 text-xs flex items-center justify-center">1</span>צורת השטיח</label>
                    <select id="sketchUploadShape" class="compact-input w-full bg-gray-50 py-2.5" onchange="refreshSketchUploadConfirm()">
                        <option value="">בחרו צורה...</option>
                        <option value="square">ריבוע</option>
                        <option value="rectangleLandscape">מלבן-רוחב</option>
                        <option value="rectanglePortrait">מלבן-אורך</option>
                        <option value="circle">עיגול</option>
                        <option value="custom">צורני</option>
                    </select>
                </div>
                <div>
                    <label class="flex items-center gap-2 text-sm font-bold text-gray-800 mb-2"><span class="w-5 h-5 rounded-full bg-purple-100 text-purple-700 text-xs flex items-center justify-center">2</span>תמונת הסקיצה <span class="text-xs font-normal text-gray-400">(JPG / PNG / WEBP)</span></label>
                    <label for="sketchUploadFile" class="block cursor-pointer rounded-xl border-2 border-dashed border-purple-200 bg-purple-50/40 hover:bg-purple-50 hover:border-purple-400 transition-colors p-4 text-center">
                        <div id="sketchUploadDropHint" class="py-6 flex flex-col items-center gap-2 text-purple-700">
                            <i class="ph ph-image-square text-4xl"></i>
                            <span class="text-sm font-bold">לחצו לבחירת תמונה</span>
                            <span class="text-xs text-gray-500">התמונה תועלה ל-Media Manager</span>
                        </div>
                        <img id="sketchUploadPreview" style="display:none" class="mx-auto max-h-60 object-contain rounded-lg bg-white border border-gray-200" alt="">
                        <span id="sketchUploadChangeHint" style="display:none" class="block mt-3 text-xs font-bold text-purple-700"><i class="ph ph-arrows-clockwise"></i> לחצו להחלפת התמונה</span>
                    </label>
                    <input id="sketchUploadFile" type="file" accept="image/jpeg,image/png,image/webp" style="display:none" onchange="onSketchUploadFileChange(this)">
                </div>
                <div class="flex gap-3">
                    <button onclick="closeSketchUploadModal()" class="flex-1 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium rounded-xl transition-colors">ביטול</button>
                    <button id="sketchUploadConfirmBtn" onclick="confirmSketchUpload()" disabled class="flex-[2] py-2.5 bg-primary hover:bg-primary-hover text-white font-bold rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed">העלאה</button>
                </div>
            </div>

            <div id="sketchUploadWarnStep" style="display:none" class="p-6 overflow-y-auto flex flex-col gap-4">
                <div class="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-800 flex gap-3 items-start">
                    <i class="ph-fill ph-warning text-red-500 text-2xl mt-0.5"></i>
                    <div>
                        <p class="font-bold mb-1">הסקיצה הנוכחית תימחק</p>
                        <p>התמונה החדשה תחליף את הסקיצה הקיימת, והסטטוס יאופס ל"פתוח לשינויים". לא ניתן לבטל פעולה זו.</p>
                    </div>
                </div>
                <div class="flex items-center justify-center gap-3">
                    <div class="text-center"><img id="sketchUploadOldImg" class="w-28 h-28 object-contain rounded-lg border border-gray-200 bg-white" alt=""><p class="text-[11px] text-gray-500 mt-1">נוכחית</p></div>
                    <i class="ph-bold ph-arrow-left text-2xl text-gray-400"></i>
                    <div class="text-center"><img id="sketchUploadNewImg" class="w-28 h-28 object-contain rounded-lg border-2 border-purple-300 bg-white" alt=""><p class="text-[11px] text-purple-700 font-bold mt-1">חדשה</p></div>
                </div>
                <div class="flex gap-3">
                    <button onclick="backToSketchUploadForm()" class="flex-1 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium rounded-xl transition-colors">חזרה</button>
                    <button onclick="executeSketchUpload()" class="flex-[2] py-2.5 bg-red-500 hover:bg-red-600 text-white font-bold rounded-xl transition-colors">מחיקה והחלפה</button>
                </div>
            </div>
        </div>
    </div>

    <!-- Pickup ("מוכן לאיסוף" / "פריט נאסף") — item selection + status -->
    <div id="pickupModal" class="modal fixed inset-0 z-[70] items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
        <div class="bg-white rounded-xl shadow-2xl w-full max-w-lg modal-content border border-gray-200 max-h-[90vh] flex flex-col">
            <div class="px-5 py-3 border-b flex justify-between items-center bg-amber-50 rounded-t-xl shrink-0">
                <h3 class="font-bold text-amber-800 flex items-center gap-2"><i class="ph-fill ph-package text-amber-500"></i> איסוף פריטים</h3>
                <button onclick="closeModal('pickupModal')" class="text-gray-400 hover:text-gray-700"><i class="ph ph-x"></i></button>
            </div>
            <div class="p-5 flex flex-col gap-4 overflow-y-auto custom-scrollbar">
                <div id="pickupOrderMeta"></div>
                <div id="pickupItemsList" class="flex flex-col gap-2"></div>
                <p class="text-xs text-gray-500">בחר/י את הפריטים שמוכנים לאיסוף ולחצ/י "שלח הודעת מוכן לאיסוף" — תישלח הודעת וואטסאפ אחת ללקוח על כל הפריטים המסומנים. סימון "נאסף" לפריט בודד לא שולח הודעה.</p>
                <button onclick="confirmSendPickupReady()" class="w-full bg-amber-500 hover:bg-amber-600 text-white font-medium py-2 rounded-lg transition-colors flex items-center justify-center gap-2">
                    <i class="ph ph-paper-plane-right"></i> שלח הודעת מוכן לאיסוף
                </button>
            </div>
        </div>
    </div>

    <!-- Pickup — step 2: confirm WhatsApp send -->
    <div id="pickupConfirmModal" class="modal fixed inset-0 z-[80] items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
        <div class="bg-white rounded-xl shadow-2xl w-full max-w-md modal-content p-6">
            <div class="flex justify-between items-center mb-4">
                <h3 class="text-xl font-bold text-gray-800">אישור שליחת הודעה</h3>
                <button onclick="closeModal('pickupConfirmModal')" class="text-gray-400 hover:text-gray-700"><i class="ph ph-x"></i></button>
            </div>
            <div class="bg-amber-50 border border-amber-200 rounded-lg p-4 text-sm text-amber-900 mb-5 flex gap-2 items-start">
                <i class="ph-fill ph-whatsapp-logo text-amber-500 text-lg mt-0.5"></i>
                <p id="pickupConfirmText"></p>
            </div>
            <div class="flex gap-3">
                <button onclick="closeModal('pickupConfirmModal')" class="flex-1 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium rounded-lg transition-colors">ביטול</button>
                <button onclick="executeSendPickupReady()" class="flex-1 py-2 bg-amber-500 hover:bg-amber-600 text-white font-medium rounded-lg transition-colors">שליחה</button>
            </div>
        </div>
    </div>

    <!-- Pickup — "פריט נאסף" without a prior "מוכן לאיסוף" -->
    <div id="pickupNotReadyModal" class="modal fixed inset-0 z-[80] items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
        <div class="bg-white rounded-xl shadow-2xl w-full max-w-md modal-content p-6">
            <div class="flex justify-between items-center mb-4">
                <h3 class="text-xl font-bold text-gray-800">פריט לא סומן כמוכן לאיסוף</h3>
                <button onclick="cancelPickupNotReady()" class="text-gray-400 hover:text-gray-700"><i class="ph ph-x"></i></button>
            </div>
            <div class="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-800 mb-4 flex gap-2 items-start">
                <i class="ph-fill ph-warning text-red-500 text-lg mt-0.5"></i>
                <p id="pickupNotReadyText"></p>
            </div>
            <div class="flex gap-3">
                <button onclick="cancelPickupNotReady()" class="flex-1 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium rounded-lg transition-colors">ביטול</button>
                <button onclick="confirmPickupNotReady()" class="flex-1 py-2 bg-red-500 hover:bg-red-600 text-white font-medium rounded-lg transition-colors">המשך</button>
            </div>
        </div>
    </div>

    <!-- Reschedule approve — requires confirming the manual Wix Bookings/credit update first -->
    <div id="rescheduleApproveModal" class="modal fixed inset-0 z-[70] items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
        <div class="bg-white rounded-xl shadow-2xl w-full max-w-md modal-content p-6">
            <div class="flex justify-between items-center mb-4">
                <h3 class="text-xl font-bold text-gray-800">אישור שינוי מועד</h3>
                <button onclick="closeModal('rescheduleApproveModal')" class="text-gray-400 hover:text-gray-700"><i class="ph ph-x"></i></button>
            </div>
            <p id="rescheduleApproveSummary" class="text-sm text-gray-700 mb-3"></p>
            <div class="bg-amber-50 border border-amber-200 rounded-lg p-4 text-sm text-amber-900 mb-4 flex gap-2 items-start">
                <i class="ph-fill ph-warning text-amber-500 text-lg mt-0.5"></i>
                <p>לפני האישור יש לעדכן ידנית את ההזמנה ב-Wix Bookings למועד החדש, ולבצע זיכוי במידת הצורך. המערכת אינה מזיזה את ההזמנה באופן אוטומטי.</p>
            </div>
            <label class="flex items-start gap-2 text-sm text-gray-800 mb-5 cursor-pointer">
                <input id="rescheduleApproveConfirmBox" type="checkbox" onchange="updateRescheduleApproveBtn()" class="mt-0.5" />
                <span>ביצעתי את העדכון/זיכוי ידנית — אפשר לאשר ולהודיע ללקוח.</span>
            </label>
            <div class="flex gap-3">
                <button onclick="closeModal('rescheduleApproveModal')" class="flex-1 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium rounded-lg transition-colors">ביטול</button>
                <button id="rescheduleApproveConfirmBtn" onclick="confirmRescheduleApprove()" disabled class="flex-1 py-2 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-40 disabled:pointer-events-none text-white font-medium rounded-lg transition-colors">אישור סופי</button>
            </div>
        </div>
    </div>

    <!-- Reschedule reject — restores the customer's free reschedule -->
    <div id="rescheduleRejectModal" class="modal fixed inset-0 z-[70] items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
        <div class="bg-white rounded-xl shadow-2xl w-full max-w-md modal-content p-6">
            <div class="flex justify-between items-center mb-4">
                <h3 class="text-xl font-bold text-gray-800">דחיית שינוי מועד</h3>
                <button onclick="closeModal('rescheduleRejectModal')" class="text-gray-400 hover:text-gray-700"><i class="ph ph-x"></i></button>
            </div>
            <p class="text-sm text-gray-600 mb-3">הלקוח יקבל הודעה שהמועד המבוקש לא אושר, וההזמנה תישאר במועד המקורי. השימוש החינמי בשינוי מועד ישוחזר ויתאפשר לבקש מועד אחר.</p>
            <textarea id="rescheduleRejectReason" rows="2" class="compact-input w-full bg-gray-50 mb-5" placeholder="סיבת הדחייה (אופציונלי, לשימוש פנימי)"></textarea>
            <div class="flex gap-3">
                <button onclick="closeModal('rescheduleRejectModal')" class="flex-1 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium rounded-lg transition-colors">ביטול</button>
                <button onclick="confirmRescheduleReject()" class="flex-1 py-2 bg-red-500 hover:bg-red-600 text-white font-medium rounded-lg transition-colors">דחיית הבקשה</button>
            </div>
        </div>
    </div>

    <!-- Templates Manager Modal -->
    <div id="templatesModal" class="modal fixed inset-0 z-[60] items-center justify-center p-4">
        <div class="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[80vh] flex flex-col modal-content">
            <div class="px-6 py-4 border-b flex justify-between items-center bg-gray-50 rounded-t-xl">
                <h2 class="text-lg font-bold text-gray-800 flex items-center gap-2">
                    <i class="ph ph-whatsapp-logo text-green-500"></i> ניהול תבניות הודעה
                </h2>
                <button onclick="closeModal('templatesModal')" class="text-gray-400 hover:text-gray-700"><i class="ph ph-x"></i></button>
            </div>
            <div class="p-6 overflow-y-auto flex-1 bg-gray-50/50">
                <div class="mb-4 bg-blue-50 border border-blue-100 p-3 rounded-lg text-sm text-blue-800">
                    <i class="ph ph-info mr-1"></i> משתנים נתמכים: <code>{{Name}}</code> (שם לקוח), <code>{{Date}}</code> (תאריך סדנה), <code>{{Time}}</code> (שעת סדנה), <code>{{OrderUrl}}</code> (קישור להזמנה).
                </div>
                <div id="templatesList" class="flex flex-col gap-4"></div>
                <button onclick="openTemplateEditor()" class="border-2 border-dashed border-gray-300 rounded-lg p-4 w-full text-gray-500 font-medium hover:bg-gray-50 hover:border-primary hover:text-primary transition-all flex items-center justify-center gap-2 mt-2">
                    <i class="ph ph-plus"></i> הוסף תבנית חדשה
                </button>
            </div>
        </div>
    </div>

    <!-- Template Edit/Create Modal -->
    <div id="templateEditModal" class="modal fixed inset-0 z-[70] items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
        <div class="bg-white rounded-xl shadow-2xl w-full max-w-lg modal-content">
            <div class="px-5 py-4 border-b flex justify-between items-center bg-gray-50 rounded-t-xl">
                <h3 class="font-bold text-gray-800" id="templateEditTitle">עריכת תבנית</h3>
                <button onclick="closeTemplateEditor()" class="text-gray-400 hover:text-gray-700"><i class="ph ph-x"></i></button>
            </div>
            <div class="p-5 flex flex-col gap-4">
                <input type="hidden" id="editTemplateId">
                <div>
                    <label class="block text-sm font-medium text-gray-700 mb-1">שם התבנית:</label>
                    <input type="text" id="editTemplateName" class="compact-input w-full" placeholder="לדוגמה: תזכורת הגעה">
                </div>
                <div>
                    <label class="block text-sm font-medium text-gray-700 mb-1">גוף ההודעה:</label>
                    <textarea id="editTemplateBody" rows="6" class="compact-input w-full resize-y" placeholder="הקלד את הודעת הוואטסאפ כאן..."></textarea>
                    <p class="text-xs text-gray-500 mt-2 font-mono" dir="ltr">{{Name}}, {{Date}}, {{Time}}, {{OrderUrl}}</p>
                </div>
                <div class="flex gap-3 mt-2">
                    <button onclick="closeTemplateEditor()" class="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium rounded-lg transition-colors">ביטול</button>
                    <button onclick="saveTemplate()" class="flex-1 py-2 bg-primary hover:bg-primary-hover text-white font-medium rounded-lg transition-colors">שמור תבנית</button>
                    <button id="deleteTemplateBtn" onclick="deleteTemplate()" class="px-4 py-2 bg-red-50 hover:bg-red-100 text-red-600 font-medium rounded-lg transition-colors hidden" title="מחק תבנית"><i class="ph ph-trash text-lg"></i></button>
                </div>
            </div>
        </div>
    </div>
`;

// ============================================================
// ===================  מסך טעינה (Loading Screen)  ===================
// ============================================================
var __wdLoadingHtml = `
    <div id="wdLoadingOverlay" class="wd-loading-overlay">
        <div class="wd-spinner"></div>
        <p class="wd-loading-text">טוען נתונים...</p>
    </div>
`;

var __wdAccessDeniedHtml = `
    <div id="wdAccessDeniedOverlay" class="wd-access-denied-overlay">
        <div class="wd-access-denied-card">
            <i class="ph ph-lock-key wd-access-denied-icon" aria-hidden="true"></i>
            <h2 class="wd-access-denied-title">אין הרשאת גישה</h2>
            <p class="wd-access-denied-text">המשתמש המחובר אינו רשום במערכת ההרשאות של הדאשבורד. פנה/י למנהל/ת המערכת להוספה.</p>
        </div>
    </div>
`;

// ============================================================
// ===================  עיצוב (CSS) ייעודי לדאשבורד  ===================
// ============================================================
var __wdTagName = 'workshops-dashboard';

var __wdCustomCss = `
        body { font-family: 'Heebo', sans-serif; background-color: #F3F4F6; }
        /* Scrollbar styling */
        ::-webkit-scrollbar { width: 6px; height: 6px; }
        ::-webkit-scrollbar-track { background: #f1f1f1; border-radius: 4px; }
        ::-webkit-scrollbar-thumb { background: #c1c1c1; border-radius: 4px; }
        ::-webkit-scrollbar-thumb:hover { background: #a8a8a8; }
        
        .modal { display: none; }
        .modal.active { display: flex; animation: fadeIn 0.2s ease-out; }
        .modal-content { animation: slideUp 0.3s ease-out; }
        
        @keyframes fadeIn {
            from { opacity: 0; }
            to { opacity: 1; }
        }
        @keyframes slideUp {
            from { opacity: 0; transform: translateY(20px); }
            to { opacity: 1; transform: translateY(0); }
        }

        .compact-input {
            @apply border border-gray-200 rounded-md py-1.5 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition-all;
        }

        /* Compact, self-contained filter panel. Explicit font sizes prevent
           the dashboard's global text scaling from inflating these controls. */
        .wd-filters-panel {
            flex-shrink: 0;
            margin-bottom: 14px;
            overflow: hidden;
            border: 1px solid #e5e7eb;
            border-radius: 12px;
            background: #fff;
            box-shadow: 0 1px 3px rgba(15, 23, 42, 0.05);
            color: #374151;
        }
        .wd-filters-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            min-height: 48px;
            padding: 7px 12px;
            border-bottom: 1px solid #eef0f3;
        }
        .wd-filters-title,
        .wd-filters-actions,
        .wd-filter-toggles,
        .wd-selected-range {
            display: flex;
            align-items: center;
        }
        .wd-filters-title { gap: 9px; }
        .wd-filters-icon {
            display: grid;
            width: 30px;
            height: 30px;
            place-items: center;
            border-radius: 8px;
            background: #eef2ff;
            color: #4f46e5;
            font-size: 17px;
        }
        .wd-filters-title h2 {
            margin: 0;
            color: #1f2937;
            font-size: 15px !important;
            font-weight: 700;
            line-height: 1.2 !important;
        }
        .wd-filters-title p {
            margin: 2px 0 0;
            color: #9ca3af;
            font-size: 12px !important;
            line-height: 1.2 !important;
        }
        .wd-filters-actions { gap: 8px; }
        .wd-clear-filters,
        .wd-refresh-button {
            border: 0;
            background: transparent;
            cursor: pointer;
        }
        .wd-clear-filters {
            display: flex;
            align-items: center;
            gap: 3px;
            padding: 5px 8px;
            border-radius: 6px;
            color: #dc2626;
            font-size: 13px !important;
            font-weight: 600;
        }
        .wd-clear-filters:hover { background: #fef2f2; }
        .wd-clear-filters.hidden { display: none; }
        .wd-refresh-label {
            color: #9ca3af;
            font-size: 12px !important;
            white-space: nowrap;
        }
        .wd-refresh-button {
            display: grid;
            width: 30px;
            height: 30px;
            place-items: center;
            border-radius: 7px;
            color: #6b7280;
            font-size: 17px;
        }
        .wd-refresh-button:hover { background: #f3f4f6; color: #374151; }
        .wd-refresh-button:disabled { opacity: .5; cursor: wait; }

        .wd-filters-grid {
            display: grid;
            grid-template-columns: minmax(170px, 1.2fr) minmax(125px, .75fr) minmax(125px, .75fr) minmax(330px, 1.55fr);
            gap: 10px;
            padding: 10px 12px;
        }
        .wd-filter-field {
            display: flex;
            min-width: 0;
            flex-direction: column;
            gap: 4px;
        }
        .wd-filter-field > span,
        .wd-date-field > legend {
            padding: 0;
            color: #6b7280;
            font-size: 12px !important;
            font-weight: 600;
            line-height: 1.2 !important;
        }
        .wd-filter-field select,
        .wd-filter-control,
        .wd-date-controls {
            height: 34px;
            border: 1px solid #dfe3e8;
            border-radius: 7px;
            background: #f9fafb;
        }
        .wd-filter-field select {
            width: 100%;
            padding: 0 9px;
            color: #374151;
            outline: none;
            font-family: inherit;
            font-size: 13px !important;
        }
        .wd-filter-control {
            display: flex;
            align-items: center;
            gap: 7px;
            padding: 0 9px;
        }
        .wd-filter-control i { color: #9ca3af; font-size: 15px; }
        .wd-filter-control input {
            width: 100%;
            min-width: 0;
            border: 0;
            outline: none;
            background: transparent;
            color: #374151;
            font-family: inherit;
            font-size: 13px !important;
        }
        .wd-filter-control input::placeholder { color: #9ca3af; font-size: 13px !important; }
        .wd-filter-field select:focus,
        .wd-filter-control:focus-within,
        .wd-date-controls:focus-within {
            border-color: #818cf8;
            background: #fff;
            box-shadow: 0 0 0 2px rgba(99, 102, 241, .12);
        }
        .wd-date-field {
            min-width: 0;
            margin: 0;
            padding: 0;
            border: 0;
        }
        .wd-date-controls {
            display: grid;
            grid-template-columns: 1fr auto 1fr;
            align-items: center;
            gap: 5px;
            margin-top: 4px;
            padding: 0 8px;
        }
        .wd-date-controls > i { color: #c3c8d0; font-size: 13px; }
        .wd-date-controls label {
            display: flex;
            min-width: 0;
            align-items: center;
            gap: 5px;
        }
        .wd-date-controls label > span {
            color: #9ca3af;
            font-size: 11px !important;
            white-space: nowrap;
        }
        .wd-date-controls input {
            width: 100%;
            min-width: 100px;
            border: 0;
            outline: none;
            background: transparent;
            color: #374151;
            font-family: inherit;
            font-size: 12px !important;
        }
        .wd-filter-field select:disabled,
        .wd-filter-control:has(input:disabled),
        .wd-date-controls:has(input:disabled) {
            opacity: .55;
            cursor: not-allowed;
        }

        .wd-filters-footer {
            display: flex;
            align-items: center;
            justify-content: space-between;
            min-height: 40px;
            padding: 6px 12px;
            border-top: 1px solid #eef0f3;
            background: #fafbfc;
        }
        .wd-filter-toggles { gap: 18px; }
        .wd-toggle {
            display: flex;
            align-items: center;
            gap: 7px;
            color: #4b5563;
            cursor: pointer;
            font-size: 13px !important;
            font-weight: 500;
            white-space: nowrap;
        }
        .wd-toggle input {
            position: absolute;
            width: 1px;
            height: 1px;
            opacity: 0;
        }
        .wd-toggle-track {
            position: relative;
            width: 30px;
            height: 17px;
            flex-shrink: 0;
            border-radius: 999px;
            background: #d1d5db;
            transition: background .18s ease;
        }
        .wd-toggle-track::after {
            position: absolute;
            top: 2px;
            right: 2px;
            width: 13px;
            height: 13px;
            border-radius: 50%;
            background: #fff;
            box-shadow: 0 1px 2px rgba(0, 0, 0, .2);
            content: '';
            transition: transform .18s ease;
        }
        .wd-toggle input:checked + .wd-toggle-track { background: #4f46e5; }
        .wd-toggle input:checked + .wd-toggle-track::after { transform: translateX(-13px); }
        .wd-toggle input:focus-visible + .wd-toggle-track { outline: 2px solid #a5b4fc; outline-offset: 2px; }
        .wd-toggle input:disabled ~ * { opacity: .5; cursor: not-allowed; }
        .wd-selected-range {
            gap: 5px;
            color: #6b7280;
            font-size: 12px !important;
            white-space: nowrap;
        }
        .wd-selected-range i { color: #6366f1; font-size: 15px; }
        .wd-selected-range strong { color: #374151; font-size: 12px !important; }

        @media (max-width: 1050px) {
            .wd-filters-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
            .wd-filters-footer { align-items: flex-start; gap: 8px; flex-direction: column; }
        }

        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }

        /* Tufting sketches: show the whole drawing, never crop to the square. */
        .wd-sketch-card img,
        img.wd-sketch-thumb,
        #sketchUploadPreview,
        #sketchUploadOldImg,
        #sketchUploadNewImg {
            object-fit: contain !important;
            background-color: #fff;
            transform: none !important;
        }
        
        /* Custom scrollbar for inline logs */
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 4px; }

        /* Print Styles */
        @media print {
            body * { visibility: hidden; }
            #print-area, #print-area * { visibility: visible; }
            #print-area { position: absolute; left: 0; top: 0; width: 100%; }
        }

    /* --------------------------------------------------------------
       הגדלת גופנים: כל טקסט בממשק מתועל לטווח קריא של 16-19px
       (הקלאסים המקוריים של Tailwind היו קטנים מדי - 10px עד 24px).
       משתמשים ב-!important + selector ממוקד לרכיב כדי לגבור בבטחה
       על ה-CSS שמחולל Tailwind Play CDN, ללא תלות בסדר טעינה.
       -------------------------------------------------------------- */
    ${__wdTagName} .text-\[10px\],
    ${__wdTagName} .text-\[11px\],
    ${__wdTagName} .text-xs {
        font-size: 16px !important;
        line-height: 1.45 !important;
    }
    ${__wdTagName} .text-sm {
        font-size: 17px !important;
        line-height: 1.5 !important;
    }
    ${__wdTagName} .text-base {
        font-size: 17px !important;
        line-height: 1.6 !important;
    }
    ${__wdTagName} .text-lg {
        font-size: 18px !important;
        line-height: 1.6 !important;
    }
    ${__wdTagName} .text-xl {
        font-size: 19px !important;
        line-height: 1.6 !important;
    }
    ${__wdTagName} .text-2xl {
        font-size: 19px !important;
        line-height: 1.5 !important;
    }
    /* text-3xl לא נכלל בכוונה - בקובץ המקורי הוא משמש רק לגודל אייקונים (ph ph-...),
       ולא לטקסט קריא, כך שהגדלתו לא רלוונטית לבקשה. */

    /* .compact-input משתמש ב-@apply text-sm, כך ש-Tailwind מטמיע את גודל
       הגופן (14px) ישירות בתוך הכלל של .compact-input עצמו - וה-selector
       ".text-sm" למעלה לא תופס אותו כלל. בלי הכלל המפורש הזה, כל שדות
       הסינון (חיפוש/סוג/מדריך/תאריך) יוצאים קטנים מ-16px. */
    ${__wdTagName} .compact-input,
    ${__wdTagName} select.compact-input option {
        font-size: 16px !important;
    }
    ${__wdTagName} .compact-input::placeholder {
        font-size: 16px !important;
    }

    /* --------------------------------------------------------------
       מסך טעינה - מוצג 3.5 שניות לפני חשיפת הדאשבורד
       -------------------------------------------------------------- */
    ${__wdTagName} {
        position: relative;
    }
    ${__wdTagName} .wd-loading-overlay {
        position: absolute;
        inset: 0;
        z-index: 9999;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 16px;
        background-color: #F3F4F6;
        transition: opacity 0.4s ease;
    }
    ${__wdTagName} .wd-spinner {
        width: 48px;
        height: 48px;
        border-radius: 9999px;
        border: 4px solid #E0E7FF;
        border-top-color: #4F46E5;
        animation: wd-spin 0.8s linear infinite;
    }
    ${__wdTagName} .wd-loading-text {
        font-family: 'Heebo', sans-serif;
        font-size: 17px;
        font-weight: 600;
        color: #4F46E5;
    }
    @keyframes wd-spin {
        to { transform: rotate(360deg); }
    }
    ${__wdTagName} .wd-spin {
        display: inline-block;
        animation: wd-spin 0.8s linear infinite;
    }
    /* Overlay used specifically over the workshops table while a filter
       change (date range / include-all-orders) is being applied server-side.
       Unlike .wd-loading-overlay this does not cover the whole dashboard. */
    ${__wdTagName} .wd-table-filter-overlay {
        position: absolute;
        inset: 0;
        z-index: 30;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 12px;
        background-color: rgba(255, 255, 255, 0.75);
        backdrop-filter: blur(1px);
        border-radius: 0.75rem;
    }

    ${__wdTagName} .wd-ws-status-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-size: 10px;
        font-weight: 700;
        line-height: 1.2;
        padding: 2px 7px;
        border-radius: 9999px;
        white-space: nowrap;
        margin-top: 4px;
    }
    ${__wdTagName} .wd-ws-status-dot {
        width: 6px;
        height: 6px;
        border-radius: 9999px;
        flex-shrink: 0;
    }
    ${__wdTagName} .wd-ws-status-dot-pulse {
        position: relative;
    }
    ${__wdTagName} .wd-ws-status-dot-pulse::before {
        content: '';
        position: absolute;
        inset: 0;
        border-radius: 9999px;
        background: inherit;
        animation: wd-ws-pulse 1.4s ease-out infinite;
    }
    @keyframes wd-ws-pulse {
        0% { transform: scale(1); opacity: 0.75; }
        100% { transform: scale(2.2); opacity: 0; }
    }
    ${__wdTagName} .wd-ws-status-live {
        background: #dcfce7;
        color: #15803d;
        border: 1px solid #86efac;
    }
    ${__wdTagName} .wd-ws-status-live .wd-ws-status-dot { background: #22c55e; }
    ${__wdTagName} .wd-ws-status-soon {
        background: #fef3c7;
        color: #b45309;
        border: 1px solid #fcd34d;
    }
    ${__wdTagName} .wd-ws-status-soon .wd-ws-status-dot { background: #f59e0b; }
    ${__wdTagName} .wd-ws-status-ended {
        background: #f3f4f6;
        color: #6b7280;
        border: 1px solid #e5e7eb;
    }
    ${__wdTagName} .wd-ws-status-ended .wd-ws-status-dot { background: #9ca3af; }
    ${__wdTagName} .wd-ws-row-live {
        background: linear-gradient(to left, rgba(34, 197, 94, 0.06), transparent 40%);
    }
    ${__wdTagName} .wd-ws-row-ended {
        opacity: 0.72;
    }

    ${__wdTagName} .wd-access-denied-overlay {
        position: absolute;
        inset: 0;
        z-index: 10000;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
        background-color: #F3F4F6;
    }
    ${__wdTagName} .wd-access-denied-card {
        max-width: 420px;
        text-align: center;
        font-family: 'Heebo', sans-serif;
    }
    ${__wdTagName} .wd-access-denied-icon {
        font-size: 48px;
        color: #DC2626;
        display: block;
        margin-bottom: 12px;
    }
    ${__wdTagName} .wd-access-denied-title {
        font-size: 22px;
        font-weight: 700;
        color: #111827;
        margin: 0 0 8px;
    }
    ${__wdTagName} .wd-access-denied-text {
        font-size: 17px;
        line-height: 1.6;
        color: #4B5563;
        margin: 0;
    }

    /* ================================================================
       תצוגת מובייל (מסכי טלפון קטנים) - max-width: 640px
       הכל בבלוק הזה מכוון אך ורק למובייל: פונטים קומפקטיים, כרטיסים
       במקום טבלאות, ריפוד/מרווחים מוקטנים ופאנלים במסך מלא.
       ================================================================ */
    @media (max-width: 640px) {
        /* --- טיפוגרפיה קומפקטית --- */
        ${__wdTagName} .text-\[10px\],
        ${__wdTagName} .text-\[11px\],
        ${__wdTagName} .text-xs {
            font-size: 11px !important;
            line-height: 1.35 !important;
        }
        ${__wdTagName} .text-sm {
            font-size: 12.5px !important;
            line-height: 1.4 !important;
        }
        ${__wdTagName} .text-base {
            font-size: 13.5px !important;
            line-height: 1.45 !important;
        }
        ${__wdTagName} .text-lg {
            font-size: 14.5px !important;
            line-height: 1.4 !important;
        }
        ${__wdTagName} .text-xl {
            font-size: 15.5px !important;
            line-height: 1.4 !important;
        }
        ${__wdTagName} .text-2xl {
            font-size: 16.5px !important;
            line-height: 1.35 !important;
        }
        ${__wdTagName} .compact-input,
        ${__wdTagName} select.compact-input option {
            font-size: 13px !important;
            padding-top: 5px !important;
            padding-bottom: 5px !important;
        }
        ${__wdTagName} .compact-input::placeholder {
            font-size: 13px !important;
        }
        ${__wdTagName} .wd-filters-title h2 { font-size: 13px !important; }
        ${__wdTagName} .wd-filters-title p { font-size: 10.5px !important; }
        ${__wdTagName} .wd-filter-field > span,
        ${__wdTagName} .wd-date-field > legend { font-size: 10.5px !important; }
        ${__wdTagName} .wd-filter-field select,
        ${__wdTagName} .wd-filter-control input { font-size: 12px !important; }
        ${__wdTagName} .wd-date-controls input { font-size: 11px !important; }
        ${__wdTagName} .wd-toggle { font-size: 11px !important; }
        ${__wdTagName} .wd-selected-range,
        ${__wdTagName} .wd-selected-range strong { font-size: 10.5px !important; }
        ${__wdTagName} .wd-clear-filters { font-size: 11px !important; }
        ${__wdTagName} .wd-refresh-label { font-size: 10.5px !important; }

        /* --- Header --- */
        ${__wdTagName} .wd-header {
            padding: 8px 10px !important;
            gap: 6px !important;
        }
        ${__wdTagName} .wd-header-logo {
            padding: 6px !important;
        }
        ${__wdTagName} .wd-header-logo i { font-size: 15px !important; }
        ${__wdTagName} .wd-header-title { font-size: 14px !important; }
        ${__wdTagName} .wd-header-tabs { margin-right: 6px !important; }
        ${__wdTagName} .wd-header-tabs button {
            padding: 5px 8px !important;
            font-size: 11px !important;
        }
        ${__wdTagName} #templatesManagerBtn {
            padding: 6px 8px !important;
            gap: 0 !important;
        }
        ${__wdTagName} .wd-header-btn-text,
        ${__wdTagName} .wd-header-divider,
        ${__wdTagName} .wd-header-user-text {
            display: none !important;
        }
        ${__wdTagName} header .flex.items-center.gap-4 { gap: 8px !important; }

        /* --- Filters panel: single column + collapsible body --- */
        ${__wdTagName} .wd-filters-panel { margin-bottom: 10px !important; }
        ${__wdTagName} .wd-filters-header { padding: 6px 10px !important; min-height: 40px !important; }
        ${__wdTagName} .wd-filters-icon { width: 24px !important; height: 24px !important; font-size: 13px !important; }
        ${__wdTagName} .wd-filters-actions { gap: 4px !important; }
        ${__wdTagName} .wd-refresh-label { display: none !important; }
        ${__wdTagName} .wd-refresh-button { width: 26px !important; height: 26px !important; font-size: 14px !important; }
        ${__wdTagName} .wd-filters-toggle-button {
            display: grid !important;
            width: 26px;
            height: 26px;
            place-items: center;
            border: 0;
            border-radius: 7px;
            background: #eef2ff;
            color: #4f46e5;
            font-size: 14px;
            cursor: pointer;
        }
        ${__wdTagName} .wd-filters-body { display: none; }
        ${__wdTagName} .wd-filters-body.wd-filters-open { display: block; }
        ${__wdTagName} .wd-filters-grid {
            grid-template-columns: 1fr !important;
            gap: 8px !important;
            padding: 8px 10px !important;
        }
        ${__wdTagName} .wd-date-controls { grid-template-columns: 1fr auto 1fr !important; }
        ${__wdTagName} .wd-filters-footer {
            flex-direction: column !important;
            align-items: flex-start !important;
            gap: 6px !important;
            padding: 8px 10px !important;
        }
        ${__wdTagName} .wd-filter-toggles { gap: 10px !important; flex-wrap: wrap; }

        /* --- Main layout / alerts --- */
        ${__wdTagName} #wdOrdersMain,
        ${__wdTagName} #wdPickupSection,
        ${__wdTagName} #wdStaffAdminSection {
            padding: 8px !important;
        }
        ${__wdTagName} #alertsContainer { margin-bottom: 8px !important; }
        ${__wdTagName} #alertsContainer > div {
            flex-direction: column !important;
            align-items: flex-start !important;
            gap: 8px !important;
            padding: 8px !important;
        }
        ${__wdTagName} #alertFilterBtn { align-self: flex-end; }

        /* --- Workshops table: horizontal scroll (preserve table layout) --- */
        ${__wdTagName} .wd-ws-table-wrap {
            overflow-x: auto !important;
            -webkit-overflow-scrolling: touch;
        }
        ${__wdTagName} .wd-ws-table {
            min-width: 620px;
        }
        ${__wdTagName} .wd-ws-table th,
        ${__wdTagName} .wd-ws-table td {
            padding: 8px 10px !important;
        }
        ${__wdTagName} .wd-ws-status-badge {
            font-size: 9px !important;
            padding: 1px 5px !important;
            gap: 3px !important;
            margin-top: 3px !important;
        }
        ${__wdTagName} .wd-ws-status-dot {
            width: 5px !important;
            height: 5px !important;
        }

        /* --- Pagination --- */
        ${__wdTagName} #workshopsPagination {
            flex-direction: column !important;
            align-items: stretch !important;
            gap: 6px !important;
        }
        ${__wdTagName} #workshopsPagination > div {
            justify-content: space-between !important;
        }

        /* --- Side panel: full-screen sheet + card-style orders --- */
        ${__wdTagName} .wd-side-panel {
            width: 100vw !important;
        }
        ${__wdTagName} .wd-sp-header {
            padding: 12px 14px !important;
            align-items: center !important;
        }
        ${__wdTagName} .wd-sp-header h2 { font-size: 15px !important; }
        ${__wdTagName} .wd-sp-meta {
            gap: 8px !important;
            flex-wrap: wrap;
        }

        /* Side panel orders: one card per order. The 3-column table overflows a
           phone, so the progress bars paint over the name and the sketch
           thumbnails get pushed off-screen. */
        ${__wdTagName} .wd-sp-body {
            overflow-x: hidden !important;
        }
        ${__wdTagName} .wd-orders-table {
            min-width: 0 !important;
            width: 100% !important;
            display: block;
        }
        ${__wdTagName} .wd-orders-table thead { display: none; }
        ${__wdTagName} .wd-orders-table tbody { display: block; }
        ${__wdTagName} .wd-orders-table tr.hidden { display: none !important; }
        ${__wdTagName} .wd-orders-table tr.wd-order-row {
            display: flex;
            flex-direction: column;
            gap: 8px;
            padding: 10px 12px;
        }
        ${__wdTagName} .wd-orders-table tr.wd-order-row > td {
            display: block;
            width: 100% !important;
            max-width: 100% !important;
            padding: 0 !important;
        }
        ${__wdTagName} .wd-orders-table tr.wd-order-row > td:nth-child(2) > div {
            width: 148px !important;
            max-width: 148px !important;
            margin-inline-start: 22px !important;
            margin-inline-end: 0 !important;
        }
        ${__wdTagName} .wd-orders-table tr.wd-order-row > td:nth-child(3) > div {
            justify-content: flex-start !important;
            flex-wrap: wrap;
        }
        ${__wdTagName} .wd-orders-table tr[id^="detail-"]:not(.hidden) { display: block; }
        ${__wdTagName} .wd-orders-table tr[id^="detail-"] > td {
            display: block;
            width: 100% !important;
            max-width: none !important;
            padding: 0 !important;
        }

        /* Expanded order detail content reuses px-8/px-6 etc. Tailwind utilities
           extensively; scoping the override to the side panel keeps every other
           screen's padding untouched. */
        ${__wdTagName} .wd-side-panel .px-8 { padding-left: 12px !important; padding-right: 12px !important; }
        ${__wdTagName} .wd-side-panel .px-6 { padding-left: 10px !important; padding-right: 10px !important; }
        ${__wdTagName} .wd-side-panel .w-\[240px\]:not(.wd-sketch-card) { width: 168px !important; }
        /* Sketch cards: two squares per row, full drawing inside the square. */
        ${__wdTagName} .wd-side-panel [id^="carousel-"]:has(.wd-sketch-card) {
            display: grid !important;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 8px !important;
            overflow: visible !important;
        }
        ${__wdTagName} .wd-side-panel .wd-sketch-card {
            width: auto !important;
            max-width: none !important;
            padding: 8px !important;
            gap: 6px !important;
        }
        ${__wdTagName} .wd-side-panel .wd-sketch-card img {
            object-fit: contain !important;
            background-color: #fff;
        }

        /* --- Modals --- */
        ${__wdTagName} .modal { padding: 8px !important; }
        ${__wdTagName} .modal-content {
            width: 100% !important;
            max-width: 100% !important;
            max-height: 92dvh !important;
            overflow-y: auto !important;
        }
        ${__wdTagName} .modal-content [class*="p-6"] { padding: 14px !important; }
        ${__wdTagName} .modal-content [class*="p-5"] { padding: 12px !important; }
        ${__wdTagName} .modal-content [class*="px-6"] { padding-left: 14px !important; padding-right: 14px !important; }
        ${__wdTagName} .modal-content [class*="px-5"] { padding-left: 12px !important; padding-right: 12px !important; }
        ${__wdTagName} .modal-content [class*="py-4"] { padding-top: 10px !important; padding-bottom: 10px !important; }
        ${__wdTagName} .modal-content [class*="py-3"] { padding-top: 8px !important; padding-bottom: 8px !important; }

        /* --- Staff & shifts tab --- */
        ${__wdTagName} .wd-staff-section { padding: 8px !important; }
        ${__wdTagName} .wd-staff-toolbar {
            flex-wrap: wrap !important;
            gap: 8px !important;
        }
        ${__wdTagName} .wd-staff-view-tabs button {
            padding: 4px 6px !important;
            font-size: 10.5px !important;
        }
        ${__wdTagName} #saMonthPicker { max-width: 128px !important; }
    }

    /* Toggle button only exists for mobile; hide it above the breakpoint. */
    ${__wdTagName} .wd-filters-toggle-button { display: none; }
`;

// ============================================================
// ===================  הגדרות טיילווינד (Tailwind)  ===================
// ============================================================
var __wdTailwindConfig = {
    theme: {
        extend: {
            fontFamily: {
                sans: ['Heebo', 'sans-serif'],
            },
            colors: {
                primary: '#4F46E5',
                'primary-hover': '#4338CA',
                tufting: '#FDF4FF',
                'tufting-text': '#A21CAF',
                ceramics: '#F0FDF4',
                'ceramics-text': '#15803D',
                candles: '#FFFBEB',
                'candles-text': '#B45309',
            }
        }
    }
};

function __wdApplyTailwindConfig() {
    if (window.tailwind) {
        window.tailwind.config = __wdTailwindConfig;
    }
}

// ============================================================
// ===========  הזרקת נכסים גלובליים (פונטים/CSS/סקריפטים)  ===========
// (רק פעם אחת לעמוד, גם אם יש כמה מופעים של הרכיב)
// ============================================================
function __wdInjectGlobalAssets() {
    if (!document.getElementById('wd-heebo-font')) {
        var fontLink = document.createElement('link');
        fontLink.id = 'wd-heebo-font';
        fontLink.rel = 'stylesheet';
        fontLink.href = 'https://fonts.googleapis.com/css2?family=Heebo:wght@300;400;500;600;700&display=swap';
        document.head.appendChild(fontLink);
    }

    if (!document.getElementById('wd-dashboard-style')) {
        var styleTag = document.createElement('style');
        styleTag.id = 'wd-dashboard-style';
        styleTag.textContent = __wdCustomCss;
        document.head.appendChild(styleTag);
    }

    if (!document.getElementById('wd-phosphor-icons')) {
        var iconScript = document.createElement('script');
        iconScript.id = 'wd-phosphor-icons';
        iconScript.src = 'https://unpkg.com/@phosphor-icons/web';
        document.head.appendChild(iconScript);
    }

    if (window.tailwind) {
        __wdApplyTailwindConfig();
    } else if (!document.getElementById('wd-tailwind-cdn')) {
        var twScript = document.createElement('script');
        twScript.id = 'wd-tailwind-cdn';
        twScript.src = 'https://cdn.tailwindcss.com';
        twScript.onload = __wdApplyTailwindConfig;
        document.head.appendChild(twScript);
    }
}

// ============================================================
// ===================  לוגיקת הדאשבורד המקורית  ===================
// (זהה במהותה לקובץ ה-HTML המקורי - כל הפונקציות/משתנים נשארים
//  ברמת ה-scope העליון. בסוף הקובץ הן מוצמדות במפורש ל-window
//  כדי לעבוד גם כאשר הקובץ נטען כ-ES module)
// ============================================================

        // --- LIVE DATA STATE ---
        // Populated by applyDashboardData() from the `dashboard-data` attribute
        // (see dashboardService.web.js getInitialDashboardData for the shape).

        let workshopTypes = {};
        let waTemplates = [];
        let mockWorkshops = [];
        let mockOrders = [];
        let ordersDebug = { queryReturned: 0, queryTotal: 0, queryLimitHit: false, unmatched: [] };
        let currentDashboardUser = null;
        let __wdDataLoaded = false;
        let __wdAccessDenied = false;
        let __wdLastDataJson = null;

        /**
         * Permissions arrive from the backend as a normalized boolean map built
         * from the Dashboard_Roles CMS boolean fields (with legacy JSON fallback).
         * Missing keys fall back to PERMISSION_DEFAULTS — mirrors dashboardService.web.js.
         */
        const PERMISSION_DEFAULTS = {
            viewDashboard: true,
            manageRoles: true,
            deleteSketchImage: true,
            editSketchStatus: true,
            editOrderNotes: true,
            sendWhatsApp: true,
            manageTemplates: true,
            rejectSketchStatus: true,
            manageOrdersSystem: false,
        };

        function hasDashboardPermission(key) {
            const perms = currentDashboardUser && currentDashboardUser.permissions;
            const value = perms && typeof perms === 'object' ? perms[key] : undefined;
            if (value === undefined || value === null) return PERMISSION_DEFAULTS[key] !== false;
            return !!value;
        }

        function eventTagBadgeHtml(tag) {
            if (!tag) return '';
            const text = tag.quoteNumber ? `${tag.label} · הצעה #${tag.quoteNumber}` : tag.label;
            return `<span class="bg-pink-100 text-pink-700 px-1.5 py-0.5 rounded text-[10px] font-bold border border-pink-200">${escapeHtml(text)}</span>`;
        }

        function orderSourceBadgeHtml(order) {
            if (!hasDashboardPermission('manageOrdersSystem')) return '';
            const label = order?.orderSourceLabel;
            if (!label) return '';
            return `<span class="text-[10px] text-gray-400 font-medium whitespace-nowrap">${escapeHtml(label)}</span>`;
        }

        /** Focused debug logs for staff-tab permission issues — filter console by "[staff-admin]". */
        window.__wdStaffDebug = function (label, payload) {
            // console.log(`[staff-admin] ${label}`, payload);
        };
        const __wdStaffDebug = window.__wdStaffDebug;

        // Default view shows only orders saved via the new flow (WorkshopOrders
        // CMS). Orders flagged `isLegacyOrder` (real Wix Bookings with no CMS
        // record) are hidden unless the user opts in via showAllOrdersToggle.
        let showAllOrders = false;

        // Currently active server-side date range filter (Date objects).
        // Defaults to "today → +30 days", matching the backend's own default
        // when no explicit range is supplied, and is re-sent with every
        // subsequent refresh so it "sticks" across toggles/mutations too.
        let __wdDateRangeStart = null;
        let __wdDateRangeEnd = null;
        // Callbacks queued to run the next time a refresh finishes (used to
        // clear the table's filter-loading overlay regardless of which code
        // path ultimately calls setDataRefreshLoading(false)).
        let __wdRefreshDoneCallbacks = [];

        // Cancelled orders (booking cancelled via Wix Bookings — see
        // events.js wixBookingsV2_onBookingCanceled) are hidden by default,
        // shown greyed-out with a "בוטל" badge when this toggle is on.
        let showCancelledOrders = false;

        // Past workshops (ended sessions) are hidden by default; toggling on
        // extends the server date-range start 30 days back (Israel calendar).
        // A workshop that is still today stays until 1h after its end time.
        let showPastWorkshops = false;
        const __wdIsraelTz = 'Asia/Jerusalem';
        const __wdPastDaysLookback = 30;
        const __wdSoonWindowMs = 2 * 60 * 60 * 1000;
        const __wdAfterEndGraceMs = 60 * 60 * 1000;

        let currentWorkshopId = null;
        let currentOrderId = null;
        let currentSketchId = null;
        let isAlertFilterActive = false;

        const __wdPageSize = 15;

        // --- Global order search ("חיפוש לפי שם / טלפון / מספר הזמנה") ------
        // Independent of the date-range filters above — searches every paid
        // order regardless of date. Matched workshops/orders that aren't
        // already loaded (outside the current date range) are merged directly
        // into mockWorkshops/mockOrders so every existing lookup
        // (mockWorkshops.find/mockOrders.find — side panel, pickup modal, etc.)
        // keeps working unmodified; __wdSearchWorkshopIds narrows the visible
        // table to just the matches while active, and __wdSearchMerged*Ids
        // tracks what to remove again once the search is cleared.
        let __wdSearchActive = false;
        let __wdSearchWorkshopIds = new Set();
        let __wdSearchMergedWorkshopIds = new Set();
        let __wdSearchMergedOrderIds = new Set();
        // Cached last successful search response — background auto-refreshes
        // (every __wdAutoRefreshMs) overwrite mockWorkshops/mockOrders wholesale,
        // so applyDashboardData re-merges this back in to keep an active search
        // visible across a refresh instead of silently emptying the table.
        let __wdLastSearchResult = null;
        let __wdSearchDebounceTimer = null;
        const __wdSearchDebounceMs = 350;
        const __wdSearchMinChars = 2;

        // --- "איסוף פריטים" tab — separate from the global search above. Raw
        // { workshops, orders } from getPickupQueue() is merged into
        // mockWorkshops/mockOrders (its own tracking sets, so it isn't touched
        // by exitOrderSearch) purely so the existing openPickupModal/
        // getWorkshopEndTimestamp logic keeps working unmodified; the tab's own
        // list is rendered directly from __wdPickupQueueData.
        let __wdPickupQueueData = null; // { workshops, orders } | null (not yet loaded) 
        let __wdPickupMergedWorkshopIds = new Set();
        let __wdPickupMergedOrderIds = new Set();
        let __wdPickupQueueIncludeCollected = false;
        let __wdPickupQueueSearchQuery = '';
        let __wdCurrentPage = 1;

        const __wdAutoRefreshMs = 5 * 60 * 1000;
        let __wdAutoRefreshTimerId = null;
        let __wdTimeStatusTimerId = null;
        let __wdLastDataRefreshAt = null;
        let __wdPreserveUiOnNextApply = false;
        let __wdIsDataRefreshing = false;
        let __wdRefreshSafetyTimerId = null;
        let __wdDownloadRequestSeq = 0;
        const __wdPendingSketchDownloads = new Map();
        
        // Variables for unapproved flow
        let unapprovedOrderId = null;
        let unapprovedSketchId = null;

        // --- CORE LOGIC ---

        function init() {
            initDateRangeFilter();
            applyFilters();
            renderTemplatesManager();
            renderLastDataRefreshLabel();
            startWorkshopTimeStatusTick();
            initInstructorsTooltipCloseOnOutsideClick();
        }

        // "צוות מדריכים" +N badge — click-to-toggle tooltip, one open at a time.
        let __wdOpenInstructorsTooltipId = null;

        function initInstructorsTooltipCloseOnOutsideClick() {
            document.addEventListener('click', () => {
                if (!__wdOpenInstructorsTooltipId) return;
                const el = document.getElementById(__wdOpenInstructorsTooltipId);
                if (el) el.classList.add('hidden');
                __wdOpenInstructorsTooltipId = null;
            });
        }

        function toggleInstructorsTooltip(event, tooltipId) {
            if (event) event.stopPropagation();
            const el = document.getElementById(tooltipId);
            if (!el) return;

            if (__wdOpenInstructorsTooltipId && __wdOpenInstructorsTooltipId !== tooltipId) {
                const prev = document.getElementById(__wdOpenInstructorsTooltipId);
                if (prev) prev.classList.add('hidden');
            }

            const willOpen = el.classList.contains('hidden');
            el.classList.toggle('hidden', !willOpen);
            __wdOpenInstructorsTooltipId = willOpen ? tooltipId : null;
        }

        // Host element reference, set in connectedCallback, used to dispatch
        // dashboard-action CustomEvents up to the Velo page code.
        let __wdHostElement = null;

        const SKETCH_FRAME_LABELS = { square: 'ריבוע', rectangleLandscape: 'מלבן-רוחב', rectanglePortrait: 'מלבן-אורך', circle: 'עיגול', custom: 'צורני', rectangle: 'מלבן' };
        const SKETCH_FRAME_EDIT_KEYS = ['square', 'rectangleLandscape', 'rectanglePortrait', 'circle', 'custom'];

        function dispatchDashboardAction(type, payload) {
            if (!__wdHostElement) return;
            // console.log(`[workshops-dashboard] Dispatching action "${type}":`, payload);
            __wdHostElement.dispatchEvent(new CustomEvent('dashboard-action', {
                detail: { type, payload },
                bubbles: true,
                composed: true,
            }));
        }

        /** Toggles the header user dropdown (logout menu) open/closed. */
        function toggleHeaderUserMenu(event) {
            if (event) event.stopPropagation();
            const menu = document.getElementById('headerUserMenu');
            if (!menu) return;
            menu.classList.toggle('hidden');
        }

        function __wdCloseHeaderUserMenuOnOutsideClick(event) {
            const menu = document.getElementById('headerUserMenu');
            const trigger = document.getElementById('headerUserMenuTrigger');
            if (!menu || menu.classList.contains('hidden')) return;
            if (menu.contains(event.target) || (trigger && trigger.contains(event.target))) return;
            menu.classList.add('hidden');
        }
        document.addEventListener('click', __wdCloseHeaderUserMenuOnOutsideClick);

        /** Logs the current user out — dispatched to Velo, which calls wix-members-frontend authentication.logout(). */
        function logoutFromDashboard() {
            const menu = document.getElementById('headerUserMenu');
            if (menu) menu.classList.add('hidden');
            dispatchDashboardAction('logout', {});
        }

        function formatLastDataRefreshLabel(date) {
            if (!date) return 'עודכן לאחרונה: —';
            const d = date instanceof Date ? date : new Date(date);
            if (Number.isNaN(d.getTime())) return 'עודכן לאחרונה: —';
            const pad = (n) => String(n).padStart(2, '0');
            return `עודכן לאחרונה: ${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
        }

        function renderLastDataRefreshLabel() {
            const el = document.getElementById('lastDataRefreshLabel');
            if (el) el.textContent = formatLastDataRefreshLabel(__wdLastDataRefreshAt);
        }

        function setDataRefreshLoading(isLoading) {
            __wdIsDataRefreshing = isLoading;
            const btn = document.getElementById('refreshDataBtn');
            const icon = document.getElementById('refreshDataIcon');
            const label = document.getElementById('lastDataRefreshLabel');
            if (btn) btn.disabled = isLoading;
            if (icon) icon.classList.toggle('wd-spin', isLoading);
            if (label && isLoading) label.textContent = 'מתעדכן...';
            if (label && !isLoading) renderLastDataRefreshLabel();

            // Notify anyone waiting for this refresh cycle to finish
            // (e.g. the table filter-loading overlay), regardless of which
            // code path ultimately flips isLoading back to false.
            if (!isLoading && __wdRefreshDoneCallbacks.length) {
                const callbacks = __wdRefreshDoneCallbacks.splice(0);
                callbacks.forEach((cb) => {
                    try { cb(); } catch (e) { console.error('[workshops-dashboard] refresh-done callback failed:', e); }
                });
            }
        }

        /**
         * Toggles the "מסנן נתונים..." overlay over the workshops table and
         * disables every filter control, so the user can't stack another
         * filter change on top of one that's still being fetched from the
         * server (date range / include-all-orders toggle).
         */
        function setFilterBusy(isBusy) {
            const overlay = __wdHostElement && __wdHostElement.querySelector('#tableFilterOverlay');
            if (overlay) overlay.style.display = isBusy ? 'flex' : 'none';

            ['searchInput', 'typeFilter', 'instructorFilter', 'dateRangeFromFilter', 'dateRangeToFilter',
                'missingSketchesFilter', 'showAllOrdersToggle', 'showCancelledOrdersFilter',
                'showPastWorkshopsFilter', 'clearFiltersBtn']
                .forEach((id) => {
                    const el = document.getElementById(id);
                    if (el) el.disabled = isBusy;
                });
        }

        /** Triggers a server refresh while showing the table's filter-loading overlay until it resolves. */
        function triggerFilterRefresh(options) {
            if (__wdIsDataRefreshing) return;
            setFilterBusy(true);
            __wdRefreshDoneCallbacks.push(() => setFilterBusy(false));
            refreshDashboard(options);
        }

        function pad2(n) { return String(n).padStart(2, '0'); }

        /** 'YYYY-MM-DD' for <input type="date">, in local time (not UTC). */
        function formatDateForInput(date) {
            return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
        }

        /** 'DD/MM/YYYY' for display. */
        function formatDateForDisplay(date) {
            return `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()}`;
        }

        function getMidnight(date) {
            const d = new Date(date);
            d.setHours(0, 0, 0, 0);
            return d;
        }

        /** Mirrors the backend's own default when no explicit range is supplied: today → +30 days. */
        function getDefaultDateRange() {
            const start = getMidnight(new Date());
            if (showPastWorkshops) {
                start.setDate(start.getDate() - __wdPastDaysLookback);
            }
            const end = getMidnight(new Date());
            end.setDate(end.getDate() + 30);
            return { start, end };
        }

        function isDefaultDateRange() {
            const def = getDefaultDateRange();
            return __wdDateRangeStart && __wdDateRangeEnd
                && __wdDateRangeStart.getTime() === def.start.getTime()
                && __wdDateRangeEnd.getTime() === def.end.getTime();
        }

        function getIsraelDateKey(date) {
            return new Intl.DateTimeFormat('en-CA', {
                timeZone: __wdIsraelTz,
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
            }).format(date);
        }

        function workshopDateToKey(dateStr) {
            if (!dateStr) return '';
            const parts = dateStr.split('/');
            if (parts.length !== 3) return '';
            const [dd, mm, yyyy] = parts;
            return `${yyyy}-${mm}-${dd}`;
        }

        const HEBREW_WEEKDAYS = ["א'", "ב'", "ג'", "ד'", "ה'", "ו'", 'שבת'];

        function hebrewWeekdayLabel(dateStr) {
            const key = workshopDateToKey(dateStr);
            if (!key) return '';
            const [y, m, d] = key.split('-').map(Number);
            const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
            if (Number.isNaN(day)) return '';
            return day === 6 ? 'שבת' : `יום ${HEBREW_WEEKDAYS[day]}`;
        }

        function getWorkshopEndTimestamp(workshop) {
            if (typeof workshop.endTimestamp === 'number') return workshop.endTimestamp;
            if (typeof workshop.startTimestamp !== 'number' || !workshop.time || !workshop.endTime) {
                return workshop.startTimestamp;
            }
            const parseHm = (value) => {
                const [h, m] = String(value).split(':').map(Number);
                return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
            };
            const startMinutes = parseHm(workshop.time);
            const endMinutes = parseHm(workshop.endTime);
            let durationMs = (endMinutes - startMinutes) * 60 * 1000;
            if (durationMs <= 0) durationMs += 24 * 60 * 60 * 1000;
            return workshop.startTimestamp + durationMs;
        }

        function workshopHasEnded(workshop) {
            if (!workshop) return false;
            const end = getWorkshopEndTimestamp(workshop);
            return typeof end === 'number' && Date.now() >= end;
        }

        function workshopHasStarted(workshop) {
            return !!workshop && typeof workshop.startTimestamp === 'number' && Date.now() >= workshop.startTimestamp;
        }

        const SKETCH_NEAR_END_MS = 30 * 60 * 1000;
        const SKETCH_STATUSES_HIDDEN_NEAR_END = ['פתוח לשינויים', 'בהכנה', 'מוכנה', 'לא מאושרת לביצוע'];

        function workshopNearEnd(workshop) {
            const end = getWorkshopEndTimestamp(workshop);
            return typeof end === 'number' && Date.now() >= end - SKETCH_NEAR_END_MS;
        }

        function hasUpcomingPickupAppointment(order) {
            const now = Date.now();
            return (order?.pickupAppointments || []).some((a) =>
                ['pending', 'sent', 'active'].includes(a.status) && a.end && new Date(a.end).getTime() > now
            );
        }

        function isTuftingOrder(order) {
            if (!order) return false;
            if (order.workshopType) return order.workshopType === 'tufting';
            return !isCandlesOrder(order);
        }

        function isPreparedSketchStatus(status) {
            return status === 'מוכנה' || status === 'מוכנה לאיסוף' || status === 'ממתינה לאיסוף' || status === 'נאסף ביום הסדנה';
        }

        function workshopHasKnownEnd(workshop) {
            return typeof workshop?.endTimestamp === 'number'
                || !!(workshop?.endTime && workshop?.time);
        }

        /** Default table: hide once an hour has passed since the workshop ended. */
        function isWorkshopStillOnTable(workshop) {
            if (!workshopHasKnownEnd(workshop)) return true;
            const end = getWorkshopEndTimestamp(workshop);
            if (typeof end !== 'number') return true;
            return Date.now() < end + __wdAfterEndGraceMs;
        }

        function shouldHidePassedWorkshops() {
            if (__wdSearchActive || showPastWorkshops) return false;
            if (!__wdDateRangeStart) return true;
            const rangeKey = getIsraelDateKey(__wdDateRangeStart);
            const todayKey = getIsraelDateKey(new Date());
            return !rangeKey || rangeKey >= todayKey;
        }

        function computeWorkshopTimeStatuses(workshops) {
            const now = Date.now();
            const todayKey = getIsraelDateKey(new Date());
            const statusMap = {};

            const todayWorkshops = workshops
                .filter((w) => workshopDateToKey(w.date) === todayKey && typeof w.startTimestamp === 'number')
                .slice()
                .sort((a, b) => a.startTimestamp - b.startTimestamp);

            const liveIds = new Set();
            const endedTodayIds = new Set();
            const upcomingToday = [];

            for (const w of todayWorkshops) {
                const end = getWorkshopEndTimestamp(w);
                if (now >= w.startTimestamp && now < end) liveIds.add(w.id);
                else if (now >= end) endedTodayIds.add(w.id);
                else upcomingToday.push(w);
            }

            const soonIds = new Set();
            if (upcomingToday.length > 0) {
                soonIds.add(upcomingToday[0].id);
                for (const w of upcomingToday) {
                    if (w.startTimestamp - now <= __wdSoonWindowMs) soonIds.add(w.id);
                }
            }

            for (const w of workshops) {
                if (typeof w.startTimestamp !== 'number') continue;
                const dateKey = workshopDateToKey(w.date);
                const end = getWorkshopEndTimestamp(w);
                const isToday = dateKey === todayKey;
                const isPastDay = dateKey && dateKey < todayKey;

                if (liveIds.has(w.id)) {
                    statusMap[w.id] = 'live';
                } else if (isToday && soonIds.has(w.id)) {
                    statusMap[w.id] = 'soon';
                } else if (isToday && endedTodayIds.has(w.id)) {
                    statusMap[w.id] = 'ended';
                } else if (showPastWorkshops && isPastDay && now >= end) {
                    statusMap[w.id] = 'ended';
                }
            }
            return statusMap;
        }

        function buildWorkshopTimeStatusBadge(status) {
            if (!status) return '';
            const labels = {
                live: 'מתרחש עכשיו',
                soon: 'בקרוב',
                ended: 'הסתיים',
            };
            const label = labels[status];
            if (!label) return '';
            const pulseClass = status === 'live' ? ' wd-ws-status-dot-pulse' : '';
            return `<span class="wd-ws-status-badge wd-ws-status-${status}"><span class="wd-ws-status-dot${pulseClass}"></span>${label}</span>`;
        }

        function startWorkshopTimeStatusTick() {
            if (__wdTimeStatusTimerId != null) clearInterval(__wdTimeStatusTimerId);
            __wdTimeStatusTimerId = setInterval(() => {
                if (__wdDataLoaded) applyFilters();
            }, 60000);
        }

        function renderDateRangeLabel() {
            const label = document.getElementById('dateRangeLabel');
            if (!label || !__wdDateRangeStart || !__wdDateRangeEnd) return;
            label.textContent = `${formatDateForDisplay(__wdDateRangeStart)} - ${formatDateForDisplay(__wdDateRangeEnd)}`;
        }

        /** Called once on init — sets the default range into state, inputs and label. */
        function initDateRangeFilter() {
            const def = getDefaultDateRange();
            __wdDateRangeStart = def.start;
            __wdDateRangeEnd = def.end;
            const fromInput = document.getElementById('dateRangeFromFilter');
            const toInput = document.getElementById('dateRangeToFilter');
            if (fromInput) fromInput.value = formatDateForInput(def.start);
            if (toInput) toInput.value = formatDateForInput(def.end);
            renderDateRangeLabel();
        }

        /** Wired to both date-range inputs' onchange — validates then triggers a server-side refresh. */
        function onDateRangeFilterChange() {
            const fromInput = document.getElementById('dateRangeFromFilter');
            const toInput = document.getElementById('dateRangeToFilter');
            if (!fromInput || !toInput || !fromInput.value || !toInput.value) return;

            const start = getMidnight(new Date(fromInput.value));
            const end = getMidnight(new Date(toInput.value));
            if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return;

            if (start.getTime() > end.getTime()) {
                alert('תאריך ההתחלה חייב להיות לפני תאריך הסיום');
                fromInput.value = formatDateForInput(__wdDateRangeStart);
                toInput.value = formatDateForInput(__wdDateRangeEnd);
                return;
            }

            __wdDateRangeStart = start;
            __wdDateRangeEnd = end;
            renderDateRangeLabel();
            __wdCurrentPage = 1;
            triggerFilterRefresh();
        }

        function clearRefreshSafetyTimer() {
            if (__wdRefreshSafetyTimerId != null) {
                clearTimeout(__wdRefreshSafetyTimerId);
                __wdRefreshSafetyTimerId = null;
            }
        }

        function startAutoDataRefresh() {
            stopAutoDataRefresh();
            __wdAutoRefreshTimerId = setInterval(() => {
                refreshDashboard({ silent: true });
            }, __wdAutoRefreshMs);
        }

        function stopAutoDataRefresh() {
            if (__wdAutoRefreshTimerId != null) {
                clearInterval(__wdAutoRefreshTimerId);
                __wdAutoRefreshTimerId = null;
            }
        }

        function refreshDashboard(options) {
            if (__wdAccessDenied) return;
            const silent = options && options.silent === true;
            if (__wdIsDataRefreshing) return;

            __wdPreserveUiOnNextApply = true;
            setDataRefreshLoading(true);
            clearRefreshSafetyTimer();
            __wdRefreshSafetyTimerId = setTimeout(() => {
                __wdRefreshSafetyTimerId = null;
                if (__wdIsDataRefreshing) setDataRefreshLoading(false);
            }, 60000);

            dispatchDashboardAction('refresh', {
                includeAllOrders: showAllOrders,
                dateRangeStart: __wdDateRangeStart ? __wdDateRangeStart.toISOString() : null,
                dateRangeEnd: __wdDateRangeEnd ? __wdDateRangeEnd.toISOString() : null,
                silent,
            });
        }

        /**
         * Orders eligible for display. The backend itself only returns legacy
         * (non-CMS) orders when `includeAllOrders` was requested, so this is
         * mostly a safety net — it filters them out client-side too, in case
         * showAllOrders is toggled off again before a fresh refresh completes.
         */
        function getVisibleOrders() {
            return showAllOrders ? mockOrders : mockOrders.filter(o => !o.isLegacyOrder);
        }

        /**
         * Wired to showAllOrdersToggle onchange. Both directions require a backend
         * refresh so the workshops table is rebuilt from the correct dataset
         * (CMS-only vs CMS + legacy Wix Bookings).
         */
        function onShowAllOrdersChange() {
            const checkbox = document.getElementById('showAllOrdersToggle');
            showAllOrders = checkbox.checked;
            triggerFilterRefresh();
        }

        /** Extends/shrinks the server date-range start when showing past workshops. */
        function onShowPastWorkshopsChange() {
            const checkbox = document.getElementById('showPastWorkshopsFilter');
            showPastWorkshops = checkbox.checked;

            const def = getDefaultDateRange();
            __wdDateRangeStart = def.start;
            __wdDateRangeEnd = def.end;
            const fromInput = document.getElementById('dateRangeFromFilter');
            const toInput = document.getElementById('dateRangeToFilter');
            if (fromInput) fromInput.value = formatDateForInput(def.start);
            if (toInput) toInput.value = formatDateForInput(def.end);
            renderDateRangeLabel();
            __wdCurrentPage = 1;
            triggerFilterRefresh();
        }

        /**
         * Called by the custom element when the `dashboard-data` attribute changes
         * (i.e. whenever the page code pushes fresh data after load or after a
         * mutation). Replaces local state and re-renders.
         */
        function applyDashboardData(data, options) {
            if (!data) return;
            const isLightRefresh = !!(options && options.isLightRefresh);

            if (data.error === 'ACCESS_DENIED') {
                console.warn('[workshops-dashboard] ACCESS_DENIED — showing access denied screen.');
                __wdAccessDenied = true;
                stopAutoDataRefresh();
                __wdShowAccessDenied();
                clearRefreshSafetyTimer();
                setDataRefreshLoading(false);
                return;
            }

            const showAllOrdersCheckbox = document.getElementById('showAllOrdersToggle');
            if (showAllOrdersCheckbox) {
                showAllOrdersCheckbox.disabled = false;
                if (typeof data.includeAllOrders === 'boolean') {
                    showAllOrders = data.includeAllOrders;
                    showAllOrdersCheckbox.checked = showAllOrders;
                }
            }

            if (!isLightRefresh) {
                // console.log('[workshops-dashboard] Received dashboard data:', {
//                     workshopTypesCount: Object.keys(data.workshopTypes || {}).length,
//                     workshopsCount: (data.workshops || []).length,
//                     ordersCount: (data.orders || []).length,
//                     templatesCount: (data.templates || []).length,
//                     alertsSummary: data.alertsSummary,
//                     currentUser: data.currentUser,
//                 });
                console.warn('👥 [workshops-dashboard] All customer orders:', data.orders || []);
            }

            if (data.workshopTypes) workshopTypes = data.workshopTypes;
            if (data.workshops) mockWorkshops = data.workshops;
            if (data.orders) mockOrders = data.orders;
            reapplyActiveSearchAfterDataReload();
            reapplyPickupQueueAfterDataReload();
            if (data.ordersDebug) ordersDebug = data.ordersDebug;
            if (data.templates) waTemplates = data.templates;
            if (data.currentUser) currentDashboardUser = data.currentUser;
            if (!isLightRefresh) {
                if (data.currentUser) {
                    const p = data.currentUser.permissions || {};
                    __wdStaffDebug('currentUser loaded', {
                        name: data.currentUser.name,
                        role: data.currentUser.role,
                        viewDashboard: p.viewDashboard,
                        manageEmployees: p.manageEmployees,
                        manageScheduling: p.manageScheduling,
                        viewTeamSchedule: p.viewTeamSchedule,
                    });
                } else {
                    __wdStaffDebug('currentUser missing', {
                        hint: 'Dashboard_Roles row not matched — check userEmail/userId + connectedStaff',
                    });
                }
            }
            __wdDataLoaded = true;
            requestTodayPickups();
            if (__wdAutoRefreshTimerId == null) startAutoDataRefresh();
            const preserveUi = __wdPreserveUiOnNextApply;
            __wdPreserveUiOnNextApply = false;
            if (!preserveUi) {
                __wdCurrentPage = 1;
            }

            // Guard against attributeChangedCallback firing before connectedCallback
            // has injected the template into the DOM (order isn't spec-guaranteed).
            if (!document.getElementById('searchInput')) return;

            if (isLightRefresh || preserveUi) {
                applyFilters();
            } else {
                renderCurrentUser();
                populateFilterOptions();
                applyFilters();
                renderTemplatesManager();
            }
            renderOrdersDebugBanner();
            renderRescheduleRequestsBanner();
            __wdHideLoadingOverlay();

            // Refreshing data (e.g. after toggling "show all orders") should also
            // update the side panel if it's currently open on a workshop.
            if (currentWorkshopId && !document.getElementById('sidePanel').classList.contains('-translate-x-full')) {
                const expandedOrderIds = (isLightRefresh || preserveUi) ? getExpandedOrderIdsInSidePanel() : [];
                const w = mockWorkshops.find(x => x.id === currentWorkshopId);
                if (w) {
                    const displayCapacity = showAllOrders ? w.currentCapacity : (typeof w.cmsCapacity === 'number' ? w.cmsCapacity : w.currentCapacity);
                    document.getElementById('spCapacity').innerText = `${displayCapacity}/${w.maxCapacity} משתתפים`;
                    renderOrdersTable(w.id, workshopTypeOf(w).requiresSketch);
                    restoreExpandedOrderIds(expandedOrderIds);
                } else {
                    closeSidePanel();
                    currentWorkshopId = null;
                }
            }

            __wdLastDataRefreshAt = new Date();
            renderLastDataRefreshLabel();
            clearRefreshSafetyTimer();
            setDataRefreshLoading(false);
        }

        function getExpandedOrderIdsInSidePanel() {
            const ids = [];
            document.querySelectorAll('[id^="detail-"]').forEach((el) => {
                if (!el.classList.contains('hidden')) {
                    ids.push(el.id.replace('detail-', ''));
                }
            });
            return ids;
        }

        function restoreExpandedOrderIds(orderIds) {
            for (const orderId of orderIds) {
                const row = document.getElementById(`detail-${orderId}`);
                const icon = document.getElementById(`icon-${orderId}`);
                if (row) row.classList.remove('hidden');
                if (icon) icon.classList.add('-rotate-90');
            }
        }

        /** Rebuilds the type/instructor filter dropdowns from the live dataset, preserving the current selection when still valid. */
        function populateFilterOptions() {
            const typeSelect = document.getElementById('typeFilter');
            const instructorSelect = document.getElementById('instructorFilter');
            if (!typeSelect || !instructorSelect) return;

            const prevType = typeSelect.value;
            const prevInstructor = instructorSelect.value;

            const typeOptions = Object.values(workshopTypes)
                .filter(t => !t.filterAs)
                .map(t => `<option value="${t.id}">${t.title}</option>`)
                .join('');
            typeSelect.innerHTML = `<option value="">כל הסוגים</option>${typeOptions}`;

            const instructorNames = Array.from(new Set(
                mockWorkshops.flatMap(w => w.instructors || [])
            )).sort((a, b) => a.localeCompare(b, 'he'));
            const instructorOptions = instructorNames.map(name => `<option value="${name}">${name}</option>`).join('');
            instructorSelect.innerHTML = `<option value="">כל המדריכים</option>${instructorOptions}`;

            if (Array.from(typeSelect.options).some(o => o.value === prevType)) typeSelect.value = prevType;
            if (Array.from(instructorSelect.options).some(o => o.value === prevInstructor)) instructorSelect.value = prevInstructor;
        }

        /** Renders the logged-in dashboard user's name/role in the header, from Dashboard_Roles. */
        function renderCurrentUser() {
            const nameEl = document.getElementById('headerUserName');
            const roleEl = document.getElementById('headerUserRole');
            const initialsEl = document.getElementById('headerUserInitials');
            if (!nameEl || !roleEl || !initialsEl) return;

            const user = currentDashboardUser;
            const name = (user && user.name) ? user.name : 'משתמש/ת';
            const role = (user && user.role) ? user.role : '';

            nameEl.innerText = name;
            roleEl.innerText = role;
            initialsEl.innerText = name.trim().split(/\s+/).map(part => part[0]).slice(0, 2).join('').toUpperCase() || '?';

            applyPermissionGatingToStaticUi();
        }

        /** Shows/hides static (non-per-row) UI controls per the current user's permissions. */
        function applyPermissionGatingToStaticUi() {
            const templatesBtn = document.getElementById('templatesManagerBtn');
            if (templatesBtn) templatesBtn.classList.toggle('hidden', !hasDashboardPermission('manageTemplates'));

            const staffTabBtn = document.getElementById('wdTabStaffBtn');
            if (!staffTabBtn) {
                __wdStaffDebug('wdTabStaffBtn missing — CE file may not be updated on Wix', null);
                return;
            }
            const canSeeStaffTab = hasDashboardPermission('manageEmployees');
            staffTabBtn.classList.toggle('hidden', !canSeeStaffTab);
            __wdStaffDebug('staff tab visibility', {
                visible: canSeeStaffTab,
                manageEmployees: currentDashboardUser?.permissions?.manageEmployees,
                hint: canSeeStaffTab ? 'ok' : 'set manageEmployees=true on your Dashboard_Roles row',
            });
        }


        function __wdHideLoadingOverlay() {
            if (!__wdHostElement) return;
            const overlay = __wdHostElement.querySelector('#wdLoadingOverlay');
            if (overlay && !overlay.classList.contains('wd-hiding')) {
                overlay.classList.add('wd-hiding');
                overlay.style.opacity = '0';
                setTimeout(function () {
                    if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
                }, 400);
            }
        }

        function __wdShowAccessDenied() {
            if (!__wdHostElement) return;
            __wdHideLoadingOverlay();
            if (__wdHostElement.querySelector('#wdAccessDeniedOverlay')) return;
            __wdHostElement.insertAdjacentHTML('afterbegin', __wdAccessDeniedHtml);
        }

        /**
         * workshops.colorTag is a HEX color field (e.g. "#4F46E5"). Badges use a
         * tinted background (low-opacity version of the hex) with the solid hex
         * as the text color, replacing the old Tailwind bg-color / text-color pairs.
         */
        function colorHexToBadgeStyle(hex) {
            const safeHex = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(hex || '') ? hex : '#6B7280';
            let r, g, b;
            if (safeHex.length === 4) {
                r = parseInt(safeHex[1] + safeHex[1], 16);
                g = parseInt(safeHex[2] + safeHex[2], 16);
                b = parseInt(safeHex[3] + safeHex[3], 16);
            } else {
                r = parseInt(safeHex.slice(1, 3), 16);
                g = parseInt(safeHex.slice(3, 5), 16);
                b = parseInt(safeHex.slice(5, 7), 16);
            }
            return `background-color: rgba(${r}, ${g}, ${b}, 0.14); color: ${safeHex};`;
        }

        function buildSketchAlertBadge(kind, isUrgent, isCups) {
            if (kind === 'missing') {
                const label = isCups ? 'כוסות חסרות!' : 'סקיצות חסרות!';
                return `<div class="inline-flex items-center gap-1.5 bg-red-50 text-red-600 px-2 py-0.5 rounded text-xs font-bold border ${isUrgent ? 'border-red-400' : 'border-red-100'}">
                    <span class="relative flex h-2 w-2">
                        <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                        <span class="relative inline-flex rounded-full h-2 w-2 bg-red-500"></span>
                    </span>
                    ${label}
                </div>`;
            }
            return `<div class="inline-flex items-center gap-1.5 bg-amber-50 text-amber-700 px-2 py-0.5 rounded text-xs font-bold border ${isUrgent ? 'border-amber-400' : 'border-amber-200'}">
                <span class="relative flex h-2 w-2">
                    <span class="relative inline-flex rounded-full h-2 w-2 bg-amber-400"></span>
                </span>
                סקיצות לא מוכנות
            </div>`;
        }

        /**
         * Re-derives workshop alert flags client-side (CMS-only vs CMS+legacy).
         * `hasAlert` = missing selections; `hasNotReadyAlert` = not all מוכנה.
         */
        function checkAlerts() {
            let alertCount = 0;
            mockWorkshops.forEach(w => {
                const typeInfo = workshopTypes[w.type];
                w.hasAlert = false;
                w.hasNotReadyAlert = false;
                w.isUrgent = false;
                w.isCupsWorkshop = isCandlesWorkshop(w.id);
                const tracksSketches = !w.isCupsWorkshop && !!typeInfo?.requiresSketch;
                if (!tracksSketches && !w.isCupsWorkshop) return;

                const hoursToStart = (typeof w.startTimestamp === 'number')
                    ? (w.startTimestamp - Date.now()) / (60 * 60 * 1000)
                    : null;
                if (hoursToStart === null || hoursToStart < 0 || hoursToStart > 6 * 24) return;

                const { selected, ready, total } = calcWorkshopSketchProgress(w.id);
                if (total > 0 && selected < total) w.hasAlert = true;
                // "לא מוכנות" applies to sketches only — cups have no readiness state.
                if (tracksSketches && total > 0 && ready < total) w.hasNotReadyAlert = true;
                if (w.hasAlert || w.hasNotReadyAlert) {
                    w.isUrgent = hoursToStart <= 48;
                    alertCount++;
                }
            });

            const alertsContainer = document.getElementById('alertsContainer');
            if (alertCount > 0) {
                document.getElementById('alertText').innerText = `שימו לב! ישנן ${alertCount} סדנאות ב-6 הימים הקרובים עם סקיצות/כוסות חסרות או לא מוכנות.`;
                alertsContainer.classList.remove('hidden');
            } else {
                alertsContainer.classList.add('hidden');
            }
        }

        /**
         * "בקשות שינוי מועד" — orders where the customer confirmed a reschedule
         * request in WhatsApp (see rescheduleService.web.js) and it's now
         * waiting for a manager (manageScheduling) to review it: apply the
         * change manually in Wix Bookings / issue a credit, then approve or
         * reject here. Rejecting restores the customer's free reschedule
         * (see rescheduleDecision.js).
         */
        function renderRescheduleRequestsBanner() {
            const banner = document.getElementById('rescheduleRequestsBanner');
            if (!banner) return;

            if (!hasDashboardPermission('manageScheduling')) {
                banner.classList.add('hidden');
                banner.innerHTML = '';
                return;
            }

            const pending = mockOrders.filter(o => o.pendingRescheduleStatus === 'pending_staff_review');
            if (!pending.length) {
                banner.classList.add('hidden');
                banner.innerHTML = '';
                return;
            }

            const rows = pending.map(order => `
                <div class="flex items-center justify-between gap-3 py-2 px-1 border-b border-amber-100 last:border-b-0 flex-wrap">
                    <div class="text-sm text-amber-900">
                        <strong>${order.organizerName || 'ללא שם'}</strong>
                        <span class="text-amber-700"> · ${order.organizerPhone || ''}</span>
                        <span class="text-amber-700"> · מועד נוכחי: ${formatShortDate(order.workshopStart) || '—'}</span>
                        <span class="text-amber-700"> · מבקש/ת מועד חדש: ${formatShortDate(order.pendingRescheduleDate) || '—'}</span>
                    </div>
                    <div class="flex gap-2 shrink-0">
                        <button onclick="openRescheduleApproveModal('${order.id}', event)" class="text-[11px] font-bold px-3 py-1.5 rounded bg-emerald-500 hover:bg-emerald-600 text-white transition-colors">אישור</button>
                        <button onclick="openRescheduleRejectModal('${order.id}', event)" class="text-[11px] font-bold px-3 py-1.5 rounded bg-white border border-red-300 text-red-700 hover:bg-red-50 transition-colors">דחייה</button>
                    </div>
                </div>`).join('');

            banner.innerHTML = `
                <div class="bg-amber-50 border border-amber-200 rounded-lg p-3 shadow-sm">
                    <div class="flex items-center gap-2 text-amber-800 mb-1">
                        <i class="ph-fill ph-calendar-x text-lg"></i>
                        <p class="text-sm font-bold">🔴 בקשות שינוי מועד ממתינות לאישור (${pending.length}) — יש לעדכן ידנית ב-Wix Bookings (ולבצע זיכוי במידת הצורך) ולאחר מכן לאשר או לדחות</p>
                    </div>
                    ${rows}
                </div>`;
            banner.classList.remove('hidden');
        }

        let __rescheduleTargetOrderId = null;

        function openRescheduleApproveModal(orderId, event) {
            event?.stopPropagation();
            if (!hasDashboardPermission('manageScheduling')) return;
            __rescheduleTargetOrderId = orderId;
            const order = mockOrders.find(o => o.id === orderId);
            const box = document.getElementById('rescheduleApproveConfirmBox');
            if (box) box.checked = false;
            const summary = document.getElementById('rescheduleApproveSummary');
            if (summary && order) {
                summary.textContent = `${order.organizerName || 'ללא שם'} — ${formatShortDate(order.workshopStart) || '—'} ← ${formatShortDate(order.pendingRescheduleDate) || '—'}`;
            }
            updateRescheduleApproveBtn();
            openModal('rescheduleApproveModal');
        }

        function updateRescheduleApproveBtn() {
            const box = document.getElementById('rescheduleApproveConfirmBox');
            const btn = document.getElementById('rescheduleApproveConfirmBtn');
            if (btn) btn.disabled = !(box && box.checked);
        }

        function confirmRescheduleApprove() {
            const box = document.getElementById('rescheduleApproveConfirmBox');
            if (!box || !box.checked || !__rescheduleTargetOrderId) return;
            const orderId = __rescheduleTargetOrderId;
            __rescheduleTargetOrderId = null;
            closeModal('rescheduleApproveModal');
            addLog(orderId, 'בקשת שינוי מועד אושרה על ידי הצוות — הלקוח קיבל הודעה.');
            dispatchDashboardAction('approveRescheduleRequest', { orderId, manualActionConfirmed: true });
        }

        function openRescheduleRejectModal(orderId, event) {
            event?.stopPropagation();
            if (!hasDashboardPermission('manageScheduling')) return;
            __rescheduleTargetOrderId = orderId;
            const reasonEl = document.getElementById('rescheduleRejectReason');
            if (reasonEl) reasonEl.value = '';
            openModal('rescheduleRejectModal');
        }

        function confirmRescheduleReject() {
            if (!__rescheduleTargetOrderId) return;
            const orderId = __rescheduleTargetOrderId;
            __rescheduleTargetOrderId = null;
            const reasonEl = document.getElementById('rescheduleRejectReason');
            const reason = reasonEl ? reasonEl.value.trim() : '';
            closeModal('rescheduleRejectModal');
            addLog(orderId, `בקשת שינוי מועד נדחתה על ידי הצוות${reason ? ` — ${reason}` : ''} — השימוש החינמי שוחזר.`);
            dispatchDashboardAction('rejectRescheduleRequest', { orderId, reason });
        }

        // --- FILTERS & MAIN TABLE RENDERING ---

        function toggleAlertFilter() {
            __wdCurrentPage = 1;
            isAlertFilterActive = !isAlertFilterActive;
            const btn = document.getElementById('alertFilterBtn');
            if(isAlertFilterActive) {
                btn.innerText = "בטל סינון";
                btn.classList.replace('bg-red-100', 'bg-red-600');
                btn.classList.replace('text-red-700', 'text-white');
            } else {
                btn.innerText = "סנן תצוגה";
                btn.classList.replace('bg-red-600', 'bg-red-100');
                btn.classList.replace('text-white', 'text-red-700');
            }
            applyFilters();
        }

        /** Wired to filter control onchange/onkeyup — a real filter change always jumps back to page 1. */
        function onFilterInputChange() {
            __wdCurrentPage = 1;
            applyFilters();
        }

        /** Toggles the small spinner on the search field's icon while a search request is in flight. */
        function setSearchBusy(isBusy) {
            const icon = document.getElementById('searchInputIcon');
            if (!icon) return;
            icon.classList.toggle('wd-spin', isBusy);
            icon.classList.toggle('ph-magnifying-glass', !isBusy);
            icon.classList.toggle('ph-circle-notch', isBusy);
        }

        /** Merges a {workshops, orders} result into mockWorkshops/mockOrders (skipping ids already present), tracking additions into the given sets. */
        function mergeDashboardResultIntoMockData(result, trackedWorkshopIds, trackedOrderIds) {
            const existingWorkshopIds = new Set(mockWorkshops.map(w => w.id));
            const existingOrderIds = new Set(mockOrders.map(o => o.id));
            const newWorkshops = (result.workshops || []).filter(w => !existingWorkshopIds.has(w.id));
            const newOrders = (result.orders || []).filter(o => !existingOrderIds.has(o.id));

            if (newWorkshops.length) {
                mockWorkshops = mockWorkshops.concat(newWorkshops);
                newWorkshops.forEach(w => trackedWorkshopIds.add(w.id));
            }
            if (newOrders.length) {
                mockOrders = mockOrders.concat(newOrders);
                newOrders.forEach(o => trackedOrderIds.add(o.id));
            }
        }

        /** Re-applies the last search result after a background refresh replaces mockWorkshops/mockOrders wholesale — keeps an active search visible. */
        function reapplyActiveSearchAfterDataReload() {
            if (!__wdSearchActive || !__wdLastSearchResult) return;
            __wdSearchMergedWorkshopIds = new Set();
            __wdSearchMergedOrderIds = new Set();
            mergeDashboardResultIntoMockData(__wdLastSearchResult, __wdSearchMergedWorkshopIds, __wdSearchMergedOrderIds);
            __wdSearchWorkshopIds = new Set((__wdLastSearchResult.workshops || []).map(w => w.id));
        }

        /** Re-merges the pickup queue after a background refresh replaces mockWorkshops/mockOrders wholesale. */
        function reapplyPickupQueueAfterDataReload() {
            if (!__wdPickupQueueData) return;
            __wdPickupMergedWorkshopIds = new Set();
            __wdPickupMergedOrderIds = new Set();
            mergeDashboardResultIntoMockData(__wdPickupQueueData, __wdPickupMergedWorkshopIds, __wdPickupMergedOrderIds);
        }

        /** Removes whatever searchDashboardOrders() merged into mockWorkshops/mockOrders and clears the active-search state. */
        function exitOrderSearch() {
            if (__wdSearchMergedWorkshopIds.size) {
                mockWorkshops = mockWorkshops.filter(w => !__wdSearchMergedWorkshopIds.has(w.id));
                __wdSearchMergedWorkshopIds = new Set();
            }
            if (__wdSearchMergedOrderIds.size) {
                mockOrders = mockOrders.filter(o => !__wdSearchMergedOrderIds.has(o.id));
                __wdSearchMergedOrderIds = new Set();
            }
            __wdSearchActive = false;
            __wdSearchWorkshopIds = new Set();
            __wdLastSearchResult = null;
            setSearchBusy(false);
        }

        /**
         * Wired to searchInput's onkeyup — debounces, then (for 2+ chars)
         * dispatches a global, date-range-independent order search by name /
         * phone / order number to the backend (searchDashboardOrders). Clearing
         * the box (or typing <2 chars) restores the normal date-range view.
         */
        function onSearchInputChange() {
            const input = document.getElementById('searchInput');
            const query = ((input && input.value) || '').trim();

            if (__wdSearchDebounceTimer) {
                clearTimeout(__wdSearchDebounceTimer);
                __wdSearchDebounceTimer = null;
            }

            if (query.length < __wdSearchMinChars || isOnlyBlockedPhonePrefix(query)) {
                setSearchBusy(false);
                if (__wdSearchActive) {
                    exitOrderSearch();
                    __wdCurrentPage = 1;
                    applyFilters();
                }
                return;
            }

            setSearchBusy(true);
            __wdSearchDebounceTimer = setTimeout(() => {
                __wdSearchDebounceTimer = null;
                dispatchDashboardAction('searchOrders', { query });
            }, __wdSearchDebounceMs);
        }

        /** Called by the Velo page (order-search-results attribute) with the raw searchDashboardOrders() result. */
        window.__wdHandleOrderSearchResults = function (data) {
            const input = document.getElementById('searchInput');
            const currentQuery = ((input && input.value) || '').trim();
            // Stale-response guard: the box may have changed (or been cleared)
            // while this request was in flight.
            if (currentQuery.length < __wdSearchMinChars || isOnlyBlockedPhonePrefix(currentQuery)) return;
            if (!data || data.query !== currentQuery) return;

            setSearchBusy(false);

            if (data.error) {
                console.error('[workshops-dashboard] searchDashboardOrders failed:', data.error);
                alert('חיפוש ההזמנות נכשל, נסו שוב.');
                return;
            }

            __wdLastSearchResult = { workshops: data.workshops || [], orders: data.orders || [] };
            mergeDashboardResultIntoMockData(__wdLastSearchResult, __wdSearchMergedWorkshopIds, __wdSearchMergedOrderIds);
            __wdSearchWorkshopIds = new Set((__wdLastSearchResult.workshops || []).map(w => w.id));

            __wdSearchActive = true;
            __wdCurrentPage = 1;
            applyFilters();
        };

        /**
         * Authoritative per-order sketch counts.
         * `rugCount` = how many rugs the group ordered; `sketches.length` may be
         * lower when not every slot has a selection yet — always use max().
         */
        function getOrderSketchTotals(order) {
            const sketches = order.sketches || [];
            const total = Math.max(sketches.length, order.rugCount || 0);
            const ready = sketches.filter(s => isPreparedSketchStatus(s.status)).length;
            const selected = sketches.filter(s => !!s.img).length;
            return {
                total,
                ready,
                selected,
                missing: Math.max(0, total - selected),
                hasMissing: total > 0 && selected < total,
                hasNotReady: total > 0 && ready < total,
            };
        }

        function workshopTypeOf(workshop) {
            return workshopTypes[workshop?.type] || { title: 'סדנה', colorHex: '#6B7280', requiresSketch: false };
        }

        function isCandlesOrder(order) {
            return order?.workshopType === 'candles';
        }

        /** True when the workshop's orders are candles ("סדנת נרות") orders — cups tracking, no sketches. */
        function isCandlesWorkshop(workshopId) {
            const orders = getVisibleOrders().filter(o => o.workshopId === workshopId && !o.isLegacyOrder);
            return orders.length > 0 && orders.every(isCandlesOrder);
        }

        function getOrderCupTotals(order) {
            const selected = (order.selectedProducts || []).reduce(
                (sum, cup) => sum + (Number(cup.quantity) || 1),
                0,
            );
            const total = order.rugCount || 0;
            return {
                total,
                ready: selected,
                selected,
                missing: Math.max(0, total - selected),
                hasMissing: total > 0 && selected < total,
                hasNotReady: false,
            };
        }

        function expandCupSelections(order) {
            const items = [];
            for (const cup of (order.selectedProducts || [])) {
                const qty = Math.max(1, Number(cup.quantity) || 1);
                for (let i = 0; i < qty; i++) {
                    items.push({
                        img: cup.image || null,
                        productId: cup.productId,
                        difficulty: cup.difficulty || '',
                        index: items.length,
                    });
                }
            }
            return items;
        }

        // --- Pickup ("מוכן לאיסוף" / "פריט נאסף") ------------------------------
        // Item-level pickup state lives on order.pickupItems (see
        // pickupService.web.js): [{ key, label, state: 'ready'|'collected', ... }].
        // The catalog (key + label per physical item) is computed here from the
        // same sketches/selectedProducts data already used to render the order —
        // the backend only persists whatever items the UI sends it.
        function getPickupItemCatalog(order) {
            if (order.workshopType === 'ceramics') {
                // Keys/labels must match backend/ceramicPhotos/ceramicPhotoSession.js listOrderPieces.
                const photoByKey = {};
                (order.ceramicPhotos || []).forEach((p) => { photoByKey[p.key] = p; });
                let cups = expandCupSelections(order);
                if (!cups.length) {
                    cups = Array.from({ length: order.rugCount || 0 }, () => ({ img: null, productId: null }));
                }
                const seenByProduct = {};
                const base = cups.map((cup) => {
                    const productKey = cup.productId || 'unknown';
                    const n = (seenByProduct[productKey] = (seenByProduct[productKey] || 0) + 1);
                    return { key: `cup:${productKey}:${n}`, img: cup.img || null };
                });
                const extras = (order.ceramicPhotos || []).filter((p) => p.extra).map((p) => ({ key: p.key, img: null }));
                return [...base, ...extras].map((item, idx) => ({
                    key: item.key,
                    label: `כלי קרמיקה ${idx + 1}`,
                    img: photoByKey[item.key]?.img || item.img || null,
                }));
            }
            if (order.workshopType === 'tufting' || (!order.workshopType && !isCandlesOrder(order))) {
                const sketches = sortSketchesByRugIndex(order.sketches || []);
                return sketches.map((s, idx) => ({
                    key: `sketch:${s.id}`,
                    label: `שטיח ${idx + 1}`,
                    img: s.img || null,
                    sketchStatus: s.status || null,
                }));
            }
            return [];
        }

        function getPickupItemsState(order) {
            const stateByKey = {};
            (order.pickupItems || []).forEach(pi => { stateByKey[pi.key] = pi; });
            return getPickupItemCatalog(order).map(item => ({
                ...item,
                state: stateByKey[item.key]?.state || 'pending',
                collectedVia: stateByKey[item.key]?.collectedVia || null,
            }));
        }

        function buildCeramicPhotosHtml(order, isCancelled) {
            const pieces = getPickupItemCatalog(order);
            const cards = pieces.map((piece) => {
                const src = piece.img ? String(piece.img).replace(/"/g, '&quot;').replace(/'/g, '&#39;') : '';
                const imgHtml = src
                    ? `<img src="${src}" class="object-cover w-full h-full">
                       <button type="button" onclick="openFullscreenImg('${src}')" class="absolute bottom-2 left-2 w-8 h-8 rounded-full bg-white/90 text-gray-800 flex items-center justify-center shadow-md" title="הגדלה"><i class="ph ph-corners-out"></i></button>`
                    : `<div class="flex flex-col items-center justify-center w-full h-full text-gray-400 bg-gray-100/80"><i class="ph ph-camera text-3xl mb-1 text-gray-300"></i><span class="text-[11px] font-bold">אין תמונה</span></div>`;
                return `
                    <div class="bg-white border border-gray-200 rounded-xl p-3 shadow-sm flex flex-col gap-2 w-[200px] shrink-0 snap-start">
                        <span class="text-xs font-bold text-gray-700">${piece.label}</span>
                        <div class="relative w-full aspect-square rounded-lg overflow-hidden border border-gray-200 bg-gray-50">${imgHtml}</div>
                        ${isCancelled ? '' : `<button type="button" onclick="pickCeramicPhoto('${order.id}', '${piece.key}', event)" class="w-full py-1.5 text-xs font-bold rounded-lg border border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100 flex items-center justify-center gap-1.5"><i class="ph ph-camera"></i>${piece.img ? 'החלפת תמונה' : 'צילום'}</button>`}
                    </div>`;
            }).join('');
            const addBtn = isCancelled ? '' : `<button type="button" onclick="addCeramicPiece('${order.id}', event)" class="px-3 py-1.5 text-xs font-bold rounded-lg border border-dashed border-purple-300 text-purple-700 hover:bg-purple-50">+ הוספת כלי</button>`;
            return `
                <div class="px-8 pt-5 pb-2 w-full">
                    <div class="flex justify-between items-center mb-4 gap-3">
                        <h4 class="text-sm font-bold text-gray-800">כלי קרמיקה${pieces.length ? ` <span class="text-gray-500 font-medium">${pieces.filter((p) => p.img).length}/${pieces.length} צולמו</span>` : ''}</h4>
                        ${addBtn}
                    </div>
                    ${pieces.length ? `<div class="flex gap-4 overflow-x-auto hide-scrollbar snap-x pb-4 w-full">${cards}</div>` : `<div class="text-sm text-gray-500 pb-4">אין כלים להזמנה זו.</div>`}
                </div>`;
        }

        let __wdCeramicUpload = null;

        function pickCeramicPhoto(orderId, itemKey, event) {
            if (event) event.stopPropagation();
            __wdCeramicUpload = { orderId, itemKey };
            let input = document.getElementById('ceramicPhotoFile');
            if (!input) {
                input = document.createElement('input');
                input.id = 'ceramicPhotoFile';
                input.type = 'file';
                input.accept = 'image/jpeg,image/png,image/webp';
                input.style.display = 'none';
                input.addEventListener('change', () => onCeramicPhotoFile(input));
                document.body.appendChild(input);
            }
            input.value = '';
            input.click();
        }

        async function onCeramicPhotoFile(input) {
            const file = input?.files?.[0];
            const ctx = __wdCeramicUpload;
            __wdCeramicUpload = null;
            if (!file || !ctx) return;
            if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
                alert('פורמט לא נתמך. יש להעלות JPG, PNG או WEBP.');
                return;
            }
            const order = mockOrders.find((o) => o.id === ctx.orderId);
            const piece = order ? getPickupItemCatalog(order).find((p) => p.key === ctx.itemKey) : null;
            if (!order || !piece) return;
            let dataUrl;
            try {
                dataUrl = await compressImageToDataUrl(file);
            } catch (err) {
                alert(err?.message || 'שגיאה בעיבוד התמונה.');
                return;
            }
            order.ceramicPhotos = order.ceramicPhotos || [];
            const prev = order.ceramicPhotos.find((p) => p.key === ctx.itemKey);
            const hadPhoto = !!prev?.img;
            if (prev) prev.img = dataUrl;
            else order.ceramicPhotos.push({ key: ctx.itemKey, img: dataUrl, extra: false });
            addLog(ctx.orderId, `${hadPhoto ? 'הוחלפה' : 'הועלתה'} תמונת ${piece.label}`);
            dispatchDashboardAction('uploadCeramicPhoto', { orderId: ctx.orderId, itemKey: ctx.itemKey, imageBase64: dataUrl });
            rerenderOrderDetails(ctx.orderId);
        }

        function addCeramicPiece(orderId, event) {
            if (event) event.stopPropagation();
            const order = mockOrders.find((o) => o.id === orderId);
            if (order) addLog(orderId, 'נוסף כלי קרמיקה נוסף להזמנה');
            dispatchDashboardAction('addCeramicPiece', { orderId });
        }

        function getPickupSummary(order) {
            const items = getPickupItemsState(order);
            return {
                total: items.length,
                ready: items.filter(i => i.state === 'ready').length,
                collected: items.filter(i => i.state === 'collected').length,
            };
        }

        function reopenOrderDetailRow(orderId, workshopId) {
            const w = mockWorkshops.find(x => x.id === (workshopId || currentWorkshopId));
            if (!w) return;
            renderOrdersTable(w.id, workshopTypeOf(w).requiresSketch);
            const row = document.getElementById(`detail-${orderId}`);
            const icon = document.getElementById(`icon-${orderId}`);
            if (row) {
                row.classList.remove('hidden');
                icon.classList.add('-rotate-90');
            }
        }

        let currentPickupOrderId = null;
        let pendingPickupReadyItems = [];
        let pendingPickupCollect = null; // { orderId, items }
        let pickupModalPrecheckedKeys = null;
        let pickupStatusRevert = null;
        let pickupSendCommitted = false;

        function openPickupModal(orderId, options) {
            if (!hasDashboardPermission('sendWhatsApp')) {
                alert('אין לך הרשאה לניהול איסוף פריטים.');
                return false;
            }
            const order = mockOrders.find(o => o.id === orderId);
            if (!order) return false;
            const workshop = mockWorkshops.find(x => x.id === order.workshopId);
            if (!workshop || Date.now() < getWorkshopEndTimestamp(workshop)) {
                alert('ניתן לסמן פריט כמוכן לאיסוף רק לאחר שהסדנה הסתיימה.');
                return false;
            }
            currentPickupOrderId = orderId;
            pickupModalPrecheckedKeys = Array.isArray(options?.precheckedKeys) ? options.precheckedKeys : null;
            renderPickupModalBody(order, workshop);
            openModal('pickupModal');
            return true;
        }

        function formatPickupDateTimeHe(iso) {
            if (!iso) return '';
            const d = new Date(iso);
            if (Number.isNaN(d.getTime())) return '';
            const datePart = d.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Jerusalem' });
            const timePart = d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });
            return `${datePart} ${timePart}`;
        }

        function renderPickupAppointmentInfo(order) {
            const appointments = Array.isArray(order.pickupAppointments) ? order.pickupAppointments : [];
            const active = [...appointments].reverse().find(a => a.status === 'active' || a.status === 'pending' || a.status === 'sent');
            if (!active) return '';
            const statusLabel = active.status === 'sent'
                ? '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 border border-emerald-200">נשלחה התראה לצוות</span>'
                : '<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 border border-amber-200">ממתין להתראת צוות</span>';
            const usedCount = appointments.filter(a => a.status !== 'reset').length;
            return `
                <div class="mt-1.5 text-xs bg-blue-50 border border-blue-100 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <span class="text-blue-800">
                        <i class="ph ph-calendar-check"></i>
                        הלקוח תיאם איסוף ל-${formatPickupDateTimeHe(active.start)}${active.end ? `–${new Date(active.end).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' })}` : ''}
                        (${active.workshopName || 'סדנה'})${active.staffRecipient ? ` · הודע ל-${active.staffRecipient}` : ''}
                    </span>
                    <span class="flex items-center gap-1.5 shrink-0">${statusLabel}<span class="text-gray-400">${usedCount}/3</span></span>
                </div>`;
        }

        function renderPickupModalBody(order, workshop) {
            const metaEl = document.getElementById('pickupOrderMeta');
            if (metaEl) {
                metaEl.innerHTML = `
                    <div class="text-sm text-gray-700"><strong>${order.organizerName || 'ללא שם'}</strong> · <span dir="ltr">${order.organizerPhone || '—'}</span></div>
                    <div class="text-xs text-gray-500 mt-0.5">${workshop ? `${workshop.title || ''} · ${workshop.date || ''} ${workshop.time || ''}` : ''}</div>
                    ${renderPickupAppointmentInfo(order)}
                `;
            }
            const explicitCheck = Array.isArray(pickupModalPrecheckedKeys);
            const prechecked = new Set(pickupModalPrecheckedKeys || []);
            const items = getPickupItemsState(order).filter((item) => !explicitCheck || item.state !== 'collected' || prechecked.has(item.key));
            const list = document.getElementById('pickupItemsList');
            if (!list) return;
            if (!items.length) {
                list.innerHTML = `<div class="text-sm text-gray-400 py-4 text-center">אין פריטים להזמנה זו.</div>`;
                return;
            }
            list.innerHTML = items.map(item => {
                const releasedForPickup = item.collectedVia === 'workshop_day' && prechecked.has(item.key);
                const isCollected = item.state === 'collected' && !releasedForPickup;
                const isReady = item.state === 'ready';
                const awaitingNotice = String(item.key || '').startsWith('sketch:')
                    && (item.sketchStatus === 'ממתינה לאיסוף' || (isReady && !releasedForPickup));
                const notSelectable = isCollected || awaitingNotice;
                const checked = !notSelectable && (explicitCheck ? prechecked.has(item.key) : isReady);
                const badge = isCollected
                    ? '<span class="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 border border-emerald-200 whitespace-nowrap">נאסף</span>'
                    : (isReady || awaitingNotice)
                        ? '<span class="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-100 text-sky-800 border border-sky-200 whitespace-nowrap">ממתינה לאיסוף</span>'
                        : '<span class="text-[10px] font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-600 border border-gray-200 whitespace-nowrap">לא סומן</span>';
                const safeLabel = String(item.label).replace(/'/g, "\\'");
                const thumbFit = String(item.key || '').startsWith('sketch:') ? 'object-contain wd-sketch-thumb' : 'object-cover';
                const thumb = item.img
                    ? `<img src="${String(item.img).replace(/"/g, '&quot;')}" alt="" class="w-11 h-11 rounded-md ${thumbFit} border border-gray-200 shrink-0 bg-white">`
                    : `<div class="w-11 h-11 rounded-md border border-dashed border-gray-200 bg-gray-50 shrink-0"></div>`;
                return `
                    <div class="flex items-center justify-between gap-3 border border-gray-200 rounded-lg p-2.5">
                        <label class="flex items-center gap-2.5 flex-1 min-w-0 ${notSelectable ? 'opacity-50' : 'cursor-pointer'}">
                            <input type="checkbox" data-pickup-key="${item.key}" data-pickup-label="${safeLabel}" ${notSelectable ? 'disabled' : ''} ${checked ? 'checked' : ''} class="w-4 h-4 accent-primary shrink-0" ${awaitingNotice ? 'title="הסקיצה כבר ממתינה לאיסוף"' : ''}>
                            ${thumb}
                            <span class="text-sm font-medium text-gray-800 truncate">${item.label}</span>
                        </label>
                        ${badge}
                        ${isCollected && hasDashboardPermission('manageOrdersSystem')
                            ? `<button onclick="resetCollectedPickupItem('${order.id}', '${item.key}', '${safeLabel}')" class="text-xs font-bold text-red-600 hover:text-red-700 px-2 py-1 rounded-lg border border-red-200 bg-red-50 shrink-0" title="אפס סטטוס נאסף — הלקוח יוכל לתאם איסוף מחדש"><i class="ph ph-arrow-counter-clockwise"></i> אפס</button>`
                            : `<button onclick="collectPickupItem('${order.id}', '${item.key}', '${safeLabel}', ${isReady})" class="text-xs font-bold text-primary hover:text-primary-hover px-2 py-1 rounded-lg border border-primary/20 bg-primary/5 shrink-0 ${isCollected ? 'pointer-events-none opacity-30' : ''}">
                            <i class="ph ph-check-circle"></i> נאסף
                        </button>`}
                    </div>`;
            }).join('');
        }

        function confirmSendPickupReady() {
            const order = mockOrders.find(o => o.id === currentPickupOrderId);
            if (!order) return;
            const checkboxes = document.querySelectorAll('#pickupItemsList input[data-pickup-key]:checked:not(:disabled)');
            const items = Array.from(checkboxes).map(cb => ({ key: cb.dataset.pickupKey, label: cb.dataset.pickupLabel }));
            if (!items.length) {
                alert('בחר/י לפחות פריט אחד שמוכן לאיסוף.');
                return;
            }
            pendingPickupReadyItems = items;
            const textEl = document.getElementById('pickupConfirmText');
            if (textEl) {
                const added = hasUpcomingPickupAppointment(order);
                textEl.innerHTML = added
                    ? `ללקוח כבר יש מועד איסוף. תישלח הודעה ל<strong>${order.organizerName || 'הלקוח'}</strong> שנוספה סקיצה לאותו איסוף: <strong>${items.map(i => i.label).join(', ')}</strong>. לא יידרש לבחור מועד מחדש.`
                    : `תישלח הודעת וואטסאפ ל<strong>${order.organizerName || 'הלקוח'}</strong> לגבי: <strong>${items.map(i => i.label).join(', ')}</strong>. להמשיך?`;
            }
            openModal('pickupConfirmModal');
        }

        function executeSendPickupReady() {
            const order = mockOrders.find(o => o.id === currentPickupOrderId);
            if (!order || !pendingPickupReadyItems.length) {
                closeModal('pickupConfirmModal');
                return;
            }
            const items = pendingPickupReadyItems;
            pickupSendCommitted = true;
            pickupStatusRevert = null;
            const sketchItems = items.filter((item) => String(item.key || '').startsWith('sketch:'));
            markSelectedSketchesAwaitingPickup(order, sketchItems);
            const labels = items.map(i => i.label).join(', ');
            const statusNote = sketchItems.length ? ' — סטטוס הסקיצות עודכן ל"ממתינה לאיסוף"' : '';
            const added = hasUpcomingPickupAppointment(order);
            const logText = added
                ? `נוספה סקיצה לאיסוף שכבר נקבע: ${labels} — הודעת וואטסאפ נשלחה ל-${order.organizerPhone || ''}${statusNote}`
                : `מוכן לאיסוף: ${labels} — הודעת וואטסאפ נשלחה ל-${order.organizerPhone || ''}${statusNote}`;
            addLog(order.id, logText);
            const nowIso = new Date().toISOString();
            order.pickupItems = order.pickupItems || [];
            items.forEach((item) => {
                const prev = order.pickupItems.find((pi) => pi.key === item.key);
                if (prev) {
                    prev.state = 'ready';
                    prev.readyAt = nowIso;
                    prev.label = item.label || prev.label;
                    delete prev.collectedVia;
                    delete prev.collectedAt;
                } else {
                    order.pickupItems.push({ key: item.key, label: item.label, state: 'ready', readyAt: nowIso });
                }
            });
            dispatchDashboardAction('markReadyForPickup', {
                orderId: order.id,
                items,
                organizerPhone: order.organizerPhone,
                organizerName: order.organizerName,
            });
            pendingPickupReadyItems = [];
            pickupModalPrecheckedKeys = null;
            closeModal('pickupConfirmModal');
            closeModal('pickupModal');
            pickupSendCommitted = false;
            reopenOrderDetailRow(order.id, order.workshopId);
        }

        function collectPickupItem(orderId, key, label, wasReady) {
            if (!hasDashboardPermission('sendWhatsApp')) {
                alert('אין לך הרשאה לסמן פריט כנאסף.');
                return;
            }
            const item = { key, label };
            if (!wasReady) {
                pendingPickupCollect = { orderId, items: [item] };
                const textEl = document.getElementById('pickupNotReadyText');
                if (textEl) {
                    textEl.innerHTML = `הפריט <strong>${label}</strong> לא סומן כ"מוכן לאיסוף" קודם לכן. להמשיך ולסמן אותו כנאסף בכל זאת?`;
                }
                openModal('pickupNotReadyModal');
                return;
            }
            executeCollectPickupItems(orderId, [item], false);
        }

        function executeCollectPickupItems(orderId, items, confirmedNotReady) {
            addLog(orderId, `פריט נאסף: ${items.map(i => i.label).join(', ')}`);
            dispatchDashboardAction('markItemsCollected', { orderId, items, confirmedNotReady: !!confirmedNotReady });
            const order = mockOrders.find(o => o.id === orderId);
            closeModal('pickupModal');
            if (order) reopenOrderDetailRow(orderId, order.workshopId);
        }

        function resetCollectedPickupItem(orderId, key, label) {
            if (!hasDashboardPermission('manageOrdersSystem')) {
                alert('רק מנהל מערכת יכול לאפס סטטוס "נאסף".');
                return;
            }
            if (!confirm(`לאפס את הסטטוס "נאסף" של ${label}?\nהפריט יחזור ל"מוכן לאיסוף" והלקוח יוכל לתאם איסוף מחדש.`)) return;
            addLog(orderId, `סטטוס "נאסף" אופס: ${label}`);
            dispatchDashboardAction('resetCollectedItems', { orderId, items: [{ key, label }] });
            const order = mockOrders.find(o => o.id === orderId);
            closeModal('pickupModal');
            if (order) reopenOrderDetailRow(orderId, order.workshopId);
        }
        window.resetCollectedPickupItem = resetCollectedPickupItem;

        function confirmPickupNotReady() {
            if (!pendingPickupCollect) {
                closeModal('pickupNotReadyModal');
                return;
            }
            const { orderId, items } = pendingPickupCollect;
            pendingPickupCollect = null;
            closeModal('pickupNotReadyModal');
            executeCollectPickupItems(orderId, items, true);
        }

        function cancelPickupNotReady() {
            pendingPickupCollect = null;
            closeModal('pickupNotReadyModal');
        }

        /**
         * Fallback if the server rejects a markItemsCollected call because its
         * own record shows the item was never "ready" (race with another staff
         * member) — reuses the same warning modal as the client-side check.
         */
        function handlePickupNotReadyError(info) {
            pendingPickupCollect = { orderId: info.orderId, items: info.items || [] };
            const textEl = document.getElementById('pickupNotReadyText');
            if (textEl) textEl.innerHTML = info.message || 'הפריט לא סומן כ"מוכן לאיסוף" קודם לכן. להמשיך ולסמן אותו כנאסף בכל זאת?';
            openModal('pickupNotReadyModal');
        }

        // --- "איסוף פריטים" tab -------------------------------------------
        // Lists every paid tufting (incl. טאפטינג שבת) / ceramics order whose
        // workshop already ended in the last 60 days, so staff can mark items
        // ready/collected without hunting through the per-workshop table.
        // Reuses getPickupItemsState/openPickupModal above — the actual
        // "מוכן לאיסוף"/"נאסף" flow is identical, this tab is just an
        // alternative entry point into it.

        function getPickupQueueOrderStatus(order) {
            const items = getPickupItemsState(order);
            const total = items.length;
            const ready = items.filter(i => i.state === 'ready').length;
            const collected = items.filter(i => i.state === 'collected').length;
            return { items, total, ready, collected, fullyCollected: total > 0 && collected === total };
        }

        /** Local (already-loaded) search within the pickup tab — name / phone / order number, not a backend round-trip. */
        function isOnlyBlockedPhonePrefix(raw) {
            const trimmed = String(raw || '').trim();
            if (!trimmed || !/^[\d\s+\-().]+$/.test(trimmed)) return false;
            const digits = trimmed.replace(/\D/g, '');
            if (!digits) return false;
            let core = digits;
            if (core.startsWith('972')) core = core.slice(3);
            if (core.startsWith('0')) core = core.slice(1);
            return core === '' || core === '5' || /^5\d$/.test(core);
        }

        function getPhoneContainsNeedle(raw) {
            if (isOnlyBlockedPhonePrefix(raw)) return '';
            const digits = String(raw || '').replace(/\D/g, '');
            if (!digits) return '';
            let core = digits;
            if (core.startsWith('972')) core = core.slice(3);
            if (core.startsWith('0')) core = core.slice(1);
            if (core.length < 3) return '';
            return core;
        }

        function pickupQueueMatchesSearch(order, query) {
            const q = (query || '').trim().toLowerCase();
            if (!q) return true;
            if (isOnlyBlockedPhonePrefix(q)) return false;
            const digits = q.replace(/\D/g, '');
            const nameMatch = (order.organizerName || '').toLowerCase().includes(q);
            if (nameMatch) return true;
            const needle = getPhoneContainsNeedle(q);
            if (needle) {
                let phoneCore = String(order.organizerPhone || '').replace(/\D/g, '');
                if (phoneCore.startsWith('972')) phoneCore = phoneCore.slice(3);
                if (phoneCore.startsWith('0')) phoneCore = phoneCore.slice(1);
                if (phoneCore.includes(needle)) return true;
            }
            if (digits.length < 2) return false;
            return !!order.ecomOrderNumber && String(order.ecomOrderNumber).includes(digits);
        }

        // --- Today's customer pickups banner (orders tab) ---------------------
        let __wdTodayPickups = [];
        let __wdTodayPickupsRequestedAt = 0;

        function requestTodayPickups() {
            if (Date.now() - __wdTodayPickupsRequestedAt < 60 * 1000) return;
            __wdTodayPickupsRequestedAt = Date.now();
            dispatchDashboardAction('loadTodayPickups', {});
        }

        function formatPickupTimeRange(p) {
            const t = (iso) => new Date(iso).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: __wdIsraelTz });
            return `${t(p.start)}–${t(p.end)}`;
        }

        window.__wdHandleTodayPickups = function (data) {
            if (!data || data.error) {
                console.error('[workshops-dashboard] getTodayPickups failed:', data && data.error);
                return;
            }
            __wdTodayPickups = data.pickups || [];
            const banner = document.getElementById('todayPickupsBanner');
            if (!banner) return;
            const open = __wdTodayPickups.filter(p => p.status !== 'collected');
            if (!__wdTodayPickups.length) {
                banner.classList.add('hidden');
                banner.innerHTML = '';
                return;
            }
            const next = open[0];
            banner.classList.remove('hidden');
            banner.innerHTML = `
                <div onclick="openTodayPickups()" class="bg-red-50 border border-red-200 rounded-lg p-3 flex items-center justify-between shadow-sm cursor-pointer hover:bg-red-100 transition-colors">
                    <div class="flex items-center gap-3 text-red-700">
                        <span class="relative flex h-3 w-3 shrink-0">
                            <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-500 opacity-75"></span>
                            <span class="relative inline-flex rounded-full h-3 w-3 bg-red-600"></span>
                        </span>
                        <p class="text-sm font-medium">איסופים להיום: ${open.length}${open.length !== __wdTodayPickups.length ? ` (מתוך ${__wdTodayPickups.length}, ${__wdTodayPickups.length - open.length} כבר נאספו)` : ''}${next ? ` · הקרוב: ${escapeHtml(next.organizerName || 'ללא שם')} ב-${formatPickupTimeRange(next).split('–')[0]}` : ''}</p>
                    </div>
                    <span class="text-xs bg-red-100 text-red-700 px-3 py-1 rounded-md font-medium">הצג פרטים</span>
                </div>`;
        };

        function openTodayPickups() {
            const body = document.getElementById('todayPickupsBody');
            if (!body) return;
            body.innerHTML = __wdTodayPickups.map(p => {
                const done = p.status === 'collected';
                const items = (p.items || []).length
                    ? p.items.map(i => `<span class="text-[11px] font-bold px-2 py-0.5 rounded border ${i.state === 'collected' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'}">${escapeHtml(i.label)}</span>`).join('')
                    : '<span class="text-xs text-gray-400">אין פריטים מסומנים כמוכנים</span>';
                const staff = p.staffRecipient
                    ? `<span><i class="ph ph-user-circle"></i> הצוות שהודע: ${escapeHtml(p.staffRecipient)}</span>`
                    : '<span class="text-amber-700"><i class="ph ph-bell-slash"></i> טרם הודע לצוות</span>';
                return `
                    <div class="border border-gray-200 rounded-xl p-3 ${done ? 'opacity-60' : ''}">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <span class="font-bold text-gray-900 text-sm">${escapeHtml(p.organizerName || 'ללא שם')}${p.ecomOrderNumber ? ` <span class="text-[11px] text-gray-400 font-normal">#${escapeHtml(String(p.ecomOrderNumber))}</span>` : ''}</span>
                            <span class="text-sm font-bold ${done ? 'text-emerald-700' : 'text-red-600'}"><i class="ph ph-clock"></i> ${formatPickupTimeRange(p)}${done ? ' · נאסף' : ''}</span>
                        </div>
                        <div class="text-xs text-gray-500 flex items-center gap-3 flex-wrap mt-1">
                            <span dir="ltr"><i class="ph ph-phone"></i> ${escapeHtml(p.organizerPhone || '—')}</span>
                            ${p.workshopName ? `<span>${escapeHtml(p.workshopName)}</span>` : ''}
                            ${staff}
                        </div>
                        <div class="flex items-center gap-1.5 flex-wrap mt-2">${items}</div>
                    </div>`;
            }).join('');
            openModal('todayPickupsModal');
        }
        window.openTodayPickups = openTodayPickups;

        let __wdPickupQueueFilter = 'all'; // all | today | tomorrow | overdue
        const PICKUP_NO_APPT_GRACE_MS = 3 * 24 * 60 * 60 * 1000;

        /**
         * Pickup-day bucket for an order (Israel dates):
         *  today/tomorrow — open customer appointment on that day;
         *  overdue — items still waiting (ready) and either the appointment day
         *  passed, or no appointment was set 3+ days after the ready notice.
         */
        function getPickupQueueSchedule(order, status) {
            const appts = Array.isArray(order.pickupAppointments) ? order.pickupAppointments : [];
            const open = [...appts].reverse().find(a => a.status === 'active' || a.status === 'pending' || a.status === 'sent');
            const todayKey = getIsraelDateKey(new Date());
            const tomorrowKey = getIsraelDateKey(new Date(Date.now() + 24 * 60 * 60 * 1000));
            const apptStart = open ? new Date(open.start).getTime() : null;
            const apptKey = apptStart ? getIsraelDateKey(new Date(apptStart)) : null;
            const waiting = status.ready > 0;

            let category = 'other';
            let overdueReason = null;
            if (apptKey && apptKey === todayKey) category = 'today';
            else if (apptKey && apptKey === tomorrowKey) category = 'tomorrow';
            else if (waiting && apptKey && apptKey < todayKey) {
                category = 'overdue';
                overdueReason = 'missed';
            } else if (waiting && !apptKey && order.pickupReadyNotifiedAt
                && Date.now() - new Date(order.pickupReadyNotifiedAt).getTime() > PICKUP_NO_APPT_GRACE_MS) {
                category = 'overdue';
                overdueReason = 'noAppointment';
            }
            return { category, overdueReason, apptStart, apptEnd: open ? new Date(open.end).getTime() : null };
        }

        function buildPickupScheduleHtml(schedule) {
            if (!schedule.apptStart && !schedule.overdueReason) return '';
            const fmt = (ts) => new Date(ts).toLocaleString('he-IL', { timeZone: __wdIsraelTz, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
            if (schedule.overdueReason === 'noAppointment') {
                return '<div class="text-[11px] text-red-600 flex items-center gap-1"><i class="ph ph-warning"></i>לא נקבע מועד איסוף</div>';
            }
            const cls = schedule.overdueReason ? 'text-red-600' : 'text-blue-700';
            const icon = schedule.overdueReason ? 'ph-warning' : 'ph-calendar-check';
            const label = schedule.overdueReason ? 'האיסוף שנקבע חלף ללא איסוף' : 'איסוף נקבע';
            return `<div class="text-[11px] ${cls} flex items-center gap-1"><i class="ph ${icon}"></i>${label}: ${fmt(schedule.apptStart)}</div>`;
        }

        function renderPickupQueueFilters(baseRows, collectedCount) {
            const el = document.getElementById('pickupQueueFilters');
            if (!el) return;
            const count = (cat) => baseRows.filter(r => r.schedule.category === cat).length;
            const defs = [
                { id: 'all', label: 'הכל', n: baseRows.length, cls: 'gray' },
                { id: 'today', label: 'איסוף היום', n: count('today'), cls: 'blue' },
                { id: 'tomorrow', label: 'איסוף מחר', n: count('tomorrow'), cls: 'blue' },
                { id: 'overdue', label: 'באיחור / לא נקבע', n: count('overdue'), cls: 'red' },
                { id: 'collected', label: 'נאספו', n: collectedCount, cls: 'green' },
            ];
            el.innerHTML = defs.map(d => {
                const active = __wdPickupQueueFilter === d.id;
                const base = 'px-3 py-1.5 rounded-full text-xs font-bold border transition-colors flex items-center gap-1.5';
                const activeColor = { red: 'bg-red-600 text-white border-red-600', blue: 'bg-blue-600 text-white border-blue-600', green: 'bg-emerald-600 text-white border-emerald-600', gray: 'bg-gray-800 text-white border-gray-800' };
                const idleColor = d.cls === 'red' && d.n
                    ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                    : d.cls === 'green' && d.n
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                        : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50';
                const color = active ? activeColor[d.cls] : idleColor;
                return `<button type="button" onclick="setPickupQueueFilter('${d.id}')" class="${base} ${color}">${d.label}<span class="${active ? 'bg-white/25' : 'bg-gray-100 text-gray-700'} rounded-full px-1.5 text-[11px]">${d.n}</span></button>`;
            }).join('');
        }

        window.setPickupQueueFilter = function (id) {
            __wdPickupQueueFilter = id;
            renderPickupQueueList();
        };

        function renderPickupQueueList() {
            const container = document.getElementById('pickupQueueList');
            const countEl = document.getElementById('pickupQueueCount');
            if (!container) return;

            if (!__wdPickupQueueData) {
                container.innerHTML = '<div class="text-sm text-gray-400 py-10 text-center">טוען נתונים…</div>';
                if (countEl) countEl.innerText = 'טוען…';
                return;
            }

            const matchedRows = (__wdPickupQueueData.orders || [])
                .filter(o => o.orderStatus !== 'cancelled')
                .map(order => {
                    const status = getPickupQueueOrderStatus(order);
                    return { order, status, schedule: getPickupQueueSchedule(order, status) };
                })
                .filter(({ order }) => pickupQueueMatchesSearch(order, __wdPickupQueueSearchQuery));
            const collectedRows = matchedRows.filter(({ status }) => status.fullyCollected);
            const baseRows = matchedRows
                .filter(({ status }) => __wdPickupQueueIncludeCollected || !status.fullyCollected);

            renderPickupQueueFilters(baseRows, collectedRows.length);

            const filter = __wdPickupQueueFilter;
            const rows = filter === 'collected'
                ? collectedRows
                : baseRows.filter(({ schedule }) => filter === 'all' || schedule.category === filter);

            if (filter === 'today' || filter === 'tomorrow') {
                rows.sort((a, b) => (a.schedule.apptStart || 0) - (b.schedule.apptStart || 0));
            } else {
                rows.sort((a, b) => {
                    const wa = mockWorkshops.find(w => w.id === a.order.workshopId);
                    const wb = mockWorkshops.find(w => w.id === b.order.workshopId);
                    return (wb?.startTimestamp || 0) - (wa?.startTimestamp || 0);
                });
            }

            if (countEl) {
                countEl.innerText = `מציג ${rows.length} הזמנות${(__wdPickupQueueSearchQuery || filter !== 'all') ? ' (מסונן)' : ''} · 60 הימים האחרונים`;
            }

            if (!rows.length) {
                container.innerHTML = `<div class="text-sm text-gray-400 py-10 text-center">לא נמצאו הזמנות ${(__wdPickupQueueSearchQuery || filter !== 'all') ? 'התואמות לסינון' : 'הממתינות לאיסוף'}.</div>`;
                return;
            }

            container.innerHTML = rows.map(({ order, status, schedule }) => {
                const workshop = mockWorkshops.find(w => w.id === order.workshopId);
                const typeInfo = workshop ? workshopTypes[workshop.type] : null;
                const badgeStyle = typeInfo ? colorHexToBadgeStyle(typeInfo.colorHex) : '';
                const title = typeInfo ? typeInfo.title : (order.workshopType === 'ceramics' ? 'קרמיקה' : 'טאפטינג');
                const dateLabel = workshop ? `${workshop.date} · ${workshop.time}` : '';
                const orderNumHtml = order.ecomOrderNumber
                    ? `<span class="text-[11px] text-gray-400">#${escapeHtml(String(order.ecomOrderNumber))}</span>`
                    : '';

                let statusBadge;
                if (status.total === 0) {
                    statusBadge = '<span class="text-[10px] font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-500 border border-gray-200 whitespace-nowrap">אין פריטים</span>';
                } else if (status.collected === status.total) {
                    statusBadge = `<span class="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-700 border border-emerald-200 whitespace-nowrap">נאסף (${status.collected}/${status.total})</span>`;
                } else if (status.ready > 0) {
                    statusBadge = `<span class="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-700 border border-amber-200 whitespace-nowrap">מוכן לאיסוף (${status.ready}/${status.total})</span>`;
                } else {
                    statusBadge = `<span class="text-[10px] font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-600 border border-gray-200 whitespace-nowrap">טרם סומן (0/${status.total})</span>`;
                }

                return `
                    <div onclick="openPickupQueueOrder('${order.id}')" class="flex items-center justify-between gap-4 bg-white border border-gray-200 rounded-xl px-4 py-3 shadow-sm cursor-pointer hover:border-amber-300 hover:bg-amber-50/40 transition-colors">
                        <div class="flex flex-col gap-1 min-w-0">
                            <div class="flex items-center gap-2 flex-wrap">
                                <span class="font-bold text-gray-900 text-sm">${escapeHtml(order.organizerName || 'ללא שם')}</span>
                                ${orderNumHtml}
                            </div>
                            <div class="text-xs text-gray-500 flex items-center gap-3 flex-wrap">
                                <span dir="ltr"><i class="ph ph-phone mr-1"></i>${escapeHtml(order.organizerPhone || '—')}</span>
                                <span class="px-1.5 py-0.5 rounded text-[10px] font-bold" style="${badgeStyle}">${escapeHtml(title)}</span>
                                <span>${escapeHtml(dateLabel)}</span>
                            </div>
                            ${buildPickupScheduleHtml(schedule)}
                        </div>
                        <div class="flex items-center gap-3 shrink-0">
                            ${statusBadge}
                            <button onclick="event.stopPropagation(); openPickupModal('${order.id}')" class="w-9 h-9 flex items-center justify-center rounded-full bg-amber-50 text-amber-600 border border-amber-200 hover:bg-amber-500 hover:text-white transition-colors shadow-sm shrink-0" title="איסוף פריטים">
                                <i class="ph-fill ph-package text-xl"></i>
                            </button>
                        </div>
                    </div>
                `;
            }).join('');
        }

        /** Dispatches the backend load (first open, or explicit refresh). */
        function loadPickupQueueTab() {
            const icon = document.getElementById('pickupQueueRefreshIcon');
            if (icon) icon.classList.add('wd-spin');
            dispatchDashboardAction('loadPickupQueue', {});
        }
        window.refreshPickupQueueTab = loadPickupQueueTab;

        window.onPickupQueueIncludeCollectedChange = function () {
            const checkbox = document.getElementById('pickupQueueIncludeCollectedToggle');
            __wdPickupQueueIncludeCollected = !!(checkbox && checkbox.checked);
            renderPickupQueueList();
        };

        window.onPickupQueueSearchChange = function () {
            const input = document.getElementById('pickupQueueSearchInput');
            __wdPickupQueueSearchQuery = (input && input.value) || '';
            renderPickupQueueList();
        };

        /** Called by the Velo page (pickup-queue-data attribute) with the raw getPickupQueue() result. */
        window.__wdHandlePickupQueueData = function (data) {
            const icon = document.getElementById('pickupQueueRefreshIcon');
            if (icon) icon.classList.remove('wd-spin');

            if (!data || data.error) {
                console.error('[workshops-dashboard] getPickupQueue failed:', data && data.error);
                const countEl = document.getElementById('pickupQueueCount');
                if (countEl) countEl.innerText = 'שגיאה בטעינת תור האיסוף';
                return;
            }

            __wdPickupQueueData = { workshops: data.workshops || [], orders: data.orders || [] };
            mergeDashboardResultIntoMockData(__wdPickupQueueData, __wdPickupMergedWorkshopIds, __wdPickupMergedOrderIds);
            renderPickupQueueList();
        };

        function formatIls(amount) {
            const n = Number(amount) || 0;
            return `₪${n.toLocaleString('he-IL', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
        }

        function buildCupDifficultyBadgeHtml(difficulty) {
            if (!difficulty) return '';
            return `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300" title="רמת קושי">${difficulty}</span>`;
        }

        function quoteTypeLabel(w) {
            return [`🎂 ${w?.title || 'סדנה'}`, w?.emoji].filter(Boolean).join(' ');
        }

        function buildQuoteDetailsHtml(order) {
            const d = order.quoteDetails;
            if (!d) return '';
            const manager = hasDashboardPermission('manageOrdersSystem');
            const rows = [
                ['הצעה', d.quoteNumber ? `#${d.quoteNumber}` : ''],
                ['סוג', d.tag],
                ['סדנה', d.workshop],
                ['מתכונת', d.closed ? 'סדנה סגורה' : ''],
                ['מיקום', d.venuePlace],
                ['כתובת', d.address],
                ['דירה / משרד', d.venueApartment],
                ['קומה', d.venueFloor],
                ['הערות לכתובת', d.venueNotes],
                ['איש קשר', [d.venueContactName, d.venueContactPhone].filter(Boolean).join(' · ')],
                ['חברה', d.company],
                ['ילדים', String(order.children || 0)],
                ['מלווים', String(order.adults || 0)],
                ['תוספות', d.extras],
                ['תשלום', d.payment],
                ['חתימה', d.signature],
            ];
            if (manager) {
                rows.push(
                    ['סה״כ', d.total != null ? formatIls(d.total) : ''],
                    ['מקדמה', Number(d.deposit) > 0 ? formatIls(d.deposit) : ''],
                    ['יתרה', Number(d.balance) > 0 ? formatIls(d.balance) : ''],
                    ['שולם', d.paid != null ? formatIls(d.paid) : ''],
                );
            }
            const cells = rows.filter(([, v]) => v).map(([k, v]) => `<div class="bg-pink-50 border border-pink-100 rounded-lg px-3 py-2"><span class="block text-[11px] text-pink-700 font-bold">${escapeHtml(k)}</span><span class="text-sm text-gray-800">${escapeHtml(v)}</span></div>`).join('');
            const notes = d.systemNotes ? `<div class="mt-3 bg-amber-50 border border-amber-100 rounded-lg p-3 text-sm text-amber-900"><strong class="block mb-0.5 text-xs text-amber-700">הערות מערכת</strong>${escapeHtml(d.systemNotes)}</div>` : '';
            const dutyRows = (d.duties || []).map((x) => `<div class="text-sm text-gray-800">${escapeHtml(x.emoji)} <strong>${escapeHtml(x.title)}:</strong> ${escapeHtml(x.names.join(', ') || 'לא שובץ')}</div>`).join('');
            const duties = dutyRows ? `<div class="mt-3 bg-emerald-50 border border-emerald-100 rounded-lg p-3"><strong class="block mb-1 text-xs text-emerald-700">מי עושה מה</strong>${dutyRows}</div>` : '';
            const rugNote = d.rugSize ? `<div class="mt-3 bg-amber-50 border border-amber-100 rounded-lg p-3 text-sm text-amber-900"><strong class="block mb-0.5 text-xs text-amber-700">הערות סדנה</strong>גודל שטיח: ${escapeHtml(d.rugSize.replace('x', '×'))} ס״מ</div>` : '';
            return `<div class="px-8 pt-5 pb-4 w-full"><h4 class="text-sm font-bold text-gray-800 mb-3">פרטי ההזמנה</h4><div class="grid grid-cols-2 md:grid-cols-3 gap-2">${cells}</div>${rugNote}${duties}${notes}</div>`;
        }

        function buildPaymentSummaryHtml(order) {
            if (order.isLegacyOrder || !hasDashboardPermission('manageOrdersSystem')) return '';
            const total = Number(order.paidTotal) || 0;
            const discount = Number(order.paidDiscount) || 0;
            const addOnsTotal = Number(order.addOnsTotal) || 0;
            const hasCoupon = discount > 0 || order.couponCode;
            const subtotal = total + discount;
            if (!total && !discount && !addOnsTotal) return '';
            let html = '<div class="flex flex-wrap items-center gap-1.5 mt-1.5">';
            if (hasCoupon) {
                html += `<span class="bg-gray-50 text-gray-600 border border-gray-200 px-1.5 py-0.5 rounded text-[10px] font-medium" title="מחיר לפני הנחה">לפני הנחה: ${formatIls(subtotal)}</span>`;
                html += `<span class="bg-rose-50 text-rose-700 border border-rose-200 px-1.5 py-0.5 rounded text-[10px] font-bold" title="הנחת קופון">הנחה: -${formatIls(discount)}${order.couponCode ? ` (${order.couponCode})` : ''}</span>`;
            }
            if (total) {
                html += `<span class="bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded text-[10px] font-bold" title="סכום ששולם"><i class="ph ph-currency-circle-shekel"></i> שולם: ${formatIls(total)}</span>`;
            }
            if (addOnsTotal > 0) {
                html += `<span class="bg-indigo-50 text-indigo-700 border border-indigo-200 px-1.5 py-0.5 rounded text-[10px] font-bold" title="תוספות שנרכשו בסטודיו (QR)"><i class="ph ph-qr-code"></i> תוספות בסטודיו: ${formatIls(addOnsTotal)}</span>`;
            }
            html += '</div>';
            return html;
        }

        const PROMO_COUPON_STATUS_LABELS = {
            issued: 'הונפק — טרם מומש',
            redeemed: 'מומש',
            cancelled: 'בוטל',
        };
        const PROMO_COUPON_STATUS_CLASSES = {
            issued: 'bg-amber-50 text-amber-700 border-amber-200',
            redeemed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
            cancelled: 'bg-gray-100 text-gray-500 border-gray-200',
        };

        function formatShortDate(dateStr) {
            if (!dateStr) return '';
            const d = new Date(dateStr);
            if (Number.isNaN(d.getTime())) return '';
            return d.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric' });
        }

        /** "טאפטינג + קרמיקה במתנה" promo coupon block — tufting orders only. */
        function buildPromoCouponHtml(order) {
            const coupon = order.promoCoupon;
            if (!coupon || !hasDashboardPermission('manageOrdersSystem')) return '';
            const statusLabel = PROMO_COUPON_STATUS_LABELS[coupon.status] || coupon.status;
            const statusClass = PROMO_COUPON_STATUS_CLASSES[coupon.status] || 'bg-gray-100 text-gray-600 border-gray-200';
            const canAct = coupon.status === 'issued' && !order.isLegacyOrder;
            const notSentYet = coupon.status === 'issued' && !coupon.lastSentAt;

            return `
                <div class="px-8 pb-2 pt-0 w-full">
                    <div class="bg-orange-50 border border-orange-100 rounded-lg p-3 text-sm">
                        <div class="flex items-center justify-between gap-2 flex-wrap">
                            <strong class="flex items-center gap-1.5 text-xs text-orange-700"><i class="ph-fill ph-gift"></i> קופון קרמיקה במתנה</strong>
                            <span class="text-[10px] font-bold px-1.5 py-0.5 rounded border ${statusClass}">${statusLabel}</span>
                        </div>
                        <div class="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-gray-700">
                            <button type="button" onclick="copyPromoCouponTag(event, '${order.id}')" class="font-mono font-bold bg-white border border-orange-200 px-1.5 py-0.5 rounded hover:bg-orange-100" title="לחצו להעתקת הקופון">${coupon.code}</button><span id="promo-coupon-copied-${order.id}" class="hidden text-[10px] font-bold text-emerald-600">הועתק בהצלחה</span>
                            <span>${coupon.giftPieces} שטיח/ים · ₪${coupon.discountAmountNis || (coupon.giftPieces || 0) * 170} הנחה</span>
                            ${coupon.redeemFrom ? `<span>ניתן לממש מ-${formatShortDate(coupon.redeemFrom)}</span>` : ''}
                            ${coupon.expiresAt ? `<span>עד ${formatShortDate(coupon.expiresAt)}</span>` : ''}
                            ${coupon.redeemedAt ? `<span class="text-emerald-700 font-bold">מומש ב-${formatShortDate(coupon.redeemedAt)}</span>` : ''}
                        </div>
                        ${notSentYet ? `<div class="mt-1.5 text-[11px] text-red-600 font-bold flex items-center gap-1"><i class="ph-fill ph-warning-circle"></i> לא נשלח אוטומטית — כנראה שהלקוח/ה לא אישר/ה דיוור בצ'ק-אאוט. אפשר למסור את הקוד ידנית או ללחוץ "שלח שוב".</div>` : ''}
                        ${canAct ? `
                        <div class="mt-2 flex items-center gap-2">
                            <button onclick="resendPromoCoupon('${order.id}', event)" class="text-[11px] font-bold px-2 py-1 rounded bg-white border border-orange-200 text-orange-700 hover:bg-orange-100 transition-colors ${!hasDashboardPermission('sendWhatsApp')?'pointer-events-none opacity-40':''}">שלח שוב</button>
                            <button onclick="cancelPromoCouponNoShow('${order.id}', event)" class="text-[11px] font-bold px-2 py-1 rounded bg-white border border-red-200 text-red-600 hover:bg-red-50 transition-colors ${!hasDashboardPermission('sendWhatsApp')?'pointer-events-none opacity-40':''}">לא הגיע — בטל קופון</button>
                        </div>` : ''}
                    </div>
                </div>`;
        }

        function resendPromoCoupon(orderId, event) {
            event?.stopPropagation();
            if (!hasDashboardPermission('sendWhatsApp')) return;
            if (!confirm('לשלוח שוב את קופון המבצע ללקוח (WhatsApp + מייל)?')) return;
            addLog(orderId, 'קופון המבצע נשלח שוב.');
            dispatchDashboardAction('resendPromoCoupon', { orderId });
        }

        function cancelPromoCouponNoShow(orderId, event) {
            event?.stopPropagation();
            if (!hasDashboardPermission('sendWhatsApp')) return;
            if (!confirm('לבטל את קופון המבצע עבור הזמנה זו (אי-הגעה לסדנת הטאפטינג)?')) return;
            addLog(orderId, 'קופון המבצע בוטל — אי-הגעה.');
            dispatchDashboardAction('cancelPromoCouponNoShow', { orderId });
        }

        /** Manual reprint of the self check-in customer+staff receipts (backend/checkin/checkinReceipts.js) — printer failures never block check-in, so this is the recovery path. */
        function reprintCheckinReceipts(orderId, event) {
            event?.stopPropagation();
            if (!hasDashboardPermission('manageOrdersSystem')) return;
            if (!confirm('להדפיס מחדש את קבלות הצ\'ק-אין (לקוח + צוות) להזמנה זו?')) return;
            dispatchDashboardAction('reprintCheckinReceipts', { orderId });
        }

        /** In-person QR add-on purchases linked to this order (backend/studioUpsellService.web.js). */
        function buildAddOnsHtml(order) {
            const addOns = Array.isArray(order.addOns) ? order.addOns : [];
            if (!addOns.length || !hasDashboardPermission('manageOrdersSystem')) return '';

            let rowsHtml = '';
            addOns.forEach((addOnOrder) => {
                const itemsLabel = (addOnOrder.items || [])
                    .map((i) => `${i.title || ''}${i.quantity > 1 ? ` ×${i.quantity}` : ''}`)
                    .filter(Boolean)
                    .join(', ');
                const openAmountLabel = Number(addOnOrder.openAmount) > 0 ? `סכום פתוח: ${formatIls(addOnOrder.openAmount)}` : '';
                const combinedLabel = [itemsLabel, openAmountLabel].filter(Boolean).join(' + ') || 'רכישה';
                const viaLabel = addOnOrder.createdVia === 'qr_staff'
                    ? `נמכר ע"י צוות${addOnOrder.staffName ? ` (${addOnOrder.staffName})` : ''}`
                    : 'נרכש ע"י הלקוח';
                rowsHtml += `
                    <div class="flex items-center justify-between gap-2 py-1.5 border-b border-indigo-100 last:border-b-0">
                        <div class="flex flex-col">
                            <span class="text-sm text-gray-800">${combinedLabel}</span>
                            <span class="text-[10px] text-gray-500">${viaLabel}</span>
                        </div>
                        <span class="text-sm font-bold text-indigo-700 shrink-0">${formatIls(addOnOrder.total)}</span>
                    </div>`;
            });

            return `
                <div class="px-8 pb-2 pt-0 w-full">
                    <div class="bg-indigo-50 border border-indigo-100 rounded-lg p-3 text-sm">
                        <strong class="flex items-center gap-1.5 mb-1 text-xs text-indigo-700"><i class="ph ph-qr-code"></i> נרכש בסטודיו (QR)</strong>
                        ${rowsHtml}
                    </div>
                </div>`;
        }

        const ECOM_ORDER_DASHBOARD_BASE = 'https://manage.wix.com/dashboard/f0548b42-7f52-447c-9076-45112f85765b/ecom-platform/order-details';

        function buildEcomOrderLinkHtml(order) {
            if (!order.ecomOrderId || order.isLegacyOrder || !hasDashboardPermission('manageOrdersSystem')) return '';
            const url = `${ECOM_ORDER_DASHBOARD_BASE}/${order.ecomOrderId}`;
            return `<a href="${url}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()" class="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600 hover:text-indigo-800 mt-1" title="פתיחת הזמנה בלוח הבקרה"><i class="ph ph-arrow-square-out"></i>הזמנה ב-Wix</a>`;
        }

        // Tufting only — CMS WorkshopOrders.orderUrl (customer order hub).
        function buildCustomerOrderLinkHtml(order) {
            if (order.workshopType !== 'tufting' || order.isLegacyOrder) return '';
            const url = String(order.orderUrl || '').trim();
            if (!/^https?:\/\//i.test(url)) return '';
            return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()" class="inline-flex items-center justify-center w-6 h-6 rounded-full bg-indigo-50 text-indigo-600 border border-indigo-200 hover:bg-indigo-500 hover:text-white transition-colors shrink-0" title="קישור להזמנת הלקוח"><i class="ph ph-link text-sm"></i></a>`;
        }

        // Issued PromoCoupons, fetched after the side panel is already open.
        // undefined = not loaded yet (spinner). null = loaded, no available coupon.
        const promoCouponTagCache = {};
        let promoCouponTagRequestSeq = 0;

        function issuedCodeOnOrder(order) {
            if (!order) return '';
            const fromPayload = order.promoCoupon && order.promoCoupon.status === 'issued' && order.promoCoupon.code
                ? String(order.promoCoupon.code)
                : (order.promoCouponCode ? String(order.promoCouponCode) : '');
            return fromPayload;
        }

        function couponCodeForOrder(orderId) {
            const cached = promoCouponTagCache[orderId];
            if (cached && cached.code) return String(cached.code);
            return issuedCodeOnOrder(mockOrders.find((o) => o.id === orderId));
        }

        function renderPromoCouponSlotInner(orderId) {
            const code = couponCodeForOrder(orderId);
            if (code) {
                const safe = escapeHtml(code);
                return `<button type="button" onclick="copyPromoCouponTag(event, '${orderId}')" class="inline-flex items-center gap-1 text-[11px] font-bold font-mono px-2 py-0.5 rounded bg-orange-50 text-orange-700 border border-orange-200 hover:bg-orange-100 transition-colors" title="לחצו להעתקת הקופון"><i class="ph-fill ph-gift"></i>${safe}</button><span id="promo-coupon-copied-${orderId}" class="hidden text-[10px] font-bold text-emerald-600">הועתק בהצלחה</span>`;
            }
            if (!Object.prototype.hasOwnProperty.call(promoCouponTagCache, orderId)) {
                return `<i class="ph ph-circle-notch wd-spin text-gray-400 text-xs" title="טוען קופון"></i>`;
            }
            return '';
        }

        function buildPromoCouponSlotHtml(order) {
            if (order.workshopType !== 'tufting' || order.isLegacyOrder) return '';
            return `<span id="promo-coupon-slot-${order.id}" class="inline-flex items-center gap-1.5 mt-1">${renderPromoCouponSlotInner(order.id)}</span>`;
        }

        function paintPromoCouponSlot(orderId) {
            const slot = document.getElementById(`promo-coupon-slot-${orderId}`);
            if (slot) slot.innerHTML = renderPromoCouponSlotInner(orderId);
        }

        /** Background fetch — does not block openSidePanel. Cached tags stay visible while a refresh is in flight. */
        function requestPromoCouponTags(orders) {
            const ids = (orders || [])
                .filter((o) => o.workshopType === 'tufting' && !o.isLegacyOrder)
                .map((o) => o.id);
            if (!ids.length) return;
            const requestId = ++promoCouponTagRequestSeq;
            dispatchDashboardAction('loadPromoCouponTags', { orderIds: ids, requestId });
        }

        function copyPromoCouponTag(event, orderId) {
            if (event) event.stopPropagation();
            const entry = promoCouponTagCache[orderId];
            const code = (entry && entry.code) || couponCodeForOrder(orderId);
            if (!code) return;
            const showCopied = () => {
                const note = document.getElementById(`promo-coupon-copied-${orderId}`);
                if (!note) return;
                note.classList.remove('hidden');
                setTimeout(() => note.classList.add('hidden'), 3000);
            };
            const fallbackCopy = () => {
                const input = document.createElement('textarea');
                input.value = code;
                input.setAttribute('readonly', '');
                input.style.position = 'fixed';
                input.style.opacity = '0';
                document.body.appendChild(input);
                input.select();
                try { document.execCommand('copy'); } catch (_) { /* ignore */ }
                document.body.removeChild(input);
                showCopied();
            };
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(code).then(showCopied).catch(fallbackCopy);
            } else {
                fallbackCopy();
            }
        }

        window.__wdHandlePromoCouponTags = function (data) {
            if (!data) return;
            const ids = Array.isArray(data.orderIds) ? data.orderIds : [];
            if (data.error) {
                ids.forEach((id) => { promoCouponTagCache[id] = null; paintPromoCouponSlot(id); });
                return;
            }
            const coupons = data.coupons || {};
            ids.forEach((id) => {
                const fromCms = coupons[id] && coupons[id].code ? String(coupons[id].code) : '';
                const fromOrder = issuedCodeOnOrder(mockOrders.find((o) => o.id === id));
                const code = fromCms || fromOrder;
                promoCouponTagCache[id] = code ? { code } : null;
                paintPromoCouponSlot(id);
            });
        };

        function buildCupProgressBarHtml(selected, total, opts) {
            const options = opts || {};
            const barHeight = options.barHeight || 'h-2';
            const innerBarHeight = options.innerBarHeight || barHeight;
            const widthClass = options.widthClass || 'w-full max-w-[140px]';
            const ratio = total > 0 ? (selected / total) * 100 : 0;
            const color = ratio === 100 ? 'bg-green-500' : (ratio > 0 ? 'bg-amber-400' : 'bg-red-500');

            return `
                <div class="flex flex-col gap-1 ${widthClass} mx-auto">
                    <div class="flex justify-between text-[11px] font-semibold text-gray-600">
                        <span>${selected}/${total} כוסות</span>
                        <span>${Math.round(ratio)}%</span>
                    </div>
                    <div class="w-full bg-gray-200 rounded-full ${barHeight}">
                        <div class="${color} ${innerBarHeight} rounded-full transition-all duration-500" style="width: ${ratio}%"></div>
                    </div>
                </div>
            `;
        }

        /** Label for ready progress bar — singular when only one rug in scope. */
        function getReadyProgressLabel(total) {
            return total === 1 ? 'מוכנה' : 'מוכנות';
        }

        /** Dual progress bars: נבחרו (has image) + מוכנה/מוכנות (ready status). */
        function buildSketchProgressBarsHtml(selected, ready, total, opts) {
            const options = opts || {};
            const barHeight = options.barHeight || 'h-2';
            const innerBarHeight = options.innerBarHeight || barHeight;
            const widthClass = options.widthClass || 'w-full max-w-[140px]';
            const gapClass = options.gapClass || 'gap-2';
            const readyLabel = getReadyProgressLabel(total);

            const selectedRatio = total > 0 ? (selected / total) * 100 : 0;
            const readyRatio = total > 0 ? (ready / total) * 100 : 0;
            const selectedColor = selectedRatio === 100 ? 'bg-green-500' : (selectedRatio > 0 ? 'bg-amber-400' : 'bg-red-500');
            const readyColor = readyRatio === 100 ? 'bg-green-500' : (readyRatio > 0 ? 'bg-indigo-400' : 'bg-gray-300');

            return `
                <div class="flex flex-col ${gapClass} ${widthClass} mx-auto">
                    <div class="flex flex-col gap-1">
                        <div class="flex justify-between text-[11px] font-semibold text-gray-600">
                            <span>${selected}/${total} נבחרו</span>
                            <span>${Math.round(selectedRatio)}%</span>
                        </div>
                        <div class="w-full bg-gray-200 rounded-full ${barHeight}">
                            <div class="${selectedColor} ${innerBarHeight} rounded-full transition-all duration-500" style="width: ${selectedRatio}%"></div>
                        </div>
                    </div>
                    <div class="flex flex-col gap-1">
                        <div class="flex justify-between text-[10px] font-semibold text-gray-600">
                            <span>${ready}/${total} ${readyLabel}</span>
                            <span>${Math.round(readyRatio)}%</span>
                        </div>
                        <div class="w-full bg-gray-200 rounded-full ${barHeight}">
                            <div class="${readyColor} ${innerBarHeight} rounded-full transition-all duration-500" style="width: ${readyRatio}%"></div>
                        </div>
                    </div>
                </div>
            `;
        }

        function sortSketchesByRugIndex(sketches) {
            return (sketches || []).slice().sort((a, b) => {
                const aIdx = a.rugIndex != null ? Number(a.rugIndex) : Number.MAX_SAFE_INTEGER;
                const bIdx = b.rugIndex != null ? Number(b.rugIndex) : Number.MAX_SAFE_INTEGER;
                return aIdx - bIdx;
            });
        }

        /** Stable sketch number — always based on rugIndex from CMS, not array position. */
        function getSketchDisplayNumber(sketch, listIndex = 0) {
            if (sketch && sketch.rugIndex != null && !Number.isNaN(Number(sketch.rugIndex))) {
                return Number(sketch.rugIndex) + 1;
            }
            return listIndex + 1;
        }

        function getSketchGroupLabel(sketch, listIndex = 0, order = null) {
            const name = (sketch?.participantName || '').trim();
            if (name) return name;
            const organizerName = (order?.organizerName || '').trim();
            if (organizerName) return organizerName;
            return `משתתף ${getSketchDisplayNumber(sketch, listIndex)}`;
        }

        function formatSketchLogContext(order, sketch) {
            const sketches = order?.sketches || [];
            const listIndex = Math.max(0, sketches.findIndex((s) => s.id === sketch?.id));
            return `${getSketchGroupLabel(sketch, listIndex, order)} · סקיצה ${getSketchDisplayNumber(sketch, listIndex)}`;
        }

        function buildChildSketchBadge(sketch) {
            if (!sketch?.includesChild) return '';
            const label = (sketch.childrenCount || 0) > 1
                ? `ה+${sketch.childrenCount} ילדים`
                : 'ה+ילד';
            return `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200">${label}</span>`;
        }

        /** Aggregates sketch/cup selection counts across every visible order in a workshop. */
        function calcWorkshopSketchProgress(workshopId) {
            const workshop = mockWorkshops.find(w => w.id === workshopId);
            const typeInfo = workshop ? workshopTypes[workshop.type] : null;
            const orders = getVisibleOrders().filter(o => o.workshopId === workshopId && o.orderStatus !== 'cancelled');
            let selected = 0;
            let ready = 0;
            let total = 0;
            for (const o of orders) {
                // Candles orders track cups — even if the workshop type row in the
                // CMS is (mis)configured with requiresSketch=true.
                let counts = null;
                if (isCandlesOrder(o)) {
                    counts = getOrderCupTotals(o);
                } else if (typeInfo?.requiresSketch) {
                    counts = getOrderSketchTotals(o);
                }
                if (!counts) continue;
                total += counts.total;
                selected += counts.selected;
                ready += counts.ready;
            }
            return { selected, ready, total };
        }

        function applyFilters() {
            checkAlerts();
            const type = document.getElementById('typeFilter').value;
            const instructor = document.getElementById('instructorFilter').value;
            const onlyMissingSketches = document.getElementById('missingSketchesFilter').checked;
            showCancelledOrders = document.getElementById('showCancelledOrdersFilter').checked;
            const clearBtn = document.getElementById('clearFiltersBtn');

            let filtered = mockWorkshops;

            if (__wdSearchActive) {
                // Global order search (see onSearchInputChange) narrows the table
                // to exactly the matched workshops, bypassing the date-range /
                // "show all orders" safety net below entirely.
                filtered = filtered.filter(w => __wdSearchWorkshopIds.has(w.id));
            } else {
                // Safety net: main table shows only workshops with CMS orders by default.
                if (!showAllOrders) {
                    filtered = filtered.filter(w => (w.groupsCount || 0) > 0);
                } else {
                    filtered = filtered.filter(w => (w.allGroupsCount || w.groupsCount || 0) > 0);
                }
                // Workshops merged in purely for the "איסוף פריטים" tab (see
                // loadPickupQueueTab) belong to that tab only — never the main table.
                if (__wdPickupMergedWorkshopIds.size) {
                    filtered = filtered.filter(w => !__wdPickupMergedWorkshopIds.has(w.id));
                }
                if (shouldHidePassedWorkshops()) {
                    filtered = filtered.filter(isWorkshopStillOnTable);
                }
            }

            if (isAlertFilterActive) {
                filtered = filtered.filter(w => w.hasAlert || w.hasNotReadyAlert);
            }
            if (type) {
                filtered = filtered.filter(w => (workshopTypes[w.type]?.filterAs || w.type) === type || w.eventTag?.type === type);
            }
            if (instructor) {
                filtered = filtered.filter(w => w.instructors.includes(instructor));
            }
            if (onlyMissingSketches) {
                filtered = filtered.filter(w => {
                    const typeInfo = workshopTypes[w.type];
                    const isCups = isCandlesWorkshop(w.id);
                    if (!isCups && !typeInfo?.requiresSketch) return false;
                    const { selected, ready, total } = calcWorkshopSketchProgress(w.id);
                    if (isCups) return selected < total;
                    return selected < total || ready < total;
                });
            }

            // Nearest date/time first (backend already sorts, this keeps it stable after client-side filtering).
            filtered = filtered.slice().sort((a, b) => {
                if (a.startTimestamp == null) return 1;
                if (b.startTimestamp == null) return -1;
                return a.startTimestamp - b.startTimestamp;
            });

            if (__wdSearchActive || type || instructor || onlyMissingSketches || isAlertFilterActive
                || !isDefaultDateRange() || showPastWorkshops) {
                clearBtn.classList.remove('hidden');
            } else {
                clearBtn.classList.add('hidden');
            }

            const timeStatuses = computeWorkshopTimeStatuses(filtered);
            renderWorkshopsTable(filtered, timeStatuses);
        }

        /** Expands/collapses the filters panel body on mobile (hidden by default there via CSS; no-op/invisible button on desktop). */
        function toggleFiltersPanel() {
            const body = document.getElementById('wdFiltersBody');
            const icon = document.getElementById('wdFiltersToggleIcon');
            if (!body) return;
            const isOpen = body.classList.toggle('wd-filters-open');
            if (icon) icon.className = isOpen ? 'ph ph-caret-up' : 'ph ph-caret-down';
        }

        function clearFilters() {
            __wdCurrentPage = 1;
            document.getElementById('searchInput').value = '';
            if (__wdSearchDebounceTimer) {
                clearTimeout(__wdSearchDebounceTimer);
                __wdSearchDebounceTimer = null;
            }
            exitOrderSearch();
            document.getElementById('typeFilter').value = '';
            document.getElementById('instructorFilter').value = '';
            document.getElementById('missingSketchesFilter').checked = false;
            document.getElementById('showCancelledOrdersFilter').checked = false;
            if (isAlertFilterActive) toggleAlertFilter();

            const wasDefaultRange = isDefaultDateRange();
            const wasShowAllOrders = showAllOrders;
            const wasShowPastWorkshops = showPastWorkshops;
            showPastWorkshops = false;
            const showPastWorkshopsCheckbox = document.getElementById('showPastWorkshopsFilter');
            if (showPastWorkshopsCheckbox) showPastWorkshopsCheckbox.checked = false;
            initDateRangeFilter();
            showAllOrders = false;
            const showAllOrdersCheckbox = document.getElementById('showAllOrdersToggle');
            if (showAllOrdersCheckbox) showAllOrdersCheckbox.checked = false;

            applyFilters();

            // Only the server-side filters (date range / include-all-orders)
            // require a fresh fetch — everything else is filtered client-side above.
            if (!wasDefaultRange || wasShowAllOrders || wasShowPastWorkshops) {
                triggerFilterRefresh();
            }
        }

        function renderWorkshopsTable(allFilteredWorkshops, timeStatuses) {
            const tbody = document.getElementById('workshopsTableBody');
            tbody.innerHTML = '';
            document.getElementById('workshopsCount').innerText = `מציג ${allFilteredWorkshops.length} סדנאות`;

            if(allFilteredWorkshops.length === 0) {
                tbody.innerHTML = `<tr><td colspan="5" class="px-6 py-12 text-center text-gray-500 font-medium">לא נמצאו סדנאות התואמות לחיפוש.</td></tr>`;
                __wdRenderPagination(0, 0);
                return;
            }

            const totalPages = Math.max(1, Math.ceil(allFilteredWorkshops.length / __wdPageSize));
            if (__wdCurrentPage > totalPages) __wdCurrentPage = totalPages;
            if (__wdCurrentPage < 1) __wdCurrentPage = 1;

            const pageStart = (__wdCurrentPage - 1) * __wdPageSize;
            const workshops = allFilteredWorkshops.slice(pageStart, pageStart + __wdPageSize);

            workshops.forEach(w => {
                const typeInfo = workshopTypeOf(w);
                
                // Instructors badge list generation — compact: one name badge +
                // a single "+N" badge (hover shows the rest) for any additional staff.
                const escInstructor = (v) => String(v ?? '')
                    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
                const instructorLabel = (name) => escInstructor([name, w.instructorEmoji?.[name]].filter(Boolean).join(' '));
                let instructorsHtml = '';
                if (w.instructors && w.instructors.length > 0) {
                    const firstInstructor = w.instructors[0];
                    instructorsHtml += `<span class="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded text-xs border border-emerald-200 font-semibold whitespace-nowrap">${instructorLabel(firstInstructor)}</span>`;

                    if (w.instructors.length > 1) {
                        const extraCount = w.instructors.length - 1;
                        const extraNames = w.instructors.slice(1).map(instructorLabel).join(', ');
                        const tooltipId = `instructors-tooltip-${w.id}`;
                        instructorsHtml += `
                            <div class="relative inline-block">
                                <span onclick="toggleInstructorsTooltip(event, '${tooltipId}')" class="bg-gray-100 text-gray-600 px-2 py-0.5 rounded text-xs border border-gray-200 cursor-pointer font-semibold hover:bg-gray-200">
                                    +${extraCount}
                                </span>
                                <div id="${tooltipId}" onclick="event.stopPropagation()" class="absolute bottom-full right-1/2 translate-x-1/2 mb-2 hidden bg-gray-900 text-white text-[11px] rounded py-1 px-2.5 z-20 whitespace-nowrap shadow-lg">
                                    ${extraNames}
                                </div>
                            </div>
                        `;
                    }
                } else {
                    instructorsHtml = `<span class="text-xs text-gray-400 font-medium">לא הוגדר</span>`;
                }

                // Calculate Capacity Colors — currentCapacity is the REAL Wix Bookings headcount
                // (includes legacy/non-CMS bookings); cmsCapacity only counts WorkshopOrders CMS
                // records. Default view shows the CMS-only number, matching the orders list below.
                const displayCapacity = showAllOrders ? w.currentCapacity : (typeof w.cmsCapacity === 'number' ? w.cmsCapacity : w.currentCapacity);
                const availableSpots = w.maxCapacity - displayCapacity;
                let capacityColor = 'text-green-600 font-bold'; 
                if (availableSpots === 0) capacityColor = 'text-red-600 font-bold';
                else if (availableSpots <= 2) capacityColor = 'text-orange-500 font-bold';

                // Groups count — active CMS orders only (cancelled bookings excluded).
                const groupsCount = getVisibleOrders()
                    .filter(o => o.workshopId === w.id && o.orderStatus !== 'cancelled')
                    .reduce((sum, o) => {
                        if (o.selectionMode === 'participants' && (o.participantGroups || []).length > 0) {
                            return sum + o.participantGroups.length;
                        }
                        return sum + 1;
                    }, 0);
                const groupsLabel = groupsCount === 1 ? 'קבוצה' : 'קבוצות';
                const groupsHtml = `<div class="text-xs text-gray-500 font-medium flex items-center gap-1 mt-0.5"><i class="ph ph-users-three text-gray-400"></i> ${groupsCount} ${groupsLabel}</div>`;

                // Self check-in — "X/Y הגיעו" per workshop (backend/checkinService.web.js).
                const totalActiveOrders = getVisibleOrders().filter(o => o.workshopId === w.id && o.orderStatus !== 'cancelled').length;
                const checkedInCount = w.checkedInCount || 0;
                const checkinWorkshopHtml = totalActiveOrders > 0
                    ? `<div class="text-xs font-semibold flex items-center gap-1 mt-1 ${checkedInCount >= totalActiveOrders ? 'text-emerald-600' : 'text-gray-500'}"><i class="ph-fill ph-check-circle"></i> ${checkedInCount}/${totalActiveOrders} הגיעו</div>`
                    : '';

                const isCupsWs = isCandlesWorkshop(w.id);
                let progressHtml = '<span class="text-xs text-gray-400 font-medium">לא נדרש</span>';
                if (isCupsWs) {
                    const { selected, total } = calcWorkshopSketchProgress(w.id);
                    progressHtml = total > 0
                        ? buildCupProgressBarHtml(selected, total)
                        : '<span class="text-xs text-gray-400 font-medium">—</span>';
                } else if (typeInfo.requiresSketch) {
                    const { selected, ready, total } = calcWorkshopSketchProgress(w.id);
                    progressHtml = total > 0
                        ? buildSketchProgressBarsHtml(selected, ready, total)
                        : '<span class="text-xs text-gray-400 font-medium">—</span>';
                }

                const alertTags = [];
                if (w.hasAlert) alertTags.push(buildSketchAlertBadge('missing', w.isUrgent, isCupsWs));
                if (w.hasNotReadyAlert) alertTags.push(buildSketchAlertBadge('notReady', w.isUrgent));
                const alertHtml = alertTags.length
                    ? `<div class="mt-2 flex flex-col items-start gap-1">${alertTags.join('')}</div>`
                    : '';

                const timeStatus = (timeStatuses && timeStatuses[w.id]) || null;
                const timeStatusHtml = buildWorkshopTimeStatusBadge(timeStatus);

                const tr = document.createElement('tr');
                let rowClass = 'wd-ws-row hover:bg-gray-50/80 cursor-pointer transition-colors group';
                if (timeStatus === 'live') rowClass += ' wd-ws-row-live';
                else if (timeStatus === 'ended') rowClass += ' wd-ws-row-ended';
                tr.className = rowClass;
                tr.onclick = () => openSidePanel(w.id);
                
                tr.innerHTML = `
                    <td class="px-6 py-4 whitespace-nowrap" data-label="תאריך ושעות">
                        <div class="flex flex-col items-start">
                            <span class="text-sm font-bold text-gray-900">${w.date}</span>
                            <span class="text-[11px] text-gray-400">${hebrewWeekdayLabel(w.date)}</span>
                            <span class="text-xs text-gray-500 flex items-center gap-1 mt-0.5"><i class="ph ph-clock"></i> ${w.time} - ${w.endTime}</span>
                            ${timeStatusHtml}
                        </div>
                    </td>
                    <td class="px-6 py-4 whitespace-nowrap" data-label="סוג סדנה">
                        <div class="flex flex-col items-start gap-1">
                            <span class="px-2.5 py-1 rounded-md text-sm font-bold" style="${colorHexToBadgeStyle(typeInfo.colorHex)}">${escapeHtml(w.isQuote ? quoteTypeLabel(w) : typeInfo.title)}</span>
                            ${eventTagBadgeHtml(w.eventTag)}
                            ${w.outsideStudio ? '<span class="bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded text-[10px] font-bold border border-amber-200">מחוץ לסטודיו</span>' : ''}
                            ${alertHtml}
                        </div>
                    </td>
                    <td class="px-6 py-4 whitespace-nowrap" data-label="צוות מדריכים">
                        <div class="flex items-center gap-1.5 flex-wrap w-44">${instructorsHtml}</div>
                    </td>
                    <td class="px-6 py-4 whitespace-nowrap" data-label="תפוסה וקבוצות">
                        <div class="flex flex-col items-start">
                            <div class="flex items-center gap-1.5 text-sm ${capacityColor}">
                                <i class="ph-fill ph-users"></i>
                                <span>${displayCapacity} / ${w.maxCapacity}</span>
                            </div>
                            ${groupsHtml}
                            ${checkinWorkshopHtml}
                        </div>
                    </td>
                    <td class="px-6 py-4 whitespace-nowrap text-center" data-label="התקדמות סקיצות">
                        ${progressHtml}
                    </td>
                `;
                tbody.appendChild(tr);
            });

            __wdRenderPagination(allFilteredWorkshops.length, totalPages);
        }

        /** Updates the pagination bar (info text + prev/next state) below the workshops table. */
        function __wdRenderPagination(totalCount, totalPages) {
            const bar = document.getElementById('workshopsPagination');
            const info = document.getElementById('paginationInfo');
            const pageLabel = document.getElementById('paginationPageLabel');
            const prevBtn = document.getElementById('paginationPrevBtn');
            const nextBtn = document.getElementById('paginationNextBtn');
            if (!bar || !info || !pageLabel || !prevBtn || !nextBtn) return;

            if (totalCount <= __wdPageSize) {
                bar.classList.add('hidden');
                return;
            }
            bar.classList.remove('hidden');

            const pageStart = (__wdCurrentPage - 1) * __wdPageSize + 1;
            const pageEnd = Math.min(__wdCurrentPage * __wdPageSize, totalCount);
            info.innerText = `מציג ${pageStart}-${pageEnd} מתוך ${totalCount} סדנאות`;
            pageLabel.innerText = `עמוד ${__wdCurrentPage} מתוך ${totalPages}`;
            prevBtn.disabled = __wdCurrentPage <= 1;
            nextBtn.disabled = __wdCurrentPage >= totalPages;
        }

        /** delta: -1/+1 to move relative to the current page (called from inline onclick, which runs in global scope). */
        function __wdGoToPage(delta) {
            __wdCurrentPage += delta;
            applyFilters();
        }

        // --- SIDE PANEL & ORDERS ACCORDION ---

        // Set when the panel is opened from the pickup tab, so it shows that one
        // order instead of every order booked into the same workshop.
        let __wdSidePanelOnlyOrderId = null;

        function openSidePanel(id, onlyOrderId) {
            currentWorkshopId = id;
            __wdSidePanelOnlyOrderId = onlyOrderId || null;
            const w = mockWorkshops.find(x => x.id === id);
            const typeInfo = workshopTypeOf(w);
            const wOrders = getVisibleOrders().filter(o => o.workshopId === id && (!onlyOrderId || o.id === onlyOrderId));
            console.warn('🏫 [workshops-dashboard] Opened workshop:', w);
            console.warn(`📋 [workshops-dashboard] Orders for workshop ${id} (${wOrders.length}):`, wOrders);

            // Update Header
            document.getElementById('spTitle').innerText = w.title;
            const tagEl = document.getElementById('spTag');
            tagEl.innerText = `${w.isQuote ? quoteTypeLabel(w) : typeInfo.title}${w.eventTag ? ` · ${w.eventTag.label}` : ''}${w.outsideStudio ? ' · מחוץ לסטודיו' : ''}`;
            tagEl.className = 'px-2.5 py-1 rounded-md text-xs font-semibold';
            tagEl.setAttribute('style', colorHexToBadgeStyle(typeInfo.colorHex));
            document.getElementById('spDate').innerText = w.date;
            document.getElementById('spTime').innerText = `${w.time} - ${w.endTime}`;
            const spDisplayCapacity = showAllOrders ? w.currentCapacity : (typeof w.cmsCapacity === 'number' ? w.cmsCapacity : w.currentCapacity);
            document.getElementById('spCapacity').innerText = `${spDisplayCapacity}/${w.maxCapacity} משתתפים`;

            // Column headers adapt to the workshop's tracked item (sketches vs cups).
            const isCupsWs = isCandlesWorkshop(w.id);
            const progressHeader = document.getElementById('spProgressHeader');
            const itemsHeader = document.getElementById('spItemsHeader');
            if (progressHeader) progressHeader.innerText = isCupsWs ? 'התקדמות כוסות' : 'התקדמות סקיצות';
            if (itemsHeader) itemsHeader.innerText = isCupsWs ? 'כוסות' : 'סקיצות';

            renderOrdersTable(w.id, typeInfo.requiresSketch);
            requestPromoCouponTags(wOrders);

            // Show Panel
            const overlay = document.getElementById('sidePanelOverlay');
            const panel = document.getElementById('sidePanel');
            overlay.classList.remove('hidden');
            setTimeout(() => overlay.classList.remove('opacity-0'), 10);
            panel.classList.remove('-translate-x-full');
        }

        function closeSidePanel() {
            __wdSidePanelOnlyOrderId = null;
            const overlay = document.getElementById('sidePanelOverlay');
            const panel = document.getElementById('sidePanel');
            panel.classList.add('-translate-x-full');
            overlay.classList.add('opacity-0');
            setTimeout(() => overlay.classList.add('hidden'), 300);
        }

        function toggleOrderDetails(orderId, event) {
            // Prevent toggle when clicking actions like Whatsapp or dropdowns
            if (event && (event.target.closest('button') || event.target.tagName === 'SELECT')) return; 
            
            const row = document.getElementById(`detail-${orderId}`);
            const icon = document.getElementById(`icon-${orderId}`);
            
            if (row) {
                if (row.classList.contains('hidden')) {
                    row.classList.remove('hidden');
                    icon.classList.add('-rotate-90');
                } else {
                    row.classList.add('hidden');
                    icon.classList.remove('-rotate-90');
                }
            }
        }

        function toggleInlineLogs(orderId, totalCount) {
            const wrapper = document.getElementById(`inline-logs-wrapper-${orderId}`);
            const fade = document.getElementById(`inline-logs-fade-${orderId}`);
            const btn = document.getElementById(`inline-logs-btn-${orderId}`);
            
            if (wrapper.classList.contains('max-h-[75px]')) {
                wrapper.classList.remove('max-h-[75px]', 'overflow-hidden');
                wrapper.classList.add('max-h-[200px]', 'overflow-y-auto');
                if(fade) fade.style.opacity = '0';
                btn.innerHTML = '<i class="ph ph-caret-up"></i> סגור';
            } else {
                wrapper.classList.add('max-h-[75px]', 'overflow-hidden');
                wrapper.classList.remove('max-h-[200px]', 'overflow-y-auto');
                if(fade) fade.style.opacity = '1';
                btn.innerHTML = `<i class="ph ph-caret-down"></i> הצג הכל (${totalCount})`;
                wrapper.scrollTop = 0;
            }
        }

        function renderOrdersTable(workshopId, requiresSketch) {
            const tbody = document.getElementById('ordersTableBody');
            tbody.innerHTML = '';
            const orders = getVisibleOrders()
                .filter(o => o.workshopId === workshopId && (showCancelledOrders || o.orderStatus !== 'cancelled'))
                .filter(o => !__wdSidePanelOnlyOrderId || o.id === __wdSidePanelOnlyOrderId)
                .slice()
                .sort((a, b) => (b.quantity || 0) - (a.quantity || 0));

            if(orders.length === 0) {
                tbody.innerHTML = `<tr><td colspan="3" class="px-8 py-16 text-center text-gray-500">אין הזמנות לסדנה זו.</td></tr>`;
                return;
            }

            const canSendWhatsApp = hasDashboardPermission('sendWhatsApp');
            const canEditSketchStatus = hasDashboardPermission('editSketchStatus');
            const canRejectSketchStatus = hasDashboardPermission('rejectSketchStatus');
            const canManagePickup = hasDashboardPermission('sendWhatsApp');
            const pickupWorkshopRow = mockWorkshops.find(w => w.id === workshopId);
            const pickupWorkshopEnded = !!pickupWorkshopRow && Date.now() >= getWorkshopEndTimestamp(pickupWorkshopRow);

            orders.forEach(o => {
                const isCancelled = o.orderStatus === 'cancelled';
                const isLegacy = !!o.isLegacyOrder;
                const opacityClass = isCancelled ? 'opacity-50 grayscale bg-gray-50/50' : '';
                const groupName = o.organizerName || 'ללא שם';
                const groupPhone = o.organizerPhone || '—';
                const groupEmail = o.organizerEmail || '—';
                const legacyBadge = isLegacy
                    ? `<span class="bg-gray-200 text-gray-600 px-1.5 py-0.5 rounded text-[10px] font-bold border border-gray-300 whitespace-nowrap" title="הזמנה שנעשתה מחוץ למערכת החדשה - ללא מעקב סקיצות/הערות">הזמנה ישנה</span>`
                    : '';
                // Self check-in (backend/checkinService.web.js) — null until the customer completes the QR/OTP flow at the studio.
                const checkinBadge = o.checkedInAt
                    ? `<span class="bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded text-[10px] font-bold border border-emerald-200 whitespace-nowrap flex items-center gap-1" title="נרשם צ'ק-אין"><i class="ph-fill ph-check-circle"></i> הגיע/ה ${new Date(o.checkedInAt).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}</span>`
                    : '';
                const isCandles = isCandlesOrder(o);
                const isCeramics = o?.workshopType === 'ceramics';
                // Pickup ("מוכן לאיסוף" / "פריט נאסף") applies to tufting rugs and
                // ceramics pieces only — candles orders have no per-item pickup flow.
                const supportsPickup = !isCandles && !isLegacy && !o.quoteDetails;
                const pickupSummary = supportsPickup ? getPickupSummary(o) : null;
                let pickupBtnClass = 'bg-gray-50 text-gray-400 border-gray-200';
                if (pickupSummary && pickupSummary.total > 0) {
                    if (pickupSummary.collected === pickupSummary.total) {
                        pickupBtnClass = 'bg-emerald-50 text-emerald-600 border-emerald-200 hover:bg-emerald-500 hover:text-white';
                    } else if (pickupSummary.ready > 0) {
                        pickupBtnClass = 'bg-amber-50 text-amber-600 border-amber-200 hover:bg-amber-500 hover:text-white';
                    } else {
                        pickupBtnClass = 'bg-gray-50 text-gray-500 border-gray-200 hover:bg-gray-400 hover:text-white';
                    }
                }
                const pickupClickable = canManagePickup && !isCancelled && pickupWorkshopEnded;
                const pickupTitle = pickupWorkshopEnded
                    ? 'מוכן לאיסוף / פריט נאסף'
                    : 'ניתן לסמן פריט מוכן לאיסוף רק לאחר שהסדנה הסתיימה';
                const pickupBtnHtml = supportsPickup ? `
                    <button onclick="openPickupModal('${o.id}')" class="relative w-9 h-9 flex items-center justify-center rounded-full ${pickupBtnClass} transition-all shadow-sm border shrink-0 ${!pickupClickable ? 'pointer-events-none opacity-40' : ''}" title="${pickupTitle}">
                        <i class="ph-fill ph-package text-xl"></i>
                        ${pickupSummary && pickupSummary.ready > 0 ? `<span class="absolute -top-1 -left-1 w-4 h-4 bg-amber-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center border border-white">${pickupSummary.ready}</span>` : ''}
                    </button>` : '';
                const unitWord = isCandles ? 'נרות' : isCeramics ? 'כלים' : 'שטיחים';
                const adultsWord = isCeramics ? 'משתתפים' : 'מבוגרים';
                // Clear breakdown: adults / children (if any) / total rugs needed —
                // replaces the ambiguous "x{quantity} משתתפים" single number.
                const groupBreakdownHtml = o.quoteDetails ? `
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="bg-purple-50 text-purple-700 border border-purple-200 px-1.5 py-0.5 rounded text-[10px] font-bold">${o.children || 0} ילדים</span>
                        <span class="bg-indigo-50 text-indigo-700 border border-indigo-200 px-1.5 py-0.5 rounded text-[10px] font-bold">${o.adults || 0} מלווים</span>
                    </div>` : `
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="bg-indigo-50 text-indigo-700 border border-indigo-200 px-1.5 py-0.5 rounded text-[10px] font-bold flex items-center gap-1" title="${adultsWord}">
                            <i class="ph-fill ph-user"></i>${o.adults || 0} ${adultsWord}
                        </span>
                        ${(o.children || 0) > 0 ? `
                        <span class="bg-purple-50 text-purple-700 border border-purple-200 px-1.5 py-0.5 rounded text-[10px] font-bold flex items-center gap-1" title="ילדים">
                            <i class="ph-fill ph-baby"></i>${o.children} ילדים
                        </span>` : ''}
                        <span class="bg-teal-50 text-teal-700 border border-teal-200 px-1.5 py-0.5 rounded text-[10px] font-bold flex items-center gap-1" title="סה״כ ${unitWord} לקבוצה">
                            <i class="ph-fill ph-squares-four"></i>${o.rugCount || 0} ${unitWord}
                        </span>
                    </div>`;
                
                let readyCount = 0;
                let totalSketches = 0;
                let selectedCount = 0;
                let orderAlertsHtml = '';
                let progressHtml = isLegacy
                    ? '<span class="text-xs text-gray-400">ללא מעקב</span>'
                    : '<span class="text-xs text-gray-400">לא נדרש</span>';

                if (!isLegacy && isCancelled && (isCandles || requiresSketch)) {
                    progressHtml = '<span class="text-xs text-gray-400">הזמנה מבוטלת</span>';
                } else if (!isLegacy && isCandles) {
                    // Candles order: single cups bar, no readiness tracking, no sketch wording.
                    const cupTotals = getOrderCupTotals(o);
                    if (cupTotals.total > 0) {
                        orderAlertsHtml = cupTotals.hasMissing
                            ? `<div class="flex flex-wrap items-center gap-1.5 mt-1.5">${buildSketchAlertBadge('missing', false, true)}</div>`
                            : '';
                        progressHtml = buildCupProgressBarHtml(
                            cupTotals.selected,
                            cupTotals.total,
                            { widthClass: 'w-36', barHeight: 'h-1.5', innerBarHeight: 'h-1.5' }
                        );
                    }
                } else if (!isLegacy && requiresSketch) {
                    const sketchTotals = getOrderSketchTotals(o);
                    totalSketches = sketchTotals.total;
                    readyCount = sketchTotals.ready;
                    selectedCount = sketchTotals.selected;

                    if (totalSketches > 0) {
                        const orderAlertTags = [];
                        if (sketchTotals.hasMissing) orderAlertTags.push(buildSketchAlertBadge('missing', false));
                        if (sketchTotals.hasNotReady) orderAlertTags.push(buildSketchAlertBadge('notReady', false));
                        orderAlertsHtml = orderAlertTags.length
                            ? `<div class="flex flex-wrap items-center gap-1.5 mt-1.5">${orderAlertTags.join('')}</div>`
                            : '';

                        progressHtml = buildSketchProgressBarsHtml(
                            selectedCount,
                            readyCount,
                            totalSketches,
                            { widthClass: 'w-36', barHeight: 'h-1.5', innerBarHeight: 'h-1.5', gapClass: 'gap-1.5' }
                        );
                    }
                }

                let stackedSketchesHtml = '';
                if (!isLegacy && !isCandles && requiresSketch && o.sketches && o.sketches.length > 0) {
                    stackedSketchesHtml = '<div class="flex items-center justify-end -space-x-4 space-x-reverse opacity-90 group-hover:opacity-100 transition-opacity" dir="rtl">';
                    const displayLimit = 5;
                    const sortedStackSketches = sortSketchesByRugIndex(o.sketches);
                    const totalSketchesCount = sortedStackSketches.length;
                    
                    sortedStackSketches.slice(0, displayLimit).forEach((s, idx) => {
                        const isLastInLimit = (idx === displayLimit - 1 && totalSketchesCount > displayLimit);
                        const imgSrc = s.img || 'https://placehold.co/100x100/F3F4F6/9CA3AF?text=-';
                        
                        if (isLastInLimit) {
                            stackedSketchesHtml += `
                                <div class="relative w-11 h-11 rounded-lg border-2 border-white shadow-sm overflow-hidden bg-white" style="z-index: ${10-idx}">
                                    <img src="${imgSrc}" class="wd-sketch-thumb w-full h-full object-contain bg-white">
                                    <div class="absolute inset-0 bg-white/80 flex items-center justify-center backdrop-blur-[1px]">
                                        <div class="flex items-center text-gray-900">
                                            <i class="ph ph-plus text-[10px] font-bold"></i><span class="text-sm font-bold leading-none">${totalSketchesCount}</span>
                                        </div>
                                    </div>
                                </div>`;
                        } else {
                            stackedSketchesHtml += `
                                <div class="relative w-11 h-11 rounded-lg border-2 border-white shadow-sm overflow-hidden bg-white" style="z-index: ${10-idx}">
                                    <img src="${imgSrc}" class="wd-sketch-thumb w-full h-full object-contain bg-white">
                                </div>`;
                        }
                    });
                    stackedSketchesHtml += '</div>';
                } else if (!isLegacy && isCandles) {
                    const cups = expandCupSelections(o);
                    if (cups.length > 0) {
                        stackedSketchesHtml = '<div class="flex items-center justify-end -space-x-4 space-x-reverse opacity-90 group-hover:opacity-100 transition-opacity" dir="rtl">';
                        const displayLimit = 5;
                        cups.slice(0, displayLimit).forEach((cup, idx) => {
                            const isLastInLimit = (idx === displayLimit - 1 && cups.length > displayLimit);
                            const imgSrc = cup.img || 'https://placehold.co/100x100/F3F4F6/9CA3AF?text=-';
                            if (isLastInLimit) {
                                stackedSketchesHtml += `
                                    <div class="relative w-11 h-11 rounded-lg border-2 border-white shadow-sm overflow-hidden" style="z-index: ${10-idx}">
                                        <img src="${imgSrc}" class="w-full h-full object-cover">
                                        <div class="absolute inset-0 bg-white/80 flex items-center justify-center backdrop-blur-[1px]">
                                            <div class="flex items-center text-gray-900">
                                                <i class="ph ph-plus text-[10px] font-bold"></i><span class="text-sm font-bold leading-none">${cups.length}</span>
                                            </div>
                                        </div>
                                    </div>`;
                            } else {
                                stackedSketchesHtml += `
                                    <div class="relative w-11 h-11 rounded-lg border-2 border-white shadow-sm overflow-hidden" style="z-index: ${10-idx}">
                                        <img src="${imgSrc}" class="w-full h-full object-cover">
                                    </div>`;
                            }
                        });
                        stackedSketchesHtml += '</div>';
                    } else {
                        stackedSketchesHtml = '<span class="text-xs text-gray-400">-</span>';
                    }
                } else if (!isLegacy && isCeramics) {
                    const pieces = getPickupItemCatalog(o).filter((p) => p.img);
                    if (pieces.length) {
                        stackedSketchesHtml = '<div class="flex items-center justify-end -space-x-4 space-x-reverse opacity-90" dir="rtl">';
                        pieces.slice(0, 5).forEach((piece, idx) => {
                            stackedSketchesHtml += `<div class="relative w-11 h-11 rounded-lg border-2 border-white shadow-sm overflow-hidden" style="z-index:${10 - idx}"><img src="${String(piece.img).replace(/"/g, '&quot;')}" class="w-full h-full object-cover"></div>`;
                        });
                        stackedSketchesHtml += '</div>';
                    } else {
                        stackedSketchesHtml = '<span class="text-xs text-gray-400">-</span>';
                    }
                } else {
                    stackedSketchesHtml = '<span class="text-xs text-gray-400">-</span>';
                }

                const tr = document.createElement('tr');
                tr.className = `wd-order-row hover:bg-gray-50 transition-colors cursor-pointer group ${opacityClass}`;
                tr.onclick = (e) => toggleOrderDetails(o.id, e);
                tr.innerHTML = `
                    <td class="px-8 py-4" data-label="לקוח ופרטים">
                        <div class="flex items-start gap-4">
                            <div class="text-gray-400 transition-transform duration-300 mt-0.5" id="icon-${o.id}"><i class="ph-bold ph-caret-left"></i></div>
                            <div class="flex flex-col">
                                <div class="font-bold text-gray-900 text-sm flex items-center gap-2 flex-wrap">
                                    ${groupName}
                                    ${orderSourceBadgeHtml(o)}
                                    ${buildCustomerOrderLinkHtml(o)}
                                    ${legacyBadge}
                                    ${eventTagBadgeHtml(o.eventTag)}
                                    ${o.quoteDetails ? `<span class="bg-pink-100 text-pink-700 px-1.5 py-0.5 rounded text-[10px] font-bold border border-pink-200">${escapeHtml(o.quoteDetails.tag)}</span>` : ''}
                                    ${o.quoteDetails?.outsideStudio ? '<span class="bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded text-[10px] font-bold border border-amber-200">מחוץ לסטודיו</span>' : ''}
                                    ${checkinBadge}
                                    ${isCancelled ? '<span class="bg-red-100 text-red-600 px-2 py-0.5 rounded-md text-[10px] font-bold">בוטל</span>' : ''}
                                </div>
                                ${buildPromoCouponSlotHtml(o)}
                                <div class="text-xs text-gray-500 mt-1 flex gap-3 font-medium">
                                    <span><i class="ph ph-phone mr-1"></i>${groupPhone}</span>
                                    <span><i class="ph ph-envelope-simple mr-1"></i>${groupEmail}</span>
                                </div>
                                <div class="mt-1.5">${groupBreakdownHtml}</div>
                                ${buildPaymentSummaryHtml(o)}
                                ${buildEcomOrderLinkHtml(o)}
                                ${orderAlertsHtml}
                                ${buildOrderDebugTriggerHtml(o)}
                            </div>
                        </div>
                    </td>
                    <td class="px-6 py-4" data-label="התקדמות סקיצות">${progressHtml}</td>
                    <td class="px-8 py-4 text-left" data-label="סקיצות">
                        <div class="flex items-center justify-end gap-3 ${isCancelled?'pointer-events-none opacity-50':''}">
                            <button onclick="openWaModal('${o.id}')" class="w-9 h-9 flex items-center justify-center rounded-full bg-green-50 text-green-600 hover:bg-green-500 hover:text-white transition-all shadow-sm border border-green-200 shrink-0 ${!canSendWhatsApp?'pointer-events-none opacity-40':''}" title="שלח הודעה ללקוח">
                                <i class="ph-fill ph-whatsapp-logo text-xl"></i>
                            </button>
                            ${o.checkedInAt && hasDashboardPermission('manageOrdersSystem') ? `
                            <button onclick="reprintCheckinReceipts('${o.id}', event)" class="w-9 h-9 flex items-center justify-center rounded-full bg-amber-50 text-amber-600 hover:bg-amber-500 hover:text-white transition-all shadow-sm border border-amber-200 shrink-0" title="הדפסה מחדש של קבלות הצ'ק-אין">
                                <i class="ph-fill ph-printer text-xl"></i>
                            </button>` : ''}
                            ${pickupBtnHtml}
                            ${stackedSketchesHtml}
                        </div>
                    </td>
                `;
                tbody.appendChild(tr);

                const detailTr = document.createElement('tr');
                detailTr.id = `detail-${o.id}`;
                detailTr.className = `hidden bg-gray-50/60 border-t border-gray-100 shadow-inner ${opacityClass}`;
                
                let innerContent = '';
                
                // 1. Sketches Carousel
                let sketchesHtml = '';
                const orderSketchTotals = getOrderSketchTotals(o);
                if (o.quoteDetails && !o.quoteDetails.attachKind) {
                    sketchesHtml = buildQuoteDetailsHtml(o);
                } else if (requiresSketch && !isLegacy && !isCandles && !isCeramics && orderSketchTotals.total > 0) {
                    const existingSketches = sortSketchesByRugIndex(o.sketches || []);
                    sketchesHtml = `
                        <div class="px-8 pt-5 pb-2 w-full">
                            <div class="flex justify-between items-center mb-4 gap-3">
                                <h4 class="text-sm font-bold text-gray-800">סקיצות להכנה: <span class="text-gray-500 font-medium">${orderSketchTotals.selected}/${orderSketchTotals.total} נבחרו · ${orderSketchTotals.ready}/${orderSketchTotals.total} ${getReadyProgressLabel(orderSketchTotals.total)}</span></h4>
                                <div class="flex items-center gap-2">
                                    ${(!isCancelled && hasDashboardPermission('editSketchStatus'))
                                        ? `<button type="button" onclick="openOrderSketchUpload('${o.id}', event)" class="px-3 py-1.5 text-xs font-bold rounded-lg border border-purple-300 bg-purple-600 text-white hover:bg-purple-700 transition-colors flex items-center gap-1.5"><i class="ph ph-upload-simple"></i>העלאת סקיצה</button>`
                                        : ''}
                                    <div class="flex items-center gap-2" dir="ltr">
                                    <button onclick="scrollCarousel('${o.id}', -256, event)" class="bg-white shadow-sm border border-gray-200 rounded-full w-8 h-8 flex items-center justify-center text-gray-600 hover:text-primary hover:bg-gray-50 transition-all"><i class="ph-bold ph-caret-left text-sm"></i></button>
                                    <button onclick="scrollCarousel('${o.id}', 256, event)" class="bg-white shadow-sm border border-gray-200 rounded-full w-8 h-8 flex items-center justify-center text-gray-600 hover:text-primary hover:bg-gray-50 transition-all"><i class="ph-bold ph-caret-right text-sm"></i></button>
                                    </div>
                                </div>
                            </div>
                            <div id="carousel-${o.id}" class="flex gap-4 overflow-x-auto items-start hide-scrollbar snap-x snap-mandatory pb-4 w-full" style="scroll-behavior: smooth;">`;
                    
                    existingSketches.forEach((s, idx) => {
                        const statusColors = {
                            'מוכנה': 'bg-green-100 text-green-700 border-green-200',
                            'מוכנה לאיסוף': 'bg-amber-100 text-amber-800 border-amber-300',
                            'ממתינה לאיסוף': 'bg-sky-100 text-sky-800 border-sky-200',
                            'נאסף ביום הסדנה': 'bg-emerald-100 text-emerald-800 border-emerald-200',
                            'בהכנה': 'bg-orange-100 text-orange-700 border-orange-200',
                            'פתוח לשינויים': 'bg-gray-100 text-gray-700 border-gray-200',
                            'לא מאושרת לביצוע': 'bg-red-100 text-red-700 border-red-300 font-bold'
                        };
                        const pickupItem = (o.pickupItems || []).find(pi => pi.key === `sketch:${s.id}`);
                        const collectedOnWorkshopDay = s.status === 'נאסף ביום הסדנה' || pickupItem?.collectedVia === 'workshop_day';
                        const sketchCollected = !collectedOnWorkshopDay && (s.status === 'נאסף' || pickupItem?.state === 'collected');
                        const badgeClass = collectedOnWorkshopDay
                            ? statusColors['נאסף ביום הסדנה']
                            : sketchCollected
                            ? 'bg-emerald-100 text-emerald-700 border-emerald-200'
                            : (statusColors[s.status] || 'bg-gray-100 text-gray-700 border-gray-200');
                        const statusLabel = collectedOnWorkshopDay ? 'נאסף ביום הסדנה' : (sketchCollected ? 'נאסף' : s.status);
                        const sketchWorkshop = mockWorkshops.find(w => w.id === o.workshopId);
                        const showSameDayStatus = isTuftingOrder(o) && (workshopHasStarted(sketchWorkshop) || collectedOnWorkshopDay);
                        const showReadyForPickupStatus = workshopHasEnded(sketchWorkshop) || s.status === 'מוכנה לאיסוף';
                        const hideEarlyStatuses = isTuftingOrder(o) && workshopNearEnd(sketchWorkshop);
                        const showStatusOption = (value) => !hideEarlyStatuses || !SKETCH_STATUSES_HIDDEN_NEAR_END.includes(value) || s.status === value;
                        const sketchNum = getSketchDisplayNumber(s, idx);
                        const sketchLabel = getSketchGroupLabel(s, idx, o);
                        const childBadge = buildChildSketchBadge(s);
                        const sketchNumberBadge = `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">סקיצה ${sketchNum}</span>`;

                        const frameTypeLabels = SKETCH_FRAME_LABELS;
                        const frameEditKeys = s.frameType === 'rectangle'
                            ? ['square', 'rectangle', ...SKETCH_FRAME_EDIT_KEYS.slice(1)]
                            : SKETCH_FRAME_EDIT_KEYS;
                        const canReplaceSketch = !isCancelled && !sketchCollected
                            && hasDashboardPermission('editSketchStatus');
                        const replaceBtnHtml = canReplaceSketch
                            ? `<button type="button" onclick="openSketchUploadModal('${o.id}', '${s.id}', event)" class="w-full py-1.5 text-xs font-bold rounded-lg border border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100 transition-colors flex items-center justify-center gap-1.5 z-10"><i class="ph ph-upload-simple"></i>${s.img ? 'החלפת תמונת סקיצה' : 'העלאת תמונת סקיצה'}</button>`
                            : '';
                        const canEditFrame = !isCancelled && !sketchCollected && hasDashboardPermission('editSketchStatus');
                        const frameSelectHtml = canEditFrame
                            ? `<div class="z-10 flex items-center gap-2"><span class="text-[11px] font-bold text-gray-500 shrink-0">צורה:</span><select onchange="updateSketchFrame('${o.id}', '${s.id}', this.value, this)" class="compact-input flex-1 py-1.5 text-xs bg-gray-50 font-medium" title="צורת השטיח"><option value="" disabled ${s.frameType ? '' : 'selected'}>בחרו צורה...</option>${frameEditKeys.map((k) => `<option value="${k}" ${s.frameType === k ? 'selected' : ''}>${frameTypeLabels[k]}</option>`).join('')}</select></div>`
                            : '';
                        const frameBadge = !canEditFrame && s.frameType && frameTypeLabels[s.frameType]
                            ? `<span class="text-[10px] font-bold px-2 py-0.5 bg-purple-50 text-purple-700 rounded-md border border-purple-100 shadow-sm" title="מסגרת">${frameTypeLabels[s.frameType]}</span>`
                            : '';

                        const downloadBtnHtml = s.wixFileUrl
                            ? `<button type="button" id="sketch-dl-btn-${s.id}" onclick="downloadSketchImage('${o.id}', '${s.id}', event)" class="w-10 h-10 rounded-full bg-white/90 text-gray-800 hover:bg-white flex items-center justify-center shadow-md disabled:opacity-60" title="הורדת סקיצה">
                                     <i class="ph ph-download-simple text-xl"></i>
                                 </button>`
                            : '';

                        const imgHtml = s.img ? 
                            `<img src="${s.img}" class="object-contain w-full h-full bg-white" style="background-color:#ffffff;">
                             <div class="absolute inset-0 bg-gray-900/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3" onclick="event.stopPropagation()">
                                 <button type="button" onclick="openFullscreenImg('${s.img.replace(/'/g, "\\'")}')" class="w-10 h-10 rounded-full bg-white/90 text-gray-800 hover:bg-white flex items-center justify-center shadow-md" title="הגדלה">
                                     <i class="ph ph-corners-out text-xl"></i>
                                 </button>
                                 ${downloadBtnHtml}
                             </div>` : 
                            `<div class="flex flex-col items-center justify-center w-full h-full text-gray-400 bg-gray-100/80">
                                 <i class="ph ph-image-broken text-3xl mb-2 text-gray-300"></i>
                                 <span class="text-[11px] font-bold text-gray-500">טרם נבחרה סקיצה</span>
                             </div>`;

                        sketchesHtml += `
                            <div class="wd-sketch-card bg-white border border-gray-200 rounded-xl p-3 shadow-sm flex flex-col gap-3 w-[240px] shrink-0 snap-start relative transition-shadow hover:shadow-md">
                                <div class="flex justify-between items-center z-10 gap-1 flex-wrap">
                                    ${sketchNumberBadge}
                                    <span class="text-xs font-bold text-gray-700 bg-gray-100 px-2 py-0.5 rounded">${sketchLabel}</span>
                                    ${childBadge}
                                    ${frameBadge}
                                    ${(!isCancelled && !sketchCollected && hasDashboardPermission('manageOrdersSystem'))
                                        ? `<button type="button" onclick="openSketchSizeModal('${o.id}', '${s.id}', event)" class="text-[10px] font-bold px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-md border border-indigo-200 shadow-sm ml-auto hover:bg-indigo-100 flex items-center gap-1" dir="ltr" title="שינוי גודל הסקיצה (מנהל)">${s.size}<i class="ph ph-pencil-simple"></i></button>`
                                        : `<span class="text-[10px] font-bold px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-md border border-indigo-100 shadow-sm ml-auto" dir="ltr">${s.size}</span>`}
                                </div>
                                <div class="relative w-full aspect-square rounded-lg overflow-hidden group cursor-pointer border border-gray-200 shadow-sm z-10">
                                    ${imgHtml}
                                    <div class="absolute top-2 right-2 px-1.5 py-0.5 rounded text-[10px] font-bold border shadow-sm z-20 opacity-95 ${badgeClass}">
                                        ${statusLabel}
                                    </div>
                                </div>
                                ${frameSelectHtml}
                                <div class="z-10">
                                    ${sketchCollected
                                        ? `<select disabled class="compact-input w-full py-1.5 text-xs bg-emerald-50 font-medium text-emerald-800 pointer-events-none" title="הפריט נאסף"><option selected>${statusLabel}</option></select>`
                                        : `<select onchange="updateSketchStatus('${o.id}', '${s.id}', this.value, this)" class="compact-input w-full py-1.5 text-xs bg-gray-50 font-medium ${(isCancelled||!canEditSketchStatus)?'pointer-events-none':''}" ${(isCancelled||!canEditSketchStatus)?'disabled':''} title="${!canEditSketchStatus?'אין לך הרשאה לעדכן סטטוס סקיצה':''}">
                                        ${showStatusOption('פתוח לשינויים') ? `<option value="פתוח לשינויים" ${s.status==='פתוח לשינויים'?'selected':''}>פתוח לשינויים</option>` : ''}
                                        ${showStatusOption('בהכנה') ? `<option value="בהכנה" ${s.status==='בהכנה'?'selected':''}>בהכנה</option>` : ''}
                                        ${showStatusOption('מוכנה') ? `<option value="מוכנה" ${s.status==='מוכנה'?'selected':''}>מוכנה</option>` : ''}
                                        ${showReadyForPickupStatus ? `<option value="מוכנה לאיסוף" ${s.status==='מוכנה לאיסוף'?'selected':''}>מוכנה לאיסוף</option>` : ''}
                                        ${s.status==='ממתינה לאיסוף' ? `<option value="ממתינה לאיסוף" selected>ממתינה לאיסוף</option>` : ''}
                                        ${showSameDayStatus ? `<option value="נאסף ביום הסדנה" ${s.status==='נאסף ביום הסדנה'?'selected':''}>נאסף ביום הסדנה</option>` : ''}
                                        ${showStatusOption('לא מאושרת לביצוע') ? `<option value="לא מאושרת לביצוע" ${s.status==='לא מאושרת לביצוע'?'selected':''} ${!canRejectSketchStatus?'disabled':''}>לא מאושרת לביצוע</option>` : ''}
                                    </select>`}
                                </div>
                                ${replaceBtnHtml}
                            </div>
                        `;
                    });

                    const missingSlots = Math.max(0, orderSketchTotals.total - existingSketches.length);
                    for (let slot = 0; slot < missingSlots; slot++) {
                        const slotIndex = existingSketches.length + slot;
                        const slotSketchNum = slotIndex + 1;
                        sketchesHtml += `
                            <div class="wd-sketch-card bg-white border-2 border-dashed border-gray-300 rounded-xl p-3 shadow-sm flex flex-col gap-3 w-[240px] shrink-0 snap-start relative overflow-hidden">
                                <div class="flex justify-between items-center z-10 gap-1 flex-wrap">
                                    <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">סקיצה ${slotSketchNum}</span>
                                    <span class="text-xs font-bold text-gray-500 bg-gray-100 px-2 py-0.5 rounded">שטיח ${slotSketchNum}</span>
                                    <span class="text-[10px] font-bold px-2 py-0.5 rounded bg-orange-50 text-orange-700 border border-orange-200">טרם נבחר</span>
                                    ${(o.isQuoteOrder && !isCancelled && hasDashboardPermission('manageOrdersSystem'))
                                        ? `<button type="button" onclick="openSketchSizeModal('${o.id}', '', event)" class="text-[10px] font-bold px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-md border border-indigo-200 shadow-sm ml-auto hover:bg-indigo-100 flex items-center gap-1" dir="ltr" title="שינוי גודל השטיח (מנהל)">${o.quoteDetails?.rugSize || 'גודל'}<i class="ph ph-pencil-simple"></i></button>`
                                        : (o.quoteDetails?.rugSize ? `<span class="text-[10px] font-bold px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-md border border-indigo-100 shadow-sm ml-auto" dir="ltr">${o.quoteDetails.rugSize}</span>` : '')}
                                </div>
                                <div class="relative w-full aspect-square rounded-lg overflow-hidden border border-gray-200 bg-gray-50 flex flex-col items-center justify-center text-gray-400">
                                    <i class="ph ph-image-broken text-3xl mb-2 text-gray-300"></i>
                                    <span class="text-[11px] font-bold text-gray-500">טרם נבחרה סקיצה</span>
                                </div>
                                ${(!isCancelled && hasDashboardPermission('editSketchStatus'))
                                    ? `<button type="button" onclick="openSketchUploadModal('${o.id}', '', event)" class="w-full py-1.5 text-xs font-bold rounded-lg border border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100 transition-colors flex items-center justify-center gap-1.5 z-10"><i class="ph ph-upload-simple"></i>העלאת תמונת סקיצה</button>`
                                    : ''}
                            </div>
                        `;
                    }

                    sketchesHtml += `</div></div>`;
                } else if (isLegacy) {
                    sketchesHtml = `<div class="p-8 pb-4 text-sm text-gray-500 flex items-center gap-2"><i class="ph ph-info text-xl text-gray-400"></i> הזמנה ישנה שנעשתה מחוץ למערכת החדשה - אין מעקב סקיצות עבורה.</div>`;
                } else if (isCandles) {
                    const cupTotals = getOrderCupTotals(o);
                    const cups = expandCupSelections(o);
                    if (cupTotals.total > 0) {
                        sketchesHtml = `
                            <div class="px-8 pt-5 pb-2 w-full">
                                <div class="flex justify-between items-center mb-4">
                                    <h4 class="text-sm font-bold text-gray-800">כוסות שנבחרו: <span class="text-gray-500 font-medium">${cupTotals.selected}/${cupTotals.total}</span></h4>
                                    <div class="flex items-center gap-2" dir="ltr">
                                        <button onclick="scrollCarousel('${o.id}', -256, event)" class="bg-white shadow-sm border border-gray-200 rounded-full w-8 h-8 flex items-center justify-center text-gray-600 hover:text-primary hover:bg-gray-50 transition-all"><i class="ph-bold ph-caret-left text-sm"></i></button>
                                        <button onclick="scrollCarousel('${o.id}', 256, event)" class="bg-white shadow-sm border border-gray-200 rounded-full w-8 h-8 flex items-center justify-center text-gray-600 hover:text-primary hover:bg-gray-50 transition-all"><i class="ph-bold ph-caret-right text-sm"></i></button>
                                    </div>
                                </div>
                                <div id="carousel-${o.id}" class="flex gap-4 overflow-x-auto overflow-y-hidden hide-scrollbar snap-x snap-mandatory pb-4 w-full" style="scroll-behavior: smooth;">`;
                        cups.forEach((cup, idx) => {
                            const imgHtml = cup.img
                                ? `<img src="${cup.img}" class="object-cover w-full h-full group-hover:scale-105 transition-transform duration-300">
                                   <div class="absolute inset-0 bg-gray-900/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center" onclick="event.stopPropagation()">
                                       <button type="button" onclick="openFullscreenImg('${cup.img.replace(/'/g, "\\'")}')" class="w-10 h-10 rounded-full bg-white/90 text-gray-800 hover:bg-white flex items-center justify-center shadow-md" title="הגדלה">
                                           <i class="ph ph-corners-out text-xl"></i>
                                       </button>
                                   </div>`
                                : `<div class="flex flex-col items-center justify-center w-full h-full text-gray-400 bg-gray-100/80">
                                       <i class="ph ph-image-broken text-3xl mb-2 text-gray-300"></i>
                                       <span class="text-[11px] font-bold text-gray-500">ללא תמונה</span>
                                   </div>`;
                            sketchesHtml += `
                                <div class="bg-white border border-gray-200 rounded-xl p-3 shadow-sm flex flex-col gap-3 w-[240px] shrink-0 snap-start relative overflow-hidden transition-shadow hover:shadow-md">
                                    <div class="flex items-center gap-1 flex-wrap z-10">
                                        <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">כוס ${idx + 1}</span>
                                        ${buildCupDifficultyBadgeHtml(cup.difficulty)}
                                    </div>
                                    <div class="relative w-full aspect-square rounded-lg overflow-hidden group cursor-pointer border border-gray-200 shadow-sm z-10">
                                        ${imgHtml}
                                    </div>
                                </div>`;
                        });
                        const missingCups = Math.max(0, cupTotals.total - cups.length);
                        for (let slot = 0; slot < missingCups; slot++) {
                            const slotNum = cups.length + slot + 1;
                            sketchesHtml += `
                                <div class="bg-white border-2 border-dashed border-gray-300 rounded-xl p-3 shadow-sm flex flex-col gap-3 w-[240px] shrink-0 snap-start relative overflow-hidden">
                                    <div class="flex justify-between items-center z-10 gap-1 flex-wrap">
                                        <span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">כוס ${slotNum}</span>
                                        <span class="text-[10px] font-bold px-2 py-0.5 rounded bg-orange-50 text-orange-700 border border-orange-200">טרם נבחר</span>
                                    </div>
                                    <div class="relative w-full aspect-square rounded-lg overflow-hidden border border-gray-200 bg-gray-50 flex flex-col items-center justify-center text-gray-400">
                                        <i class="ph ph-image-broken text-3xl mb-2 text-gray-300"></i>
                                        <span class="text-[11px] font-bold text-gray-500">טרם נבחרה כוס</span>
                                    </div>
                                </div>`;
                        }
                        sketchesHtml += `</div></div>`;
                    } else {
                        sketchesHtml = `<div class="p-8 pb-4 text-sm text-gray-500 flex items-center gap-2"><i class="ph ph-info text-xl text-gray-400"></i> אין עדיין כוסות שנבחרו.</div>`;
                    }
                } else if (isCeramics && !isLegacy) {
                    sketchesHtml = buildCeramicPhotosHtml(o, isCancelled);
                } else {
                    sketchesHtml = `<div class="p-8 pb-4 text-sm text-gray-500 flex items-center gap-2"><i class="ph ph-info text-xl text-gray-400"></i> אין עדיין סקיצות שנבחרו.</div>`;
                }
                if (o.quoteDetails?.attachKind) sketchesHtml = buildQuoteDetailsHtml(o) + sketchesHtml;
                innerContent += sketchesHtml;
                if (requiresSketch && !isLegacy && !isCandles && !isCeramics && !isCancelled) {
                    innerContent += buildSketchUploadStatusHtml(o);
                }

                // 1b. In-person QR add-on purchases linked to this order
                innerContent += buildAddOnsHtml(o);

                // 1c. "טאפטינג + קרמיקה במתנה" promo coupon (tufting orders only)
                innerContent += buildPromoCouponHtml(o);

                // 2. Customer notes (from checkout, read-only)
                if (o.customerNotes) {
                    innerContent += `<div class="px-8 pb-2 pt-0 w-full"><div class="bg-sky-50 border border-sky-100 rounded-lg p-3 text-sm text-sky-800 flex items-start gap-2"><i class="ph-fill ph-chat-circle-text text-sky-500 mt-0.5"></i><div><strong class="block mb-0.5 text-xs text-sky-600">הערות לקוח:</strong>${o.customerNotes}</div></div></div>`;
                }

                // 2b. Internal team notes
                if (o.notes && !o.quoteDetails) {
                    innerContent += `<div class="px-8 pb-2 pt-0 w-full"><div class="bg-amber-50 border border-amber-100 rounded-lg p-3 text-sm text-amber-800 flex items-start gap-2"><i class="ph-fill ph-note text-amber-500 mt-0.5"></i><div><strong class="block mb-0.5 text-xs text-amber-600">הערות צוות:</strong>${o.notes}</div></div></div>`;
                }
                
                // 3. Inline Logs (History)
                let logsHtml = '';
                if (o.logs && o.logs.length > 0) {
                    const displayLogs = o.logs;
                    let logsItemsHtml = '<div class="flex flex-col gap-3 relative before:absolute before:inset-y-0 before:right-[15px] before:w-px before:bg-gray-200 ml-2">';
                    
                    displayLogs.forEach((log) => {
                        logsItemsHtml += `
                        <div class="relative pl-4 pr-10">
                            <div class="absolute right-[11px] top-1.5 w-[9px] h-[9px] rounded-full bg-primary border-2 border-white shadow-sm"></div>
                            <p class="text-xs text-gray-500 mb-0.5">${log.time} • <span class="font-medium text-gray-700">${log.user}</span></p>
                            <div class="bg-gray-50 border border-gray-100 rounded-md p-2 text-sm text-gray-800">
                                ${log.action}
                            </div>
                        </div>`;
                    });
                    logsItemsHtml += '</div>';

                    logsHtml = `
                        <div class="px-8 pb-6 pt-2 w-full">
                            <div class="flex justify-between items-center mb-3">
                                <h4 class="text-sm font-bold text-gray-800 flex items-center gap-2">
                                    <i class="ph ph-clock-counter-clockwise text-gray-500"></i> היסטוריית פעולות
                                </h4>
                                <button onclick="openNoteModal('${o.id}')" class="px-3 py-1.5 flex items-center gap-1.5 rounded-lg bg-white text-gray-700 hover:bg-gray-50 transition-all shadow-sm border border-gray-200 text-xs font-medium ${(isCancelled||isLegacy)?'pointer-events-none opacity-50':''}" title="הערות הזמנה">
                                    <i class="ph ph-pencil-simple text-base"></i> הערות הזמנה
                                </button>
                            </div>
                            <div class="relative bg-white border border-gray-100 rounded-xl p-4 shadow-sm w-full">
                                <div id="inline-logs-wrapper-${o.id}" class="relative max-h-[75px] overflow-hidden transition-all duration-300 custom-scrollbar pr-2">
                                    ${logsItemsHtml}
                                </div>
                                ${displayLogs.length > 1 ? `
                                <div id="inline-logs-fade-${o.id}" class="absolute bottom-[52px] left-0 w-full h-12 bg-gradient-to-t from-white via-white/90 to-transparent pointer-events-none transition-opacity duration-300"></div>
                                <button id="inline-logs-btn-${o.id}" onclick="toggleInlineLogs('${o.id}', ${displayLogs.length})" class="text-xs font-bold text-primary hover:text-primary-hover mt-3 flex items-center gap-1 bg-indigo-50 px-3 py-1.5 rounded-lg w-fit transition-colors">
                                    <i class="ph ph-caret-down"></i> הצג הכל (${displayLogs.length})
                                </button>
                                ` : ''}
                            </div>
                        </div>
                    `;
                } else {
                    logsHtml = `
                        <div class="px-8 pb-6 pt-2 w-full">
                            <div class="flex justify-between items-center mb-3">
                                <h4 class="text-sm font-bold text-gray-800 flex items-center gap-2">
                                    <i class="ph ph-clock-counter-clockwise text-gray-500"></i> היסטוריית פעולות
                                </h4>
                                <button onclick="openNoteModal('${o.id}')" class="px-3 py-1.5 flex items-center gap-1.5 rounded-lg bg-white text-gray-700 hover:bg-gray-50 transition-all shadow-sm border border-gray-200 text-xs font-medium ${(isCancelled||isLegacy)?'pointer-events-none opacity-50':''}" title="הערות הזמנה">
                                    <i class="ph ph-pencil-simple text-base"></i> הערות הזמנה
                                </button>
                            </div>
                            <p class="text-sm text-gray-500">${isLegacy ? 'הזמנה ישנה - אין היסטוריית פעולות עבורה במערכת החדשה.' : 'אין היסטוריה להזמנה זו.'}</p>
                        </div>
                    `;
                }
                innerContent += logsHtml;

                detailTr.innerHTML = `<td colspan="3" class="p-0 w-full max-w-0">${innerContent}</td>`;
                tbody.appendChild(detailTr);
            });
        }

        function orderLooksMissingGroups(o) {
            if (!o || o.isLegacyOrder) return false;
            const groups = o.participantGroups || [];
            return o.selectionMode === 'participants' && groups.length === 0;
        }

        const ORDER_DEBUG_USER_ID = 'e5af95ac-27b1-45e9-9de4-bd89adffc953';

        function canUseOrderDebug() {
            const user = currentDashboardUser;
            return !!(user && (user.showOrderDebug === true || user.userId === ORDER_DEBUG_USER_ID));
        }

        function buildOrderDebugTriggerHtml(o) {
            if (!canUseOrderDebug()) return '';
            const missing = orderLooksMissingGroups(o);
            const cls = missing
                ? 'mt-2 inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md hover:bg-amber-100'
                : 'mt-2 inline-flex items-center gap-1 text-[10px] font-bold text-slate-600 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-md hover:bg-slate-100';
            const label = missing ? 'חסרות קבוצות — דיבאג' : 'דיבאג התאמה';
            return `<button type="button" onclick="openOrderDebug('${o.id}', event)" class="${cls}"><i class="ph ph-bug"></i>${label}</button>`;
        }

        function escapeHtml(value) {
            return String(value ?? '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;');
        }

        function renderOrdersDebugBanner() {
            const el = document.getElementById('ordersDebugBanner');
            if (!el) return;
            if (!canUseOrderDebug()) {
                el.classList.add('hidden');
                el.innerHTML = '';
                return;
            }

            const unmatched = ordersDebug.unmatched || [];
            const missingOnVisible = getVisibleOrders().filter(orderLooksMissingGroups);
            const showLimit = !!ordersDebug.queryLimitHit;

            const unmatchedRows = unmatched.map((u) => `
                <button type="button" onclick="openOrderDebug('${u.orderId}', event)" class="w-full text-right px-3 py-2 rounded-lg border border-amber-200 bg-white hover:bg-amber-50 transition-colors">
                    <div class="text-xs font-bold text-gray-900">${escapeHtml(u.organizerName || 'ללא שם')}</div>
                    <div class="text-[11px] text-gray-500 mt-0.5">${escapeHtml(u.workshopStartLabel || 'ללא תאריך')} · ${escapeHtml(u.failReason || 'unmatched')} · קבוצות CMS: ${u.participantCount || 0}</div>
                </button>
            `).join('');

            const missingRows = missingOnVisible.map((o) => `
                <button type="button" onclick="openOrderDebug('${o.id}', event)" class="w-full text-right px-3 py-2 rounded-lg border border-orange-200 bg-white hover:bg-orange-50 transition-colors">
                    <div class="text-xs font-bold text-gray-900">${escapeHtml(o.organizerName || 'ללא שם')}</div>
                    <div class="text-[11px] text-gray-500 mt-0.5">מופיעה בטבלה אבל selectionMode=participants בלי WorkshopParticipants</div>
                </button>
            `).join('');

            el.classList.remove('hidden');
            el.innerHTML = `
                <div class="bg-amber-50 border border-amber-200 rounded-lg p-3 shadow-sm">
                    <div class="flex items-start justify-between gap-3">
                        <div class="flex items-start gap-2 text-amber-900">
                            <i class="ph-fill ph-bug text-lg text-amber-600 mt-0.5"></i>
                            <div>
                                <p class="text-sm font-bold">דיבאג הזמנות / קבוצות חסרות</p>
                                <p class="text-xs mt-0.5">
                                    ${showLimit ? `נטענו ${ordersDebug.queryReturned} מתוך ${ordersDebug.queryTotal} הזמנות paid (מגבלת 50). ` : ''}
                                    ${unmatched.length ? `${unmatched.length} הזמנות ב-CMS לא הותאמו לסשן. ` : ''}
                                    ${missingOnVisible.length ? `${missingOnVisible.length} הזמנות בטבלה בלי קבוצות משתתפים. ` : ''}
                                    לחצו על הזמנה לבדיקה.
                                </p>
                            </div>
                        </div>
                    </div>
                    <div class="mt-3 flex gap-2">
                        <input id="orderDebugLookupInput" type="text" placeholder="הדבק _id של הזמנה או של קבוצה מ-CMS" class="flex-1 compact-input bg-white text-xs" />
                        <button type="button" onclick="lookupOrderDebugFromInput()" class="px-3 py-1.5 rounded-md bg-amber-600 text-white text-xs font-bold hover:bg-amber-700">בדוק</button>
                    </div>
                    ${unmatchedRows || missingRows ? `<div class="mt-3 grid gap-2 sm:grid-cols-2">${unmatchedRows}${missingRows}</div>` : ''}
                </div>
            `;
        }

        function lookupOrderDebugFromInput() {
            const input = document.getElementById('orderDebugLookupInput');
            const orderId = (input?.value || '').trim();
            if (!orderId) return;
            openOrderDebug(orderId);
        }

        function debugFieldRow(label, value) {
            return `<div class="flex justify-between gap-3 py-1 border-b border-slate-100 text-xs"><span class="text-slate-500 shrink-0">${escapeHtml(label)}</span><span class="font-mono text-slate-800 break-all text-left">${escapeHtml(value ?? '—')}</span></div>`;
        }

        function renderOrderDebugModal(view) {
            const body = document.getElementById('orderDebugBody');
            if (!body) return;
            const orderId = view.orderId || view.cms?.id || '';
            const diagnosis = view.diagnosis || [];
            const participants = view.participants || view.local?.participantGroups || [];
            const nearby = view.nearbySessions || [];
            const siblings = view.siblingOrders || [];

            const diagnosisHtml = diagnosis.length
                ? diagnosis.map((d) => `<li class="text-sm text-slate-800">${escapeHtml(d.text)}</li>`).join('')
                : '<li class="text-sm text-slate-500">אין אבחון עדיין.</li>';

            const participantsHtml = participants.length
                ? participants.map((p) => `<li class="text-xs text-slate-700">${escapeHtml(p.name || 'ללא שם')} · ${escapeHtml(p.phone || '—')} · ילדים: ${p.childrenCount || 0}${p.cancelledAt ? ' · בוטל' : ''}</li>`).join('')
                : '<li class="text-xs text-slate-500">אין רשומות ב-WorkshopParticipants להזמנה הזו</li>';

            const siblingsHtml = siblings.length
                ? siblings.map((s) => {
                    const state = s.appearsInUi ? 'מופיעה בטבלה' : 'חסרה בטבלה';
                    const stateCls = s.appearsInUi ? 'text-green-700' : 'text-red-700';
                    return `<li class="text-xs text-slate-700 ${s.isCurrent ? 'font-bold' : ''}">
                        <button type="button" onclick="openOrderDebug('${s.orderId}', event)" class="text-right hover:underline">
                            ${escapeHtml(s.organizerName)} · ${s.adults || 0} מבוגרים · mode=${escapeHtml(s.selectionMode || '—')}
                            · <span class="${stateCls}">${state}</span>
                            ${s.failReason ? ` · ${escapeHtml(s.failReason)}` : ''}
                            ${s.isCurrent ? ' · (ההזמנה שבדקת)' : ''}
                        </button>
                    </li>`;
                }).join('')
                : '<li class="text-xs text-slate-500">אין הזמנות נוספות לאותו סשן</li>';

            const nearbyHtml = nearby.length
                ? nearby.map((s) => `<li class="text-xs font-mono text-slate-700">${escapeHtml(s.startLabel || s.start || '—')} · Δ=${s.diffMs != null ? Math.round(s.diffMs / 60000) + ' דק׳' : '—'}</li>`).join('')
                : '<li class="text-xs text-slate-500">אין סשנים קרובים בטווח ±7 ימים</li>';

            const cms = view.cms || {};
            const match = view.match || {};
            const local = view.local || {};

            body.innerHTML = `
                <div class="flex gap-2 mb-4">
                    <input id="orderDebugLookupInputModal" type="text" value="${escapeHtml(view.lookupId || orderId)}" placeholder="_id של הזמנה או של קבוצה" class="flex-1 compact-input bg-gray-50 text-xs" />
                    <button type="button" onclick="lookupOrderDebugFromModal()" class="px-3 py-1.5 rounded-md bg-slate-800 text-white text-xs font-bold">טען</button>
                </div>
                ${view.loading ? '<p class="text-sm text-amber-700 mb-3 flex items-center gap-2"><i class="ph ph-spinner wd-spin"></i> טוען נתונים חיים מה-CMS...</p>' : ''}
                ${view.error ? `<p class="text-sm text-red-600 mb-3">${escapeHtml(view.error)}</p>` : ''}
                <div class="bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4">
                    <p class="text-xs font-bold text-amber-800 mb-1">מה זה אומר</p>
                    <ul class="list-disc pr-4 space-y-1">${diagnosisHtml}</ul>
                </div>
                <div class="grid md:grid-cols-2 gap-4">
                    <div>
                        <p class="text-xs font-bold text-slate-700 mb-2">ההזמנה שבדקת</p>
                        ${debugFieldRow('orderId', cms.id || orderId)}
                        ${debugFieldRow('סטטוס', cms.status || local.orderStatus)}
                        ${debugFieldRow('מצב בחירה', cms.selectionMode || local.selectionMode)}
                        ${debugFieldRow('מבוגרים / ילדים / שטיחים', `${cms.adults ?? local.adults ?? 0} / ${cms.children ?? local.children ?? 0} / ${cms.rugCount ?? local.rugCount ?? 0}`)}
                        ${debugFieldRow('קבוצות בטבלה להזמנה זו', match.uiGroups ?? '—')}
                        ${debugFieldRow('מותאמת לסשן', match.resolvedSessionId ? 'כן' : 'לא')}
                        ${debugFieldRow('workshopStart', cms.workshopStartLabel || cms.workshopStart)}
                        ${debugFieldRow('cancelledAt', cms.cancelledAt)}
                    </div>
                    <div>
                        <p class="text-xs font-bold text-slate-700 mb-2">קבוצות ב-WorkshopParticipants (${participants.length})</p>
                        <ul class="space-y-1 mb-4">${participantsHtml}</ul>
                        <p class="text-xs font-bold text-slate-700 mb-2">כל ההזמנות לאותו סשן (${siblings.length})</p>
                        <ul class="space-y-1 mb-4">${siblingsHtml}</ul>
                        <p class="text-xs font-bold text-slate-500 mb-1">סשנים קרובים</p>
                        <ul class="space-y-1">${nearbyHtml}</ul>
                    </div>
                </div>
            `;
        }

        function lookupOrderDebugFromModal() {
            const input = document.getElementById('orderDebugLookupInputModal');
            const orderId = (input?.value || '').trim();
            if (!orderId) return;
            openOrderDebug(orderId);
        }

        function openOrderDebug(orderId, event) {
            if (event) event.stopPropagation();
            const id = String(orderId || '').trim();
            if (!id) return;
            const local = mockOrders.find((o) => o.id === id)
                || (ordersDebug.unmatched || []).find((o) => o.orderId === id);
            const localAsOrder = local && local.orderId ? {
                id: local.orderId,
                organizerName: local.organizerName,
                workshopId: null,
                selectionMode: local.selectionMode,
                participantGroups: [],
            } : local;
            renderOrderDebugModal({
                loading: true,
                orderId: id,
                local: localAsOrder,
                diagnosis: local?.diagnosis || [],
                participants: localAsOrder?.participantGroups || [],
            });
            openModal('orderDebugModal');
            dispatchDashboardAction('debugOrderMatch', { orderId: id });
        }

        function handleOrderDebugAttribute(newValue) {
            if (!newValue) return;
            try {
                const report = JSON.parse(newValue);
                renderOrderDebugModal(report);
            } catch (err) {
                console.error('[workshops-dashboard] Failed to parse order-debug attribute:', err);
            }
        }

        // --- SUB-MODALS & ACTIONS ---

        function toggleOverlay(show) {
            const overlay = document.getElementById('modalOverlay');
            if(show) {
                overlay.classList.remove('hidden');
                setTimeout(() => overlay.classList.add('opacity-100'), 10);
            } else {
                overlay.classList.remove('opacity-100');
                setTimeout(() => overlay.classList.add('hidden'), 300);
            }
        }

        function openModal(modalId) {
            toggleOverlay(true);
            document.getElementById(modalId).classList.add('active');
        }

        function closeModal(modalId) {
            document.getElementById(modalId).classList.remove('active');
            toggleOverlay(false);
            if(modalId === 'imageModal') {
                setTimeout(() => { document.getElementById('fullscreenImg').src = ''; }, 300);
            }
            if (modalId === 'pickupModal' && pickupStatusRevert && !pickupSendCommitted) {
                const pending = pickupStatusRevert;
                pickupStatusRevert = null;
                pickupModalPrecheckedKeys = null;
                rerenderOrderDetails(pending.orderId);
            }
        }

        function openFullscreenImg(src) {
            document.getElementById('fullscreenImg').src = src;
            openModal('imageModal');
        }

        function sanitizeDownloadFileName(value) {
            return String(value || 'sketch')
                .replace(/[\\/:*?"<>|]/g, '_')
                .replace(/\s+/g, '_')
                .slice(0, 80) || 'sketch';
        }

        function buildSketchDownloadFileName(order, sketch, sketchId) {
            const sketches = order?.sketches || [];
            const idx = Math.max(0, sketches.findIndex((s) => s.id === sketchId));
            const sketchNum = getSketchDisplayNumber(sketch, idx);
            const group = sanitizeDownloadFileName(getSketchGroupLabel(sketch, idx, order));
            return `${group}_sketch_${sketchNum}.jpg`;
        }

        function setSketchDownloadLoading(sketchId, isLoading) {
            const btn = document.getElementById(`sketch-dl-btn-${sketchId}`);
            if (!btn) return;
            btn.disabled = isLoading;
            const icon = btn.querySelector('i');
            if (icon) {
                icon.classList.toggle('ph-download-simple', !isLoading);
                icon.classList.toggle('wd-spin', isLoading);
                if (isLoading) icon.classList.add('ph-arrows-clockwise');
                else icon.classList.remove('ph-arrows-clockwise');
            }
        }

        const __wdSketchDownloadTimeoutMs = 30000;

        function clearSketchDownloadPending(requestId) {
            const pending = __wdPendingSketchDownloads.get(requestId);
            if (!pending) return null;
            if (pending.timeoutId) clearTimeout(pending.timeoutId);
            __wdPendingSketchDownloads.delete(requestId);
            return pending;
        }

        function handleSketchDownloadAttribute(newValue) {
            if (!newValue) return;
            try {
                const payload = JSON.parse(newValue);
                const pending = payload.requestId
                    ? clearSketchDownloadPending(payload.requestId)
                    : null;
                if (pending?.sketchId) {
                    setSketchDownloadLoading(pending.sketchId, false);
                }

                if (payload.error) {
                    console.error('[workshops-dashboard] Sketch download failed:', payload.error);
                    alert('לא ניתן להוריד את הסקיצה כרגע.');
                    return;
                }

                if (!payload.url) return;

                const link = document.createElement('a');
                link.href = payload.url;
                link.target = '_blank';
                link.rel = 'noopener';
                if (pending?.fileName) link.download = pending.fileName;
                document.body.appendChild(link);
                link.click();
                link.remove();
            } catch (err) {
                console.error('[workshops-dashboard] Failed to handle sketch-download attribute:', err);
            }
        }

        function downloadSketchImage(orderId, sketchId, event) {
            if (event) event.stopPropagation();

            const order = mockOrders.find((o) => o.id === orderId);
            const sketch = order?.sketches?.find((s) => s.id === sketchId);
            const wixFileUrl = sketch?.wixFileUrl;
            if (!order || !wixFileUrl) {
                alert('לא ניתן להוריד את הסקיצה — חסר קישור מדיה של וויקס.');
                return;
            }

            const requestId = `dl_${++__wdDownloadRequestSeq}`;
            const fileName = buildSketchDownloadFileName(order, sketch, sketchId);
            const timeoutId = setTimeout(() => {
                const pending = clearSketchDownloadPending(requestId);
                if (pending?.sketchId) {
                    setSketchDownloadLoading(pending.sketchId, false);
                    alert('לא ניתן להוריד את הסקיצה כרגע.');
                }
            }, __wdSketchDownloadTimeoutMs);
            __wdPendingSketchDownloads.set(requestId, { sketchId, fileName, timeoutId });
            setSketchDownloadLoading(sketchId, true);

            dispatchDashboardAction('getSketchDownloadUrl', {
                requestId,
                sketchId,
                fileUrl: wixFileUrl,
                downloadedFileName: fileName,
            });
        }

        function scrollCarousel(orderId, offset, event) {
            if(event) event.stopPropagation();
            const container = document.getElementById(`carousel-${orderId}`);
            if(container) {
                container.scrollBy({ left: offset, behavior: 'smooth' });
            }
        }

        function updateSketchStatus(orderId, sketchId, newStatus, selectElement) {
            const order = mockOrders.find(o => o.id === orderId);
            const sketch = order?.sketches?.find(s => s.id === sketchId);
            const pickupItem = (order?.pickupItems || []).find(pi => pi.key === `sketch:${sketchId}`);
            const workshopDayCollected = sketch?.status === 'נאסף ביום הסדנה' || pickupItem?.collectedVia === 'workshop_day';
            if (pickupItem?.state === 'collected' && !workshopDayCollected) {
                alert('הפריט נאסף ולא ניתן לשנות את הסטטוס.');
                if (selectElement) selectElement.value = 'נאסף';
                return;
            }
            if (!hasDashboardPermission('editSketchStatus')) {
                alert('אין לך הרשאה לעדכן סטטוס סקיצה.');
                if (selectElement) renderCurrentSketchStatusSelect(selectElement, orderId, sketchId);
                return;
            }
            if (newStatus === 'מוכנה לאיסוף') {
                const workshop = mockWorkshops.find(w => w.id === order.workshopId);
                if (!workshopHasEnded(workshop)) {
                    alert('ניתן לסמן "מוכנה לאיסוף" רק לאחר שתאריך הסדנה עבר.');
                    if (selectElement) renderCurrentSketchStatusSelect(selectElement, orderId, sketchId);
                    return;
                }
                if (!hasDashboardPermission('sendWhatsApp')) {
                    alert('שליחת הודעת האיסוף נדרשת כדי לסמן "מוכנה לאיסוף".');
                    if (selectElement) renderCurrentSketchStatusSelect(selectElement, orderId, sketchId);
                    return;
                }
                pickupSendCommitted = false;
                pickupStatusRevert = { orderId, sketchId };
                if (!openPickupModal(orderId, { precheckedKeys: [`sketch:${sketchId}`] })) {
                    pickupStatusRevert = null;
                    if (selectElement) renderCurrentSketchStatusSelect(selectElement, orderId, sketchId);
                }
                return;
            }
            if (newStatus === 'נאסף ביום הסדנה') {
                const workshop = mockWorkshops.find(w => w.id === order?.workshopId);
                if (!isTuftingOrder(order) || !workshopHasStarted(workshop)) {
                    alert('ניתן לסמן "נאסף ביום הסדנה" רק בסדנת טאפטינג אחרי שהסדנה התחילה.');
                    if (selectElement) renderCurrentSketchStatusSelect(selectElement, orderId, sketchId);
                    return;
                }
            }
            if (newStatus === 'ממתינה לאיסוף') {
                alert('הסטטוס "ממתינה לאיסוף" נקבע רק אחרי שליחת הודעת האיסוף.');
                if (selectElement) renderCurrentSketchStatusSelect(selectElement, orderId, sketchId);
                return;
            }
            if (newStatus === 'לא מאושרת לביצוע') {
                if (!hasDashboardPermission('rejectSketchStatus')) {
                    alert('אין לך הרשאה לסמן סקיצה כ"לא מאושרת לביצוע".');
                    if (selectElement) renderCurrentSketchStatusSelect(selectElement, orderId, sketchId);
                    return;
                }
                unapprovedOrderId = orderId;
                unapprovedSketchId = sketchId;
                openModal('unapprovedModal');
                return; // halt actual update until confirmed
            }
            executeSketchStatusUpdate(orderId, sketchId, newStatus);
        }

        /** Reverts a sketch-status <select> back to the sketch's stored status (e.g. after a denied change). */
        function renderCurrentSketchStatusSelect(selectElement, orderId, sketchId) {
            const order = mockOrders.find(o => o.id === orderId);
            const sketch = order?.sketches?.find(s => s.id === sketchId);
            if (sketch) selectElement.value = sketch.status;
        }
        
        function closeUnapprovedModal() {
            closeModal('unapprovedModal');
            // Re-render to revert the select UI if cancelled
            const w = mockWorkshops.find(x => x.id === currentWorkshopId);
            renderOrdersTable(currentWorkshopId, workshopTypeOf(w).requiresSketch);
            const row = document.getElementById(`detail-${unapprovedOrderId}`);
            const icon = document.getElementById(`icon-${unapprovedOrderId}`);
            if(row) {
                row.classList.remove('hidden');
                icon.classList.add('-rotate-90');
            }
        }

        // WhatsApp is no longer sent on sketch rejection — Meta doesn't allow
        // admin-typed free text outside an approved template, and no
        // approved template exists for this notice. Delete happens directly.
        function confirmUnapprovedDeleteWarning() {
            closeModal('unapprovedModal');
            executeRejectSketch(unapprovedOrderId, unapprovedSketchId);
        }

        function executeRejectSketch(orderId, sketchId) {
            const order = mockOrders.find(o => o.id === orderId);
            const sketch = order?.sketches?.find(s => s.id === sketchId);
            if (!order || !sketch) return;

            sketch.img = null;
            sketch.status = 'פתוח לשינויים';

            addLog(orderId, `${formatSketchLogContext(order, sketch)} — לא אושרה, הסקיצה נמחקה`);

            dispatchDashboardAction('updateSketchState', {
                orderId,
                sketchId,
                newStatus: 'לא מאושרת לביצוע',
                expectedUpdatedDate: sketch.updatedDate || null,
            });

            const w = mockWorkshops.find(x => x.id === currentWorkshopId);
            let readySum = 0;
            mockOrders.filter(o => o.workshopId === w.id).forEach(o => {
                if(o.sketches) readySum += o.sketches.filter(s => isPreparedSketchStatus(s.status)).length;
            });
            w.sketchesReady = readySum;

            renderOrdersTable(currentWorkshopId, workshopTypeOf(w).requiresSketch);
            const row = document.getElementById(`detail-${orderId}`);
            const icon = document.getElementById(`icon-${orderId}`);
            if(row) {
                row.classList.remove('hidden');
                icon.classList.add('-rotate-90');
            }
            applyFilters();
        }

        // ---- Sketch image upload / replace (staff) ----
        const SKETCH_UPLOAD_MAX_DATAURL = 440 * 1024; // webMethod payload cap is ~512KB
        let __wdSketchUpload = { orderId: null, sketchId: null, dataUrl: null, hadImage: false };

        function showSketchUploadStep(step) {
            document.getElementById('sketchUploadFormStep').style.display = step === 'form' ? 'flex' : 'none';
            document.getElementById('sketchUploadWarnStep').style.display = step === 'warn' ? 'flex' : 'none';
        }

        /** Header action: fill an empty sketch, open a free slot, or replace the first open one. */
        function openOrderSketchUpload(orderId, event) {
            if (event) event.stopPropagation();
            const order = mockOrders.find(o => o.id === orderId);
            if (!order) return;
            const sketches = sortSketchesByRugIndex(order.sketches || []);
            const isCollected = (s) => (order.pickupItems || []).some(pi => pi.key === `sketch:${s.id}` && pi.state === 'collected');
            const empty = sketches.find(s => !s.img && !isCollected(s));
            if (empty) {
                openSketchUploadModal(orderId, empty.id, event);
                return;
            }
            const totals = getOrderSketchTotals(order);
            if (sketches.length < totals.total) {
                openSketchUploadModal(orderId, '', event);
                return;
            }
            const target = sketches.find(s => !isCollected(s));
            if (target) openSketchUploadModal(orderId, target.id, event);
        }

        /** sketchId '' = empty slot (a new sketch row is created on the server). */
        function openSketchUploadModal(orderId, sketchId, event) {
            if (event) event.stopPropagation();
            const order = mockOrders.find(o => o.id === orderId);
            const sketch = sketchId ? order?.sketches?.find(s => s.id === sketchId) : null;
            if (!order || (sketchId && !sketch)) return;
            __wdSketchUpload = { orderId, sketchId: sketchId || '', dataUrl: null, hadImage: !!sketch?.img };
            document.getElementById('sketchUploadTitle').textContent = sketch?.img ? 'החלפת תמונת סקיצה' : 'העלאת תמונת סקיצה';
            document.getElementById('sketchUploadContext').textContent = sketch
                ? formatSketchLogContext(order, sketch)
                : (order.organizerName || order.groupName || 'סקיצה חדשה');
            document.getElementById('sketchUploadShape').value = SKETCH_FRAME_EDIT_KEYS.includes(sketch?.frameType) ? sketch.frameType : '';
            document.getElementById('sketchUploadFile').value = '';
            const preview = document.getElementById('sketchUploadPreview');
            preview.removeAttribute('src');
            preview.style.display = 'none';
            document.getElementById('sketchUploadDropHint').style.display = 'flex';
            document.getElementById('sketchUploadChangeHint').style.display = 'none';
            document.getElementById('sketchUploadOldImg').src = sketch?.img || '';
            document.getElementById('sketchUploadConfirmBtn').textContent = sketch?.img ? 'המשך' : 'העלאה';
            showSketchUploadStep('form');
            refreshSketchUploadConfirm();
            openModal('sketchUploadModal');
        }

        function closeSketchUploadModal() {
            closeModal('sketchUploadModal');
            __wdSketchUpload = { orderId: null, sketchId: null, dataUrl: null, hadImage: false };
        }

        function refreshSketchUploadConfirm() {
            const btn = document.getElementById('sketchUploadConfirmBtn');
            if (!btn) return;
            const shape = document.getElementById('sketchUploadShape').value;
            btn.disabled = !(shape && __wdSketchUpload.dataUrl);
        }

        function compressImageToDataUrl(file) {
            return new Promise((resolve, reject) => {
                const url = URL.createObjectURL(file);
                const img = new Image();
                img.onload = () => {
                    URL.revokeObjectURL(url);
                    let maxDim = 1600;
                    for (let attempt = 0; attempt < 5; attempt++) {
                        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
                        const canvas = document.createElement('canvas');
                        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
                        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
                        const ctx = canvas.getContext('2d');
                        ctx.fillStyle = '#ffffff';
                        ctx.fillRect(0, 0, canvas.width, canvas.height);
                        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                        for (const q of [0.85, 0.7, 0.55]) {
                            const dataUrl = canvas.toDataURL('image/jpeg', q);
                            if (dataUrl.length <= SKETCH_UPLOAD_MAX_DATAURL) { resolve(dataUrl); return; }
                        }
                        maxDim = Math.round(maxDim * 0.75);
                    }
                    reject(new Error('התמונה גדולה מדי.'));
                };
                img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('לא ניתן לקרוא את התמונה.')); };
                img.src = url;
            });
        }

        async function onSketchUploadFileChange(input) {
            const file = input?.files?.[0];
            if (!file) return;
            if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
                alert('פורמט לא נתמך. יש להעלות JPG, PNG או WEBP.');
                input.value = '';
                return;
            }
            try {
                __wdSketchUpload.dataUrl = await compressImageToDataUrl(file);
                const preview = document.getElementById('sketchUploadPreview');
                preview.src = __wdSketchUpload.dataUrl;
                preview.style.display = 'block';
                document.getElementById('sketchUploadDropHint').style.display = 'none';
                document.getElementById('sketchUploadChangeHint').style.display = 'block';
            } catch (err) {
                __wdSketchUpload.dataUrl = null;
                alert(err?.message || 'שגיאה בעיבוד התמונה.');
                input.value = '';
            }
            refreshSketchUploadConfirm();
        }

        function backToSketchUploadForm() {
            showSketchUploadStep('form');
        }

        /** Step 1 → (replace only) show the deletion warning; new uploads save immediately. */
        function confirmSketchUpload() {
            const { dataUrl } = __wdSketchUpload;
            const frameType = document.getElementById('sketchUploadShape').value;
            if (!dataUrl || !frameType) return;
            if (__wdSketchUpload.hadImage) {
                document.getElementById('sketchUploadNewImg').src = dataUrl;
                showSketchUploadStep('warn');
                return;
            }
            executeSketchUpload();
        }

        function executeSketchUpload() {
            const { orderId, sketchId, dataUrl, hadImage } = __wdSketchUpload;
            const frameType = document.getElementById('sketchUploadShape').value;
            const order = mockOrders.find(o => o.id === orderId);
            const existing = sketchId ? order?.sketches?.find(s => s.id === sketchId) : null;
            if (!order || !dataUrl || !frameType || (sketchId && !existing)) return;
            if (!hasDashboardPermission('editSketchStatus') || (hadImage && !hasDashboardPermission('deleteSketchImage'))) {
                alert('אין לך הרשאה להחליף סקיצה.');
                return;
            }
            const expectedUpdatedDate = existing?.updatedDate || null;

            if (existing) {
                existing.img = dataUrl;
                existing.frameType = frameType;
                existing.status = 'פתוח לשינויים';
                addLog(orderId, `${formatSketchLogContext(order, existing)} — ${hadImage ? 'הסקיצה הוחלפה בתמונה שהועלתה על ידי העובד' : 'הועלתה תמונת סקיצה על ידי העובד'}`);
            } else {
                order.sketches = order.sketches || [];
                order.sketches.push({
                    id: `tmp_${Date.now()}`, img: dataUrl, wixFileUrl: null, size: '60x60', status: 'פתוח לשינויים',
                    source: 'upload', frameType, rugIndex: order.sketches.length, participantName: null,
                    participantId: null, includesChild: false, childrenCount: 0, updatedDate: null,
                });
                addLog(orderId, 'הועלתה תמונת סקיצה על ידי העובד');
            }
            dispatchDashboardAction('replaceSketchImage', { orderId, sketchId: sketchId || null, imageBase64: dataUrl, frameType, expectedUpdatedDate });
            closeSketchUploadModal();
            rerenderOrderDetails(orderId);
        }

        function updateSketchFrame(orderId, sketchId, frameType, selectElement) {
            const order = mockOrders.find(o => o.id === orderId);
            const sketch = order?.sketches?.find(s => s.id === sketchId);
            if (!order || !sketch || !SKETCH_FRAME_LABELS[frameType]) return;
            if (!hasDashboardPermission('editSketchStatus')) {
                alert('אין לך הרשאה לעדכן צורת סקיצה.');
                if (selectElement) selectElement.value = sketch.frameType || '';
                return;
            }
            sketch.frameType = frameType;
            addLog(orderId, `${formatSketchLogContext(order, sketch)} — צורת השטיח שונתה ל"${SKETCH_FRAME_LABELS[frameType]}" על ידי העובד`);
            dispatchDashboardAction('updateSketchFrameType', { orderId, sketchId, frameType, expectedUpdatedDate: sketch.updatedDate || null });
            rerenderOrderDetails(orderId);
        }

        function rerenderOrderDetails(orderId) {
            const w = mockWorkshops.find(x => x.id === currentWorkshopId);
            renderOrdersTable(currentWorkshopId, workshopTypeOf(w).requiresSketch);
            const row = document.getElementById(`detail-${orderId}`);
            const icon = document.getElementById(`icon-${orderId}`);
            if (row) {
                row.classList.remove('hidden');
                if (icon) icon.classList.add('-rotate-90');
            }
            applyFilters();
        }

        function executeDeleteSketch() {
            if (!hasDashboardPermission('deleteSketchImage')) {
                alert('אין לך הרשאה למחוק תמונת סקיצה.');
                closeModal('confirmModal');
                return;
            }
            const order = mockOrders.find(o => o.id === currentOrderId);
            const sketch = order.sketches.find(s => s.id === currentSketchId);
            
            sketch.img = null;
            sketch.status = 'פתוח לשינויים';
            addLog(currentOrderId, `${formatSketchLogContext(order, sketch)} — תמונת הסקיצה נמחקה על ידי העובד`);
            dispatchDashboardAction('deleteSketchImage', { orderId: currentOrderId, sketchId: currentSketchId });
            
            closeModal('confirmModal');
            
            const w = mockWorkshops.find(x => x.id === currentWorkshopId);
            let readySum = 0;
            mockOrders.filter(o => o.workshopId === w.id).forEach(o => {
                if(o.sketches) readySum += o.sketches.filter(s => isPreparedSketchStatus(s.status)).length;
            });
            w.sketchesReady = readySum;

            renderOrdersTable(currentWorkshopId, workshopTypeOf(w).requiresSketch);
            
            const row = document.getElementById(`detail-${currentOrderId}`);
            const icon = document.getElementById(`icon-${currentOrderId}`);
            if(row) {
                row.classList.remove('hidden');
                icon.classList.add('-rotate-90');
            }
            
            applyFilters();
        }

        function executeSketchStatusUpdate(orderId, sketchId, newStatus) {
            const order = mockOrders.find(o => o.id === orderId);
            const sketch = order.sketches.find(s => s.id === sketchId);
            
            const expectedUpdatedDate = sketch.updatedDate || null;
            const wasWorkshopDay = sketch.status === 'נאסף ביום הסדנה';
            sketch.status = newStatus;
            if (wasWorkshopDay && newStatus !== 'נאסף ביום הסדנה') {
                order.pickupItems = (order.pickupItems || []).filter((pi) => pi.key !== `sketch:${sketchId}`);
            }
            if (newStatus === 'נאסף ביום הסדנה') {
                const key = `sketch:${sketchId}`;
                order.pickupItems = order.pickupItems || [];
                const prev = order.pickupItems.find((pi) => pi.key === key);
                if (prev) {
                    prev.state = 'collected';
                    prev.collectedVia = 'workshop_day';
                } else order.pickupItems.push({ key, label: formatSketchLogContext(order, sketch), state: 'collected', collectedVia: 'workshop_day' });
            }
            const statusLog = newStatus === 'נאסף ביום הסדנה'
                ? `${formatSketchLogContext(order, sketch)} — סטטוס עודכן ל: ${newStatus} — הפריט סומן כנאסף ביום הסדנה`
                : `${formatSketchLogContext(order, sketch)} — סטטוס עודכן ל: ${newStatus}`;
            addLog(orderId, statusLog);
            dispatchDashboardAction('updateSketchState', { orderId, sketchId, newStatus, expectedUpdatedDate });
            
            const w = mockWorkshops.find(x => x.id === currentWorkshopId);
            let readySum = 0;
            mockOrders.filter(o => o.workshopId === w.id).forEach(o => {
                if(o.sketches) readySum += o.sketches.filter(s => isPreparedSketchStatus(s.status)).length;
            });
            w.sketchesReady = readySum;

            renderOrdersTable(currentWorkshopId, workshopTypeOf(w).requiresSketch);
            const row = document.getElementById(`detail-${orderId}`);
            const icon = document.getElementById(`icon-${orderId}`);
            if(row) {
                row.classList.remove('hidden');
                icon.classList.add('-rotate-90');
            }
        }

        /** After the pickup WhatsApp is sent, checked tufting sketches become "ממתינה לאיסוף". Persisted by markReadyForPickup. */
        function markSelectedSketchesAwaitingPickup(order, items) {
            (items || []).forEach((item) => {
                const key = String(item.key || '');
                if (!key.startsWith('sketch:')) return;
                const sketchId = key.slice('sketch:'.length);
                const sketch = (order.sketches || []).find((s) => s.id === sketchId);
                if (!sketch || sketch.status === 'ממתינה לאיסוף' || sketch.status === 'נאסף') return;
                sketch.status = 'ממתינה לאיסוף';
            });
            const workshop = mockWorkshops.find((w) => w.id === order.workshopId);
            if (!workshop) return;
            let readySum = 0;
            mockOrders.filter((o) => o.workshopId === workshop.id).forEach((o) => {
                if (o.sketches) readySum += o.sketches.filter((s) => isPreparedSketchStatus(s.status)).length;
            });
            workshop.sketchesReady = readySum;
        }

        function openPickupQueueOrder(orderId) {
            const order = mockOrders.find((o) => o.id === orderId);
            if (!order) return;
            const workshop = mockWorkshops.find((w) => w.id === order.workshopId);
            if (!workshop) return;
            openSidePanel(workshop.id, orderId);
            const row = document.getElementById(`detail-${orderId}`);
            const icon = document.getElementById(`icon-${orderId}`);
            if (row) row.classList.remove('hidden');
            if (icon) icon.classList.add('-rotate-90');
        }

        // Meta doesn't allow sending admin-typed free text — only approved
        // WhatsApp templates. The dashboard's "send WhatsApp" button only
        // (re)sends the one customer-facing approved template — "אישור
        // הזמנה" — so staff can't accidentally trigger the wrong flow.
        const WA_FIXED_TEMPLATE = 'order_confirmed';

        // Fills the CMS template's generic {{Name}}/{{Date}}/{{Time}}/{{OrderUrl}}
        // placeholders with this specific order's real data, so the preview
        // shows exactly what the customer will receive (not raw placeholders).
        function resolveWaTemplateBody(bodyTemplate, order) {
            const workshop = mockWorkshops.find(w => w.id === order.workshopId);
            const values = {
                Name: order.organizerName || 'לקוח/ה',
                Date: workshop?.date || '',
                Time: workshop?.time || '',
                OrderUrl: order.workshopType === 'tufting'
                    ? `https://www.studiohappy.art/user-selections?admin=${order.id}`
                    : '',
            };
            return (bodyTemplate || '').replace(/\{\{(Name|Date|Time|OrderUrl)\}\}/g, (_, key) => values[key] || '');
        }

        function renderWaTemplatesList() {
            const list = document.getElementById('waTemplatesList');
            if (!list) return;
            const order = mockOrders.find(o => o.id === currentOrderId);
            const template = waTemplates.find(t => t.actionKey === WA_FIXED_TEMPLATE);
            if (!template) {
                list.innerHTML = '<p class="text-xs text-gray-400">לא נמצאה תבנית "אישור הזמנה".</p>';
                return;
            }
            const resolvedBody = order ? resolveWaTemplateBody(template.body, order) : template.body;
            list.innerHTML = `
                <div class="border border-gray-200 rounded-lg p-2 bg-gray-50">
                    <p class="text-xs font-semibold text-gray-700">${template.title}</p>
                    <p class="text-xs text-gray-500 whitespace-pre-wrap" style="direction: rtl;">${escapeHtml(resolvedBody) || '(אין תצוגה מקדימה)'}</p>
                </div>
            `;
        }

        function openWaModal(orderId) {
            if (!hasDashboardPermission('sendWhatsApp')) {
                alert('אין לך הרשאה לשלוח הודעות WhatsApp.');
                return;
            }
            currentOrderId = orderId;
            const order = mockOrders.find(o => o.id === orderId);
            if (order && order.isQuoteOrder) {
                if (order.quoteDetails?.attachKind !== 'tufting') {
                    alert('בהזמנה מהצעת מחיר ניתן לשלוח קישור סקיצות רק לסדנת טאפטינג.');
                    return;
                }
                if (!confirm(`לשלוח ל-${order.organizerName || 'הלקוח'} (${order.organizerPhone}) קישור לבחירת סקיצות בוואטסאפ?`)) return;
                addLog(orderId, 'נשלח קישור לבחירת סקיצות בוואטסאפ');
                dispatchDashboardAction('sendQuoteSketchLink', { orderId });
                return;
            }
            document.getElementById('waCustomerName').innerText = order.organizerName || 'ללא שם';
            renderWaTemplatesList();
            openModal('waModal');
        }

        function sendWhatsApp() {
            if (!hasDashboardPermission('sendWhatsApp')) {
                alert('אין לך הרשאה לשלוח הודעות WhatsApp.');
                closeModal('waModal');
                return;
            }
            const order = mockOrders.find(o => o.id === currentOrderId);

            addLog(currentOrderId, 'נשלחה הודעת וואטסאפ - אישור הזמנה');
            dispatchDashboardAction('sendWhatsApp', {
                orderId: currentOrderId,
                phone: order.organizerPhone,
                template: WA_FIXED_TEMPLATE,
            });
            closeModal('waModal');
            
            // Refresh inline log to show the new message sent action
            const w = mockWorkshops.find(x => x.id === currentWorkshopId);
            renderOrdersTable(currentWorkshopId, workshopTypeOf(w).requiresSketch);
            const row = document.getElementById(`detail-${currentOrderId}`);
            const icon = document.getElementById(`icon-${currentOrderId}`);
            if(row) {
                row.classList.remove('hidden');
                icon.classList.add('-rotate-90');
            }
        }

        function getCurrentActorName() {
            return (currentDashboardUser && currentDashboardUser.name) ? currentDashboardUser.name : 'מערכת';
        }

        function formatClientLogTime(date = new Date()) {
            const d = date instanceof Date ? date : new Date(date);
            const day = d.getDate().toString().padStart(2, '0');
            const month = (d.getMonth() + 1).toString().padStart(2, '0');
            const hours = d.getHours().toString().padStart(2, '0');
            const minutes = d.getMinutes().toString().padStart(2, '0');
            return `${day}/${month} ${hours}:${minutes}`;
        }

        function addLog(orderId, actionText) {
            const order = mockOrders.find(o => o.id === orderId);
            if (!order) return;
            const timeStr = formatClientLogTime();
            const userName = getCurrentActorName();
            if (!order.logs) order.logs = [];
            order.logs.unshift({ time: timeStr, user: userName, action: actionText });
            // console.log(`[workshops-dashboard] ${timeStr} • ${userName}: ${actionText}`);
        }

        function formatIsraelDateTime(iso) {
            if (!iso) return '';
            const d = new Date(iso);
            if (Number.isNaN(d.getTime())) return '';
            return d.toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
        }

        function buildSketchUploadStatusHtml(o) {
            const su = o.sketchUpload;
            if (!su) return '';
            let text;
            if (su.open && su.overridden) text = `העלאת סקיצות פתוחה ידנית עד ${formatIsraelDateTime(su.deadline)}`;
            else if (su.open) text = `העלאת סקיצות פתוחה עד ${formatIsraelDateTime(su.deadline)}`;
            else text = `העלאת סקיצות חסומה (נסגרה ב-${formatIsraelDateTime(su.deadline)})`;
            const cls = su.open ? 'text-emerald-700' : 'text-red-600';
            const icon = su.open ? 'ph-lock-simple-open' : 'ph-lock-simple';
            const btn = hasDashboardPermission('editSketchStatus')
                ? `<button type="button" onclick="openSketchUnlockModal('${o.id}', event)" class="underline text-primary hover:text-primary-hover">${su.open && !su.overridden ? 'הארכה' : su.overridden ? 'שינוי' : 'פתח העלאה'}</button>`
                : '';
            const closeBtn = (su.overridden && hasDashboardPermission('editSketchStatus'))
                ? `<button type="button" onclick="event.stopPropagation(); clearSketchUnlock('${o.id}')" class="underline text-red-600 hover:text-red-700">סגור פתיחה</button>`
                : '';
            return `<div class="px-8 pb-2 pt-0 w-full"><p class="text-[11px] ${cls} flex items-center gap-1.5 flex-wrap"><i class="ph ${icon}"></i>${text}${btn ? ' · ' + btn : ''}${closeBtn ? ' · ' + closeBtn : ''}</p></div>`;
        }

        function toDateTimeLocalValue(date) {
            const pad = (n) => String(n).padStart(2, '0');
            return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
        }

        function openSketchUnlockModal(orderId, event) {
            if (event) event.stopPropagation();
            const o = mockOrders.find(x => x.id === orderId);
            if (!o || !o.sketchUpload) return;
            currentOrderId = orderId;
            const su = o.sketchUpload;
            document.getElementById('sketchUnlockModalStatus').innerText = su.open
                ? `כרגע פתוח עד ${formatIsraelDateTime(su.deadline)}`
                : `כרגע חסום · המועד המקורי: ${formatIsraelDateTime(su.originalDeadline)}`;
            const base = su.overridden && su.deadline ? new Date(su.deadline) : new Date(Date.now() + 24 * 60 * 60 * 1000);
            const input = document.getElementById('sketchUnlockUntil');
            input.min = toDateTimeLocalValue(new Date());
            input.value = toDateTimeLocalValue(base);
            document.getElementById('clearSketchUnlockBtn').classList.toggle('hidden', !su.overridden);
            document.querySelectorAll('input[name="sketchReadyMode"]').forEach(r => { r.checked = false; });
            const hasReady = (o.sketches || []).some(s => s.status === 'מוכנה');
            document.getElementById('sketchUnlockReadyChoice').classList.toggle('hidden', !hasReady);
            refreshSketchUnlockChoice();
            openModal('sketchUnlockModal');
        }

        function refreshSketchUnlockChoice() {
            const o = mockOrders.find(x => x.id === currentOrderId);
            const btn = document.getElementById('saveSketchUnlockBtn');
            const warn = document.getElementById('sketchUnlockChoiceWarn');
            if (!o || !btn) return;
            const sketches = o.sketches || [];
            if (!sketches.some(s => s.status === 'מוכנה')) {
                btn.disabled = false;
                warn.classList.add('hidden');
                return;
            }
            const picked = document.querySelector('input[name="sketchReadyMode"]:checked');
            const openCount = sketches.filter(s => !s.status || s.status === 'פתוח לשינויים').length
                + Math.max(0, (o.rugCount || 0) - sketches.length);
            const blocked = picked && picked.value === 'keep' && openCount === 0;
            warn.classList.toggle('hidden', !blocked);
            btn.disabled = !picked || blocked;
        }

        function saveSketchUnlock() {
            const value = document.getElementById('sketchUnlockUntil').value;
            const until = value ? new Date(value) : null;
            if (!until || Number.isNaN(until.getTime()) || until.getTime() <= Date.now()) {
                alert('יש לבחור תאריך ושעה עתידיים.');
                return;
            }
            const payload = { orderId: currentOrderId, untilIso: until.toISOString() };
            const picked = document.querySelector('input[name="sketchReadyMode"]:checked');
            if (!document.getElementById('sketchUnlockReadyChoice').classList.contains('hidden')) {
                if (!picked) return;
                payload.allowReadyEdit = picked.value === 'allow';
            }
            dispatchDashboardAction('setSketchUploadOverride', payload);
            closeModal('sketchUnlockModal');
        }

        function clearSketchUnlock(orderId) {
            if (typeof orderId === 'string') currentOrderId = orderId;
            dispatchDashboardAction('setSketchUploadOverride', { orderId: currentOrderId, untilIso: null });
            closeModal('sketchUnlockModal');
        }

        // --- Admin: change a sketch's canvas size ---
        let __wdSizeEdit = null; // { orderId, sketchId, current, expectedUpdatedDate }

        function openSketchSizeModal(orderId, sketchId, event) {
            if (event) event.stopPropagation();
            if (!hasDashboardPermission('manageOrdersSystem')) {
                alert('רק מנהל מערכת יכול לשנות גודל סקיצה.');
                return;
            }
            const order = mockOrders.find(o => o.id === orderId);
            const sketch = order && (order.sketches || []).find(s => s.id === sketchId);
            const isQuote = !!order?.isQuoteOrder;
            if (!sketch && !isQuote) return;
            const current = isQuote ? (order.quoteDetails?.rugSize || '') : (sketch.size || '60x60');
            __wdSizeEdit = { orderId, sketchId, current, expectedUpdatedDate: sketch?.updatedDate || null };
            document.getElementById('sketchSize35Row').classList.toggle('hidden', !isQuote);
            document.getElementById('sketchSizePaidHint').classList.toggle('hidden', isQuote);
            document.getElementById('sketchSizeCurrent').innerText = `גודל נוכחי: ${current || 'לא נבחר'}${isQuote ? ' · השינוי חל על כל השטיחים בסדנה' : ''}`;
            document.querySelectorAll('input[name="sketchSizeChoice"]').forEach(r => { r.checked = false; });
            document.getElementById('sketchSizeNote').value = '';
            refreshSketchSizeChoice();
            openModal('sketchSizeModal');
        }

        function refreshSketchSizeChoice() {
            const picked = document.querySelector('input[name="sketchSizeChoice"]:checked');
            const btn = document.getElementById('saveSketchSizeBtn');
            if (btn) btn.disabled = !picked || !__wdSizeEdit || picked.value === __wdSizeEdit.current;
        }

        function saveSketchSize() {
            const picked = document.querySelector('input[name="sketchSizeChoice"]:checked');
            if (!picked || !__wdSizeEdit || picked.value === __wdSizeEdit.current) return;
            const note = document.getElementById('sketchSizeNote').value.trim();
            const { orderId, sketchId, current, expectedUpdatedDate } = __wdSizeEdit;
            const target = mockOrders.find(o => o.id === orderId);
            if (target?.isQuoteOrder) {
                (target.sketches || []).forEach(s => { s.size = picked.value; });
                if (target.quoteDetails) target.quoteDetails.rugSize = picked.value;
            } else {
                const sketch = (target?.sketches || []).find(s => s.id === sketchId);
                if (sketch) sketch.size = picked.value;
            }
            addLog(orderId, `גודל הסקיצה שונה מ-${current || 'לא נבחר'} ל-${picked.value}${note ? ` — הערה: ${note}` : ''}`);
            dispatchDashboardAction('updateSketchSize', { orderId, sketchId, size: picked.value, note, expectedUpdatedDate });
            closeModal('sketchSizeModal');
            const order = mockOrders.find(o => o.id === orderId);
            if (order) reopenOrderDetailRow(orderId, order.workshopId);
        }
        function openNoteModal(orderId) {
            currentOrderId = orderId;
            const canEdit = hasDashboardPermission('editOrderNotes');
            const textEl = document.getElementById('newNoteText');
            const saveBtn = document.getElementById('saveNoteBtn');
            textEl.value = mockOrders.find(o => o.id === orderId).notes || '';
            textEl.readOnly = !canEdit;
            textEl.classList.toggle('bg-gray-100', !canEdit);
            if (saveBtn) saveBtn.classList.toggle('hidden', !canEdit);
            openModal('noteModal');
        }

        function saveNote() {
            if (!hasDashboardPermission('editOrderNotes')) {
                alert('אין לך הרשאה לעדכן הערות הזמנה.');
                return;
            }
            const note = document.getElementById('newNoteText').value;
            mockOrders.find(o => o.id === currentOrderId).notes = note;
            addLog(currentOrderId, 'הערת הזמנה עודכנה.');
            dispatchDashboardAction('updateOrderInternalNotes', { orderId: currentOrderId, text: note });
            closeModal('noteModal');
            
            const w = mockWorkshops.find(x => x.id === currentWorkshopId);
            renderOrdersTable(currentWorkshopId, workshopTypeOf(w).requiresSketch);
            
            const row = document.getElementById(`detail-${currentOrderId}`);
            const icon = document.getElementById(`icon-${currentOrderId}`);
            if(row) {
                row.classList.remove('hidden');
                icon.classList.add('-rotate-90');
            }
        }

        function openTemplatesManager() {
            if (!hasDashboardPermission('manageTemplates')) {
                alert('אין לך הרשאה לנהל תבניות הודעה.');
                return;
            }
            openModal('templatesModal');
        }

        function renderTemplatesManager() {
            const container = document.getElementById('templatesList');
            container.innerHTML = '';
            waTemplates.forEach(t => {
                const systemBadge = t.isSystem ? `<span class="bg-gray-200 text-gray-600 px-2 py-0.5 rounded text-xs ml-2 font-medium">תבנית מערכת</span>` : '';
                const editBtn = t.isSystem ? 
                    `<i class="ph ph-lock-key text-gray-300 text-lg" title="לא ניתן לערוך או למחוק תבניות מערכת"></i>` : 
                    `<button onclick="openTemplateEditor('${t.id}')" class="text-gray-400 hover:text-primary transition-colors" title="ערוך"><i class="ph ph-pencil-simple text-lg"></i></button>`;
                
                container.innerHTML += `
                <div class="bg-white border border-gray-200 rounded-lg p-4 shadow-sm flex flex-col gap-2 relative">
                    <h4 class="font-bold text-gray-800 flex items-center">${t.title} ${systemBadge}</h4>
                    <p class="text-sm text-gray-600 whitespace-pre-wrap bg-gray-50 p-2 rounded border border-gray-100">${t.body}</p>
                    <div class="absolute top-4 left-4 flex gap-2">
                        ${editBtn}
                    </div>
                </div>`;
            });
        }
        
        function openTemplateEditor(templateId = null) {
            const modalTitle = document.getElementById('templateEditTitle');
            const nameInput = document.getElementById('editTemplateName');
            const bodyInput = document.getElementById('editTemplateBody');
            const idInput = document.getElementById('editTemplateId');
            const deleteBtn = document.getElementById('deleteTemplateBtn');

            if (templateId) {
                const t = waTemplates.find(x => x.id === templateId);
                modalTitle.innerText = 'עריכת תבנית';
                nameInput.value = t.title;
                bodyInput.value = t.body;
                idInput.value = t.id;
                deleteBtn.classList.remove('hidden');
            } else {
                modalTitle.innerText = 'יצירת תבנית חדשה';
                nameInput.value = '';
                bodyInput.value = '';
                idInput.value = '';
                deleteBtn.classList.add('hidden');
            }

            openModal('templateEditModal');
        }

        function closeTemplateEditor() {
            closeModal('templateEditModal');
        }

        function saveTemplate() {
            if (!hasDashboardPermission('manageTemplates')) {
                alert('אין לך הרשאה לנהל תבניות הודעה.');
                return;
            }
            const id = document.getElementById('editTemplateId').value;
            const title = document.getElementById('editTemplateName').value.trim();
            const body = document.getElementById('editTemplateBody').value.trim();

            if (!title || !body) {
                return; // basic validation
            }

            if (id) {
                const t = waTemplates.find(x => x.id === id);
                if (t && !t.isSystem) {
                    t.title = title;
                    t.body = body;
                }
            } else {
                waTemplates.push({
                    id: 't_custom_' + Date.now(),
                    title: title,
                    body: body,
                    isSystem: false
                });
            }

            dispatchDashboardAction('saveTemplate', { id: id || null, title, body, use: 'orders' });
            renderTemplatesManager();
            closeTemplateEditor();
        }

        function deleteTemplate() {
            if (!hasDashboardPermission('manageTemplates')) {
                alert('אין לך הרשאה לנהל תבניות הודעה.');
                return;
            }
            const id = document.getElementById('editTemplateId').value;
            const index = waTemplates.findIndex(x => x.id === id);
            
            if (index > -1 && !waTemplates[index].isSystem) {
                waTemplates.splice(index, 1);
            }
            
            dispatchDashboardAction('deleteTemplate', { id });
            renderTemplatesManager();
            closeTemplateEditor();
        }

// ============================================================
// ===================  צוות ומשמרות (Phase 2, Module B core)  ===================
// ============================================================
// Isolated, additive module: does not read/write any of the order-management
// state above. All functions/ids are prefixed sa*/Sa/StaffAdmin to avoid clashes.
(function () {
    let saCurrentView = 'list';
    let saData = null;
    let saMonthKey = new Date().toISOString().slice(0, 7);
    let saNudgeTargetIds = [];

    function currentMonthInputValue() {
        const el = document.getElementById('saMonthPicker');
        return (el && el.value) || saMonthKey;
    }

    window.switchDashboardTab = function (tab) {
        const ordersMain = document.getElementById('wdOrdersMain');
        const pickupSection = document.getElementById('wdPickupSection');
        const staffSection = document.getElementById('wdStaffAdminSection');
        const ordersBtn = document.getElementById('wdTabOrdersBtn');
        const pickupBtn = document.getElementById('wdTabPickupBtn');
        const staffBtn = document.getElementById('wdTabStaffBtn');
        if (!ordersMain || !staffSection) return;

        const showStaff = tab === 'staff';
        const showPickup = tab === 'pickup';
        const showOrders = !showStaff && !showPickup;

        ordersMain.classList.toggle('hidden', !showOrders);
        if (pickupSection) pickupSection.classList.toggle('hidden', !showPickup);
        staffSection.classList.toggle('hidden', !showStaff);

        [[ordersBtn, showOrders], [pickupBtn, showPickup], [staffBtn, showStaff]].forEach(([btn, active]) => {
            if (!btn) return;
            btn.classList.toggle('bg-white', active);
            btn.classList.toggle('shadow-sm', active);
            btn.classList.toggle('text-primary', active);
            btn.classList.toggle('text-gray-600', !active);
        });

        if (showStaff && !saData) {
            const monthEl = document.getElementById('saMonthPicker');
            if (monthEl && !monthEl.value) monthEl.value = saMonthKey;
            loadStaffAdminTab();
        }

        if (showPickup) {
            if (!__wdPickupQueueData) {
                loadPickupQueueTab();
            } else {
                renderPickupQueueList();
            }
        }
    };

    function loadStaffAdminTab() {
        saMonthKey = currentMonthInputValue();
        if (window.__wdStaffDebug) window.__wdStaffDebug('load requested', { monthKey: saMonthKey });
        dispatchDashboardAction('staffAdmin:load', { monthKey: saMonthKey });
    }
    window.refreshStaffAdminTab = loadStaffAdminTab;
    window.onStaffAdminMonthChange = loadStaffAdminTab;

    window.setStaffAdminView = function (view) {
        saCurrentView = view;
        ['saViewListBtn', 'saViewHeatmapBtn', 'saViewEmployeesBtn'].forEach(id => {
            const btn = document.getElementById(id);
            if (!btn) return;
            const active = id === `saView${view.charAt(0).toUpperCase()}${view.slice(1)}Btn`;
            btn.classList.toggle('bg-white', active);
            btn.classList.toggle('shadow-sm', active);
            btn.classList.toggle('text-primary', active);
            btn.classList.toggle('text-gray-600', !active);
        });
        renderStaffAdminContent();
    };

    const COVERAGE_LABELS = {
        FULL: 'מכוסה', PARTIAL: 'חלקי', NONE: 'ללא הגשות',
        NO_WORKSHOPS: 'אין סדנאות', HOLIDAY: 'חג',
    };
    const COVERAGE_COLORS = {
        FULL: '#DCFCE7', PARTIAL: '#FEF9C3', NONE: '#FEE2E2',
        NO_WORKSHOPS: '#F3F4F6', HOLIDAY: '#E0E7FF',
    };

    function formatDateHe(dateKey) {
        const d = new Date(`${dateKey}T12:00:00Z`);
        return d.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit' });
    }

    function renderStaffHeatmap() {
        if (!saData) return '';
        const cells = saData.days.map(day => `
            <div class="rounded-lg border border-gray-200 p-2 text-center text-xs flex flex-col gap-1" style="background:${COVERAGE_COLORS[day.coverage] || '#fff'}" title="${day.workshopCount} סדנאות, ${day.submittedCount} הגישו">
                <strong>${formatDateHe(day.date)}</strong>
                <span>${COVERAGE_LABELS[day.coverage] || day.coverage}</span>
                ${day.workshopCount ? `<span class="text-gray-500">${day.submittedCount}/${day.workshopCount * 2}</span>` : ''}
            </div>
        `).join('');
        return `<div class="grid grid-cols-7 gap-2">${cells}</div>`;
    }

    function renderStaffList() {
        if (!saData) return '';
        if (!saData.upcomingWorkshops.length) {
            return '<p class="text-sm text-gray-400 text-center py-10">אין סדנאות קרובות בחודש זה.</p>';
        }
        const rows = saData.upcomingWorkshops.map(w => {
            const candidates = w.candidateEmployees.length
                ? w.candidateEmployees.map(c => `<span class="px-2 py-0.5 bg-gray-100 rounded-md text-xs">${c.name}</span>`).join(' ')
                : '<span class="text-xs text-red-500">אין עדיין מועמדים</span>';
            const dateStr = new Date(w.workshopStart).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
            return `
                <tr class="border-b border-gray-100">
                    <td class="px-4 py-3 text-sm font-medium text-gray-700">${dateStr}</td>
                    <td class="px-4 py-3 text-sm text-gray-600">${w.organizerName || ''}</td>
                    <td class="px-4 py-3 text-sm text-gray-600">${w.adults + w.children}</td>
                    <td class="px-4 py-3 flex flex-wrap gap-1">${candidates}</td>
                </tr>`;
        }).join('');
        return `
            <table class="w-full text-right">
                <thead><tr class="text-xs text-gray-500 border-b border-gray-200">
                    <th class="px-4 py-2">תאריך ושעה</th><th class="px-4 py-2">מזמין/ה</th><th class="px-4 py-2">משתתפים</th><th class="px-4 py-2">מועמדים למשמרת</th>
                </tr></thead>
                <tbody>${rows}</tbody>
            </table>`;
    }

    function renderStaffEmployees() {
        if (!saData) return '';
        const rows = saData.employees.map(e => `
            <tr class="border-b border-gray-100">
                <td class="px-4 py-3 text-sm font-medium text-gray-700 flex items-center gap-2">
                    <span class="w-3 h-3 rounded-full inline-block" style="background:${e.color || '#ccc'}"></span>${e.displayName}
                </td>
                <td class="px-4 py-3 text-xs text-gray-500">${e.roleLabel}${e.isTrainee ? ' (חניכה)' : ''}</td>
                <td class="px-4 py-3 text-xs text-gray-600">${e.skills.map(s => s.name).join(', ') || '—'}</td>
                <td class="px-4 py-3 text-xs text-gray-600">${e.minShiftsPerMonth ?? '—'}</td>
                <td class="px-4 py-3 text-xs">${e.active ? '<span class="text-green-600">פעיל/ה</span>' : '<span class="text-gray-400">לא פעיל/ה</span>'}</td>
                <td class="px-4 py-3 flex items-center gap-2">
                    <input type="checkbox" class="sa-emp-check" data-id="${e.id}">
                    <button onclick="openStaffEmployeeModal('${e.id}')" class="text-xs text-primary hover:underline">עריכה</button>
                </td>
            </tr>`).join('');
        return `
            <div class="flex justify-end mb-3">
                <button onclick="openStaffNudgeModal('selected')" class="text-sm bg-green-500 hover:bg-green-600 text-white px-3 py-1.5 rounded-lg flex items-center gap-1.5">
                    <i class="ph ph-whatsapp-logo"></i> שלח תזכורת לנבחרים
                </button>
            </div>
            <table class="w-full text-right">
                <thead><tr class="text-xs text-gray-500 border-b border-gray-200">
                    <th class="px-4 py-2">שם</th><th class="px-4 py-2">תפקיד</th><th class="px-4 py-2">סקילים</th><th class="px-4 py-2">מכסה חודשית</th><th class="px-4 py-2">סטטוס</th><th class="px-4 py-2"></th>
                </tr></thead>
                <tbody>${rows}</tbody>
            </table>`;
    }

    function renderStaffAdminContent() {
        const container = document.getElementById('saContentContainer');
        if (!container) return;
        if (!saData) {
            container.innerHTML = '<p class="text-sm text-gray-400 text-center py-10">טוען נתוני צוות...</p>';
            return;
        }
        if (saCurrentView === 'heatmap') container.innerHTML = renderStaffHeatmap();
        else if (saCurrentView === 'employees') container.innerHTML = renderStaffEmployees();
        else container.innerHTML = renderStaffList();
    }

    window.renderStaffAdminData = function (data) {
        if (data && data.error) {
            if (window.__wdStaffDebug) window.__wdStaffDebug('load failed', { message: data.message || 'unknown' });
            const container = document.getElementById('saContentContainer');
            if (container) container.innerHTML = '<p class="text-sm text-red-500 text-center py-10">אין הרשאה לצפות בנתוני צוות.</p>';
            return;
        }
        if (window.__wdStaffDebug) {
            window.__wdStaffDebug('load ok', {
                monthKey: data?.monthKey,
                employees: data?.employees?.length ?? 0,
                days: data?.days?.length ?? 0,
                workshops: data?.upcomingWorkshops?.length ?? 0,
            });
        }
        saData = data;
        renderStaffAdminContent();
    };

    window.handleStaffAdminActionResult = function (result) {
        if (result.type === 'sendAvailabilityNudge') {
            closeModal('saNudgeModal');
            const skippedCount = (result.skipped || []).length;
            alert(`נשלחו ${result.sent || 0} הודעות.${skippedCount ? ` דילוג על ${skippedCount} (ללא טלפון/שגיאה).` : ''}`);
        }
        if (result.type === 'updateEmployeeProfile') {
            closeModal('saEmployeeModal');
        }
    };

    window.openStaffEmployeeModal = function (id) {
        const emp = (saData?.employees || []).find(e => e.id === id);
        if (!emp) return;
        document.getElementById('saEmpId').value = emp.id;
        document.getElementById('saEmployeeModalTitle').innerText = `עריכת ${emp.displayName}`;
        document.getElementById('saEmpMinShifts').value = emp.minShiftsPerMonth ?? '';
        document.getElementById('saEmpMinHours').value = emp.minShiftHours ?? '';
        document.getElementById('saEmpColor').value = emp.color || '#6B7280';
        document.getElementById('saEmpPriorityRank').value = emp.priorityRank ?? '';
        document.getElementById('saEmpPhone').value = emp.phone || '';
        document.getElementById('saEmpActive').checked = !!emp.active;
        openModal('saEmployeeModal');
    };

    window.saveStaffEmployee = function () {
        const id = document.getElementById('saEmpId').value;
        if (!id) return;
        const patch = {
            minShiftsPerMonth: Number(document.getElementById('saEmpMinShifts').value) || null,
            minShiftHours: Number(document.getElementById('saEmpMinHours').value) || null,
            color: document.getElementById('saEmpColor').value || null,
            priorityRank: Number(document.getElementById('saEmpPriorityRank').value) || null,
            phone: document.getElementById('saEmpPhone').value.trim(),
            active: document.getElementById('saEmpActive').checked,
        };
        dispatchDashboardAction('staffAdmin:updateEmployee', { id, patch });
    };

    window.openStaffNudgeModal = function (mode) {
        if (mode === 'selected') {
            saNudgeTargetIds = Array.from(document.querySelectorAll('.sa-emp-check:checked')).map(el => el.dataset.id);
        } else {
            saNudgeTargetIds = (saData?.employees || []).filter(e => e.active).map(e => e.id);
        }
        if (!saNudgeTargetIds.length) {
            alert('לא נבחרו עובדים.');
            return;
        }
        document.getElementById('saNudgeTargetLabel').innerText = `נמענים: ${saNudgeTargetIds.length} עובדים`;
        document.getElementById('saNudgeText').value = 'היי! תזכורת קטנה להגיש זמינות למשמרות החודש הקרוב 😊';
        openModal('saNudgeModal');
    };

    window.sendStaffNudge = function () {
        const text = document.getElementById('saNudgeText').value.trim();
        if (!text || !saNudgeTargetIds.length) return;
        dispatchDashboardAction('staffAdmin:sendNudge', { roleIds: saNudgeTargetIds, message: text });
    };
})();

// ============================================================
// ===  חשיפה מפורשת ל-window - חובה עבור onclick="..." בתוך ה-HTML  ===
// ============================================================
window.applyFilters = applyFilters;
window.onFilterInputChange = onFilterInputChange;
window.onSearchInputChange = onSearchInputChange;
window.clearFilters = clearFilters;
window.toggleFiltersPanel = toggleFiltersPanel;
window.__wdGoToPage = __wdGoToPage;
window.closeModal = closeModal;
window.closeSidePanel = closeSidePanel;
window.closeTemplateEditor = closeTemplateEditor;
window.closeUnapprovedModal = closeUnapprovedModal;
window.openOrderSketchUpload = openOrderSketchUpload;
window.openSketchUploadModal = openSketchUploadModal;
window.closeSketchUploadModal = closeSketchUploadModal;
window.refreshSketchUploadConfirm = refreshSketchUploadConfirm;
window.onSketchUploadFileChange = onSketchUploadFileChange;
window.confirmSketchUpload = confirmSketchUpload;
window.executeSketchUpload = executeSketchUpload;
window.backToSketchUploadForm = backToSketchUploadForm;
window.updateSketchFrame = updateSketchFrame;
window.confirmUnapprovedDeleteWarning = confirmUnapprovedDeleteWarning;
window.deleteTemplate = deleteTemplate;
window.downloadSketchImage = downloadSketchImage;
window.openFullscreenImg = openFullscreenImg;
window.openNoteModal = openNoteModal;
window.openTemplateEditor = openTemplateEditor;
window.openTemplatesManager = openTemplatesManager;
window.toggleHeaderUserMenu = toggleHeaderUserMenu;
window.logoutFromDashboard = logoutFromDashboard;
window.openWaModal = openWaModal;
window.reprintCheckinReceipts = reprintCheckinReceipts;
window.refreshDashboard = refreshDashboard;
window.saveNote = saveNote;
window.openSketchSizeModal = openSketchSizeModal;
window.refreshSketchSizeChoice = refreshSketchSizeChoice;
window.saveSketchSize = saveSketchSize;
window.openSketchUnlockModal = openSketchUnlockModal;
window.saveSketchUnlock = saveSketchUnlock;
window.refreshSketchUnlockChoice = refreshSketchUnlockChoice;
window.clearSketchUnlock = clearSketchUnlock;
window.saveTemplate = saveTemplate;
window.scrollCarousel = scrollCarousel;
window.sendWhatsApp = sendWhatsApp;
window.openOrderDebug = openOrderDebug;
window.lookupOrderDebugFromInput = lookupOrderDebugFromInput;
window.lookupOrderDebugFromModal = lookupOrderDebugFromModal;
window.onShowAllOrdersChange = onShowAllOrdersChange;
window.onShowPastWorkshopsChange = onShowPastWorkshopsChange;
window.onDateRangeFilterChange = onDateRangeFilterChange;
window.toggleAlertFilter = toggleAlertFilter;
window.toggleInlineLogs = toggleInlineLogs;
window.updateSketchStatus = updateSketchStatus;
window.resendPromoCoupon = resendPromoCoupon;
window.cancelPromoCouponNoShow = cancelPromoCouponNoShow;
window.openRescheduleApproveModal = openRescheduleApproveModal;
window.updateRescheduleApproveBtn = updateRescheduleApproveBtn;
window.confirmRescheduleApprove = confirmRescheduleApprove;
window.openRescheduleRejectModal = openRescheduleRejectModal;
window.confirmRescheduleReject = confirmRescheduleReject;
window.toggleInstructorsTooltip = toggleInstructorsTooltip;
window.openPickupModal = openPickupModal;
window.pickCeramicPhoto = pickCeramicPhoto;
window.addCeramicPiece = addCeramicPiece;
window.openPickupQueueOrder = openPickupQueueOrder;
window.copyPromoCouponTag = copyPromoCouponTag;
window.confirmSendPickupReady = confirmSendPickupReady;
window.executeSendPickupReady = executeSendPickupReady;
window.collectPickupItem = collectPickupItem;
window.confirmPickupNotReady = confirmPickupNotReady;
window.cancelPickupNotReady = cancelPickupNotReady;
window.handlePickupNotReadyError = handlePickupNotReadyError;


// ============================================================
// ===================  רישום ה-Custom Element  ===================
// ============================================================
class WorkshopsDashboardElement extends HTMLElement {
    static get observedAttributes() {
        return ['dashboard-data', 'sketch-download', 'action-error', 'staff-admin-data', 'staff-admin-action-result', 'order-debug', 'order-search-results', 'pickup-queue-data', 'order-promo-coupons', 'today-pickups'];
    }

    connectedCallback() {
        __wdInjectGlobalAssets();
        __wdHostElement = this;

        // בקובץ המקורי ה-RTL הוגדר על תגית ה-<html> (dir="rtl").
        // כשהתוכן רץ בתוך עמוד וויקס שאינו RTL כברירת מחדל, זה גורם
        // להיפוך של סדר עמודות בטבלאות/flex (גם אם הקלאסים text-right/text-left נשארים).
        // לכן קובעים RTL ישירות על האלמנט עצמו:
        this.setAttribute('dir', 'rtl');
        this.setAttribute('lang', 'he');

        // מציגים קודם את מסך הטעינה + את תוכן הדאשבורד (מוסתר מתחתיו),
        // כדי שהנתונים כבר יהיו מוכנים ברגע שמסך הטעינה נעלם.
        this.innerHTML = __wdLoadingHtml + __wdTemplateHtml;
        // console.log('[staff-admin] connectedCallback', {
//             hasStaffTabBtn: !!this.querySelector('#wdTabStaffBtn'),
//             hasStaffSection: !!this.querySelector('#wdStaffAdminSection'),
//         });

        // ממתינים לפריים הבא כדי לוודא שה-DOM התייצב וש-Tailwind
        // ביצע סריקה ראשונית, ורק אז מריצים את פונקציית האתחול המקורית
        requestAnimationFrame(function () {
            if (typeof init === 'function') {
                init();
            }
            // אם הנתונים כבר הגיעו (attributeChangedCallback רץ לפני ש-innerHTML
            // הוזרק ל-DOM), מציגים אותם כעת שה-DOM מוכן.
            if (__wdAccessDenied) {
                __wdShowAccessDenied();
            } else if (__wdDataLoaded) {
                renderCurrentUser();
                populateFilterOptions();
                applyFilters();
                renderTemplatesManager();
                __wdHideLoadingOverlay();
            }
        });

        // אם התכונה dashboard-data כבר הוגדרה לפני החיבור ל-DOM, אין
        // attributeChangedCallback שיירוץ מחדש — קוראים לנתונים ישירות.
        const existing = this.getAttribute('dashboard-data');
        if (existing) {
            this.attributeChangedCallback('dashboard-data', null, existing);
        }
    }

    disconnectedCallback() {
        stopAutoDataRefresh();
        clearRefreshSafetyTimer();
    }

    attributeChangedCallback(name, oldValue, newValue) {
        if (name === 'order-debug') {
            if (!newValue || newValue === oldValue) return;
            handleOrderDebugAttribute(newValue);
            return;
        }

        if (name === 'sketch-download') {
            if (!newValue || newValue === oldValue) return;
            handleSketchDownloadAttribute(newValue);
            return;
        }

        if (name === 'action-error') {
            if (!newValue || newValue === oldValue) return;
            try {
                const info = JSON.parse(newValue);
                if (info?.code === 'NOT_READY_CONFIRMATION_REQUIRED' && typeof window.handlePickupNotReadyError === 'function') {
                    window.handlePickupNotReadyError(info);
                } else if (info?.message) {
                    alert(info.message);
                }
            } catch (err) {
                console.error('[workshops-dashboard] Failed to parse action-error attribute:', err);
            }
            return;
        }

        if (name === 'staff-admin-data') {
            if (!newValue || newValue === oldValue) return;
            try {
                if (typeof window.renderStaffAdminData === 'function') window.renderStaffAdminData(JSON.parse(newValue));
            } catch (err) {
                console.error('[workshops-dashboard] Failed to parse staff-admin-data attribute:', err);
            }
            return;
        }

        if (name === 'staff-admin-action-result') {
            if (!newValue || newValue === oldValue) return;
            try {
                if (typeof window.handleStaffAdminActionResult === 'function') window.handleStaffAdminActionResult(JSON.parse(newValue));
            } catch (err) {
                console.error('[workshops-dashboard] Failed to parse staff-admin-action-result attribute:', err);
            }
            return;
        }

        if (name === 'order-search-results') {
            if (!newValue || newValue === oldValue) return;
            try {
                if (typeof window.__wdHandleOrderSearchResults === 'function') window.__wdHandleOrderSearchResults(JSON.parse(newValue));
            } catch (err) {
                console.error('[workshops-dashboard] Failed to parse order-search-results attribute:', err);
            }
            return;
        }

        if (name === 'pickup-queue-data') {
            if (!newValue || newValue === oldValue) return;
            try {
                if (typeof window.__wdHandlePickupQueueData === 'function') window.__wdHandlePickupQueueData(JSON.parse(newValue));
            } catch (err) {
                console.error('[workshops-dashboard] Failed to parse pickup-queue-data attribute:', err);
            }
            return;
        }

        if (name === 'today-pickups') {
            if (!newValue || newValue === oldValue) return;
            try {
                if (typeof window.__wdHandleTodayPickups === 'function') window.__wdHandleTodayPickups(JSON.parse(newValue));
            } catch (err) {
                console.error('[workshops-dashboard] Failed to parse today-pickups attribute:', err);
            }
            return;
        }

        if (name === 'order-promo-coupons') {
            if (!newValue || newValue === oldValue) return;
            try {
                if (typeof window.__wdHandlePromoCouponTags === 'function') window.__wdHandlePromoCouponTags(JSON.parse(newValue));
            } catch (err) {
                console.error('[workshops-dashboard] Failed to parse order-promo-coupons attribute:', err);
            }
            return;
        }

        if (name !== 'dashboard-data' || !newValue) return;
        if (newValue === oldValue) return;
        const isDuplicateJson = newValue === __wdLastDataJson;
        if (isDuplicateJson && !__wdIsDataRefreshing) return;
        __wdLastDataJson = newValue;
        try {
            const data = JSON.parse(newValue);
            const isLightRefreshPayload = !!(data && data.refreshOnly);
            if (data && typeof data === 'object') {
                delete data.__fetchedAt;
                delete data.refreshOnly;
            }
            if (isDuplicateJson && __wdIsDataRefreshing) {
                __wdLastDataRefreshAt = new Date();
                renderLastDataRefreshLabel();
                clearRefreshSafetyTimer();
                setDataRefreshLoading(false);
                return;
            }
            applyDashboardData(data, { isLightRefresh: isLightRefreshPayload });
        } catch (err) {
            console.error('[workshops-dashboard] Failed to parse dashboard-data attribute:', err);
            clearRefreshSafetyTimer();
            setDataRefreshLoading(false);
        }
    }
}

if (!customElements.get(__wdTagName)) {
    customElements.define(__wdTagName, WorkshopsDashboardElement);
}

// Always-on boot marker — if you don't see this in the browser console, the CE
// file on the live site was NOT updated (Publish alone does not refresh uploaded CE files).
// console.log('[staff-admin] CE build loaded', '2026-07-28-staff-tab-v2');
