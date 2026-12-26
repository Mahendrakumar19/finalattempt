'use client';

import { use, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import QuizEngine, { QuizEngineApi } from '@/components/lms/QuizEngine';
import PracticeResultExtra from '@/components/practice/PracticeResultExtra';
import { useAuth } from '@/hooks/useAuth';
import { beginPracticeTest, getPracticeResult, savePracticeAnswer, startPracticeTest, submitPracticeTest } from '@/services/auth';

// Same player as every test; the calls go to the practice endpoints. No leaderboard: each test is the student's own.
const PRACTICE_API: QuizEngineApi = {
  start: startPracticeTest,
  begin: beginPracticeTest,
  save: savePracticeAnswer,
  submit: submitPracticeTest,
  myResult: getPracticeResult,
};

export default function PracticeTestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.replace(`/auth/login/student?redirect=${encodeURIComponent(`/practice/${id}`)}`);
  }, [isLoading, isAuthenticated, router, id]);

  return (
    <QuizEngine
      quizId={id}
      api={PRACTICE_API}
      backHref="/practice"
      backLabel="Back to Practice"
      resultExtra={(results, theme) => <PracticeResultExtra results={results} theme={theme} exam={results.exam ?? null} />}
    />
  );
}
