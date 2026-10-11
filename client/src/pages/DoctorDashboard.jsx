import React, { useEffect, useState, useRef, useCallback } from 'react';
import { collection, query, orderBy, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { getAuthHeader } from '../authHeader';
import axios from 'axios';
import {
  Check, X, Clock, Phone, CreditCard, Stethoscope,
  AlertCircle, CalendarDays, User, MessageCircle, Globe,
  Loader2, Search, List, ChevronLeft, ChevronRight, Mail,
  FileText, Hash, ShieldCheck, UserCheck, UserX, Ban, Footprints, Plus, Users,
} from 'lucide-react';
import { NewVisitModal, CancelVisitModal, TodayQueue } from '../components/FrontDesk';
import { staffApi } from '../api';

const API_BASE   = process.env.REACT_APP_API_URL    || 'http://localhost:3000';

const pad      = n => String(n).padStart(2, '0');
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; };

const fmtDate = s => {
  try { return new Date(s + 'T00:00:00').toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }); }
  catch { return s; }
};
const fmtDateShort = s => {
  try { return new Date(s + 'T00:00:00').toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' }); }
  catch { return s; }
};
const fmtDateLong = s => {
  try { return new Date(s + 'T00:00:00').toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); }
  catch { return s; }
};
const fmtTs = ts => {
  if (!ts) return '';
  try {
    const d = ts.seconds ? new Date(ts.seconds * 1000) : new Date(ts);
    return d.toLocaleDateString('en-ZA', { day: '2-digit', month: 'short' }) + ' ' + d.toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' });
  } catch { return ''; }
};

const STATUS = {
  pending_approval: { label: 'Pending',     color: '#92400e', bg: '#fef9c3' },
  confirmed:        { label: 'Confirmed',   color: '#14532d', bg: '#dcfce7' },
  rejected:         { label: 'Rejected',    color: '#7f1d1d', bg: '#fee2e2' },
  arrived:          { label: 'Arrived',     color: '#6d28d9', bg: '#ede9fe' },
  in_consultation:  { label: 'With doctor', color: '#1d4ed8', bg: '#dbeafe' },
  completed:        { label: 'Seen',        color: '#14532d', bg: '#dcfce7' },
  no_show:          { label: 'No-show',     color: '#7f1d1d', bg: '#fee2e2' },
  cancelled:        { label: 'Cancelled',   color: '#374151', bg: '#f3f4f6' },
};

// Calendar cell colour bucket for any status.
const calClass = status =>
  status === 'pending_approval' ? 'pending'
  : ['rejected', 'no_show', 'cancelled'].includes(status) ? 'rejected'
  : 'confirmed';

const SOURCES = {
  website:    { label: 'Web',        cls: 'src-web', Icon: Globe },
  front_desk: { label: 'Front desk', cls: 'src-fd',  Icon: Users },
  walk_in:    { label: 'Walk-in',    cls: 'src-wi',  Icon: Footprints },
  whatsapp:   { label: 'WhatsApp',   cls: 'src-wa',  Icon: MessageCircle },
};
const sourceOf = apt => SOURCES[apt.source] || SOURCES.whatsapp;

function SourceBadge({ apt, short }) {
  const { label, cls, Icon } = sourceOf(apt);
  return <span className={`src-badge ${cls}`}><Icon size={10} /> {short && cls === 'src-wa' ? 'WA' : label}</span>;
}

const MONTHS  = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const DAYS_LG = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const DAYS_SM = ['Mo','Tu','We','Th','Fr','Sa','Su'];

