/**
 * Wix Custom Element: employee-portal
 * -----------------------------------
 * פורטל עובדים — הגשת זמינות חודשית + לוח אישי (Module A).
 *
 * הוראות התקנה בוויקס:
 * 1. בעורך: הוסף רכיב "Custom Element" (Embed > Custom Element).
 * 2. Tag Name: employee-portal (בדיוק).
 * 3. Source: קובץ זה (src/public/custom-elements/employee-portal.js).
 * 4. קוד העמוד: src/pages/employee-portal.js (מזין נתונים ומטפל בפעולות).
 *
 * תקשורת (כמו workshops-dashboard):
 * - קלט:  attribute בשם `portal-data` — JSON מ-getMyPortalData().
 * - קלט:  attribute בשם `action-result` — תוצאת פעולה (הצלחה/שגיאות ולידציה).
 * - פלט:  CustomEvent בשם `portal-action` עם detail = { type, payload }:
 *         refresh | submitAvailability { shifts } | withdrawAvailability { id }
 *
 * Light DOM (ללא Shadow DOM), מופע יחיד בעמוד. כל ה-CSS פנימי (ללא CDN).
 *
 * טאב ניהול (Module B): נטען מ-employee-portal-admin.js ומוצג רק לבעלי
 * הרשאת manageEmployeeSystem. קלט נוסף: attribute בשם `admin-data`.
 */
import { ADMIN_STYLE, renderAdminTab, handleAdminClick, handleAdminChange, handleAdminDragStart, handleAdminDragEnd, handleAdminDragOver, handleAdminDrop, captureEmployeeFormDraft, captureRuleFormDraft } from './employee-portal-admin.js';
import { RR_STYLE, renderRescheduleRequestsPanel, handleRescheduleClick, handleRescheduleChange } from './reschedule-requests-panel.js';
import { handleNewEmployeeResult } from './employee-admin/employeeCreate.js';
import { handleTrackerResult } from './employee-admin/tracker/trackerActions.js';
import { CALENDAR_STYLE, handleCalendarClick, handleCalendarChange, handleCalendarInput, handleCalendarData, handleCalendarResult, captureCalendarState, restoreCalendarState, calendarOutsideClick, updateCalendarDrawer } from './schedule-calendar/calendarActions.js';

const EMPLOYEE_SAVE_HOLD_MS = 2000;

// Admin mutations whose action-result arrives before the authoritative
// admin-data refresh. Rendering on action-result here would show the board
// still in its stale state; we hold the busy overlay + toast until admin-data
// lands so the calendar only re-renders once, already showing the final state.
const SILENT_ADMIN_REFRESH_TYPES = new Set([
    'adminDayFlags',
    'adminSaveDayNote',
    'adminSetHolidayMode',
    'adminSaveSketchDuty',
    'adminDeleteSketchDuty',
    'adminUpdateRule',
    'adminManualAssign',
    'adminCancelAssignment',
    'adminSwapAssignment',
    'adminApproveSubmission',
    'adminRejectSubmission',
    'adminUpdateWorkType',
    'adminSaveDraft',
    'adminStudioRemove',
]);

const ADMIN_REFRESH_TOAST = {
    adminManualAssign: 'העובד/ת שובץ/ה בהצלחה.',
    adminSaveDraft: 'השיבוצים נשמרו.',
    adminCancelAssignment: 'השיבוץ עודכן.',
    adminSwapAssignment: 'ההחלפה בוצעה בהצלחה.',
    adminApproveSubmission: 'המשמרת אושרה.',
    adminRejectSubmission: 'המשמרת נדחתה.',
    adminUpdateWorkType: 'סוג העבודה עודכן.',
    adminStudioRemove: 'עבודת הסטודיו הוסרה.',
};

const EP_STYLE = `
employee-portal { display: block; direction: rtl; font-family: 'Heebo', 'Segoe UI', Arial, sans-serif; background: linear-gradient(145deg,#f8fafc,#eff6ff); color: #1f2937; min-height: 100%; width: 100%; max-width: 100%; min-width: 0; overflow-x: clip; }
employee-portal * { box-sizing: border-box; }
.ep-wrap { width: 100%; max-width: 100%; min-width: 0; margin: 0; padding: 18px 24px; overflow-x: clip; }
.ep-header { background: rgba(255,255,255,.96); border: 1px solid #dbeafe; border-radius: 18px; padding: 14px 18px; display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; box-shadow: 0 8px 28px rgba(30,64,175,.07); width: 100%; max-width: 100%; min-width: 0; }
.ep-user { display: flex; align-items: center; gap: 10px; }
.ep-avatar { width: 42px; height: 42px; border-radius: 13px; color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 700; background: linear-gradient(135deg,#2563eb,#60a5fa); flex-shrink: 0; box-shadow: 0 5px 16px rgba(37,99,235,.22); }
.ep-user-name { font-weight: 700; font-size: 15px; }
.ep-user-role { font-size: 12px; color: #6b7280; }
.ep-tag { display: inline-block; font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px; background: #fef3c7; color: #92400e; margin-inline-start: 6px; }
.ep-quota { display: flex; gap: 10px; flex-wrap: wrap; }
.ep-header-min { padding: 7px 14px; }
.ep-header-min .ep-avatar.sm { width: 28px; height: 28px; border-radius: 9px; font-size: 11px; }
.ep-chrome-toggle, .ep-chrome-fab { border: 1px solid #dbeafe; background: #fff; color: #2563eb; font-size: 12px; font-weight: 600; border-radius: 9px; padding: 5px 11px; cursor: pointer; font-family: inherit; }
.ep-chrome-fab { position: fixed; bottom: 16px; inset-inline-end: 16px; z-index: 2147483200; box-shadow: 0 6px 18px rgba(15,23,42,.18); }
.ep-wrap.ep-chrome-min { padding-top: 10px; }
.ep-fill { flex: 1; min-height: 0; display: flex; flex-direction: column; }
employee-portal.ep-board-fill { display: flex; flex-direction: column; background: #fff; overflow: hidden; }
employee-portal.ep-board-fill .sc-drawer { position: absolute; top: 0; bottom: 0; height: auto; z-index: 40; }
employee-portal.ep-board-fill .ep-wrap.ep-chrome-min { flex: 1; min-height: 0; height: 100%; padding: 0; display: flex; flex-direction: column; }
employee-portal.ep-board-fill .ep-header-min { border-radius: 0; border-inline: none; border-top: none; flex: none; }
employee-portal.ep-board-fill .epa-shell,
employee-portal.ep-board-fill .epa-shell.collapsed { flex: 1; min-height: 0; height: 100%; gap: 0; align-items: stretch; }
employee-portal.ep-board-fill .epa-content { min-height: 0; height: 100%; display: flex; flex-direction: column; }
employee-portal.ep-board-fill .epa-sidebar { border-radius: 0; height: 100%; position: static; overflow: auto; }
employee-portal.ep-board-fill .sc-panel-full { flex: 1; min-height: 0; margin: 0; border: none; border-radius: 0; box-shadow: none; display: flex; flex-direction: column; }
employee-portal.ep-board-fill .sc-root { flex: 1; min-height: 0; height: 100%; display: flex; flex-direction: column; border-radius: 0; }
employee-portal.ep-board-fill .sc-body { flex: 1; min-height: 0; }
employee-portal.ep-board-fill .sc-main { min-height: 0; display: flex; flex-direction: column; }
employee-portal.ep-board-fill .sc-scroll { flex: 1; min-height: 0; max-height: none; height: auto; }
employee-portal.ep-board-fill .sc-wk { min-height: 100%; display: flex; flex-direction: column; }
employee-portal.ep-board-fill .sc-wk-body { flex: 1 0 auto; min-height: var(--sc-hours, 0px); grid-template-rows: minmax(var(--sc-hours, 0px), 1fr); }
employee-portal.ep-board-fill .sc-month { min-height: 100%; height: 100%; grid-template-rows: auto repeat(6, minmax(72px, 1fr)); }
employee-portal.ep-board-fill .sc-mc { min-height: 0; }
.ep-quota-chip { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 10px; padding: 6px 12px; font-size: 12px; text-align: center; min-width: 110px; }
.ep-quota-chip b { display: block; font-size: 15px; }
.ep-quota-chip.met b { color: #059669; }
.ep-quota-chip.pending b { color: #d97706; }
.ep-banner { margin-top: 12px; border-radius: 12px; padding: 10px 14px; font-size: 13px; display: flex; gap: 8px; align-items: center; }
.ep-banner.info { background: #eff6ff; border: 1px solid #bfdbfe; color: #1e40af; }
.ep-banner.warn { background: #fffbeb; border: 1px solid #fde68a; color: #92400e; }
.ep-banner.closed { background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; }
.ep-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; margin-top: 16px; align-items: start; width: 100%; max-width: 100%; min-width: 0; }
.ep-grid > div { width: 100%; max-width: 100%; min-width: 0; }
.ep-card { background: rgba(255,255,255,.98); border: 1px solid #e2e8f0; border-radius: 17px; padding: 16px; box-shadow: 0 6px 22px rgba(15,23,42,.045); transition: box-shadow .18s ease,border-color .18s ease; width: 100%; max-width: 100%; min-width: 0; overflow: hidden; }
.ep-card:hover { border-color: #dbeafe; box-shadow: 0 9px 26px rgba(30,64,175,.065); }
.ep-card h2 { margin: 0 0 10px; font-size: 15px; font-weight: 700; display: inline-flex; align-items: center; gap: 4px; }
.ep-section-help { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: 50%; background: #e5e7eb; color: #4b5563; font-size: 11px; font-weight: 700; cursor: pointer; flex-shrink: 0; transition: background .12s,color .12s; }
.ep-section-help:hover,.ep-section-help:focus-visible { background: #dbeafe; color: #1d4ed8; outline: none; }
.ep-tab-help { display: inline-flex; align-items: center; justify-content: center; width: 16px; height: 16px; border-radius: 50%; background: rgba(37,99,235,.12); color: #1d4ed8; font-size: 10px; font-weight: 700; cursor: pointer; margin-inline-start: 4px; vertical-align: middle; transition: background .12s; }
.ep-tab-help:hover,.ep-tab-help:focus-visible { background: rgba(37,99,235,.22); outline: none; }
.ep-tip-pop { position: fixed; z-index: 10001; max-width: min(300px, calc(100vw - 16px)); background: linear-gradient(145deg,#1e293b,#0f172a); color: #f8fafc; font-size: 12.5px; line-height: 1.5; padding: 9px 13px; border-radius: 11px; box-shadow: 0 10px 28px rgba(15,23,42,.28), 0 0 0 1px rgba(255,255,255,.06) inset; pointer-events: none; opacity: 0; transform: translateY(5px) scale(.98); transition: opacity .1s ease,transform .1s ease; white-space: pre-wrap; text-align: right; }
.ep-tip-pop.ep-tip-rich { white-space: normal; }
.ep-tip-pop.show { opacity: 1; transform: none; }
.ep-tip-pop::after { content: ''; position: absolute; width: 10px; height: 10px; background: #1e293b; transform: translateX(-50%) rotate(45deg); left: var(--ep-tip-arrow-x, 50%); }
.ep-tip-pop.ep-tip-above::after { bottom: -5px; }
.ep-tip-pop.ep-tip-below::after { top: -5px; }
.ep-tip-line { display: flex; align-items: flex-start; gap: 7px; margin-bottom: 5px; line-height: 1.45; }
.ep-tip-line:last-child { margin-bottom: 0; }
.ep-tip-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; margin-top: 4px; }
.ep-cal-acc { margin-bottom: 10px; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; background: #f8fafc; }
.ep-cal-acc-head { width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 9px 12px; border: none; background: transparent; font-size: 12.5px; font-weight: 700; color: #374151; cursor: pointer; font-family: inherit; text-align: right; }
.ep-cal-acc-head:hover { background: #f1f5f9; }
.ep-cal-acc-chevron { font-size: 10px; color: #6b7280; flex-shrink: 0; }
.ep-cal-acc-body { padding: 10px 12px 12px; display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 8px 14px; font-size: 11.5px; color: #4b5563; line-height: 1.45; border-top: 1px solid #e2e8f0; }
.ep-cal-acc-item { display: flex; align-items: flex-start; gap: 8px; }
.ep-cal-acc-item .ep-dot { flex-shrink: 0; margin-top: 3px; }
.ep-cal-acc-item b { color: #1f2937; font-weight: 700; display: block; font-size: 11px; margin-bottom: 1px; }
.ep-window-line { margin-bottom: 10px; padding: 8px 12px; border-radius: 10px; font-size: 12px; font-weight: 600; background: #eff6ff; border: 1px solid #bfdbfe; color: #1e40af; }
.ep-window-line.urgent { background: #fef2f2; border-color: #fecaca; color: #b91c1c; }
.ep-window-line.ok { background: #f0fdf9; border-color: #6ee7b7; color: #047857; }
.ep-progress { margin-bottom: 10px; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px 12px; background: #fbfcfe; }
.ep-progress.complete { border-color: #6ee7b7; background: #f0fdf9; }
.ep-progress-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 700; color: #374151; margin-bottom: 7px; flex-wrap: wrap; }
.ep-progress-pct { font-weight: 700; color: #1d4ed8; white-space: nowrap; }
.ep-progress.complete .ep-progress-pct { color: #047857; }
.ep-progress-livepct { color: #7c3aed; font-weight: 700; }
.ep-progress-track { position: relative; display: flex; height: 12px; border-radius: 999px; background: #e5e7eb; overflow: hidden; }
.ep-prog-seg { height: 100%; transition: width .25s ease; }
.ep-prog-seg.done { background: linear-gradient(90deg,#059669,#10b981); }
.ep-prog-seg.vac { background: repeating-linear-gradient(45deg,#0ea5e9,#0ea5e9 5px,#38bdf8 5px,#38bdf8 10px); }
.ep-prog-seg.live { background: repeating-linear-gradient(45deg,#a78bfa,#a78bfa 5px,#c4b5fd 5px,#c4b5fd 10px); opacity: .85; }
.ep-progress-breakdown { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 7px; font-size: 11px; color: #6b7280; }
.ep-progress-breakdown b { color: #374151; font-weight: 700; }
.ep-progress-breakdown .vac-note { color: #0284c7; font-weight: 600; }
.ep-progress-breakdown .split-warn { color: #b45309; font-weight: 700; }
.ep-cal-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
.ep-cal-title { font-weight: 700; font-size: 17px; }
.ep-cal-nav { display: flex; gap: 6px; }
.ep-cal-nav button { border: 1px solid #dbeafe; background: #fff; color: #1d4ed8; border-radius: 9px; width: 30px; height: 30px; cursor: pointer; font-size: 14px; line-height: 1; transition: transform .14s,background .14s; }
.ep-cal-nav button:hover:not(:disabled) { transform: translateY(-1px); background: #eff6ff; }
.ep-cal-nav button:disabled { opacity: .35; cursor: default; }
.ep-cal-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 5px; width: 100%; max-width: 100%; min-width: 0; }
.ep-dow { text-align: center; font-size: 13px; color: #9ca3af; font-weight: 600; padding: 4px 0; min-width: 0; overflow: hidden; }
.ep-day { position: relative; border: 1px solid #e5e7eb; border-radius: 10px; min-height: 96px; min-width: 0; max-width: 100%; padding: 5px; font-size: 14px; cursor: pointer; background: #fff; text-align: right; transition: border-color .15s,background .15s,transform .15s,box-shadow .15s; overflow: hidden; }
.ep-day:hover:not(.disabled):not(.submitted) { border-color: #60a5fa; transform: translateY(-1px); box-shadow: 0 4px 10px rgba(37,99,235,.09); }
.ep-day.other { visibility: hidden; }
.ep-day.disabled { background: #f9fafb; color: #c4c7cc; cursor: default; }
.ep-day.blocked { background: #fef2f2; color: #b91c1c; cursor: default; }
.ep-day.full { background: #f3f4f6; color: #6b7280; }
.ep-day.full.locked { cursor: default; }
.ep-day.promoted { border-color: #f59e0b; background: #fffbeb; }
.ep-day.selected { border: 2px solid #2563eb; background: #dbeafe; box-shadow: inset 0 0 0 1px #2563eb; }
.ep-day.submitted { border-color: #d1d5db; background: #eef2ff; cursor: default; }
.ep-day.scheduled { border-color: #6ee7b7; background: #ecfdf5; cursor: default; }
.ep-day.holiday-closed { background: #fef2f2; border-color: #fecaca; }
.ep-day.holiday-short { border-color: #fbbf24; background: #fffbeb; }
.ep-day-num { font-weight: 700; }
.ep-day-note { position: absolute; top: 4px; inset-inline-start: 5px; font-size: 12px; cursor: help; }
.ep-day-plus { position: absolute; top: 3px; inset-inline-start: 22px; width: 16px; height: 16px; line-height: 16px; text-align: center; font-size: 12px; font-weight: 700; border-radius: 50%; background: #dbeafe; color: #1d4ed8; cursor: help; }
.ep-day-ws { margin-top: 3px; display: flex; flex-direction: column; gap: 2px; }
.ep-day-ws span { display: block; font-size: 11px; line-height: 1.25; color: #1d4ed8; background: #eff6ff; border-radius: 4px; padding: 1px 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ep-day.ep-day-filtered { opacity: .28; filter: grayscale(.4); }
.ep-day-badge { position: absolute; bottom: 4px; inset-inline-start: 5px; font-size: 11px; font-weight: 600; padding: 1px 5px; border-radius: 999px; }
.ep-badge-standby { background: #e0e7ff; color: #3730a3; }
.ep-badge-scheduled { background: #d1fae5; color: #065f46; }
.ep-badge-promoted { background: #fef3c7; color: #92400e; }
.ep-badge-full { background: #e5e7eb; color: #4b5563; }
.ep-badge-blocked { background: #fee2e2; color: #991b1b; }
.ep-badge-short { background: #fef3c7; color: #92400e; }
.ep-day-sketch { margin-top: 3px; font-size: 10.5px; font-weight: 700; color: #7c3aed; background: #f5f3ff; border-radius: 4px; padding: 1px 4px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ep-legend { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 10px; font-size: 11px; color: #6b7280; }
.ep-legend span { display: inline-flex; align-items: center; gap: 5px; }
.ep-dot { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
.ep-sel-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 10px; }
.ep-sel-head h2 { margin: 0; }
.ep-submit-btn.small { width: auto; margin-top: 0; padding: 8px 16px; font-size: 12.5px; border-radius: 9px; }
.ep-sel-list { display: flex; flex-direction: column; gap: 8px; max-height: 340px; overflow-y: auto; }
/* While a per-row dropdown (time slot / row menu) is open, drop the height
   cap entirely — max-height still constrains the box even with
   overflow:visible, so content beyond 340px was rendering outside the box
   and overlapping whatever came after it on the page. */
.ep-sel-list.menu-open { overflow: visible; max-height: none; }
.ep-card.ep-card-sel-open { overflow: visible; position: relative; z-index: 10001; }
.ep-sel-row { display: flex; align-items: center; gap: 6px; background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 10px; padding: 7px 9px; font-size: 12.5px; flex-wrap: wrap; max-width: 100%; min-width: 0; }
.ep-sel-row:has(.ep-slot-ms.open) { position: relative; z-index: 50; }
.ep-sel-main { display: flex; align-items: center; gap: 6px; flex: 1; min-width: 0; flex-wrap: wrap; }
.ep-sel-date { font-weight: 700; flex-shrink: 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ep-sel-actions { display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0; }
.ep-sel-remove { border: none; background: none; color: #ef4444; cursor: pointer; font-size: 15px; padding: 2px 4px; }
.ep-sel-hours { font-size: 11px; color: #6b7280; min-width: 54px; text-align: center; flex-shrink: 0; }
.ep-sel-hours.bad { color: #dc2626; font-weight: 700; }
.ep-time-field { display: inline-flex; align-items: center; gap: 3px; flex-shrink: 0; }
.ep-time-label { font-size: 11px; color: #6b7280; font-weight: 600; }
.ep-time-wrap { position: relative; display: inline-flex; align-items: center; }
.ep-time-input { border: 1px solid #d1d5db; border-radius: 7px; padding: 3px 5px; padding-inline-start: 26px; font-size: 12px; font-family: inherit; width: 72px; text-align: center; letter-spacing: .3px; background: #fff; }
.ep-time-input:focus { outline: 0; border-color: #2563eb; box-shadow: 0 0 0 2px rgba(37,99,235,.12); }
.ep-time-native { position: absolute; inset: 0; opacity: 0; pointer-events: none; width: 100%; height: 100%; }
.ep-time-clock { position: absolute; inset-inline-start: 2px; top: 50%; transform: translateY(-50%); border: none; background: none; color: #6b7280; cursor: pointer; font-size: 13px; line-height: 1; padding: 2px 4px; }
.ep-time-clock:hover { color: #2563eb; }
.ep-slot-ms { position: relative; flex-shrink: 0; z-index: 1; }
.ep-slot-ms.open { z-index: 60; }
.ep-slot-ms-btn { border: 1px solid #d1d5db; background: #fff; border-radius: 8px; padding: 4px 8px; font-size: 11.5px; font-weight: 600; color: #374151; cursor: pointer; font-family: inherit; min-width: 130px; max-width: 200px; text-align: right; display: inline-flex; align-items: center; justify-content: space-between; gap: 6px; }
.ep-slot-ms-btn span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ep-slot-ms-menu { display: none; position: absolute; top: calc(100% + 4px); inset-inline-end: 0; z-index: 10003; min-width: 210px; background: #fff; border: 1px solid #e5e7eb; border-radius: 10px; box-shadow: 0 10px 28px rgba(15,23,42,.16); padding: 6px 0; }
.ep-slot-ms.open .ep-slot-ms-menu { display: block; }
.ep-slot-ms-opt { display: flex; align-items: center; gap: 8px; padding: 7px 12px; font-size: 12px; cursor: pointer; }
.ep-slot-ms-opt:hover { background: #f8fafc; }
.ep-slot-ms-opt input { width: 15px; height: 15px; cursor: pointer; flex-shrink: 0; }
.ep-slot-ms-opt small { color: #9ca3af; font-size: 10.5px; margin-inline-start: auto; white-space: nowrap; }
.ep-slot-custom { display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0; flex-wrap: wrap; }
.ep-short-hint { font-size: 10.5px; color: #b45309; font-weight: 600; white-space: nowrap; }
.ep-dayoff-check { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 600; color: #9d174d; white-space: nowrap; cursor: pointer; }
.ep-dayoff-check input { width: 15px; height: 15px; cursor: pointer; }
.ep-vac-row { border: 1px solid #e5e7eb; border-radius: 10px; padding: 9px 11px; margin-bottom: 8px; font-size: 12.5px; display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
.ep-vac-row.approved { border-color: #f9a8d4; background: #fdf2f8; }
.ep-vac-row.pending { border-color: #d8b4fe; background: #faf5ff; }
.ep-vac-row.rejected { border-color: #fecaca; background: #fef2f2; opacity: .85; }
.ep-submit-btn { width: 100%; margin-top: 12px; background: linear-gradient(135deg,#2563eb,#1d4ed8); color: #fff; border: none; border-radius: 11px; padding: 11px; font-size: 14px; font-weight: 700; cursor: pointer; font-family: inherit; box-shadow: 0 7px 17px rgba(37,99,235,.2); transition: transform .15s,box-shadow .15s,filter .15s; }
.ep-submit-btn:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 10px 22px rgba(37,99,235,.25); filter: brightness(.98); }
.ep-submit-btn:active:not(:disabled) { transform: translateY(0); }
.ep-submit-btn:disabled { background: #93c5fd; box-shadow: none; cursor: default; }
.ep-empty { color: #9ca3af; font-size: 12.5px; text-align: center; padding: 14px 0; }
.ep-board-item { border: 1px solid #e5e7eb; border-radius: 10px; padding: 9px 11px; margin-bottom: 8px; font-size: 12.5px; display: flex; justify-content: space-between; align-items: center; gap: 8px; max-width: 100%; min-width: 0; }
.ep-board-item .ep-b-text { flex: 1; min-width: 0; }
.ep-board-item .ep-b-date { font-weight: 700; }
.ep-board-item .ep-b-time { color: #6b7280; }
.ep-board-item .ep-b-sep { display: none; color: #9ca3af; }
.ep-board-item .ep-b-chips { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: flex-end; flex-shrink: 0; }
.ep-b-meta { display: none; flex-direction: column; gap: 1px; margin-top: 3px; font-size: 10.5px; color: #9ca3af; font-weight: 500; }
.ep-b-info { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: 50%; border: 1px solid #cbd5e1; background: #f8fafc; color: #64748b; font-size: 11px; font-weight: 700; font-style: italic; font-family: Georgia,serif; cursor: pointer; flex-shrink: 0; padding: 0; line-height: 1; transition: background .12s,border-color .12s,color .12s; }
.ep-b-info:hover,.ep-b-info:focus-visible { background: #eff6ff; border-color: #93c5fd; color: #1d4ed8; outline: none; }
@media (min-width: 768px) {
  .ep-b-meta { display: flex; }
  .ep-b-info { display: none !important; }
  .ep-sel-row { flex-wrap: nowrap; }
  .ep-sel-main { flex-wrap: nowrap; }
  .ep-sel-date { min-width: 108px; }
}
.ep-status { font-size: 11px; font-weight: 700; padding: 2px 9px; border-radius: 999px; white-space: nowrap; }
.ep-status.SUBMITTED { background: #e0e7ff; color: #3730a3; }
.ep-status.STANDBY { background: #fef3c7; color: #92400e; }
.ep-status.SCHEDULED { background: #d1fae5; color: #065f46; }
.ep-status.REJECTED { background: #fee2e2; color: #991b1b; }
.ep-status.PENDING { background: #f3f4f6; color: #6b7280; }
.ep-worktype { font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px; background: #f3f4f6; color: #4b5563; white-space: nowrap; }
.ep-status-guide { font-size: 11.5px; color: #6b7280; background: #f8fafc; border: 1px solid #e5e7eb; border-radius: 10px; padding: 10px 12px; margin-bottom: 12px; line-height: 1.55; }
.ep-status-guide b { color: #374151; font-weight: 700; }
.ep-edit-window-banner { margin-bottom: 12px; border-radius: 12px; padding: 10px 14px; font-size: 13px; background: #eff6ff; border: 1px solid #93c5fd; color: #1e3a8a; text-align: center; }
.ep-edit-window-banner b { font-variant-numeric: tabular-nums; color: #1d4ed8; font-size: 14.5px; }
.ep-board-item.auto-approved { border-color: #f59e0b; background: #fffbeb; box-shadow: 0 0 0 1px #f59e0b inset; }
.ep-lock-badge { font-size: 10.5px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: #fef3c7; color: #92400e; white-space: nowrap; }
.ep-aa-item { border: 1px solid #fde68a; background: #fffbeb; border-radius: 10px; padding: 9px 11px; margin-bottom: 8px; font-size: 13px; display: flex; justify-content: space-between; gap: 8px; align-items: center; }
.ep-aa-note { font-size: 12.5px; color: #92400e; background: #fffbeb; border: 1px solid #fde68a; border-radius: 10px; padding: 10px 12px; margin-bottom: 4px; }
.ep-msg-card-title { margin: 0 0 10px; font-size: 15px; font-weight: 700; }
.ep-withdraw { border: 1px solid #fecaca; background: #fff; color: #b91c1c; border-radius: 8px; font-size: 11px; padding: 3px 9px; cursor: pointer; font-family: inherit; }
.ep-withdraw:hover { background: #fef2f2; }
.ep-swap-btn { border: 1px solid #c4b5fd; background: #f5f3ff; color: #5b21b6; border-radius: 8px; font-size: 11px; padding: 3px 9px; cursor: pointer; font-family: inherit; }
.ep-swap-btn:hover { background: #ede9fe; }
.ep-swap-pending { font-size: 11px; font-weight: 700; padding: 2px 9px; border-radius: 999px; background: #ede9fe; color: #5b21b6; white-space: nowrap; }
.ep-ws-card { border: 1px solid #d1fae5; background: #f0fdf9; border-radius: 12px; padding: 11px 13px; margin-bottom: 10px; font-size: 12.5px; }
.ep-ws-head { display: flex; justify-content: space-between; font-weight: 700; margin-bottom: 4px; }
.ep-ws-meta { color: #374151; margin-bottom: 4px; }
.ep-ws-notes { background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 6px 9px; margin-top: 6px; color: #92400e; }
.ep-ws-participants { margin: 6px 0 0; padding: 0 18px 0 0; color: #374151; }
.ep-profile-grid { display: flex; flex-direction: column; gap: 0; font-size: 12.5px; }
.ep-profile-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding: 7px 0; border-bottom: 1px solid #f1f5f9; }
.ep-profile-row:last-child { border-bottom: none; }
.ep-profile-label { color: #6b7280; font-weight: 600; white-space: nowrap; flex-shrink: 0; }
.ep-profile-value { text-align: left; color: #1f2937; word-break: break-word; }
.ep-board-item.clickable { cursor: pointer; transition: border-color .15s,background .15s; }
.ep-board-item.clickable:hover { border-color: #93c5fd; background: #f8fafc; }
.ep-shift-chevron { color: #2563eb; font-size: 16px; font-weight: 700; flex-shrink: 0; line-height: 1; transition: transform .15s; }
.ep-board-item.clickable:hover .ep-shift-chevron { transform: translateX(-3px); }
.ep-ws-acc { border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; margin-bottom: 8px; background: #fff; }
.ep-ws-acc-head { width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 10px 12px; border: none; background: #f8fafc; font-size: 13px; font-weight: 700; color: #1f2937; cursor: pointer; font-family: inherit; text-align: right; }
.ep-ws-acc-head:hover { background: #f1f5f9; }
.ep-ws-acc-meta { font-size: 11.5px; font-weight: 600; color: #6b7280; white-space: nowrap; }
.ep-ws-acc-chevron { font-size: 11px; color: #6b7280; flex-shrink: 0; transition: transform .15s; }
.ep-ws-acc.open .ep-ws-acc-chevron { transform: rotate(180deg); }
.ep-ws-acc-body { display: none; padding: 10px 12px 12px; border-top: 1px solid #e2e8f0; font-size: 12.5px; color: #374151; }
.ep-ws-acc.open .ep-ws-acc-body { display: block; }
.ep-ws-order-block { padding: 8px 0; border-bottom: 1px solid #f1f5f9; }
.ep-ws-order-block:last-child { border-bottom: none; padding-bottom: 0; }
.ep-ws-order-block:first-child { padding-top: 0; }
.ep-ws-detail-row { display: flex; gap: 8px; margin-bottom: 4px; line-height: 1.45; }
.ep-ws-detail-row b { color: #6b7280; font-weight: 600; white-space: nowrap; flex-shrink: 0; }
.ep-ws-detail-row span { color: #1f2937; }
.ep-ws-customer-line span { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.ep-ws-phone-link { color: #1d4ed8; text-decoration: none; display: inline-flex; align-items: center; gap: 4px; }
.ep-ws-phone-link:hover { text-decoration: underline; }
.ep-sketch-gallery { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
.ep-sketch-thumb-btn { width: 46px; height: 46px; border-radius: 8px; border: 1px solid #e2e8f0; padding: 0; cursor: pointer; overflow: hidden; background: #f8fafc; flex-shrink: 0; transition: transform .12s,border-color .12s; }
.ep-sketch-thumb-btn:hover { transform: scale(1.08); border-color: #93c5fd; }
.ep-sketch-thumb-btn img { width: 100%; height: 100%; object-fit: cover; display: block; }
.ep-sketch-more-btn { width: 46px; height: 46px; border-radius: 8px; border: 1px solid #e2e8f0; background: #eff6ff; color: #1d4ed8; font-size: 11px; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; flex-shrink: 0; transition: background .12s; }
.ep-sketch-more-btn:hover { background: #dbeafe; }
.ep-lightbox-backdrop { position: fixed; inset: 0; background: rgba(15,23,42,.86); z-index: 10050; display: flex; align-items: center; justify-content: center; padding: 24px; }
.ep-lightbox-img { max-width: min(92vw, 700px); max-height: 86vh; border-radius: 12px; box-shadow: 0 20px 60px rgba(0,0,0,.4); }
.ep-lightbox-close { position: absolute; top: 18px; inset-inline-end: 18px; width: 38px; height: 38px; border-radius: 50%; border: none; background: rgba(255,255,255,.15); color: #fff; font-size: 20px; cursor: pointer; line-height: 1; }
.ep-lightbox-close:hover { background: rgba(255,255,255,.28); }
.ep-sketch-gallery-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 10px; max-height: 60vh; overflow-y: auto; padding: 4px; }
.ep-sketch-gallery-grid button { border: 1px solid #e2e8f0; border-radius: 10px; padding: 0; cursor: pointer; overflow: hidden; aspect-ratio: 1; background: #f8fafc; transition: transform .12s,border-color .12s; }
.ep-sketch-gallery-grid button:hover { transform: scale(1.05); border-color: #93c5fd; }
.ep-sketch-gallery-grid img { width: 100%; height: 100%; object-fit: cover; display: block; }
.ep-ws-participants-inline { margin: 4px 0 0; padding: 0 16px 0 0; }
.ep-toast { position: fixed; bottom: 22px; right: 50%; transform: translateX(50%); background: #111827; color: #fff; border-radius: 12px; padding: 11px 20px; font-size: 13.5px; z-index: 9999; box-shadow: 0 8px 24px rgba(0,0,0,.25); opacity: 0; pointer-events: none; transition: opacity .2s; max-width: 92vw; }
.ep-toast.show { opacity: 1; }
.ep-toast.error { background: #b91c1c; }
.ep-toast.success { background: #047857; }
.ep-loading, .ep-denied { text-align: center; padding: 60px 20px; color: #6b7280; font-size: 15px; }
.ep-denied { color: #b91c1c; }
.ep-denied-msg { margin: 0 0 16px; color: #b91c1c; font-size: 16px; font-weight: 600; }
.ep-denied-login { border: none; background: #2563eb; color: #fff; border-radius: 10px; padding: 10px 28px; font-size: 14px; font-weight: 600; cursor: pointer; transition: background .15s; }
.ep-denied-login:hover { background: #1d4ed8; }
.ep-spinner { width: 34px; height: 34px; border: 3px solid #dbeafe; border-top-color: #2563eb; border-radius: 50%; margin: 0 auto 14px; animation: ep-spin .8s linear infinite; }
@keyframes ep-spin { to { transform: rotate(360deg); } }
.ep-tabs { display: flex; gap: 5px; margin-top: 14px; padding: 4px; border: 1px solid #dbeafe; border-radius: 13px; background: rgba(255,255,255,.85); width: 100%; max-width: 100%; min-width: 0; box-sizing: border-box; }
.ep-tabbtn { border: 0; background: transparent; border-radius: 9px; padding: 8px 18px; font-size: 13px; font-weight: 700; cursor: pointer; font-family: inherit; color: #64748b; transition: color .15s,background .15s,transform .15s,box-shadow .15s; }
.ep-tabbtn:hover { color: #1d4ed8; background: #eff6ff; }
.ep-tabbtn.active { background: linear-gradient(135deg,#2563eb,#1d4ed8); color: #fff; box-shadow: 0 5px 14px rgba(37,99,235,.2); }
.ep-busy { position: fixed; inset: 0; background: rgba(255,255,255,.65); z-index: 10060; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; font-size: 14px; color: #374151; font-weight: 600; backdrop-filter: blur(1px); }
.ep-day.waitlist { border-color: #fbbf24; background: #fffbeb; }
.ep-day.noskill { background: #f9fafb; color: #c4c7cc; cursor: default; }
.ep-day.vacation { background: #fdf2f8; border-color: #f9a8d4; color: #831843; cursor: default; }
.ep-day.vac-pending { background: #faf5ff; border-color: #d8b4fe; color: #6b21a8; cursor: default; }
.ep-day-hol { display: block; font-size: 10.5px; color: #b45309; font-weight: 600; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.ep-badge-waitlist { background: #fef3c7; color: #92400e; }
.ep-badge-vacation { background: #fbcfe8; color: #9d174d; }
.ep-badge-vac-pending { background: #ede9fe; color: #5b21b6; }
.ep-badge-noskill { background: #f3f4f6; color: #9ca3af; }
.ep-offer { margin-top: 12px; border-radius: 12px; padding: 12px 14px; font-size: 13px; display: flex; gap: 10px; align-items: center; flex-wrap: wrap; border: 1px solid #fbbf24; background: #fffbeb; color: #92400e; max-width: 100%; }
.ep-offer.call { border-color: #93c5fd; background: #eff6ff; color: #1e40af; }
.ep-offer b { font-size: 13.5px; }
.ep-offer-btns { display: flex; gap: 6px; margin-inline-start: auto; }
.ep-offer-btns button { border-radius: 8px; padding: 6px 14px; font-size: 12.5px; font-weight: 700; cursor: pointer; font-family: inherit; border: 1px solid transparent; }
.ep-offer-accept { background: #059669; color: #fff; }
.ep-offer-decline { background: #fff; color: #b91c1c; border-color: #fecaca !important; }
.ep-urgent-banner { width: 100%; text-align: right; cursor: pointer; font-family: inherit; color: inherit; appearance: none; box-shadow: 0 0 0 0 rgba(37,99,235,.45); animation: ep-urgent-pulse 2.1s ease-in-out infinite; }
.ep-urgent-banner:hover { filter: brightness(.98); }
.ep-urgent-cta { font-weight: 700; font-size: 12.5px; margin-inline-start: auto; white-space: nowrap; color: #1d4ed8; }
@keyframes ep-urgent-pulse {
  0% { box-shadow: 0 0 0 0 rgba(37,99,235,.45); transform: scale(1); }
  50% { box-shadow: 0 0 0 9px rgba(37,99,235,0); transform: scale(1.012); }
  100% { box-shadow: 0 0 0 0 rgba(37,99,235,0); transform: scale(1); }
}
.ep-urgent-list { max-height: 46vh; overflow-y: auto; margin: 10px 0; border: 1px solid #e2e8f0; border-radius: 10px; }
.ep-urgent-day-group:not(:first-child) { border-top: 1px solid #e2e8f0; }
.ep-urgent-row { display: flex; align-items: center; gap: 9px; padding: 8px 11px; font-size: 12.5px; cursor: pointer; }
.ep-urgent-row:hover { background: #f8fafc; }
.ep-urgent-row input { flex-shrink: 0; width: 16px; height: 16px; cursor: pointer; }
.ep-urgent-row-date { font-weight: 700; color: #1f2937; white-space: nowrap; }
.ep-urgent-hours { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 0 11px 10px 33px; }
.ep-urgent-slot-select { border: 1px solid #d1d5db; border-radius: 7px; padding: 5px 8px; font-size: 12.5px; font-family: inherit; background: #fff; cursor: pointer; }
.ep-urgent-slot-select:focus { outline: 0; border-color: #2563eb; box-shadow: 0 0 0 2px rgba(37,99,235,.12); }
.ep-urgent-custom-times { display: flex; align-items: center; gap: 8px; }
.ep-urgent-submit:disabled { opacity: .5; cursor: default; }
.ep-msg-card { border: 1px solid #e5e7eb; background: #fff; border-radius: 12px; padding: 12px 14px; margin-bottom: 10px; }
.ep-msg-card.system { border-color: #bfdbfe; background: #f5f9ff; }
.ep-msg-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; font-weight: 700; margin-bottom: 5px; }
.ep-msg-date { font-size: 11px; color: #9ca3af; font-weight: 400; white-space: nowrap; }
.ep-msg-body { font-size: 12.5px; color: #374151; white-space: pre-wrap; }
.ep-msg-exp { font-size: 10.5px; color: #b45309; margin-top: 7px; }
.ep-msg-car { touch-action: pan-y; }
.ep-msg-car-slide { animation: ep-msg-fade .35s ease; }
@keyframes ep-msg-fade { from { opacity: 0; transform: translateX(-6px); } to { opacity: 1; transform: none; } }
.ep-msg-car-nav { display: flex; justify-content: center; align-items: center; gap: 10px; margin-top: 4px; }
.ep-msg-car-arrow { border: 1px solid #dbeafe; background: #fff; color: #1d4ed8; border-radius: 8px; width: 26px; height: 26px; cursor: pointer; font-size: 14px; line-height: 1; transition: background .14s; }
.ep-msg-car-arrow:hover { background: #eff6ff; }
.ep-msg-car-dots { display: inline-flex; gap: 5px; }
.ep-msg-car-dot { width: 8px; height: 8px; border-radius: 50%; border: none; background: #d1d5db; cursor: pointer; padding: 0; transition: background .15s, transform .15s; }
.ep-msg-car-dot.active { background: #2563eb; transform: scale(1.25); }
.ep-header-icons { display: flex; gap: 8px; align-items: center; flex-shrink: 0; }
.ep-icon-btn { position: relative; width: 38px; height: 38px; border-radius: 11px; border: 1px solid #dbeafe; background: #fff; font-size: 16px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; transition: background .14s,transform .14s; }
.ep-icon-btn:hover { background: #eff6ff; transform: translateY(-1px); }
.ep-icon-badge { position: absolute; top: -6px; inset-inline-start: -6px; min-width: 17px; height: 17px; padding: 0 4px; border-radius: 999px; background: #dc2626; color: #fff; font-size: 10.5px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; line-height: 1; box-shadow: 0 0 0 2px #fff; }
.ep-user-menu { position: relative; flex-shrink: 0; }
.ep-user-menu-btn { border: 1px solid #e2e8f0; background: #fff; color: #374151; border-radius: 8px; width: 26px; height: 26px; cursor: pointer; font-size: 13px; line-height: 1; padding: 0; transition: background .12s; }
.ep-user-menu-btn:hover { background: #f1f5f9; }
.ep-user-dropdown { position: absolute; top: calc(100% + 10px); inset-inline-start: 0; z-index: 10002; background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; box-shadow: 0 14px 34px rgba(15,23,42,.14); padding: 14px 16px; width: 300px; max-width: calc(100vw - 24px); }
.ep-menu-backdrop { position: fixed; inset: 0; z-index: 10000; background: transparent; }
.ep-day-dots { display: none; }
.ep-row-menu { position: relative; display: inline-flex; z-index: 1; }
.ep-row-menu.open { z-index: 10003; }
.ep-row-menu-btn { border: 1px solid #e2e8f0; background: #fff; color: #374151; border-radius: 8px; width: 26px; height: 26px; cursor: pointer; font-size: 15px; line-height: 1; padding: 0; transition: background .12s; }
.ep-row-menu-btn:hover { background: #f1f5f9; }
.ep-row-menu-pop { position: absolute; top: calc(100% + 4px); inset-inline-end: 0; z-index: 10004; background: #fff; border: 1px solid #e2e8f0; border-radius: 11px; box-shadow: 0 10px 26px rgba(15,23,42,.14); padding: 6px; display: flex; flex-direction: column; gap: 5px; min-width: 132px; }
.ep-row-menu-pop button { width: 100%; text-align: right; white-space: nowrap; }
.ep-card.ep-card-row-menu-open { overflow: visible; position: relative; z-index: 10001; }
.ep-board-list.menu-open { padding-bottom: 110px; }
.ep-wrap.ep-row-menu-active { padding-bottom: 180px; }
.ep-lbl-short { display: none; }
@media (max-width:700px) {
  .ep-wrap { padding: 10px 8px 120px; }
  .ep-tabs { display:flex; overflow-x:auto; width:100%; max-width:100%; }
  .ep-tabbtn { flex:1; white-space:nowrap; padding-inline:11px; min-width: 0; }
  .ep-subtabs { width: 100%; overflow-x: visible; }
  .ep-subtabs .ep-tabbtn { flex: 1 1 0; padding-inline: 4px; font-size: 12px; }
  .ep-lbl-full { display: none; }
  .ep-lbl-short { display: inline; }
  .ep-header { padding: 12px 10px; gap: 10px; }
  .ep-user { min-width: 0; flex: 1; }
  .ep-user-name { font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
  .ep-quota { width: 100%; }
  .ep-quota-chip { flex: 1; min-width: 0; padding: 6px 6px; font-size: 11px; }
  .ep-quota-chip b { font-size: 13px; }
  .ep-card { padding: 12px 8px; border-radius: 14px; }
  .ep-cal-head { flex-wrap: wrap; gap: 8px; }
  .ep-cal-title { font-size: 15px; }
  .ep-cal-grid { gap: 2px; }
  .ep-cal-acc-body { grid-template-columns: 1fr; }
  .ep-dow { font-size: 10px; padding: 2px 0; }
  .ep-day { min-height: 44px; padding: 2px 0; border-radius: 7px; text-align: center; font-size: 12px; }
  .ep-day:hover:not(.disabled):not(.submitted) { transform: none; box-shadow: none; }
  .ep-day-ws, .ep-day-hol, .ep-day-sketch, .ep-day-badge, .ep-day-note { display: none; }
  .ep-day-num { display: block; font-size: 11px; line-height: 1.2; }
  .ep-day-dots { display: flex; justify-content: center; align-items: center; gap: 2px; margin-top: 2px; flex-wrap: nowrap; min-height: 4px; max-width: 100%; padding: 0; }
  .ep-day.selected { border-width: 2px; box-shadow: inset 0 0 0 1px #2563eb; background: #bfdbfe; }
  .ep-day-dot:nth-child(n+3) { display: none; }
  .ep-day-dot { width: 4px; height: 4px; border-radius: 50%; flex-shrink: 0; }
  .ep-day-plus { position: static; display: inline-flex; align-items: center; justify-content: center; width: 12px; height: 12px; margin-top: 2px; font-size: 9px; line-height: 1; }
  .ep-sel-row { flex-wrap: wrap; }
  .ep-sel-main { flex-wrap: wrap; width: 100%; min-width: 0; }
  .ep-sel-actions { width: 100%; justify-content: space-between; flex-wrap: wrap; gap: 6px; }
  .ep-slot-ms { width: 100%; max-width: 100%; min-width: 0; }
  .ep-slot-ms-btn { min-width: 0; width: 100%; max-width: 100%; }
  .ep-slot-custom { width: 100%; max-width: 100%; flex-wrap: wrap; min-width: 0; }
  .ep-time-field { min-width: 0; flex: 1 1 72px; }
  .ep-time-input { width: 100%; max-width: 72px; min-width: 58px; }
  .ep-dayoff-check { font-size: 11px; white-space: normal; }
  .ep-board-item { flex-wrap: nowrap; align-items: center; gap: 6px; padding: 8px 9px; }
  .ep-board-item .ep-b-text { display: flex; align-items: center; gap: 4px; flex-wrap: nowrap; overflow: hidden; }
  .ep-board-item .ep-b-date { font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex-shrink: 1; min-width: 0; }
  .ep-board-item .ep-b-sep { display: inline; flex-shrink: 0; font-size: 11px; }
  .ep-board-item .ep-b-time { font-size: 11px; white-space: nowrap; flex-shrink: 0; }
  .ep-board-item .ep-b-chips { flex-wrap: nowrap; gap: 4px; }
  .ep-board-item .ep-b-chips .ep-status,
  .ep-board-item .ep-b-chips .ep-worktype,
  .ep-board-item .ep-b-chips .ep-lock-badge,
  .ep-board-item .ep-b-chips .ep-swap-pending { font-size: 10px; padding: 2px 6px; }
  .ep-row-menu-pop { top: auto; bottom: calc(100% + 4px); }
  .ep-wrap.ep-row-menu-active { padding-bottom: 200px; }
  .ep-board-list.menu-open { padding-bottom: 130px; }
  .ep-offer-btns { width: 100%; margin-inline-start: 0 !important; }
  .ep-progress-head { font-size: 11.5px; }
  .ep-progress-breakdown { gap: 8px; font-size: 10px; }
  .ep-window-line { font-size: 11px; padding: 7px 9px; }
  .ep-user-dropdown { inset-inline-start: auto; inset-inline-end: 0; width: min(300px, calc(100vw - 20px)); }
}
${ADMIN_STYLE}
${CALENDAR_STYLE}
${RR_STYLE}
`;

