import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

interface TopicStatInput {
  topic: string;
  wrongCount: number;
  studentCount: number;
}

interface ScoreBucketInput {
  label: string;
  count: number;
}

interface AnalyzeGapsPayload {
  classFilter?: string;
  totalSubmissions: number;
  averageScore: number;
  highestScore: number;
  lowestScore: number;
  topicStats: TopicStatInput[];
  scoreDistribution: ScoreBucketInput[];
  sampleMistakes?: string[];
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error('MISSING_GEMINI_API_KEY');
  }
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}
function isTransientModelUnavailable(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  );
}

async function generateContentWithFallback(
  ai: GoogleGenAI,
  params: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>,
) {
  const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
  let lastError: unknown;

  for (let i = 0; i < models.length; i += 1) {
    const model = models[i];
    try {
      return await ai.models.generateContent({
        model,
        ...params,
      });
    } catch (err) {
      lastError = err;
      const hasNext = i < models.length - 1;
      if (hasNext && isTransientModelUnavailable(err)) {
        console.warn(`[Gemini] ${model} unavailable (503), falling back to ${models[i + 1]}`);
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}
async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/sheets', async (req, res) => {
    try {
      const { targetUrl, method = 'GET', bodyPayload } = (req.body || {}) as {
        targetUrl?: string;
        method?: string;
        bodyPayload?: string;
      };

      if (!targetUrl || typeof targetUrl !== 'string') {
        res.status(400).json({ error: 'Thiếu đường dẫn Google Apps Script.' });
        return;
      }

      let parsedUrl: URL;
      try {
        parsedUrl = new URL(targetUrl);
      } catch {
        res.status(400).json({ error: 'URL Google Apps Script không hợp lệ.' });
        return;
      }

      const allowedHosts = new Set(['script.google.com', 'script.googleusercontent.com']);
      if (parsedUrl.protocol !== 'https:' || !allowedHosts.has(parsedUrl.hostname)) {
        res.status(400).json({ error: 'Chỉ cho phép kết nối tới domain script.google.com.' });
        return;
      }

      const upperMethod = String(method).toUpperCase();
      if (upperMethod !== 'GET' && upperMethod !== 'POST') {
        res.status(400).json({ error: 'Phương thức HTTP không hợp lệ.' });
        return;
      }

      const upstreamRes = await fetch(parsedUrl.toString(), {
        method: upperMethod,
        headers:
          upperMethod === 'POST'
            ? { 'Content-Type': 'text/plain;charset=utf-8' }
            : undefined,
        body: upperMethod === 'POST' ? String(bodyPayload ?? '') : undefined,
        redirect: 'follow',
      });

      const finalUrl = upstreamRes.url || '';
      const rawText = await upstreamRes.text();
      const trimmed = rawText.trim();

      if (
        finalUrl.includes('accounts.google.com') ||
        trimmed.includes('accounts.google.com') ||
        trimmed.includes('ServiceLogin')
      ) {
        res.status(403).json({
          code: 'APPS_SCRIPT_AUTH_REQUIRED',
          error:
            'Google Apps Script đang yêu cầu đăng nhập tài khoản Google (chưa mở quyền công khai). Thầy/cô hãy vào Apps Script -> Triển khai -> Quản lý triển khai -> Quyền truy cập: chọn "Bất kỳ ai (Anyone)".',
        });
        return;
      }

      if (!upstreamRes.ok) {
        res.status(upstreamRes.status).json({
          error: `Google Apps Script trả về mã lỗi HTTP ${upstreamRes.status}.`,
        });
        return;
      }

      if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<html') || trimmed.startsWith('<HTML')) {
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

        res.status(502).json({
          code: 'APPS_SCRIPT_HTML_ERROR',
          error: extractedError
            ? `Lỗi bên trong Google Apps Script (Mã.gs): "${extractedError}". Hãy mở Apps Script kiểm tra lại biến ID file Google Sheets (ID_LOP_11, ID_KHO_DE, ID_BAO_CAO), đảm bảo các file là Google Trang tính chuẩn (không phải .xlsx) và đã Triển khai lại phiên bản mới.`
            : 'Google Apps Script trả về trang HTML thay vì JSON. Hãy kiểm tra hàm doGet/doPost đã trả về ContentService.MimeType.JSON và đã tạo phiên bản triển khai (New deployment) mới chưa.',
        });
        return;
      }

      if (!trimmed) {
        res.json({ ok: true, data: null });
        return;
      }

      try {
        const jsonData = JSON.parse(trimmed);
        res.json({ ok: true, data: jsonData });
      } catch {
        res.status(502).json({
          error: 'Dữ liệu từ Google Apps Script không phải JSON hợp lệ.',
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      res.status(502).json({ error: `Không thể kết nối tới Google Apps Script: ${msg}` });
    }
  });

  app.post('/api/analyze-gaps', async (req, res) => {
    try {
      const body = req.body as AnalyzeGapsPayload | undefined;
      if (!body || typeof body.totalSubmissions !== 'number' || !Array.isArray(body.topicStats)) {
        res.status(400).json({ error: 'Dữ liệu thống kê gửi lên không hợp lệ.' });
        return;
      }

      if (body.totalSubmissions === 0) {
        res.status(400).json({ error: 'Chưa có bài nộp nào từ học sinh để AI phân tích.' });
        return;
      }

      const ai = getGeminiClient();
      const scopeLabel = body.classFilter && body.classFilter !== 'ALL'
        ? `Lớp ${body.classFilter}`
        : 'Toàn bộ các lớp';

      const prompt = [
        `Hãy đóng vai giáo viên Toán THPT giàu kinh nghiệm (chương trình Toán 11 Kết nối tri thức với cuộc sống).`,
        `Phân tích dữ liệu kết quả làm bài thực tế sau đây của ${scopeLabel}:`,
        `- Tổng lượt nộp bài: ${body.totalSubmissions}`,
        `- Điểm trung bình: ${body.averageScore.toFixed(2)} | Cao nhất: ${body.highestScore} | Thấp nhất: ${body.lowestScore}`,
        `- Phổ điểm:`,
        ...body.scoreDistribution.map((b) => `  * ${b.label}: ${b.count} lượt`),
        `- Thống kê chuyên đề kiến thức học sinh sai nhiều nhất (sắp xếp giảm dần):`,
        ...(body.topicStats.length > 0
          ? body.topicStats.slice(0, 12).map((t) => `  * ${t.topic}: ${t.wrongCount} lượt sai (${t.studentCount} lượt học sinh mắc phải)`)
          : ['  * Không ghi nhận chuyên đề nào bị sai']),
        ...(Array.isArray(body.sampleMistakes) && body.sampleMistakes.length > 0
          ? ['- Một số lỗi câu hỏi sai tiêu biểu:', ...body.sampleMistakes.slice(0, 10).map((m) => `  * ${m}`)]
          : []),
        ``,
        `Yêu cầu đầu ra:`,
        `- Viết bằng tiếng Việt chuẩn sư phạm, súc tích, thực tế.`,
        `- Có thể dùng công thức Toán học dạng LaTeX ngắn gọn đặt trong $...$ (ví dụ $\\sin x = m$, $\\lim_{x \\to x_0} f(x)$) khi gợi ý công thức trọng tâm cần nhắc lại.`,
        `- Tập trung phân tích nguyên nhân gốc rễ khiến học sinh sai ở các chuyên đề đứng đầu và đề xuất kế hoạch ôn tập ngay trong tiết tới.`,
      ].join('\n');

      const response = await generateContentWithFallback(ai, {
        contents: prompt,
        config: {
          systemInstruction:
            'Bạn là trợ lý chuyên môn Toán 11 (SGK Kết nối tri thức). Trả về JSON đúng schema yêu cầu, nhận định bám sát số liệu thống kê được cung cấp.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              overview: {
                type: Type.STRING,
                description: 'Nhận xét tổng quan 2-3 câu về phổ điểm và mức độ nắm kiến thức của lớp.',
              },
              criticalGaps: {
                type: Type.ARRAY,
                description: 'Danh sách 2-4 chuyên đề kiến thức cần ưu tiên củng cố nhất.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    topic: { type: Type.STRING, description: 'Tên chuyên đề bị hổng.' },
                    severity: { type: Type.STRING, description: 'Mức độ ưu tiên: Khẩn cấp, Cao, hoặc Trung bình.' },
                    rootCause: { type: Type.STRING, description: 'Lỗi tư duy hoặc nhầm lẫn công thức phổ biến học sinh hay mắc.' },
                    remediationPlan: { type: Type.STRING, description: 'Hướng dẫn ôn tập, ví dụ mẫu hoặc công thức $...$ cần nhấn mạnh.' },
                  },
                  required: ['topic', 'severity', 'rootCause', 'remediationPlan'],
                },
              },
              classroomActions: {
                type: Type.ARRAY,
                description: '3-4 hoạt động giảng dạy cụ thể cho giáo viên ở buổi học tiếp theo.',
                items: { type: Type.STRING },
              },
              practiceFocus: {
                type: Type.ARRAY,
                description: '3-4 đầu việc tự ôn luyện ngắn gọn giao cho học sinh.',
                items: { type: Type.STRING },
              },
            },
            required: ['overview', 'criticalGaps', 'classroomActions', 'practiceFocus'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini API trả về nội dung trống. Vui lòng thử lại.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json({ analysis: parsed, generatedAt: new Date().toISOString() });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      if (message === 'MISSING_GEMINI_API_KEY') {
        res.status(500).json({
          error: 'Chưa tìm thấy GEMINI_API_KEY trên máy chủ. Vui lòng kiểm tra mục Settings > Secrets.',
        });
        return;
      }
      if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED') || message.includes('403')) {
        res.status(403).json({
          error: 'GEMINI_API_KEY không hợp lệ hoặc chưa đủ quyền. Vui lòng kiểm tra lại trong Settings > Secrets.',
        });
        return;
      }
      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429') || isTransientModelUnavailable(err)) {
        const status = isTransientModelUnavailable(err) ? 503 : 429;
        res.status(status).json({
          error: 'Hệ thống AI đang quá tải tạm thời. Vui lòng thử lại sau ít phút.',
        });
        return;
      }
      console.error('[Gemini analyze-gaps error]', err);
      res.status(502).json({ error: `Không thể phân tích bằng Gemini AI lúc này: ${message}` });
    }
  });

  app.post('/api/generate-questions', async (req, res) => {
    try {
      const body = (req.body || {}) as { count?: number; topicFocus?: string };
      const count = Math.min(20, Math.max(5, Number(body.count) || 12));
      const topicFocus = typeof body.topicFocus === 'string' ? body.topicFocus.trim() : '';

      const ai = getGeminiClient();

      const prompt = [
        `Hãy đóng vai giáo viên Toán THPT giàu kinh nghiệm (chương trình Toán 11 - Kết nối tri thức với cuộc sống).`,
        `Tạo chính xác ${count} câu hỏi trắc nghiệm 4 lựa chọn (A, B, C, D) để học sinh lớp 11 luyện tập.`,
        topicFocus
          ? `Chủ đề ưu tiên: ${topicFocus}.`
          : `Phân bố đều qua các chương trọng tâm Toán 11: Hàm số lượng giác & Phương trình lượng giác; Dãy số, Cấp số cộng & Cấp số nhân; Mẫu số liệu ghép nhóm; Quan hệ song song trong không gian; Giới hạn & Hàm số liên tục.`,
        `Yêu cầu bắt buộc:`,
        `- Mọi biểu thức, kí hiệu toán học (như phân số, căn bậc hai, số mũ, sin/cos/tan, giới hạn, tập hợp $\\mathbb{R}, \\mathbb{Z}$) PHẢI đặt trong cặp dấu $...$ chuẩn KaTeX (ví dụ: $\\sin x = \\frac{1}{2}$, $\\lim_{n \\to +\\infty} \\frac{2n+1}{n+3}$).`,
        `- Trong JSON trả về, nhớ escape đúng dấu gạch chéo ngược của LaTeX.`,
        `- Mỗi câu hỏi có đúng 4 phương án A, B, C, D khác nhau hoàn toàn; đáp án đúng phải chính xác về mặt toán học và khớp với trường correctLetter ('A', 'B', 'C' hoặc 'D').`,
        `- Phân bổ đều vị trí đáp án đúng qua A, B, C, D (không dồn hết vào A).`,
        `- Trường topic ghi ngắn gọn tên chuyên đề/dạng bài Toán 11 chuẩn (tiếng Việt).`,
        `- Trường explain giải thích ngắn gọn từng bước bằng LaTeX $...$.`,
      ].join('\n');

      const response = await generateContentWithFallback(ai, {
        contents: prompt,
        config: {
          systemInstruction:
            'Bạn là chuyên gia biên soạn đề thi trắc nghiệm Toán 11 (SGK Kết nối tri thức). Chỉ trả về JSON hợp lệ theo đúng schema, kiểm tra kỹ tính đúng đắn toán học của từng câu trước khi xuất.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    question: { type: Type.STRING, description: 'Nội dung câu hỏi bằng tiếng Việt kèm LaTeX $...$.' },
                    optionA: { type: Type.STRING, description: 'Nội dung phương án A.' },
                    optionB: { type: Type.STRING, description: 'Nội dung phương án B.' },
                    optionC: { type: Type.STRING, description: 'Nội dung phương án C.' },
                    optionD: { type: Type.STRING, description: 'Nội dung phương án D.' },
                    correctLetter: {
                      type: Type.STRING,
                      description: 'Một trong các ký tự: A, B, C, D.',
                    },
                    topic: { type: Type.STRING, description: 'Tên chuyên đề / dạng bài Toán 11.' },
                    explain: { type: Type.STRING, description: 'Lời giải chi tiết ngắn gọn kèm LaTeX $...$.' },
                  },
                  required: [
                    'question',
                    'optionA',
                    'optionB',
                    'optionC',
                    'optionD',
                    'correctLetter',
                    'topic',
                    'explain',
                  ],
                },
              },
            },
            required: ['questions'],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini AI trả về bộ đề trống. Vui lòng thử lại.' });
        return;
      }

      const parsed = JSON.parse(rawText) as { questions?: unknown[] };
      if (!Array.isArray(parsed.questions) || parsed.questions.length === 0) {
        res.status(502).json({ error: 'Gemini AI không tạo được câu hỏi hợp lệ.' });
        return;
      }

      res.json({ questions: parsed.questions, generatedAt: new Date().toISOString() });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      if (message === 'MISSING_GEMINI_API_KEY') {
        res.status(500).json({
          error: 'Chưa tìm thấy GEMINI_API_KEY trên máy chủ. Vui lòng kiểm tra mục Settings > Secrets.',
        });
        return;
      }
      if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED') || message.includes('403')) {
        res.status(403).json({
          error: 'GEMINI_API_KEY không hợp lệ hoặc chưa đủ quyền.',
        });
        return;
      }
      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429') || isTransientModelUnavailable(err)) {
        const status = isTransientModelUnavailable(err) ? 503 : 429;
        res.status(status).json({
          error: 'Hệ thống AI đang quá tải tạm thời. Vui lòng thử lại sau ít giây hoặc dùng Kho đề dự phòng.',
        });
        return;
      }
      console.error('[Gemini generate-questions error]', err);
      res.status(502).json({ error: `Không thể tạo đề luyện tập bằng AI lúc này: ${message}` });
    }
  });

  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(__dirname, 'dist', 'index.html'));
  const singleHtmlFile = isProd
    ? path.resolve(__dirname, 'dist', 'chinh-phuc-ki-thi-cuoi-ki-1-toan-11-kntt.html')
    : path.resolve(__dirname, 'public', 'chinh-phuc-ki-thi-cuoi-ki-1-toan-11-kntt.html');

  app.get('/', (_req, res, next) => {
    if (fs.existsSync(singleHtmlFile)) {
      res.sendFile(singleHtmlFile);
      return;
    }
    next();
  });

  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Chinh Phục Toán 11 server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
