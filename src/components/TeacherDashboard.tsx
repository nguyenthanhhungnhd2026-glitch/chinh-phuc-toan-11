import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  BrainCircuit,
  CheckCircle2,
  PlusCircle,
  RefreshCw,
  Search,
  Settings2,
  Sparkles,
} from 'lucide-react';
import {
  addQuestionToSheet,
  analyzeClassGapsWithAI,
  fetchReportsFromSheet,
} from '../services/sheetsApi';
import type { AiGapAnalysis, AnswerLetter, ReportRecord } from '../types/quiz';
import { MathText } from './MathText';
import { SheetsConfigPanel } from './SheetsConfigPanel';

const SUGGESTED_TOPICS = [
  'Hàm số lượng giác & Phương trình lượng giác',
  'Dãy số, Cấp số cộng & Cấp số nhân',
  'Các số đặc trưng đo xu thế trung tâm',
  'Quan hệ song song trong không gian',
  'Giới hạn dãy số & Giới hạn hàm số',
  'Hàm số liên tục',
];

const LETTERS: AnswerLetter[] = ['A', 'B', 'C', 'D'];

interface TeacherDashboardProps {
  onSheetsUrlUpdated?: () => void;
}

export const TeacherDashboard: React.FC<TeacherDashboardProps> = ({ onSheetsUrlUpdated }) => {
  const [activeTab, setActiveTab] = useState<'analytics' | 'add_question'>('analytics');
  const [showSheetsConfig, setShowSheetsConfig] = useState(false);

  // Tab 1: Reports & Analytics state
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [loadingReports, setLoadingReports] = useState(false);
  const [reportsError, setReportsError] = useState<string | null>(null);
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Gemini AI analysis state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiAnalysis, setAiAnalysis] = useState<AiGapAnalysis | null>(null);
  const [aiGeneratedAt, setAiGeneratedAt] = useState<string>('');

  // Tab 2: Add question form state
  const [qText, setQText] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [correctLetter, setCorrectLetter] = useState<AnswerLetter>('A');
  const [topic, setTopic] = useState(SUGGESTED_TOPICS[0]);
  const [savingQuestion, setSavingQuestion] = useState(false);
  const [saveQuestionStatus, setSaveQuestionStatus] = useState<{
    type: 'ok' | 'err';
    message: string;
  } | null>(null);

  const loadReports = useCallback(async () => {
    setLoadingReports(true);
    setReportsError(null);
    try {
      const data = await fetchReportsFromSheet();
      const sorted = [...data].sort((a, b) => b.submittedTimestamp - a.submittedTimestamp);
      setReports(sorted);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể đọc báo cáo từ Google Sheets.';
      setReportsError(msg);
    } finally {
      setLoadingReports(false);
    }
  }, []);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    reports.forEach((r) => {
      if (r.className && r.className !== 'Chưa rõ') set.add(r.className);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
  }, [reports]);

  const classScopedReports = useMemo(() => {
    if (classFilter === 'ALL') return reports;
    return reports.filter((r) => r.className === classFilter);
  }, [reports, classFilter]);

  const tableReports = useMemo(() => {
    const kw = searchTerm.trim().toLowerCase();
    if (!kw) return classScopedReports;
    return classScopedReports.filter(
      (r) =>
        r.fullName.toLowerCase().includes(kw) ||
        r.className.toLowerCase().includes(kw) ||
        r.knowledgeGapsText.toLowerCase().includes(kw),
    );
  }, [classScopedReports, searchTerm]);

  const stats = useMemo(() => {
    const count = classScopedReports.length;
    if (count === 0) {
      return {
        count: 0,
        avg: 0,
        max: 0,
        min: 0,
        distribution: [
          { label: '0 – <5', count: 0 },
          { label: '5 – <6.5', count: 0 },
          { label: '6.5 – <8', count: 0 },
          { label: '8 – <9', count: 0 },
          { label: '9 – 10', count: 0 },
        ],
        topicStats: [] as Array<{ topic: string; wrongCount: number; studentCount: number }>,
      };
    }

    const scores = classScopedReports.map((r) => r.score);
    const sum = scores.reduce((a, b) => a + b, 0);
    const maxScore = Math.max(...scores);
    const minScore = Math.min(...scores);

    const isTenPointScale = maxScore <= 10;
    const buckets = isTenPointScale
      ? [
          { label: '0 – <5', min: -Infinity, max: 5, count: 0 },
          { label: '5 – <6.5', min: 5, max: 6.5, count: 0 },
          { label: '6.5 – <8', min: 6.5, max: 8, count: 0 },
          { label: '8 – <9', min: 8, max: 9, count: 0 },
          { label: '9 – 10', min: 9, max: Infinity, count: 0 },
        ]
      : [
          { label: '0 – <50', min: -Infinity, max: 50, count: 0 },
          { label: '50 – <65', min: 50, max: 65, count: 0 },
          { label: '65 – <80', min: 65, max: 80, count: 0 },
          { label: '80 – <90', min: 80, max: 90, count: 0 },
          { label: '90+', min: 90, max: Infinity, count: 0 },
        ];

    scores.forEach((sc) => {
      const b = buckets.find((x) => sc >= x.min && sc < x.max);
      if (b) b.count += 1;
    });

    const topicMap = new Map<string, { wrongCount: number; studentSet: Set<string> }>();
    classScopedReports.forEach((r) => {
      const uniqueTopicsInAttempt = new Set<string>();
      r.missedTopics.forEach((rawTopic) => {
        // Strip optional "(X lần)" or "(X câu)" suffix
        const m = rawTopic.match(/^(.*?)\s*\((\d+)\s*(?:lần|câu)\)$/i);
        const cleanTopic = (m ? m[1] : rawTopic).trim();
        const occurrences = m ? Number(m[2]) : 1;
        if (!cleanTopic) return;

        if (!topicMap.has(cleanTopic)) {
          topicMap.set(cleanTopic, { wrongCount: 0, studentSet: new Set() });
        }
        const entry = topicMap.get(cleanTopic)!;
        entry.wrongCount += occurrences;
        if (!uniqueTopicsInAttempt.has(cleanTopic)) {
          uniqueTopicsInAttempt.add(cleanTopic);
          entry.studentSet.add(`${r.className}|${r.fullName}|${r.id}`);
        }
      });
    });

    const topicStats = Array.from(topicMap.entries())
      .map(([t, info]) => ({
        topic: t,
        wrongCount: info.wrongCount,
        studentCount: info.studentSet.size,
      }))
      .sort((a, b) => b.wrongCount - a.wrongCount || a.topic.localeCompare(b.topic, 'vi'));

    return {
      count,
      avg: sum / count,
      max: maxScore,
      min: minScore,
      distribution: buckets.map((b) => ({ label: b.label, count: b.count })),
      topicStats,
    };
  }, [classScopedReports]);

  const handleRunAiAnalysis = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const sampleMistakes = classScopedReports
        .flatMap((r) => r.wrongQuestions)
        .filter(Boolean)
        .slice(0, 12);
      const res = await analyzeClassGapsWithAI({
        classFilter,
        totalSubmissions: stats.count,
        averageScore: stats.avg,
        highestScore: stats.max,
        lowestScore: stats.min,
        topicStats: stats.topicStats,
        scoreDistribution: stats.distribution,
        sampleMistakes,
      });
      setAiAnalysis(res.analysis);
      setAiGeneratedAt(res.generatedAt);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi khi gọi Gemini AI.';
      setAiError(msg);
    } finally {
      setAiLoading(false);
    }
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveQuestionStatus(null);
    const cleanQ = qText.trim();
    const cleanA = optA.trim();
    const cleanB = optB.trim();
    const cleanC = optC.trim();
    const cleanD = optD.trim();
    const cleanTopic = topic.trim();

    if (!cleanQ || !cleanA || !cleanB || !cleanC || !cleanD || !cleanTopic) {
      setSaveQuestionStatus({
        type: 'err',
        message: 'Vui lòng điền đầy đủ Nội dung câu hỏi, 4 đáp án A/B/C/D và Chuyên đề kiến thức.',
      });
      return;
    }

    setSavingQuestion(true);
    try {
      await addQuestionToSheet([cleanQ, cleanA, cleanB, cleanC, cleanD, correctLetter, cleanTopic]);
      setSaveQuestionStatus({
        type: 'ok',
        message: 'Đã lưu câu hỏi mới vào Google Sheets Kho đề thành công!',
      });
      setQText('');
      setOptA('');
      setOptB('');
      setOptC('');
      setOptD('');
      setCorrectLetter('A');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể lưu câu hỏi lên Google Sheets.';
      setSaveQuestionStatus({ type: 'err', message: msg });
    } finally {
      setSavingQuestion(false);
    }
  };

  const maxBucketCount = Math.max(1, ...stats.distribution.map((d) => d.count));
  const maxTopicWrong = Math.max(1, ...stats.topicStats.map((t) => t.wrongCount));

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      {/* Sub-navigation & Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-4">
        <div>
          <p className="text-xs font-semibold text-blue-700">CHẾ ĐỘ GIÁO VIÊN · QUẢN TRỊ LỚP HỌC</p>
          <h1 className="text-xl font-extrabold text-slate-900">Bảng điều khiển &amp; Kho đề Toán 11</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowSheetsConfig((v) => !v)}
            className={`inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap ${
              showSheetsConfig
                ? 'border-blue-600 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span>Cấu hình Sheets</span>
          </button>

          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'analytics'}
              onClick={() => setActiveTab('analytics')}
              className={`inline-flex h-9 items-center gap-2 rounded-lg px-4 text-xs font-bold transition-colors whitespace-nowrap ${
                activeTab === 'analytics'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              <span>Theo dõi &amp; Phân tích lỗ hổng</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'add_question'}
              onClick={() => setActiveTab('add_question')}
              className={`inline-flex h-9 items-center gap-2 rounded-lg px-4 text-xs font-bold transition-colors whitespace-nowrap ${
                activeTab === 'add_question'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PlusCircle className="h-3.5 w-3.5" />
              <span>Cập nhật Kho đề</span>
            </button>
          </div>
        </div>
      </div>

      {showSheetsConfig && (
        <SheetsConfigPanel
          onUrlUpdated={() => {
            void loadReports();
            onSheetsUrlUpdated?.();
          }}
        />
      )}

      {/* ==================== TAB 1: ANALYTICS & AI GAP DIAGNOSIS ==================== */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          {/* Filter + Refresh + AI CTA Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="teacher-class-filter" className="text-xs font-semibold text-slate-600">
                Lọc theo lớp:
              </label>
              <select
                id="teacher-class-filter"
                value={classFilter}
                onChange={(e) => {
                  setClassFilter(e.target.value);
                  setAiAnalysis(null);
                }}
                className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900 outline-none focus:border-blue-600"
              >
                <option value="ALL">Tất cả các lớp ({reports.length})</option>
                {classOptions.map((cls) => (
                  <option key={cls} value={cls}>
                    Lớp {cls}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => void loadReports()}
                disabled={loadingReports}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingReports ? 'animate-spin' : ''}`} />
                <span>Tải lại báo cáo</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleRunAiAnalysis()}
              disabled={aiLoading || stats.count === 0}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-blue-700 px-4 text-xs font-bold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap"
            >
              <BrainCircuit className={`h-4 w-4 ${aiLoading ? 'animate-pulse' : ''}`} />
              <span>{aiLoading ? 'Gemini AI đang phân tích...' : 'AI Phân tích lỗ hổng'}</span>
            </button>
          </div>

          {reportsError && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900" role="alert">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <div>
                  <p className="font-semibold">Lỗi kết nối Google Sheets (getReports)</p>
                  <p className="mt-0.5 text-xs text-rose-800">{reportsError}</p>
                </div>
              </div>
            </div>
          )}

          {/* 4 KPI Strip */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">Tổng lượt nộp bài</p>
              <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">{stats.count}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">Điểm trung bình</p>
              <p className="mt-1 font-mono text-2xl font-bold text-blue-700 tabular-nums">
                {stats.count > 0 ? stats.avg.toFixed(2) : '--'}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">Điểm cao nhất</p>
              <p className="mt-1 font-mono text-2xl font-bold text-emerald-700 tabular-nums">
                {stats.count > 0 ? stats.max.toFixed(1) : '--'}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-500">Chuyên đề hổng nhiều nhất</p>
              <p className="mt-1 truncate text-sm font-bold text-rose-700" title={stats.topicStats[0]?.topic || ''}>
                {stats.topicStats[0]?.topic || 'Chưa có'}
              </p>
            </div>
          </div>

          {/* Gemini AI Analysis Card */}
          {(aiError || aiAnalysis) && (
            <div className="rounded-2xl border border-blue-200 bg-white p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-blue-700" />
                  <h2 className="text-base font-bold text-slate-900">
                    Tổng hợp &amp; Đề xuất ôn tập từ Gemini AI
                  </h2>
                </div>
                {aiGeneratedAt && (
                  <span className="font-mono text-xs text-slate-400">
                    {new Date(aiGeneratedAt).toLocaleTimeString('vi-VN')}
                  </span>
                )}
              </div>

              {aiError && (
                <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800">
                  {aiError}
                </div>
              )}

              {aiAnalysis && (
                <div className="mt-4 space-y-5">
                  <div className="rounded-xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-800">
                    <MathText text={aiAnalysis.overview} />
                  </div>

                  {aiAnalysis.criticalGaps.length > 0 && (
                    <div>
                      <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">
                        Trọng tâm lỗ hổng kiến thức
                      </h3>
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {aiAnalysis.criticalGaps.map((gap, i) => (
                          <div key={i} className="rounded-xl border border-slate-200 bg-white p-4">
                            <div className="flex items-start justify-between gap-2">
                              <h4 className="text-sm font-bold text-slate-900">{gap.topic}</h4>
                              <span className="font-mono text-xs font-bold text-rose-700 whitespace-nowrap">
                                {gap.severity}
                              </span>
                            </div>
                            <p className="mt-2 text-xs text-slate-600">
                              <span className="font-semibold text-slate-800">Nguyên nhân: </span>
                              <MathText text={gap.rootCause} />
                            </p>
                            <p className="mt-1.5 text-xs text-blue-900">
                              <span className="font-semibold">Đề xuất ôn tập: </span>
                              <MathText text={gap.remediationPlan} />
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                        Kế hoạch giảng dạy cho Giáo viên
                      </h3>
                      <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-slate-700">
                        {aiAnalysis.classroomActions.map((act, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="font-mono font-bold text-blue-700">{idx + 1}.</span>
                            <MathText text={act} />
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                        Nhiệm vụ tự ôn cho Học sinh
                      </h3>
                      <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-slate-700">
                        {aiAnalysis.practiceFocus.map((task, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="font-mono font-bold text-emerald-700">{idx + 1}.</span>
                            <MathText text={task} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Score Distribution Chart + Top Missed Topics */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Score Distribution Chart */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-6">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">Biểu đồ phổ điểm</h2>
                <span className="font-mono text-xs text-slate-500 tabular-nums">{stats.count} bài</span>
              </div>

              {stats.count === 0 ? (
                <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-400">
                  Chưa có dữ liệu điểm để vẽ biểu đồ phổ điểm
                </div>
              ) : (
                <div className="flex h-52 items-end justify-between gap-3 border-b border-slate-200 px-2 pb-2 pt-6">
                  {stats.distribution.map((bucket) => {
                    const heightPct = Math.round((bucket.count / maxBucketCount) * 100);
                    return (
                      <div key={bucket.label} className="flex flex-1 flex-col items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-700 tabular-nums">
                          {bucket.count}
                        </span>
                        <div className="flex h-36 w-full items-end justify-center">
                          <div
                            className="w-full max-w-[44px] rounded-t-lg bg-blue-700 transition-all duration-300"
                            style={{ height: `${Math.max(bucket.count > 0 ? 10 : 3, heightPct)}%` }}
                          />
                        </div>
                        <span className="font-mono text-[11px] font-semibold text-slate-600 whitespace-nowrap">
                          {bucket.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Most Missed Topics */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-6">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-bold text-slate-900">Chuyên đề kiến thức sai nhiều nhất</h2>
                <span className="font-mono text-xs text-slate-500 tabular-nums">
                  {stats.topicStats.length} chuyên đề
                </span>
              </div>

              {stats.topicStats.length === 0 ? (
                <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-400">
                  Chưa ghi nhận chuyên đề sai nào trong danh sách báo cáo
                </div>
              ) : (
                <div className="space-y-3.5">
                  {stats.topicStats.slice(0, 7).map((item) => {
                    const widthPct = Math.max(8, Math.round((item.wrongCount / maxTopicWrong) * 100));
                    return (
                      <div key={item.topic} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-800">{item.topic}</span>
                          <span className="font-mono font-bold text-rose-700 tabular-nums whitespace-nowrap">
                            {item.wrongCount} lượt sai
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                          <div className="h-full rounded-full bg-rose-600" style={{ width: `${widthPct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Student Reports Table */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">
                Danh sách học sinh đã nộp bài ({tableReports.length})
              </h2>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Tìm tên học sinh, chuyên đề..."
                  className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
                />
              </div>
            </div>

            {loadingReports ? (
              <div className="py-12 text-center text-sm text-slate-500">Đang tải báo cáo từ Google Sheets...</div>
            ) : tableReports.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-400">
                Không có bài nộp nào phù hợp với bộ lọc hiện tại.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="border-b border-slate-200 px-3.5 py-2.5 font-semibold">Họ và tên</th>
                      <th className="border-b border-slate-200 px-3.5 py-2.5 font-semibold">Lớp</th>
                      <th className="border-b border-slate-200 px-3.5 py-2.5 font-semibold">Thời gian làm bài</th>
                      <th className="border-b border-slate-200 px-3.5 py-2.5 font-semibold">Điểm số</th>
                      <th className="border-b border-slate-200 px-3.5 py-2.5 font-semibold">Số câu đúng</th>
                      <th className="border-b border-slate-200 px-3.5 py-2.5 font-semibold">Lỗ hổng kiến thức cần khắc phục</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tableReports.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="px-3.5 py-2.5 font-semibold text-slate-900 whitespace-nowrap">{r.fullName}</td>
                        <td className="px-3.5 py-2.5 font-mono font-semibold text-slate-800 whitespace-nowrap">
                          {r.className}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-slate-500 whitespace-nowrap">{r.submittedAt}</td>
                        <td className="px-3.5 py-2.5 font-mono font-bold text-blue-700 tabular-nums whitespace-nowrap">
                          {Number.isInteger(r.score) ? r.score : r.score.toFixed(1)}
                        </td>
                        <td className="max-w-xs px-3.5 py-2.5 font-mono text-slate-700">{r.correctSummaryText}</td>
                        <td className="max-w-xs px-3.5 py-2.5 font-medium text-rose-700">{r.knowledgeGapsText}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== TAB 2: ADD QUESTION TO GOOGLE SHEETS ==================== */}
      {activeTab === 'add_question' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleAddQuestion}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7"
          >
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">Thêm câu hỏi mới vào Kho đề</h2>
              <p className="text-xs text-slate-500">
                Hỗ trợ gõ công thức LaTeX trong cặp dấu <span className="font-mono">$...$</span> hoặc{' '}
                <span className="font-mono">$$...$$</span>
              </p>
            </div>

            <div>
              <label htmlFor="q-stem" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Nội dung câu hỏi *
              </label>
              <textarea
                id="q-stem"
                rows={4}
                value={qText}
                onChange={(e) => setQText(e.target.value)}
                placeholder="VD: Tìm tập xác định của hàm số $y = \tan\left(2x - \frac{\pi}{3}\right)$."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="q-opt-a" className="mb-1 block text-xs font-semibold text-slate-700">
                  Đáp án A *
                </label>
                <input
                  id="q-opt-a"
                  type="text"
                  value={optA}
                  onChange={(e) => setOptA(e.target.value)}
                  placeholder="VD: $\mathbb{R} \setminus \{\frac{5\pi}{12} + k\frac{\pi}{2}\}$"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
                />
              </div>
              <div>
                <label htmlFor="q-opt-b" className="mb-1 block text-xs font-semibold text-slate-700">
                  Đáp án B *
                </label>
                <input
                  id="q-opt-b"
                  type="text"
                  value={optB}
                  onChange={(e) => setOptB(e.target.value)}
                  placeholder="Nhập phương án B"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
                />
              </div>
              <div>
                <label htmlFor="q-opt-c" className="mb-1 block text-xs font-semibold text-slate-700">
                  Đáp án C *
                </label>
                <input
                  id="q-opt-c"
                  type="text"
                  value={optC}
                  onChange={(e) => setOptC(e.target.value)}
                  placeholder="Nhập phương án C"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
                />
              </div>
              <div>
                <label htmlFor="q-opt-d" className="mb-1 block text-xs font-semibold text-slate-700">
                  Đáp án D *
                </label>
                <input
                  id="q-opt-d"
                  type="text"
                  value={optD}
                  onChange={(e) => setOptD(e.target.value)}
                  placeholder="Nhập phương án D"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <span className="mb-1.5 block text-xs font-semibold text-slate-700">Đáp án đúng *</span>
                <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-slate-100 p-1">
                  {LETTERS.map((ltr) => (
                    <button
                      key={ltr}
                      type="button"
                      onClick={() => setCorrectLetter(ltr)}
                      className={`h-9 rounded-lg font-mono text-xs font-bold transition-colors ${
                        correctLetter === ltr
                          ? 'bg-white text-emerald-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {ltr}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="q-topic" className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Chuyên đề kiến thức *
                </label>
                <input
                  id="q-topic"
                  type="text"
                  list="toan11-topics"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="Chọn hoặc nhập chuyên đề..."
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
                />
                <datalist id="toan11-topics">
                  {SUGGESTED_TOPICS.map((t) => (
                    <option key={t} value={t} />
                  ))}
                </datalist>
              </div>
            </div>

            {saveQuestionStatus && (
              <div
                role="status"
                className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
                  saveQuestionStatus.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-rose-200 bg-rose-50 text-rose-900'
                }`}
              >
                {saveQuestionStatus.type === 'ok' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                )}
                <span>{saveQuestionStatus.message}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={savingQuestion}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 text-sm font-bold text-white transition-colors hover:bg-blue-800 disabled:bg-slate-300"
            >
              {savingQuestion ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  <span>Đang gửi lên Google Sheets...</span>
                </>
              ) : (
                <>
                  <PlusCircle className="h-4 w-4" />
                  <span>Lưu lên Kho đề</span>
                </>
              )}
            </button>
          </form>

          {/* Live KaTeX Preview Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">Xem trước hiển thị KaTeX</h3>
              <span className="text-xs text-slate-500">{topic || 'Chuyên đề'}</span>
            </div>

            <div className="space-y-4">
              <div className="min-h-[76px] rounded-xl bg-slate-50 p-4 text-sm text-slate-900">
                {qText.trim() ? (
                  <MathText text={qText} />
                ) : (
                  <span className="text-slate-400">Nội dung câu hỏi và công thức Toán học sẽ hiển thị tại đây...</span>
                )}
              </div>

              <div className="space-y-2">
                {([
                  ['A', optA],
                  ['B', optB],
                  ['C', optC],
                  ['D', optD],
                ] as Array<[AnswerLetter, string]>).map(([ltr, val]) => {
                  const isCorrect = correctLetter === ltr;
                  return (
                    <div
                      key={ltr}
                      className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs ${
                        isCorrect
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      <span
                        className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md font-mono font-bold ${
                          isCorrect ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {ltr}
                      </span>
                      <div className="min-w-0 flex-1 pt-0.5">
                        {val.trim() ? <MathText text={val} /> : <span className="text-slate-400">Đáp án {ltr}</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