const HEBREW_DOW = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
// Business hours for shift start/end pickers (mirrors backend/availabilityRules.js).
const SHIFT_MIN_TIME = '08:00';
const SHIFT_MAX_TIME = '23:59';
// Fixed shift slots offered to employees when submitting availability for a
// regular (non-short) day. "custom" lets them type their own start/end.
// Fridays only offer morning/afternoon (no evening slot) — see slotsForDate().
const FIXED_SHIFT_SLOTS = [
    { id: 'morning', label: 'בוקר', startTime: '08:30', endTime: '15:30' },
    { id: 'afternoon', label: 'צהריים', startTime: '12:30', endTime: '19:30' },
    { id: 'evening', label: 'ערב', startTime: '16:30', endTime: '23:30' },
];
/** Shift slot options available for a given date — Fridays exclude the evening slot. */
function slotsForDate(dateKey) {
    const [y, m, d] = String(dateKey || '').split('-').map(Number);
    if (!y || !m || !d) return FIXED_SHIFT_SLOTS;
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    return dow === 5 ? FIXED_SHIFT_SLOTS.filter(s => s.id !== 'evening') : FIXED_SHIFT_SLOTS;
}
const STATUS_LABELS = {
    SUBMITTED: 'הוגש',
    STANDBY: 'בהמתנה',
    SCHEDULED: 'משובץ',
    REJECTED: 'נדחה',
    PENDING: 'טרם הוגש',
};
const STATUS_HINTS = {
    SUBMITTED: 'הגשת זמינות — ממתין לאישור מנהל/ת או לשיבוץ אוטומטי',
    STANDBY: 'היום מאויש — נמצא/ת ברשימת המתנה; ייתכן שיבוץ אם ייפנה מקום',
    SCHEDULED: 'המשמרת אושרה ואת/ה משובץ/ת ליום זה',
    REJECTED: 'המשמרת לא אושרה על ידי מנהל/ת',
    PENDING: 'ימים שבחרת בלוח — טרם נשלחו להגשה',
};

/**
 * Free-typing "HH:MM" mask for `.epa-time-input` text fields — native
 * `<input type="time">` widgets don't reliably accept keyboard typing inside
 * this custom element's embed context, so plain-text fields with a digit
 * mask are used instead. Formats in place; doesn't touch focus/selection.
 */
function maskTimeInput(input) {
    const digits = input.value.replace(/\D/g, '').slice(0, 4);
    input.value = digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits;
}

function pad2(n) { return String(n).padStart(2, '0'); }
function todayKey() {
    const now = new Date();
    return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}
function monthTitle(monthKey) {
    const [y, m] = monthKey.split('-').map(Number);
    const name = new Intl.DateTimeFormat('he-IL', { month: 'long' }).format(new Date(y, m - 1, 1));
    return `${name} ${y}`;
}
function formatDateTimeHe(iso) {
    if (!iso) return '';
    return new Intl.DateTimeFormat('he-IL', {
        timeZone: 'Asia/Jerusalem',
        weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
    }).format(new Date(iso));
}
function formatDateHe(dateKey) {
    if (!dateKey) return '';
    const [y, m, d] = dateKey.split('-').map(Number);
    const dow = new Intl.DateTimeFormat('he-IL', { weekday: 'long' }).format(new Date(y, m - 1, d));
    return `${dow}, ${d}.${m}.${y}`;
}
function formatTimeHe(iso) {
    if (!iso) return '';
    return new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}
function formatTimeRangeHe(startIso, endIso) {
    const start = formatTimeHe(startIso);
    if (!endIso) return start;
    const end = formatTimeHe(endIso);
    return end ? `${start}–${end}` : start;
}
function formatParticipantBreakdown(adults, children) {
    const parts = [];
    if (adults > 0) parts.push(`${adults} מבוגרים`);
    if (children > 0) parts.push(`${children} ילדים`);
    return parts.length ? `(${parts.join(' + ')})` : '';
}
function hoursBetween(start, end) {
    const p = t => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
    const s = p(start), e = p(end);
    if (s === null || e === null || e <= s) return null;
    return Math.round(((e - s) / 60) * 100) / 100;
}
function isValidTimeStr(t) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '').trim());
    if (!m) return false;
    const h = Number(m[1]), min = Number(m[2]);
    return h >= 0 && h <= 23 && min >= 0 && min <= 59;
}
function normalizeTimeStr(t) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '').trim());
    if (!m) return '';
    return `${pad2(Number(m[1]))}:${pad2(Number(m[2]))}`;
}
function getShortDayBounds(holidays, dateKey) {
    const h = (holidays || []).find(x => x.date === dateKey);
    if (h?.mode === 'SHORT' && h.shortStart && h.shortEnd) {
        return { shortStart: h.shortStart, shortEnd: h.shortEnd, name: h.name || '' };
    }
    return null;
}
function isShiftWithinShortDayBounds(start, end, bounds) {
    if (!bounds) return true;
    const s = normalizeTimeStr(start);
    const e = normalizeTimeStr(end);
    if (!s || !e || s >= e) return false;
    return s >= bounds.shortStart && e <= bounds.shortEnd;
}
function clampToShortDayTime(value, role, bounds, otherTime) {
    if (!bounds || !isValidTimeStr(value)) return normalizeTimeStr(value);
    let v = normalizeTimeStr(value);
    if (v < bounds.shortStart) v = bounds.shortStart;
    if (v > bounds.shortEnd) v = bounds.shortEnd;
    const other = otherTime ? normalizeTimeStr(otherTime) : '';
    if (role === 'start' && other && v >= other) v = bounds.shortStart;
    if (role === 'end' && other && v <= other) v = bounds.shortEnd;
    return v;
}
/** Expand a pending selection entry into one or more { startTime, endTime } ranges. */
function expandEntryShifts(entry, isShortDay) {
    if (!entry || entry.dayOff) return [];
    if (isShortDay || (entry.slots || []).includes('custom')) {
        return [{ startTime: entry.startTime, endTime: entry.endTime }];
    }
    return (entry.slots || []).map(id => FIXED_SHIFT_SLOTS.find(s => s.id === id)).filter(Boolean)
        .map(s => ({ startTime: s.startTime, endTime: s.endTime }));
}
/** One dot per distinct color — mobile calendar stays readable when many workshops share a color. */
function uniqueDayDots(dots, max = 4) {
    const out = [];
    const seen = new Set();
    for (const color of dots) {
        if (seen.has(color)) continue;
        seen.add(color);
        out.push(color);
        if (out.length >= max) break;
    }
    return out;
}
function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function hmToMinutes(t) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '').trim());
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function hmRangesOverlap(aStart, aEnd, bStart, bEnd) {
    const as = hmToMinutes(aStart);
    const bs = hmToMinutes(bStart);
    if (as == null || bs == null) return false;
    const ae = hmToMinutes(aEnd);
    const be = hmToMinutes(bEnd);
    const a2 = ae == null || ae <= as ? as + 1 : ae;
    const b2 = be == null || be <= bs ? bs + 1 : be;
    return as < b2 && bs < a2;
}

