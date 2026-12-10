export type AnswerLetter = 'A' | 'B' | 'C' | 'D';

export interface StudentRecord {
  studentCode?: string;
  className: string;
  fullName: string;
}

export interface QuestionRecord {
  id: string;
  index: number;
  questionType: 'mcq' | 'short_answer';
  question: string;
  options: string[];
  correctIndex: number;
  correctLetter: AnswerLetter;
  correctText?: string;
  topic: string;
  chapter?: string;
  level?: string;
  explain?: string;
}

export interface QuizAnswerResult {
  question: QuestionRecord;
  selectedIndex: number | null;
  textAnswer?: string;
  isCorrect: boolean;
}

export interface ReportRecord {
  id: string;
  submittedAt: string;
  submittedTimestamp: number;
  className: string;
  fullName: string;
  score: number;
  correctSummaryText: string;
  wrongQuestions: string[];
  wrongQuestionsText: string;
  missedTopics: string[];
  knowledgeGapsText: string;
}

export interface CriticalGapItem {
  topic: string;
  severity: string;
  rootCause: string;
  remediationPlan: string;
}

export interface AiGapAnalysis {
  overview: string;
  criticalGaps: CriticalGapItem[];
  classroomActions: string[];
  practiceFocus: string[];
}

export interface AnalyzeGapsRequest {
  classFilter: string;
  totalSubmissions: number;
  averageScore: number;
  highestScore: number;
  lowestScore: number;
  topicStats: Array<{ topic: string; wrongCount: number; studentCount: number }>;
  scoreDistribution: Array<{ label: string; count: number }>;
  sampleMistakes: string[];
}