const CSS = `
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  html { font-size: 14px; -webkit-text-size-adjust: 100%; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    background: #f3f4f6; color: #111827;
    height: 100vh; overflow: hidden;
  }
  .wrap { display: flex; flex-direction: column; height: 100vh; overflow: hidden; }

  /* Header */
  .hdr {
    background: #fff; border-bottom: 1px solid #e5e7eb;
    padding: 0 24px; height: 52px; flex-shrink: 0;
    display: flex; align-items: center; justify-content: space-between; gap: 12px;
  }
  .hdr-brand { display: flex; align-items: center; gap: 9px; }
  .hdr-icon  { color: #2563eb; flex-shrink: 0; }
  .hdr-name  { font-weight: 700; font-size: 15px; color: #111827; }
  .hdr-sep   { color: #d1d5db; margin: 0 2px; }
  .hdr-sub   { color: #9ca3af; font-size: 13px; }
  .hdr-right { display: flex; align-items: center; gap: 10px; }
  .hdr-date  { font-size: 13px; color: #6b7280; }

  .ap-btn {
    display: flex; align-items: center; gap: 6px;
    background: none; border: 1px solid #d1d5db; border-radius: 5px;
    padding: 5px 12px; font-size: 12px; font-weight: 500; color: #6b7280;
    cursor: pointer; transition: all .12s;
  }
  .ap-btn:hover { border-color: #9ca3af; color: #374151; }
  .ap-btn.on  { border-color: #16a34a; color: #15803d; font-weight: 600; }
  .ap-dot { width: 7px; height: 7px; border-radius: 50%; background: #d1d5db; flex-shrink: 0; }
  .ap-btn.on .ap-dot { background: #16a34a; }

  /* Toolbar */
  .toolbar {
    background: #fff; border-bottom: 1px solid #e5e7eb;
    padding: 10px 24px; flex-shrink: 0;
    display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  }
  .search-wrap { position: relative; flex: 1; min-width: 160px; max-width: 300px; }
  .search-icon { position: absolute; left: 10px; top: 50%; transform: translateY(-50%); color: #9ca3af; pointer-events: none; }
  .search-input {
    width: 100%; padding: 7px 10px 7px 32px;
    border: 1px solid #d1d5db; border-radius: 5px;
    font-size: 13px; color: #111827; background: #fff; outline: none;
  }
  .search-input:focus { border-color: #2563eb; box-shadow: 0 0 0 2px rgba(37,99,235,.1); }

  .filter-pills { display: flex; gap: 5px; flex-wrap: wrap; }
  .pill {
    padding: 5px 13px; border-radius: 5px; font-size: 12px; font-weight: 500;
    border: 1px solid #d1d5db; background: #fff; color: #6b7280; cursor: pointer;
    display: flex; align-items: center; gap: 5px; transition: all .1s; white-space: nowrap;
  }
  .pill:hover { border-color: #9ca3af; color: #374151; }
  .pill.active { background: #111827; border-color: #111827; color: #fff; font-weight: 600; }
  .pill-count { border-radius: 8px; padding: 0 5px; font-size: 10px; font-weight: 700; }
  .pill:not(.active) .pill-count { background: #f3f4f6; color: #6b7280; }
  .pill.active .pill-count { background: rgba(255,255,255,.2); }

  .view-toggle { display: flex; border: 1px solid #d1d5db; border-radius: 5px; overflow: hidden; margin-left: auto; }
  .view-btn {
    display: flex; align-items: center; gap: 5px;
    padding: 5px 13px; font-size: 12px; font-weight: 500; color: #6b7280;
    background: #fff; border: none; cursor: pointer; transition: all .1s;
    white-space: nowrap;
  }
  .view-btn + .view-btn { border-left: 1px solid #d1d5db; }
  .view-btn:hover  { background: #f9fafb; color: #374151; }
  .view-btn.active { background: #111827; color: #fff; font-weight: 600; }

  /* ── TABLE VIEW ── */
  .table-area { flex: 1; overflow-y: auto; }
  .tbl-wrap { min-width: 640px; }
  table { width: 100%; border-collapse: collapse; background: #fff; }
  thead th {
    padding: 10px 16px; text-align: left;
    font-size: 11px; font-weight: 600; color: #6b7280;
    text-transform: uppercase; letter-spacing: .5px;
    background: #f9fafb; border-bottom: 1px solid #e5e7eb;
    white-space: nowrap;
  }
  thead th:first-child { padding-left: 24px; }
  thead th:last-child  { padding-right: 24px; }
  tbody tr { border-bottom: 1px solid #f3f4f6; cursor: pointer; transition: background .07s; }
  tbody tr:hover { background: #f9fafb; }
  tbody tr:last-child { border-bottom: none; }
  td { padding: 13px 16px; vertical-align: middle; }
  td:first-child { padding-left: 24px; }
  td:last-child  { padding-right: 24px; }
  .td-name  { font-weight: 600; font-size: 14px; color: #111827; }
  .td-phone { font-size: 12px; color: #9ca3af; margin-top: 2px; display: flex; align-items: center; gap: 4px; }
  .td-date  { font-size: 13px; font-weight: 500; color: #374151; }
  .td-time  { display: flex; align-items: center; gap: 4px; font-size: 13px; font-weight: 600; color: #2563eb; margin-top: 2px; }
  .td-pay   { font-size: 13px; color: #374151; }
  .td-pay-sub { font-size: 11px; color: #9ca3af; margin-top: 2px; }
  .src-badge {
    display: inline-flex; align-items: center; gap: 4px;
    font-size: 11px; font-weight: 500; padding: 2px 8px; border-radius: 4px;
  }
  .src-wa  { background: #dcfce7; color: #15803d; }
  .src-web { background: #dbeafe; color: #1d4ed8; }
  .src-fd  { background: #f3f4f6; color: #374151; }
  .src-wi  { background: #ede9fe; color: #6d28d9; }

  .fd-btn {
    display: flex; align-items: center; gap: 6px;
    background: #2563eb; border: 1px solid #2563eb; border-radius: 5px;
    padding: 5px 12px; font-size: 12px; font-weight: 600; color: #fff;
    cursor: pointer; transition: all .12s; white-space: nowrap;
  }
  .fd-btn:hover { background: #1d4ed8; }
  .fd-btn.ghost { background: #fff; color: #2563eb; }
  .fd-btn.ghost:hover { background: #eff6ff; }
  .role-tag { font-size: 11px; font-weight: 600; color: #6b7280; background: #f3f4f6; border-radius: 4px; padding: 2px 8px; }
  .status-badge {
    display: inline-flex; align-items: center;
    font-size: 11px; font-weight: 600; padding: 3px 9px; border-radius: 4px; white-space: nowrap;
  }
  .action-cell { display: flex; gap: 6px; align-items: center; }
  .btn-a {
    display: inline-flex; align-items: center; gap: 4px;
    background: #2563eb; color: #fff; border: none; border-radius: 4px;
    padding: 5px 11px; font-size: 12px; font-weight: 600; cursor: pointer;
    white-space: nowrap; transition: background .1s;
  }
  .btn-a:hover    { background: #1d4ed8; }
  .btn-a:disabled { opacity: .45; cursor: not-allowed; }
  .btn-r {
    display: inline-flex; align-items: center; gap: 4px;
    background: #fff; color: #dc2626; border: 1px solid #fca5a5;
    border-radius: 4px; padding: 5px 11px; font-size: 12px; font-weight: 600;
    cursor: pointer; white-space: nowrap; transition: all .1s;
  }
  .btn-r:hover    { background: #fef2f2; border-color: #dc2626; }
  .btn-r:disabled { opacity: .45; cursor: not-allowed; }
  .empty-row td { padding: 60px 0; text-align: center; color: #d1d5db; font-size: 13px; cursor: default; }
  .empty-row:hover { background: #fff !important; }
  .tbl-footer {
    background: #fff; border-top: 1px solid #e5e7eb;
    padding: 8px 24px; font-size: 12px; color: #9ca3af;
  }

  /* ── CALENDAR VIEW ── */
  .cal-view { flex: 1; overflow: hidden; display: flex; flex-direction: column; }
  .cal-nav {
    background: #fff; border-bottom: 1px solid #e5e7eb;
    padding: 10px 24px; flex-shrink: 0;
    display: flex; align-items: center; gap: 12px;
  }
  .cal-nav-btn {
    display: flex; align-items: center; justify-content: center;
    background: none; border: 1px solid #d1d5db; border-radius: 5px;
    padding: 5px 8px; cursor: pointer; color: #6b7280; transition: all .1s;
  }
  .cal-nav-btn:hover { border-color: #9ca3af; color: #111827; background: #f9fafb; }
  .cal-month-label { font-size: 15px; font-weight: 700; color: #111827; min-width: 180px; }
  .cal-today-btn {
    background: none; border: 1px solid #d1d5db; border-radius: 5px;
    padding: 5px 12px; font-size: 12px; font-weight: 500; color: #6b7280;
    cursor: pointer; transition: all .1s;
  }
  .cal-today-btn:hover { border-color: #9ca3af; color: #374151; }

  .cal-grid-wrap { flex: 1; overflow-y: auto; padding: 0; }
  .cal-grid {
    display: grid; grid-template-columns: repeat(7, 1fr);
    border-left: 1px solid #e5e7eb; border-top: 1px solid #e5e7eb;
    background: #e5e7eb; gap: 1px;
  }
  .cal-dow-header {
    display: grid; grid-template-columns: repeat(7, 1fr);
    background: #fff; border-bottom: 1px solid #e5e7eb;
    flex-shrink: 0;
  }
  .cal-dow {
    padding: 8px 12px; font-size: 11px; font-weight: 600;
    color: #9ca3af; text-transform: uppercase; letter-spacing: .4px;
    text-align: left;
  }

  .cal-cell {
    background: #fff; min-height: 110px; padding: 8px 10px;
    cursor: pointer; transition: background .08s; position: relative;
  }
  .cal-cell:hover { background: #f9fafb; }
  .cal-cell.other-month { background: #fafafa; cursor: default; }
  .cal-cell.other-month:hover { background: #fafafa; }
  .cal-cell.is-today { background: #eff6ff; }
  .cal-cell.is-today:hover { background: #dbeafe; }
  .cal-cell.selected { background: #eff6ff; outline: 2px solid #2563eb; outline-offset: -2px; }

  .cell-day {
    font-size: 12px; font-weight: 500; color: #6b7280; margin-bottom: 4px; display: flex; align-items: center; justify-content: space-between;
  }
  .cal-cell.is-today .cell-day-num {
    background: #2563eb; color: #fff;
    width: 22px; height: 22px; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    font-weight: 700; font-size: 12px;
  }
  .cell-day-num { font-size: 12px; font-weight: 500; color: #374151; }
  .cell-day-count { font-size: 10px; color: #9ca3af; font-weight: 400; }
  .cell-apts { display: flex; flex-direction: column; gap: 2px; }
  .cell-apt {
    font-size: 11px; border-radius: 3px; padding: 2px 5px;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
    font-weight: 500; cursor: pointer; display: flex; align-items: center; gap: 4px;
  }
  .cell-apt.pending   { background: #fef9c3; color: #92400e; }
  .cell-apt.confirmed { background: #dcfce7; color: #14532d; }
  .cell-apt.rejected  { background: #fee2e2; color: #7f1d1d; }
  .cell-apt.other-month { color: #ccc; background: #f3f4f6; }
  .cell-more { font-size: 10px; color: #9ca3af; padding: 1px 5px; margin-top: 1px; }

  /* Day panel (calendar day detail) */
  .day-panel-overlay { position: fixed; inset: 0; background: rgba(0,0,0,.2); z-index: 40; }
  .day-panel {
    position: fixed; top: 0; right: 0; bottom: 0;
    width: 380px; background: #fff; border-left: 1px solid #e5e7eb;
    z-index: 41; display: flex; flex-direction: column;
  }
  .dp-hdr {
    padding: 15px 18px; border-bottom: 1px solid #f3f4f6;
    display: flex; align-items: center; gap: 10px; flex-shrink: 0;
  }
  .dp-hdr-icon { color: #2563eb; flex-shrink: 0; }
  .dp-title { font-weight: 700; font-size: 15px; flex: 1; }
  .dp-close {
    background: none; border: none; cursor: pointer; color: #9ca3af;
    padding: 3px; border-radius: 3px; display: flex; align-items: center;
  }
  .dp-close:hover { color: #111827; }
  .dp-body { overflow-y: auto; flex: 1; }
  .dp-empty { padding: 40px 18px; text-align: center; color: #d1d5db; font-size: 13px; }
  .dp-apt-row {
    padding: 12px 18px; border-bottom: 1px solid #f3f4f6;
    cursor: pointer; transition: background .07s;
  }
  .dp-apt-row:hover { background: #f9fafb; }
  .dp-apt-row:last-child { border-bottom: none; }
  .dp-apt-time { display: flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 600; color: #2563eb; margin-bottom: 3px; }
  .dp-apt-name { font-weight: 600; font-size: 14px; color: #111827; margin-bottom: 2px; }
  .dp-apt-meta { font-size: 12px; color: #6b7280; margin-bottom: 6px; }
  .dp-apt-actions { display: flex; gap: 7px; }

  /* Detail pane */
  .overlay { position: fixed; inset: 0; background: rgba(0,0,0,.2); z-index: 50; }
  .det-pane {
    position: fixed; top: 0; right: 0; bottom: 0;
    width: 360px; background: #fff; border-left: 1px solid #e5e7eb;
    z-index: 51; display: flex; flex-direction: column;
  }
  .det-hdr {
    padding: 15px 18px; border-bottom: 1px solid #f3f4f6;
    display: flex; align-items: center; gap: 10px; flex-shrink: 0;
  }
  .det-hdr-icon { color: #9ca3af; flex-shrink: 0; }
  .det-title { font-weight: 700; font-size: 15px; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .det-close {
    background: none; border: none; cursor: pointer; color: #9ca3af;
    padding: 3px; border-radius: 3px; display: flex; align-items: center; transition: color .1s;
  }
  .det-close:hover { color: #111827; }
  .det-body { padding: 18px; flex: 1; overflow-y: auto; }
  .det-field { margin-bottom: 16px; }
  .det-lbl {
    display: flex; align-items: center; gap: 5px;
    font-size: 10px; font-weight: 700; text-transform: uppercase;
    letter-spacing: .5px; color: #9ca3af; margin-bottom: 4px;
  }
  .det-val { font-size: 13px; font-weight: 500; color: #111827; }
  .det-actions { display: flex; gap: 10px; padding: 14px 18px; border-top: 1px solid #f3f4f6; flex-shrink: 0; }

  .spinner { animation: spin 1s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }

  /* Rejection modal */
  .modal-overlay {
    position: fixed; inset: 0; background: rgba(0,0,0,.35);
    z-index: 200; display: flex; align-items: center; justify-content: center; padding: 20px;
  }
  .modal {
    background: #fff; border-radius: 8px; width: 100%; max-width: 420px;
    box-shadow: 0 8px 32px rgba(0,0,0,.12);
  }
  .modal-hdr {
    padding: 16px 20px 14px; border-bottom: 1px solid #f3f4f6;
    display: flex; align-items: center; gap: 10px;
  }
  .modal-hdr-icon { color: #dc2626; flex-shrink: 0; }
  .modal-title { font-weight: 700; font-size: 15px; flex: 1; }
  .modal-body { padding: 16px 20px; }
  .modal-patient { font-size: 13px; color: #6b7280; margin-bottom: 12px; }
  .modal-patient strong { color: #111827; font-weight: 600; }
  .modal-label { font-size: 12px; font-weight: 600; color: #374151; margin-bottom: 6px; display: block; }
  .modal-textarea {
    width: 100%; border: 1px solid #d1d5db; border-radius: 5px;
    padding: 9px 12px; font-size: 13px; font-family: inherit;
    color: #111827; resize: vertical; min-height: 90px; outline: none;
    transition: border-color .1s;
  }
  .modal-textarea:focus { border-color: #2563eb; box-shadow: 0 0 0 2px rgba(37,99,235,.1); }
  .modal-textarea::placeholder { color: #9ca3af; }
  .modal-footer {
    padding: 12px 20px 16px; display: flex; gap: 9px; justify-content: flex-end;
  }
  .modal-cancel {
    background: none; border: 1px solid #d1d5db; border-radius: 5px;
    padding: 7px 16px; font-size: 13px; font-weight: 500; color: #6b7280;
    cursor: pointer; transition: all .1s;
  }
  .modal-cancel:hover { border-color: #9ca3af; color: #374151; }
  .modal-confirm {
    display: flex; align-items: center; gap: 5px;
    background: #dc2626; color: #fff; border: none; border-radius: 5px;
    padding: 7px 16px; font-size: 13px; font-weight: 600; cursor: pointer;
    transition: background .1s;
  }
  .modal-confirm:hover    { background: #b91c1c; }
  .modal-confirm:disabled { opacity: .5; cursor: not-allowed; }

  .banner {
    position: fixed; bottom: 18px; left: 50%; transform: translateX(-50%);
    background: #111827; color: #fff; border-radius: 5px;
    padding: 9px 18px; font-size: 13px; font-weight: 500;
    z-index: 100; pointer-events: none; white-space: nowrap;
    animation: slideUp .15s ease;
  }
  @keyframes slideUp {
    from { opacity: 0; transform: translateX(-50%) translateY(8px); }
    to   { opacity: 1; transform: translateX(-50%) translateY(0); }
  }

  /* Mobile */
  @media (max-width: 700px) {
    .tbl-wrap { display: none; }
    .mobile-list { display: block !important; }
    .det-pane, .day-panel { width: 100%; border-left: none; }
    .hdr-sub, .hdr-sep, .hdr-date, .role-tag { display: none; }
    .fd-btn .fd-label { display: none; }
    .hdr { padding: 0 16px; }
    .toolbar { padding: 8px 14px; }
    .cal-dow { font-size: 10px; padding: 6px 4px; }
    .cal-cell { min-height: 70px; padding: 5px 4px; }
    .cell-apt { display: none; }
    .cell-more { display: block !important; }
    .day-panel { width: 100%; }
  }

  .mobile-list { display: none; }
  .m-card {
    background: #fff; border-bottom: 1px solid #f3f4f6;
    padding: 13px 16px; cursor: pointer;
    display: flex; gap: 12px; align-items: flex-start; transition: background .07s;
  }
  .m-card:hover { background: #f9fafb; }
  .m-card-body { flex: 1; min-width: 0; }
  .m-card-name { font-weight: 600; font-size: 14px; color: #111827; }
  .m-card-meta { font-size: 12px; color: #6b7280; margin-top: 3px; display: flex; flex-wrap: wrap; gap: 8px; }
  .m-card-meta-item { display: flex; align-items: center; gap: 4px; }
  .m-card-right { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; flex-shrink: 0; }
  .m-card-actions { display: flex; gap: 6px; margin-top: 8px; }
`;

