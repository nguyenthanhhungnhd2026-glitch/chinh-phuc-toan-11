import type {
  AiGapAnalysis,
  AnalyzeGapsRequest,
  AnswerLetter,
  QuestionRecord,
  ReportRecord,
  StudentRecord,
} from '../types/quiz';

export const DEFAULT_DEPLOYMENT_ID =
  'AKfycbzpcLJ1jQDGbObQTgLDQxHhxpnB_wXaRGrh_GW2XLApIBafpWE42BK_W3UUQzacAKF8kg';

export const DEFAULT_URL_API = `https://script.google.com/macros/s/${DEFAULT_DEPLOYMENT_ID}/exec`;

const LS_API_URL_KEY = 'toan11_sheets_api_url_v4';

export function resolveAppsScriptUrl(input: string): string {
  const trimmed = String(input || '').trim();
  if (!trimmed) return DEFAULT_URL_API;
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  const cleanId = trimmed.replace(/^\/+|\/+$/g, '');
  return `https://script.google.com/macros/s/${cleanId}/exec`;
}

export function getActiveApiUrl(): string {
  try {
    const saved = localStorage.getItem(LS_API_URL_KEY);
    if (saved && saved.trim()) {
      return resolveAppsScriptUrl(saved);
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_URL_API;
}

export function setCustomApiUrl(input: string): string {
  const resolved = resolveAppsScriptUrl(input);
  try {
    localStorage.setItem(LS_API_URL_KEY, resolved);
  } catch {
    // ignore
  }
  return resolved;
}

export function resetCustomApiUrl(): string {
  try {
    localStorage.removeItem(LS_API_URL_KEY);
  } catch {
    // ignore
  }
  return DEFAULT_URL_API;
}

export const URL_API = DEFAULT_URL_API;

const LETTERS: AnswerLetter[] = ['A', 'B', 'C', 'D'];

async function parseJsonResponse(res: Response, actionLabel: string): Promise<unknown> {
  const raw = await res.text();
  if (!res.ok) {
    throw new Error(
      `Google Sheets API (${actionLabel}) trả về mã lỗi HTTP ${res.status}. Kiểm tra lại quyền truy cập Web App.`,
    );
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<html') || trimmed.startsWith('<HTML')) {
    if (trimmed.includes('accounts.google.com') || res.url.includes('accounts.google.com')) {
      throw new Error(
        `Google Apps Script (${actionLabel}) đang yêu cầu đăng nhập Google. Trong phần Triển khai Web App, hãy chọn Thực thi với tư cách "Tôi" và Quyền truy cập là "Bất kỳ ai (Anyone)".`,
      );
    }
    const cleanBody = trimmed
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const scriptErrorMatch = cleanBody.match(
      /((?:ReferenceError|TypeError|SyntaxError|Error|Exception):[^]+?)(?:$)/i,
    );
    const extractedError = scriptErrorMatch ? scriptErrorMatch[1].trim().slice(0, 260) : '';
    if (extractedError) {
      throw new Error(
        `Lỗi bên trong Google Apps Script (${actionLabel}): "${extractedError}". Kiểm tra lại ID file Google Sheets và đảm bảo file Kho đề đã được lưu ở định dạng Google Trang tính chuẩn (không phải .xlsx/.csv).`,
      );
    }
    throw new Error(
      `Google Apps Script (${actionLabel}) trả về trang HTML thay vì JSON. Hãy kiểm tra URL Web App (/exec) và chế độ chia sẻ "Bất kỳ ai (Anyone)".`,
    );
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    throw new Error(`Dữ liệu từ Google Sheets (${actionLabel}) không đúng định dạng JSON.`);
  }
}

async function requestSheetsWithFallback(
  targetUrl: string,
  method: 'GET' | 'POST',
  actionLabel: string,
  bodyPayload?: string,
): Promise<unknown> {
  try {
    const res = await fetch(targetUrl, {
      method,
      headers: method === 'POST' ? { 'Content-Type': 'text/plain;charset=utf-8' } : undefined,
      body: method === 'POST' ? bodyPayload : undefined,
      redirect: 'follow',
    });
    return await parseJsonResponse(res, actionLabel);
  } catch (directErr: unknown) {
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      try {
        const proxyRes = await fetch('/api/sheets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ targetUrl, method, bodyPayload }),
        });
        const rawProxyText = await proxyRes.text();
        let proxyData: { ok?: boolean; data?: unknown; error?: string } | null = null;
        try {
          proxyData = rawProxyText
            ? (JSON.parse(rawProxyText) as { ok?: boolean; data?: unknown; error?: string })
            : null;
        } catch {
          throw new Error(
            `Không kết nối được máy chủ trung gian Google Sheets (HTTP ${proxyRes.status}). Hãy tải lại trang hoặc kiểm tra cấu hình Apps Script.`,
          );
        }
        if (!proxyRes.ok) {
          throw new Error(proxyData?.error || `Lỗi kết nối Google Sheets (${actionLabel}).`);
        }
        return proxyData?.data ?? null;
      } catch (proxyErr: unknown) {
        if (proxyErr instanceof Error) throw proxyErr;
      }
    }
    throw directErr;
  }
}