/** Prefixes a workshop name with "סדנת" — unless it already carries that (or an equivalent) prefix, avoiding "סדנת סדנת X". */
function workshopLabel(name) {
    const clean = String(name ?? '').trim();
    if (!clean) return 'סדנה';
    if (/^סדנ/.test(clean)) return clean;
    return `סדנת ${clean}`;
}

/** 🎂 birthday quote · 💼 event quote · ✋ entered manually from the Wix Bookings calendar. */
function workshopSourceEmoji(source) {
    if (source === 'quote-birthday') return '🎂 ';
    if (source === 'quote-event') return '💼 ';
    if (source === 'calendar') return '✋ ';
    return '';
}

/** Groups workshop orders by type + start time (same session on the same day). */
function groupWorkshopsBySession(workshops) {
    const map = new Map();
    for (const w of workshops) {
        const key = `${w.workshopType}|${w.workshopStart}`;
        if (!map.has(key)) {
            map.set(key, {
                workshopType: w.workshopType,
                workshopStart: w.workshopStart,
                workshopEnd: w.workshopEnd || null,
                orders: [],
            });
        }
        const group = map.get(key);
        if (!group.workshopEnd && w.workshopEnd) group.workshopEnd = w.workshopEnd;
        group.orders.push(w);
    }
    return [...map.values()].sort((a, b) => new Date(a.workshopStart) - new Date(b.workshopStart));
}

class EmployeePortal extends HTMLElement {
    static get observedAttributes() { return ['portal-data', 'action-result', 'admin-data', 'hours-data', 'templates-data', 'staff-data', 'team-time-data', 'messages-data', 'messages-admin-data', 'vacations-data', 'reschedule-data', 'calendar-data']; }

    constructor() {
        super();
        this._data = null;
        this._viewMonth = null;                 // 'YYYY-MM' currently displayed
        this._selected = new Map();             // dateKey -> { startTime, endTime }
        this._submitting = false;
        this._lastResultTs = null;
        // Admin tab state (employee-portal-admin.js)
        this._tab = 'portal';
        this._landed = false;                   // first portal-data decides the opening tab
        this._adminData = null;
        this._adminMonth = todayKey().slice(0, 7);
        this._adminView = 'heat';
        this._adminSelectedDay = null;
        this._adminDayGlobalOpen = false;       // collapsed accordion for day-wide (all-employees) settings
        this._adminEditEmployeeId = null;
        this._adminPage = 'board';
        this._adminSidebarCollapsed = false;
        this._adminModal = null;
        this._empFormAcc = {};                  // employee form accordion open state (skills, perm-*)
        this._empFormDraft = {};                // unsaved employee form field values (survives re-render)
        this._empSaveFinishing = false;         // keep save spinner visible after CMS write
        this._lastEmployeeSave = null;          // pending employee patch for optimistic UI
        this._templatesData = null;
        this._staffData = null;                 // Wix Bookings staff list (employees page — matching only)
        this._staffIds = null;                  // Set of valid Bookings staff _ids
        this._allEmployees = null;              // full CMS employee list (loaded with staff on employees page)
        this._empSortMode = false;              // manual employee list ordering mode
        this._empPendingOrder = null;           // unsaved drag/arrow order while in sort mode
        this._empOrderDirty = false;            // whether pending order differs from saved order
        this._empDragId = null;
        this._staffSearch = '';
        this._teamTimeData = null;              // Team time admin page
        this._teamTimeMonth = todayKey().slice(0, 7);
        this._teamTimeEmployee = null;
        this._messagesData = null;              // { personal: [...], system: [...] }
        this._messagesRequested = false;
        this._msgCarIdx = { personal: 0, system: 0 };  // carousel position per scope
        this._msgCarTimer = null;               // auto-rotate interval
        this._msgCarTouchX = null;              // swipe start X
        this._adminMessagesData = null;         // admin messages management list
        this._vacationsData = null;             // admin vacations management list
        this._vacationFilter = { employeeId: '', month: '', from: '', to: '' };
        this._shiftSubTab = 'myShifts';         // 'myShifts' | 'mySubmissions' | 'myVacations'
        this._openOffersOpen = false;
        this._openOffersPage = 0;
        this._openOffersWsFilter = '';
        this._boardSubsOpen = true;
        this._boardSubsPage = 0;
        this._boardSubsPageSize = 10;
        this._boardListFilter = { employeeIds: [], statuses: [], workshopIds: [], from: '', to: '' };
        this._boardMsOpen = null;
        this._dayListFilter = { employeeIds: [], statuses: [], workshopIds: [] };
        this._dayMsOpen = null;
        this._dayListPage = 0;
        this._selectedShiftDate = null;         // dateKey — day workshops modal (from "המשמרות שלי")
        this._wsAccordionOpen = new Set();      // open workshop-accordion keys in day modal
        this._lightboxImage = null;             // full-size sketch image URL shown in the lightbox
        this._sketchGalleryOrderId = null;      // orderId whose full sketch grid is open (overflow view)
        this._shiftModal = null;                // { type: 'edit'|'requestEdit'|'requestDelete'|'swap', submissionId }
        this._busy = null;                      // busy-overlay message while a mutation is in flight
        this._pendingAdminToast = null;         // { message, kind } held until admin-data confirms a silent day-level edit
        this._pendingAdminToastTimer = null;    // safety-net timer for _pendingAdminToast
        this._editWindowTimer = null;           // 1s ticker for the 30-min free-edit countdown
        this._autoApprovedPopup = null;         // shifts array shown right after an instant auto-approve
        this._quotaPopup = null;                // missing-quota lines from a blocked submit
        this._restoredIds = new Set();          // rejected requests already reloaded into the selection
        this._urgentPopupOpen = false;          // urgent open-calls selection popup
        this._urgentSelected = new Map();       // dateKey -> { slotId, startTime, endTime } for the popup
        this._urgentSummary = null;             // bulk-claim result array shown after submission
        this._swapCandidates = null;            // { submissionId, candidates: [{id,name}] } for the swap modal
        this._calLegendOpen = false;            // calendar color legend accordion
        this._statusGuideOpen = false;          // status guide accordion
        this._msgPopup = null;                  // 'personal' | 'system' — messages popup open in top bar
        this._userMenuOpen = false;             // user details dropdown in header
        this._rowMenuOpen = null;               // submission id whose record-options dropdown is open
        this._slotMenuOpen = null;              // dateKey whose shift-slot dropdown is open
        this._tipTimer = null;
        this._tipEl = null;
        this._tipPinned = null;
        this._tipInited = false;
        // Hours tab state (Module E)
        this._hoursData = null;
        this._hoursMonth = todayKey().slice(0, 7);
        // Reschedule-requests panel (managers only) — reschedule-requests-panel.js
        this._rescheduleData = null;
        this._rescheduleModal = null;           // { type: 'approve'|'reject', orderId }
        this._rescheduleApproveConfirmed = false;
    }

    connectedCallback() {
        // console.log('[employee-portal] CE connected (tag: employee-portal)');
        if (!document.getElementById('ep-style')) {
            const style = document.createElement('style');
            style.id = 'ep-style';
            style.textContent = EP_STYLE;
            document.head.appendChild(style);
        }
        this.renderLoading();
        // Event delegation for all dynamic content.
        this.addEventListener('click', (e) => this._onClick(e));
        this.addEventListener('change', (e) => this._onChange(e));
        this.addEventListener('input', (e) => {
            const input = e.target;
            if (input?.dataset?.action === 'cal-ac-search' && handleCalendarInput(this, input)) return;
            if (input?.classList?.contains('epa-time-input') || input?.classList?.contains('ep-time-input') || input?.classList?.contains('ep-urgent-time-input')) {
                maskTimeInput(input);
                if (input.classList.contains('ep-time-input')) {
                    const entry = this._selected.get(input.dataset.date);
                    if (entry) {
                        if (input.dataset.role === 'start') entry.startTime = input.value;
                        if (input.dataset.role === 'end') entry.endTime = input.value;
                    }
                }
                if (input.classList.contains('ep-urgent-time-input')) {
                    const entry = this._urgentSelected.get(input.dataset.date);
                    if (entry) {
                        if (input.dataset.role === 'start') entry.startTime = input.value;
                        if (input.dataset.role === 'end') entry.endTime = input.value;
                    }
                }
                return;
            }
            if (this._adminModal?.type === 'employee' && input?.id?.startsWith('epaF_')) {
                captureEmployeeFormDraft(this, this._adminData);
            }
        });
        this.addEventListener('dragstart', (e) => {
            if (handleAdminDragStart(this, e)) e.stopPropagation();
        });
        this.addEventListener('dragend', () => handleAdminDragEnd(this));
        this.addEventListener('dragover', (e) => {
            if (handleAdminDragOver(this, e)) e.preventDefault();
        });
        this.addEventListener('drop', (e) => {
            if (handleAdminDrop(this, e, this._adminData)) {
                e.preventDefault();
                e.stopPropagation();
            }
        });
        // Swipe support for the messages carousel.
        this.addEventListener('touchstart', (e) => {
            if (e.target.closest('.ep-msg-car')) this._msgCarTouchX = e.touches[0]?.clientX ?? null;
        }, { passive: true });
        this.addEventListener('touchend', (e) => {
            const car = e.target.closest('.ep-msg-car');
            if (!car || this._msgCarTouchX === null) return;
            const dx = (e.changedTouches[0]?.clientX ?? this._msgCarTouchX) - this._msgCarTouchX;
            this._msgCarTouchX = null;
            if (Math.abs(dx) < 40) return;
            const scope = car.dataset.scope;
            const list = this._msgListFor(scope);
            if (list.length < 2) return;
            // RTL: swipe right = next, swipe left = previous.
            this._msgCarIdx[scope] = (this._msgCarIdx[scope] + (dx > 0 ? 1 : -1) + list.length) % list.length;
            this._updateMsgCar(scope);
        }, { passive: true });
        this._initTooltipSystem();
    }

    disconnectedCallback() {
        if (this._boardResize) {
            window.removeEventListener('resize', this._boardResize);
            this._boardResize = null;
        }
        if (this._boardHtmlOverflow != null) {
            document.documentElement.style.overflow = this._boardHtmlOverflow;
            this._boardHtmlOverflow = null;
        }
        clearInterval(this._msgCarTimer);
        clearInterval(this._editWindowTimer);
        clearTimeout(this._tipTimer);
        if (this._tipDocClick) document.removeEventListener('click', this._tipDocClick);
        if (this._tipEl?.parentNode) this._tipEl.parentNode.removeChild(this._tipEl);
        this._tipEl = null;
    }

    _initTooltipSystem() {
        if (this._tipInited) return;
        this._tipInited = true;
        this.addEventListener('pointerover', (e) => this._onTipOver(e), true);
        this.addEventListener('pointerout', (e) => this._onTipOut(e), true);
        this.addEventListener('focusin', (e) => this._onTipOver(e), true);
        this.addEventListener('focusout', (e) => this._onTipOut(e), true);
        this.addEventListener('click', (e) => this._onTipClick(e), true);
        this._tipDocClick = (e) => {
            if (!this._tipPinned || !this.isConnected) return;
            if (this._tipPinned.contains(e.target) || this._tipEl?.contains(e.target)) return;
            this._tipPinned = null;
            this._hideTip();
        };
        document.addEventListener('click', this._tipDocClick);
    }

    _ensureTipEl() {
        if (!this._tipEl) {
            this._tipEl = document.createElement('div');
            this._tipEl.className = 'ep-tip-pop';
            this._tipEl.setAttribute('role', 'tooltip');
            document.body.appendChild(this._tipEl);
        }
        return this._tipEl;
    }

    _tipContentFrom(el) {
        if (el.hasAttribute('data-tip-html')) return { html: el.getAttribute('data-tip-html'), rich: true };
        const text = el.getAttribute('data-tip');
        return text ? { html: text, rich: false } : null;
    }

    _onTipOver(e) {
        const el = e.target.closest?.('[data-tip], [data-tip-html]');
        if (!el || !this.contains(el)) return;
        const related = e.relatedTarget;
        if (related && el.contains(related)) return;
        if (this._tipPinned && this._tipPinned !== el) return;
        if ((el.classList.contains('ep-b-info') || el.classList.contains('ep-tip-desktop-only')) && window.matchMedia('(hover: none)').matches) return;
        clearTimeout(this._tipTimer);
        const content = this._tipContentFrom(el);
        if (!content) return;
        this._tipTimer = setTimeout(() => this._showTip(el, content), 120);
    }

    _onTipOut(e) {
        const el = e.target.closest?.('[data-tip], [data-tip-html]');
        if (!el || !this.contains(el)) return;
        const related = e.relatedTarget;
        if (related && el.contains(related)) return;
        if (this._tipPinned === el) return;
        clearTimeout(this._tipTimer);
        this._hideTip();
    }

    _onTipClick(e) {
        const el = e.target.closest?.('[data-tip], [data-tip-html]');
        if (!el || !this.contains(el)) return;
        const touchMode = window.matchMedia('(hover: none)').matches;
        if (el.classList.contains('ep-tip-desktop-only') && touchMode) return;
        const pin = el.classList.contains('ep-b-info') || el.classList.contains('ep-day-plus') || (touchMode && el.classList.contains('ep-tip-trigger'));
        if (!pin) return;
        e.preventDefault();
        e.stopPropagation();
        const content = this._tipContentFrom(el);
        if (!content) return;
        if (this._tipPinned === el) {
            this._tipPinned = null;
            this._hideTip();
            return;
        }
        this._tipPinned = el;
        clearTimeout(this._tipTimer);
        this._showTip(el, content);
    }

    _showTip(anchor, content) {
        const tip = this._ensureTipEl();
        const rich = !!content.rich;
        tip.classList.toggle('ep-tip-rich', rich);
        if (rich) tip.innerHTML = content.html;
        else tip.textContent = content.html;
        tip.classList.add('show');
        tip.style.visibility = 'hidden';
        tip.classList.remove('ep-tip-above', 'ep-tip-below');

        const isDayTip = anchor.classList.contains('ep-day-plus');
        const posEl = isDayTip ? (anchor.closest('.ep-day') || anchor) : anchor;
        const rect = posEl.getBoundingClientRect();
        const tipRect = tip.getBoundingClientRect();
        const margin = 8;
        let top;
        let placeBelow = false;

        if (isDayTip) {
            top = rect.top - tipRect.height - margin;
            if (top < margin) top = margin;
        } else {
            top = rect.top - tipRect.height - margin;
            if (top < margin) {
                top = rect.bottom + margin;
                placeBelow = true;
            }
        }

        tip.classList.add(placeBelow ? 'ep-tip-below' : 'ep-tip-above');
        let left = rect.left + rect.width / 2 - tipRect.width / 2;
        left = Math.max(margin, Math.min(left, window.innerWidth - tipRect.width - margin));
        const dayCenterX = rect.left + rect.width / 2;
        const arrowX = Math.max(14, Math.min(tipRect.width - 14, dayCenterX - left));
        tip.style.setProperty('--ep-tip-arrow-x', `${arrowX}px`);
        tip.style.top = `${top}px`;
        tip.style.left = `${left}px`;
        tip.style.visibility = '';
    }

    _hideTip() {
        if (this._tipEl) this._tipEl.classList.remove('show');
    }

    attributeChangedCallback(name, _oldVal, newVal) {
        if (!newVal) return;
        if (name === 'portal-data') {
            try {
                this._data = JSON.parse(newVal);
            } catch (err) {
                console.error('[employee-portal] bad portal-data JSON:', err);
                return;
            }
            this._submitting = false;
            // A silent day-level admin edit (see SILENT_ADMIN_REFRESH_TYPES) also
            // triggers a portal-data refetch (settings like holidays/day-notes are
            // shared with the employee view). If portal-data lands before
            // admin-data, don't clear the busy overlay or render yet — wait for
            // admin-data, which performs the single deferred render + toast.
            if (this._pendingAdminToast) return;
            this._busy = null;
            if (this._data?.error === 'ACCESS_DENIED') {
                console.warn('[employee-portal] access denied');
                this.renderDenied(); return;
            }
            if (this._data?.error === 'LOAD_FAILED') {
                console.error('[employee-portal] load failed:', this._data.message);
                this.renderLoadError(this._data.message);
                return;
            }
            // console.log('[employee-portal] portal-data received', {
//                 user: this._data.user?.name,
//                 submissions: this._data.submissions?.length ?? 0,
//                 offers: this._data.myOffers?.length ?? 0,
//                 openCalls: this._data.openCalls?.length ?? 0,
//                 canAdmin: !!this._data.user?.permissions?.manageEmployeeSystem,
//             });
            if (!this._viewMonth && this._data?.months?.length) {
                // Default view: first future month if open, else current month.
                const future = this._data.months.find(m => !m.isCurrentMonth);
                this._viewMonth = (future || this._data.months[0]).monthKey;
            }
            this._restoreRejected();
            if (!this._landed) {
                this._landed = true;
                if (this._data?.user?.permissions?.manageEmployeeSystem) {
                    this._tab = 'admin';
                    if (!this._adminData) this._dispatch('adminLoad', { monthKey: this._adminMonth });
                }
            }
            if (!this._messagesRequested) {
                this._messagesRequested = true;
                this._dispatch('loadMyMessages');
            }
            this._scheduleRender();
        }
        if (name === 'reschedule-data') {
            try {
                this._rescheduleData = JSON.parse(newVal);
            } catch (err) {
                console.error('[employee-portal] bad reschedule-data JSON:', err);
                return;
            }
            this._scheduleRender();
        }
        if (name === 'admin-data') {
            try {
                this._adminData = JSON.parse(newVal);
            } catch (err) {
                console.error('[employee-portal] bad admin-data JSON:', err);
                return;
            }
            this._busy = null;
            if (!this._empSaveFinishing) this._clearBusyOverlay();
            this._pendingWorkTypes = null;
            if (this._adminData?.monthKey) this._adminMonth = this._adminData.monthKey;
            if (this._pendingAdminToast) {
                clearTimeout(this._pendingAdminToastTimer);
                const t = this._pendingAdminToast;
                this._pendingAdminToast = null;
                this._toast(t.message, t.kind); // _toast() already schedules the single render
                return;
            }
            // console.log('[employee-portal] admin-data received', {
//                 month: this._adminData.monthKey,
//                 employees: this._adminData.employees?.length ?? 0,
//                 days: Object.keys(this._adminData.days || {}).length,
//             });
            if (this._empSaveFinishing) return;
            // The board calendar keeps its own cache; a background month refresh must not rebuild it.
            if (this._tab === 'admin' && this._adminPage === 'board' && !this._adminModal && this.querySelector('#scRoot')) return;
            this._scheduleRender();
        }
        if (name === 'hours-data') {
            try {
                this._hoursData = JSON.parse(newVal);
            } catch (err) {
                console.error('[employee-portal] bad hours-data JSON:', err);
                return;
            }
            this._busy = null;
            if (this._hoursData?.monthKey) this._hoursMonth = this._hoursData.monthKey;
            // console.log('[employee-portal] hours-data received', {
//                 month: this._hoursData.monthKey,
//                 entries: this._hoursData.entries?.length ?? 0,
//             });
            this._scheduleRender();
        }
        if (name === 'templates-data') {
            try {
                this._templatesData = JSON.parse(newVal);
            } catch (err) {
                console.error('[employee-portal] bad templates-data JSON:', err);
                return;
            }
            this._busy = null;
            this._scheduleRender();
        }
        if (name === 'staff-data') {
            try {
                const parsed = JSON.parse(newVal);
                const staff = Array.isArray(parsed?.staff) ? parsed.staff : (Array.isArray(parsed) ? parsed : []);
                this._staffData = staff;
                this._staffIds = new Set(
                    Array.isArray(parsed?.staffIds)
                        ? parsed.staffIds
                        : staff.map(s => s.staffId).filter(Boolean),
                );
                this._allEmployees = Array.isArray(parsed?.allEmployees) ? parsed.allEmployees : [];
            } catch (err) {
                console.error('[employee-portal] bad staff-data JSON:', err);
                return;
            }
            this._busy = null;
            this._scheduleRender();
        }
        if (name === 'team-time-data') {
            try {
                this._teamTimeData = JSON.parse(newVal);
            } catch (err) {
                console.error('[employee-portal] bad team-time-data JSON:', err);
                return;
            }
            this._busy = null;
            if (this._teamTimeData?.monthKey) this._teamTimeMonth = this._teamTimeData.monthKey;
            this._scheduleRender();
        }
        if (name === 'messages-data') {
            try {
                this._messagesData = JSON.parse(newVal);
            } catch (err) {
                console.error('[employee-portal] bad messages-data JSON:', err);
                return;
            }
            this._busy = null;
            this._scheduleRender();
        }
        if (name === 'messages-admin-data') {
            try {
                const parsed = JSON.parse(newVal);
                this._adminMessagesData = parsed.messages || [];
            } catch (err) {
                console.error('[employee-portal] bad messages-admin-data JSON:', err);
                return;
            }
            this._busy = null;
            this._scheduleRender();
        }
        if (name === 'vacations-data') {
            try {
                this._vacationsData = JSON.parse(newVal);
            } catch (err) {
                console.error('[employee-portal] bad vacations-data JSON:', err);
                return;
            }
            this._busy = null;
            this._scheduleRender();
        }
        if (name === 'calendar-data') {
            handleCalendarData(this, newVal);
            return;
        }
        if (name === 'action-result') {
            try {
                const result = JSON.parse(newVal);
                if (result.__ts === this._lastResultTs) return;
                this._lastResultTs = result.__ts;
                this._handleActionResult(result);
            } catch (_) { /* ignore */ }
        }
    }

    /** Reloads a rejected submission into the selection so it can be edited. */
    _restoreRejected() {
        const taken = this._submissionByDate();
        const today = todayKey();
        for (const r of (this._data.availabilityRequests || [])) {
            if (r.status !== 'REJECTED' || this._restoredIds.has(r.id)) continue;
            this._restoredIds.add(r.id);
            for (const s of r.shifts) {
                if (s.date <= today || taken[s.date]) continue;
                const entry = this._selected.get(s.date)
                    || { startTime: s.startTime, endTime: s.endTime, slots: [], dayOff: false };
                const slot = slotsForDate(s.date).find(x => x.startTime === s.startTime && x.endTime === s.endTime);
                if (slot && !this._isShortDay(s.date)) entry.slots.push(slot.id);
                else Object.assign(entry, { slots: ['custom'], startTime: s.startTime, endTime: s.endTime });
                this._selected.set(s.date, entry);
            }
            if (this._monthInfo(r.monthKeys[0])) this._viewMonth = r.monthKeys[0];
        }
    }

    _renderRequestBanners() {
        return (this._data.availabilityRequests || []).map(r => {
            const months = r.monthKeys.map(monthTitle).join(', ');
            if (r.status === 'REJECTED') {
                return `<div class="ep-banner closed">ההגשה ל${months} לא אושרה. המשמרות שהגשת נטענו להגשות הממתינות — ערכו ושלחו שוב.${r.managerComment ? ` הערת מנהל/ת: ${escapeHtml(r.managerComment)}` : ''}</div>`;
            }
            const shifts = r.shifts.map(s => `${formatDateHe(s.date)} ${escapeHtml(s.startTime)}–${escapeHtml(s.endTime)}`);
            const daysOff = r.dayOffDates.map(d => `${formatDateHe(d)} (חופש)`);
            return `<div class="ep-banner warn">ההגשה ל${months} ממתינה לאישור מנהל/ת: ${[...shifts, ...daysOff].join(' · ')}</div>`;
        }).join('');
    }

    _renderQuotaPopup() {
        return `<div class="epa-modal-backdrop">
            <div class="epa-modal" role="dialog" aria-modal="true" aria-label="לא הושלמה המכסה">
                <div class="epa-modal-head"><h2>יש להשלים את כל ההגשות</h2><button class="epa-modal-close" data-action="dismiss-quota" aria-label="סגירה">×</button></div>
                ${this._quotaPopup.map(line => `<div class="ep-aa-item">${escapeHtml(line)}</div>`).join('')}
                <div class="ep-aa-note">לא יכולים להשלים? סמנו "יום חופש" בכמות שמשלימה את החוסר ושלחו — ההגשה תועבר לאישור מנהל/ת.</div>
                <div class="epa-inline"><button class="epa-btn primary" data-action="dismiss-quota">הבנתי</button></div>
            </div>
        </div>`;
    }

    _requestHoursData() {
        this._hoursData = null;
        this._dispatch('loadMyHours', { monthKey: this._hoursMonth });
        this.render();
    }

    _dispatch(type, payload) {
        // console.log('[employee-portal] action →', type, payload ?? '');
        this.dispatchEvent(new CustomEvent('portal-action', { detail: { type, payload }, bubbles: true }));
    }

    _requestAdminData() {
        this._adminData = null;
        this._dispatch('adminLoad', { monthKey: this._adminMonth });
        this.render();
    }

    _startBusy(message) {
        this._busy = message || 'מעדכן…';
        // Overlay-only (no full re-render): keeps the current view — including any open
        // modal's form — intact and visible under the spinner instead of tearing down and
        // rebuilding the whole component twice (once here, once when the data arrives).
        this._syncBusyOverlay();
    }

    _syncBusyOverlay() {
        let el = this.querySelector('.ep-busy');
        if (!el) {
            el = document.createElement('div');
            el.className = 'ep-busy';
            this.appendChild(el);
        }
        el.innerHTML = `<div class="ep-spinner"></div>${escapeHtml(this._busy)}`;
    }

    _clearBusyOverlay() {
        this.querySelector('.ep-busy')?.remove();
    }

    /**
     * Coalesces multiple render() requests that happen within the same tick
     * (e.g. a toast's own render + the trailing render at the end of
     * _handleActionResult, or several attribute pushes arriving back-to-back)
     * into a single paint on the next microtask.
     */
    _scheduleRender() {
        if (this._renderScheduled) return;
        this._renderScheduled = true;
        queueMicrotask(() => {
            this._renderScheduled = false;
            this.render();
        });
    }

