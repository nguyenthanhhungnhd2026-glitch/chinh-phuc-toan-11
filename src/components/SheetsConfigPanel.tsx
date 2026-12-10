import React, { useState } from 'react';
import { Check, Copy, Link2, RefreshCw, RotateCcw } from 'lucide-react';
import {
  DEFAULT_URL_API,
  fetchStudentsFromSheet,
  getActiveApiUrl,
  resetCustomApiUrl,
  setCustomApiUrl,
} from '../services/sheetsApi';

interface SheetsConfigPanelProps {
  onUrlUpdated: () => void;
}

const APPS_SCRIPT_CODE = `// Điền ID của 3 file Google Sheets (lấy từ URL .../d/<ID>/edit)
// Lưu ý: Các file phải ở định dạng Google Trang tính (nếu là .xlsx hãy chọn Tệp -> Lưu dưới dạng Google Trang tính)
var ID_LOP_11  = 'THAY_ID_FILE_LOP_11_VAO_DAY';
var ID_KHO_DE  = 'THAY_ID_FILE_KHO_DE_VAO_DAY';
var ID_BAO_CAO = 'THAY_ID_FILE_BAO_CAO_VAO_DAY';

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : '';

  if (action === 'getStudents') {
    var data = SpreadsheetApp.openById(ID_LOP_11).getSheets()[0].getDataRange().getValues();
    return jsonOutput(data);
  }
  if (action === 'getQuestions') {
    var data = SpreadsheetApp.openById(ID_KHO_DE).getSheets()[0].getDataRange().getValues();
    return jsonOutput(data);
  }
  if (action === 'getReports') {
    var data = SpreadsheetApp.openById(ID_BAO_CAO).getSheets()[0].getDataRange().getValues();
    return jsonOutput(data);
  }
  return jsonOutput({ status: 'ok', message: 'Chinh Phuc Toan 11 API' });
}

function doPost(e) {
  var body = JSON.parse(e.postData.contents);

  if (body.type === 'saveResult') {
    SpreadsheetApp.openById(ID_BAO_CAO).getSheets()[0].appendRow(body.row);
    return jsonOutput({ status: 'success' });
  }
  if (body.type === 'addQuestion') {
    SpreadsheetApp.openById(ID_KHO_DE).getSheets()[0].appendRow(body.row);
    return jsonOutput({ status: 'success' });
  }
  return jsonOutput({ status: 'error', message: 'Unknown type' });
}

function jsonOutput(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}`;

export const SheetsConfigPanel: React.FC<SheetsConfigPanelProps> = ({ onUrlUpdated }) => {
  const [urlInput, setUrlInput] = useState(getActiveApiUrl());
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const handleTestAndSave = async () => {
    setTesting(true);
    setStatus(null);
    try {
      const resolved = setCustomApiUrl(urlInput);
      setUrlInput(resolved);
      const students = await fetchStudentsFromSheet(resolved);
      setStatus({
        type: 'ok',
        msg: `Kết nối thành công! Đã đọc được ${students.length} học sinh từ Google Sheets.`,
      });
      onUrlUpdated();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Kết nối thất bại.';
      setStatus({ type: 'err', msg });
    } finally {
      setTesting(false);
    }
  };

  const handleReset = () => {
    const def = resetCustomApiUrl();
    setUrlInput(def);
    setStatus(null);
    onUrlUpdated();
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_CODE);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <Link2 className="h-4 w-4 text-blue-700" />
          <h3 className="text-sm font-bold text-slate-900">Cấu hình Web App URL Google Sheets</h3>
        </div>
        {urlInput !== DEFAULT_URL_API && (
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Mặc định</span>
          </button>
        )}
      </div>

      <div className="space-y-3">
        <div>
          <label htmlFor="sheets-url-input" className="mb-1 block text-xs font-semibold text-slate-700">
            Web App URL (/exec) hoặc Deployment ID (AKfycb...)
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="sheets-url-input"
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleTestAndSave();
                }
              }}
              placeholder="https://script.google.com/macros/s/AKfycb.../exec"
              className="h-10 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
            />
            <button
              type="button"
              onClick={() => void handleTestAndSave()}
              disabled={testing}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 text-xs font-bold text-white hover:bg-blue-800 disabled:bg-slate-300 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${testing ? 'animate-spin' : ''}`} />
              <span>{testing ? 'Đang kiểm tra...' : 'Kiểm tra & Lưu'}</span>
            </button>
          </div>
        </div>

        {status && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              status.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-rose-200 bg-rose-50 text-rose-900'
            }`}
          >
            {status.msg}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 space-y-2">
        <p className="font-bold text-slate-900">Cách bật quyền truy cập công khai trên Google Apps Script:</p>
        <ol className="list-decimal space-y-1 pl-4">
          <li>Mở Google Sheets &rarr; <strong>Tiện ích mở rộng</strong> &rarr; <strong>Apps Script</strong>.</li>
          <li>Bấm <strong>Triển khai (Deploy)</strong> &rarr; <strong>Quản lý các bản triển khai</strong> (hoặc <strong>Tạo triển khai mới</strong>).</li>
          <li>Chọn loại <strong>Ứng dụng web (Web App)</strong>, Thực thi dưới dạng: <strong>Tôi (Me)</strong>, Người có quyền truy cập: <strong>Bất kỳ ai (Anyone)</strong>.</li>
          <li>Bấm Triển khai, cấp quyền và dán URL <span className="font-mono">/exec</span> vừa nhận vào ô trên.</li>
        </ol>

        <div className="pt-1">
          <div className="mb-1 flex items-center justify-between">
            <span className="font-semibold text-slate-800">Mã mẫu Apps Script (Code.gs) chuẩn 5 tác vụ:</span>
            <button
              type="button"
              onClick={() => void handleCopyCode()}
              className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
            >
              {copiedCode ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
              <span>{copiedCode ? 'Đã chép mã' : 'Sao chép Code.gs'}</span>
            </button>
          </div>
          <pre className="max-h-36 overflow-auto rounded-lg border border-slate-200 bg-white p-2.5 font-mono text-[11px] text-slate-800">
            {APPS_SCRIPT_CODE}
          </pre>
        </div>
      </div>
    </div>
  );
};
