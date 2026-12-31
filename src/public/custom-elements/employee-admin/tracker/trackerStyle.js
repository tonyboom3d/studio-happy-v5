export const TRACKER_STYLE = `
.trk { display: flex; flex-direction: column; gap: 12px; }
.trk-stats { display: flex; gap: 10px; flex-wrap: wrap; }
.trk-stat { flex: 1 1 140px; background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 10px 14px; }
.trk-stat b { display: block; font-size: 20px; font-weight: 700; color: #0f172a; }
.trk-stat span { font-size: 12px; color: #64748b; }
.trk-list { background: #fff; border: 1px solid #e5e7eb; border-radius: 14px; overflow: hidden; }
.trk-row { display: grid; grid-template-columns: minmax(130px, 1.2fr) minmax(120px, 2fr) auto auto 18px; align-items: center; gap: 14px; width: 100%; padding: 12px 16px; border: none; border-bottom: 1px solid #f1f5f9; background: #fff; cursor: pointer; text-align: start; font-family: inherit; color: #0f172a; }
.trk-row:hover { background: #f8fafc; }
.trk-row.open { background: #f5f9ff; }
.trk-name { display: flex; align-items: center; gap: 8px; font-weight: 600; font-size: 13.5px; min-width: 0; }
.trk-name small { display: block; font-weight: 400; font-size: 11px; color: #94a3b8; }
.trk-dot { width: 10px; height: 10px; border-radius: 50%; flex: 0 0 auto; }
.trk-meter { height: 8px; background: #eef2f6; border-radius: 999px; overflow: hidden; }
.trk-fill { display: block; height: 100%; border-radius: 999px; background: #3b82f6; transition: width .25s; }
.trk-fill.done { background: #22c55e; }
.trk-fill.low { background: #f59e0b; }
.trk-num { font-size: 12.5px; font-variant-numeric: tabular-nums; white-space: nowrap; color: #334155; }
.trk-num b { font-size: 13.5px; }
.trk-wk { font-size: 11.5px; color: #94a3b8; white-space: nowrap; }
.trk-wk.miss { color: #b45309; }
.trk-chev { color: #94a3b8; font-size: 11px; }
.trk-panel { border-bottom: 1px solid #e5e7eb; background: #fbfcfe; padding: 12px 14px 14px; }
.trk-panel-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 8px; }
.trk-panel-head h4 { margin: 0; font-size: 14px; font-weight: 700; }
.trk-panel-head h4 span { font-weight: 400; color: #64748b; font-size: 12.5px; margin-inline-start: 6px; }
.trk-panel-head .sp { flex: 1; }
.trk-legend { display: flex; gap: 14px; flex-wrap: wrap; font-size: 11px; color: #64748b; margin-bottom: 8px; }
.trk-legend span { display: inline-flex; align-items: center; gap: 5px; }
.trk-legend i { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
.trk-legend .lg-sub { background: #dbeafe; border: 1px solid #93c5fd; }
.trk-legend .lg-sch { background: #dcfce7; border: 1px solid #86efac; }
.trk-legend .lg-fit { background: #fff; border: 1px solid #e5e7eb; box-shadow: inset 3px 0 0 #22c55e; }
.trk-cal { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
.trk-dow { font-size: 11px; color: #94a3b8; text-align: center; padding: 2px 0; }
.trk-day { background: #fff; border: 1px solid #e8ecf1; border-radius: 9px; padding: 5px; min-height: 92px; display: flex; flex-direction: column; gap: 3px; min-width: 0; font-size: 11px; }
.trk-day.blank { visibility: hidden; }
.trk-day.past { background: #fafbfc; }
.trk-day.today { border-color: #3b82f6; }
.trk-day.has-sub { box-shadow: inset 0 3px 0 #3b82f6; }
.trk-day.has-sub.sch { box-shadow: inset 0 3px 0 #22c55e; }
.trk-day.vac { background: #faf5ff; }
.trk-day.closed { background: #f3f4f6; }
.trk-dh { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.trk-dh .n { font-weight: 700; font-size: 12px; color: #334155; }
.trk-dh .w { display: none; color: #94a3b8; font-size: 11px; }
.trk-tag { font-size: 9.5px; padding: 0 5px; border-radius: 6px; line-height: 15px; background: #f1f5f9; color: #64748b; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.trk-tag.vac { background: #ede9fe; color: #6d28d9; }
.trk-tag.vac.pend { background: #fff; border: 1px dashed #a78bfa; }
.trk-tag.short { background: #fef3c7; color: #92400e; }
.trk-sub { font-size: 10.5px; border-radius: 6px; padding: 1px 5px; background: #eff6ff; color: #1d4ed8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; direction: ltr; text-align: right; }
.trk-sub.sch { background: #dcfce7; color: #166534; }
.trk-sub.stby { background: #f1f5f9; color: #475569; }
.trk-sub.rej { background: #f8fafc; color: #94a3b8; text-decoration: line-through; }
.trk-sub { text-align: center; font-weight: 600; direction: rtl; }
.trk-sub.named { display: flex; flex-direction: column; align-items: center; line-height: 1.15; white-space: normal; }
.trk-sub.named b { font-weight: 700; }
.trk-sub .hrs { direction: ltr; font-weight: 500; }
.trk-switch { display: inline-flex; align-items: center; gap: 6px; margin-inline-start: auto; font-size: 12px; color: #475569; cursor: pointer; }
.trk-switch input { margin: 0; }
.trk-sub.sub { background: #dbeafe; color: #1e40af; }
.trk-sub.mgr { outline: 1px dashed currentColor; outline-offset: -1px; }
.trk-nosub { font-size: 10.5px; border-radius: 6px; padding: 1px 5px; background: #fef2f2; color: #b91c1c; text-align: center; }
.trk-day.dim { background: #f8fafc; opacity: .4; min-height: 0; }
.trk-ws.fit { box-shadow: inset 3px 0 0 #22c55e; }
.trk-ws.part { box-shadow: inset 3px 0 0 #fbbf24; }
.trk-ws.fit.sel, .trk-ws.part.sel { box-shadow: 0 0 0 1px #3b82f6; }
.trk-ws.nos .nm { color: #94a3b8; font-weight: 500; }
.trk-ok { display: inline-flex; }
.trk-filter { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.trk-seg { display: inline-flex; background: #f1f5f9; border-radius: 8px; padding: 2px; gap: 2px; }
.trk-seg button { border: none; background: transparent; padding: 4px 10px; border-radius: 6px; font-size: 12px; font-family: inherit; color: #475569; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; }
.trk-seg button.active { background: #fff; color: #0f172a; font-weight: 600; box-shadow: 0 1px 2px rgba(15,23,42,.12); }
.trk-seg .c { font-size: 11px; color: #94a3b8; font-weight: 500; font-variant-numeric: tabular-nums; }
.trk-ws { display: flex; flex-direction: column; gap: 0; border: 1px solid #e5e7eb; border-top: 3px solid var(--c, #94a3b8); border-radius: 6px; padding: 2px 4px; background: #fff; cursor: pointer; min-width: 0; }
.trk-ws.empty { background: #f8fafc; color: #64748b; border-top-color: #cbd5e1; }
.trk-ws.sel { background: #eff6ff; border-color: #93c5fd; box-shadow: 0 0 0 1px #3b82f6; }
.trk-ws.mine { border-color: #86efac; background: #f0fdf4; cursor: default; }
.trk-ws.off { cursor: default; opacity: .7; }
.trk-ws-top { display: flex; align-items: center; gap: 3px; min-width: 0; }
.trk-ws-top input { margin: 0; width: 12px; height: 12px; flex: 0 0 auto; }
.trk-ws-top .nm { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; min-width: 0; }
.trk-ws-top .pp { white-space: nowrap; color: #475569; }
.trk-ws-staff { font-size: 10px; color: #64748b; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.trk-ws-staff.none { color: #b45309; }
.trk-ok { color: #16a34a; font-weight: 700; }
.trk-dock { position: sticky; bottom: 8px; z-index: 5; display: flex; flex-direction: column; gap: 6px; }
.trk-dock:not(:has(.trk-bar:not([hidden]))) { display: none; }
.trk-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; background: #0f172a; color: #fff; border-radius: 12px; padding: 10px 14px; box-shadow: 0 10px 24px rgba(15,23,42,.22); font-size: 12.5px; }
.trk-bar[hidden] { display: none; }
.trk-sj-add { border: 1px dashed #cbd5e1; background: none; border-radius: 6px; font-size: 10px; color: #475569; cursor: pointer; padding: 1px 4px; font-family: inherit; }
.trk-sj-add:hover { border-color: #3b82f6; color: #1d4ed8; }
.trk-sj-chip { display: flex; align-items: center; gap: 3px; background: #fef3c7; color: #92400e; border-radius: 6px; padding: 1px 4px; font-size: 10px; min-width: 0; }
.trk-sj-chip span { flex: 1; min-width: 0; }
.trk-sj-chip button { border: 0; background: none; color: inherit; cursor: pointer; padding: 0 2px; font-size: 10px; }
.trk-sj-bar .trk-sj-in, .trk-sj-bar .epa-time-input { background: #fff; color: #0f172a; border: 0; border-radius: 8px; padding: 5px 8px; font-family: inherit; }
.trk-sj-bar .epa-time-input { width: 64px; text-align: center; }
.trk-bar .sp { flex: 1; }
.trk-bar label { display: inline-flex; align-items: center; gap: 5px; cursor: pointer; }
.trk-bar .epa-btn { border-color: transparent; }
.trk-bar ul { margin: 4px 0 0; padding: 0; list-style: none; font-size: 11.5px; color: #cbd5e1; flex-basis: 100%; max-height: 130px; overflow: auto; }
.trk-bar li { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 1px 0; }
.trk-bar li button { border: 0; background: none; color: inherit; cursor: pointer; }
.trk-sj-chip.pending { background: #fff; border: 1px dashed #d97706; }
.trk-more { background: #fff; border: 1px solid #e5e7eb; border-radius: 14px; overflow: hidden; }
.trk-more-body { padding: 0 12px 12px; }
@media (max-width: 760px) {
    .trk-row { grid-template-columns: 1fr auto 18px; gap: 8px 10px; padding: 10px 12px; }
    .trk-row .trk-meter { grid-column: 1 / -1; grid-row: 2; }
    .trk-row .trk-wk { display: none; }
    .trk-cal { grid-template-columns: 1fr; }
    .trk-dow, .trk-day.blank, .trk-day.idle, .trk-day.dim { display: none; }
    .trk-day { min-height: 0; }
    .trk-dh .w { display: inline; }
}
`;