    _handleActionResult(result) {
        this._submitting = false;
        if (handleCalendarResult(this, result)) return;
        if (handleNewEmployeeResult(this, result)) return;

        if (result.type === 'adminSaveEmployee' && result.ok) {
            if (this._lastEmployeeSave && this._adminData) {
                const { roleId, patch, permissions } = this._lastEmployeeSave;
                for (const list of [this._allEmployees, this._adminData?.employees]) {
                    if (!Array.isArray(list)) continue;
                    const emp = list.find(e => e.id === roleId);
                    if (emp && patch) {
                        Object.assign(emp, patch);
                        if (Array.isArray(patch.skillIds)) emp.skillIds = patch.skillIds;
                        if (permissions) emp.permissions = { ...(emp.permissions || {}), ...permissions };
                    }
                }
            }
            this._busy = 'שומר פרטי עובד/ת…';
            this._syncBusyOverlay();
            setTimeout(() => {
                const savedRoleId = this._lastEmployeeSave?.roleId;
                this._empSaveFinishing = false;
                this._lastEmployeeSave = null;
                this._busy = null;
                this._clearBusyOverlay();
                if (savedRoleId && this._empFormDraft) delete this._empFormDraft[savedRoleId];
                this._adminModal = null;
                this._toast('פרטי העובד/ת נשמרו בהצלחה.', 'success');
                this._scheduleRender();
            }, EMPLOYEE_SAVE_HOLD_MS);
            return;
        }

        if (result.type === 'adminSaveEmployee' && result.error) {
            this._empSaveFinishing = false;
            this._busy = null;
            this._clearBusyOverlay();
            if (this._lastEmployeeSave) {
                const { roleId, patch, permissions } = this._lastEmployeeSave;
                if (!this._empFormDraft) this._empFormDraft = {};
                this._empFormDraft[roleId] = { patch, permissions };
                this._lastEmployeeSave = null;
            }
            this._toast(result.message || 'שמירת פרטי העובד/ת נכשלה.', 'error');
            this._scheduleRender();
            return;
        }

        if (result.type === 'adminSwapAssignment' && result.blocked) {
            this._busy = null;
            this._clearBusyOverlay();
            this._toast(result.reason || 'לא ניתן לבצע את ההחלפה.', 'error');
            this._scheduleRender();
            return;
        }

        // Admin board/settings edits: keep the busy overlay up and skip
        // rendering here. Rendering now would rebuild the whole calendar
        // board with the still-stale _adminData, then rebuild it again a
        // moment later when the authoritative admin-data refresh lands —
        // two flashes for one save. Instead, defer the toast (and the single
        // resulting render) until admin-data arrives; see attributeChangedCallback.
        handleTrackerResult(this, result);
        if (SILENT_ADMIN_REFRESH_TYPES.has(result.type)) {
            if (result.error) {
                this._busy = null;
                this._clearBusyOverlay();
                this._toast(result.message || 'אירעה שגיאה. נסו שוב.', 'error');
                this._scheduleRender();
                return;
            }
            if (result.type === 'adminSaveSketchDuty' && result.needsConfirm) {
                this._busy = null;
                this._clearBusyOverlay();
                this._pendingSketchDutyConfirm = { dateKey: result.dateKey, startTime: result.startTime, endTime: result.endTime };
                this._toast('קיימת סדנת טאפטינג ביום זה — יש לאשר שוב לשמירה.', 'error');
                this._scheduleRender();
                return;
            }
            if (result.type === 'adminSaveSketchDuty' || result.type === 'adminDeleteSketchDuty') {
                this._pendingSketchDutyConfirm = null;
            }
            let toastMessage = ADMIN_REFRESH_TOAST[result.type] || 'הפעולה בוצעה בהצלחה.';
            if (result.type === 'adminSwapAssignment' && result.warning) {
                toastMessage = `ההחלפה בוצעה. ${result.warning}`;
            }
            if (result.type === 'adminSaveDraft' && result.warning) toastMessage += ` ${result.warning}`;
            this._pendingAdminToast = { message: toastMessage, kind: 'success' };
            clearTimeout(this._pendingAdminToastTimer);
            // Safety net: if admin-data never arrives (e.g. admin tab wasn't
            // actually open), don't leave the user staring at a spinner forever.
            this._pendingAdminToastTimer = setTimeout(() => {
                if (!this._pendingAdminToast) return;
                this._pendingAdminToast = null;
                this._busy = null;
                this._clearBusyOverlay();
                this._toast('הפעולה בוצעה בהצלחה.', 'success');
            }, 8000);
            return;
        }

        this._busy = null;
        this._clearBusyOverlay();
        // console.log('[employee-portal] action-result ←', result.type, result.error ? result.message : result);
        if (result.error) {
            if (result.type === 'adminTemplatesLoad') this._templatesData = [];
            if (result.type === 'adminStaffLoad') {
                this._staffData = [];
                this._staffIds = new Set();
                this._allEmployees = [];
            }
            if (result.type === 'adminTeamTimeLoad') this._teamTimeData = { employees: [], monthKey: this._teamTimeMonth };
            if (result.type === 'loadMyMessages') this._messagesData = { personal: [], system: [] };
            if (result.type === 'adminMessagesLoad') this._adminMessagesData = [];
            if (result.type === 'adminVacationsLoad') this._vacationsData = [];
            if (result.type === 'loadSwapCandidates') { this._shiftModal = null; this._swapCandidates = null; }
            if (result.type === 'adminListEmployeeShifts') this._deactivateShifts = [];
            if (result.type === 'adminDeactivateEmployee') this._deactivateShifts = null;
            if (result.type === 'adminUpdateSettings') this._settingsSaving = false;
            if (result.type === 'adminUpdateHolidays') this._holidaysSaving = false;
            this._toast(result.message || 'אירעה שגיאה. נסו שוב.', 'error');
            this._scheduleRender();
            return;
        }
        if (result.type === 'adminUpdateSettings' && result.ok) {
            this._settingsSaving = false;
            this._settingsFieldErrors = null;
            this._settingsSavedAt = Date.now();
            this._toast('הגדרות הזמינות נשמרו בהצלחה.', 'success');
            // Patch the save button/confirmation in place — avoid rebuilding
            // the whole settings tab (was resetting scroll/state on every save).
            const saveBtn = this.querySelector('[data-action="admin-save-settings"]');
            const savedMark = this.querySelector('#epaSettingsSavedMark');
            if (saveBtn && savedMark) {
                saveBtn.disabled = false;
                saveBtn.textContent = 'שמירת הגדרות';
                savedMark.style.display = '';
            } else {
                this._scheduleRender();
            }
            return;
        }
        if (result.type === 'adminUpdateHolidays' && result.ok) {
            this._holidaysSaving = false;
            this._toast('המועדים נשמרו בהצלחה.', 'success');
            this._scheduleRender();
            return;
        }
        if (result.type === 'adminListEmployeeShifts') {
            if (this._adminModal?.type === 'confirmDeactivate' && this._adminModal.id === result.roleId) {
                this._deactivateShifts = result.shifts || [];
                this._scheduleRender();
            }
            return;
        }
        if (result.type === 'adminDeactivateEmployee' && result.ok) {
            this._deactivateShifts = null;
            this._toast(result.removed
                ? `העובד/ת הושבת/ה והוסרו ${result.removed} משמרות עתידיות.`
                : 'העובד/ת הושבת/ה בהצלחה.', 'success');
            this._scheduleRender();
            return;
        }
        if (result.type === 'loadSwapCandidates') {
            if (this._shiftModal?.type === 'swap') {
                this._swapCandidates = result.candidates || [];
                this._scheduleRender();
            }
            return;
        }
        if (result.type === 'adminTeamTimeExport' && result.csv) {
            try {
                const blob = new Blob([result.csv], { type: 'text/csv;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = result.filename || `hours-${this._teamTimeMonth}.csv`;
                a.click();
                URL.revokeObjectURL(url);
            } catch (_) { /* ignore */ }
        }
        if (result.type === 'submitCalendarSelection' && result.code === 'QUOTA_INCOMPLETE') {
            this._quotaPopup = result.missing || [];
        }
        if (result.type === 'submitCalendarSelection' && result.ok) {
            this._selected.clear();
            const parts = [];
            if (result.held) parts.push('ההגשה נשלחה לאישור מנהל/ת');
            if (result.dayOffCount) parts.push(`${result.dayOffCount} בקשות חופש נשלחו`);
            if (result.inserted) parts.push(`${result.inserted} משמרות הוגשו`);
            this._toast(parts.join(' · ') || 'הפעולה בוצעה בהצלחה.', 'success');
            if (result.autoApproved?.length) this._autoApprovedPopup = result.autoApproved;
        }
        if (result.type === 'requestDayOff' && result.ok) {
            this._selected.clear();
            this._toast(`בקשת החופש נשלחה לאישור מנהל/ת (${result.created?.length || 0} ימים).`, 'success');
        }
        if (result.type === 'submitAvailability') {
            if (result.ok) {
                this._selected.clear();
                const standbyNote = result.standby
                    ? ` ${result.standby} מהן נכנסו לרשימת המתנה (הימים מאוישים).`
                    : '';
                const autoNote = result.autoApproved?.length
                    ? ` ${result.autoApproved.length} מהן אושרו אוטומטית מול הזמנת לקוח קיימת! 🎉`
                    : '';
                this._toast(`הזמינות הוגשה בהצלחה (${result.inserted} משמרות).${standbyNote}${autoNote}`, 'success');
                if (result.autoApproved?.length) {
                    this._autoApprovedPopup = result.autoApproved;
                }
            } else {
                const msgs = (result.errors || []).map(e => e.message).filter(Boolean);
                this._toast(msgs[0] || 'ההגשה נדחתה — בדקו את הכללים.', 'error');
                this._scheduleRender();
            }
        }
        if (result.type === 'withdrawAvailability' && result.ok) {
            this._toast('הזמינות בוטלה.', 'success');
        }
        if (result.type === 'updateSubmission' && result.ok) {
            this._toast('המשמרת עודכנה בהצלחה.', 'success');
        }
        if (result.type === 'requestShiftChange' && result.ok) {
            this._toast('הבקשה נשלחה למנהל/ת ותטופל בקרוב.', 'success');
        }
        if (result.type === 'acknowledgeShiftRequest' && result.ok) {
            this._toast('הבנתי.', 'success');
        }
        if (result.type === 'createSwapRequest' && result.ok) {
            this._shiftModal = null;
            this._swapCandidates = null;
            this._toast('בקשת ההחלפה נשלחה — ממתינים לאישור העובד/ת שנבחר/ה.', 'success');
        }
        if (result.type === 'acknowledgeShiftSwap' && result.ok) {
            this._toast('הבנתי.', 'success');
        }
        if (result.type === 'respondToOffer' && result.ok) {
            this._toast(result.accepted ? 'המשמרת שובצה לך! 🎉' : 'ההצעה נדחתה.', 'success');
        }
        if (result.type === 'claimOpenCall' && result.ok) {
            this._toast('המשמרת נתפסה ושובצה לך! 🎉', 'success');
        }
        if ((result.type === 'claimOpenCalls' || result.type === 'claimOpenCallsWithHours') && result.ok) {
            this._urgentSummary = result.results || [];
            const successCount = this._urgentSummary.filter(r => r.ok).length;
            this._toast(successCount ? `${successCount} משמרות שובצו לך! 🎉` : 'לא נותרו משמרות פנויות מהבחירה שלכם.', successCount ? 'success' : 'error');
        }
        if (result.type === 'approveMyMonth' && result.ok) {
            this._toast('השעות אושרו בהצלחה. תודה!', 'success');
        }
        if (result.type === 'adminReorderEmployees' && result.ok) {
            this._busy = null;
            this._toast('סדר העובדים נשמר.', 'success');
            this._scheduleRender();
            return;
        }
        if (result.type === 'adminReorderEmployees' && result.error) {
            this._busy = null;
            this._toast(result.message || 'שמירת הסדר נכשלה.', 'error');
            this._dispatch('adminStaffLoad');
            return;
        }
        if (result.type === 'adminRunSchedulingForEmployees' && result.ok) {
            this._autoAssignReport = result.employees || [];
            this._autoAssignOpenRows = new Set((result.employees || []).map(e => e.employeeId));
            this._adminModal = { type: 'autoAssignSummary' };
            const totalAssigned = (result.employees || []).reduce((sum, e) => sum + (e.shifts || []).filter(s => s.status === 'ASSIGNED').length, 0);
            this._toast(totalAssigned ? `${totalAssigned} משמרות שובצו בהצלחה! 🎉` : 'לא נמצאו משמרות זמינות לשיבוץ בטווח שנבחר.', totalAssigned ? 'success' : 'error');
            this._scheduleRender();
            return;
        }
        if (result.type === 'adminLoadWorkshopOrders') {
            this._workshopOrderGroups = this._workshopOrderGroups || {};
            if (result.ok) {
                this._workshopOrderGroups[result.key] = result.groups || [];
            } else {
                this._workshopOrderGroups[result.key] = [];
            }
            if (this.querySelector('#scRoot')) {
                updateCalendarDrawer(this);
                if (!result.ok) {
                    const toast = this.querySelector('#epToast');
                    if (toast) { toast.textContent = 'טעינת פרטי הסדנה נכשלה.'; toast.className = 'ep-toast show error'; }
                }
                return;
            }
            if (!result.ok) this._toast('טעינת פרטי הסדנה נכשלה.', 'error');
            else this._scheduleRender();
            return;
        }
        if (result.type?.startsWith('admin') && result.ok) {
            this._toast('הפעולה בוצעה בהצלחה.', 'success');
        }
        if (result.type === 'rescheduleApprove' && result.ok) {
            this._toast('שינוי המועד אושר — הלקוח קיבל הודעה.', 'success');
        }
        if (result.type === 'rescheduleReject' && result.ok) {
            this._toast('הבקשה נדחתה — הלקוח קיבל הודעה.', 'success');
        }
        this._scheduleRender();
    }

    // -----------------------------------------------------------------
    // Rendering
    // -----------------------------------------------------------------

    renderLoading() {
        this.innerHTML = `<div class="ep-wrap"><div class="ep-loading"><div class="ep-spinner"></div>טוען את הפורטל האישי…</div></div>`;
    }

    renderDenied() {
        this.innerHTML = `<div class="ep-wrap"><div class="ep-denied">
            <p class="ep-denied-msg">אין לך גישה לדף זה</p>
            <button type="button" class="ep-denied-login" data-action="prompt-login">התחברות</button>
        </div></div>`;
    }

    renderLoadError(message) {
        this.innerHTML = `<div class="ep-wrap"><div class="ep-denied">
            שגיאה בטעינת הפורטל.<br>
            <span style="font-size:12px;font-weight:400;color:#6b7280;margin-top:8px;display:block">${escapeHtml(message || 'לא ידוע')}</span>
            <span style="font-size:11px;color:#9ca3af;margin-top:6px;display:block">פתח את הקונסול (F12) וחפש [employee-portal]</span>
        </div></div>`;
    }

    render() {
        const d = this._data;
        if (!d?.user) { this.renderLoading(); return; }
        captureEmployeeFormDraft(this, this._adminData);
        captureRuleFormDraft(this);
        this._tipPinned = null;
        this._hideTip();

        const isAdmin = !!d.user.permissions?.manageEmployeeSystem;

        // Board page: minimize the header + tabs row (restored on leaving) so the
        // calendar gets the full screen. Manual expand/collapse still works meanwhile.
        const chromeKey = this._tab === 'admin' ? `admin:${this._adminPage || 'board'}` : this._tab;
        if (this._lastChromeKey !== chromeKey) {
            if (chromeKey === 'admin:board') {
                this._chromeBeforeBoard = !!this._chromeMinimized;
                this._chromeMinimized = true;
            } else if (this._lastChromeKey === 'admin:board') {
                this._chromeMinimized = this._chromeBeforeBoard || false;
            }
            this._lastChromeKey = chromeKey;
        }
        const chromeMin = chromeKey === 'admin:board' && this._chromeMinimized;

        const tabs = chromeMin ? '' : `
            <div class="ep-tabs">
                <button class="ep-tabbtn ${this._tab === 'portal' ? 'active' : ''}" data-action="tab-portal">הפורטל שלי</button>
                <button class="ep-tabbtn ${this._tab === 'hours' ? 'active' : ''}" data-action="tab-hours">השעות שלי</button>
                <button class="ep-tabbtn ${this._tab === 'vacations' ? 'active' : ''}" data-action="tab-vacations">ימי חופש</button>
                ${isAdmin ? `<button class="ep-tabbtn ${this._tab === 'admin' ? 'active' : ''}" data-action="tab-admin">ניהול צוות</button>` : ''}
            </div>`;

        const portalTab = `
            ${this._renderOffers()}
            ${this._renderRequestBanners()}
            <div class="ep-grid">
                <div>
                    <div class="ep-card">${this._renderCalendar()}</div>
                    ${this._selected.size ? `<div class="ep-card ep-card-sel${this._slotMenuOpen ? ' ep-card-sel-open' : ''}" style="margin-top:16px">${this._renderSelectionPanel()}</div>` : ''}
                    <div class="ep-card ep-card-shifts${this._rowMenuOpen ? ' ep-card-row-menu-open' : ''}" style="margin-top:16px">${this._renderShiftsCard()}</div>
                </div>
            </div>`;

        let tabContent;
        if (this._tab === 'admin' && isAdmin) {
            tabContent = chromeMin
                ? `<div class="ep-fill">${renderAdminTab(this)}</div>`
                : `<div style="margin-top:12px">${renderAdminTab(this)}</div>`;
        } else if (this._tab === 'hours') {
            tabContent = `<div style="margin-top:12px">${this._renderHoursTab()}</div>`;
        } else if (this._tab === 'vacations') {
            tabContent = `<div style="margin-top:12px">${this._renderVacationsTab()}</div>`;
        } else {
            tabContent = portalTab;
        }

        const isManager = !!d.user.permissions?.manageScheduling;
        const reschedulePanel = (isManager && !chromeMin) ? renderRescheduleRequestsPanel(this) : '';
        const header = chromeMin ? this._renderHeaderMinimal() : this._renderHeader();

        const chromeFab = (chromeKey === 'admin:board' && !chromeMin)
            ? `<button type="button" class="ep-chrome-fab" data-action="toggle-chrome" title="מיזעור התפריט" aria-label="מיזעור התפריט">מיזעור התפריט ▴</button>`
            : '';

        const calSnap = captureCalendarState(this);
        this.innerHTML = `
            <div class="ep-wrap${this._rowMenuOpen ? ' ep-row-menu-active' : ''}${chromeMin ? ' ep-chrome-min' : ''}">
                ${header}
                ${reschedulePanel}
                ${tabs}
                ${tabContent}
            </div>
            ${chromeFab}
            ${this._busy ? `<div class="ep-busy"><div class="ep-spinner"></div>${escapeHtml(this._busy)}</div>` : ''}
            ${this._shiftModal ? this._renderShiftModal() : ''}
            ${this._selectedShiftDate ? this._renderDayWorkshopsModal() : ''}
            ${this._autoApprovedPopup ? this._renderAutoApprovedPopup() : ''}
            ${this._quotaPopup ? this._renderQuotaPopup() : ''}
            ${this._urgentPopupOpen ? this._renderUrgentPopup() : ''}
            ${this._urgentSummary ? this._renderUrgentSummary() : ''}
            ${this._sketchGalleryOrderId ? this._renderSketchGalleryModal() : ''}
            ${this._lightboxImage ? this._renderLightbox() : ''}
            ${this._msgPopup ? this._renderMessagesPopup() : ''}
            ${(this._userMenuOpen || this._rowMenuOpen) ? `<div class="ep-menu-backdrop" data-action="close-menus"></div>` : ''}
            <div class="ep-toast" id="epToast"></div>
        `;
        this._restoreToast();
        this._setupMsgCarousel();
        this._setupEditWindowTimer();
        restoreCalendarState(this, calSnap);
        this._syncBoardFrame(chromeMin);
    }

    /** Let the board's fixed frame escape the Wix section without detaching the element. */
    _pinBoardAncestors() {
        if (this._boardAncestors) return;
        const props = ['overflow', 'transform', 'filter', 'contain', 'will-change'];
        const saved = [];
        let node = this.parentElement;
        while (node && node !== document.documentElement) {
            const snap = {};
            for (const p of props) snap[p] = node.style.getPropertyValue(p);
            node.style.setProperty('overflow', 'visible', 'important');
            node.style.setProperty('transform', 'none', 'important');
            node.style.setProperty('filter', 'none', 'important');
            node.style.setProperty('contain', 'none', 'important');
            node.style.setProperty('will-change', 'auto', 'important');
            saved.push({ node, snap });
            node = node.parentElement;
        }
        this._boardAncestors = saved;
    }

    _unpinBoardAncestors() {
        for (const { node, snap } of this._boardAncestors || []) {
            for (const [p, v] of Object.entries(snap)) {
                if (v) node.style.setProperty(p, v);
                else node.style.removeProperty(p);
            }
        }
        this._boardAncestors = null;
    }

    /** Pin the scheduling board to the viewport so it covers the screen, not the Wix section box. */
    _syncBoardFrame(on) {
        if (this._boardResize) {
            window.removeEventListener('resize', this._boardResize);
            this._boardResize = null;
        }
        const clear = () => {
            this.classList.remove('ep-board-fill');
            for (const p of ['position', 'top', 'left', 'right', 'width', 'height', 'zIndex', 'maxWidth', 'margin']) this.style[p] = '';
            this._unpinBoardAncestors();
            if (this._boardHtmlOverflow != null) {
                document.documentElement.style.overflow = this._boardHtmlOverflow;
                this._boardHtmlOverflow = null;
            }
        };
        if (!on) { clear(); return; }
        const apply = () => {
            if (!this.isConnected || !this.classList.contains('ep-board-fill')) return;
            this.style.position = 'fixed';
            this.style.top = '0';
            this.style.left = '0';
            this.style.right = '0';
            this.style.width = '100vw';
            this.style.height = '100dvh';
            this.style.maxWidth = 'none';
            this.style.margin = '0';
            this.style.zIndex = '20';
        };
        this.classList.add('ep-board-fill');
        this._pinBoardAncestors();
        if (this._boardHtmlOverflow == null) this._boardHtmlOverflow = document.documentElement.style.overflow;
        document.documentElement.style.overflow = 'hidden';
        apply();
        this._boardResize = () => apply();
        window.addEventListener('resize', this._boardResize);
    }

    /** "השעות שלי" — monthly time-clock history + approval (Module E). */
    _renderHoursTab() {
        const h = this._hoursData;
        if (!h) {
            return `<div class="ep-card"><div class="ep-loading"><div class="ep-spinner"></div>טוען את השעות…</div></div>`;
        }

        const totals = h.totals || {};
        const chips = [
            { label: 'סה"כ', value: totals.total },
            { label: 'סטודיו', value: totals.STUDIO },
            { label: 'הדרכה', value: totals.INSTRUCTION },
            { label: 'צמר', value: totals.WOOL },
        ].map(c => `<div class="ep-quota-chip"><b>${c.value || 0}</b>${c.label}</div>`).join('');

        const rows = (h.entries || []).map(e => `
            <div class="ep-board-item">
                <div>
                    <div class="ep-b-date">${formatDateHe(e.dateKey)}</div>
                    <div class="ep-b-time">${escapeHtml(e.taskLabel)} · ${formatTimeHe(e.startTime)}–${e.endTime ? formatTimeHe(e.endTime) : 'פתוח'}</div>
                </div>
                <span class="ep-status ${e.open ? 'SUBMITTED' : 'SCHEDULED'}">${e.open ? 'פתוח' : `${e.hours} ש׳`}</span>
            </div>`).join('');

        let approval = '';
        if (h.approved) {
            approval = `<div class="ep-banner info">✔ השעות לחודש זה אושרו${h.approvedAt ? ` (${formatDateHe(String(h.approvedAt).slice(0, 10))})` : ''}.</div>`;
        } else if (h.approvalWindowOpen) {
            approval = `
                <div class="ep-banner warn">חלון אישור השעות החודשי פתוח — נא לעבור על הרישומים ולאשר.</div>
                <button class="ep-submit-btn" data-action="hours-approve" data-month="${escapeHtml(h.monthKey)}">אישור השעות לחודש ${monthTitle(h.monthKey)}</button>`;
        }

        return `
            <div class="ep-card">
                <div class="ep-cal-head">
                    <div class="ep-cal-title">שעות עבודה — ${monthTitle(h.monthKey)}</div>
                    <div class="ep-cal-nav">
                        <button data-action="hours-month-next" title="חודש הבא">&#8249;</button>
                        <button data-action="hours-month-prev" title="חודש קודם">&#8250;</button>
                    </div>
                </div>
                <div class="ep-quota" style="margin-bottom:12px">${chips}</div>
                ${rows || '<div class="ep-empty">אין רישומי שעות לחודש זה</div>'}
                ${approval}
            </div>`;
    }

    /** "ימי חופש" — approved and pending day-off records. */
    _renderVacationsTab() {
        const list = (this._data.myVacations || []).slice().sort((a, b) => b.startDate.localeCompare(a.startDate));
        const statusLabel = { APPROVED: 'מאושר', PENDING: 'ממתין לאישור', REJECTED: 'נדחה' };
        const rows = list.map(v => {
            const range = v.startDate === v.endDate
                ? formatDateHe(v.startDate)
                : `${formatDateHe(v.startDate)} – ${formatDateHe(v.endDate)}`;
            const cls = v.status === 'APPROVED' ? 'approved' : v.status === 'PENDING' ? 'pending' : 'rejected';
            return `<div class="ep-vac-row ${cls}">
                <div>
                    <div class="ep-b-date">${range}</div>
                    ${v.notes ? `<div class="ep-b-time">${escapeHtml(v.notes)}</div>` : ''}
                    ${v.managerComment ? `<div class="ep-b-time">הערת מנהל/ת: ${escapeHtml(v.managerComment)}</div>` : ''}
                </div>
                <span class="ep-status ${v.status === 'APPROVED' ? 'SCHEDULED' : v.status === 'PENDING' ? 'PENDING' : 'REJECTED'}">${statusLabel[v.status] || v.status}</span>
            </div>`;
        }).join('');
        return `
            <div class="ep-card">
                <h2>ימי חופש${this._sectionHelp('ימי חופש מאושרים מוצגים גם בלוח השנה. בקשות חדשות נשלחות לאישור מנהל/ת דרך סימון "יום חופש" בהגשת זמינות.')}</h2>
                ${rows || '<div class="ep-empty">אין רישומי חופש. בחרו יום בלוח השנה וסמנו "יום חופש" כדי לשלוח בקשה.</div>'}
            </div>`;
    }

    /** Messages popup opened from the top-bar icons (personal / system). */
    _renderMessagesPopup() {
        const scope = this._msgPopup;
        const title = scope === 'system' ? 'הודעות מערכת' : 'הודעות אישיות';
        return `<div class="epa-modal-backdrop" data-action="close-msg-popup">
            <div class="epa-modal" role="dialog" aria-modal="true" aria-label="${title}">
                <div class="epa-modal-head"><h2>${scope === 'system' ? '🔔' : '✉️'} ${title}</h2><button class="epa-modal-close" data-action="close-msg-popup" aria-label="סגירה">×</button></div>
                ${this._renderMessagesTab(scope)}
            </div>
        </div>`;
    }

    _msgSeenKey() {
        const u = this._data?.user || {};
        return `epSeenMsgs:${u.id || u.email || u.name || 'anon'}`;
    }

    _msgId(m) {
        return m.id || `${m.title}|${m.createdAt || ''}`;
    }

    _getSeenMsgs() {
        try { return new Set(JSON.parse(localStorage.getItem(this._msgSeenKey()) || '[]')); } catch (_) { return new Set(); }
    }

    _markMsgsSeen(scope) {
        try {
            const seen = this._getSeenMsgs();
            for (const m of this._msgListFor(scope)) seen.add(this._msgId(m));
            localStorage.setItem(this._msgSeenKey(), JSON.stringify([...seen].slice(-500)));
        } catch (_) { /* storage unavailable */ }
    }

    _unreadCount(scope) {
        const seen = this._getSeenMsgs();
        return this._msgListFor(scope).filter(m => !seen.has(this._msgId(m))).length;
    }

    _renderStatusGuide() {
        const items = [
            { key: 'SUBMITTED', show: true },
            { key: 'STANDBY', show: true },
            { key: 'SCHEDULED', show: true },
            { key: 'PENDING', show: true },
        ];
        const open = this._statusGuideOpen;
        const body = open
            ? `<div class="ep-status-guide" style="margin-bottom:0;border:none;border-top:1px solid #e2e8f0;border-radius:0">${items.map(({ key }) =>
                `<div><b>${STATUS_LABELS[key]}:</b> ${STATUS_HINTS[key]}</div>`).join('')}</div>`
            : '';
        return `<div class="ep-cal-acc ${open ? 'open' : ''}" style="margin-bottom:12px">
            <button type="button" class="ep-cal-acc-head" data-action="toggle-status-guide" aria-expanded="${open}">
                <span>מדריך סטטוסים</span>
                <span class="ep-cal-acc-chevron" aria-hidden="true">${open ? '▲' : '▼'}</span>
            </button>${body}</div>`;
    }

    _renderMessagesTab(scope) {
        const list = this._msgListFor(scope);
        if (!this._messagesData && !list.length) {
            return `<div class="ep-loading"><div class="ep-spinner"></div>טוען הודעות…</div>`;
        }
        if (!list.length) {
            return `<div class="ep-empty">אין הודעות כרגע</div>`;
        }
        if (list.length === 1) {
            return this._renderMsgCard(list[0], scope);
        }
        return `<div class="ep-msg-car" id="epMsgCar-${scope}" data-scope="${scope}">${this._msgCarInner(scope, list)}</div>`;
    }

    /** Portal-generated notices merged into the personal/system message cards. */
    _buildDynamicMessages() {
        const rules = this._data?.rules || {};
        const personal = [];
        const system = [];
        const viewInfo = this._monthInfo(this._viewMonth);

        system.push({
            id: 'dyn-rules',
            title: 'כללי הגשת זמינות',
            body: `📋 ניתן להגיש זמינות בכל עת לימים עתידיים בטווח החודשים הפתוחים. מינימום ${rules.requiredShiftsPerWeek} משמרות בשבוע, אורך משמרת מינימלי ${rules.minShiftHours} שעות. שעות פעילות: ${rules.shiftMinTime}–${rules.shiftMaxTime}. ההגשה נקלטת רק לאחר השלמת כל המכסה החודשית (כולל ימי שישי ושבת). אם ימי החופש הם שמשלימים את המכסה — ההגשה עוברת לאישור מנהל/ת.`,
        });

        if (viewInfo && !viewInfo.quota.met) {
            const unmetWeeks = (viewInfo.quota.weeks || []).filter(w => !w.met);
            if (unmetWeeks.length) {
                const list = unmetWeeks.map(w => `${formatDateHe(w.weekStart)}–${formatDateHe(w.weekEnd)} (${w.submitted}/${w.required})`).join(', ');
                personal.push({
                    id: `dyn-quota-${viewInfo.monthKey}`,
                    title: 'מכסה שבועית',
                    body: `⚠️ לא עמדת במכסה השבועית עבור: ${list}.`,
                });
            }
        }

        if (viewInfo?.weekend && !viewInfo.weekend.met) {
            const parts = [];
            if (!viewInfo.weekend.fridays.met) parts.push(`ימי שישי: ${viewInfo.weekend.fridays.submitted}/${viewInfo.weekend.fridays.required}`);
            if (!viewInfo.weekend.saturdays.met) parts.push(`ימי שבת: ${viewInfo.weekend.saturdays.submitted}/${viewInfo.weekend.saturdays.required}`);
            personal.push({
                id: `dyn-weekend-${viewInfo.monthKey}`,
                title: 'דרישת סופ"ש',
                body: `⚠️ טרם מולאה דרישת סופ"ש ל${monthTitle(viewInfo.monthKey)} — ${parts.join(', ')}.`,
            });
        }

        return { personal, system };
    }

    _renderMsgCard(msg, scope) {
        return `
            <div class="ep-msg-card ${scope === 'system' ? 'system' : ''}">
                <div class="ep-msg-head">
                    <span>${escapeHtml(msg.title)}</span>
                    <span class="ep-msg-date">${msg.createdAt ? formatDateHe(String(msg.createdAt).slice(0, 10)) : ''}</span>
                </div>
                <div class="ep-msg-body">${escapeHtml(msg.body)}</div>
                ${msg.expiresAt ? `<div class="ep-msg-exp">בתוקף עד ${formatDateHe(String(msg.expiresAt).slice(0, 10))}</div>` : ''}
            </div>`;
    }

    _msgCarInner(scope, list) {
        const idx = ((this._msgCarIdx[scope] || 0) % list.length + list.length) % list.length;
        this._msgCarIdx[scope] = idx;
        const dots = list.map((_, i) =>
            `<button class="ep-msg-car-dot ${i === idx ? 'active' : ''}" data-action="msg-car-dot" data-scope="${scope}" data-idx="${i}" aria-label="הודעה ${i + 1}"></button>`).join('');
        return `
            <div class="ep-msg-car-slide">${this._renderMsgCard(list[idx], scope)}</div>
            <div class="ep-msg-car-nav">
                <button class="ep-msg-car-arrow" data-action="msg-car-next" data-scope="${scope}" title="ההודעה הבאה">&#8249;</button>
                <span class="ep-msg-car-dots">${dots}</span>
                <button class="ep-msg-car-arrow" data-action="msg-car-prev" data-scope="${scope}" title="ההודעה הקודמת">&#8250;</button>
            </div>`;
    }

    _msgListFor(scope) {
        const dyn = this._buildDynamicMessages();
        const dynamic = scope === 'personal' ? dyn.personal : dyn.system;
        const m = this._messagesData;
        const cms = m ? (scope === 'personal' ? (m.personal || []) : (m.system || [])) : [];
        return [...dynamic, ...cms];
    }

    /** Targeted DOM update — avoids a full re-render (which would wipe open inputs). */
    _updateMsgCar(scope) {
        const el = this.querySelector(`#epMsgCar-${scope}`);
        if (!el) return;
        const list = this._msgListFor(scope);
        if (list.length < 2) return;
        el.innerHTML = this._msgCarInner(scope, list);
    }

    _setupMsgCarousel() {
        clearInterval(this._msgCarTimer);
        const hasCarousel = this.querySelector('.ep-msg-car');
        if (!hasCarousel) return;
        this._msgCarTimer = setInterval(() => {
            for (const scope of ['personal', 'system']) {
                const el = this.querySelector(`#epMsgCar-${scope}`);
                if (!el) continue;
                const list = this._msgListFor(scope);
                if (list.length < 2) continue;
                this._msgCarIdx[scope] = (this._msgCarIdx[scope] + 1) % list.length;
                this._updateMsgCar(scope);
            }
        }, 6000);
    }

    _employeeBusyRanges(dateKey) {
        const fromAssigned = (this._data.scheduledWorkshops || [])
            .filter(w => w.date === dateKey)
            .map(w => ({ start: formatTimeHe(w.workshopStart), end: formatTimeHe(w.workshopEnd) }))
            .filter(r => r.start);
        if (fromAssigned.length) return fromAssigned;
        const dayWs = this._data.dayStates?.[dateKey]?.workshops || [];
        const fromDay = dayWs.flatMap(w => {
            const ranges = (w.timeRanges && w.timeRanges.length)
                ? w.timeRanges
                : (w.times || []).map(start => ({ start, end: null }));
            return ranges.map(r => ({ start: formatTimeHe(r.start), end: formatTimeHe(r.end) }));
        }).filter(r => r.start);
        if (fromDay.length) return fromDay;
        const sub = (this._data.submissions || []).find(s => s.date === dateKey && s.status === 'SCHEDULED');
        if (sub?.startTime && sub.endTime) return [{ start: sub.startTime, end: sub.endTime }];
        return [];
    }

    _openCallOverlapsAssignment(call) {
        const busy = this._employeeBusyRanges(call.date);
        if (!busy.length) return false;
        const callRanges = (call.timeRanges && call.timeRanges.length)
            ? call.timeRanges.map(r => ({ start: formatTimeHe(r.start) || formatTimeHe(call.sessionTime), end: formatTimeHe(r.end) }))
            : [{ start: formatTimeHe(call.sessionTime), end: formatTimeHe(call.sessionEnd) }];
        const usable = callRanges.filter(r => r.start);
        if (!usable.length) return true;
        return busy.some(b => usable.some(r => hmRangesOverlap(b.start, b.end, r.start, r.end)));
    }

    /** Waiting-list offers addressed to me + a single unified banner for open calls matching my skills. */
    _skillMatchedOpenCalls() {
        const skillTypeIds = new Set((this._data.allWorkshopTypes || []).map(t => t.id).filter(Boolean));
        return (this._data.openCalls || []).filter(c => {
            if (skillTypeIds.size && c.workshopTypeId && !skillTypeIds.has(c.workshopTypeId)) return false;
            if (this._openCallOverlapsAssignment(c)) return false;
            return true;
        }).sort((a, b) => {
            const byDate = (a.date || '').localeCompare(b.date || '');
            if (byDate) return byDate;
            return (a.sessionTime || '').localeCompare(b.sessionTime || '');
        });
    }

    _renderOffers() {
        const offers = this._data.myOffers || [];
        const calls = this._skillMatchedOpenCalls();
        let html = '';
        for (const o of offers) {
            html += `<div class="ep-offer">
                <span>⏳ <b>הצעת משמרת מרשימת ההמתנה:</b> ${escapeHtml(workshopLabel(o.workshopName))} · ${formatDateHe(o.date)}${o.expiresAt ? ` (בתוקף עד ${formatTimeHe(o.expiresAt)})` : ''}</span>
                <span class="ep-offer-btns">
                    <button class="ep-offer-accept" data-action="offer-accept" data-id="${escapeHtml(o.id)}">אישור המשמרת</button>
                    <button class="ep-offer-decline" data-action="offer-decline" data-id="${escapeHtml(o.id)}">לא מתאים לי</button>
                </span>
            </div>`;
        }
        if (calls.length) {
            const firstTime = calls[0].sessionTime ? ` · ${escapeHtml(formatTimeHe(calls[0].sessionTime))}` : '';
            const label = calls.length === 1
                ? `📣 <b>בקשת שיבוץ דחופה:</b> ${formatDateHe(calls[0].date)}${firstTime} — כל הקודם/ת זוכה!`
                : `📣 <b>${calls.length} בקשות שיבוץ דחופות</b> — כל הקודם/ת זוכה!`;
            html += `
                <button type="button" class="ep-offer call ep-urgent-banner" data-action="urgent-open">
                    <span>${label}</span>
                    <span class="ep-urgent-cta">לבחירת משמרות ›</span>
                </button>`;
        }
        return html;
    }

    /** Re-shows an active toast after a full re-render (data refresh) wipes the DOM. */
    _restoreToast() {
        if (!this._pendingToast || Date.now() > this._pendingToast.expiry) return;
        const toast = this.querySelector('#epToast');
        if (!toast) return;
        toast.textContent = this._pendingToast.message;
        toast.className = `ep-toast show ${this._pendingToast.kind || ''}`;
    }

    _renderHeader() {
        const u = this._data.user;
        const initials = (u.name || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('');
        const avatarStyle = u.color ? `style="background:${escapeHtml(u.color)}"` : '';
        const chips = (this._data.months || []).map(m => {
            const weeksTitle = (m.quota.weeks || [])
                .map((w, i) => `שבוע ${i + 1}: ${w.submitted}/${w.required}${w.met ? ' ✓' : ''}`)
                .join(' · ');
            return `
            <div class="ep-quota-chip ${m.quota.met ? 'met' : 'pending'}" title="${escapeHtml(weeksTitle)}">
                ${monthTitle(m.monthKey)}
                <b>${m.quota.submitted}/${m.quota.required}</b>
                ${m.quota.met ? 'המכסה השבועית הושלמה ✓' : 'משמרות שהוגשו (שבועי)'}
            </div>`;
        }).join('');
        const msgIcon = (scope, icon, label) => {
            const unread = this._unreadCount(scope);
            return `<button type="button" class="ep-icon-btn" data-action="open-msg-popup" data-scope="${scope}" aria-label="${label}" title="${label}">
                <span aria-hidden="true">${icon}</span>${unread ? `<span class="ep-icon-badge">${unread > 99 ? '99+' : unread}</span>` : ''}
            </button>`;
        };
        return `
            <div class="ep-header">
                <div class="ep-user">
                    <div class="ep-avatar" ${avatarStyle}>${escapeHtml(initials)}</div>
                    <div>
                        <div class="ep-user-name">${escapeHtml(u.name || '')}${u.isTrainee ? '<span class="ep-tag">חניכה</span>' : ''}</div>
                        <div class="ep-user-role">${escapeHtml(u.roleLabel || '')}</div>
                    </div>
                    <div class="ep-user-menu">
                        <button type="button" class="ep-user-menu-btn" data-action="toggle-user-menu" aria-label="פרטי משתמש" aria-expanded="${this._userMenuOpen}">${this._userMenuOpen ? '▴' : '▾'}</button>
                        ${this._userMenuOpen ? `<div class="ep-user-dropdown">${this._renderUserProfile()}</div>` : ''}
                    </div>
                </div>
                <div class="ep-header-icons">
                    ${msgIcon('personal', '✉️', 'הודעות אישיות')}
                    ${msgIcon('system', '🔔', 'הודעות מערכת')}
                </div>
                <div class="ep-quota">${chips}</div>
            </div>`;
    }

    /** Slim one-line header shown instead of the full header+tabs while viewing the schedule calendar. */
    _renderHeaderMinimal() {
        const u = this._data.user;
        return `<div class="ep-header ep-header-min">
            <div class="ep-user">
                <div class="ep-avatar sm" ${u.color ? `style="background:${escapeHtml(u.color)}"` : ''}>${escapeHtml((u.name || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join(''))}</div>
                <div class="ep-user-name">${escapeHtml(u.name || '')}</div>
            </div>
            <button type="button" class="ep-chrome-toggle" data-action="toggle-chrome" title="הצגת התפריט המלא" aria-label="הצגת התפריט המלא">תפריט מלא ▾</button>
        </div>`;
    }

    _monthInfo(monthKey) {
        return (this._data.months || []).find(m => m.monthKey === monthKey) || null;
    }

    _submissionByDate() {
        const map = {};
        for (const s of (this._data.submissions || [])) map[s.date] = s;
        return map;
    }

    /** True when the date is a holiday marked as a shortened (reduced-hours) day. */
    _isShortDay(dateKey) {
        return !!this._getShortDayBounds(dateKey);
    }

    _getShortDayBounds(dateKey) {
        return getShortDayBounds(this._data?.holidays, dateKey);
    }

    _defaultShiftTimes() {
        const rules = this._data?.rules || {};
        return {
            start: rules.defaultShiftStart || '10:00',
            end: rules.defaultShiftEnd || '16:00',
        };
    }

    _renderTimeField(dateKey, role, value, bounds) {
        const val = escapeHtml(normalizeTimeStr(value) || value || '');
        const label = role === 'start' ? 'מ-' : 'עד-';
        const minAttr = bounds ? ` min="${bounds.shortStart}"` : '';
        const maxAttr = bounds ? ` max="${bounds.shortEnd}"` : '';
        const title = bounds ? ` title="טווח מותר: ${bounds.shortStart}–${bounds.shortEnd}"` : '';
        return `<span class="ep-time-field">
            <span class="ep-time-label">${label}</span>
            <span class="ep-time-wrap">
                <input type="text" inputmode="numeric" maxlength="5" class="ep-time-input" data-role="${role}" data-date="${dateKey}" value="${val}" placeholder="HH:MM"${title}>
                <input type="time" class="ep-time-native" data-role="${role}" data-date="${dateKey}" value="${val}" tabindex="-1" aria-hidden="true"${minAttr}${maxAttr}>
                <button type="button" class="ep-time-clock" data-action="open-time-picker" data-role="${role}" data-date="${dateKey}" title="בחירת שעה">🕐</button>
            </span>
        </span>`;
    }

    _slotSelectionLabel(slots) {
        const list = slots || [];
        if (!list.length) return 'בחר\\י משמרת';
        if (list.includes('custom')) return 'שעות משלי';
        return list.map(id => FIXED_SHIFT_SLOTS.find(s => s.id === id)?.label || id).join(', ');
    }

    _renderSlotDropdown(dateKey, times) {
        const slots = times.slots || [];
        const open = this._slotMenuOpen === dateKey;
        const options = slotsForDate(dateKey).map(slot => `
            <label class="ep-slot-ms-opt">
                <input type="checkbox" data-action="toggle-slot-option" data-date="${dateKey}" data-slot="${slot.id}" ${slots.includes(slot.id) ? 'checked' : ''} ${slots.includes('custom') ? 'disabled' : ''}>
                <span>${slot.label}</span>
                <small>${slot.startTime}–${slot.endTime}</small>
            </label>`).join('');
        return `<div class="ep-slot-ms ${open ? 'open' : ''}">
            <button type="button" class="ep-slot-ms-btn" data-action="toggle-slot-menu" data-date="${dateKey}">
                <span>${escapeHtml(this._slotSelectionLabel(slots))}</span><span aria-hidden="true">▼</span>
            </button>
            <div class="ep-slot-ms-menu">
                ${options}
                <label class="ep-slot-ms-opt">
                    <input type="checkbox" data-action="toggle-slot-option" data-date="${dateKey}" data-slot="custom" ${slots.includes('custom') ? 'checked' : ''}>
                    <span>שעות משלי</span>
                </label>
            </div>
        </div>`;
    }

    _entryHoursSummary(entry, dateKey, minHours) {
        const isShortDay = this._isShortDay(dateKey);
        const bounds = this._getShortDayBounds(dateKey);
        const ranges = expandEntryShifts(entry, isShortDay);
        if (!ranges.length) return { label: '—', bad: true };
        let total = 0;
        let bad = false;
        for (const r of ranges) {
            const hrs = hoursBetween(r.startTime, r.endTime);
            if (hrs === null) { bad = true; continue; }
            if (hrs < minHours) bad = true;
            if (!isShiftWithinShortDayBounds(r.startTime, r.endTime, bounds)) bad = true;
            total += hrs;
        }
        const label = ranges.length > 1 ? `${total} ש׳ (${ranges.length})` : (total ? `${total} ש׳` : '—');
        return { label, bad: bad || !total };
    }

    _isEntryInvalid(dateKey, entry, minHours) {
        if (entry.dayOff) return false;
        const isShortDay = this._isShortDay(dateKey);
        const bounds = this._getShortDayBounds(dateKey);
        const ranges = expandEntryShifts(entry, isShortDay);
        if (!ranges.length) return true;
        return ranges.some(r => {
            const hrs = hoursBetween(r.startTime, r.endTime);
            if (hrs === null || hrs < minHours) return true;
            return !isShiftWithinShortDayBounds(r.startTime, r.endTime, bounds);
        });
    }

    _vacationByDate() {
        const map = {};
        for (const v of (this._data.myVacations || [])) {
            if (v.status === 'REJECTED') continue;
            const start = v.startDate;
            const end = v.endDate || v.startDate;
            const [sy, sm, sd] = start.split('-').map(Number);
            const [ey, em, ed] = end.split('-').map(Number);
            const cur = new Date(Date.UTC(sy, sm - 1, sd));
            const last = new Date(Date.UTC(ey, em - 1, ed));
            while (cur <= last) {
                const key = cur.toISOString().slice(0, 10);
                if (!map[key] || v.status === 'APPROVED') map[key] = v;
                cur.setUTCDate(cur.getUTCDate() + 1);
            }
        }
        return map;
    }

    _hasVacationsInViewMonth() {
        const month = this._viewMonth;
        if (!month) return false;
        const monthStart = `${month}-01`;
        const monthEnd = `${month}-31`;
        return (this._data.myVacations || []).some(v => {
            if (v.status === 'REJECTED') return false;
            const end = v.endDate || v.startDate;
            return v.startDate <= monthEnd && end >= monthStart;
        });
    }

    _vacationsInViewMonth() {
        const month = this._viewMonth;
        if (!month) return [];
        const monthStart = `${month}-01`;
        const monthEnd = `${month}-31`;
        return (this._data.myVacations || [])
            .filter(v => v.status !== 'REJECTED')
            .filter(v => {
                const end = v.endDate || v.startDate;
                return v.startDate <= monthEnd && end >= monthStart;
            })
            .sort((a, b) => a.startDate.localeCompare(b.startDate));
    }

    _renderVacationShiftRows(vacations) {
        const statusLabel = { APPROVED: 'מאושר', PENDING: 'ממתין לאישור' };
        const statusTip = { APPROVED: 'יום חופש מאושר', PENDING: 'בקשת חופש ממתינה לאישור מנהל/ת' };
        return vacations.map(v => {
            const range = v.startDate === v.endDate
                ? formatDateHe(v.startDate)
                : `${formatDateHe(v.startDate)} – ${formatDateHe(v.endDate)}`;
            const statusCls = v.status === 'APPROVED' ? 'SCHEDULED' : 'PENDING';
            return `<div class="ep-b-row">
                <div style="flex:1;min-width:0">
                    <div class="ep-b-date">${range}</div>
                    ${v.notes ? `<div class="ep-b-time">${escapeHtml(v.notes)}</div>` : ''}
                    ${v.managerComment ? `<div class="ep-b-time">הערת מנהל/ת: ${escapeHtml(v.managerComment)}</div>` : ''}
                </div>
                <span class="ep-status ${statusCls} ep-tip-trigger" data-tip="${escapeHtml(statusTip[v.status] || '')}">${statusLabel[v.status] || v.status}</span>
            </div>`;
        }).join('');
    }

    _renderCalendar() {
        const months = (this._data.months || []).map(m => m.monthKey);
        const idx = months.indexOf(this._viewMonth);
        const rules = this._data.rules || {};
        const subByDate = this._submissionByDate();
        const vacByDate = this._vacationByDate();
        const viewInfo = this._monthInfo(this._viewMonth);
        const tKey = todayKey();

        const [y, m] = this._viewMonth.split('-').map(Number);
        const firstDow = new Date(y, m - 1, 1).getDay(); // 0=Sunday, matches RTL Hebrew week
        const daysInMonth = new Date(y, m, 0).getDate();

        let cells = HEBREW_DOW.map(d => `<div class="ep-dow">${d}</div>`).join('');
        for (let i = 0; i < firstDow; i++) cells += `<div class="ep-day other"></div>`;

        const holidayByDate = {};
        const holidayEntryByDate = {};
        const dayNoteByDate = this._data.dayNotes || {};
        for (const h of (this._data.holidays || [])) {
            holidayByDate[h.date] = h.name || 'חג';
            holidayEntryByDate[h.date] = h;
        }

        for (let day = 1; day <= daysInMonth; day++) {
            const dateKey = `${this._viewMonth}-${pad2(day)}`;
            const sub = subByDate[dateKey];
            const vacation = vacByDate[dateKey];
            const isPast = dateKey <= tKey;
            const blocked = (rules.blockedDates || []).includes(dateKey);
            const full = (rules.fullDates || []).includes(dateKey);
            const promoted = (rules.promotedDates || []).includes(dateKey);
            const quotaMet = !!viewInfo?.quota?.bonusUnlocked;
            const fullLocked = full && !quotaMet;
            const selected = this._selected.has(dateKey);
            // Personalized per-skill state from the scheduling engine.
            const skillState = this._data.dayStates?.[dateKey]?.state || null;
            const holidayEntry = holidayEntryByDate[dateKey];
            const holidayClosed = holidayEntry?.mode === 'CLOSED';
            const holidayShort = holidayEntry?.mode === 'SHORT';

            let cls = 'ep-day', badge = '', clickable = false;
            const dots = [];
            const detailItems = [];
            const addDot = (color, line) => { dots.push(color); if (line) detailItems.push({ color, text: line }); };
            if (vacation?.status === 'APPROVED') {
                cls += ' vacation';
                badge = `<span class="ep-day-badge ep-badge-vacation">יום חופש</span>`;
                addDot('#ec4899', 'יום חופש מאושר');
            } else if (vacation?.status === 'PENDING') {
                cls += ' vac-pending';
                badge = `<span class="ep-day-badge ep-badge-vac-pending">ממתין לאישור</span>`;
                addDot('#a855f7', 'בקשת יום חופש — ממתינה לאישור');
            } else if (isPast) cls += ' disabled';
            else if (holidayClosed && !sub) {
                cls += ' blocked holiday-closed';
                badge = `<span class="ep-day-badge ep-badge-blocked">סגור — ${escapeHtml(holidayEntry.name || 'חג')}</span>`;
                addDot('#ef4444', `סגור — ${holidayEntry.name || 'חג'}`);
            } else if (sub) {
                cls += sub.status === 'SCHEDULED' ? ' scheduled' : ' submitted';
                const subRange = `${sub.startTime || ''}–${sub.endTime || ''}`;
                if (sub.status === 'SCHEDULED') {
                    badge = `<span class="ep-day-badge ep-badge-scheduled">משובץ</span>`;
                    addDot('#10b981', `משובץ: ${subRange}`);
                } else if (sub.status === 'STANDBY') {
                    badge = `<span class="ep-day-badge ep-badge-waitlist">בהמתנה</span>`;
                    addDot('#f59e0b', `בהמתנה (רשימת המתנה): ${subRange}`);
                } else {
                    badge = `<span class="ep-day-badge ep-badge-standby">הוגש</span>`;
                    addDot('#6366f1', `הוגש: ${subRange}`);
                }
            } else if (blocked) {
                cls += ' blocked';
                badge = `<span class="ep-day-badge ep-badge-blocked">חסום</span>`;
                addDot('#ef4444', 'חסום להגשה');
            } else if (fullLocked) {
                cls += ' full locked';
                badge = `<span class="ep-day-badge ep-badge-full">מאויש</span>`;
                addDot('#9ca3af', 'מאויש — אין מקומות פנויים');
            } else if (skillState === 'WAITLIST') {
                clickable = true;
                cls += ' waitlist';
                badge = `<span class="ep-day-badge ep-badge-waitlist">רשימת המתנה</span>`;
                addDot('#fbbf24', 'רשימת המתנה — ניתן להגיש');
                if (selected) cls += ' selected';
            } else {
                clickable = true;
                // No-skill days are no longer blocked from submission — shown only as a heads-up hint.
                if (skillState === 'NO_SKILL') { cls += ' noskill'; badge = `<span class="ep-day-badge ep-badge-noskill">לא בהכשרה</span>`; addDot('#d1d5db', 'אין הכשרה מתאימה ליום זה — ניתן להגיש בכל זאת'); }
                if (full) { cls += ' full'; badge = `<span class="ep-day-badge ep-badge-full">מאויש</span>`; addDot('#9ca3af', 'מאויש — ניתן להגיש רק לאחר השלמת המכסה'); }
                if (promoted) { cls += ' promoted'; badge = `<span class="ep-day-badge ep-badge-promoted">דרושים ⭐</span>`; addDot('#f59e0b', 'דרושים עובדים ⭐'); }
                if (holidayShort) {
                    cls += ' holiday-short';
                    badge = `<span class="ep-day-badge ep-badge-short">מקוצר ${escapeHtml(holidayEntry.shortStart || '')}–${escapeHtml(holidayEntry.shortEnd || '')}</span>`;
                    addDot('#fbbf24', `יום מקוצר: ${holidayEntry.shortStart || ''}–${holidayEntry.shortEnd || ''}`);
                }
                if (selected) cls += ' selected';
            }

            if (holidayByDate[dateKey] && !holidayClosed) addDot('#b45309', `חג: ${holidayByDate[dateKey]}`);

            const dayWorkshops = sub?.status === 'SCHEDULED'
                ? (this._data.dayStates?.[dateKey]?.workshops || [])
                : [];
            const wsList = dayWorkshops.length
                ? `<div class="ep-day-ws">${dayWorkshops.map(w => {
                    const times = (w.times || []).map(t => formatTimeHe(t)).filter(Boolean);
                    const countLabel = times.length > 1 ? ` ×${times.length}` : '';
                    const timesLabel = times.length ? ` — ${times.join(', ')}` : '';
                    return `<span>${escapeHtml(w.name)}${countLabel}${timesLabel}</span>`;
                }).join('')}</div>`
                : '';
            const wsLines = dayWorkshops.flatMap(w => {
                const ranges = (w.timeRanges && w.timeRanges.length)
                    ? w.timeRanges
                    : (w.times || []).map(start => ({ start, end: null }));
                return ranges.map(r => `${w.name} — ${formatTimeRangeHe(r.start, r.end)}`);
            });
            wsLines.forEach(line => detailItems.push({ color: '#2563eb', text: line }));
            if (wsLines.length) dots.push('#2563eb');

            const note = dayNoteByDate[dateKey];
            const noteIcon = note
                ? `<span class="ep-day-note ep-tip-trigger" data-tip="${escapeHtml(note.message)}">✉</span>`
                : '';
            if (note) addDot('#0ea5e9', `✉ ${note.message}`);

            // Only ever present for employees holding the sketchSewingSkill flag (server-gated).
            const sketchDuty = (this._data.sketchSewingDays || {})[dateKey];
            const sketchDutyRow = sketchDuty
                ? `<div class="ep-day-sketch">🧵 תפירת סקיצות ${escapeHtml(sketchDuty.startTime || '')}–${escapeHtml(sketchDuty.endTime || '')}</div>`
                : '';
            if (sketchDuty) addDot('#7c3aed', `🧵 תפירת סקיצות ${sketchDuty.startTime || ''}–${sketchDuty.endTime || ''}`);

            const dotsHtml = dots.length
                ? `<span class="ep-day-dots">${uniqueDayDots(dots).map(c => `<span class="ep-day-dot" style="background:${c}"></span>`).join('')}</span>`
                : '';
            const dayPlus = detailItems.length ? this._renderDayPlus(detailItems) : '';

            cells += `<div class="${cls}" ${clickable ? `data-action="toggle-day" data-date="${dateKey}"` : ''}>
                <span class="ep-day-num">${day}</span>
                ${noteIcon}
                ${dayPlus}
                ${holidayByDate[dateKey] ? `<span class="ep-day-hol">${escapeHtml(holidayByDate[dateKey])}</span>` : ''}
                ${wsList}
                ${sketchDutyRow}
                ${dotsHtml}
                ${badge}
            </div>`;
        }

        return `
            <div class="ep-cal-head">
                <div class="ep-cal-title">${monthTitle(this._viewMonth)}</div>
                <div class="ep-cal-nav">
                    <button data-action="month-next" ${idx >= months.length - 1 ? 'disabled' : ''} title="חודש הבא">&#8249;</button>
                    <button data-action="month-prev" ${idx <= 0 ? 'disabled' : ''} title="חודש קודם">&#8250;</button>
                </div>
            </div>
            ${this._renderUpcomingWindow()}
            ${this._renderMonthProgress()}
            ${this._renderCalLegendAccordion()}
            <div class="ep-cal-grid">${cells}</div>`;
    }

    _localWeekStart(dateKey) {
        const [y, m, d] = dateKey.split('-').map(Number);
        const date = new Date(Date.UTC(y, m - 1, d));
        date.setUTCDate(date.getUTCDate() - date.getUTCDay());
        return date.toISOString().slice(0, 10);
    }

    _dowUTC(dateKey) {
        const [y, m, d] = dateKey.split('-').map(Number);
        return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    }

    /** Nearest period still short of its quota. Submission itself stays open. */
    _renderUpcomingWindow() {
        const w = (this._data.upcomingWindows || [])[0];
        if (!w) return '';
        const range = `${formatDateHe(w.start)} – ${formatDateHe(w.end)}`;
        if (w.met) {
            return `<div class="ep-window-line ok">✔ הוגשה זמינות מלאה לתקופה ${range}.</div>`;
        }
        // `missing` is only the raw shift-count gap. A window can have zero
        // shifts left to submit and still be unmet, because every week also
        // needs its afternoon/evening quota — say that explicitly instead of
        // "submit 0 more shifts".
        const gaps = [];
        if (w.missing > 0) gaps.push(`עוד <b>${w.missing}</b> משמרות`);
        if (w.aeMissing > 0) gaps.push(`עוד <b>${w.aeMissing}</b> משמרות צהריים/ערב`);
        const what = gaps.length ? `חסרות ${gaps.join(' ו')}` : 'טרם הושלמו כל דרישות התקופה';
        return `<div class="ep-window-line">לתקופה ${range} ${what}. אפשר להגיש בכל עת.</div>`;
    }

    /**
     * Monthly submission progress bar: three components (weekly shifts quota,
     * required Fridays, required Saturdays) summed into one 0–100% bar.
     * Segments: submitted (green) · vacation-exempt (teal, "completes" the bar)
     * · live preview of calendar-selected-but-not-yet-submitted days (striped)
     * · remaining gap (gray track).
     */
    _renderMonthProgress() {
        const info = this._monthInfo(this._viewMonth);
        const progress = info?.progress;
        if (!progress) return '';
        const { shifts, fridays, saturdays } = progress;
        const weeks = info.quota?.weeks || [];

        // Live preview: calendar days selected in the viewed month but not yet submitted.
        const selectedInMonth = [...this._selected.keys()].filter(dk => dk.startsWith(this._viewMonth));
        const selectedByWeek = {};
        let fridaysLiveRaw = 0, saturdaysLiveRaw = 0;
        for (const dk of selectedInMonth) {
            const dow = this._dowUTC(dk);
            if (dow === 5) fridaysLiveRaw++;
            else if (dow === 6) saturdaysLiveRaw++;
            const ws = this._localWeekStart(dk);
            selectedByWeek[ws] = (selectedByWeek[ws] || 0) + 1;
        }
        let shiftsLiveRaw = 0;
        for (const w of weeks) {
            const gap = Math.max(0, w.required - w.submitted);
            shiftsLiveRaw += Math.min(selectedByWeek[w.weekStart] || 0, gap);
        }
        const fridaysLive = Math.min(fridaysLiveRaw, Math.max(0, fridays.required - fridays.submitted));
        const saturdaysLive = Math.min(saturdaysLiveRaw, Math.max(0, saturdays.required - saturdays.submitted));

        // Breaks one component into its bar-share: submitted / vacation-exempt / live-preview / remaining gap.
        const seg = (comp, live) => {
            const requiredBase = comp.requiredBase || 0;
            const required = comp.required ?? requiredBase;
            const submitted = Math.min(comp.submitted, required);
            const vacation = Math.max(0, requiredBase - required);
            const livePortion = Math.min(live, Math.max(0, required - submitted));
            const remainder = Math.max(0, requiredBase - submitted - vacation - livePortion);
            return { requiredBase, submitted, vacation, live: livePortion, remainder };
        };

        // Cap each week's contribution at its own requirement before summing,
        // so front-loading extra shifts into one week can't visually fill the
        // bar for weeks that still have zero submissions of their own — the
        // real unlock gate (`quota.met`) requires EVERY week to be met
        // individually, and the bar must not promise 100% before that's true.
        const shiftsEffectiveSubmitted = weeks.reduce((sum, w) => sum + Math.min(w.submitted, w.required), 0);
        const shiftsSeg = seg({ ...shifts, submitted: shiftsEffectiveSubmitted }, shiftsLiveRaw);
        const fridaysSeg = seg(fridays, fridaysLive);
        const saturdaysSeg = seg(saturdays, saturdaysLive);
        const grandTotal = shiftsSeg.requiredBase + fridaysSeg.requiredBase + saturdaysSeg.requiredBase;

        const tip = 'הפס מציג את ההתקדמות שלכם להשלמת דרישת ההגשה החודשית — משמרות שבועיות + ימי שישי/שבת נדרשים. ' +
            'ירוק = הוגש ואושר לביצוע · טורקיז = פטור בגין חופשה מאושרת · פס מנוקד = ימים שנבחרו בלוח אך טרם הוגשו · אפור = נותר להשלים.';

        if (grandTotal <= 0) {
            return `<div class="ep-progress">
                <div class="ep-progress-head"><span>התקדמות הגשות לחודש${this._sectionHelp(tip)}</span></div>
                <div class="ep-empty">אין דרישות הגשה לחודש זה</div>
            </div>`;
        }

        const totals = { submitted: 0, vacation: 0, live: 0 };
        for (const s of [shiftsSeg, fridaysSeg, saturdaysSeg]) {
            totals.submitted += s.submitted;
            totals.vacation += s.vacation;
            totals.live += s.live;
        }
        const pct = (n) => Math.max(0, Math.min(100, (n / grandTotal) * 100));
        const completedPct = Math.round(pct(totals.submitted + totals.vacation));
        const withLivePct = Math.round(pct(totals.submitted + totals.vacation + totals.live));
        // "Complete" (and everything that unlocks because of it — bonus
        // shifts, looking further ahead) must match the backend's real gate:
        // every week's own quota met, not just the summed total reaching 100%.
        const complete = !!(info.quota?.met && info.weekend?.met);

        const breakdownPart = (label, comp) => {
            if (!comp.requiredBase) return '';
            const exemptNote = comp.exempt ? ` (מתוכם ${comp.exempt} חופשה)` : '';
            return `<span>${label} <b>${comp.submitted}/${comp.required}</b>${exemptNote}</span>`;
        };
        const aeNote = shifts.aeRequired
            ? `<span class="${shifts.aeSubmitted >= shifts.aeRequired ? '' : 'split-warn'}">מתוכן צהריים/ערב <b>${shifts.aeSubmitted}/${shifts.aeRequired}</b></span>`
            : '';
        const fridaySplitOk = (fridays.morningRequired ? fridays.morningSubmitted >= fridays.morningRequired : true)
            && (fridays.afternoonRequired ? fridays.afternoonSubmitted >= fridays.afternoonRequired : true);
        const fridaySplitNote = (fridays.morningRequired || fridays.afternoonRequired)
            ? `<span class="${fridaySplitOk ? '' : 'split-warn'}">שישי: בוקר <b>${fridays.morningSubmitted}/${fridays.morningRequired}</b> · צהריים <b>${fridays.afternoonSubmitted}/${fridays.afternoonRequired}</b></span>`
            : '';

        return `
            <div class="ep-progress ${complete ? 'complete' : ''}">
                <div class="ep-progress-head">
                    <span>התקדמות הגשות לחודש${this._sectionHelp(tip)}</span>
                    <span class="ep-progress-pct">${complete ? 'הושלם ✓' : `${completedPct}%`}${!complete && totals.live > 0 ? ` <b class="ep-progress-livepct">(+${Math.max(0, withLivePct - completedPct)}% בבחירה)</b>` : ''}</span>
                </div>
                <div class="ep-progress-track">
                    <span class="ep-prog-seg done" style="width:${pct(totals.submitted)}%"></span>
                    <span class="ep-prog-seg vac" style="width:${pct(totals.vacation)}%"></span>
                    <span class="ep-prog-seg live" style="width:${pct(totals.live)}%"></span>
                </div>
                <div class="ep-progress-breakdown">
                    ${breakdownPart('משמרות', shifts)}
                    ${aeNote}
                    ${breakdownPart('שישי', fridays)}
                    ${fridaySplitNote}
                    ${breakdownPart('שבת', saturdays)}
                    ${totals.vacation > 0 ? `<span class="vac-note">🌴 חופשה מפחיתה מהדרישה</span>` : ''}
                </div>
            </div>`;
    }

    _renderCalLegendAccordion() {
        const items = [
            { dot: 'background:#eff6ff;border:1px solid #2563eb', title: 'נבחר', desc: 'יום שנבחר להגשת זמינות — טרם נשלח' },
            { dot: 'background:#eef2ff;border:1px solid #d1d5db', title: 'הגשה קיימת', desc: 'כבר הגשתם זמינות ליום זה' },
            { dot: 'background:#ecfdf5;border:1px solid #6ee7b7', title: 'משובץ', desc: 'משמרת שאושרה ושובצתם אליה' },
            { dot: 'background:#fdf2f8;border:1px solid #f9a8d4', title: 'יום חופש', desc: 'חופשה מאושרת — מוצג בלוח ובטאב "ימי חופש"' },
            { dot: 'background:#faf5ff;border:1px solid #d8b4fe', title: 'בקשת חופש', desc: 'בקשת יום חופש ממתינה לאישור מנהל/ת' },
            { dot: 'background:#fffbeb;border:1px solid #f59e0b', title: 'דרושים עובדים', desc: 'יום עם דרישה מוגברת לכוח אדם' },
            { dot: 'background:#fffbeb;border:1px solid #fbbf24', title: 'רשימת המתנה', desc: 'ניתן להגיש — המשמרת מלאה, תיכנסו לרשימת המתנה' },
            { dot: 'background:#f3f4f6;border:1px solid #e5e7eb', title: 'מאויש', desc: 'אין מקומות פנויים ליום זה' },
            { dot: 'background:#f9fafb;border:1px solid #e5e7eb', title: 'לא בהכשרה', desc: 'אין לכם הכשרה מתאימה לסדנה ביום זה — ניתן להגיש בכל זאת' },
            { dot: 'background:#fef2f2;border:1px solid #fecaca', title: 'חסום', desc: 'היום חסום להגשה (חג או חסימה ידנית)' },
            { dot: 'background:#fef2f2;border:1px solid #fecaca', title: 'עסק סגור', desc: 'חג בו העסק סגור — לא ניתן להגיש זמינות' },
            { dot: 'background:#fffbeb;border:1px solid #fbbf24', title: 'יום מקוצר', desc: 'חג עם שעות פעילות מקוצרות — ניתן להגיש רק בטווח השעות המצוין' },
            { dot: 'background:#f9fafb;border:1px solid #e5e7eb;opacity:.5', title: 'מסונן', desc: 'יום ללא סדנה מהסוג שנבחר בסינון' },
            { dot: 'background:#fff;border:1px solid #e5e7eb', title: '✉ הודעה', desc: 'המנהל/ת השאיר/ה הודעה ליום זה — מעבר עכבר או לחיצה להצגה' },
        ];
        const open = this._calLegendOpen;
        const body = open
            ? `<div class="ep-cal-acc-body">${items.map(it =>
                `<div class="ep-cal-acc-item"><span class="ep-dot" style="${it.dot}"></span><div><b>${escapeHtml(it.title)}</b>${escapeHtml(it.desc)}</div></div>`
            ).join('')}</div>`
            : '';
        return `<div class="ep-cal-acc ${open ? 'open' : ''}">
            <button type="button" class="ep-cal-acc-head" data-action="toggle-cal-legend" aria-expanded="${open}">
                <span>מקרא צבעי לוח השנה</span>
                <span class="ep-cal-acc-chevron" aria-hidden="true">${open ? '▲' : '▼'}</span>
            </button>${body}</div>`;
    }

    /** "+" icon on calendar days — hover (desktop) / tap (mobile) shows all details for that day with colored dots. */
    _renderDayPlus(items) {
        if (!items.length) return '';
        const html = items.map(({ color, text }) =>
            `<div class="ep-tip-line"><span class="ep-tip-dot" style="background:${escapeHtml(color)}"></span><span>${escapeHtml(text)}</span></div>`
        ).join('');
        return `<span class="ep-day-plus ep-tip-trigger" tabindex="0" data-tip-html="${escapeHtml(html)}" aria-label="פרטי היום">+</span>`;
    }

    _sectionHelp(text) {
        return `<span class="ep-section-help ep-tip-trigger" tabindex="0" data-tip="${escapeHtml(text)}" aria-label="${escapeHtml(text)}">?</span>`;
    }

    _tabHelp(text) {
        return `<span class="ep-tab-help ep-tip-trigger" tabindex="0" data-tip="${escapeHtml(text)}" aria-label="${escapeHtml(text)}">?</span>`;
    }

    _submissionMetaParts(s) {
        const parts = [];
        if (s.createdAt) parts.push(`הוגשה: ${formatDateTimeHe(s.createdAt)}`);
        const managerEntered = !!(s.submittedByName || (s.managerOverride && String(s.notes || '').includes('שיבוץ ידני')));
        if (managerEntered) {
            parts.push(`הוזנה על ידי: ${s.submittedByName || 'מנהל/ת'}`);
        } else if (s.createdAt) {
            parts.push('הוגשה על ידך');
        }
        return parts;
    }

    _submissionMetaDesktop(s) {
        const parts = this._submissionMetaParts(s);
        if (!parts.length) return '';
        return `<div class="ep-b-meta">${parts.map(p => `<span>${escapeHtml(p)}</span>`).join('')}</div>`;
    }

    _submissionMetaIcon(s) {
        const parts = this._submissionMetaParts(s);
        if (!parts.length) return '';
        return `<button type="button" class="ep-b-info" data-tip="${escapeHtml(parts.join(' · '))}" aria-label="פרטי הגשה">i</button>`;
    }

    _renderSelectionPanel() {
        const rules = this._data.rules || {};
        const entries = [...this._selected.entries()].sort((a, b) => a[0].localeCompare(b[0]));
        let rows;
        if (!entries.length) {
            rows = `<div class="ep-empty">בחרו ימים בלוח השנה להגשות ממתינות</div>`;
        } else {
            rows = `<div class="ep-sel-list${this._slotMenuOpen ? ' menu-open' : ''}">` + entries.map(([dateKey, times]) => {
                const dayOff = !!times.dayOff;
                const isShortDay = this._isShortDay(dateKey);
                const bounds = this._getShortDayBounds(dateKey);
                const defaults = this._defaultShiftTimes();
                const customActive = isShortDay || (times.slots || []).includes('custom');
                const summary = this._entryHoursSummary(times, dateKey, rules.minShiftHours);
                const shortHint = bounds
                    ? `<span class="ep-short-hint">טווח: ${escapeHtml(bounds.shortStart)}–${escapeHtml(bounds.shortEnd)}</span>`
                    : '';
                const customTimeFields = `<span class="ep-slot-custom">${shortHint}${this._renderTimeField(dateKey, 'start', times.startTime || defaults.start, bounds)}${this._renderTimeField(dateKey, 'end', times.endTime || defaults.end, bounds)}</span>`;
                let timeFields = '';
                if (!dayOff) {
                    if (isShortDay) {
                        timeFields = `${customTimeFields}<span class="ep-sel-hours ${summary.bad ? 'bad' : ''}">${summary.label}</span>`;
                    } else {
                        timeFields = `${this._renderSlotDropdown(dateKey, times)}${customActive ? customTimeFields : ''}<span class="ep-sel-hours ${summary.bad ? 'bad' : ''}">${summary.label}</span>`;
                    }
                }
                const statusChip = dayOff
                    ? `<span class="ep-status PENDING ep-tip-trigger" data-tip="בקשת יום חופש — תישלח לאישור מנהל/ת">יום חופש</span>`
                    : `<span class="ep-status PENDING ep-tip-trigger" data-tip="${escapeHtml(STATUS_HINTS.PENDING)}">${STATUS_LABELS.PENDING}</span>`;
                return `<div class="ep-sel-row">
                    <div class="ep-sel-main">
                        <span class="ep-sel-date">${formatDateHe(dateKey)}</span>
                        ${timeFields}
                    </div>
                    <div class="ep-sel-actions">
                        <label class="ep-dayoff-check"><input type="checkbox" data-action="toggle-day-off" data-date="${dateKey}" ${dayOff ? 'checked' : ''}>יום חופש</label>
                        ${statusChip}
                        <button class="ep-sel-remove" data-action="remove-day" data-date="${dateKey}" title="הסרה">✕</button>
                    </div>
                </div>`;
            }).join('') + `</div>`;
        }
        const invalid = entries.some(([dateKey, t]) => this._isEntryInvalid(dateKey, t, rules.minShiftHours));
        const hasDayOff = entries.some(([, t]) => t.dayOff);
        const hasAvail = entries.some(([, t]) => !t.dayOff);
        const submitLabel = hasDayOff && hasAvail
            ? 'שליחה (זמינות + חופש)'
            : hasDayOff
                ? 'שליחת בקשת חופש'
                : 'הגשת זמינות';
        return `
            <div class="ep-sel-head">
                <h2>הגשות ממתינות (${entries.length})${this._sectionHelp('בחרו ימים בלוח השנה. סמנו "יום חופש" לבקשת חופש, או בחרו משמרת/ות מהרשימה. "שעות משלי" מאפשר הזנה ידנית לפי שעות ברירת המחדל.')}</h2>
                <button class="ep-submit-btn small" data-action="submit" ${(!entries.length || invalid || this._submitting) ? 'disabled' : ''}>
                    ${this._submitting ? 'שולח…' : submitLabel}
                </button>
            </div>
            ${rows}
            ${invalid ? `<div class="ep-banner warn" style="margin-top:8px">יש משמרות קצרות מהמינימום (${rules.minShiftHours} שעות), שעות שגויות, או שעות מחוץ לטווח יום מקוצר.</div>` : ''}`;
    }

    /** "המשמרות שלי" / "ההגשות שלי" / "החופשות שלי" (when vacations exist in viewed month). */
    _renderShiftsCard() {
        const showVacationsTab = this._hasVacationsInViewMonth();
        if (this._shiftSubTab === 'myVacations' && !showVacationsTab) this._shiftSubTab = 'myShifts';
        const subTab = this._shiftSubTab === 'mySubmissions' ? 'mySubmissions'
            : this._shiftSubTab === 'myVacations' ? 'myVacations' : 'myShifts';
        const subs = (this._data.submissions || []).filter(s => s.status !== 'REJECTED');
        const myShifts = subs.filter(s => s.status === 'SCHEDULED' || s.status === 'STANDBY');
        const mySubmissions = subs.filter(s => s.status === 'SUBMITTED');
        const myVacations = this._vacationsInViewMonth();
        const list = subTab === 'mySubmissions' ? mySubmissions : subTab === 'myVacations' ? myVacations : myShifts;

        const pendingBySubmission = {};
        for (const r of (this._data.changeRequests || [])) {
            if (r.status === 'PENDING') pendingBySubmission[r.submissionId] = r;
        }
        const decided = (this._data.changeRequests || []).filter(r => r.status !== 'PENDING');

        const pendingSwapBySubmission = {};
        const decidedSwaps = [];
        for (const sw of (this._data.mySwapRequests || [])) {
            if (sw.status === 'PENDING_EMPLOYEE' || sw.status === 'PENDING_MANAGER') {
                pendingSwapBySubmission[sw.submissionId] = sw;
            } else {
                decidedSwaps.push(sw);
            }
        }

        const rows = subTab === 'myVacations'
            ? (list.length
                ? this._renderVacationShiftRows(list)
                : `<div class="ep-empty">אין חופשות בחודש ${escapeHtml(monthTitle(this._viewMonth))}</div>`)
            : list.length
                ? list.map(s => this._renderShiftRow(s, pendingBySubmission[s.id], pendingSwapBySubmission[s.id], subTab === 'myShifts')).join('')
                : `<div class="ep-empty">${subTab === 'mySubmissions' ? 'אין הגשות בהמתנה לאישור' : 'אין משמרות משובצות'}</div>`;

        const decidedBanners = decided.map(r => `
            <div class="ep-banner ${r.status === 'APPROVED' ? 'info' : 'closed'}" style="align-items:flex-start">
                <div style="flex:1">
                    בקשתך ל${r.type === 'DELETE' ? 'מחיקת' : 'שינוי'} המשמרת בתאריך ${formatDateHe(r.originalDate)} ${r.status === 'APPROVED' ? 'אושרה ✔' : 'נדחתה ✕'}.
                    ${r.managerComment ? `<div style="margin-top:4px;font-weight:600">הערת מנהל/ת: ${escapeHtml(r.managerComment)}</div>` : ''}
                </div>
                <button class="ep-withdraw" data-action="ack-request" data-id="${escapeHtml(r.id)}">הבנתי</button>
            </div>`).join('')
            + decidedSwaps.map(sw => `
            <div class="ep-banner ${sw.status === 'APPROVED' ? 'info' : 'closed'}" style="align-items:flex-start">
                <div style="flex:1">
                    בקשת ההחלפה שלך עם ${escapeHtml(sw.targetEmployeeName || 'עובד/ת')} למשמרת בתאריך ${formatDateHe(sw.dateKey)}
                    ${sw.status === 'APPROVED' ? 'אושרה ובוצעה ✔' : sw.status === 'EMPLOYEE_DECLINED' ? `נדחתה על ידי ${escapeHtml(sw.targetEmployeeName || 'העובד/ת')} ✕` : 'נדחתה ✕'}.
                    ${sw.managerComment ? `<div style="margin-top:4px;font-weight:600">הערת מנהל/ת: ${escapeHtml(sw.managerComment)}</div>` : ''}
                </div>
                <button class="ep-withdraw" data-action="ack-swap" data-id="${escapeHtml(sw.id)}">הבנתי</button>
            </div>`).join('');

        return `
            <div class="ep-tabs ep-subtabs" style="margin-top:0">
                <button class="ep-tabbtn ${subTab === 'myShifts' ? 'active' : ''}" data-action="subtab-myshifts"><span class="ep-lbl-full">המשמרות שלי (${myShifts.length})</span><span class="ep-lbl-short">משמרות (${myShifts.length})</span>${this._tabHelp('משמרות שכבר שובצו לכם או שנמצאות ברשימת המתנה — ניתן לבקש שינוי, מחיקה או החלפה.')}</button>
                <button class="ep-tabbtn ${subTab === 'mySubmissions' ? 'active' : ''}" data-action="subtab-mysubmissions"><span class="ep-lbl-full">ההגשות שלי (${mySubmissions.length})</span><span class="ep-lbl-short">זמינות (${mySubmissions.length})</span>${this._tabHelp('משמרות שהגשתם וטרם אושרו או שובצו — ממתינות לאישור מנהל/ת או לשיבוץ אוטומטי.')}</button>
                ${showVacationsTab ? `<button class="ep-tabbtn ${subTab === 'myVacations' ? 'active' : ''}" data-action="subtab-myvacations"><span class="ep-lbl-full">החופשות שלי (${myVacations.length})</span><span class="ep-lbl-short">חופשות (${myVacations.length})</span>${this._tabHelp('ימי חופש מאושרים או ממתינים לאישור בחודש שמוצג בלוח השנה.')}</button>` : ''}
            </div>
            ${subTab === 'myVacations' ? '' : this._renderEditWindowBanner()}
            ${subTab === 'myVacations' ? '' : this._renderStatusGuide()}
            <div class="ep-board-list${this._rowMenuOpen ? ' menu-open' : ''}" style="margin-top:12px">
                ${subTab === 'myVacations' ? '' : decidedBanners}
                ${rows}
            </div>`;
    }

    /** Live 30-minute countdown for freshly-submitted (SUBMITTED) shifts still in their free-edit window. */
    _renderEditWindowBanner() {
        const now = Date.now();
        const editable = (this._data.submissions || [])
            .filter(s => s.status === 'SUBMITTED' && s.editableUntil && new Date(s.editableUntil).getTime() > now)
            .sort((a, b) => new Date(a.editableUntil) - new Date(b.editableUntil));
        if (!editable.length) return '';

        const soonest = new Date(editable[0].editableUntil).getTime();
        const clock = this._formatCountdown(soonest - now);
        const countNote = editable.length > 1 ? ` (${editable.length} הגשות חדשות)` : '';
        return `
            <div class="ep-edit-window-banner" id="epEditWindowBanner" data-until="${soonest}">
                ⏱️ ניתן לערוך או למחוק את ההגשה החדשה${countNote} — נותרו <b id="epEditWindowClock">${clock}</b> דקות לעריכה חופשית. לאחר מכן כל שינוי יצריך אישור מנהל/ת.
            </div>`;
    }

    _formatCountdown(remainMs) {
        const clamped = Math.max(0, remainMs);
        const mm = Math.floor(clamped / 60000);
        const ss = Math.floor((clamped % 60000) / 1000);
        return `${pad2(mm)}:${pad2(ss)}`;
    }

    /** 1s ticker that updates the countdown text in place; re-renders once the window actually expires. */
    _setupEditWindowTimer() {
        clearInterval(this._editWindowTimer);
        if (!this.querySelector('#epEditWindowBanner')) return;
        this._editWindowTimer = setInterval(() => {
            const banner = this.querySelector('#epEditWindowBanner');
            if (!banner) { clearInterval(this._editWindowTimer); return; }
            const until = Number(banner.dataset.until);
            const remainMs = until - Date.now();
            if (remainMs <= 0) {
                clearInterval(this._editWindowTimer);
                this.render(); // recompute banner + row actions now that the window closed
                return;
            }
            const clockEl = this.querySelector('#epEditWindowClock');
            if (clockEl) clockEl.textContent = this._formatCountdown(remainMs);
        }, 1000);
    }

    /** Popup shown right after submitAvailability when one or more shifts instantly auto-approved. */
    _renderAutoApprovedPopup() {
        const list = this._autoApprovedPopup || [];
        const items = list.map(a => `
            <div class="ep-aa-item">
                <span>${formatDateHe(a.date)} · ${escapeHtml(a.workshopName)}</span>
                <span class="ep-lock-badge">🔒 אושר אוטומטית</span>
            </div>`).join('');
        return `<div class="epa-modal-backdrop">
            <div class="epa-modal" role="dialog" aria-modal="true" aria-label="שיבוץ אוטומטי">
                <div class="epa-modal-head"><h2>🎉 שיבוץ אוטומטי!</h2><button class="epa-modal-close" data-action="dismiss-auto-approved" aria-label="סגירה">×</button></div>
                <div class="ep-empty" style="text-align:right;margin-bottom:8px">המשמרות הבאות תואמות באופן מיידי הזמנת לקוח פעילה ואושרו אוטומטית:</div>
                ${items}
                <div class="ep-aa-note">⚠️ משמרות אלו משובצות ונעולות — לא ניתן לערוך או למחוק אותן ישירות (גם בתוך 30 הדקות), ויש לשלוח בקשת שינוי/מחיקה לאישור מנהל/ת.</div>
                <div class="epa-inline">
                    <button class="epa-btn primary" data-action="dismiss-auto-approved">הבנתי</button>
                </div>
            </div>
        </div>`;
    }

    /** Groups skill-matched open calls by date only — the popup no longer exposes exact session times. */
    _groupOpenCallsForUrgentPopup() {
        const calls = this._skillMatchedOpenCalls();
        const byDate = new Map();
        for (const c of calls) {
            if (!byDate.has(c.date)) byDate.set(c.date, []);
            byDate.get(c.date).push(c.id);
        }
        return [...byDate.entries()]
            .map(([date, callIds]) => ({ date, callIds }))
            .sort((a, b) => a.date.localeCompare(b.date));
    }

    /** True once a day's entry has a usable start/end time for the claim request. */
    _urgentEntryReady(entry) {
        if (!entry || !entry.slotId) return false;
        if (entry.slotId === 'custom') {
            return isValidTimeStr(entry.startTime) && isValidTimeStr(entry.endTime) && normalizeTimeStr(entry.startTime) < normalizeTimeStr(entry.endTime);
        }
        return true;
    }

    _renderUrgentTimeField(dateKey, role, value) {
        const val = escapeHtml(normalizeTimeStr(value) || value || '');
        const label = role === 'start' ? 'מ-' : 'עד-';
        return `<span class="ep-time-field">
            <span class="ep-time-label">${label}</span>
            <span class="ep-time-wrap">
                <input type="text" inputmode="numeric" maxlength="5" class="ep-urgent-time-input" data-role="${role}" data-date="${dateKey}" value="${val}" placeholder="HH:MM">
                <input type="time" class="ep-urgent-time-native" data-role="${role}" data-date="${dateKey}" value="${val}" tabindex="-1" aria-hidden="true">
                <button type="button" class="ep-time-clock" data-action="open-urgent-time-picker" data-role="${role}" data-date="${dateKey}" title="בחירת שעה">🕐</button>
            </span>
        </span>`;
    }

    /** Selection popup for urgent open calls — grouped by day only; the employee picks the hours they can work via a dropdown (or custom times). */
    _renderUrgentPopup() {
        const dayGroups = this._groupOpenCallsForUrgentPopup();
        const defaults = this._defaultShiftTimes();
        const body = dayGroups.map(({ date }) => {
            const entry = this._urgentSelected.get(date);
            const checked = !!entry;
            const slotOptions = slotsForDate(date).map(slot => `
                <option value="${slot.id}" ${entry?.slotId === slot.id ? 'selected' : ''}>${escapeHtml(slot.label)} (${slot.startTime}–${slot.endTime})</option>`).join('');
            const hoursHtml = checked ? `
                <div class="ep-urgent-hours">
                    <select class="ep-urgent-slot-select" data-action="urgent-slot-select" data-date="${date}">
                        <option value="">בחר/י שעות</option>
                        ${slotOptions}
                        <option value="custom" ${entry.slotId === 'custom' ? 'selected' : ''}>שעות משלי</option>
                    </select>
                    ${entry.slotId === 'custom' ? `
                        <span class="ep-urgent-custom-times">
                            ${this._renderUrgentTimeField(date, 'start', entry.startTime || defaults.start)}
                            ${this._renderUrgentTimeField(date, 'end', entry.endTime || defaults.end)}
                        </span>` : ''}
                </div>` : '';
            return `<div class="ep-urgent-day-group">
                <label class="ep-urgent-row">
                    <input type="checkbox" data-action="urgent-day-toggle" data-date="${date}" ${checked ? 'checked' : ''}>
                    <span class="ep-urgent-row-date">${escapeHtml(formatDateHe(date))}</span>
                </label>
                ${hoursHtml}
            </div>`;
        }).join('');
        const hasSelection = [...this._urgentSelected.values()].some(e => this._urgentEntryReady(e));
        return `<div class="epa-modal-backdrop">
            <div class="epa-modal" role="dialog" aria-modal="true" aria-label="משמרות דחופות פתוחות">
                <div class="epa-modal-head"><h2>📣 משמרות דחופות פתוחות</h2><button class="epa-modal-close" data-action="urgent-close" aria-label="סגירה">×</button></div>
                <div class="ep-empty" style="text-align:right;margin-bottom:6px">סמנו את הימים שבהם תוכלו לעבוד ובחרו שעות — כל הקודם/ת זוכה. הרשימה כבר מסוננת לפי ההכשרות שלכם.</div>
                <div class="ep-urgent-list">${body || '<div class="ep-empty">אין כרגע משמרות דחופות פתוחות.</div>'}</div>
                <div class="epa-inline">
                    <button type="button" class="epa-btn primary ep-urgent-submit" data-action="urgent-submit" ${hasSelection ? '' : 'disabled'}>✅ שיבוץ המשמרות שנבחרו</button>
                    <button type="button" class="epa-btn" data-action="urgent-close">ביטול</button>
                </div>
            </div>
        </div>`;
    }

    /** Post-submission summary: which urgent shifts were assigned vs. lost to another employee. */
    _renderUrgentSummary() {
        const results = this._urgentSummary || [];
        const success = results.filter(r => r.ok);
        const failed = results.filter(r => !r.ok);
        const rows = results.map(r => `
            <div class="ep-aa-item">
                <span>${formatDateHe(r.dateKey)} · בקשת שיבוץ</span>
                <span class="${r.ok ? 'ep-lock-badge' : 'ep-status REJECTED'}">${r.ok ? '✔ שובץ בהצלחה' : `✕ ${escapeHtml(r.error || 'לא הצליח')}`}</span>
            </div>`).join('');
        const summaryLine = failed.length
            ? `${success.length} מתוך ${results.length} משמרות שובצו לך בהצלחה. ${failed.length} לא שובצו — כפי הנראה עובד/ת אחר/ת הקדימ/ה אתכם.`
            : `כל ${success.length} המשמרות שנבחרו שובצו לך בהצלחה! 🎉`;
        return `<div class="epa-modal-backdrop">
            <div class="epa-modal" role="dialog" aria-modal="true" aria-label="סיכום שיבוץ משמרות דחופות">
                <div class="epa-modal-head"><h2>📋 סיכום שיבוץ</h2><button class="epa-modal-close" data-action="urgent-summary-close" aria-label="סגירה">×</button></div>
                <div class="ep-empty" style="text-align:right;margin-bottom:8px">${escapeHtml(summaryLine)}</div>
                ${rows}
                <div class="epa-inline">
                    <button class="epa-btn primary" data-action="urgent-summary-close">הבנתי</button>
                </div>
            </div>
        </div>`;
    }

    /** One shift row: free edit/delete (SUBMITTED, within 30-min window) or request-change/delete otherwise. */
    _renderShiftRow(s, pendingReq, pendingSwap, clickable = false) {
        const tKey = todayKey();
        const withinEditWindow = s.status === 'SUBMITTED' && s.editableUntil && new Date(s.editableUntil).getTime() > Date.now();
        let actions = '';
        let pendingChip = '';
        if (pendingReq) {
            pendingChip = `<span class="ep-status PENDING">🕐 בקשת ${pendingReq.type === 'DELETE' ? 'מחיקה' : 'שינוי'} בטיפול</span>`;
        } else if (pendingSwap) {
            pendingChip = `<span class="ep-swap-pending">🔄 החלפה עם ${escapeHtml(pendingSwap.targetEmployeeName || 'עובד/ת')} בטיפול</span>`;
        } else if (s.status === 'SUBMITTED' && withinEditWindow && s.date > tKey) {
            actions = `
                    <button class="ep-withdraw" data-action="shift-edit" data-id="${escapeHtml(s.id)}">ערוך</button>
                    <button class="ep-withdraw" data-action="shift-delete" data-id="${escapeHtml(s.id)}">מחיקה</button>`;
        } else if (s.status === 'SUBMITTED') {
            actions = `
                    <button class="ep-withdraw" data-action="shift-request-edit" data-id="${escapeHtml(s.id)}">בקשת שינוי</button>
                    <button class="ep-withdraw" data-action="shift-request-delete" data-id="${escapeHtml(s.id)}">בקשת מחיקה</button>`;
        } else if ((s.status === 'SCHEDULED' || s.status === 'STANDBY') && s.date > tKey) {
            actions = `
                    <button class="ep-withdraw" data-action="shift-request-edit" data-id="${escapeHtml(s.id)}">בקשת שינוי</button>
                    <button class="ep-withdraw" data-action="shift-request-delete" data-id="${escapeHtml(s.id)}">בקשת מחיקה</button>
                    <button class="ep-swap-btn" data-action="shift-swap-open" data-id="${escapeHtml(s.id)}">בקשת החלפה</button>`;
        }
        const workTypeLabel = (s.status === 'SCHEDULED' || s.status === 'STANDBY')
            ? (s.workTypeLabel || 'סדנה')
            : null;
        const workTypeChip = workTypeLabel
            ? `<span class="ep-worktype ep-tip-trigger" data-tip="סוג העבודה שהוגדר לך">${escapeHtml(workTypeLabel)}</span>`
            : '';
        const studioChips = (s.status === 'SCHEDULED' || s.status === 'STANDBY')
            ? this._studioJobsOn(s.date).map(j => `<span class="ep-worktype">${j.jobType === 'WOOL' ? '🧶' : '🧹'} ${escapeHtml(j.jobLabel)} ${escapeHtml(j.startTime)}–${escapeHtml(j.endTime)}</span>`).join('')
            : '';
        const lockBadge = s.autoApproved && (s.status === 'SCHEDULED' || s.status === 'STANDBY')
            ? `<span class="ep-lock-badge ep-tip-trigger" data-tip="אושר אוטומטית מול הזמנת לקוח — נעול לשינוי ישיר">🔒 אושר אוטומטית</span>`
            : '';
        const autoApprovedClass = s.autoApproved && (s.status === 'SCHEDULED' || s.status === 'STANDBY') ? 'auto-approved' : '';
        const metaDesktop = this._submissionMetaDesktop(s);
        const metaIcon = this._submissionMetaIcon(s);
        const clickAttrs = clickable
            ? `class="ep-board-item clickable ${autoApprovedClass}" data-action="view-day-workshops" data-date="${escapeHtml(s.date)}" title="לחצו לצפייה בסדנאות ביום זה"`
            : `class="ep-board-item ${autoApprovedClass}"`;
        const actionsMenu = actions
            ? `<span class="ep-row-menu${this._rowMenuOpen === s.id ? ' open' : ''}">
                    <button type="button" class="ep-row-menu-btn" data-action="toggle-row-menu" data-id="${escapeHtml(s.id)}" aria-label="אפשרויות" aria-expanded="${this._rowMenuOpen === s.id}">⋮</button>
                    ${this._rowMenuOpen === s.id ? `<span class="ep-row-menu-pop">${actions}</span>` : ''}
                </span>`
            : '';
        return `
            <div ${clickAttrs}>
                ${clickable ? '<span class="ep-shift-chevron" aria-hidden="true">◂</span>' : ''}
                <div class="ep-b-text">
                    <span class="ep-b-date">${formatDateHe(s.date)}</span>
                    <span class="ep-b-sep">·</span>
                    <span class="ep-b-time">${escapeHtml(s.startTime)}–${escapeHtml(s.endTime)}${s.hours ? ` · ${s.hours} ש׳` : ''}</span>
                    ${metaDesktop}
                </div>
                <div class="ep-b-chips">
                    ${metaIcon}
                    ${s.studioOnly ? '' : workTypeChip}
                    ${studioChips}
                    ${lockBadge}
                    <span class="ep-status ${escapeHtml(s.status)} ep-tip-trigger" data-tip="${escapeHtml(STATUS_HINTS[s.status] || '')}">${STATUS_LABELS[s.status] || s.status}</span>
                    ${pendingChip}
                    ${actionsMenu}
                </div>
            </div>`;
    }

    /** Modal for free edit (SUBMITTED) or filing a change/deletion request (SCHEDULED/STANDBY). */
    _renderShiftModal() {
        const modal = this._shiftModal;
        if (!modal) return '';
        const s = (this._data.submissions || []).find(x => x.id === modal.submissionId);
        if (!s) return '';

        let title, body;
        const bounds = this._getShortDayBounds(s.date);
        const minAttr = bounds ? ` min="${bounds.shortStart}"` : '';
        const maxAttr = bounds ? ` max="${bounds.shortEnd}"` : '';
        const shortNote = bounds
            ? `<div class="ep-short-hint" style="margin-bottom:8px">יום מקוצר — ניתן לבחור רק בין ${escapeHtml(bounds.shortStart)} ל-${escapeHtml(bounds.shortEnd)}</div>`
            : '';
        const timeInputs = `
            ${shortNote}
            <div class="epa-form">
                <div><label>התחלה</label><input id="epShiftStart" type="time" value="${escapeHtml(s.startTime)}"${minAttr}${maxAttr}></div>
                <div><label>סיום</label><input id="epShiftEnd" type="time" value="${escapeHtml(s.endTime)}"${minAttr}${maxAttr}></div>
            </div>`;

        if (modal.type === 'confirmDelete') {
            title = 'מחיקת הגשה';
            body = `
                <div style="font-size:14px;margin-bottom:14px">
                    האם את/ה בטוח/ה שברצונך למחוק את ההגשה לתאריך
                    <b>${formatDateHe(s.date)}</b> (${escapeHtml(s.startTime)}–${escapeHtml(s.endTime)})?
                </div>
                <div class="epa-inline">
                    <button class="epa-btn danger" data-action="shift-modal-confirm-delete" data-id="${escapeHtml(s.id)}">כן, למחוק</button>
                    <button class="epa-btn" data-action="shift-modal-cancel">ביטול</button>
                </div>`;
        } else if (modal.type === 'edit') {
            title = 'עריכת משמרת';
            body = `${timeInputs}
                <div class="epa-inline">
                    <button class="epa-btn primary" data-action="shift-modal-save-edit" data-id="${escapeHtml(s.id)}">שמירה</button>
                    <button class="epa-btn" data-action="shift-modal-cancel">ביטול</button>
                </div>`;
        } else if (modal.type === 'requestEdit') {
            title = 'בקשת שינוי שעות משמרת';
            body = `
                <div class="ep-empty" style="text-align:right;margin-bottom:8px">המשמרת הזו כבר משובצת/בהמתנה — הבקשה תישלח למנהל/ת לאישור.</div>
                ${timeInputs}
                <div class="epa-field" style="margin-top:8px"><label>הערה למנהל/ת (לא חובה)</label><input id="epShiftNotes" value=""></div>
                <div class="epa-inline">
                    <button class="epa-btn primary" data-action="shift-modal-save-request-edit" data-id="${escapeHtml(s.id)}">שליחת בקשה</button>
                    <button class="epa-btn" data-action="shift-modal-cancel">ביטול</button>
                </div>`;
        } else if (modal.type === 'requestDelete') {
            title = 'בקשת מחיקת משמרת';
            body = `
                <div class="ep-empty" style="text-align:right;margin-bottom:8px">המשמרת הזו כבר משובצת/בהמתנה — הבקשה תישלח למנהל/ת לאישור.</div>
                <div class="epa-field"><label>הערה למנהל/ת (לא חובה)</label><input id="epShiftNotes" value=""></div>
                <div class="epa-inline">
                    <button class="epa-btn danger" data-action="shift-modal-save-request-delete" data-id="${escapeHtml(s.id)}">שליחת בקשת מחיקה</button>
                    <button class="epa-btn" data-action="shift-modal-cancel">ביטול</button>
                </div>`;
        } else {
            title = 'בקשת החלפת משמרת';
            const candidates = this._swapCandidates;
            if (candidates === null) {
                body = `<div class="ep-loading"><div class="ep-spinner"></div>טוען עובדים עם הכשרה מתאימה…</div>`;
            } else if (!candidates.length) {
                body = `
                    <div class="ep-empty">לא נמצאו עובדים עם הכשרה מתאימה למשמרת זו.</div>
                    <div class="epa-inline"><button class="epa-btn" data-action="shift-modal-cancel">סגירה</button></div>`;
            } else {
                const options = candidates.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('');
                body = `
                    <div class="ep-empty" style="text-align:right;margin-bottom:8px">בחרו עובד/ת בעל/ת הכשרה מתאימה — תישלח אליו/ה הודעת וואטסאפ עם קישור לאישור/דחייה. לאחר אישורו/ה תישלח הבקשה לאישור מנהל/ת.</div>
                    <div class="epa-field"><label>עובד/ת להחלפה</label><select id="epSwapTarget">${options}</select></div>
                    <div class="epa-inline">
                        <button class="epa-btn primary" data-action="shift-modal-confirm-swap" data-id="${escapeHtml(s.id)}">שליחת בקשת החלפה</button>
                        <button class="epa-btn" data-action="shift-modal-cancel">ביטול</button>
                    </div>`;
            }
        }

        return `<div class="epa-modal-backdrop">
            <div class="epa-modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
                <div class="epa-modal-head"><h2>${escapeHtml(title)}</h2><button class="epa-modal-close" data-action="shift-modal-cancel" aria-label="סגירה">×</button></div>
                ${body}
            </div>
        </div>`;
    }

    /** Sketch thumbnails for one order — capped inline, with an overflow tile opening the full grid. */
    _renderSketchGallery(order, maxInline = 5) {
        const sketches = order.sketches || [];
        if (!sketches.length) return '';
        const visible = sketches.slice(0, maxInline);
        const overflow = sketches.length - visible.length;
        const thumbs = visible.map(s => `
            <button type="button" class="ep-sketch-thumb-btn" data-action="open-sketch-lightbox" data-img="${escapeHtml(s.full || s.thumb)}" title="הגדלת סקיצה">
                <img src="${escapeHtml(s.thumb)}" alt="סקיצה" loading="lazy">
            </button>`).join('');
        const moreBtn = overflow > 0
            ? `<button type="button" class="ep-sketch-more-btn" data-action="open-sketch-gallery" data-order-id="${escapeHtml(order.orderId || '')}" title="הצגת כל הסקיצות">+${overflow}</button>`
            : '';
        return `<div class="ep-ws-detail-row"><b>סקיצות</b><div class="ep-sketch-gallery">${thumbs}${moreBtn}</div></div>`;
    }

    _renderWorkshopOrderBlock(order) {
        const name = order.organizerName || '—';
        const phone = (order.organizerPhone || '').trim();
        const phoneHtml = phone
            ? `<a class="ep-ws-phone-link" href="tel:${escapeHtml(phone)}">📱 ${escapeHtml(phone)}</a>`
            : '<span>—</span>';
        const breakdown = formatParticipantBreakdown(order.adults || 0, order.children || 0);
        const notesRow = order.customerNotes
            ? `<div class="ep-ws-detail-row"><b>הערות לקוח</b><span>${escapeHtml(order.customerNotes)}</span></div>`
            : '';
        const staffNotesRow = order.staffNotes
            ? `<div class="ep-ws-detail-row"><b>הערות לצוות</b><span style="white-space:pre-wrap">${escapeHtml(order.staffNotes)}</span></div>`
            : '';
        const dutiesRow = order.duties?.length
            ? `<div class="ep-ws-detail-row"><b>מי עושה מה</b><span>${order.duties.map(d => escapeHtml(`${d.emoji} ${d.title}: ${d.names.join(', ') || 'לא שובץ'}`)).join('<br>')}</span></div>`
            : '';
        return `<div class="ep-ws-order-block">
            <div class="ep-ws-detail-row ep-ws-customer-line"><b>לקוח/ה</b><span>${escapeHtml(name)} <span aria-hidden="true">|</span> ${phoneHtml}</span></div>
            <div class="ep-ws-detail-row"><b>כמות משתתפים</b><span>${order.quantity || 0} ${escapeHtml(breakdown)}</span></div>
            ${this._renderSketchGallery(order)}
            ${dutiesRow}
            ${notesRow}
            ${staffNotesRow}
        </div>`;
    }

    _renderLightbox() {
        if (!this._lightboxImage) return '';
        return `<div class="ep-lightbox-backdrop" data-action="close-lightbox">
            <button type="button" class="ep-lightbox-close" data-action="close-lightbox" aria-label="סגירה">×</button>
            <img class="ep-lightbox-img" src="${escapeHtml(this._lightboxImage)}" alt="סקיצה מוגדלת">
        </div>`;
    }

    _renderSketchGalleryModal() {
        const orderId = this._sketchGalleryOrderId;
        if (!orderId) return '';
        const order = (this._data.scheduledWorkshops || []).find(w => w.orderId === orderId);
        const sketches = order?.sketches || [];
        const tiles = sketches.map(s => `
            <button type="button" data-action="open-sketch-lightbox" data-img="${escapeHtml(s.full || s.thumb)}" title="הגדלת סקיצה">
                <img src="${escapeHtml(s.thumb)}" alt="סקיצה" loading="lazy">
            </button>`).join('');
        return `<div class="epa-modal-backdrop">
            <div class="epa-modal" role="dialog" aria-modal="true" aria-label="כל הסקיצות">
                <div class="epa-modal-head"><h2>כל הסקיצות (${sketches.length})</h2><button class="epa-modal-close" data-action="close-sketch-gallery" aria-label="סגירה">×</button></div>
                <div class="ep-sketch-gallery-grid">${tiles}</div>
            </div>
        </div>`;
    }

    _renderWorkshopCards(workshops, dateKey) {
        if (!workshops.length) {
            return `<div class="ep-empty">אין סדנאות עם הזמנות פעילות ביום זה</div>`;
        }
        const groups = groupWorkshopsBySession(workshops);
        return groups.map((group, idx) => {
            const accKey = `${dateKey}|${idx}`;
            const open = this._wsAccordionOpen.has(accKey);
            const totalQty = group.orders.reduce((sum, o) => sum + (o.quantity || 0), 0);
            const totalChildren = group.orders.reduce((sum, o) => sum + (o.children || 0), 0);
            const body = group.orders.map(o => this._renderWorkshopOrderBlock(o)).join('');
            const timeRange = formatTimeRangeHe(group.workshopStart, group.workshopEnd);
            const meta = `${timeRange} · ${totalQty} משתתפים${totalChildren ? ` · ${totalChildren} ילדים` : ''}`;
            return `<div class="ep-ws-acc ${open ? 'open' : ''}">
                <button type="button" class="ep-ws-acc-head" data-action="toggle-ws-accordion" data-acc-key="${escapeHtml(accKey)}">
                    <span>${workshopSourceEmoji(group.orders[0]?.source)}${escapeHtml(workshopLabel(group.workshopType))} ${escapeHtml(group.orders[0]?.emoji || '')}</span>
                    <span style="display:flex;align-items:center;gap:8px">
                        <span class="ep-ws-acc-meta">${escapeHtml(meta)}</span>
                        <span class="ep-ws-acc-chevron" aria-hidden="true">▼</span>
                    </span>
                </button>
                <div class="ep-ws-acc-body">${body}</div>
            </div>`;
        }).join('');
    }

    _renderUserProfile() {
        const u = this._data.user || {};
        const rules = this._data.rules || {};
        const quotaVal = u.minShiftsPerWeek != null
            ? String(u.minShiftsPerWeek)
            : `ברירת מחדל (${rules.defaultMinShiftsPerWeek ?? rules.requiredShiftsPerWeek ?? '—'})`;
        const minHoursVal = u.minShiftHours != null
            ? `${u.minShiftHours} שעות`
            : `ברירת מחדל (${rules.defaultMinShiftHours ?? rules.minShiftHours ?? '—'} שעות)`;
        const certs = (u.certifications || []).length
            ? u.certifications.map(c => escapeHtml(workshopLabel(c))).join(' · ')
            : '—';
        const joined = u.joinedAt ? formatDateHe(u.joinedAt.slice(0, 10)) : '—';
        const rows = [
            ['שם מלא', escapeHtml(u.name || '—')],
            ['טלפון', escapeHtml(u.phone || '—')],
            ['מייל', escapeHtml(u.email || '—')],
            ['הכשרות', certs],
            ['תאריך הצטרפות', escapeHtml(joined)],
            ['מכסת משמרות שבועית', escapeHtml(quotaVal)],
            ['אורך משמרת מינימלי (בשעות)', escapeHtml(minHoursVal)],
            ['תפקיד', escapeHtml(u.roleLabel || '—')],
        ];
        return `
            <h2>פרטי משתמש${this._sectionHelp('הפרטים האישיים וההגדרות השבועיות שלכם במערכת.')}</h2>
            <div class="ep-profile-grid">
                ${rows.map(([label, value]) => `
                    <div class="ep-profile-row">
                        <span class="ep-profile-label">${label}</span>
                        <span class="ep-profile-value">${value}</span>
                    </div>`).join('')}
            </div>`;
    }

    _studioJobsOn(dateKey) {
        return (this._data.studioJobs || [])
            .filter(j => j.dateKey === dateKey)
            .sort((a, b) => String(a.startTime).localeCompare(String(b.startTime)));
    }

    _renderStudioJobCards(jobs) {
        return jobs.map(j => `<div class="ep-board-item">
            <div class="ep-b-text">
                <span class="ep-b-date">${j.jobType === 'WOOL' ? '🧶' : '🧹'} ${escapeHtml(j.jobLabel)}</span>
                <span class="ep-b-sep">·</span>
                <span class="ep-b-time">${escapeHtml(j.timingLabel)}${j.workshopName ? ` (${escapeHtml(workshopLabel(j.workshopName))})` : ''} · ${escapeHtml(j.startTime)}–${escapeHtml(j.endTime)}</span>
            </div>
        </div>`).join('');
    }

    _renderDayWorkshopsModal() {
        const dateKey = this._selectedShiftDate;
        const workshops = (this._data.scheduledWorkshops || []).filter(w => w.date === dateKey);
        const studioJobs = this._studioJobsOn(dateKey);
        return `<div class="epa-modal-backdrop">
            <div class="epa-modal" role="dialog" aria-modal="true" aria-label="סדנאות ביום">
                <div class="epa-modal-head">
                    <h2>סדנאות ביום ${escapeHtml(formatDateHe(dateKey))}</h2>
                    <button class="epa-modal-close" data-action="dismiss-day-workshops" aria-label="סגירה">×</button>
                </div>
                ${this._renderStudioJobCards(studioJobs)}
                ${workshops.length || !studioJobs.length ? this._renderWorkshopCards(workshops, dateKey) : ''}
                <div class="epa-inline" style="margin-top:12px">
                    <button class="epa-btn" data-action="dismiss-day-workshops">סגירה</button>
                </div>
            </div>
        </div>`;
    }

    // -----------------------------------------------------------------
    // Interaction
    // -----------------------------------------------------------------

    _onClick(e) {
        const target = e.target.closest('[data-action]');
        if ((this._boardMsOpen || this._dayMsOpen) && !e.target.closest('.epa-ms')) {
            this._boardMsOpen = null;
            this._dayMsOpen = null;
            if (!target) { this.render(); return; }
        }
        if (this._dayRowMenuOpen && !e.target.closest('.epa-row-menu-wrap')) {
            this._dayRowMenuOpen = null;
            if (!target) { this.render(); return; }
        }
        if (this._slotMenuOpen && !e.target.closest('.ep-slot-ms')) {
            this._slotMenuOpen = null;
            if (!target) { this.render(); return; }
        }
        if (calendarOutsideClick(this, e, target)) return;
        if (!target) return;
        const action = target.dataset.action;
        if (action === 'toggle-chrome') {
            this._chromeMinimized = !this._chromeMinimized;
            this.render();
            return;
        }
        const months = (this._data?.months || []).map(m => m.monthKey);
        const idx = months.indexOf(this._viewMonth);
        const rules = this._data?.rules || {};

        if (action.startsWith('cal-') && handleCalendarClick(this, action, target)) return;
        if (action.startsWith('admin-')) {
            if (handleAdminClick(this, action, target)) return;
        }

        if (action.startsWith('reschedule-')) {
            if (handleRescheduleClick(this, action, target)) return;
        }

        switch (action) {
            case 'prompt-login':
                this._dispatch('promptLogin');
                return;
            case 'tab-portal':
                // console.log('[employee-portal] tab → portal');
                this._tab = 'portal';
                this.render();
                return;
            case 'tab-admin':
                // console.log('[employee-portal] tab → admin');
                this._tab = 'admin';
                if (!this._adminData) this._requestAdminData();
                else this.render();
                return;
            case 'tab-hours':
                // console.log('[employee-portal] tab → hours');
                this._tab = 'hours';
                if (!this._hoursData) this._requestHoursData();
                else this.render();
                return;
            case 'tab-vacations':
                this._tab = 'vacations';
                this.render();
                return;
            case 'subtab-myshifts':
            case 'subtab-mysubmissions':
            case 'subtab-myvacations':
                this._shiftSubTab = action === 'subtab-mysubmissions' ? 'mySubmissions'
                    : action === 'subtab-myvacations' ? 'myVacations' : 'myShifts';
                this.render();
                return;
            case 'view-day-workshops':
                this._wsAccordionOpen = new Set();
                this._selectedShiftDate = target.dataset.date || null;
                this.render();
                return;
            case 'dismiss-day-workshops':
                this._selectedShiftDate = null;
                this._wsAccordionOpen = new Set();
                this.render();
                return;
            case 'open-sketch-lightbox':
                this._lightboxImage = target.dataset.img || null;
                this.render();
                return;
            case 'close-lightbox':
                this._lightboxImage = null;
                this.render();
                return;
            case 'open-sketch-gallery':
                this._sketchGalleryOrderId = target.dataset.orderId || null;
                this.render();
                return;
            case 'close-sketch-gallery':
                this._sketchGalleryOrderId = null;
                this.render();
                return;
            case 'toggle-ws-accordion': {
                const key = target.dataset.accKey;
                if (!key) return;
                const acc = target.closest('.ep-ws-acc');
                if (this._wsAccordionOpen.has(key)) {
                    this._wsAccordionOpen.delete(key);
                    acc?.classList.remove('open');
                } else {
                    this._wsAccordionOpen.add(key);
                    acc?.classList.add('open');
                }
                return;
            }
            case 'msg-car-prev':
            case 'msg-car-next': {
                const scope = target.dataset.scope;
                const list = this._msgListFor(scope);
                if (list.length < 2) return;
                const delta = action === 'msg-car-next' ? 1 : -1;
                this._msgCarIdx[scope] = (this._msgCarIdx[scope] + delta + list.length) % list.length;
                this._updateMsgCar(scope);
                return;
            }
            case 'msg-car-dot': {
                const scope = target.dataset.scope;
                this._msgCarIdx[scope] = Number(target.dataset.idx) || 0;
                this._updateMsgCar(scope);
                return;
            }
            case 'shift-edit':
                this._shiftModal = { type: 'edit', submissionId: target.dataset.id };
                this.render();
                return;
            case 'shift-delete':
                this._shiftModal = { type: 'confirmDelete', submissionId: target.dataset.id };
                this.render();
                return;
            case 'shift-modal-confirm-delete':
                this._shiftModal = null;
                this._startBusy('מוחק את ההגשה…');
                this._dispatch('withdrawAvailability', { id: target.dataset.id });
                return;
            case 'shift-request-edit':
                this._shiftModal = { type: 'requestEdit', submissionId: target.dataset.id };
                this.render();
                return;
            case 'shift-request-delete':
                this._shiftModal = { type: 'requestDelete', submissionId: target.dataset.id };
                this.render();
                return;
            case 'shift-swap-open':
                this._shiftModal = { type: 'swap', submissionId: target.dataset.id };
                this._swapCandidates = null;
                this.render();
                this._dispatch('loadSwapCandidates', { submissionId: target.dataset.id });
                return;
            case 'shift-modal-confirm-swap': {
                const targetEmployeeId = this.querySelector('#epSwapTarget')?.value;
                if (!targetEmployeeId) return;
                this._shiftModal = null;
                this._swapCandidates = null;
                this._startBusy('שולח בקשת החלפה…');
                this._dispatch('createSwapRequest', { submissionId: target.dataset.id, targetEmployeeId });
                return;
            }
            case 'ack-swap':
                this._startBusy('מאשר קבלת המשמרת…');
                this._dispatch('acknowledgeShiftSwap', { swapId: target.dataset.id });
                return;
            case 'shift-modal-cancel':
                this._shiftModal = null;
                this.render();
                return;
            case 'shift-modal-save-edit': {
                const sub = (this._data.submissions || []).find(x => x.id === target.dataset.id);
                const startTime = normalizeTimeStr(this.querySelector('#epShiftStart')?.value);
                const endTime = normalizeTimeStr(this.querySelector('#epShiftEnd')?.value);
                const bounds = sub ? this._getShortDayBounds(sub.date) : null;
                if (bounds && !isShiftWithinShortDayBounds(startTime, endTime, bounds)) {
                    this._toast(`ביום מקוצר ניתן לבחור רק בין ${bounds.shortStart} ל-${bounds.shortEnd}.`, 'error');
                    return;
                }
                this._shiftModal = null;
                this._startBusy('שומר שינויים…');
                this._dispatch('updateSubmission', { id: target.dataset.id, patch: { startTime, endTime } });
                return;
            }
            case 'shift-modal-save-request-edit': {
                const sub = (this._data.submissions || []).find(x => x.id === target.dataset.id);
                const requestedStartTime = normalizeTimeStr(this.querySelector('#epShiftStart')?.value);
                const requestedEndTime = normalizeTimeStr(this.querySelector('#epShiftEnd')?.value);
                const bounds = sub ? this._getShortDayBounds(sub.date) : null;
                if (bounds && !isShiftWithinShortDayBounds(requestedStartTime, requestedEndTime, bounds)) {
                    this._toast(`ביום מקוצר ניתן לבחור רק בין ${bounds.shortStart} ל-${bounds.shortEnd}.`, 'error');
                    return;
                }
                const notes = this.querySelector('#epShiftNotes')?.value || '';
                this._shiftModal = null;
                this._startBusy('שולח בקשה למנהל/ת…');
                this._dispatch('requestShiftChange', {
                    submissionId: target.dataset.id,
                    payload: { type: 'EDIT', requestedStartTime, requestedEndTime, notes },
                });
                return;
            }
            case 'shift-modal-save-request-delete': {
                const notes = this.querySelector('#epShiftNotes')?.value || '';
                this._shiftModal = null;
                this._startBusy('שולח בקשה למנהל/ת…');
                this._dispatch('requestShiftChange', {
                    submissionId: target.dataset.id,
                    payload: { type: 'DELETE', notes },
                });
                return;
            }
            case 'ack-request':
                this._startBusy('מאשר קבלת ההודעה…');
                this._dispatch('acknowledgeShiftRequest', { requestId: target.dataset.id });
                return;
            case 'dismiss-quota':
                this._quotaPopup = null;
                this.render();
                return;
            case 'dismiss-auto-approved':
                this._autoApprovedPopup = null;
                this.render();
                return;
            case 'hours-month-prev':
            case 'hours-month-next': {
                const [hy, hm] = this._hoursMonth.split('-').map(Number);
                const delta = action === 'hours-month-next' ? 1 : -1;
                const t = hy * 12 + (hm - 1) + delta;
                this._hoursMonth = `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
                this._requestHoursData();
                return;
            }
            case 'hours-approve':
                this._startBusy('מאשר את השעות…');
                this._dispatch('approveMyMonth', { monthKey: target.dataset.month });
                return;
            case 'offer-accept':
                this._startBusy('מאשר את המשמרת…');
                this._dispatch('respondToOffer', { offerId: target.dataset.id, accept: true });
                return;
            case 'offer-decline':
                this._startBusy('מעדכן…');
                this._dispatch('respondToOffer', { offerId: target.dataset.id, accept: false });
                return;
            case 'call-claim':
                this._startBusy('תופס את המשמרת…');
                this._dispatch('claimOpenCall', { callId: target.dataset.id });
                return;
            case 'urgent-open':
                this._urgentSelected = new Map();
                this._urgentPopupOpen = true;
                this.render();
                return;
            case 'urgent-close':
                this._urgentPopupOpen = false;
                this._urgentSelected = new Map();
                this.render();
                return;
            case 'open-urgent-time-picker': {
                const dateKey = target.dataset.date;
                const role = target.dataset.role;
                const native = this.querySelector(`input.ep-urgent-time-native[data-date="${dateKey}"][data-role="${role}"]`);
                if (native && typeof native.showPicker === 'function') {
                    try { native.showPicker(); } catch (_) { /* blocked */ }
                }
                return;
            }
            case 'urgent-submit':
                this._submitUrgentCalls();
                return;
            case 'urgent-summary-close':
                this._urgentSummary = null;
                this.render();
                return;
            case 'open-msg-popup':
                this._msgPopup = target.dataset.scope || 'personal';
                this._markMsgsSeen(this._msgPopup);
                this.render();
                return;
            case 'close-msg-popup':
                if (target.classList.contains('epa-modal-backdrop') && e.target !== target) return;
                this._msgPopup = null;
                this.render();
                return;
            case 'toggle-user-menu':
                this._userMenuOpen = !this._userMenuOpen;
                this._rowMenuOpen = null;
                this.render();
                return;
            case 'toggle-row-menu': {
                const id = target.dataset.id;
                this._rowMenuOpen = this._rowMenuOpen === id ? null : id;
                this._userMenuOpen = false;
                this.render();
                return;
            }
            case 'close-menus':
                this._userMenuOpen = false;
                this._rowMenuOpen = null;
                this._slotMenuOpen = null;
                this.render();
                return;
        }

        // Any real action launched from inside a record-options dropdown closes it.
        if (this._rowMenuOpen && target.closest('.ep-row-menu-pop')) this._rowMenuOpen = null;

        switch (action) {
            case 'month-prev':
                if (idx > 0) { this._viewMonth = months[idx - 1]; this.render(); }
                break;
            case 'month-next':
                if (idx >= 0 && idx < months.length - 1) { this._viewMonth = months[idx + 1]; this.render(); }
                break;
            case 'toggle-cal-legend':
                this._calLegendOpen = !this._calLegendOpen;
                this.render();
                break;
            case 'toggle-status-guide':
                this._statusGuideOpen = !this._statusGuideOpen;
                this.render();
                break;
            case 'toggle-day': {
                const dateKey = target.dataset.date;
                if (this._vacationByDate()[dateKey]) return;
                if (this._selected.has(dateKey)) this._selected.delete(dateKey);
                else {
                    const holiday = (this._data.holidays || []).find(h => h.date === dateKey);
                    const useShort = holiday?.mode === 'SHORT' && holiday.shortStart && holiday.shortEnd;
                    const defaults = this._defaultShiftTimes();
                    this._selected.set(dateKey, {
                        startTime: useShort ? holiday.shortStart : defaults.start,
                        endTime: useShort ? holiday.shortEnd : defaults.end,
                        slots: useShort ? ['custom'] : [],
                        dayOff: false,
                    });
                }
                this.render();
                break;
            }
            case 'remove-day':
                this._selected.delete(target.dataset.date);
                this.render();
                break;
            case 'toggle-slot-menu': {
                const dateKey = target.dataset.date;
                this._slotMenuOpen = this._slotMenuOpen === dateKey ? null : dateKey;
                this.render();
                break;
            }
            case 'open-time-picker': {
                const dateKey = target.dataset.date;
                const role = target.dataset.role;
                const native = this.querySelector(`input.ep-time-native[data-date="${dateKey}"][data-role="${role}"]`);
                if (native && typeof native.showPicker === 'function') {
                    try { native.showPicker(); } catch (_) { /* blocked */ }
                }
                break;
            }
            case 'submit': {
                if (this._submitting || !this._selected.size) return;
                const dayOffDates = [];
                const shifts = [];
                for (const [date, t] of this._selected.entries()) {
                    if (t.dayOff) {
                        dayOffDates.push(date);
                        continue;
                    }
                    const ranges = expandEntryShifts(t, this._isShortDay(date));
                    if (!ranges.length) {
                        this._toast(`יש לבחור משמרת עבור ${formatDateHe(date)}.`, 'error');
                        return;
                    }
                    for (const range of ranges) {
                        if (!range.startTime || !range.endTime) {
                            this._toast(`יש להזין שעת התחלה וסיום עבור ${formatDateHe(date)}.`, 'error');
                            return;
                        }
                        const startTime = normalizeTimeStr(range.startTime);
                        const endTime = normalizeTimeStr(range.endTime);
                        if (!isValidTimeStr(startTime) || !isValidTimeStr(endTime)) {
                            this._toast(`שעות לא תקינות עבור ${formatDateHe(date)}.`, 'error');
                            return;
                        }
                        if (startTime < SHIFT_MIN_TIME || endTime > SHIFT_MAX_TIME) {
                            this._toast(`שעות המשמרת חייבות להיות בטווח שעות הפעילות (${SHIFT_MIN_TIME}–${SHIFT_MAX_TIME}).`, 'error');
                            return;
                        }
                        if (startTime >= endTime) {
                            this._toast(`שעת ההתחלה חייבת להיות לפני שעת הסיום (${formatDateHe(date)}).`, 'error');
                            return;
                        }
                        const bounds = getShortDayBounds(this._data.holidays, date);
                        if (!isShiftWithinShortDayBounds(startTime, endTime, bounds)) {
                            this._toast(`ביום מקוצר (${formatDateHe(date)}) ניתן להגיש רק בין ${bounds.shortStart} ל-${bounds.shortEnd}.`, 'error');
                            return;
                        }
                        shifts.push({ date, startTime, endTime });
                    }
                }
                this._submitting = true;
                this._busy = dayOffDates.length && shifts.length
                    ? 'שולח בקשות חופש והגשת זמינות…'
                    : dayOffDates.length
                        ? 'שולח בקשות חופש…'
                        : 'שולח את ההגשה ובודק זמינות מול המערכת…';
                this._dispatch('submitCalendarSelection', { dayOffDates, shifts });
                this.render();
                break;
            }
            case 'withdraw':
                this._dispatch('withdrawAvailability', { id: target.dataset.id });
                break;
        }
    }

    _onChange(e) {
        const input = e.target;
        if (input?.dataset?.action?.startsWith('cal-') && handleCalendarChange(this, input)) return;
        if (input?.dataset?.action?.startsWith('admin-') && handleAdminChange(this, input)) return;
        if (input?.dataset?.action?.startsWith('reschedule-') && handleRescheduleChange(this, input.dataset.action, input)) return;
        if (this._adminModal?.type === 'employee' && (input?.id?.startsWith('epaF_') || input?.classList?.contains('epa-skill') || input?.classList?.contains('epaPerm'))) {
            captureEmployeeFormDraft(this, this._adminData);
            return;
        }
        if (input?.dataset?.action === 'urgent-day-toggle') {
            const dateKey = input.dataset.date;
            if (input.checked) {
                this._urgentSelected.set(dateKey, { slotId: '', startTime: '', endTime: '' });
            } else {
                this._urgentSelected.delete(dateKey);
            }
            this.render();
            return;
        }
        if (input?.dataset?.action === 'urgent-slot-select') {
            const dateKey = input.dataset.date;
            const entry = this._urgentSelected.get(dateKey);
            if (!entry) return;
            const slotId = input.value;
            entry.slotId = slotId;
            if (slotId === 'custom') {
                const defaults = this._defaultShiftTimes();
                if (!entry.startTime) entry.startTime = defaults.start;
                if (!entry.endTime) entry.endTime = defaults.end;
            } else if (slotId) {
                const slot = slotsForDate(dateKey).find(s => s.id === slotId);
                if (slot) { entry.startTime = slot.startTime; entry.endTime = slot.endTime; }
            } else {
                entry.startTime = '';
                entry.endTime = '';
            }
            this.render();
            return;
        }
        if (input.classList?.contains('ep-urgent-time-native')) {
            const dateKey = input.dataset.date;
            const entry = this._urgentSelected.get(dateKey);
            if (!entry) return;
            const role = input.dataset.role;
            const value = normalizeTimeStr(input.value);
            if (role === 'start') entry.startTime = value;
            if (role === 'end') entry.endTime = value;
            this.render();
            return;
        }
        if (input.classList?.contains('ep-urgent-time-input')) {
            const dateKey = input.dataset.date;
            const entry = this._urgentSelected.get(dateKey);
            if (!entry) return;
            const role = input.dataset.role;
            let value = normalizeTimeStr(input.value);
            input.value = value;
            if (role === 'start') entry.startTime = value;
            if (role === 'end') entry.endTime = value;
            const native = this.querySelector(`input.ep-urgent-time-native[data-date="${dateKey}"][data-role="${role}"]`);
            if (native && value) native.value = value;
            this.render();
            return;
        }
        if (input?.dataset?.action === 'toggle-day-off') {
            const dateKey = input.dataset.date;
            const entry = this._selected.get(dateKey);
            if (!entry) return;
            entry.dayOff = input.checked;
            this.render();
            return;
        }
        if (input.id === 'epaStaffSearch') {
            this._staffSearch = input.value;
            this.render();
            return;
        }
        if (input.id === 'epaTrackerMonth') {
            this._adminMonth = input.value;
            this._adminSelectedDay = null;
            this._requestAdminData();
            return;
        }
        if (input.id === 'epaM_scope') {
            const wrap = this.querySelector('#epaM_empWrap');
            if (wrap) wrap.style.display = input.value === 'EMPLOYEE' ? '' : 'none';
            return;
        }
        if (input?.dataset?.action === 'toggle-slot-option') {
            const dateKey = input.dataset.date;
            const slotId = input.dataset.slot;
            const entry = this._selected.get(dateKey);
            if (!entry) return;
            const defaults = this._defaultShiftTimes();
            const bounds = this._getShortDayBounds(dateKey);
            if (!Array.isArray(entry.slots)) entry.slots = [];
            const allowedSlotIds = slotsForDate(dateKey).map(s => s.id);
            if (slotId === 'custom') {
                if (input.checked) {
                    entry.slots = ['custom'];
                    entry.startTime = bounds ? bounds.shortStart : defaults.start;
                    entry.endTime = bounds ? bounds.shortEnd : defaults.end;
                } else {
                    entry.slots = entry.slots.filter(s => s !== 'custom');
                }
            } else if (input.checked) {
                if (!allowedSlotIds.includes(slotId)) { input.checked = false; return; }
                entry.slots = entry.slots.filter(s => s !== 'custom');
                if (!entry.slots.includes(slotId)) entry.slots.push(slotId);
            } else {
                entry.slots = entry.slots.filter(s => s !== slotId);
            }
            this.render();
            return;
        }
        if (input.classList?.contains('ep-time-native')) {
            const dateKey = input.dataset.date;
            const entry = this._selected.get(dateKey);
            if (!entry) return;
            const bounds = this._getShortDayBounds(dateKey);
            const role = input.dataset.role;
            let value = clampToShortDayTime(input.value, role, bounds, role === 'start' ? entry.endTime : entry.startTime);
            value = normalizeTimeStr(value);
            if (role === 'start') entry.startTime = value;
            if (role === 'end') entry.endTime = value;
            this.render();
            return;
        }
        if (input.classList?.contains('ep-time-input')) {
            const dateKey = input.dataset.date;
            const entry = this._selected.get(dateKey);
            if (!entry) return;
            const bounds = this._getShortDayBounds(dateKey);
            const role = input.dataset.role;
            let value = normalizeTimeStr(input.value);
            if (isValidTimeStr(value)) {
                value = clampToShortDayTime(value, role, bounds, role === 'start' ? entry.endTime : entry.startTime);
            }
            input.value = value;
            if (role === 'start') entry.startTime = value;
            if (role === 'end') entry.endTime = value;
            const native = this.querySelector(`input.ep-time-native[data-date="${dateKey}"][data-role="${role}"]`);
            if (native && value) native.value = value;
            this.render();
            return;
        }
    }

    _submitUrgentCalls() {
        const dayGroups = this._groupOpenCallsForUrgentPopup();
        const callIdsByDate = new Map(dayGroups.map(g => [g.date, g.callIds]));
        const requests = [];
        for (const [date, entry] of this._urgentSelected.entries()) {
            if (!this._urgentEntryReady(entry)) continue;
            const callIds = callIdsByDate.get(date) || [];
            if (!callIds.length) continue;
            let startTime, endTime;
            if (entry.slotId === 'custom') {
                startTime = normalizeTimeStr(entry.startTime);
                endTime = normalizeTimeStr(entry.endTime);
            } else {
                const slot = slotsForDate(date).find(s => s.id === entry.slotId);
                if (!slot) continue;
                startTime = slot.startTime;
                endTime = slot.endTime;
            }
            if (!isValidTimeStr(startTime) || !isValidTimeStr(endTime) || startTime >= endTime) continue;
            requests.push({ date, callIds, startTime, endTime });
        }
        if (!requests.length) {
            this._toast('יש לבחור יום ושעות לפני השיבוץ.', 'error');
            return;
        }
        this._urgentPopupOpen = false;
        this._urgentSelected = new Map();
        this._startBusy('בודק זמינות ומשבץ את המשמרות שנבחרו…');
        this._dispatch('claimOpenCallsWithHours', { requests });
    }

    _toast(message, kind) {
        this._pendingToast = { message, kind, expiry: Date.now() + 4200 };
        this._scheduleRender();
        clearTimeout(this._toastTimer);
        this._toastTimer = setTimeout(() => {
            this._pendingToast = null;
            const toast = this.querySelector('#epToast');
            if (toast) toast.className = 'ep-toast';
        }, 4200);
    }
}

if (!customElements.get('employee-portal')) {
    customElements.define('employee-portal', EmployeePortal);
}