function RejectModal({ apt, loading, onConfirm, onCancel }) {
  const [reason, setReason] = useState('');
  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)',
      zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        background: '#fff', borderRadius: 8, width: '100%', maxWidth: 420,
        boxShadow: '0 8px 40px rgba(0,0,0,.18)', overflow: 'hidden',
      }}>
        {/* Header */}
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #f3f4f6', display: 'flex', alignItems: 'center', gap: 10 }}>
          <X size={17} color="#dc2626" style={{ flexShrink: 0 }} />
          <span style={{ fontWeight: 700, fontSize: 15, flex: 1, color: '#111827' }}>Reject Appointment</span>
          <button onClick={onCancel} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', display: 'flex', alignItems: 'center', padding: 2 }}>
            <X size={16} />
          </button>
        </div>
        {/* Body */}
        <div style={{ padding: '16px 20px' }}>
          <p style={{ fontSize: 13, color: '#6b7280', marginBottom: 14 }}>
            Rejecting appointment for{' '}
            <strong style={{ color: '#111827', fontWeight: 600 }}>{apt.patient_name || 'Unknown'}</strong>
            {' '}— {apt.date} at {apt.time}
          </p>
          <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 6 }}>
            Reason for rejection{' '}
            <span style={{ color: '#9ca3af', fontWeight: 400 }}>(optional — sent to patient on WhatsApp)</span>
          </label>
          <textarea
            autoFocus
            placeholder="e.g. No availability on this date, please call to reschedule…"
            value={reason}
            onChange={e => setReason(e.target.value)}
            style={{
              width: '100%', border: '1px solid #d1d5db', borderRadius: 5,
              padding: '9px 12px', fontSize: 13, fontFamily: 'inherit',
              color: '#111827', resize: 'vertical', minHeight: 90, outline: 'none',
              boxSizing: 'border-box',
            }}
          />
        </div>
        {/* Footer */}
        <div style={{ padding: '0 20px 18px', display: 'flex', gap: 9, justifyContent: 'flex-end' }}>
          <button onClick={onCancel} style={{
            background: 'none', border: '1px solid #d1d5db', borderRadius: 5,
            padding: '7px 16px', fontSize: 13, fontWeight: 500, color: '#6b7280', cursor: 'pointer',
          }}>
            Cancel
          </button>
          <button disabled={loading} onClick={() => onConfirm(reason)} style={{
            display: 'flex', alignItems: 'center', gap: 5,
            background: loading ? '#f87171' : '#dc2626', color: '#fff',
            border: 'none', borderRadius: 5, padding: '7px 16px',
            fontSize: 13, fontWeight: 600, cursor: loading ? 'not-allowed' : 'pointer',
          }}>
            {loading ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <X size={13} />}
            {loading ? 'Rejecting…' : 'Confirm Rejection'}
          </button>
        </div>
      </div>
    </div>
  );
}

