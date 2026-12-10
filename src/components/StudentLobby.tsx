import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowRight, Clock, RefreshCw, Settings2, Users } from 'lucide-react';
import type { QuestionSourceKind } from '../App';
import type { StudentRecord } from '../types/quiz';
import { SheetsConfigPanel } from './SheetsConfigPanel';

interface StudentLobbyProps {
  students: StudentRecord[];
  loadingStudents: boolean;
  studentsError: string | null;
  loadingQuestions: boolean;
  questionsError: string | null;
  onRetryStudents: () => void;
  onStartQuiz: (student: StudentRecord, durationMinutes: number, preferredSource?: QuestionSourceKind) => void;
}

const DURATION_OPTIONS = [15, 20, 30, 45];

export const StudentLobby: React.FC<StudentLobbyProps> = ({
  students,
  loadingStudents,
  studentsError,
  loadingQuestions,
  questionsError,
  onRetryStudents,
  onStartQuiz,
}) => {
  const classes = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => set.add(s.className));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
  }, [students]);

  const [selectedClass, setSelectedClass] = useState<string>('');
  const [selectedName, setSelectedName] = useState<string>('');
  const [manualMode, setManualMode] = useState<boolean>(false);
  const [manualClass, setManualClass] = useState<string>('');
  const [manualName, setManualName] = useState<string>('');
  const [showSheetsConfig, setShowSheetsConfig] = useState<boolean>(false);
  const [durationMinutes, setDurationMinutes] = useState<number>(20);
  const [formError, setFormError] = useState<string>('');

  useEffect(() => {
    if (classes.length > 0) {
      setManualMode(false);
      setShowSheetsConfig(false);
      if (!selectedClass || !classes.includes(selectedClass)) {
        setSelectedClass(classes[0]);
      }
    }
  }, [classes, selectedClass]);

  const studentsInClass = useMemo(() => {
    if (!selectedClass) return [];
    return students
      .filter((s) => s.className === selectedClass)
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi'));
  }, [students, selectedClass]);

  useEffect(() => {
    if (studentsInClass.length > 0) {
      if (!studentsInClass.some((s) => s.fullName === selectedName)) {
        setSelectedName(studentsInClass[0].fullName);
      }
    } else {
      setSelectedName('');
    }
  }, [studentsInClass, selectedName]);

  const matchedStudent = useMemo(() => {
    return studentsInClass.find((s) => s.fullName === selectedName) || null;
  }, [studentsInClass, selectedName]);

  const activeClassValue = manualMode ? manualClass.trim().toUpperCase() : selectedClass.trim();
  const activeNameValue = manualMode ? manualName.trim() : selectedName.trim();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!activeClassValue || !activeNameValue) {
      setFormError('Vui lòng nhập hoặc chọn đầy đủ Lớp và Họ tên học sinh trước khi làm bài.');
      return;
    }
    onStartQuiz(
      {
        ...(matchedStudent?.studentCode && !manualMode ? { studentCode: matchedStudent.studentCode } : {}),
        className: activeClassValue,
        fullName: activeNameValue,
      },
      durationMinutes,
      'sheets',
    );
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:py-12">
      <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
        {/* Left column: Clear briefing & instructions */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-5">
          <div>
            <p className="text-xs font-semibold tracking-wide text-blue-700">
              CHẾ ĐỘ HỌC SINH · TOÁN 11
            </p>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl" style={{ textWrap: 'balance' }}>
              Kiểm tra &amp; Chinh Phục Toán 11
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-600">
              Chọn đúng Lớp và Họ tên của em từ danh sách đồng bộ trên Google Sheets, hoàn thành bộ câu hỏi trắc nghiệm Toán 11 trước khi đồng hồ kết thúc để nhận chẩn đoán chuyên đề cần ôn tập.
            </p>

            <div className="mt-6 space-y-3 border-t border-slate-100 pt-5 text-sm text-slate-700">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-blue-50 font-mono text-xs font-bold text-blue-700">
                  01
                </span>
                <div>
                  <p className="font-semibold text-slate-900">Chọn danh tính học sinh</p>
                  <p className="text-xs text-slate-500">Dữ liệu Lớp và Họ tên lấy trực tiếp từ trang tính học sinh.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-blue-50 font-mono text-xs font-bold text-blue-700">
                  02
                </span>
                <div>
                  <p className="font-semibold text-slate-900">Công thức Toán KaTeX trực quan</p>
                  <p className="text-xs text-slate-500">Hiển thị sắc nét phân số, giới hạn, hàm lượng giác và hình học.</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-blue-50 font-mono text-xs font-bold text-blue-700">
                  03
                </span>
                <div>
                  <p className="font-semibold text-slate-900">Chẩn đoán lỗ hổng &amp; Gửi báo cáo</p>
                  <p className="text-xs text-slate-500">Tự động chấm điểm và gửi chuyên đề sai về bảng điểm giáo viên.</p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-slate-400" />
                <span>Danh sách Google Sheets</span>
              </span>
              <span className="font-mono font-semibold text-slate-700 tabular-nums">
                {loadingStudents ? 'Đang tải...' : `${classes.length} lớp · ${students.length} học sinh`}
              </span>
            </div>
          </div>
        </div>

        {/* Right column: Student selection & Start Quiz */}
        <form
          onSubmit={handleSubmit}
          className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 lg:col-span-7"
        >
          <div className="space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Thông tin vào phòng thi</h2>
                <p className="text-xs text-slate-500">Bắt buộc chọn Lớp và Họ tên trước khi tải bộ đề</p>
              </div>
              <button
                type="button"
                onClick={onRetryStudents}
                disabled={loadingStudents}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingStudents ? 'animate-spin' : ''}`} />
                <span>Làm mới DS</span>
              </button>
            </div>

            {studentsError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900" role="alert">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <p className="font-semibold">Không tải được danh sách học sinh từ Google Sheets</p>
                    <p className="text-xs leading-relaxed text-rose-800">{studentsError}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={onRetryStudents}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Thử kết nối lại</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowSheetsConfig((v) => !v)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Settings2 className="h-3.5 w-3.5" />
                        <span>{showSheetsConfig ? 'Ẩn hướng dẫn & URL' : 'Sửa URL & Hướng dẫn'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setManualMode((v) => !v)}
                        className="inline-flex h-8 items-center rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        {manualMode ? 'Quay lại ô chọn' : 'Nhập tay Lớp & Tên'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {showSheetsConfig && <SheetsConfigPanel onUrlUpdated={onRetryStudents} />}

            {manualMode ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="manual-class-input" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Nhập Lớp *
                  </label>
                  <input
                    id="manual-class-input"
                    type="text"
                    value={manualClass}
                    onChange={(e) => {
                      setManualClass(e.target.value);
                      setFormError('');
                    }}
                    placeholder="VD: 11A1"
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm font-semibold text-slate-900 outline-none transition-colors focus:border-blue-600 focus:bg-white"
                  />
                </div>
                <div>
                  <label htmlFor="manual-name-input" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Nhập Họ và tên *
                  </label>
                  <input
                    id="manual-name-input"
                    type="text"
                    value={manualName}
                    onChange={(e) => {
                      setManualName(e.target.value);
                      setFormError('');
                    }}
                    placeholder="VD: Nguyễn Minh Anh"
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm font-semibold text-slate-900 outline-none transition-colors focus:border-blue-600 focus:bg-white"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="student-class-select" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Chọn Lớp *
                  </label>
                  <select
                    id="student-class-select"
                    value={selectedClass}
                    onChange={(e) => {
                      setSelectedClass(e.target.value);
                      setFormError('');
                    }}
                    disabled={loadingStudents || classes.length === 0}
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm font-semibold text-slate-900 outline-none transition-colors focus:border-blue-600 focus:bg-white disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {loadingStudents && <option value="">Đang tải danh sách lớp...</option>}
                    {!loadingStudents && classes.length === 0 && <option value="">Chưa có dữ liệu lớp</option>}
                    {classes.map((cls) => (
                      <option key={cls} value={cls}>
                        Lớp {cls}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="student-name-select" className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Chọn Họ và tên *
                  </label>
                  <select
                    id="student-name-select"
                    value={selectedName}
                    onChange={(e) => {
                      setSelectedName(e.target.value);
                      setFormError('');
                    }}
                    disabled={loadingStudents || studentsInClass.length === 0}
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm font-semibold text-slate-900 outline-none transition-colors focus:border-blue-600 focus:bg-white disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {loadingStudents && <option value="">Đang tải học sinh...</option>}
                    {!loadingStudents && studentsInClass.length === 0 && <option value="">Chưa có học sinh trong lớp</option>}
                    {studentsInClass.map((st) => (
                      <option key={`${st.className}-${st.studentCode ?? ''}-${st.fullName}`} value={st.fullName}>
                        {st.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  <span>Thời gian làm bài</span>
                </span>
                <span className="font-mono text-xs text-slate-500 tabular-nums">{durationMinutes} phút</span>
              </div>
              <div className="grid grid-cols-4 gap-2 rounded-xl bg-slate-100 p-1">
                {DURATION_OPTIONS.map((mins) => {
                  const active = durationMinutes === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setDurationMinutes(mins)}
                      className={`h-9 rounded-lg font-mono text-xs font-bold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-white text-blue-700 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {mins} phút
                    </button>
                  );
                })}
              </div>
            </div>

            {(formError || questionsError) && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800" role="alert">
                {formError || questionsError}
              </div>
            )}
          </div>

          <div className="mt-6 border-t border-slate-100 pt-5">
            <button
              type="submit"
              disabled={loadingStudents || loadingQuestions || !activeClassValue || !activeNameValue}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-700 px-6 text-sm font-bold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-300 whitespace-nowrap"
            >
              <span>{loadingQuestions ? 'Đang tải bộ đề...' : 'Bắt đầu làm bài'}</span>
              {!loadingQuestions && <ArrowRight className="h-4 w-4" />}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