function unwrapArrayPayload(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const candidateKeys = ['data', 'rows', 'items', 'students', 'questions', 'reports', 'result', 'values'];
    for (const k of candidateKeys) {
      if (Array.isArray(obj[k])) return obj[k] as unknown[];
    }
  }
  return [];
}

function pickField(obj: Record<string, unknown>, keys: string[]): string {
  const lowerMap = new Map<string, unknown>();
  for (const [k, v] of Object.entries(obj)) {
    lowerMap.set(k.trim().toLowerCase(), v);
  }
  for (const key of keys) {
    const exact = obj[key];
    if (exact !== undefined && exact !== null && String(exact).trim() !== '') {
      return String(exact).trim();
    }
    const lower = lowerMap.get(key.toLowerCase());
    if (lower !== undefined && lower !== null && String(lower).trim() !== '') {
      return String(lower).trim();
    }
  }
  return '';
}

function isStudentHeaderRow(cells: unknown[]): boolean {
  const c0 = String(cells[0] ?? '').trim().toLowerCase();
  const c1 = String(cells[1] ?? '').trim().toLowerCase();
  const c2 = String(cells[2] ?? '').trim().toLowerCase();
  return (
    /^(lớp|lop|class|stt|mã|ma|id|sbd|họ và tên|họ tên|ho ten|tên|full name|name)$/.test(c0) ||
    /^(họ tên|họ và tên|ho ten|tên|full name|name|mã|ma|lớp|lop|class)$/.test(c1) ||
    /^(họ tên|họ và tên|ho ten|lớp|lop|class)$/.test(c2)
  );
}

function isQuestionHeaderRow(cells: unknown[]): boolean {
  const normalized = cells.map((c) => String(c ?? '').trim().toLowerCase());
  const hasQuestionCol = normalized.some((h) =>
    /^(nội dung|nội dung câu hỏi|câu hỏi|question|đề bài)$/.test(h),
  );
  const hasOptionOrCode = normalized.some((h) =>
    /^(mã câu|đáp án a|phương án a|đáp án đúng|chuyên đề|chương \/ chuyên đề)$/.test(h),
  );
  if (hasQuestionCol && hasOptionOrCode) return true;
  const c0 = normalized[0] ?? '';
  const c1 = normalized[1] ?? '';
  const c5 = normalized[5] ?? '';
  const c6 = normalized[6] ?? '';
  const firstColHeader = /^(nội dung|câu hỏi|question|đề bài|mã câu|stt)/.test(c0);
  const answerColHeader =
    /^(đáp án a|phương án a|a)$/.test(c1) ||
    /^(đáp án đúng|đáp án|answer|correct)/.test(c5) ||
    /^(chuyên đề|topic|chương)/.test(c6);
  return firstColHeader && answerColHeader;
}

function isReportHeaderRow(cells: unknown[]): boolean {
  const normalized = cells.map((c) => String(c ?? '').trim().toLowerCase());
  const c0 = normalized[0] ?? '';
  const c1 = normalized[1] ?? '';
  const c2 = normalized[2] ?? '';
  const c3 = normalized[3] ?? '';
  const legacyHeader =
    /^(thời gian|time|timestamp|ngày)/.test(c0) &&
    (/^(lớp|lop|class)/.test(c1) || /^(điểm|diem|score)/.test(c3));
  const standard6ColHeader =
    /^(họ và tên|họ tên|ho ten|tên|full name|name)/.test(c0) &&
    /^(lớp|lop|class)/.test(c1) &&
    (/^(thời gian|ngày)/.test(c2) || /^(điểm|score)/.test(c3));
  return legacyHeader || standard6ColHeader;
}