function StatusBadge({ status }) {
  const s = STATUS[status] || { label: status, color: '#374151', bg: '#f3f4f6' };
  return <span className="status-badge" style={{ background: s.bg, color: s.color }}>{s.label}</span>;
}

function DetailPane({ apt, loading, canManage, onApprove, onReject, onStatus, onCancel, onClose }) {
  const s = STATUS[apt.status] || { label: apt.status, color: '#374151', bg: '#f3f4f6' };
  const reasonForVisit = apt.reason_for_visit || apt.reason || null;
  return (
    <>
      <div className="overlay" onClick={onClose} />
      <div className="det-pane">
        <div className="det-hdr">
          <User size={16} className="det-hdr-icon" />
          <span className="det-title">{apt.patient_name || 'Patient'}</span>
          <button className="det-close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="det-body">

          <div className="det-field">
            <div className="det-lbl"><AlertCircle size={10} /> Status</div>
            <span className="status-badge" style={{ background: s.bg, color: s.color, fontSize: 12 }}>{s.label}</span>
          </div>

          <div className="det-field">
            <div className="det-lbl"><CalendarDays size={10} /> Date &amp; Time</div>
            <div className="det-val">{fmtDate(apt.date)}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 3, fontSize: 13, fontWeight: 600, color: '#2563eb' }}>
              <Clock size={12} />{apt.time}
            </div>
          </div>

          <div className="det-field">
            <div className="det-lbl"><Phone size={10} /> Phone</div>
            <div className="det-val">{apt.phone || '—'}</div>
          </div>

          {apt.email && (
            <div className="det-field">
              <div className="det-lbl"><Mail size={10} /> Email</div>
              <div className="det-val">{apt.email}</div>
            </div>
          )}

          {apt.id_number && (
            <div className="det-field">
              <div className="det-lbl"><Hash size={10} /> ID Number</div>
              <div className="det-val">{apt.id_number}</div>
            </div>
          )}

          <div className="det-field">
            <div className="det-lbl"><CreditCard size={10} /> Payment</div>
            <div className="det-val">{apt.payment_method === 'medical_aid' ? 'Medical Aid' : 'Cash'}</div>
          </div>

          {apt.payment_method === 'medical_aid' && (
            <>
              <div className="det-field">
                <div className="det-lbl"><ShieldCheck size={10} /> Medical Aid</div>
                <div className="det-val">{apt.medical_aid || '—'}</div>
              </div>
              {apt.medical_plan && (
                <div className="det-field">
                  <div className="det-lbl"><ShieldCheck size={10} /> Plan</div>
                  <div className="det-val">{apt.medical_plan}</div>
                </div>
              )}
              <div className="det-field">
                <div className="det-lbl"><Hash size={10} /> Membership No.</div>
                <div className="det-val">{apt.membership_number || '—'}</div>
              </div>
            </>
          )}

          {reasonForVisit && (
            <div className="det-field">
              <div className="det-lbl"><FileText size={10} /> Reason for Visit</div>
              <div className="det-val" style={{ background: '#f9fafb', padding: '8px 10px', borderRadius: 5, fontSize: 13, lineHeight: 1.5 }}>
                {reasonForVisit}
              </div>
            </div>
          )}

          {apt.rejection_reason && (
            <div className="det-field">
              <div className="det-lbl" style={{ color: '#dc2626' }}><X size={10} /> Rejection Reason</div>
              <div className="det-val" style={{ color: '#7f1d1d', background: '#fee2e2', padding: '8px 10px', borderRadius: 5, fontSize: 12, lineHeight: 1.5 }}>
                {apt.rejection_reason}
              </div>
            </div>
          )}

          {apt.cancel_reason && (
            <div className="det-field">
              <div className="det-lbl"><Ban size={10} /> Cancellation Reason</div>
              <div className="det-val" style={{ background: '#f3f4f6', padding: '8px 10px', borderRadius: 5, fontSize: 12, lineHeight: 1.5 }}>
                {apt.cancel_reason}
              </div>
            </div>
          )}

          <div className="det-field">
            <div className="det-lbl">
              {React.createElement(sourceOf(apt).Icon, { size: 10 })} Source
            </div>
            <div className="det-val">{apt.source === 'website' ? 'Website' : sourceOf(apt).label}</div>
          </div>

          <div className="det-field">
            <div className="det-lbl"><Clock size={10} /> Submitted</div>
            <div className="det-val">{fmtTs(apt.created_at)}</div>
          </div>

          {apt.approved_at && (
            <div className="det-field">
              <div className="det-lbl"><Check size={10} /> {apt.status === 'confirmed' ? 'Approved' : 'Processed'} by</div>
              <div className="det-val">{apt.approved_by || '—'} · {fmtTs(apt.approved_at)}</div>
            </div>
          )}

        </div>
        {canManage && (apt.status === 'confirmed' || apt.status === 'pending_approval' || apt.status === 'arrived') && (
          <div className="det-actions">
            {apt.status !== 'arrived' && (
              <>
                <button className="btn-a" style={{ flex: 1, background: '#6d28d9' }} disabled={loading}
                  onClick={() => { onStatus('arrived'); onClose(); }}>
                  <UserCheck size={13} /> Arrived
                </button>
                <button className="btn-r" style={{ flex: 1 }} disabled={loading}
                  onClick={() => { onStatus('no_show'); onClose(); }}>
                  <UserX size={13} /> No-show
                </button>
              </>
            )}
            <button className="btn-r" style={{ flex: 1 }} disabled={loading} onClick={onCancel}>
              <Ban size={13} /> Cancel
            </button>
          </div>
        )}
        {canManage && apt.status === 'pending_approval' && (
          <div className="det-actions">
            <button className="btn-a" style={{ flex: 1 }} disabled={loading}
              onClick={() => { onApprove(); onClose(); }}>
              {loading ? <Loader2 size={13} className="spinner" /> : <Check size={13} />}
              {!loading && 'Approve'}
            </button>
            <button className="btn-r" style={{ flex: 1 }} disabled={loading}
              onClick={() => { onReject(); }}>
              {loading ? <Loader2 size={13} className="spinner" /> : <X size={13} />}
              {!loading && 'Reject'}
            </button>
          </div>
        )}
      </div>
    </>
  );
}

