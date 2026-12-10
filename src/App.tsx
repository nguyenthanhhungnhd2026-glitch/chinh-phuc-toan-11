import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, GraduationCap } from 'lucide-react';
import { QuizArena } from './components/QuizArena';
import { QuizResultView } from './components/QuizResultView';
import { StudentLobby } from './components/StudentLobby';
import { TeacherDashboard } from './components/TeacherDashboard';
import { TeacherPasswordModal } from './components/TeacherPasswordModal';
import {
  fetchAttachedQuestionBank,
  fetchQuestionsFromSheet,
  fetchStudentsFromSheet,
  generateAiQuestions,
} from './services/sheetsApi';
import type { QuestionRecord, QuizAnswerResult, StudentRecord } from './types/quiz';

type AppMode = 'student' | 'teacher';
type StudentStage = 'lobby' | 'quiz' | 'result';
export type QuestionSourceKind = 'sheets' | 'ai' | 'csv';

export default function App() {
  const [mode, setMode] = useState<AppMode>('student');
  const [studentStage, setStudentStage] = useState<StudentStage>('lobby');

  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(true);
  const [studentsError, setStudentsError] = useState<string | null>(null);

  const [questions, setQuestions] = useState<QuestionRecord[]>([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [questionsError, setQuestionsError] = useState<string | null>(null);

  const [activeStudent, setActiveStudent] = useState<StudentRecord | null>(null);
  const [quizDurationSec, setQuizDurationSec] = useState(1200);
  const [quizResults, setQuizResults] = useState<QuizAnswerResult[]>([]);
  const [timeSpentSec, setTimeSpentSec] = useState(0);

  const [showPasswordModal, setShowPasswordModal] = useState(false);

  const loadStudents = useCallback(async () => {
    setLoadingStudents(true);
    setStudentsError(null);
    try {
      const list = await fetchStudentsFromSheet();
      setStudents(list);
      if (list.length === 0) {
        setStudentsError('Google Sheets chưa có danh sách học sinh nào.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi tải danh sách học sinh từ Google Sheets.';
      setStudentsError(msg);
    } finally {
      setLoadingStudents(false);
    }
  }, []);

  useEffect(() => {
    void loadStudents();
  }, [loadStudents]);

  const launchQuiz = (
    student: StudentRecord,
    durationMinutes: number,
    loadedQuestions: QuestionRecord[],
  ) => {
    setActiveStudent(student);
    setQuestions(loadedQuestions);
    setQuizDurationSec(durationMinutes * 60);
    setQuizResults([]);
    setTimeSpentSec(0);
    setStudentStage('quiz');
  };

  const handleStartQuiz = async (
    student: StudentRecord,
    durationMinutes: number,
    preferredSource: QuestionSourceKind = 'sheets',
  ) => {
    setLoadingQuestions(true);
    setQuestionsError(null);

    try {
      if (preferredSource === 'ai') {
        const aiQuestions = await generateAiQuestions(12);
        launchQuiz(student, durationMinutes, aiQuestions);
        return;
      }

      if (preferredSource === 'csv') {
        const csvQuestions = await fetchAttachedQuestionBank(20);
        launchQuiz(student, durationMinutes, csvQuestions);
        return;
      }

      // Primary path: Google Sheets (?action=getQuestions)
      let sheetsFailureReason = '';
      try {
        const sheetQuestions = await fetchQuestionsFromSheet();
        if (sheetQuestions.length > 0) {
          launchQuiz(student, durationMinutes, sheetQuestions);
          return;
        }
        sheetsFailureReason = 'Kho đề Google Sheets hiện chưa có câu hỏi nào.';
      } catch (sheetErr: unknown) {
        sheetsFailureReason =
          sheetErr instanceof Error ? sheetErr.message : 'Không thể đọc Kho đề từ Google Sheets.';
      }

      // Automatic fallback 1: Generate practice questions via Gemini AI
      try {
        const aiQuestions = await generateAiQuestions(12);
        launchQuiz(student, durationMinutes, aiQuestions);
        return;
      } catch (aiErr: unknown) {
        const aiMsg = aiErr instanceof Error ? aiErr.message : 'AI tạm thời không khả dụng.';
        // Automatic fallback 2: Attached CSV bank so students are never blocked
        try {
          const csvQuestions = await fetchAttachedQuestionBank(20);
          if (csvQuestions.length > 0) {
            launchQuiz(student, durationMinutes, csvQuestions);
            return;
          }
        } catch {
          // fall through to show diagnostic
        }
        setQuestionsError(`${sheetsFailureReason} · Tạo đề AI dự phòng thất bại: ${aiMsg}`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không tải được bộ đề câu hỏi.';
      setQuestionsError(msg);
    } finally {
      setLoadingQuestions(false);
    }
  };

  const handleSubmitQuiz = (results: QuizAnswerResult[], spentSeconds: number) => {
    setQuizResults(results);
    setTimeSpentSec(spentSeconds);
    setStudentStage('result');
  };

  const handleRetryQuiz = () => {
    if (!activeStudent) {
      setStudentStage('lobby');
      return;
    }
    setQuizResults([]);
    setTimeSpentSec(0);
    setStudentStage('quiz');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Clean Top Bar Contract: Brand | Context | Single Action */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setMode('student');
              setStudentStage('lobby');
            }}
            className="text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Chinh Phục Toán 11
          </a>

          <div className="hidden md:flex items-center gap-4 text-xs font-medium text-slate-500">
            <span className="whitespace-nowrap">Chương trình Kết nối tri thức</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">Đồng bộ Google Sheets</span>
          </div>

          <div className="shrink-0">
            {mode === 'student' ? (
              <button
                type="button"
                onClick={() => setShowPasswordModal(true)}
                className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-800 transition-colors hover:border-blue-600 hover:bg-blue-50 hover:text-blue-700 whitespace-nowrap shrink-0"
              >
                <GraduationCap className="h-4 w-4" />
                <span>Góc Giáo Viên</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setMode('student')}
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-slate-900 px-3.5 text-xs font-bold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Chế độ Học sinh</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        {mode === 'teacher' ? (
          <TeacherDashboard onSheetsUrlUpdated={() => void loadStudents()} />
        ) : studentStage === 'lobby' ? (
          <StudentLobby
            students={students}
            loadingStudents={loadingStudents}
            studentsError={studentsError}
            loadingQuestions={loadingQuestions}
            questionsError={questionsError}
            onRetryStudents={() => void loadStudents()}
            onStartQuiz={(st, mins, source) => void handleStartQuiz(st, mins, source)}
          />
        ) : studentStage === 'quiz' && activeStudent ? (
          <QuizArena
            student={activeStudent}
            questions={questions}
            durationSeconds={quizDurationSec}
            onSubmitQuiz={handleSubmitQuiz}
            onExit={() => setStudentStage('lobby')}
          />
        ) : activeStudent ? (
          <QuizResultView
            student={activeStudent}
            results={quizResults}
            timeSpentSeconds={timeSpentSec}
            onRetryQuiz={handleRetryQuiz}
            onBackHome={() => setStudentStage('lobby')}
          />
        ) : null}
      </main>

      <footer className="border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-500">
        Chinh Phục Toán 11 · Kết nối trực tiếp Google Sheets &amp; Gemini AI
      </footer>

      <TeacherPasswordModal
        open={showPasswordModal}
        onClose={() => setShowPasswordModal(false)}
        onSuccess={() => {
          setShowPasswordModal(false);
          setMode('teacher');
        }}
      />
    </div>
  );
}
