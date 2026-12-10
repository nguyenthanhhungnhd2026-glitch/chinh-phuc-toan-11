import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Clock, Send } from 'lucide-react';
import type { AnswerLetter, QuestionRecord, QuizAnswerResult, StudentRecord } from '../types/quiz';
import { MathText } from './MathText';

interface QuizArenaProps {
  student: StudentRecord;
  questions: QuestionRecord[];
  durationSeconds: number;
  onSubmitQuiz: (results: QuizAnswerResult[], timeSpentSeconds: number) => void;
  onExit: () => void;
}

const LETTERS: AnswerLetter[] = ['A', 'B', 'C', 'D'];

function formatMMSS(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function normalizeShortAnswer(val: string): string {
  return val.trim().replace(',', '.').replace(/\s+/g, '').toLowerCase();
}

export const QuizArena: React.FC<QuizArenaProps> = ({
  student,
  questions,
  durationSeconds,
  onSubmitQuiz,
  onExit,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [shortAnswers, setShortAnswers] = useState<Record<number, string>>({});
  const [timeLeft, setTimeLeft] = useState(durationSeconds);
  const [confirmSubmit, setConfirmSubmit] = useState(false);

  const currentQuestion = questions[currentIndex];

  const isIndexAnswered = useCallback(
    (idx: number) => {
      const q = questions[idx];
      if (!q) return false;
      if (q.questionType === 'short_answer') {
        return Boolean((shortAnswers[idx] ?? '').trim());
      }
      return idx in answers;
    },
    [answers, questions, shortAnswers],
  );

  const answeredCount = useMemo(
    () => questions.reduce((acc, _q, idx) => acc + (isIndexAnswered(idx) ? 1 : 0), 0),
    [isIndexAnswered, questions],
  );
  const unansweredCount = questions.length - answeredCount;

  const finalizeAndSubmit = useCallback(() => {
    const graded: QuizAnswerResult[] = questions.map((q, idx) => {
      if (q.questionType === 'short_answer') {
        const raw = (shortAnswers[idx] ?? '').trim();
        const isCorrect =
          raw.length > 0 &&
          normalizeShortAnswer(raw) === normalizeShortAnswer(q.correctText ?? '');
        return {
          question: q,
          selectedIndex: null,
          textAnswer: raw,
          isCorrect,
        };
      }
      const selected = idx in answers ? answers[idx] : null;
      return {
        question: q,
        selectedIndex: selected,
        isCorrect: selected !== null && selected === q.correctIndex,
      };
    });
    const spent = Math.max(0, durationSeconds - timeLeft);
    onSubmitQuiz(graded, spent);
  }, [answers, durationSeconds, onSubmitQuiz, questions, shortAnswers, timeLeft]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (timeLeft === 0) {
      finalizeAndSubmit();
    }
  }, [timeLeft, finalizeAndSubmit]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (confirmSubmit) return;
      const target = e.target as HTMLElement | null;
      const isTyping = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');

      if (e.key === 'ArrowRight' && currentIndex < questions.length - 1) {
        if (!isTyping) setCurrentIndex((i) => i + 1);
        return;
      }
      if (e.key === 'ArrowLeft' && currentIndex > 0) {
        if (!isTyping) setCurrentIndex((i) => i - 1);
        return;
      }

      if (isTyping || currentQuestion?.questionType === 'short_answer') return;

      const maxOpts = currentQuestion?.options.length ?? 4;
      if (['1', '2', '3', '4'].includes(e.key)) {
        const optIdx = Number(e.key) - 1;
        if (optIdx < maxOpts) {
          setAnswers((prev) => ({ ...prev, [currentIndex]: optIdx }));
        }
      } else if (['a', 'b', 'c', 'd', 'A', 'B', 'C', 'D'].includes(e.key)) {
        const optIdx = LETTERS.indexOf(e.key.toUpperCase() as AnswerLetter);
        if (optIdx >= 0 && optIdx < maxOpts) {
          setAnswers((prev) => ({ ...prev, [currentIndex]: optIdx }));
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [confirmSubmit, currentIndex, currentQuestion, questions.length]);

  const progressPct = useMemo(() => {
    if (questions.length === 0) return 0;
    return Math.round((answeredCount / questions.length) * 100);
  }, [answeredCount, questions.length]);

  const isUrgent = timeLeft <= 60;

  if (!currentQuestion) return null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      {/* Arena Status Bar */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 whitespace-nowrap"
          >
            Thoát
          </button>
          <span className="font-bold text-slate-900">{student.fullName}</span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span className="font-mono text-xs font-semibold text-slate-600">Lớp {student.className}</span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
            Đã làm {answeredCount}/{questions.length} câu
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div
            className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 font-mono text-sm font-bold tabular-nums ${
              isUrgent
                ? 'border-rose-300 bg-rose-50 text-rose-700'
                : 'border-slate-200 bg-slate-50 text-slate-900'
            }`}
          >
            <Clock className="h-4 w-4" />
            <span>{formatMMSS(timeLeft)}</span>
            {isUrgent && <span className="font-sans text-xs font-semibold">· Sắp hết giờ</span>}
          </div>

          <button
            type="button"
            onClick={() => {
              if (unansweredCount === 0) {
                finalizeAndSubmit();
              } else {
                setConfirmSubmit(true);
              }
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-xs font-bold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Nộp bài</span>
          </button>
        </div>
      </div>

      {/* Main 2-Zone Layout */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Question Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-8">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 text-xs text-slate-500">
            <span className="font-semibold text-blue-700">
              Câu {currentIndex + 1} / {questions.length}
              <span className="mx-2 text-slate-300">·</span>
              {currentQuestion.topic}
            </span>
            <span className="font-mono tabular-nums">Tiến độ {progressPct}%</span>
          </div>

          <div className="mb-6 text-base font-medium leading-relaxed text-slate-900 sm:text-lg">
            <MathText text={currentQuestion.question} />
          </div>

          {currentQuestion.questionType === 'short_answer' ? (
            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <label htmlFor="short-answer-input" className="block text-xs font-semibold text-slate-700">
                Nhập đáp án trả lời ngắn (số nguyên hoặc thập phân):
              </label>
              <input
                id="short-answer-input"
                type="text"
                value={shortAnswers[currentIndex] ?? ''}
                onChange={(e) =>
                  setShortAnswers((prev) => ({ ...prev, [currentIndex]: e.target.value }))
                }
                placeholder="Ví dụ: 15 hoặc -5..."
                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 font-mono text-sm font-bold text-slate-900 outline-none focus:border-blue-600"
              />
            </div>
          ) : (
            <div className="space-y-3">
              {currentQuestion.options.map((optText, idx) => {
                const selected = answers[currentIndex] === idx;
                const letter = LETTERS[idx] || String(idx + 1);
                return (
                  <button
                    key={letter}
                    type="button"
                    onClick={() => setAnswers((prev) => ({ ...prev, [currentIndex]: idx }))}
                    className={`flex w-full items-start gap-3.5 rounded-xl border p-4 text-left transition-colors ${
                      selected
                        ? 'border-blue-600 bg-blue-50/70 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold ${
                        selected
                          ? 'bg-blue-700 text-white'
                          : 'border border-slate-200 bg-slate-50 text-slate-700'
                      }`}
                    >
                      {letter}
                    </span>
                    <div className="min-w-0 flex-1 text-sm sm:text-base">
                      <MathText text={optText} />
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-7 flex items-center justify-between border-t border-slate-100 pt-5">
            <button
              type="button"
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              disabled={currentIndex === 0}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Câu trước</span>
            </button>

            {currentIndex < questions.length - 1 ? (
              <button
                type="button"
                onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-blue-700 px-5 text-xs font-bold text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
              >
                <span>Câu tiếp theo</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (unansweredCount === 0) finalizeAndSubmit();
                  else setConfirmSubmit(true);
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-5 text-xs font-bold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Hoàn thành &amp; Nộp bài</span>
              </button>
            )}
          </div>
        </div>

        {/* Question Palette Sidebar */}
        <aside className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Bảng câu hỏi</h2>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {answeredCount}/{questions.length}
            </span>
          </div>

          <div className="mb-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-blue-700 transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="grid grid-cols-5 gap-2">
            {questions.map((q, idx) => {
              const isCurrent = idx === currentIndex;
              const isAnswered = isIndexAnswered(idx);
              return (
                <button
                  key={`${q.id}_${idx}`}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  aria-label={`Câu ${idx + 1} ${isAnswered ? 'đã trả lời' : 'chưa làm'}`}
                  className={`h-10 rounded-lg border font-mono text-xs font-bold tabular-nums transition-colors ${
                    isCurrent
                      ? 'border-blue-700 bg-blue-700 text-white'
                      : isAnswered
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          <div className="mt-5 space-y-1.5 border-t border-slate-100 pt-4 text-xs text-slate-500">
            <div className="flex items-center justify-between">
              <span>Đang xem</span>
              <span className="font-semibold text-blue-700">Nền xanh dương</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Đã trả lời</span>
              <span className="font-semibold text-emerald-700">Nền xanh ngọc</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Chưa trả lời</span>
              <span className="font-semibold text-slate-600">Nền xám nhạt</span>
            </div>
          </div>
        </aside>
      </div>

      {/* Confirm Submit Modal */}
      {confirmSubmit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Xác nhận nộp bài sớm?</h3>
                <p className="mt-1 text-sm text-slate-600">
                  Em còn <span className="font-mono font-bold text-slate-900">{unansweredCount}</span> câu chưa trả lời. Những câu bỏ trống sẽ bị tính là làm sai khi chấm điểm và tổng hợp lỗ hổng kiến thức.
                </p>
              </div>
            </div>
            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmSubmit(false)}
                className="h-10 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Làm tiếp
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmSubmit(false);
                  finalizeAndSubmit();
                }}
                className="h-10 rounded-xl bg-emerald-600 px-5 text-xs font-bold text-white hover:bg-emerald-700"
              >
                Chắc chắn nộp bài
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
