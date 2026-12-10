import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Home, RefreshCw, RotateCcw, XCircle } from 'lucide-react';
import { saveResultToSheet } from '../services/sheetsApi';
import type { AnswerLetter, QuizAnswerResult, StudentRecord } from '../types/quiz';
import { MathText } from './MathText';

interface QuizResultViewProps {
  student: StudentRecord;
  results: QuizAnswerResult[];
  timeSpentSeconds: number;
  onRetryQuiz: () => void;
  onBackHome: () => void;
}

const LETTERS: AnswerLetter[] = ['A', 'B', 'C', 'D'];

function formatDateTimeVietnam(date: Date): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

function formatDurationMMSS(sec: number): string {
  const safe = Math.max(0, sec);
  const mm = String(Math.floor(safe / 60)).padStart(2, '0');
  const ss = String(safe % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export const QuizResultView: React.FC<QuizResultViewProps> = ({
  student,
  results,
  timeSpentSeconds,
  onRetryQuiz,
  onBackHome,
}) => {
  const [syncState, setSyncState] = useState<'saving' | 'saved' | 'error'>('saving');
  const [syncError, setSyncError] = useState<string>('');
  const submittedOnceRef = useRef(false);

  const summary = useMemo(() => {
    const total = results.length;
    const correctCount = results.filter((r) => r.isCorrect).length;
    const accuracyPct = total > 0 ? Math.round((correctCount / total) * 100) : 0;
    const score = total > 0 ? Math.round((correctCount / total) * 100) / 10 : 0;
    const wrongItems = results.filter((r) => !r.isCorrect);

    const topicCountMap = new Map<string, number>();
    wrongItems.forEach((item) => {
      const t = item.question.topic || 'Kiến thức Toán 11';
      topicCountMap.set(t, (topicCountMap.get(t) || 0) + 1);
    });

    const sortedTopics = Array.from(topicCountMap.entries()).sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'vi'),
    );

    const submittedTimestampText = `${formatDateTimeVietnam(new Date())} (${formatDurationMMSS(timeSpentSeconds)})`;
    const correctCountSummary = `${correctCount}/${total} câu (${accuracyPct}%)`;
    const knowledgeGapsSummary =
      sortedTopics.length > 0
        ? sortedTopics.map(([topic, count]) => `${topic} (${count} câu)`).join('; ')
        : 'Chưa ghi nhận câu sai';

    return {
      total,
      correctCount,
      accuracyPct,
      score,
      wrongItems,
      sortedTopics,
      submittedTimestampText,
      correctCountSummary,
      knowledgeGapsSummary,
    };
  }, [results, timeSpentSeconds]);

  const postReport = useCallback(async () => {
    setSyncState('saving');
    setSyncError('');
    try {
      await saveResultToSheet([
        student.fullName,
        student.className,
        summary.submittedTimestampText,
        summary.score,
        summary.correctCountSummary,
        summary.knowledgeGapsSummary,
      ]);
      setSyncState('saved');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi không xác định khi lưu kết quả.';
      setSyncError(msg);
      setSyncState('error');
    }
  }, [student.className, student.fullName, summary]);

  useEffect(() => {
    if (!submittedOnceRef.current) {
      submittedOnceRef.current = true;
      void postReport();
    }
  }, [postReport]);

  const mins = Math.floor(timeSpentSeconds / 60);
  const secs = timeSpentSeconds % 60;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      {/* Summary Header Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-semibold text-blue-700">
              KẾT QUẢ BÀI LÀM · LỚP {student.className}
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-slate-900">{student.fullName}</h1>
            <p className="mt-1 text-sm text-slate-600">
              Đúng <span className="font-mono font-bold text-slate-900">{summary.correctCountSummary}</span>
              <span className="mx-2 text-slate-300">·</span>
              Thời gian làm <span className="font-mono">{mins}p {String(secs).padStart(2, '0')}s</span>
              <span className="mx-2 text-slate-300">·</span>
              {summary.submittedTimestampText}
            </p>
          </div>

          <div className="flex items-baseline gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-6 py-4">
            <span className="font-mono text-4xl font-extrabold text-blue-700 tabular-nums">
              {summary.score.toFixed(1)}
            </span>
            <span className="text-sm font-semibold text-slate-500">/ 10 điểm</span>
          </div>
        </div>

        {/* Google Sheets Sync Status Banner */}
        <div className="mt-6 border-t border-slate-100 pt-4">
          {syncState === 'saving' && (
            <div className="flex items-center gap-2 text-sm font-medium text-blue-700">
              <RefreshCw className="h-4 w-4 animate-spin" />
              <span>Đang gửi báo cáo kết quả lên Google Sheets...</span>
            </div>
          )}
          {syncState === 'saved' && (
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
              <CheckCircle2 className="h-4 w-4" />
              <span>Đã lưu kết quả và lỗ hổng kiến thức về Google Sheets Báo cáo thành công.</span>
            </div>
          )}
          {syncState === 'error' && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <div>
                  <p className="font-semibold">Gửi báo cáo lên Google Sheets thất bại</p>
                  <p className="mt-0.5 text-rose-800">{syncError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void postReport()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Gửi lại báo cáo</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Knowledge Gap Analysis */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7">
        <h2 className="text-base font-bold text-slate-900">
          Lỗ hổng kiến thức cần khắc phục ({summary.sortedTopics.length} chuyên đề)
        </h2>
        {summary.sortedTopics.length === 0 ? (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
            Xuất sắc! Em trả lời đúng toàn bộ {summary.total} câu hỏi (Chưa ghi nhận câu sai).
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {summary.sortedTopics.map(([topic, count]) => (
              <div
                key={topic}
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3"
              >
                <span className="text-sm font-semibold text-slate-900">{topic}</span>
                <span className="font-mono text-xs font-bold text-rose-700 tabular-nums whitespace-nowrap">
                  Sai {count} câu
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Wrong Questions Review */}
      {summary.wrongItems.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-7">
          <h2 className="text-base font-bold text-slate-900">
            Chi tiết các câu làm sai ({summary.wrongItems.length} câu)
          </h2>
          <div className="mt-4 divide-y divide-slate-100">
            {summary.wrongItems.map(({ question, selectedIndex, textAnswer }) => (
              <div key={question.id} className="py-4 first:pt-0 last:pb-0">
                <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono font-bold text-slate-900">Câu {question.index}</span>
                  <span>·</span>
                  <span>{question.topic}</span>
                </div>
                <div className="mb-3 text-sm font-medium text-slate-900">
                  <MathText text={question.question} />
                </div>
                {question.questionType === 'short_answer' ? (
                  <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                    <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-900">
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                      <div>
                        <span className="font-bold">Em trả lời: </span>
                        <span className="font-mono font-bold">
                          {textAnswer ? textAnswer : 'Chưa nhập đáp án'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-900">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      <div>
                        <span className="font-bold">Đáp án đúng: </span>
                        <span className="font-mono font-bold">{question.correctText}</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                    <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-900">
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                      <div>
                        <span className="font-bold">Em chọn: </span>
                        {selectedIndex !== null && question.options[selectedIndex] !== undefined ? (
                          <>
                            <span className="font-mono font-bold">{LETTERS[selectedIndex]}. </span>
                            <MathText text={question.options[selectedIndex]} />
                          </>
                        ) : (
                          <span>Chưa chọn đáp án</span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-900">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      <div>
                        <span className="font-bold">Đáp án đúng: </span>
                        <span className="font-mono font-bold">{question.correctLetter}. </span>
                        <MathText text={question.options[question.correctIndex] ?? ''} />
                      </div>
                    </div>
                  </div>
                )}
                {question.explain && (
                  <p className="mt-2.5 text-xs text-slate-600">
                    <span className="font-semibold text-slate-800">Hướng dẫn: </span>
                    <MathText text={question.explain} />
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <Home className="h-4 w-4" />
          <span>Về màn hình chính</span>
        </button>
        <button
          type="button"
          onClick={onRetryQuiz}
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-blue-700 px-6 text-sm font-bold text-white hover:bg-blue-800"
        >
          <RotateCcw className="h-4 w-4" />
          <span>Làm lại bài thi</span>
        </button>
      </div>
    </div>
  );
};