export function normalizeStudentsResponse(payload: unknown): StudentRecord[] {
  const results: StudentRecord[] = [];
  const seen = new Set<string>();

  const pushUnique = (className: string, fullName: string, studentCode?: string) => {
    const cls = className.trim() || '11';
    const name = fullName.trim();
    const code = studentCode ? studentCode.trim() : '';
    if (!name) return;
    const key = `${cls.toLowerCase()}|${code.toLowerCase()}|${name.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      results.push({
        ...(code ? { studentCode: code } : {}),
        className: cls,
        fullName: name,
      });
    }
  };

  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    const obj = payload as Record<string, unknown>;
    const unwrapped = unwrapArrayPayload(payload);
    if (unwrapped.length === 0) {
      for (const [k, v] of Object.entries(obj)) {
        if (Array.isArray(v) && !['status', 'message', 'error'].includes(k.toLowerCase())) {
          for (const item of v) {
            if (typeof item === 'string') {
              pushUnique(k, item);
            } else if (item && typeof item === 'object') {
              const rec = item as Record<string, unknown>;
              const name = pickField(rec, ['hoTen', 'name', 'fullName', 'ten', 'Họ tên', 'Họ và tên', 'Họ và Tên']);
              const code = pickField(rec, ['studentCode', 'maHS', 'ma', 'code', 'id', 'sbd', 'Mã HS', 'Mã học sinh']);
              pushUnique(k, name, code);
            }
          }
        }
      }
      if (results.length > 0) return results;
    }
  }

  const rows = unwrapArrayPayload(payload);
  if (rows.length === 0) return [];

  if (Array.isArray(rows[0])) {
    const startIdx = isStudentHeaderRow(rows[0] as unknown[]) ? 1 : 0;
    let classCol = 1;
    let nameCol = 0;
    let codeCol = -1;
    if (startIdx === 1) {
      const header = (rows[0] as unknown[]).map((h) => String(h ?? '').trim().toLowerCase());
      const cIdx = header.findIndex((h) => h.includes('lớp') || h.includes('lop') || h.includes('class'));
      const nIdx = header.findIndex((h) => h.includes('tên') || h.includes('ten') || h.includes('name'));
      const codeIdx = header.findIndex(
        (h) => h.includes('mã') || h.includes('ma ') || h === 'ma' || h.includes('code') || h.includes('sbd'),
      );
      classCol = cIdx;
      if (nIdx >= 0) nameCol = nIdx;
      if (codeIdx >= 0) codeCol = codeIdx;
    } else if ((rows[0] as unknown[]).length >= 3) {
      const r0 = rows[0] as unknown[];
      if (/^1[0-2][a-zA-Z0-9]+$/.test(String(r0[1] ?? '').trim())) {
        codeCol = 0;
        classCol = 1;
        nameCol = 2;
      } else if (/^1[0-2][a-zA-Z0-9]+$/.test(String(r0[2] ?? '').trim())) {
        codeCol = 0;
        nameCol = 1;
        classCol = 2;
      }
    } else if (/^1[0-2][a-zA-Z0-9]+$/.test(String((rows[0] as unknown[])[0] ?? '').trim())) {
      classCol = 0;
      nameCol = 1;
    }
    for (let i = startIdx; i < rows.length; i++) {
      const row = rows[i];
      if (!Array.isArray(row)) continue;
      const clsVal = classCol >= 0 ? String(row[classCol] ?? '') : '11';
      const nameVal = String(row[nameCol] ?? '');
      const codeVal = codeCol >= 0 ? String(row[codeCol] ?? '') : '';
      pushUnique(clsVal, nameVal, codeVal);
    }
    return results;
  }

  for (const item of rows) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const cls = pickField(rec, ['className', 'class', 'lop', 'Lớp', 'Lop']);
    const name = pickField(rec, ['fullName', 'name', 'hoTen', 'ten', 'Họ tên', 'Họ và tên', 'Họ và Tên', 'HoTen']);
    const code = pickField(rec, ['studentCode', 'maHS', 'ma', 'code', 'id', 'sbd', 'Mã HS', 'Mã học sinh', 'MaHS']);
    pushUnique(cls, name, code);
  }
  return results;
}

function resolveCorrectIndex(rawAns: string, options: string[]): number {
  const ans = rawAns.trim();
  const upper = ans.toUpperCase();
  const letterIdx = LETTERS.indexOf(upper as AnswerLetter);
  if (letterIdx >= 0) return letterIdx;

  const prefixMatch = upper.match(/^(?:ĐÁP ÁN\s*)?([A-D])(?:\s*\([^)]*\)|[.)\s]|$)/);
  if (prefixMatch) {
    const idx = LETTERS.indexOf(prefixMatch[1] as AnswerLetter);
    if (idx >= 0) return idx;
  }

  if (/^[0-3]$/.test(ans)) return Number(ans);
  if (/^[1-4]$/.test(ans)) return Number(ans) - 1;

  const exactOptIdx = options.findIndex((o) => o.trim().toLowerCase() === ans.toLowerCase());
  return exactOptIdx >= 0 ? exactOptIdx : 0;
}

function buildQuestionRecord(params: {
  id: string;
  index: number;
  qText: string;
  optA: string;
  optB: string;
  optC: string;
  optD: string;
  rawAns: string;
  topic: string;
  chapter?: string;
  level?: string;
  explain?: string;
}): QuestionRecord | null {
  const qText = params.qText.trim();
  if (!qText) return null;

  const optA = params.optA.trim();
  const optB = params.optB.trim();
  const optC = params.optC.trim();
  const optD = params.optD.trim();
  const rawAns = params.rawAns.trim();

  // Short-answer question (no options A/B/C/D)
  if (!optA && !optB && !optC && !optD) {
    if (!rawAns) return null;
    return {
      id: params.id,
      index: params.index,
      questionType: 'short_answer',
      question: qText,
      options: [],
      correctIndex: 0,
      correctLetter: 'A',
      correctText: rawAns,
      topic: params.topic.trim() || 'Kiến thức Toán 11 tổng hợp',
      chapter: params.chapter?.trim() || undefined,
      level: params.level?.trim() || undefined,
      explain: params.explain?.trim() || undefined,
    };
  }

  const options = optC || optD ? [optA || 'Phương án A', optB || 'Phương án B', optC || 'Phương án C', optD || 'Phương án D'] : [optA || 'Đúng', optB || 'Sai'];
  const correctIndex = Math.min(options.length - 1, Math.max(0, resolveCorrectIndex(rawAns, options)));

  return {
    id: params.id,
    index: params.index,
    questionType: 'mcq',
    question: qText,
    options,
    correctIndex,
    correctLetter: LETTERS[correctIndex] || 'A',
    topic: params.topic.trim() || 'Kiến thức Toán 11 tổng hợp',
    chapter: params.chapter?.trim() || undefined,
    level: params.level?.trim() || undefined,
    explain: params.explain?.trim() || undefined,
  };
}

export function normalizeQuestionsResponse(payload: unknown): QuestionRecord[] {
  const rows = unwrapArrayPayload(payload);
  const questions: QuestionRecord[] = [];

  if (rows.length === 0) return [];

  if (Array.isArray(rows[0])) {
    const headerRow = rows[0] as unknown[];
    const hasHeader = isQuestionHeaderRow(headerRow);
    const startIdx = hasHeader ? 1 : 0;

    // Detect 11-col schema by header OR column count >= 10
    let colIdx = {
      id: -1,
      chapter: -1,
      topic: 6,
      level: -1,
      question: 0,
      optA: 1,
      optB: 2,
      optC: 3,
      optD: 4,
      answer: 5,
      explain: 7,
    };

    if (hasHeader) {
      const h = headerRow.map((cell) => String(cell ?? '').trim().toLowerCase());
      const findCol = (re: RegExp) => h.findIndex((s) => re.test(s));
      const idI = findCol(/^(mã câu|mã|id)$/);
      const chapI = findCol(/chương/);
      const skillI = findCol(/(dạng bài|kỹ năng)/);
      const topicI = skillI >= 0 ? skillI : findCol(/^(chuyên đề|topic)/);
      const lvlI = findCol(/mức độ/);
      const qI = findCol(/(nội dung|câu hỏi|question|đề bài)/);
      const aI = findCol(/(đáp án a|phương án a|^a$)/);
      const bI = findCol(/(đáp án b|phương án b|^b$)/);
      const cI = findCol(/(đáp án c|phương án c|^c$)/);
      const dI = findCol(/(đáp án d|phương án d|^d$)/);
      const exactAnsI = findCol(/(đáp án đúng|answer|correct)/);
      const ansI = exactAnsI >= 0 ? exactAnsI : findCol(/^đáp án$/);
      const expI = findCol(/(lời giải|giải thích|explain)/);

      if (qI >= 0 && aI >= 0 && ansI >= 0) {
        colIdx = {
          id: idI,
          chapter: chapI,
          topic: topicI >= 0 ? topicI : chapI >= 0 ? chapI : 6,
          level: lvlI,
          question: qI,
          optA: aI,
          optB: bI >= 0 ? bI : aI + 1,
          optC: cI >= 0 ? cI : aI + 2,
          optD: dI >= 0 ? dI : aI + 3,
          answer: ansI,
          explain: expI,
        };
      }
    } else if (headerRow.length >= 10) {
      // Standard 11-column CSV order without header
      colIdx = {
        id: 0,
        chapter: 1,
        topic: 2,
        level: 3,
        question: 4,
        optA: 5,
        optB: 6,
        optC: 7,
        optD: 8,
        answer: 9,
        explain: 10,
      };
    }

    for (let i = startIdx; i < rows.length; i++) {
      const row = rows[i] as unknown[];
      if (!Array.isArray(row)) continue;

      let qId = colIdx.id >= 0 ? String(row[colIdx.id] ?? '').trim() : '';
      let qText = String(row[colIdx.question] ?? '').trim();
      let optA = String(row[colIdx.optA] ?? '').trim();
      let optB = String(row[colIdx.optB] ?? '').trim();
      let optC = String(row[colIdx.optC] ?? '').trim();
      let optD = String(row[colIdx.optD] ?? '').trim();
      let rawAns = String(row[colIdx.answer] ?? '').trim();
      let topic = colIdx.topic >= 0 ? String(row[colIdx.topic] ?? '').trim() : '';
      const chapter = colIdx.chapter >= 0 ? String(row[colIdx.chapter] ?? '').trim() : '';
      const level = colIdx.level >= 0 ? String(row[colIdx.level] ?? '').trim() : '';
      let explain = colIdx.explain >= 0 ? String(row[colIdx.explain] ?? '').trim() : '';

      // Support 8-col [ID, Nội_dung, A, B, C, D, Đáp_án, Chuyên_đề] without header
      if (!hasHeader && headerRow.length >= 8 && headerRow.length < 10 && /^(q|c\d+_q|cau)\w*$/i.test(qText) && String(row[1] ?? '').length > 10) {
        qId = qText;
        qText = String(row[1] ?? '').trim();
        optA = String(row[2] ?? '').trim();
        optB = String(row[3] ?? '').trim();
        optC = String(row[4] ?? '').trim();
        optD = String(row[5] ?? '').trim();
        rawAns = String(row[6] ?? '').trim();
        topic = String(row[7] ?? '').trim();
        explain = String(row[8] ?? '').trim();
      }

      const built = buildQuestionRecord({
        id: qId || `gs_q_${questions.length + 1}`,
        index: questions.length + 1,
        qText,
        optA,
        optB,
        optC,
        optD,
        rawAns,
        topic: topic || chapter,
        chapter,
        level,
        explain,
      });
      if (built) questions.push(built);
    }
    return questions;
  }

  for (const item of rows) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const qText = pickField(rec, [
      'question',
      'noiDung',
      'content',
      'q',
      'NoiDung',
      'Nội dung',
      'Nội dung câu hỏi',
      'CauHoi',
    ]);
    if (!qText) continue;

    let optA = '';
    let optB = '';
    let optC = '';
    let optD = '';
    if (Array.isArray(rec.options)) {
      optA = String(rec.options[0] ?? '');
      optB = String(rec.options[1] ?? '');
      optC = String(rec.options[2] ?? '');
      optD = String(rec.options[3] ?? '');
    } else {
      optA = pickField(rec, ['a', 'A', 'optA', 'optionA', 'dapAnA', 'Đáp án A']);
      optB = pickField(rec, ['b', 'B', 'optB', 'optionB', 'dapAnB', 'Đáp án B']);
      optC = pickField(rec, ['c', 'C', 'optC', 'optionC', 'dapAnC', 'Đáp án C']);
      optD = pickField(rec, ['d', 'D', 'optD', 'optionD', 'dapAnD', 'Đáp án D']);
    }

    const rawAns = pickField(rec, [
      'correctLetter',
      'correct',
      'answer',
      'ans',
      'dapAnDung',
      'dapAn',
      'right',
      'Đáp án đúng',
      'DapAnDung',
    ]);
    const topic = pickField(rec, [
      'skill',
      'dangBai',
      'Dạng bài / Kỹ năng cụ thể',
      'topic',
      'chuyenDe',
      'Chuyên đề',
      'Chuyên đề kiến thức',
      'ChuyenDe',
      'chapter',
      'Chương / Chuyên đề',
    ]);
    const chapter = pickField(rec, ['chapter', 'chuong', 'Chương / Chuyên đề']);
    const level = pickField(rec, ['level', 'mucDo', 'Mức độ']);
    const explain = pickField(rec, ['explain', 'loiGiai', 'giaiThich', 'Lời giải', 'Lời giải chi tiết']);

    const built = buildQuestionRecord({
      id: pickField(rec, ['id', 'maCau', 'Mã câu']) || `gs_q_${questions.length + 1}`,
      index: questions.length + 1,
      qText,
      optA,
      optB,
      optC,
      optD,
      rawAns,
      topic: topic || chapter,
      chapter,
      level,
      explain,
    });
    if (built) questions.push(built);
  }
  return questions;
}

function parseListString(raw: string): string[] {
  const s = raw.trim();
  if (!s || /^(không có|chưa ghi nhận câu sai|none|0|--|-|đạt 100%|không)$/i.test(s)) return [];
  return s
    .split(/[;\n|]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function parseTimestamp(dateStr: string): number {
  const t = Date.parse(dateStr);
  if (!Number.isNaN(t)) return t;
  // Support dd/mm/yyyy HH:mm (with optional duration suffix like "(01:35)")
  const m = dateStr.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{1,2}))?/);
  if (m) {
    return new Date(
      Number(m[3]),
      Number(m[2]) - 1,
      Number(m[1]),
      Number(m[4] || 0),
      Number(m[5] || 0),
    ).getTime();
  }
  return 0;
}

function parseNumericScore(raw: unknown): number {
  if (typeof raw === 'number' && !Number.isNaN(raw)) return raw;
  const match = String(raw ?? '').replace(',', '.').match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

export function normalizeReportsResponse(payload: unknown): ReportRecord[] {
  const rows = unwrapArrayPayload(payload);
  const reports: ReportRecord[] = [];
  if (rows.length === 0) return [];

  if (Array.isArray(rows[0])) {
    const headerRow = rows[0] as unknown[];
    const hasHeader = isReportHeaderRow(headerRow);
    const startIdx = hasHeader ? 1 : 0;

    // Detect legacy [submittedAt, className, fullName, score, wrongQuestions, gaps]
    // vs current 6-col [fullName, className, submittedAt, score, correctSummary, gaps]
    let colMap = {
      fullName: 0,
      className: 1,
      submittedAt: 2,
      score: 3,
      summary: 4,
      gaps: 5,
    };

    if (hasHeader) {
      const h = headerRow.map((c) => String(c ?? '').trim().toLowerCase());
      const nameI = h.findIndex((s) => /^(họ và tên|họ tên|ho ten|tên|full name|name)/.test(s));
      const clsI = h.findIndex((s) => /^(lớp|lop|class)/.test(s));
      const timeI = h.findIndex((s) => /^(thời gian|time|timestamp|ngày)/.test(s));
      const scoreI = h.findIndex((s) => /^(điểm|diem|score)/.test(s));
      const sumI = h.findIndex((s) => /^(số câu đúng|danh sách câu sai|câu sai|tỷ lệ)/.test(s));
      const gapI = h.findIndex((s) => /^(lỗ hổng|kiến thức)/.test(s));
      if (nameI >= 0 || timeI >= 0) {
        colMap = {
          fullName: nameI >= 0 ? nameI : 0,
          className: clsI >= 0 ? clsI : 1,
          submittedAt: timeI >= 0 ? timeI : 2,
          score: scoreI >= 0 ? scoreI : 3,
          summary: sumI >= 0 ? sumI : 4,
          gaps: gapI >= 0 ? gapI : 5,
        };
      }
    } else if (/^\d{1,2}\/\d{1,2}\/\d{4}/.test(String(headerRow[0] ?? '').trim())) {
      // Heuristic without header: legacy format starts with dd/mm/yyyy
      colMap = {
        submittedAt: 0,
        className: 1,
        fullName: 2,
        score: 3,
        summary: 4,
        gaps: 5,
      };
    }

    for (let i = startIdx; i < rows.length; i++) {
      const row = rows[i] as unknown[];
      if (!Array.isArray(row) || row.length < 4) continue;
      const fullName = String(row[colMap.fullName] ?? '').trim();
      const className = String(row[colMap.className] ?? '').trim();
      const submittedAt = String(row[colMap.submittedAt] ?? '').trim();
      const rawScoreStr = String(row[colMap.score] ?? '').trim();
      const summaryText = String(row[colMap.summary] ?? '').trim();
      const knowledgeGapsText = String(row[colMap.gaps] ?? '').trim();

      if (!fullName && !className) continue;
      // Skip pre-populated student rows that have not submitted an exam yet
      if (!submittedAt && !rawScoreStr && !summaryText && !knowledgeGapsText) continue;

      const score = parseNumericScore(row[colMap.score]);
      reports.push({
        id: `rep_${i}_${submittedAt}_${fullName}`,
        submittedAt: submittedAt || 'Chưa rõ thời gian',
        submittedTimestamp: parseTimestamp(submittedAt),
        className: className || 'Chưa rõ',
        fullName: fullName || 'Chưa rõ',
        score,
        correctSummaryText: summaryText || '--',
        wrongQuestions: parseListString(summaryText),
        wrongQuestionsText: summaryText || 'Không có',
        missedTopics: parseListString(knowledgeGapsText),
        knowledgeGapsText: knowledgeGapsText || 'Chưa ghi nhận câu sai',
      });
    }
    return reports;
  }

  rows.forEach((item, i) => {
    if (!item || typeof item !== 'object') return;
    const rec = item as Record<string, unknown>;
    const submittedAt = pickField(rec, ['submittedAt', 'time', 'timestamp', 'thoiGian', 'Thời gian làm bài', 'Thời gian nộp', 'Thời gian']);
    const className = pickField(rec, ['className', 'class', 'lop', 'Lớp']);
    const fullName = pickField(rec, ['fullName', 'name', 'hoTen', 'Họ tên', 'Họ và tên']);
    const rawScoreVal = rec.score ?? rec.diem ?? rec['Điểm số'] ?? rec['Điểm'];
    const summaryText = pickField(rec, [
      'correctSummary',
      'soCauDung',
      'Số câu đúng',
      'wrongQuestions',
      'cauSai',
      'danhSachCauSai',
      'Danh sách câu sai',
      'Câu sai',
    ]);
    const knowledgeGapsText = pickField(rec, [
      'knowledgeGaps',
      'kienThucBiHong',
      'loHong',
      'Lỗ hổng kiến thức cần khắc phục',
      'Kiến thức bị hổng',
      'Lỗ hổng kiến thức',
    ]);

    if (!fullName && !className) return;
    if (!submittedAt && (rawScoreVal === undefined || String(rawScoreVal).trim() === '') && !summaryText && !knowledgeGapsText) {
      return;
    }

    const score = parseNumericScore(rawScoreVal ?? 0);
    reports.push({
      id: `rep_${i}_${submittedAt}_${fullName}`,
      submittedAt: submittedAt || 'Chưa rõ thời gian',
      submittedTimestamp: parseTimestamp(submittedAt),
      className: className || 'Chưa rõ',
      fullName: fullName || 'Chưa rõ',
      score,
      correctSummaryText: summaryText || '--',
      wrongQuestions: parseListString(summaryText),
      wrongQuestionsText: summaryText || 'Không có',
      missedTopics: parseListString(knowledgeGapsText),
      knowledgeGapsText: knowledgeGapsText || 'Chưa ghi nhận câu sai',
    });
  });

  return reports;
}

export function parseCsvToMatrix(csvText: string): string[][] {
  const clean = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export async function fetchAttachedQuestionBank(limit = 20): Promise<QuestionRecord[]> {
  const res = await fetch('/assets/aistudio/kho_de_toan11_kntt_hk1_c0cbc857.csv');
  if (!res.ok) {
    throw new Error('Không tìm thấy file kho đề CSV đính kèm.');
  }
  const csvText = await res.text();
  const matrix = parseCsvToMatrix(csvText);
  const all = normalizeQuestionsResponse(matrix);
  if (limit > 0 && all.length > limit) {
    const shuffled = [...all];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled.slice(0, limit).map((q, idx) => ({ ...q, index: idx + 1 }));
  }
  return all;
}

export async function fetchStudentsFromSheet(customUrl?: string): Promise<StudentRecord[]> {
  const baseUrl = customUrl ? resolveAppsScriptUrl(customUrl) : getActiveApiUrl();
  const payload = await requestSheetsWithFallback(`${baseUrl}?action=getStudents`, 'GET', 'getStudents');
  return normalizeStudentsResponse(payload);
}

export async function fetchQuestionsFromSheet(customUrl?: string): Promise<QuestionRecord[]> {
  const baseUrl = customUrl ? resolveAppsScriptUrl(customUrl) : getActiveApiUrl();
  const payload = await requestSheetsWithFallback(`${baseUrl}?action=getQuestions`, 'GET', 'getQuestions');
  return normalizeQuestionsResponse(payload);
}

export async function fetchReportsFromSheet(customUrl?: string): Promise<ReportRecord[]> {
  const baseUrl = customUrl ? resolveAppsScriptUrl(customUrl) : getActiveApiUrl();
  const payload = await requestSheetsWithFallback(`${baseUrl}?action=getReports`, 'GET', 'getReports');
  return normalizeReportsResponse(payload);
}

/**
 * Row format (6 columns):
 * [Họ và tên, Lớp, Ngày giờ nộp kèm thời gian làm, Điểm số, Số câu đúng kèm tỷ lệ, Lỗ hổng kiến thức cần khắc phục]
 */
export async function saveResultToSheet(
  row: [string, string, string, number, string, string],
): Promise<unknown> {
  const baseUrl = getActiveApiUrl();
  return requestSheetsWithFallback(
    baseUrl,
    'POST',
    'saveResult',
    JSON.stringify({
      type: 'saveResult',
      row,
    }),
  );
}

export async function addQuestionToSheet(
  row: [string, string, string, string, string, AnswerLetter, string],
): Promise<unknown> {
  const baseUrl = getActiveApiUrl();
  return requestSheetsWithFallback(
    baseUrl,
    'POST',
    'addQuestion',
    JSON.stringify({
      type: 'addQuestion',
      row,
    }),
  );
}

export async function analyzeClassGapsWithAI(
  payload: AnalyzeGapsRequest,
): Promise<{ analysis: AiGapAnalysis; generatedAt: string }> {
  const res = await fetch('/api/analyze-gaps', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as {
    analysis?: AiGapAnalysis;
    generatedAt?: string;
    error?: string;
  };
  if (!res.ok || !data.analysis) {
    throw new Error(data.error || `Lỗi máy chủ AI (HTTP ${res.status}).`);
  }
  return {
    analysis: data.analysis,
    generatedAt: data.generatedAt || new Date().toISOString(),
  };
}

export async function generateAiQuestions(
  count = 12,
  topicFocus?: string,
): Promise<QuestionRecord[]> {
  const res = await fetch('/api/generate-questions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ count, topicFocus }),
  });
  const raw = await res.text();
  let data: { questions?: unknown[]; error?: string } | null = null;
  try {
    data = raw ? (JSON.parse(raw) as { questions?: unknown[]; error?: string }) : null;
  } catch {
    throw new Error(`Máy chủ AI trả về phản hồi không hợp lệ (HTTP ${res.status}).`);
  }
  if (!res.ok || !Array.isArray(data?.questions) || data.questions.length === 0) {
    throw new Error(data?.error || `Không thể tạo đề luyện tập bằng AI (HTTP ${res.status}).`);
  }
  return normalizeQuestionsResponse(data.questions).map((q, idx) => ({
    ...q,
    id: `ai_q_${idx + 1}`,
    index: idx + 1,
  }));
}