function CalendarView({ appointments, canManage, onOpenApt, onReject, act, actionLoading }) {
  const [month, setMonth]     = useState(new Date());
  const [dayPanel, setDayPanel] = useState(null);

  const yr = month.getFullYear(), mo = month.getMonth();
  const firstDay    = (new Date(yr, mo, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(yr, mo + 1, 0).getDate();
  const today       = todayStr();

  const byDate = {};
  appointments.forEach(a => {
    if (!byDate[a.date]) byDate[a.date] = [];
    byDate[a.date].push(a);
  });

  const cells = [];
  const prevDays = new Date(yr, mo, 0).getDate();
  for (let i = firstDay - 1; i >= 0; i--) {
    const d  = prevDays - i;
    const ds = `${yr}-${pad(mo)}-${pad(d)}`;
    cells.push({ d, ds, otherMonth: true });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = `${yr}-${pad(mo + 1)}-${pad(d)}`;
    cells.push({ d, ds, otherMonth: false });
  }
  const remaining = (7 - (cells.length % 7)) % 7;
  for (let d = 1; d <= remaining; d++) {
    const ds = `${yr}-${pad(mo + 2)}-${pad(d)}`;
    cells.push({ d, ds, otherMonth: true });
  }

  const dayApts = dayPanel ? (byDate[dayPanel] || []).sort((a, b) => (a.time || '').localeCompare(b.time || '')) : [];

  return (
    <div className="cal-view">
      <div className="cal-nav">
        <button className="cal-nav-btn" onClick={() => setMonth(m => new Date(m.getFullYear(), m.getMonth() - 1))}>
          <ChevronLeft size={15} />
        </button>
        <span className="cal-month-label">{MONTHS[mo]} {yr}</span>
        <button className="cal-nav-btn" onClick={() => setMonth(m => new Date(m.getFullYear(), m.getMonth() + 1))}>
          <ChevronRight size={15} />
        </button>
        <button className="cal-today-btn" onClick={() => { setMonth(new Date()); setDayPanel(today); }}>
          Today
        </button>
        <div style={{ marginLeft: 'auto', fontSize: 12, color: '#9ca3af', display: 'flex', gap: 12 }}>
          {[['pending_approval','#92400e','#fef9c3'],['confirmed','#14532d','#dcfce7'],['rejected','#7f1d1d','#fee2e2']].map(([k, c, bg]) => (
            <span key={k} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ width: 8, height: 8, borderRadius: 2, background: bg, border: `1px solid ${c}33`, display: 'inline-block' }} />
              {STATUS[k].label}
            </span>
          ))}
        </div>
      </div>

      <div className="cal-dow-header">
        {DAYS_LG.map((d, i) => <div key={d} className="cal-dow">{d}</div>)}
      </div>

      <div className="cal-grid-wrap">
        <div className="cal-grid">
          {cells.map(({ d, ds, otherMonth }, idx) => {
            const apts     = byDate[ds] || [];
            const isToday  = ds === today;
            const isSel    = ds === dayPanel;
            const sorted   = [...apts].sort((a, b) => (a.time || '').localeCompare(b.time || ''));
            const visible  = sorted.slice(0, 3);
            const overflow = sorted.length - visible.length;

            return (
              <div key={`${ds}-${idx}`}
                className={`cal-cell${otherMonth ? ' other-month' : ''}${isToday ? ' is-today' : ''}${isSel ? ' selected' : ''}`}
                onClick={() => !otherMonth && setDayPanel(isSel ? null : ds)}>
                <div className="cell-day">
                  {isToday
                    ? <span className="cell-day-num"><span style={{ background: '#2563eb', color: '#fff', width: 22, height: 22, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 12 }}>{d}</span></span>
                    : <span className="cell-day-num" style={{ color: otherMonth ? '#d1d5db' : '#374151' }}>{d}</span>
                  }
                  {apts.length > 0 && !otherMonth && (
                    <span className="cell-day-count">{apts.length}</span>
                  )}
                </div>
                {!otherMonth && (
                  <div className="cell-apts">
                    {visible.map(apt => (
                      <div key={apt.id}
                        className={`cell-apt ${calClass(apt.status)}`}
                        onClick={e => { e.stopPropagation(); onOpenApt(apt); }}>
                        <Clock size={9} style={{ flexShrink: 0 }} />
                        {apt.time} {apt.patient_name?.split(' ')[0]}
                      </div>
                    ))}
                    {overflow > 0 && <div className="cell-more">+{overflow} more</div>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {dayPanel && (
        <>
          <div className="day-panel-overlay" onClick={() => setDayPanel(null)} />
          <div className="day-panel">
            <div className="dp-hdr">
              <CalendarDays size={16} className="dp-hdr-icon" />
              <span className="dp-title">{fmtDateLong(dayPanel)}</span>
              <button className="dp-close" onClick={() => setDayPanel(null)}><X size={16} /></button>
            </div>
            <div className="dp-body">
              {dayApts.length === 0
                ? <div className="dp-empty">No appointments</div>
                : dayApts.map(apt => (
                    <div className="dp-apt-row" key={apt.id} onClick={() => onOpenApt(apt)}>
                      <div className="dp-apt-time"><Clock size={11} />{apt.time}</div>
                      <div className="dp-apt-name">{apt.patient_name || 'Unknown'}</div>
                      <div className="dp-apt-meta">
                        {apt.phone} ·{' '}
                        {apt.payment_method === 'medical_aid' ? apt.medical_aid || 'Medical Aid' : 'Cash'}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <StatusBadge status={apt.status} />
                        {canManage && apt.status === 'pending_approval' && (
                          <div className="dp-apt-actions" onClick={e => e.stopPropagation()}>
                            <button className="btn-a" disabled={!!actionLoading[apt.id]} onClick={() => act(apt.id, true)}>
                              <Check size={11} /> Approve
                            </button>
                            <button className="btn-r" disabled={!!actionLoading[apt.id]} onClick={() => onReject(apt)}>
                              <X size={11} /> Reject
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))
              }
            </div>
          </div>
        </>
      )}
    </div>
  );
}

const FILTERS = [
  { key: 'all',              label: 'All' },
  { key: 'pending_approval', label: 'Pending' },
  { key: 'confirmed',        label: 'Confirmed' },
  { key: 'rejected',         label: 'Rejected' },
];

// Front desk (admin role) runs this dashboard: approving WhatsApp/website
// requests, bookings, walk-ins and the queue. The doctor sees the same
// appointments read-only, from the Appointments tab of their own page —
// approvals are reception's job, the doctor's is the consultation.
export default function DoctorDashboard({ role }) {
  const canManage = role === 'admin';
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading]           = useState(true);
  const [error, setError]               = useState(null);
  const [view, setView]                 = useState(canManage ? 'today' : 'table');
  const [visitModal, setVisitModal]     = useState(null); // 'booking' | 'walkin' | null
  const [cancelTarget, setCancelTarget] = useState(null);
  const [filter, setFilter]             = useState('all');
  const [search, setSearch]             = useState('');
  const [actionLoading, setActionLoading] = useState({});
  const [autoPilot, setAutoPilot]       = useState(() => localStorage.getItem('autopilot') === 'true');
  const autoProcessed                   = useRef(new Set());
  const [detail, setDetail]             = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [banner, setBanner]             = useState(null);
  const bannerTimer                     = useRef(null);

  const showBanner = useCallback(msg => {
    setBanner(msg);
    clearTimeout(bannerTimer.current);
    bannerTimer.current = setTimeout(() => setBanner(null), 2200);
  }, []);

  useEffect(() => { localStorage.setItem('autopilot', autoPilot); }, [autoPilot]);

  useEffect(() => {
    if (!canManage || !autoPilot || appointments.length === 0) return;
    appointments.filter(a => a.status === 'pending_approval').forEach((apt, i) => {
      if (autoProcessed.current.has(apt.id)) return;
      autoProcessed.current.add(apt.id);
      const conflict = appointments.some(a => a.id !== apt.id && a.date === apt.date && a.time === apt.time && a.status === 'confirmed');
      setTimeout(() => act(apt.id, !conflict), i * 600);
    });
  }, [appointments, autoPilot, canManage]);

  useEffect(() => {
    const q = query(collection(db, 'appointments'), orderBy('created_at', 'desc'));
    return onSnapshot(q,
      snap => { setAppointments(snap.docs.map(d => ({ id: d.id, ...d.data() }))); setLoading(false); },
      ()   => { setError('Failed to load appointments'); setLoading(false); }
    );
  }, []);

  const act = async (id, confirm, rejectionReason) => {
    setActionLoading(s => ({ ...s, [id]: true }));
    try {
      const headers = await getAuthHeader();
      // doctorName is the sign-off on the patient's WhatsApp message;
      // the server records the signed-in staff member as approver.
      await axios.post(`${API_BASE}/confirm-appointment`,
        { appointmentId: id, confirm, doctorName: 'Dr. SG Majeke', rejectionReason: rejectionReason || '' },
        { headers }
      );
      showBanner(confirm ? 'Appointment approved' : 'Appointment rejected');
    } catch (e) {
      showBanner(e.response?.data?.error || 'Action failed');
    } finally {
      setActionLoading(s => ({ ...s, [id]: false }));
      setRejectTarget(null);
    }
  };

  const startReject = apt => setRejectTarget(apt);

  const STATUS_BANNERS = { arrived: 'Checked in', no_show: 'Marked as no-show', cancelled: 'Visit cancelled' };

  // Front-desk status change (arrived / no_show / cancelled). The table and
  // queue update on their own via the Firestore snapshot listener.
  const setVisitStatus = async (apt, status, reason) => {
    setActionLoading(s => ({ ...s, [apt.id]: true }));
    try {
      await staffApi('post', `/appointments/${apt.id}/status`, { status, reason });
      showBanner(STATUS_BANNERS[status]);
    } catch (e) {
      showBanner(e.message);
    } finally {
      setActionLoading(s => ({ ...s, [apt.id]: false }));
      setCancelTarget(null);
    }
  };

  const counts = {
    all:              appointments.length,
    pending_approval: appointments.filter(a => a.status === 'pending_approval').length,
    confirmed:        appointments.filter(a => a.status === 'confirmed').length,
    rejected:         appointments.filter(a => a.status === 'rejected').length,
  };

  const filtered = appointments
    .filter(a => filter === 'all' || a.status === filter)
    .filter(a => {
      if (!search) return true;
      const q = search.toLowerCase();
      return (a.patient_name || '').toLowerCase().includes(q) || (a.phone || '').includes(q);
    });

  const todayFull = new Date().toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

  if (loading) return (
    <>
      <style>{CSS}</style>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', background: '#f3f4f6' }}>
        <Loader2 size={28} color="#2563eb" className="spinner" />
      </div>
    </>
  );

  if (error) return (
    <>
      <style>{CSS}</style>
      <div style={{ padding: 24, color: '#b91c1c', display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
        <AlertCircle size={16} /> {error}
      </div>
    </>
  );

  return (
    <>
      <style>{CSS}</style>

      <div className="wrap">

        {/* Header */}
        <header className="hdr">
          <div className="hdr-brand">
            <Stethoscope size={18} className="hdr-icon" />
            <span className="hdr-name">Dr. SG Majeke</span>
            <span className="hdr-sep">·</span>
            <span className="hdr-sub">General Practitioner</span>
          </div>
          <div className="hdr-right">
            {role && <span className="role-tag">{role === 'doctor' ? 'Doctor' : 'Front desk'}</span>}
            <span className="hdr-date">{todayFull}</span>
            {canManage && <>
            <button className="fd-btn ghost" onClick={() => setVisitModal('walkin')} title="Add walk-in">
              <Footprints size={13} /><span className="fd-label">Walk-in</span>
            </button>
            <button className="fd-btn" onClick={() => setVisitModal('booking')} title="New booking">
              <Plus size={13} /><span className="fd-label">New booking</span>
            </button>
            <button className={`ap-btn${autoPilot ? ' on' : ''}`}
              onClick={() => { if (!autoPilot) autoProcessed.current.clear(); setAutoPilot(p => !p); }}>
              <span className="ap-dot" />
              Auto {autoPilot ? 'On' : 'Off'}
            </button>
            </>}
          </div>
        </header>

        {/* Toolbar */}
        <div className="toolbar">
          {view !== 'today' && <>
          <div className="search-wrap">
            <Search size={13} className="search-icon" />
            <input className="search-input" type="search" placeholder="Search name or phone…"
              value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <div className="filter-pills">
            {FILTERS.map(f => (
              <button key={f.key} className={`pill${filter === f.key ? ' active' : ''}`} onClick={() => setFilter(f.key)}>
                {f.label}
                {counts[f.key] > 0 && <span className="pill-count">{counts[f.key]}</span>}
              </button>
            ))}
          </div>
          </>}
          <div className="view-toggle">
            {canManage && (
              <button className={`view-btn${view === 'today' ? ' active' : ''}`} onClick={() => setView('today')}>
                <Users size={13} /> Today
              </button>
            )}
            <button className={`view-btn${view === 'table' ? ' active' : ''}`} onClick={() => setView('table')}>
              <List size={13} /> List
            </button>
            <button className={`view-btn${view === 'calendar' ? ' active' : ''}`} onClick={() => setView('calendar')}>
              <CalendarDays size={13} /> Calendar
            </button>
          </div>
        </div>

        {/* Table view */}
        {view === 'table' && (
          <div className="table-area">
            <div className="tbl-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Patient</th>
                    <th>Date</th>
                    <th>Time</th>
                    <th>Payment</th>
                    <th>Source</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.length === 0 && (
                    <tr className="empty-row"><td colSpan={7}>No appointments found</td></tr>
                  )}
                  {filtered.map(apt => (
                    <tr key={apt.id} onClick={() => setDetail(apt)}>
                      <td>
                        <div className="td-name">{apt.patient_name || 'Unknown'}</div>
                        <div className="td-phone"><Phone size={10} />{apt.phone}</div>
                        {(apt.reason_for_visit || apt.reason) && (
                          <div className="td-phone" style={{ color: '#6b7280', marginTop: 2 }}>
                            <FileText size={10} />
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 180, display: 'inline-block' }}>
                              {apt.reason_for_visit || apt.reason}
                            </span>
                          </div>
                        )}
                      </td>
                      <td><div className="td-date">{fmtDateShort(apt.date)}</div></td>
                      <td><div className="td-time"><Clock size={11} />{apt.time}</div></td>
                      <td>
                        {apt.payment_method === 'medical_aid' ? (
                          <>
                            <div className="td-pay">{apt.medical_aid || 'Medical Aid'}</div>
                            {apt.medical_plan && <div className="td-pay-sub">{apt.medical_plan}</div>}
                            {apt.membership_number && <div className="td-pay-sub">#{apt.membership_number}</div>}
                          </>
                        ) : <div className="td-pay">Cash</div>}
                      </td>
                      <td><SourceBadge apt={apt} /></td>
                      <td><StatusBadge status={apt.status} /></td>
                      <td onClick={e => e.stopPropagation()}>
                        {canManage && apt.status === 'pending_approval' ? (
                          <div className="action-cell">
                            <button className="btn-a" disabled={!!actionLoading[apt.id]} onClick={() => act(apt.id, true)}>
                              {actionLoading[apt.id] ? <Loader2 size={12} className="spinner" /> : <Check size={12} />}
                              Approve
                            </button>
                            <button className="btn-r" disabled={!!actionLoading[apt.id]} onClick={() => startReject(apt)}>
                              {actionLoading[apt.id] ? <Loader2 size={12} className="spinner" /> : <X size={12} />}
                              Reject
                            </button>
                          </div>
                        ) : <span style={{ color: '#d1d5db', fontSize: 13 }}>—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="mobile-list">
              {filtered.length === 0 && (
                <div style={{ padding: '40px 16px', textAlign: 'center', color: '#d1d5db', fontSize: 13, background: '#fff' }}>
                  No appointments found
                </div>
              )}
              {filtered.map(apt => (
                <div className="m-card" key={apt.id} onClick={() => setDetail(apt)}>
                  <div className="m-card-body">
                    <div className="m-card-name">{apt.patient_name || 'Unknown'}</div>
                    <div className="m-card-meta">
                      <span className="m-card-meta-item"><CalendarDays size={11} />{fmtDateShort(apt.date)}</span>
                      <span className="m-card-meta-item"><Clock size={11} />{apt.time}</span>
                      <span className="m-card-meta-item"><Phone size={11} />{apt.phone}</span>
                      <span className="m-card-meta-item">
                        <CreditCard size={11} />
                        {apt.payment_method === 'medical_aid' ? apt.medical_aid || 'Medical Aid' : 'Cash'}
                      </span>
                    </div>
                    {canManage && apt.status === 'pending_approval' && (
                      <div className="m-card-actions" onClick={e => e.stopPropagation()}>
                        <button className="btn-a" disabled={!!actionLoading[apt.id]} onClick={() => act(apt.id, true)}>
                          <Check size={12} /> Approve
                        </button>
                        <button className="btn-r" disabled={!!actionLoading[apt.id]} onClick={() => startReject(apt)}>
                          <X size={12} /> Reject
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="m-card-right">
                    <StatusBadge status={apt.status} />
                    <SourceBadge apt={apt} short />
                  </div>
                </div>
              ))}
            </div>

            <div className="tbl-footer">{filtered.length} of {appointments.length} appointments</div>
          </div>
        )}

        {/* Today's queue */}
        {view === 'today' && (
          <TodayQueue
            appointments={appointments}
            onOpen={setDetail}
            onStatus={setVisitStatus}
            onCancel={setCancelTarget}
            actionLoading={actionLoading}
          />
        )}

        {/* Calendar view */}
        {view === 'calendar' && (
          <CalendarView
            appointments={appointments}
            canManage={canManage}
            onOpenApt={setDetail}
            onReject={startReject}
            act={act}
            actionLoading={actionLoading}
          />
        )}

      </div>

      {detail && (
        <DetailPane
          apt={detail}
          canManage={canManage}
          loading={!!actionLoading[detail.id]}
          onApprove={() => act(detail.id, true)}
          onReject={() => startReject(detail)}
          onStatus={status => setVisitStatus(detail, status)}
          onCancel={() => setCancelTarget(detail)}
          onClose={() => setDetail(null)}
        />
      )}

      {visitModal && (
        <NewVisitModal
          mode={visitModal}
          onClose={() => setVisitModal(null)}
          onDone={msg => { setVisitModal(null); showBanner(msg); }}
        />
      )}

      {cancelTarget && (
        <CancelVisitModal
          apt={cancelTarget}
          loading={!!actionLoading[cancelTarget.id]}
          onConfirm={reason => { setDetail(null); setVisitStatus(cancelTarget, 'cancelled', reason.trim() || undefined); }}
          onClose={() => setCancelTarget(null)}
        />
      )}

      {rejectTarget && (
        <RejectModal
          apt={rejectTarget}
          loading={!!actionLoading[rejectTarget.id]}
          onConfirm={reason => act(rejectTarget.id, false, reason)}
          onCancel={() => setRejectTarget(null)}
        />
      )}

      {banner && <div className="banner">{banner}</div>}
    </>
  );
}
