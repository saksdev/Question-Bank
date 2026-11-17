'use client';

import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';

// Fisher-Yates array shuffle
function shuffleArray(array) {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Normalize question structure so options are always { A, B, C, D } and correct_answer is 'A'|'B'|'C'|'D'
function normalizeQuestion(q) {
  if (!q) return q;
  const letters = ['A', 'B', 'C', 'D'];
  const rawOpts = q.options || {};
  const rawOptsHi = q.options_hi || {};

  let normOpts = {};
  let normOptsHi = {};

  if (Array.isArray(rawOpts)) {
    rawOpts.slice(0, 4).forEach((v, idx) => {
      normOpts[letters[idx]] = String(v);
    });
  } else if (typeof rawOpts === 'object') {
    letters.forEach((l) => {
      if (rawOpts[l] !== undefined && rawOpts[l] !== null) {
        normOpts[l] = String(rawOpts[l]);
      }
    });
  }

  if (Array.isArray(rawOptsHi)) {
    rawOptsHi.slice(0, 4).forEach((v, idx) => {
      normOptsHi[letters[idx]] = String(v);
    });
  } else if (typeof rawOptsHi === 'object') {
    letters.forEach((l) => {
      if (rawOptsHi[l] !== undefined && rawOptsHi[l] !== null) {
        normOptsHi[l] = String(rawOptsHi[l]);
      }
    });
  }

  let ca = String(q.correct_answer || 'A').trim().toUpperCase();
  if (!letters.includes(ca)) {
    if (['0', '1', '2', '3'].includes(ca)) {
      ca = letters[parseInt(ca, 10)];
    } else {
      ca = 'A';
    }
  }

  return {
    ...q,
    options: normOpts,
    options_hi: Object.keys(normOptsHi).length ? normOptsHi : normOpts,
    correct_answer: ca,
  };
}

// Shuffle the 4 options of a question and accurately update correct_answer
function shuffleQuestionOptions(questionInput) {
  const q = normalizeQuestion(questionInput);
  const letters = ['A', 'B', 'C', 'D'];
  const presentLetters = letters.filter(
    (l) => q.options && q.options[l] !== undefined && q.options[l] !== null && String(q.options[l]).trim() !== ''
  );

  if (presentLetters.length <= 1) return q;

  const shuffledSource = shuffleArray(presentLetters);

  const newOptions = {};
  const newOptionsHi = {};
  let newCorrectAnswer = q.correct_answer;

  presentLetters.forEach((targetKey, idx) => {
    const sourceKey = shuffledSource[idx];
    newOptions[targetKey] = q.options[sourceKey];
    if (q.options_hi && q.options_hi[sourceKey]) {
      newOptionsHi[targetKey] = q.options_hi[sourceKey];
    }
    if (sourceKey === q.correct_answer) {
      newCorrectAnswer = targetKey;
    }
  });

  return {
    ...q,
    options: newOptions,
    options_hi: newOptionsHi,
    correct_answer: newCorrectAnswer,
  };
}

// 1. Isolated High-Performance Countdown Timer
// Prevents 1-second interval ticks from re-rendering the entire ExamApp tree (60 FPS low frame time)!
const ExamTimer = React.memo(function ExamTimer({
  initialSeconds = 5400,
  onExpire,
  isFullscreen,
  onToggleFullscreen,
}) {
  const [seconds, setSeconds] = useState(initialSeconds);
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  useEffect(() => {
    setSeconds(initialSeconds);
  }, [initialSeconds]);

  useEffect(() => {
    const timer = setInterval(() => {
      setSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          if (onExpireRef.current) onExpireRef.current();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [initialSeconds]);

  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const timeStr = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  const badgeClass = `timer-badge ${seconds <= 300 ? 'danger' : seconds <= 900 ? 'warning' : ''}`;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
      <div className={badgeClass} title="90-Minute Official Exam Countdown">
        ⏱️ <span>{timeStr}</span>
      </div>
      <button
        className="btn btn-outline"
        style={{ fontSize: '0.8rem', padding: '0.35rem 0.65rem' }}
        onClick={onToggleFullscreen}
        title={isFullscreen ? 'Exit Full Screen' : 'Enter Full Screen'}
      >
        {isFullscreen ? '🗗 Exit Fullscreen' : '⛶ Fullscreen'}
      </button>
    </div>
  );
});

// 2. Individual Memoized Palette Button for butter-smooth 60 FPS rendering
const PaletteButton = React.memo(
  function PaletteButton({ qIdx, statusClass, isCurrent, onSelectQuestion }) {
    const handleClick = useCallback(() => {
      onSelectQuestion(qIdx);
    }, [onSelectQuestion, qIdx]);

    return (
      <button
        className={`pal-btn ${statusClass} ${isCurrent ? 'current' : ''}`}
        onClick={handleClick}
      >
        {qIdx + 1}
      </button>
    );
  },
  (prev, next) =>
    prev.qIdx === next.qIdx &&
    prev.statusClass === next.statusClass &&
    prev.isCurrent === next.isCurrent &&
    prev.onSelectQuestion === next.onSelectQuestion
);

// 3. Memoized Palette Grid: Only updates buttons whose status or current index actually changed
const PaletteGrid = React.memo(function PaletteGrid({
  currentQuestions,
  userAnswers,
  visited,
  currentIndex,
  onSelectQuestion,
}) {
  return (
    <div className="palette-grid">
      {currentQuestions.map((_, qIdx) => {
        const ans = userAnswers[qIdx];
        let statusClass = 'unvisited';
        if (ans?.selected) {
          statusClass = ans.status === 'marked' ? 'marked' : 'answered';
        } else if (ans?.status === 'marked') {
          statusClass = 'marked';
        } else if (visited.has(qIdx)) {
          statusClass = 'unanswered';
        }

        return (
          <PaletteButton
            key={qIdx}
            qIdx={qIdx}
            statusClass={statusClass}
            isCurrent={qIdx === currentIndex}
            onSelectQuestion={onSelectQuestion}
          />
        );
      })}
    </div>
  );
});

export default function ExamApp() {
  const [allQuestions, setAllQuestions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [questionFilter, setQuestionFilter] = useState('all'); // 'all' | 'default' | 'ai'
  const [screen, setScreen] = useState('mode'); // 'mode' | 'instructions' | 'exam' | 'result'
  const [activeTab, setActiveTab] = useState('exam'); // 'exam' | 'practice' | 'personal'
  const [personalSubTab, setPersonalSubTab] = useState('ai'); // 'ai' | 'mixer' | 'custom'
  const [isPracticeMode, setIsPracticeMode] = useState(false);
  const [isAiExamMode, setIsAiExamMode] = useState(false);
  const [isTimedExam, setIsTimedExam] = useState(false);
  const [examModeTitle, setExamModeTitle] = useState('');
  const [currentQuestions, setCurrentQuestions] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [userAnswers, setUserAnswers] = useState({}); // { [index]: { selected: 'A', status: 'answered' | 'marked' } }
  const [checkedPractice, setCheckedPractice] = useState({}); // { [index]: boolean } in practice mode
  const [visited, setVisited] = useState(new Set());
  const [lang, setLang] = useState('en'); // 'en' | 'hi' (strictly one, never both)
  const [secondsLeft, setSecondsLeft] = useState(5400); // 90 minutes default for Exam (90 * 60 = 5400)
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [showMobilePalette, setShowMobilePalette] = useState(false);
  const [reviewFilter, setReviewFilter] = useState('all'); // 'all' | 'wrong' | 'correct' | 'unattempted'
  const [reviewList, setReviewList] = useState([]);
  const [finalScore, setFinalScore] = useState({ net: '0.00', correct: 0, wrong: 0, unattempted: 0, acc: 0 });

  // Pending exam config for the instructions/overview screen
  const [pendingConfig, setPendingConfig] = useState(null);
  const [agreeTerms, setAgreeTerms] = useState(true);

  // AI Question Paper Generator States
  const [aiTopic, setAiTopic] = useState('Computer Networks & OSI Model');
  const [aiTag, setAiTag] = useState('Computer');
  const [aiCount, setAiCount] = useState(10);
  const [aiDifficulty, setAiDifficulty] = useState('Medium');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiGeneratedQuestions, setAiGeneratedQuestions] = useState([]);
  const [aiError, setAiError] = useState('');
  const [savedAiPapers, setSavedAiPapers] = useState([]);

  // Custom Syllabus Mixer Counts
  const [mixerCounts, setMixerCounts] = useState({
    Computer: 50,
    Math: 10,
    GK: 10,
    'GK - Himachal Pradesh': 10,
    Reasoning: 5,
    English: 5,
  });

  // Custom Question Form
  const [customForm, setCustomForm] = useState({
    question: '',
    question_hi: '',
    optionA: '',
    optionB: '',
    optionC: '',
    optionD: '',
    correct_answer: 'A',
    tag: 'Computer',
  });

  // View mode: 'user' (Student Portal) vs 'admin' (Admin Panel)
  const [currentView, setCurrentView] = useState('user');
  const [adminTab, setAdminTab] = useState('manage'); // 'manage' | 'add' | 'ai_studio' | 'dedup' | 'backup'
  const [adminSearch, setAdminSearch] = useState('');
  const [adminTagFilter, setAdminTagFilter] = useState('all');
  const [adminSourceFilter, setAdminSourceFilter] = useState('all');
  const [adminPage, setAdminPage] = useState(1);
  const [adminPageSize, setAdminPageSize] = useState(20);
  const [editingQuestion, setEditingQuestion] = useState(null);
  const [dedupStatus, setDedupStatus] = useState(null);
  const [isDeduplicating, setIsDeduplicating] = useState(false);

  // Admin Manual Add Form State
  const [adminAddForm, setAdminAddForm] = useState({
    tag: 'Computer',
    question: '',
    question_hi: '',
    optionA: '',
    optionB: '',
    optionC: '',
    optionD: '',
    correct_answer: 'A',
    explanation: '',
  });

  // Admin AI Studio Drafts State
  const [adminAiTopic, setAdminAiTopic] = useState('Computer Networks & OSI');
  const [adminAiTag, setAdminAiTag] = useState('Computer');
  const [adminAiCount, setAdminAiCount] = useState(5);
  const [adminAiDifficulty, setAdminAiDifficulty] = useState('Medium');
  const [adminAiDrafts, setAdminAiDrafts] = useState([]);
  const [adminAiLoading, setAdminAiLoading] = useState(false);

  const timerRef = useRef(null);

  // Load questions from dynamic /api/questions (merges default 942 + AI-generated questions)
  const loadAllQuestions = useCallback(async () => {
    try {
      const res = await fetch('/api/questions');
      const data = await res.json();
      if (data.success && Array.isArray(data.questions) && data.questions.length > 0) {
        setAllQuestions(data.questions);
      } else {
        const fallbackRes = await fetch('/questions.json');
        const fallbackData = await fallbackRes.json();
        setAllQuestions((fallbackData.questions || []).map((q, idx) => ({ ...q, id: q.id || `DEF_${idx + 1}`, source: 'default' })));
      }
    } catch (err) {
      console.warn('Questions API fallback to static JSON:', err);
      try {
        const fallbackRes = await fetch('/questions.json');
        const fallbackData = await fallbackRes.json();
        setAllQuestions((fallbackData.questions || []).map((q, idx) => ({ ...q, id: q.id || `DEF_${idx + 1}`, source: 'default' })));
      } catch (e) {}
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Pre-indexed Question Maps: Instant O(1) Lookups for 60 FPS rendering
  const filteredMap = useMemo(() => {
    const all = {};
    const def = {};
    const ai = {};

    allQuestions.forEach((q) => {
      const tag = q.tag || 'Other';
      if (!all[tag]) all[tag] = [];
      if (!def[tag]) def[tag] = [];
      if (!ai[tag]) ai[tag] = [];

      all[tag].push(q);
      if (q.source === 'ai') ai[tag].push(q);
      else def[tag].push(q);
    });

    return { all, default: def, ai };
  }, [allQuestions]);

  // Filter questions by tag and source ('all', 'default', 'ai') with O(1) cached index
  const getFilteredQuestions = useCallback(
    (tag = null) => {
      if (!tag) {
        if (questionFilter === 'default') return allQuestions.filter((q) => q.source !== 'ai');
        if (questionFilter === 'ai') return allQuestions.filter((q) => q.source === 'ai');
        return allQuestions;
      }
      return filteredMap[questionFilter]?.[tag] || [];
    },
    [allQuestions, questionFilter, filteredMap]
  );

  // Load saved papers from NoSQL database
  const loadSavedAiPapers = useCallback(async () => {
    try {
      const res = await fetch('/api/ai-database');
      const data = await res.json();
      if (data.success && Array.isArray(data.papers)) {
        setSavedAiPapers(data.papers);
      }
    } catch (err) {
      console.warn('Failed to load saved papers from database:', err);
    }
  }, []);

  // Delete saved paper from database
  const deleteSavedAiPaper = async (paperId) => {
    if (!confirm('Are you sure you want to delete this saved paper?')) return;
    try {
      const res = await fetch(`/api/ai-database?id=${paperId}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setSavedAiPapers((prev) => prev.filter((p) => p.id !== paperId));
      }
    } catch (err) {
      alert('Failed to delete paper: ' + err.message);
    }
  };

  // Admin: Save Edited Question
  const handleEditQuestionSave = async (e) => {
    e.preventDefault();
    if (!editingQuestion) return;
    try {
      const res = await fetch('/api/questions', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingQuestion),
      });
      const data = await res.json();
      if (data.success) {
        alert('Question updated successfully!');
        setEditingQuestion(null);
        await loadAllQuestions();
      } else {
        alert('Update failed: ' + (data.error || 'Unknown error'));
      }
    } catch (err) {
      alert('Error updating question: ' + err.message);
    }
  };

  // Admin: Delete Question
  const handleDeleteQuestion = async (id) => {
    if (!confirm('Are you sure you want to permanently delete this question from the bank?')) return;
    try {
      const res = await fetch(`/api/questions?id=${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setAllQuestions((prev) => prev.filter((q) => q.id !== id));
      } else {
        alert('Delete failed: ' + (data.error || 'Unknown error'));
      }
    } catch (err) {
      alert('Error deleting question: ' + err.message);
    }
  };

  // Admin: Run Deduplication Scanner
  const handleRunDeduplication = async () => {
    setIsDeduplicating(true);
    setDedupStatus(null);
    try {
      const res = await fetch('/api/questions?action=deduplicate', { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setDedupStatus(data);
        await loadAllQuestions();
      } else {
        alert('Deduplication error: ' + data.error);
      }
    } catch (err) {
      alert('Error scanning duplicates: ' + err.message);
    } finally {
      setIsDeduplicating(false);
    }
  };

  // Admin: Add Manual Question
  const handleAdminAddSubmit = async (e) => {
    e.preventDefault();
    if (!adminAddForm.question.trim() || !adminAddForm.optionA.trim() || !adminAddForm.optionB.trim()) {
      alert('Question and at least Options A & B are required.');
      return;
    }
    const newQ = {
      tag: adminAddForm.tag,
      question: adminAddForm.question,
      question_hi: adminAddForm.question_hi || adminAddForm.question,
      options: {
        A: adminAddForm.optionA,
        B: adminAddForm.optionB,
        C: adminAddForm.optionC || '',
        D: adminAddForm.optionD || '',
      },
      correct_answer: adminAddForm.correct_answer,
      explanation: adminAddForm.explanation || `Correct option is (${adminAddForm.correct_answer}).`,
      source: 'custom_admin',
    };

    try {
      const res = await fetch('/api/questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questions: [newQ] }),
      });
      const data = await res.json();
      if (data.success) {
        alert('Question added to bank successfully!');
        setAdminAddForm({
          tag: 'Computer',
          question: '',
          question_hi: '',
          optionA: '',
          optionB: '',
          optionC: '',
          optionD: '',
          correct_answer: 'A',
          explanation: '',
        });
        await loadAllQuestions();
        setAdminTab('manage');
      } else {
        alert('Error: ' + data.error);
      }
    } catch (err) {
      alert('Error adding question: ' + err.message);
    }
  };

  // Admin: AI Studio Draft Generation
  const handleAdminAiDraftGenerate = async () => {
    setAdminAiLoading(true);
    try {
      const res = await fetch('/api/generate-questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: adminAiTopic,
          tag: adminAiTag,
          count: adminAiCount,
          difficulty: adminAiDifficulty,
        }),
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.questions)) {
        setAdminAiDrafts(data.questions);
        await loadAllQuestions();
      } else {
        alert('Failed: ' + (data.error || 'Unknown error'));
      }
    } catch (err) {
      alert('Error generating drafts: ' + err.message);
    } finally {
      setAdminAiLoading(false);
    }
  };

  // Admin: Export Backup
  const handleExportBackup = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(allQuestions, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `hp_joa_question_bank_backup_${Date.now()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  // Initial Data Load
  useEffect(() => {
    loadAllQuestions();
    loadSavedAiPapers();
  }, [loadAllQuestions, loadSavedAiPapers]);

  // Track Fullscreen status (Standard and vendor prefixes)
  useEffect(() => {
    const handleFsChange = () => {
      const isFs = Boolean(
        document.fullscreenElement ||
          document.webkitFullscreenElement ||
          document.mozFullScreenElement ||
          document.msFullscreenElement
      );
      setIsFullscreen(isFs);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    document.addEventListener('mozfullscreenchange', handleFsChange);
    document.addEventListener('MSFullscreenChange', handleFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
      document.removeEventListener('mozfullscreenchange', handleFsChange);
      document.removeEventListener('MSFullscreenChange', handleFsChange);
    };
  }, []);

  const enterFullscreen = useCallback(() => {
    try {
      const el = document.documentElement;
      if (el.requestFullscreen) {
        el.requestFullscreen().catch(() => {});
      } else if (el.webkitRequestFullscreen) {
        el.webkitRequestFullscreen();
      } else if (el.mozRequestFullScreen) {
        el.mozRequestFullScreen();
      } else if (el.msRequestFullscreen) {
        el.msRequestFullscreen();
      }
      setIsFullscreen(true);
    } catch (e) {
      console.warn('Fullscreen request error:', e);
    }
  }, []);

  const exitFullscreen = useCallback(() => {
    try {
      if (
        document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.mozFullScreenElement ||
        document.msFullscreenElement
      ) {
        if (document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        } else if (document.webkitExitFullscreen) {
          document.webkitExitFullscreen();
        } else if (document.mozCancelFullScreen) {
          document.mozCancelFullScreen();
        } else if (document.msExitFullscreen) {
          document.msExitFullscreen();
        }
      }
      setIsFullscreen(false);
    } catch (e) {
      console.warn('Exit fullscreen error:', e);
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      exitFullscreen();
    } else {
      enterFullscreen();
    }
  }, [enterFullscreen, exitFullscreen]);

  // Finish Exam & Evaluate Results
  const finishExam = useCallback(() => {
    setShowSubmitModal(false);
    if (timerRef.current) clearInterval(timerRef.current);
    exitFullscreen();

    let correct = 0;
    let wrong = 0;
    let unattempted = 0;
    const revItems = [];

    currentQuestions.forEach((q, idx) => {
      const ansObj = userAnswers[idx];
      const userChoice = ansObj?.selected || null;
      const correctAns = q.correct_answer;
      let status = 'unattempted';

      if (userChoice) {
        if (userChoice === correctAns) {
          correct++;
          status = 'correct';
        } else {
          wrong++;
          status = 'wrong';
        }
      } else {
        unattempted++;
      }

      revItems.push({
        index: idx,
        question: q,
        userChoice,
        correctAns,
        status,
      });
    });

    const netScore = Math.max(0, correct * 1 - wrong * 0.25).toFixed(2);
    const acc = correct + wrong > 0 ? Math.round((correct / (correct + wrong)) * 100) : 0;

    setFinalScore({
      net: netScore,
      correct,
      wrong,
      unattempted,
      acc,
    });
    setReviewList(revItems);
    setReviewFilter('all');
    setScreen('result');
  }, [currentQuestions, userAnswers, exitFullscreen]);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  // 1. Open Exam Instructions / Overview (Uses questionFilter: 'all' | 'default' | 'ai')
  const openExamOverview = (modeKey, isPractice = false) => {
    if (!allQuestions || !allQuestions.length) {
      alert('Questions data is loading, please try again in a moment.');
      return;
    }

    let selected = [];
    let title = '';
    let desc = '';

    const filterLabel =
      questionFilter === 'ai'
        ? ' [AI-Generated Questions]'
        : questionFilter === 'default'
        ? ' [Official Default Questions]'
        : ' [All Questions]';

    if (modeKey === 'full_mixed') {
      title = (isPractice
        ? 'Full Mixed Syllabus Practice Paper'
        : 'Official Mock Exam (Mixed Syllabus)') + filterLabel;
      desc = 'Mixed subject test following HP JOA (IT) syllabus.';

      const comp = getFilteredQuestions('Computer').slice(0, 70);
      const math = getFilteredQuestions('Math').slice(0, 15);
      const gk = getFilteredQuestions('GK').slice(0, 15);
      const reas = getFilteredQuestions('Reasoning').slice(0, 5);
      const hpgk = getFilteredQuestions('GK - Himachal Pradesh').slice(0, 5);
      const eng = getFilteredQuestions('English').slice(0, 5);
      const hin = getFilteredQuestions('Hindi').slice(0, 5);
      selected = [...comp, ...math, ...gk, ...reas, ...hpgk, ...eng, ...hin];

      if (!selected.length) {
        selected = getFilteredQuestions().slice(0, 120);
      }
    } else if (modeKey === 'computer_only') {
      title = (isPractice
        ? 'Computer Knowledge Practice (Pure IT)'
        : 'Computer Knowledge Only Exam (Pure IT)') + filterLabel;
      desc = 'Dedicated test focusing purely on Computer & IT. No questions from other subjects.';
      const compAll = getFilteredQuestions('Computer');
      selected = isPractice ? compAll.slice(0, 100) : compAll.slice(0, 70);
    } else if (modeKey === 'hp_gk_only') {
      title = (isPractice ? 'Himachal Pradesh GK Practice' : 'Himachal Pradesh GK Exam') + filterLabel;
      desc = 'Specialized test on HP geography, history, rivers, sanctuaries, districts, and temples.';
      selected = getFilteredQuestions('GK - Himachal Pradesh');
    } else if (modeKey === 'gk_only') {
      title = (isPractice ? 'General Knowledge & Science Practice' : 'General Knowledge & Science Exam') + filterLabel;
      desc = 'Constitution, 1991 Economic Reforms, RTI Act, and General Science questions.';
      selected = getFilteredQuestions('GK');
    } else if (modeKey === 'math_only') {
      title = (isPractice ? 'Quantitative Aptitude & Math Practice' : 'Quantitative Aptitude & Math Exam') + filterLabel;
      desc = 'Arithmetic, linear equations, percentages, profit & loss, and time & work.';
      selected = getFilteredQuestions('Math');
    } else if (modeKey === 'hindi_only') {
      title = (isPractice ? 'General Hindi (सामान्य हिन्दी) Practice' : 'General Hindi Exam') + filterLabel;
      desc = 'हिन्दी व्याकरण, मुहावरे, लोकोक्तियाँ, विलोम, पर्यायवाची, और शुद्ध वर्तनी।';
      selected = getFilteredQuestions('Hindi');
    } else if (modeKey === 'english_only') {
      title = (isPractice ? 'General English Practice' : 'General English Exam') + filterLabel;
      desc = 'Vocabulary, idioms, sentence rearrangement, antonyms, and error identification.';
      selected = getFilteredQuestions('English');
    } else if (modeKey === 'reasoning_only') {
      title = (isPractice ? 'Logical Reasoning Practice' : 'Logical Reasoning Exam') + filterLabel;
      desc = 'Alphabet series, coding-decoding, floor puzzles, and logical deduction.';
      selected = getFilteredQuestions('Reasoning');
    }

    if (!selected.length) {
      if (questionFilter === 'ai') {
        alert('No AI-generated questions found for this category yet! Go to the "AI & Personal Question Paper Builder" tab and generate some questions with this subject tag.');
      } else {
        alert('No questions found for this category.');
      }
      return;
    }

    // Compute Sectional Breakdown
    const tagCounts = {};
    selected.forEach((q) => {
      tagCounts[q.tag] = (tagCounts[q.tag] || 0) + 1;
    });
    const breakdown = Object.entries(tagCounts).map(([tag, count]) => ({ tag, count }));

    const isAi = questionFilter === 'ai' || selected.every((q) => q.source === 'ai');

    // ONLY the Full Mock Exam (full_mixed) in Exam mode has a 90-minute timer.
    // All normal practice and subject tests are untimed!
    const isFullMock = modeKey === 'full_mixed' && !isPractice && !isAi;
    const isUntimed = !isFullMock;

    setPendingConfig({
      modeKey,
      isPractice,
      isAiPaper: isAi,
      isUntimed,
      isFullMock,
      title,
      desc,
      questions: selected,
      totalQuestions: selected.length,
      durationMinutes: isFullMock ? '90 Minutes' : 'No Timer (Untimed)',
      breakdown,
    });
    setAgreeTerms(true);
    setScreen('instructions');
  };

  // Launch Personal Question Paper (From AI or Custom Mixer)
  const launchPersonalPaper = (questions, title, isPractice = false, isAiPaper = false) => {
    if (!questions || !questions.length) {
      alert('Please select or generate at least 1 question first.');
      return;
    }

    const tagCounts = {};
    questions.forEach((q) => {
      tagCounts[q.tag] = (tagCounts[q.tag] || 0) + 1;
    });
    const breakdown = Object.entries(tagCounts).map(([tag, count]) => ({ tag, count }));

    const isAi = Boolean(isAiPaper || questions.some((q) => q.source === 'ai') || (title && title.toLowerCase().includes('ai')));

    setPendingConfig({
      modeKey: 'personal_custom',
      isPractice,
      isAiPaper: isAi,
      isUntimed: true,
      isFullMock: false,
      title: title || (isAi ? 'AI Generated Question Paper' : 'Personal Question Paper'),
      desc: isAi
        ? `AI Exam paper with ${questions.length} questions (Untimed CBT Exam - answers evaluated at submit).`
        : `Personalized paper with ${questions.length} questions.`,
      questions,
      totalQuestions: questions.length,
      durationMinutes: 'No Timer (Untimed)',
      breakdown,
    });
    setAgreeTerms(true);
    setScreen('instructions');
  };

  // 2. Start Exam Now: Shuffles questions AND options (FULLSCREEN strictly for 90-min Full Mock Exam, Normal View for Practice/Untimed)
  const startExamNow = () => {
    if (!pendingConfig || !pendingConfig.questions.length) return;

    const { isPractice, title, questions, isAiPaper, isFullMock } = pendingConfig;

    // SHUFFLE: 1. Randomize question order. 2. Randomize options A, B, C, D of each question with correct answer mapped.
    const shuffledQuestions = shuffleArray(questions).map((q) => shuffleQuestionOptions(q));

    const isAi = Boolean(isAiPaper || (!isFullMock && questions.some((q) => q.source === 'ai')) || (title && title.toLowerCase().includes('ai')));
    const isTimed = Boolean(isFullMock && !isPractice && !isAi);

    setIsPracticeMode(isPractice);
    setIsAiExamMode(isAi);
    setIsTimedExam(isTimed);
    setExamModeTitle(title);
    setCurrentQuestions(shuffledQuestions);
    setCurrentIndex(0);
    setUserAnswers({});
    setCheckedPractice({});
    setVisited(new Set([0]));
    setShowMobilePalette(false);
    setSecondsLeft(5400); // 90 minutes = 5400 seconds strictly for Full Mock Exam
    setScreen('exam');

    // Official 90-minute Full Mock Exam: Enter Full Screen
    // Normal Practice / Subject Tests / Untimed Modes: Stays in normal view without timer
    if (isTimed) {
      enterFullscreen();
    }
  };

  // Launch any paper directly as an exam (shuffled questions + shuffled options, NO answers shown)
  const launchPaperDirectlyAsExam = (questions, title, isPractice = false, isAi = true) => {
    if (!questions || !questions.length) {
      alert('No questions available in this paper.');
      return;
    }
    // Route via instructions overview so the candidate sees exam details and starts cleanly
    launchPersonalPaper(questions, title, isPractice, isAi);
  };

  // Generate AI Questions, Save to NoSQL Database & Supabase, and Launch Directly as CBT Exam
  const generateAndLaunchAIExam = async (asPractice = false) => {
    if (!aiTopic.trim()) {
      alert('Please enter or select a topic.');
      return;
    }
    setAiLoading(true);
    setAiError('');

    try {
      // 1. Built-in zero-config AI question generation (No API key needed)
      const res = await fetch('/api/generate-questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: aiTopic,
          tag: aiTag,
          count: aiCount,
          difficulty: aiDifficulty,
        }),
      });

      const data = await res.json();
      if (!data.success || !Array.isArray(data.questions) || !data.questions.length) {
        setAiError(data.error || 'Failed to generate questions. Please try again.');
        setAiLoading(false);
        return;
      }

      const questions = data.questions;

      // 2. Automatically save generated paper to NoSQL database / Supabase
      try {
        const paperTitle = `AI Exam: ${aiTopic} (${questions.length} Questions)`;
        const saveRes = await fetch('/api/ai-database', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: paperTitle,
            topic: aiTopic,
            tag: aiTag,
            questions,
          }),
        });
        const saveData = await saveRes.json();
        if (saveData.success && saveData.paper) {
          setSavedAiPapers((prev) => [saveData.paper, ...prev]);
        }
      } catch (saveErr) {
        console.warn('Database save warning:', saveErr);
      }

      // Reload global question bank so AI questions are immediately available for tag-based tests
      await loadAllQuestions();

      // 3. Launch directly into CBT Exam:
      // Questions and options are shuffled, answers are strictly hidden until submit!
      launchPaperDirectlyAsExam(
        questions,
        `AI Exam: ${aiTopic} (${questions.length} Questions)`,
        asPractice
      );
    } catch (err) {
      console.error('AI generation error:', err);
      setAiError('Network error while generating questions: ' + err.message);
    } finally {
      setAiLoading(false);
    }
  };

  // Launch Custom Syllabus Mixer Paper
  const launchMixerPaper = (isPractice = false) => {
    const selected = [];
    Object.entries(mixerCounts).forEach(([tag, count]) => {
      const filtered = allQuestions.filter((q) => q.tag === tag);
      const shuffled = shuffleArray(filtered).slice(0, count);
      selected.push(...shuffled);
    });

    if (!selected.length) {
      alert('Please select at least 1 question.');
      return;
    }

    launchPersonalPaper(
      selected,
      `Custom Syllabus Paper (${selected.length} Questions)`,
      isPractice
    );
  };

  // Add Custom Question Form Submission
  const handleAddCustomQuestion = (e) => {
    e.preventDefault();
    if (!customForm.question.trim() || !customForm.optionA.trim() || !customForm.optionB.trim()) {
      alert('Please enter question stem and at least options A and B.');
      return;
    }

    const newQ = {
      question: customForm.question,
      question_hi: customForm.question_hi || customForm.question,
      options: {
        A: customForm.optionA,
        B: customForm.optionB,
        C: customForm.optionC || '',
        D: customForm.optionD || '',
      },
      options_hi: {
        A: customForm.optionA,
        B: customForm.optionB,
        C: customForm.optionC || '',
        D: customForm.optionD || '',
      },
      correct_answer: customForm.correct_answer,
      tag: customForm.tag || 'Computer',
      explanation: 'User created personal question.',
    };

    setAiGeneratedQuestions((prev) => [newQ, ...prev]);
    setCustomForm({
      question: '',
      question_hi: '',
      optionA: '',
      optionB: '',
      optionC: '',
      optionD: '',
      correct_answer: 'A',
      tag: 'Computer',
    });
    alert('Question added to your Personal Question Paper!');
  };

  const removeGeneratedQuestion = (idx) => {
    setAiGeneratedQuestions((prev) => prev.filter((_, i) => i !== idx));
  };

  const selectOption = useCallback((letter) => {
    setUserAnswers((prev) => ({
      ...prev,
      [currentIndex]: {
        selected: letter,
        status: 'answered',
      },
    }));
  }, [currentIndex]);

  const clearCurrentResponse = useCallback(() => {
    setUserAnswers((prev) => {
      if (!prev[currentIndex]) return prev;
      const copy = { ...prev };
      delete copy[currentIndex].selected;
      copy[currentIndex].status = 'unanswered';
      return copy;
    });
    setCheckedPractice((prev) => {
      if (!prev[currentIndex]) return prev;
      const copy = { ...prev };
      delete copy[currentIndex];
      return copy;
    });
  }, [currentIndex]);

  const nextQuestion = useCallback(() => {
    setCurrentIndex((prevIdx) => {
      if (prevIdx < currentQuestions.length - 1) {
        const nextIdx = prevIdx + 1;
        setVisited((prev) => {
          if (prev.has(nextIdx)) return prev;
          const next = new Set(prev);
          next.add(nextIdx);
          return next;
        });
        return nextIdx;
      }
      return prevIdx;
    });
  }, [currentQuestions.length]);

  const prevQuestion = useCallback(() => {
    setCurrentIndex((prevIdx) => {
      if (prevIdx > 0) {
        const pIdx = prevIdx - 1;
        setVisited((prev) => {
          if (prev.has(pIdx)) return prev;
          const next = new Set(prev);
          next.add(pIdx);
          return next;
        });
        return pIdx;
      }
      return prevIdx;
    });
  }, []);

  const goToQuestion = useCallback((idx) => {
    setCurrentIndex(idx);
    setShowMobilePalette(false);
    setVisited((prev) => {
      if (prev.has(idx)) return prev;
      const next = new Set(prev);
      next.add(idx);
      return next;
    });
  }, []);

  const markForReviewAndNext = useCallback(() => {
    setUserAnswers((prev) => ({
      ...prev,
      [currentIndex]: {
        ...(prev[currentIndex] || {}),
        status: 'marked',
      },
    }));
    nextQuestion();
  }, [currentIndex, nextQuestion]);

  const saveAndNext = useCallback(() => {
    setUserAnswers((prev) => {
      if (prev[currentIndex]?.selected) {
        return {
          ...prev,
          [currentIndex]: {
            ...prev[currentIndex],
            status: 'answered',
          },
        };
      }
      return prev;
    });

    if (currentIndex >= currentQuestions.length - 1) {
      if (!isPracticeMode) {
        setShowSubmitModal(true);
      } else {
        finishExam();
      }
    } else {
      nextQuestion();
    }
  }, [currentIndex, currentQuestions.length, isPracticeMode, finishExam, nextQuestion]);

  const toggleCheckPracticeAnswer = () => {
    setCheckedPractice((prev) => ({
      ...prev,
      [currentIndex]: !prev[currentIndex],
    }));
  };

  const handleReturnToDashboard = () => {
    if (screen === 'instructions') {
      setScreen('mode');
      return;
    }
    if (
      isPracticeMode ||
      confirm('Are you sure you want to leave this exam? Progress will not be saved.')
    ) {
      exitFullscreen();
      if (timerRef.current) clearInterval(timerRef.current);
      setScreen('mode');
    }
  };

  // Keyboard navigation with passive listener & stable ref (zero layout thrashing)
  const examStateRef = useRef({ screen, currentIndex, currentQuestions, selectOption, saveAndNext, prevQuestion });
  useEffect(() => {
    examStateRef.current = { screen, currentIndex, currentQuestions, selectOption, saveAndNext, prevQuestion };
  });

  useEffect(() => {
    const handleKeyDown = (e) => {
      const state = examStateRef.current;
      if (state.screen !== 'exam') return;
      if (['1', 'a', 'A'].includes(e.key)) state.selectOption('A');
      if (['2', 'b', 'B'].includes(e.key)) state.selectOption('B');
      if (['3', 'c', 'C'].includes(e.key)) state.selectOption('C');
      if (['4', 'd', 'D'].includes(e.key)) state.selectOption('D');
      if (e.key === 'ArrowRight') state.saveAndNext();
      if (e.key === 'ArrowLeft') state.prevQuestion();
    };
    window.addEventListener('keydown', handleKeyDown, { passive: true });
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Current Question
  const curQ = currentQuestions[currentIndex];

  // Memoized Palette counts (only re-computes when answers/visited change)
  const { countAnswered, countMarked, countUnanswered, countUnvisited } = useMemo(() => {
    let answered = 0;
    let marked = 0;
    Object.values(userAnswers).forEach((a) => {
      if (a.selected && a.status === 'answered') answered++;
      else if (a.status === 'marked') marked++;
    });
    const unans = Math.max(0, visited.size - answered - marked);
    const unvis = Math.max(0, currentQuestions.length - visited.size);
    return {
      countAnswered: answered,
      countMarked: marked,
      countUnanswered: unans,
      countUnvisited: unvis,
    };
  }, [userAnswers, visited.size, currentQuestions.length]);

  // Memoized Exam Sections (O(N) single loop instead of O(N^2) on every render)
  const examSections = useMemo(() => {
    if (!currentQuestions.length) return [];
    const secMap = new Map();
    currentQuestions.forEach((q, idx) => {
      const tag = q.tag || 'Other';
      if (!secMap.has(tag)) {
        secMap.set(tag, { tag, count: 1, firstIdx: idx });
      } else {
        secMap.get(tag).count++;
      }
    });
    return Array.from(secMap.values());
  }, [currentQuestions]);

  // Memoized Admin Filtered Questions for Instant Filtering & Pagination (Zero Lag)
  const adminFilteredQuestions = useMemo(() => {
    if (currentView !== 'admin' || adminTab !== 'manage') return [];
    const searchLower = adminSearch.toLowerCase().trim();
    return allQuestions.filter((q) => {
      if (adminTagFilter !== 'all' && q.tag !== adminTagFilter) return false;
      if (adminSourceFilter === 'default' && q.source === 'ai') return false;
      if (adminSourceFilter === 'ai' && q.source !== 'ai') return false;
      if (searchLower) {
        const matchQ = (q.question || '').toLowerCase().includes(searchLower);
        const matchQHi = (q.question_hi || '').toLowerCase().includes(searchLower);
        const matchOpts = Object.values(q.options || {}).some((v) =>
          String(v).toLowerCase().includes(searchLower)
        );
        return matchQ || matchQHi || matchOpts;
      }
      return true;
    });
  }, [currentView, adminTab, allQuestions, adminTagFilter, adminSourceFilter, adminSearch]);

  // Filtered Review List
  const filteredReview = reviewList.filter((item) => {
    if (reviewFilter === 'all') return true;
    return item.status === reviewFilter;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', background: 'var(--bg)' }}>
      {/* Top Header */}
      <header className="exam-header">
        <div className="brand">
          <span className="brand-badge">HP JOA (IT)</span>
          <span className="brand-title">
            {currentView === 'admin'
              ? 'Question Bank Administration & AI Studio'
              : screen === 'exam'
              ? examModeTitle
              : screen === 'instructions'
              ? 'Exam Instructions & Overview'
              : screen === 'result'
              ? 'Test Result & Solution Review'
              : 'Examination & Practice Portal'}
          </span>
          {screen === 'exam' && currentView === 'user' && (
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: '600',
                padding: '0.2rem 0.5rem',
                borderRadius: '4px',
                background: isPracticeMode
                  ? '#0284c7'
                  : isTimedExam
                  ? '#dc2626'
                  : isAiExamMode
                  ? '#059669'
                  : '#4f46e5',
                color: '#fff',
                marginLeft: '0.5rem',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              {isPracticeMode
                ? '📖 Practice Mode (Untimed)'
                : isTimedExam
                ? '🎯 Full Mock Exam (90 Mins CBT)'
                : isAiExamMode
                ? '🤖 AI Exam (Untimed CBT)'
                : '📝 Untimed Exam'}
            </span>
          )}
        </div>

        {/* View Switcher: Student Portal vs Admin Panel (Shown ONLY on Dashboard to avoid header test overlap) */}
        {screen === 'mode' && (
          <div className="view-switcher">
            <button
              className={`view-btn ${currentView === 'user' ? 'active' : ''}`}
              onClick={() => setCurrentView('user')}
            >
              🎓 Student Portal
            </button>
            <button
              className={`view-btn ${currentView === 'admin' ? 'admin-active' : ''}`}
              onClick={() => setCurrentView('admin')}
            >
              🛡️ Admin Panel
            </button>
          </div>
        )}

        {/* TIMER: Displayed ONLY for Full Mock Exam (strictly 90 minutes). Untimed for all normal practice and subject tests */}
        {screen === 'exam' && isTimedExam && (
          <ExamTimer
            initialSeconds={5400}
            onExpire={finishExam}
            isFullscreen={isFullscreen}
            onToggleFullscreen={toggleFullscreen}
          />
        )}

        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          {screen === 'instructions' && (
            <button className="btn btn-outline" onClick={handleReturnToDashboard}>
              ← Dashboard
            </button>
          )}

          {screen === 'exam' && (
            <>
              <button className="btn btn-outline" onClick={handleReturnToDashboard}>
                🏠 Dashboard
              </button>
              {!isPracticeMode ? (
                <button className="btn btn-success" onClick={() => setShowSubmitModal(true)}>
                  Submit Test
                </button>
              ) : (
                <button className="btn btn-primary" onClick={finishExam}>
                  Finish & Review
                </button>
              )}
            </>
          )}

          {screen === 'result' && (
            <button className="btn btn-primary" onClick={() => setScreen('mode')}>
              Take Another Test
            </button>
          )}
        </div>
      </header>

      {/* SCREEN 1: Mode Selection Dashboard */}
      {currentView === 'user' && screen === 'mode' && (
        <main className="dashboard-container">
          {/* Hero Banner */}
          <div className="dashboard-hero">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
              <div>
                <h1 style={{ fontSize: '1.75rem', marginBottom: '0.5rem', color: '#0f172a' }}>
                  HP Junior Office Assistant (IT) Examination Portal
                </h1>
                <p style={{ color: 'var(--text-muted)', lineHeight: '1.5', maxWidth: '780px' }}>
                  Prepare with official exam papers or build your own <strong>Personal Question Paper with AI</strong>.
                  Exams run in standard normal view with shuffled questions and options.
                </p>
              </div>
            </div>

            {/* Mode Switcher Tabs */}
            <div className="mode-switcher-tabs">
              <button
                className={`btn ${activeTab === 'exam' ? 'btn-primary' : 'btn-outline'}`}
                style={{
                  padding: '0.65rem 1.25rem',
                  fontSize: '0.95rem',
                  fontWeight: 600,
                  color: activeTab === 'exam' ? '#fff' : 'var(--text-main)',
                  borderColor: activeTab === 'exam' ? 'var(--primary)' : 'var(--border)',
                }}
                onClick={() => setActiveTab('exam')}
              >
                🎯 Official Exam Papers (90 Mins)
              </button>
              <button
                className={`btn ${activeTab === 'practice' ? 'btn-primary' : 'btn-outline'}`}
                style={{
                  padding: '0.65rem 1.25rem',
                  fontSize: '0.95rem',
                  fontWeight: 600,
                  color: activeTab === 'practice' ? '#fff' : 'var(--text-main)',
                  borderColor: activeTab === 'practice' ? 'var(--primary)' : 'var(--border)',
                }}
                onClick={() => setActiveTab('practice')}
              >
                📖 Practice Mode (No Timer)
              </button>
              <button
                className={`btn ${activeTab === 'personal' ? 'btn-primary' : 'btn-outline'}`}
                style={{
                  padding: '0.65rem 1.25rem',
                  fontSize: '0.95rem',
                  fontWeight: 600,
                  color: activeTab === 'personal' ? '#fff' : '#4f46e5',
                  borderColor: activeTab === 'personal' ? '#4f46e5' : '#c7d2fe',
                  background: activeTab === 'personal' ? '#4f46e5' : '#eef2ff',
                }}
                onClick={() => setActiveTab('personal')}
              >
                🤖 AI & Personal Question Paper Builder
              </button>
            </div>
          </div>

          {/* TAB 1: OFFICIAL EXAM MODE */}
          {activeTab === 'exam' && (
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '1rem',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                }}
              >
                <h2 style={{ fontSize: '1.25rem', color: '#1e293b' }}>
                  🎯 Official CBT Exam Papers (90 Minutes • Normal View)
                </h2>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  Questions & options randomized. Opens in standard view without forcing full screen.
                </span>
              </div>

              {/* Question Source Filter Bar */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  background: '#fff',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  padding: '0.85rem 1.25rem',
                  marginBottom: '1.25rem',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ fontSize: '1.1rem' }}>🔍</span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#1e293b' }}>
                      Filter Exam Question Source:
                    </div>
                    <div style={{ fontSize: '0.775rem', color: '#64748b' }}>
                      Choose whether tests draw from official default questions, AI generated, or all combined
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    className={`btn ${questionFilter === 'all' ? 'btn-primary' : 'btn-outline'}`}
                    style={{
                      padding: '0.35rem 0.85rem',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      background: questionFilter === 'all' ? '#2563eb' : '#fff',
                      borderColor: questionFilter === 'all' ? '#2563eb' : '#cbd5e1',
                      color: questionFilter === 'all' ? '#fff' : '#334155',
                    }}
                    onClick={() => setQuestionFilter('all')}
                  >
                    🌟 All Questions ({allQuestions.length})
                  </button>
                  <button
                    className={`btn ${questionFilter === 'default' ? 'btn-primary' : 'btn-outline'}`}
                    style={{
                      padding: '0.35rem 0.85rem',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      background: questionFilter === 'default' ? '#0f766e' : '#fff',
                      borderColor: questionFilter === 'default' ? '#0f766e' : '#cbd5e1',
                      color: questionFilter === 'default' ? '#fff' : '#0f766e',
                    }}
                    onClick={() => setQuestionFilter('default')}
                  >
                    🏛️ Default Only ({allQuestions.filter((q) => q.source !== 'ai').length})
                  </button>
                  <button
                    className={`btn ${questionFilter === 'ai' ? 'btn-primary' : 'btn-outline'}`}
                    style={{
                      padding: '0.35rem 0.85rem',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      background: questionFilter === 'ai' ? '#7c3aed' : '#fff',
                      borderColor: questionFilter === 'ai' ? '#7c3aed' : '#cbd5e1',
                      color: questionFilter === 'ai' ? '#fff' : '#7c3aed',
                    }}
                    onClick={() => setQuestionFilter('ai')}
                  >
                    🤖 AI Generated Only ({allQuestions.filter((q) => q.source === 'ai').length})
                  </button>
                </div>
              </div>

              <div className="modes-grid">
                {/* 1. Full Mixed Exam */}
                <div className="mode-card featured" onClick={() => openExamOverview('full_mixed', false)}>
                  <div>
                    <div className="mode-card-header">
                      <span className="mode-icon">🎯</span>
                      <div>
                        <div className="mode-title">Full Mock Exam (Mixed Pattern)</div>
                        <span className="mode-badge">
                          {questionFilter === 'all'
                            ? `${allQuestions.length} Total Questions`
                            : questionFilter === 'ai'
                            ? `${allQuestions.filter((q) => q.source === 'ai').length} AI Questions`
                            : '120 Official Pattern'}
                        </span>
                      </div>
                    </div>
                    <p className="mode-desc">
                      Mixed syllabus paper following HP JOA (IT) pattern with sectional navigation tabs across all subjects.
                    </p>
                  </div>
                  <div className="mode-meta">
                    <span style={{ fontWeight: 600, color: '#dc2626' }}>⏱️ 90 Minutes (Timed CBT)</span>
                    <span>Click to Open Overview →</span>
                  </div>
                </div>

                {/* 2. Computer Only Exam */}
                <div className="mode-card" onClick={() => openExamOverview('computer_only', false)}>
                  <div>
                    <div className="mode-card-header">
                      <span className="mode-icon">💻</span>
                      <div>
                        <div className="mode-title">Computer Knowledge Only Exam</div>
                        <span className="mode-badge">
                          {getFilteredQuestions('Computer').length} IT Questions
                          {questionFilter === 'all' &&
                            allQuestions.filter((q) => q.tag === 'Computer' && q.source === 'ai').length > 0 &&
                            ` (+${allQuestions.filter((q) => q.tag === 'Computer' && q.source === 'ai').length} AI)`}
                        </span>
                      </div>
                    </div>
                    <p className="mode-desc">
                      Pure Computer & IT questions only. Focuses on Hardware, OS, Networking, DBMS, SQL, MS Office, and Linux.
                    </p>
                  </div>
                  <div className="mode-meta">
                    <span style={{ fontWeight: 600, color: '#0284c7' }}>🌱 Untimed Practice</span>
                    <span>Click to Open Overview →</span>
                  </div>
                </div>

                {/* 3. HP GK */}
                <div className="mode-card" onClick={() => openExamOverview('hp_gk_only', false)}>
                  <div>
                    <div className="mode-card-header">
                      <span className="mode-icon">🏔️</span>
                      <div>
                        <div className="mode-title">Himachal Pradesh GK Exam</div>
                        <span className="mode-badge">
                          {getFilteredQuestions('GK - Himachal Pradesh').length} HP GK Questions
                        </span>
                      </div>
                    </div>
                    <p className="mode-desc">
                      HP history, geography, rivers, wildlife sanctuaries, districts, Ghadar party Mandi conspiracy, and state symbols.
                    </p>
                  </div>
                  <div className="mode-meta">
                    <span style={{ fontWeight: 600, color: '#0284c7' }}>🌱 Untimed Practice</span>
                    <span>Click to Open Overview →</span>
                  </div>
                </div>

                {/* 4. India GK */}
                <div className="mode-card" onClick={() => openExamOverview('gk_only', false)}>
                  <div>
                    <div className="mode-card-header">
                      <span className="mode-icon">🇮🇳</span>
                      <div>
                        <div className="mode-title">General Knowledge & Science Exam</div>
                        <span className="mode-badge">
                          {getFilteredQuestions('GK').length} GK Questions
                        </span>
                      </div>
                    </div>
                    <p className="mode-desc">
                      Constitution (Article 39, UPSC), 1991 Economic Reforms, RTI Act 2005, Digestive Enzymes, and Acids & Bases.
                    </p>
                  </div>
                  <div className="mode-meta">
                    <span style={{ fontWeight: 600, color: '#0284c7' }}>🌱 Untimed Practice</span>
                    <span>Click to Open Overview →</span>
                  </div>
                </div>

                {/* 5. Math */}
                <div className="mode-card" onClick={() => openExamOverview('math_only', false)}>
                  <div>
                    <div className="mode-card-header">
                      <span className="mode-icon">📐</span>
                      <div>
                        <div className="mode-title">Quantitative Aptitude & Math</div>
                        <span className="mode-badge">
                          {getFilteredQuestions('Math').length} Math Questions
                        </span>
                      </div>
                    </div>
                    <p className="mode-desc">
                      Arithmetic, linear systems, averages, percentages, profit & loss, simple and compound interest, work & time.
                    </p>
                  </div>
                  <div className="mode-meta">
                    <span style={{ fontWeight: 600, color: '#0284c7' }}>🌱 Untimed Practice</span>
                    <span>Click to Open Overview →</span>
                  </div>
                </div>

                {/* 6. Hindi */}
                <div className="mode-card" onClick={() => openExamOverview('hindi_only', false)}>
                  <div>
                    <div className="mode-card-header">
                      <span className="mode-icon">✍️</span>
                      <div>
                        <div className="mode-title">General Hindi (सामान्य हिन्दी)</div>
                        <span className="mode-badge">
                          {getFilteredQuestions('Hindi').length} Hindi Questions
                        </span>
                      </div>
                    </div>
                    <p className="mode-desc">
                      हिन्दी व्याकरण, मुहावरे, लोकोक्तियाँ, विलोम, पर्यायवाची, वाक्यांश के लिए सार्थक शब्द, और शुद्ध वर्तनी।
                    </p>
                  </div>
                  <div className="mode-meta">
                    <span style={{ fontWeight: 600, color: '#0284c7' }}>🌱 Untimed Practice</span>
                    <span>Click to Open Overview →</span>
                  </div>
                </div>

                {/* 7. English */}
                <div className="mode-card" onClick={() => openExamOverview('english_only', false)}>
                  <div>
                    <div className="mode-card-header">
                      <span className="mode-icon">📖</span>
                      <div>
                        <div className="mode-title">General English Exam</div>
                        <span className="mode-badge">
                          {getFilteredQuestions('English').length} English Questions
                        </span>
                      </div>
                    </div>
                    <p className="mode-desc">
                      One-word substitutions, idioms and proverbs, sentence rearrangement, antonyms, and error identification.
                    </p>
                  </div>
                  <div className="mode-meta">
                    <span style={{ fontWeight: 600, color: '#0284c7' }}>🌱 Untimed Practice</span>
                    <span>Click to Open Overview →</span>
                  </div>
                </div>

                {/* 8. Reasoning */}
                <div className="mode-card" onClick={() => openExamOverview('reasoning_only', false)}>
                  <div>
                    <div className="mode-card-header">
                      <span className="mode-icon">🧠</span>
                      <div>
                        <div className="mode-title">Logical Reasoning Exam</div>
                        <span className="mode-badge">
                          {getFilteredQuestions('Reasoning').length} Reasoning Questions
                        </span>
                      </div>
                    </div>
                    <p className="mode-desc">
                      Alphabetical order, coding-decoding, odd one out, floor puzzle, dictionary order, and logical deduction.
                    </p>
                  </div>
                  <div className="mode-meta">
                    <span style={{ fontWeight: 600, color: '#0284c7' }}>🌱 Untimed Practice</span>
                    <span>Click to Open Overview →</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: PRACTICE MODE */}
          {activeTab === 'practice' && (
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '1rem',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                }}
              >
                <h2 style={{ fontSize: '1.25rem', color: '#1e293b' }}>
                  📖 Self-Paced Practice Mode (Untimed • No Timer)
                </h2>
                <span style={{ fontSize: '0.85rem', color: '#0284c7' }}>
                  💡 Zero timer pressure. Shuffled questions & options with instant solution checking.
                </span>
              </div>

              {/* Practice Question Source Filter Bar */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  background: '#fff',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  padding: '0.85rem 1.25rem',
                  marginBottom: '1.25rem',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ fontSize: '1.1rem' }}>🔍</span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#1e293b' }}>
                      Filter Practice Question Source:
                    </div>
                    <div style={{ fontSize: '0.775rem', color: '#64748b' }}>
                      Practice with official default questions, AI generated, or all
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    className={`btn ${questionFilter === 'all' ? 'btn-primary' : 'btn-outline'}`}
                    style={{
                      padding: '0.35rem 0.85rem',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      background: questionFilter === 'all' ? '#0284c7' : '#fff',
                      borderColor: questionFilter === 'all' ? '#0284c7' : '#cbd5e1',
                      color: questionFilter === 'all' ? '#fff' : '#334155',
                    }}
                    onClick={() => setQuestionFilter('all')}
                  >
                    🌟 All Questions ({allQuestions.length})
                  </button>
                  <button
                    className={`btn ${questionFilter === 'default' ? 'btn-primary' : 'btn-outline'}`}
                    style={{
                      padding: '0.35rem 0.85rem',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      background: questionFilter === 'default' ? '#0f766e' : '#fff',
                      borderColor: questionFilter === 'default' ? '#0f766e' : '#cbd5e1',
                      color: questionFilter === 'default' ? '#fff' : '#0f766e',
                    }}
                    onClick={() => setQuestionFilter('default')}
                  >
                    🏛️ Default Only ({allQuestions.filter((q) => q.source !== 'ai').length})
                  </button>
                  <button
                    className={`btn ${questionFilter === 'ai' ? 'btn-primary' : 'btn-outline'}`}
                    style={{
                      padding: '0.35rem 0.85rem',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      background: questionFilter === 'ai' ? '#7c3aed' : '#fff',
                      borderColor: questionFilter === 'ai' ? '#7c3aed' : '#cbd5e1',
                      color: questionFilter === 'ai' ? '#fff' : '#7c3aed',
                    }}
                    onClick={() => setQuestionFilter('ai')}
                  >
                    🤖 AI Generated ({allQuestions.filter((q) => q.source === 'ai').length})
                  </button>
                </div>
              </div>

              <div className="modes-grid">
                <div className="mode-card featured" onClick={() => openExamOverview('full_mixed', true)}>
                  <div>
                    <div className="mode-card-header">
                      <span className="mode-icon">📚</span>
                      <div>
                        <div className="mode-title">Full Mixed Practice Paper</div>
                        <span className="mode-badge" style={{ background: '#0284c7', color: '#fff' }}>
                          {questionFilter === 'all'
                            ? `${allQuestions.length} Questions`
                            : questionFilter === 'ai'
                            ? `${allQuestions.filter((q) => q.source === 'ai').length} AI Questions`
                            : '120 Practice Questions'}
                        </span>
                      </div>
                    </div>
                    <p className="mode-desc">
                      Practice all subjects in official mixed format. Shuffled questions and options with instant solution reveals.
                    </p>
                  </div>
                  <div className="mode-meta">
                    <span style={{ color: '#0284c7', fontWeight: 600 }}>📖 No Timer</span>
                    <span>Open Overview →</span>
                  </div>
                </div>

                <div className="mode-card" onClick={() => openExamOverview('computer_only', true)}>
                  <div>
                    <div className="mode-card-header">
                      <span className="mode-icon">💻</span>
                      <div>
                        <div className="mode-title">Computer Knowledge Practice</div>
                        <span className="mode-badge" style={{ background: '#0284c7', color: '#fff' }}>
                          {getFilteredQuestions('Computer').length} IT Practice
                          {questionFilter === 'all' &&
                            allQuestions.filter((q) => q.tag === 'Computer' && q.source === 'ai').length > 0 &&
                            ` (+${allQuestions.filter((q) => q.tag === 'Computer' && q.source === 'ai').length} AI)`}
                        </span>
                      </div>
                    </div>
                    <p className="mode-desc">
                      Master Hardware, Networking, C/C++, SQL, Linux, MS Office, and Operating Systems at your own pace.
                    </p>
                  </div>
                  <div className="mode-meta">
                    <span style={{ color: '#0284c7', fontWeight: 600 }}>📖 No Timer</span>
                    <span>Open Overview →</span>
                  </div>
                </div>

                <div className="mode-card" onClick={() => openExamOverview('hp_gk_only', true)}>
                  <div>
                    <div className="mode-card-header">
                      <span className="mode-icon">🏔️</span>
                      <div>
                        <div className="mode-title">Himachal Pradesh GK Practice</div>
                        <span className="mode-badge" style={{ background: '#0284c7', color: '#fff' }}>
                          {getFilteredQuestions('GK - Himachal Pradesh').length} HP GK
                        </span>
                      </div>
                    </div>
                    <p className="mode-desc">
                      Practice HP history, geography, rivers, wildlife sanctuaries, districts, and temples with solutions.
                    </p>
                  </div>
                  <div className="mode-meta">
                    <span style={{ color: '#0284c7', fontWeight: 600 }}>📖 No Timer</span>
                    <span>Open Overview →</span>
                  </div>
                </div>

                <div className="mode-card" onClick={() => openExamOverview('gk_only', true)}>
                  <div>
                    <div className="mode-card-header">
                      <span className="mode-icon">🇮🇳</span>
                      <div>
                        <div className="mode-title">General Knowledge Practice</div>
                        <span className="mode-badge" style={{ background: '#0284c7', color: '#fff' }}>
                          {getFilteredQuestions('GK').length} India & Science
                        </span>
                      </div>
                    </div>
                    <p className="mode-desc">
                      Constitution, Indian Polity, 1991 Economic Reforms, RTI Act, and General Science questions.
                    </p>
                  </div>
                  <div className="mode-meta">
                    <span style={{ color: '#0284c7', fontWeight: 600 }}>📖 No Timer</span>
                    <span>Open Overview →</span>
                  </div>
                </div>

                <div className="mode-card" onClick={() => openExamOverview('math_only', true)}>
                  <div>
                    <div className="mode-card-header">
                      <span className="mode-icon">📐</span>
                      <div>
                        <div className="mode-title">Quantitative Aptitude & Math</div>
                        <span className="mode-badge" style={{ background: '#0284c7', color: '#fff' }}>
                          {getFilteredQuestions('Math').length} Math
                        </span>
                      </div>
                    </div>
                    <p className="mode-desc">
                      Practice arithmetic, equations, percentage, ratios, profit & loss, and time & work step by step.
                    </p>
                  </div>
                  <div className="mode-meta">
                    <span style={{ color: '#0284c7', fontWeight: 600 }}>📖 No Timer</span>
                    <span>Open Overview →</span>
                  </div>
                </div>

                <div className="mode-card" onClick={() => openExamOverview('hindi_only', true)}>
                  <div>
                    <div className="mode-card-header">
                      <span className="mode-icon">✍️</span>
                      <div>
                        <div className="mode-title">General Hindi (सामान्य हिन्दी)</div>
                        <span className="mode-badge" style={{ background: '#0284c7', color: '#fff' }}>
                          {getFilteredQuestions('Hindi').length} हिन्दी व्याकरण
                        </span>
                      </div>
                    </div>
                    <p className="mode-desc">
                      संधि, समास, मुहावरे, पर्यायवाची, विलोम शब्द, और शुद्ध वर्तनी का अभ्यास करें।
                    </p>
                  </div>
                  <div className="mode-meta">
                    <span style={{ color: '#0284c7', fontWeight: 600 }}>📖 No Timer</span>
                    <span>Open Overview →</span>
                  </div>
                </div>

                <div className="mode-card" onClick={() => openExamOverview('english_only', true)}>
                  <div>
                    <div className="mode-card-header">
                      <span className="mode-icon">📖</span>
                      <div>
                        <div className="mode-title">General English Practice</div>
                        <span className="mode-badge" style={{ background: '#0284c7', color: '#fff' }}>
                          {getFilteredQuestions('English').length} English
                        </span>
                      </div>
                    </div>
                    <p className="mode-desc">
                      Practice one-word substitutions, idioms, antonyms, and grammar questions.
                    </p>
                  </div>
                  <div className="mode-meta">
                    <span style={{ color: '#0284c7', fontWeight: 600 }}>📖 No Timer</span>
                    <span>Open Overview →</span>
                  </div>
                </div>

                <div className="mode-card" onClick={() => openExamOverview('reasoning_only', true)}>
                  <div>
                    <div className="mode-card-header">
                      <span className="mode-icon">🧠</span>
                      <div>
                        <div className="mode-title">Logical Reasoning Practice</div>
                        <span className="mode-badge" style={{ background: '#0284c7', color: '#fff' }}>
                          {getFilteredQuestions('Reasoning').length} Reasoning
                        </span>
                      </div>
                    </div>
                    <p className="mode-desc">
                      Practice coding-decoding, alphabetical order, series, and logical reasoning puzzles.
                    </p>
                  </div>
                  <div className="mode-meta">
                    <span style={{ color: '#0284c7', fontWeight: 600 }}>📖 No Timer</span>
                    <span>Open Overview →</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: AI & PERSONAL QUESTION PAPER BUILDER */}
          {activeTab === 'personal' && (
            <div className="ai-creator-container">
              {/* Sub Navigation */}
              <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', borderBottom: '1px solid var(--border)', paddingBottom: '0.75rem' }}>
                <button
                  className={`btn ${personalSubTab === 'ai' ? 'btn-primary' : 'btn-outline'}`}
                  style={{
                    color: personalSubTab === 'ai' ? '#fff' : 'var(--text-main)',
                    borderColor: personalSubTab === 'ai' ? '#4f46e5' : 'var(--border)',
                    background: personalSubTab === 'ai' ? '#4f46e5' : '#fff',
                  }}
                  onClick={() => setPersonalSubTab('ai')}
                >
                  ✨ AI Question Generator
                </button>
                <button
                  className={`btn ${personalSubTab === 'mixer' ? 'btn-primary' : 'btn-outline'}`}
                  style={{
                    color: personalSubTab === 'mixer' ? '#fff' : 'var(--text-main)',
                    borderColor: personalSubTab === 'mixer' ? '#4f46e5' : 'var(--border)',
                    background: personalSubTab === 'mixer' ? '#4f46e5' : '#fff',
                  }}
                  onClick={() => setPersonalSubTab('mixer')}
                >
                  🛠️ Custom Syllabus Mixer
                </button>
                <button
                  className={`btn ${personalSubTab === 'custom' ? 'btn-primary' : 'btn-outline'}`}
                  style={{
                    color: personalSubTab === 'custom' ? '#fff' : 'var(--text-main)',
                    borderColor: personalSubTab === 'custom' ? '#4f46e5' : 'var(--border)',
                    background: personalSubTab === 'custom' ? '#4f46e5' : '#fff',
                  }}
                  onClick={() => setPersonalSubTab('custom')}
                >
                  ✍️ Add Custom Question
                </button>
              </div>

              {/* 1. AI Question Generator */}
              {personalSubTab === 'ai' && (
                <div className="ai-card featured">
                  <div className="ai-header">
                    <span className="ai-header-icon">🤖</span>
                    <div>
                      <h2 style={{ fontSize: '1.25rem', color: '#1e1b4b', marginBottom: '0.2rem' }}>
                        AI Question Paper Generator
                      </h2>
                      <p style={{ color: '#6b7280', fontSize: '0.875rem' }}>
                        Generate new exam-standard questions instantly in English & हिन्दी using keyless AI model inference. All generated questions are automatically saved into your tag-based question bank (Computer, GK, HP GK, etc.) and filterable on the dashboard!
                      </p>
                    </div>
                  </div>

                  {/* Generator Form */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
                    <div className="ai-input-group" style={{ gridColumn: '1 / -1' }}>
                      <label className="ai-label">Topic / Specific Subject Prompt</label>
                      <input
                        type="text"
                        className="ai-input"
                        placeholder="e.g. Computer Networks & OSI Model, Python, HP Rivers & History, SQL Joins..."
                        value={aiTopic}
                        onChange={(e) => setAiTopic(e.target.value)}
                      />
                      {/* Topic chips for quick pick */}
                      <div className="ai-chips-wrap">
                        {[
                          'Computer Networks & OSI',
                          'Operating Systems & Linux',
                          'SQL & DBMS Queries',
                          'Python Programming',
                          'Himachal Pradesh GK',
                          'MS Excel & Office',
                          'Cyber Security & Viruses',
                        ].map((chip) => (
                          <button
                            key={chip}
                            type="button"
                            className={`ai-chip ${aiTopic === chip ? 'active' : ''}`}
                            onClick={() => setAiTopic(chip)}
                          >
                            {chip}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="ai-input-group">
                      <label className="ai-label">Number of Questions</label>
                      <select
                        className="ai-select"
                        value={aiCount}
                        onChange={(e) => setAiCount(parseInt(e.target.value, 10))}
                      >
                        <option value={5}>5 Questions (Quick Quiz)</option>
                        <option value={10}>10 Questions</option>
                        <option value={15}>15 Questions</option>
                        <option value={20}>20 Questions</option>
                        <option value={25}>25 Questions</option>
                        <option value={30}>30 Questions (Full Paper)</option>
                      </select>
                    </div>

                    <div className="ai-input-group">
                      <label className="ai-label">Subject Category Tag</label>
                      <select
                        className="ai-select"
                        value={aiTag}
                        onChange={(e) => setAiTag(e.target.value)}
                      >
                        <option value="Computer">Computer</option>
                        <option value="GK - Himachal Pradesh">GK - Himachal Pradesh</option>
                        <option value="GK">General Knowledge</option>
                        <option value="Math">Quantitative Aptitude</option>
                        <option value="Reasoning">Reasoning</option>
                        <option value="Hindi">General Hindi</option>
                        <option value="English">General English</option>
                      </select>
                    </div>

                    <div className="ai-input-group">
                      <label className="ai-label">Difficulty Level</label>
                      <select
                        className="ai-select"
                        value={aiDifficulty}
                        onChange={(e) => setAiDifficulty(e.target.value)}
                      >
                        <option value="Easy">Easy (Basic Concepts)</option>
                        <option value="Medium">Medium (Official Exam Standard)</option>
                        <option value="Hard">Hard (Deep Technical)</option>
                      </select>
                    </div>
                  </div>

                  {/* Engine Banner */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.6rem',
                      background: '#f0fdf4',
                      border: '1px solid #bbf7d0',
                      padding: '0.75rem 1rem',
                      borderRadius: '8px',
                      marginBottom: '1.25rem',
                      color: '#166534',
                      fontSize: '0.875rem',
                    }}
                  >
                    <span style={{ fontSize: '1.25rem' }}>⚡</span>
                    <div>
                      <strong>Keyless AI Model Link + Tag-Based Question Bank:</strong> Generates questions using keyless AI model inference (no API key required). Questions are automatically saved under their category tag (e.g. <code>{aiTag}</code>) and can be tested under the Official Exam & Practice tabs using the <strong>AI Questions Filter</strong>.
                    </div>
                  </div>

                  {aiError && (
                    <div style={{ padding: '0.75rem', background: '#fee2e2', color: '#b91c1c', borderRadius: '8px', marginBottom: '1rem', fontSize: '0.9rem' }}>
                      ⚠️ {aiError}
                    </div>
                  )}

                  {/* Generation Actions: Directly Launch Exam with Answers Hidden */}
                  <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
                    <button
                      className="btn btn-primary"
                      style={{
                        padding: '0.85rem 1.6rem',
                        fontSize: '0.95rem',
                        fontWeight: 700,
                        background: '#2563eb',
                        borderColor: '#2563eb',
                        boxShadow: '0 4px 12px rgba(37,99,235,0.25)',
                        cursor: aiLoading ? 'not-allowed' : 'pointer',
                      }}
                      disabled={aiLoading}
                      onClick={() => generateAndLaunchAIExam(false)}
                    >
                      {aiLoading ? '⏳ Generating AI Exam & Saving...' : `🚀 Generate & Start ${aiCount}-Question AI Exam`}
                    </button>
                    <button
                      className="btn btn-outline"
                      style={{
                        padding: '0.85rem 1.25rem',
                        fontSize: '0.9rem',
                        fontWeight: 600,
                        borderColor: '#0284c7',
                        color: '#0284c7',
                        cursor: aiLoading ? 'not-allowed' : 'pointer',
                      }}
                      disabled={aiLoading}
                      onClick={() => generateAndLaunchAIExam(true)}
                    >
                      📖 Practice Mode (Untimed)
                    </button>
                    <span style={{ fontSize: '0.825rem', color: '#64748b' }}>
                      * Answers strictly hidden during exam; submit on question {aiCount} to view score & solution.
                    </span>
                  </div>

                  {/* Saved AI Question Papers from NoSQL Database */}
                  <div style={{ marginTop: '2.5rem', borderTop: '1px solid #e2e8f0', paddingTop: '1.5rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <div>
                        <h3 style={{ fontSize: '1.15rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span>📚 Saved AI Question Papers (NoSQL Database)</span>
                          <span style={{ fontSize: '0.75rem', padding: '0.15rem 0.55rem', borderRadius: '12px', background: '#dbeafe', color: '#1e40af', fontWeight: 600 }}>
                            {savedAiPapers.length} Papers Saved
                          </span>
                        </h3>
                        <p style={{ fontSize: '0.85rem', color: '#64748b', margin: '0.2rem 0 0' }}>
                          All generated AI papers are stored in your database. Re-attempt them anytime with answers hidden!
                        </p>
                      </div>
                      <button
                        className="btn btn-outline"
                        style={{ fontSize: '0.8rem', padding: '0.35rem 0.75rem' }}
                        onClick={loadSavedAiPapers}
                      >
                        🔄 Refresh Papers
                      </button>
                    </div>

                    {savedAiPapers.length === 0 ? (
                      <div style={{ padding: '2rem', textAlign: 'center', background: '#f8fafc', borderRadius: '8px', border: '1px dashed #cbd5e1', color: '#64748b', fontSize: '0.9rem' }}>
                        No saved AI papers in database yet. Click the button above to generate and take your first AI exam!
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                        {savedAiPapers.map((paper) => (
                          <div
                            key={paper.id}
                            style={{
                              padding: '1rem',
                              background: '#fff',
                              border: '1px solid #e2e8f0',
                              borderRadius: '8px',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              flexWrap: 'wrap',
                              gap: '0.75rem',
                              boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                            }}
                          >
                            <div>
                              <div style={{ fontWeight: 700, color: '#1e293b', fontSize: '0.95rem', marginBottom: '0.25rem' }}>
                                {paper.title || paper.topic}
                              </div>
                              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', fontSize: '0.8rem', color: '#64748b' }}>
                                <span className="q-tag-badge">{paper.tag || 'Computer'}</span>
                                <span>•</span>
                                <span>{paper.totalQuestions || paper.questions?.length || 0} Questions</span>
                                <span>•</span>
                                <span>
                                  {paper.timestamp
                                    ? new Date(paper.timestamp).toLocaleDateString(undefined, {
                                        month: 'short',
                                        day: 'numeric',
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })
                                    : 'Saved Paper'}
                                </span>
                              </div>
                            </div>
                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                              <button
                                className="btn btn-primary"
                                style={{ fontSize: '0.85rem', padding: '0.4rem 0.85rem', background: '#2563eb' }}
                                onClick={() => launchPaperDirectlyAsExam(paper.questions, paper.title, false)}
                              >
                                ▶ Start Exam (Answers Hidden)
                              </button>
                              <button
                                className="btn btn-outline"
                                style={{ fontSize: '0.85rem', padding: '0.4rem 0.85rem', borderColor: '#0284c7', color: '#0284c7' }}
                                onClick={() => launchPaperDirectlyAsExam(paper.questions, `Practice: ${paper.title}`, true)}
                              >
                                📖 Practice
                              </button>
                              <button
                                className="btn btn-outline"
                                style={{ fontSize: '0.85rem', padding: '0.4rem 0.6rem', borderColor: '#ef4444', color: '#ef4444' }}
                                onClick={() => deleteSavedAiPaper(paper.id)}
                                title="Delete Paper"
                              >
                                🗑️
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 2. Custom Syllabus Mixer */}
              {personalSubTab === 'mixer' && (
                <div className="ai-card">
                  <div className="ai-header">
                    <span className="ai-header-icon" style={{ background: '#dbeafe' }}>🛠️</span>
                    <div>
                      <h2 style={{ fontSize: '1.25rem', color: '#0f172a', marginBottom: '0.2rem' }}>
                        Personal Syllabus Paper Mixer
                      </h2>
                      <p style={{ color: '#64748b', fontSize: '0.875rem' }}>
                        Customize exact question counts per subject from the 942 verified question bank to build your personalized exam paper.
                      </p>
                    </div>
                  </div>

                  <div className="mixer-slider-grid">
                    {Object.entries(mixerCounts).map(([tag, count]) => {
                      const maxAvailable = allQuestions.filter((q) => q.tag === tag).length;
                      return (
                        <div key={tag} className="mixer-item">
                          <div className="mixer-item-header">
                            <span>{tag}</span>
                            <span className="mixer-counter-badge">{count} Questions</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={Math.min(maxAvailable, 100)}
                            value={count}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10);
                              setMixerCounts((prev) => ({ ...prev, [tag]: val }));
                            }}
                            style={{ accentColor: '#2563eb', cursor: 'pointer' }}
                          />
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: '#64748b' }}>
                            <span>0</span>
                            <span>Available: {maxAvailable}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: '8px', border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                    <div>
                      <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>
                        Total Paper Size:{' '}
                        <span style={{ color: '#2563eb' }}>
                          {Object.values(mixerCounts).reduce((a, b) => a + b, 0)} Questions
                        </span>
                      </div>
                      <div style={{ fontSize: '0.825rem', color: '#64748b' }}>
                        Questions and option positions will be randomized.
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '0.75rem' }}>
                      <button
                        className="btn btn-outline"
                        style={{ borderColor: '#0284c7', color: '#0284c7', fontWeight: 600 }}
                        onClick={() => launchMixerPaper(true)}
                      >
                        📖 Practice Custom Paper (No Timer)
                      </button>
                      <button
                        className="btn btn-primary"
                        style={{ background: '#2563eb', fontWeight: 700 }}
                        onClick={() => launchMixerPaper(false)}
                      >
                        🚀 Launch Personal Exam
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 3. Add Custom Question Form */}
              {personalSubTab === 'custom' && (
                <div className="ai-card">
                  <div className="ai-header">
                    <span className="ai-header-icon" style={{ background: '#fef3c7' }}>✍️</span>
                    <div>
                      <h2 style={{ fontSize: '1.25rem', color: '#0f172a', marginBottom: '0.2rem' }}>
                        Add Your Own Questions to Personal Bank
                      </h2>
                      <p style={{ color: '#64748b', fontSize: '0.875rem' }}>
                        Type or paste your own questions, select the correct answer, and add them to your personalized question paper.
                      </p>
                    </div>
                  </div>

                  <form onSubmit={handleAddCustomQuestion}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                      <div className="ai-input-group">
                        <label className="ai-label">Question Text (English)</label>
                        <input
                          type="text"
                          required
                          className="ai-input"
                          placeholder="e.g. Which command is used to check the IP address in Windows?"
                          value={customForm.question}
                          onChange={(e) => setCustomForm((prev) => ({ ...prev, question: e.target.value }))}
                        />
                      </div>

                      <div className="ai-input-group">
                        <label className="ai-label">Question Text (हिन्दी - Optional)</label>
                        <input
                          type="text"
                          className="ai-input"
                          placeholder="उदा. विंडोज में आईपी एड्रेस चेक करने के लिए किस कमांड का उपयोग किया जाता है?"
                          value={customForm.question_hi}
                          onChange={(e) => setCustomForm((prev) => ({ ...prev, question_hi: e.target.value }))}
                        />
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem' }}>
                        <div className="ai-input-group">
                          <label className="ai-label">Option A</label>
                          <input
                            type="text"
                            required
                            className="ai-input"
                            placeholder="Option A"
                            value={customForm.optionA}
                            onChange={(e) => setCustomForm((prev) => ({ ...prev, optionA: e.target.value }))}
                          />
                        </div>
                        <div className="ai-input-group">
                          <label className="ai-label">Option B</label>
                          <input
                            type="text"
                            required
                            className="ai-input"
                            placeholder="Option B"
                            value={customForm.optionB}
                            onChange={(e) => setCustomForm((prev) => ({ ...prev, optionB: e.target.value }))}
                          />
                        </div>
                        <div className="ai-input-group">
                          <label className="ai-label">Option C</label>
                          <input
                            type="text"
                            className="ai-input"
                            placeholder="Option C"
                            value={customForm.optionC}
                            onChange={(e) => setCustomForm((prev) => ({ ...prev, optionC: e.target.value }))}
                          />
                        </div>
                        <div className="ai-input-group">
                          <label className="ai-label">Option D</label>
                          <input
                            type="text"
                            className="ai-input"
                            placeholder="Option D"
                            value={customForm.optionD}
                            onChange={(e) => setCustomForm((prev) => ({ ...prev, optionD: e.target.value }))}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
                        <div className="ai-input-group" style={{ minWidth: '160px' }}>
                          <label className="ai-label">Correct Option</label>
                          <select
                            className="ai-select"
                            value={customForm.correct_answer}
                            onChange={(e) => setCustomForm((prev) => ({ ...prev, correct_answer: e.target.value }))}
                          >
                            <option value="A">Option A</option>
                            <option value="B">Option B</option>
                            <option value="C">Option C</option>
                            <option value="D">Option D</option>
                          </select>
                        </div>

                        <div className="ai-input-group" style={{ minWidth: '180px' }}>
                          <label className="ai-label">Category Tag</label>
                          <select
                            className="ai-select"
                            value={customForm.tag}
                            onChange={(e) => setCustomForm((prev) => ({ ...prev, tag: e.target.value }))}
                          >
                            <option value="Computer">Computer</option>
                            <option value="GK - Himachal Pradesh">GK - Himachal Pradesh</option>
                            <option value="GK">General Knowledge</option>
                            <option value="Math">Quantitative Aptitude</option>
                            <option value="Reasoning">Reasoning</option>
                            <option value="Hindi">General Hindi</option>
                            <option value="English">General English</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <button type="submit" className="btn btn-primary" style={{ background: '#d97706', borderColor: '#d97706', fontWeight: 600 }}>
                          ➕ Add to Personal Paper
                        </button>
                      </div>
                    </div>
                  </form>
                </div>
              )}
            </div>
          )}
        </main>
      )}

      {/* SCREEN 2: Exam Instructions & Overview (Shown AFTER clicking on main page) */}
      {currentView === 'user' && screen === 'instructions' && pendingConfig && (
        <main className="instructions-container">
          <div className="instructions-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1rem' }}>
              <div>
                <span
                  style={{
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    padding: '0.25rem 0.6rem',
                    borderRadius: '4px',
                    background: pendingConfig.isPractice ? '#e0f2fe' : pendingConfig.isFullMock ? '#fee2e2' : '#dcfce7',
                    color: pendingConfig.isPractice ? '#0369a1' : pendingConfig.isFullMock ? '#dc2626' : '#15803d',
                    display: 'inline-block',
                    marginBottom: '0.5rem',
                  }}
                >
                  {pendingConfig.isPractice
                    ? '📖 Practice Mode (Untimed & Normal View)'
                    : pendingConfig.isFullMock
                    ? '🎯 Official Full Mock Exam (90 Mins & Timed Full Screen)'
                    : pendingConfig.isAiPaper
                    ? '🤖 AI Exam (Untimed CBT Mode)'
                    : '📝 Untimed Exam (Solve at Your Own Pace)'}
                </span>
                <h1 style={{ fontSize: '1.6rem', color: '#0f172a', marginBottom: '0.35rem' }}>
                  {pendingConfig.title}
                </h1>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem' }}>
                  {pendingConfig.desc}
                </p>
              </div>

              <div className="lang-switch-group">
                <button
                  className={`lang-switch-btn ${lang === 'en' ? 'active' : ''}`}
                  onClick={() => setLang('en')}
                >
                  English
                </button>
                <button
                  className={`lang-switch-btn ${lang === 'hi' ? 'active' : ''}`}
                  onClick={() => setLang('hi')}
                >
                  हिन्दी
                </button>
              </div>
            </div>

            {/* Quick Metrics Grid */}
            <div className="instructions-meta-grid">
              <div className="instruction-stat-box">
                <div className="stat-val">{pendingConfig.totalQuestions}</div>
                <div className="stat-lbl">Total Questions</div>
              </div>
              <div className="instruction-stat-box">
                <div className="stat-val" style={{ color: pendingConfig.isFullMock ? '#dc2626' : '#0284c7' }}>
                  {pendingConfig.isFullMock ? '90 Mins' : 'No Timer'}
                </div>
                <div className="stat-lbl">Time Limit</div>
              </div>
              <div className="instruction-stat-box">
                <div className="stat-val">{pendingConfig.totalQuestions}</div>
                <div className="stat-lbl">Maximum Marks</div>
              </div>
              <div className="instruction-stat-box">
                <div className="stat-val" style={{ color: '#dc2626' }}>
                  {pendingConfig.isPractice ? 'None' : '-0.25'}
                </div>
                <div className="stat-lbl">Negative Penalty</div>
              </div>
            </div>

            {/* Section Breakdown Table */}
            <h3 style={{ fontSize: '1.05rem', color: '#1e293b', marginTop: '1.5rem', marginBottom: '0.5rem' }}>
              📊 Subject & Sectional Distribution
            </h3>
            <table className="breakdown-table">
              <thead>
                <tr>
                  <th>Section / Subject</th>
                  <th style={{ width: '140px', textAlign: 'center' }}>Questions</th>
                  <th style={{ width: '140px', textAlign: 'center' }}>Marks</th>
                </tr>
              </thead>
              <tbody>
                {pendingConfig.breakdown.map((item) => (
                  <tr key={item.tag}>
                    <td>
                      <strong>{item.tag}</strong>
                    </td>
                    <td style={{ textAlign: 'center' }}>{item.count}</td>
                    <td style={{ textAlign: 'center' }}>{item.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Instructions */}
            <h3 style={{ fontSize: '1.05rem', color: '#1e293b', marginTop: '1.75rem', marginBottom: '0.5rem' }}>
              📌 Important Examination Guidelines
            </h3>
            <ul className="instruction-list">
              <li>
                <div className="instruction-bullet">1</div>
                <div>
                  <strong>Question & Option Shuffling:</strong> All questions and options are <strong>automatically randomized</strong> on each attempt while accurately maintaining correct answers.
                </div>
              </li>
              <li>
                <div className="instruction-bullet">2</div>
                <div>
                  <strong>{pendingConfig.isPractice ? 'Normal Browser View:' : pendingConfig.isFullMock ? 'Timed Full Mock Exam Simulation (90 Mins):' : 'Untimed CBT Mode:'}</strong>{' '}
                  {pendingConfig.isPractice
                    ? 'Practice mode runs in your normal browser window with no timer.'
                    : pendingConfig.isFullMock
                    ? 'Official 90-minute Full Mock Exam launches in distraction-free Full Screen mode (hiding browser URL bar and tabs) to replicate actual exam hall conditions.'
                    : 'This test is untimed with no countdown timer, so you can solve and review questions at your own pace. Answers remain hidden until you click Submit Test.'}
                </div>
              </li>
              <li>
                <div className="instruction-bullet">3</div>
                <div>
                  <strong>Single-Screen Layout:</strong> The question and options are fitted cleanly within the screen with <strong>no container scrolling</strong>. Only the question palette on the right scrolls.
                </div>
              </li>
              <li>
                <div className="instruction-bullet">4</div>
                <div>
                  <strong>Bilingual Language Toggle:</strong> You can switch between <strong>English</strong> and <strong>हिन्दी</strong> at any time. The toggle displays strictly one language at a time.
                </div>
              </li>
              <li>
                <div className="instruction-bullet">5</div>
                <div>
                  <strong>Marking Scheme:</strong> For exams, each correct response awards <strong>+1.0 mark</strong>. Each incorrect response incurs a penalty of <strong>-0.25 mark</strong>.
                </div>
              </li>
            </ul>

            {/* Declaration Checkbox */}
            <div className="declaration-box">
              <input
                type="checkbox"
                id="declCheck"
                checked={agreeTerms}
                onChange={(e) => setAgreeTerms(e.target.checked)}
                style={{ width: '18px', height: '18px', cursor: 'pointer' }}
              />
              <label htmlFor="declCheck" style={{ fontSize: '0.9rem', color: '#166534', cursor: 'pointer', fontWeight: 500 }}>
                I have read all the instructions carefully and I am ready to begin the test.
              </label>
            </div>

            {/* Action Buttons */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '2rem', flexWrap: 'wrap', gap: '1rem' }}>
              <button
                className="btn btn-outline"
                style={{ padding: '0.65rem 1.25rem', fontSize: '0.95rem', color: 'var(--text-main)', borderColor: 'var(--border)' }}
                onClick={handleReturnToDashboard}
              >
                ← Back to Dashboard
              </button>

              <button
                className="btn btn-primary"
                style={{
                  padding: '0.75rem 1.75rem',
                  fontSize: '1.05rem',
                  fontWeight: 700,
                  background: pendingConfig.isPractice ? '#0284c7' : '#2563eb',
                  opacity: agreeTerms ? 1 : 0.6,
                  cursor: agreeTerms ? 'pointer' : 'not-allowed',
                }}
                disabled={!agreeTerms}
                onClick={startExamNow}
              >
                {pendingConfig.isPractice
                  ? '📖 Start Practice Session (Normal View)'
                  : pendingConfig.isFullMock
                  ? '🚀 Start Official Full Mock Exam (90 Mins)'
                  : '🚀 Start Test (Untimed CBT Mode)'}
              </button>
            </div>
          </div>
        </main>
      )}

      {/* SCREEN 3: Single-Page CBT Question Layout (NO SCROLL on question/options container) */}
      {currentView === 'user' && screen === 'exam' && curQ && (
        <div className="exam-container">
          {/* Main Question Section: STRICTLY NO SCROLL */}
          <div className="question-panel">
            {/* Section Filter Tabs (Fast Memoized O(1) Iteration) */}
            <div className="section-nav">
              {examSections.map((sec) => {
                const isActive = curQ.tag === sec.tag;
                return (
                  <button
                    key={sec.tag}
                    className={`sec-tab ${isActive ? 'active' : ''}`}
                    onClick={() => goToQuestion(sec.firstIdx)}
                  >
                    <span>{sec.tag}</span>
                    <span className="sec-badge">{sec.count}</span>
                  </button>
                );
              })}
            </div>

            {/* Single Page Question View: Fitted without scrolling */}
            <div className="question-content">
              {/* Question Meta Bar */}
              <div className="question-meta-bar">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <span className="q-number-title">
                    Question {currentIndex + 1} of {currentQuestions.length}
                  </span>
                  <span className="q-tag-badge">{curQ.tag}</span>
                  {curQ.source === 'ai' ? (
                    <span className="source-badge ai" title="Generated by AI Model">
                      🤖 AI Question
                    </span>
                  ) : (
                    <span className="source-badge default" title="Official Question Bank">
                      🏛️ Default
                    </span>
                  )}
                  {isPracticeMode && (
                    <span
                      style={{
                        fontSize: '0.725rem',
                        fontWeight: '600',
                        padding: '0.15rem 0.45rem',
                        borderRadius: '4px',
                        background: '#e0f2fe',
                        color: '#0369a1',
                      }}
                    >
                      Practice
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  {/* Mobile & Tablet Question Palette Toggle */}
                  <button
                    type="button"
                    className="mobile-palette-toggle-btn"
                    onClick={() => setShowMobilePalette((prev) => !prev)}
                    title="Toggle Question Palette"
                  >
                    📋 Palette ({currentIndex + 1}/{currentQuestions.length})
                  </button>

                  {/* Hindi / English Toggle Switch (Only one active, NEVER show both simultaneously) */}
                  <div className="lang-switch-group">
                    <button
                      className={`lang-switch-btn ${lang === 'en' ? 'active' : ''}`}
                      onClick={() => setLang('en')}
                    >
                      English
                    </button>
                    <button
                      className={`lang-switch-btn ${lang === 'hi' ? 'active' : ''}`}
                      onClick={() => setLang('hi')}
                    >
                      हिन्दी
                    </button>
                  </div>
                </div>
              </div>

              {/* Question Stem: Shows EITHER English OR Hindi (Never Both) */}
              <div className="stem-container">
                {lang === 'en' ? (
                  <div className="stem-text">{curQ.question || curQ.question_hi}</div>
                ) : (
                  <div className="stem-text hindi">{curQ.question_hi || curQ.question}</div>
                )}
              </div>

              {/* Options: Shuffled A, B, C, D */}
              <div className="options-list">
                {['A', 'B', 'C', 'D'].map((letter) => {
                  const optValEn = curQ.options?.[letter] || '';
                  const optValHi = curQ.options_hi?.[letter] || optValEn;
                  const displayVal = lang === 'en' ? optValEn || optValHi : optValHi || optValEn;
                  if (!displayVal) return null;

                  const isSelected = userAnswers[currentIndex]?.selected === letter;
                  const isChecked = checkedPractice[currentIndex];
                  const isCorrectAnswer = curQ.correct_answer === letter;

                  let optCardClass = 'opt-card';
                  if (isSelected) optCardClass += ' selected';
                  if (isChecked) {
                    if (isCorrectAnswer) optCardClass += ' is-correct';
                    else if (isSelected) optCardClass += ' is-wrong';
                  }

                  return (
                    <div
                      key={letter}
                      className={optCardClass}
                      onClick={() => selectOption(letter)}
                    >
                      <div className="opt-radio">{letter}</div>
                      <div className={`opt-text ${lang === 'hi' ? 'hindi' : ''}`}>{displayVal}</div>
                    </div>
                  );
                })}
              </div>

              {/* Practice Mode: Compact Instant Check Answer & Explanation */}
              {isPracticeMode && (
                <div style={{ marginTop: '0.35rem', flexShrink: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button
                      className="btn btn-outline"
                      style={{
                        borderColor: '#0284c7',
                        color: '#0284c7',
                        fontWeight: 600,
                        padding: '0.25rem 0.65rem',
                        fontSize: '0.8rem',
                      }}
                      onClick={toggleCheckPracticeAnswer}
                    >
                      {checkedPractice[currentIndex] ? '🙈 Hide Solution' : '💡 Check Answer & Solution'}
                    </button>

                    {checkedPractice[currentIndex] && (
                      <div
                        style={{
                          padding: '0.25rem 0.65rem',
                          borderRadius: '6px',
                          fontSize: '0.825rem',
                          fontWeight: 600,
                          background:
                            userAnswers[currentIndex]?.selected === curQ.correct_answer ? '#dcfce7' : '#fef3c7',
                          border:
                            userAnswers[currentIndex]?.selected === curQ.correct_answer
                              ? '1px solid #86efac'
                              : '1px solid #fde68a',
                          color:
                            userAnswers[currentIndex]?.selected === curQ.correct_answer
                              ? 'var(--success)'
                              : '#b45309',
                        }}
                      >
                        {userAnswers[currentIndex]?.selected === curQ.correct_answer
                          ? `✅ Correct! (${curQ.correct_answer})`
                          : userAnswers[currentIndex]?.selected
                          ? `❌ Incorrect (You chose ${userAnswers[currentIndex]?.selected}). Correct is (${curQ.correct_answer})`
                          : `ℹ️ Correct: (${curQ.correct_answer})`}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Action Bar */}
            <div className="action-bar">
              <div className="left-actions">
                <button className="btn btn-clear" onClick={clearCurrentResponse}>
                  <span className="btn-text-full">Clear Response</span>
                  <span className="btn-text-short">Clear</span>
                </button>
                {!isPracticeMode && (
                  <button className="btn btn-review" onClick={markForReviewAndNext}>
                    <span className="btn-text-full">Mark for Review & Next</span>
                    <span className="btn-text-short">Review</span>
                  </button>
                )}
              </div>

              <div className="right-actions">
                <button
                  className="btn btn-outline"
                  style={{ color: 'var(--text-main)', borderColor: 'var(--border)' }}
                  onClick={prevQuestion}
                  disabled={currentIndex === 0}
                >
                  <span className="btn-text-full">← Previous</span>
                  <span className="btn-text-short">← Prev</span>
                </button>
                {currentIndex === currentQuestions.length - 1 ? (
                  <button
                    className="btn btn-success"
                    style={{
                      fontWeight: 700,
                      background: '#16a34a',
                      borderColor: '#16a34a',
                      color: '#fff',
                    }}
                    onClick={() => (!isPracticeMode ? setShowSubmitModal(true) : finishExam())}
                  >
                    <span className="btn-text-full">✓ Submit Test ({currentIndex + 1}/{currentQuestions.length})</span>
                    <span className="btn-text-short">✓ Submit</span>
                  </button>
                ) : (
                  <button className="btn btn-primary" onClick={saveAndNext}>
                    <span className="btn-text-full">Save & Next →</span>
                    <span className="btn-text-short">Next →</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Backdrop for Mobile / Tablet Palette Drawer */}
          {showMobilePalette && (
            <div
              className="mobile-palette-backdrop"
              onClick={() => setShowMobilePalette(false)}
            />
          )}

          {/* Scrolling Sidebar with Question Numbers: ONLY THIS SCROLLS */}
          <aside className={`palette-panel ${showMobilePalette ? 'mobile-open' : ''}`}>
            <div className="palette-header">
              <div className="palette-mobile-header">
                <span style={{ fontWeight: 700, fontSize: '0.9rem', color: '#1e293b' }}>
                  Question Palette ({currentQuestions.length})
                </span>
                <button
                  type="button"
                  className="mobile-palette-close-btn"
                  onClick={() => setShowMobilePalette(false)}
                >
                  ✕ Close
                </button>
              </div>
              <div className="palette-legend">
                <div className="legend-item">
                  <div className="legend-box answered"></div> Answered ({countAnswered})
                </div>
                <div className="legend-item">
                  <div className="legend-box unanswered"></div> Unanswered ({countUnanswered > 0 ? countUnanswered : 0})
                </div>
                {!isPracticeMode && (
                  <div className="legend-item">
                    <div className="legend-box marked"></div> Marked ({countMarked})
                  </div>
                )}
                <div className="legend-item">
                  <div className="legend-box unvisited"></div> Not Visited ({countUnvisited})
                </div>
              </div>
            </div>

            {/* Scrollable Container with All Question Numbers (Memoized 60 FPS Grid) */}
            <div className="palette-scroll-container scrollable-sidebar">
              <PaletteGrid
                currentQuestions={currentQuestions}
                userAnswers={userAnswers}
                visited={visited}
                currentIndex={currentIndex}
                onSelectQuestion={goToQuestion}
              />
            </div>
          </aside>
        </div>
      )}

      {/* Submit Confirmation Modal */}
      {showSubmitModal && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="modal-title">Confirm Exam Submission</div>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              Are you sure you want to finish and submit your exam ({currentQuestions.length} questions)? Your final score (with negative marking -0.25) and detailed question solutions will be displayed.
            </p>

            <table className="modal-table">
              <tbody>
                <tr>
                  <td>Total Questions:</td>
                  <td>{currentQuestions.length}</td>
                </tr>
                <tr>
                  <td>Answered:</td>
                  <td style={{ color: 'var(--success)' }}>{countAnswered}</td>
                </tr>
                <tr>
                  <td>Marked for Review:</td>
                  <td style={{ color: 'var(--review)' }}>{countMarked}</td>
                </tr>
                <tr>
                  <td>Not Answered:</td>
                  <td style={{ color: 'var(--danger)' }}>
                    {currentQuestions.length - countAnswered}
                  </td>
                </tr>
              </tbody>
            </table>

            <div className="modal-actions">
              <button
                className="btn btn-outline"
                style={{ color: 'var(--text-main)', borderColor: 'var(--border)' }}
                onClick={() => setShowSubmitModal(false)}
              >
                Return to Exam
              </button>
              <button className="btn btn-success" onClick={finishExam}>
                Confirm & Submit
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SCREEN 4: Scorecard & Solutions Review */}
      {currentView === 'user' && screen === 'result' && (
        <main style={{ maxWidth: '1000px', margin: '2rem auto', padding: '0 1.5rem', width: '100%' }}>
          <div
            style={{
              background: '#fff',
              border: '1px solid var(--border)',
              borderRadius: '12px',
              padding: '1.75rem',
              marginBottom: '2rem',
            }}
          >
            <h1 style={{ fontSize: '1.5rem', color: '#0f172a', marginBottom: '0.5rem' }}>
              {isPracticeMode ? 'Practice Session Summary & Review' : 'Exam Result & Performance Analytics'}
            </h1>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem' }}>
              Evaluation of your attempt. Net score calculated with -0.25 penalty for incorrect answers. Review
              detailed question-by-question solutions below.
            </p>
          </div>

          {/* Stats Grid */}
          <div className="score-summary-grid">
            <div className="stat-card score">
              <div className="stat-value">
                {finalScore.net} / {currentQuestions.length}
              </div>
              <div className="stat-label">Net Marks (-0.25 penalty)</div>
            </div>
            <div className="stat-card correct">
              <div className="stat-value">{finalScore.correct}</div>
              <div className="stat-label">Correct Answers</div>
            </div>
            <div className="stat-card wrong">
              <div className="stat-value">{finalScore.wrong}</div>
              <div className="stat-label">Incorrect Answers</div>
            </div>
            <div className="stat-card acc">
              <div className="stat-value">{finalScore.acc}%</div>
              <div className="stat-label">Accuracy</div>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '1rem',
              flexWrap: 'wrap',
              gap: '1rem',
            }}
          >
            <h2 style={{ fontSize: '1.25rem', color: '#1e293b' }}>Detailed Solutions & Answer Key</h2>
            <div className="lang-switch-group">
              <button
                className={`lang-switch-btn ${lang === 'en' ? 'active' : ''}`}
                onClick={() => setLang('en')}
              >
                English
              </button>
              <button
                className={`lang-switch-btn ${lang === 'hi' ? 'active' : ''}`}
                onClick={() => setLang('hi')}
              >
                हिन्दी
              </button>
            </div>
          </div>

          {/* Review Filter Bar */}
          <div className="review-filter-bar">
            <button
              className={`btn btn-outline ${reviewFilter === 'all' ? 'active' : ''}`}
              style={{ color: '#0f172a', borderColor: '#94a3b8' }}
              onClick={() => setReviewFilter('all')}
            >
              All Questions ({reviewList.length})
            </button>
            <button
              className={`btn btn-outline ${reviewFilter === 'wrong' ? 'active' : ''}`}
              style={{ color: 'var(--danger)', borderColor: '#fca5a5' }}
              onClick={() => setReviewFilter('wrong')}
            >
              Incorrect Only ({finalScore.wrong})
            </button>
            <button
              className={`btn btn-outline ${reviewFilter === 'correct' ? 'active' : ''}`}
              style={{ color: 'var(--success)', borderColor: '#86efac' }}
              onClick={() => setReviewFilter('correct')}
            >
              Correct Only ({finalScore.correct})
            </button>
            <button
              className={`btn btn-outline ${reviewFilter === 'unattempted' ? 'active' : ''}`}
              style={{ color: 'var(--text-muted)' }}
              onClick={() => setReviewFilter('unattempted')}
            >
              Skipped ({finalScore.unattempted})
            </button>
          </div>

          {/* Review Question Cards */}
          <div>
            {filteredReview.map((item) => {
              const q = item.question;
              const displayStem = lang === 'en' ? q.question || q.question_hi : q.question_hi || q.question;

              return (
                <div key={item.index} className={`review-q-card status-${item.status}`}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: '0.75rem',
                    }}
                  >
                    <div>
                      <strong>Q{item.index + 1}.</strong> <span className="q-tag-badge">{q.tag}</span>{' '}
                      {q.source === 'ai' ? (
                        <span className="source-badge ai">🤖 AI Generated</span>
                      ) : (
                        <span className="source-badge default">🏛️ Default</span>
                      )}
                    </div>
                    <div>
                      {item.status === 'correct' && (
                        <span style={{ color: 'var(--success)', fontWeight: '700' }}>✅ Correct (+1.0)</span>
                      )}
                      {item.status === 'wrong' && (
                        <span style={{ color: 'var(--danger)', fontWeight: '700' }}>
                          ❌ Incorrect (-0.25) | You chose ({item.userChoice})
                        </span>
                      )}
                      {item.status === 'unattempted' && (
                        <span style={{ color: 'var(--text-muted)', fontWeight: '600' }}>⚪ Unattempted</span>
                      )}
                    </div>
                  </div>

                  <div
                    style={{
                      fontSize: '1.05rem',
                      fontWeight: 500,
                      color: '#0f172a',
                      marginBottom: '0.75rem',
                      lineHeight: '1.5',
                    }}
                  >
                    {displayStem}
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    {['A', 'B', 'C', 'D'].map((letter) => {
                      const valEn = q.options?.[letter] || '';
                      const valHi = q.options_hi?.[letter] || valEn;
                      const displayOpt = lang === 'en' ? valEn || valHi : valHi || valEn;
                      if (!displayOpt) return null;

                      let optClass = 'review-opt';
                      let icon = '';

                      if (letter === item.correctAns) {
                        optClass += ' is-correct';
                        icon = '✅ [Correct Answer] ';
                      } else if (letter === item.userChoice && item.status === 'wrong') {
                        optClass += ' is-wrong';
                        icon = '❌ [Your Selection] ';
                      }

                      return (
                        <div key={letter} className={optClass}>
                          <strong>({letter})</strong> {icon} {displayOpt}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </main>
      )}

      {/* ============================================================== */}
      {/* ADMIN PANEL VIEW */}
      {/* ============================================================== */}
      {currentView === 'admin' && (
        <main className="admin-container">
          {/* Admin Header Card with Key Metrics */}
          <div className="admin-header-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
              <div>
                <h1 style={{ fontSize: '1.65rem', color: '#1e1b4b', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <span>🛡️ Question Bank Administration & AI Studio</span>
                </h1>
                <p style={{ color: '#64748b', fontSize: '0.9rem' }}>
                  Manage verified questions, edit options & answers, run 1-click duplicate scans, and generate/approve AI questions.
                </p>
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                <button
                  className="btn btn-outline"
                  style={{ borderColor: '#7c3aed', color: '#7c3aed', fontWeight: 600 }}
                  onClick={handleRunDeduplication}
                  disabled={isDeduplicating}
                >
                  {isDeduplicating ? '⏳ Scanning...' : '🔍 Scan & Clean Duplicates'}
                </button>
                <button
                  className="btn btn-primary"
                  style={{ background: '#0f766e', borderColor: '#0f766e', fontWeight: 600 }}
                  onClick={handleExportBackup}
                >
                  📥 Export Bank Backup (JSON)
                </button>
              </div>
            </div>

            {/* Metrics Grid */}
            <div className="admin-stats-grid">
              <div className="admin-stat-card">
                <div className="admin-stat-icon" style={{ background: '#eff6ff', color: '#2563eb' }}>📚</div>
                <div>
                  <div className="admin-stat-value">{allQuestions.length}</div>
                  <div className="admin-stat-label">Total Questions in Bank</div>
                </div>
              </div>

              <div className="admin-stat-card">
                <div className="admin-stat-icon" style={{ background: '#f0fdf4', color: '#16a34a' }}>🏛️</div>
                <div>
                  <div className="admin-stat-value">{allQuestions.filter((q) => q.source !== 'ai').length}</div>
                  <div className="admin-stat-label">Official Default Questions</div>
                </div>
              </div>

              <div className="admin-stat-card">
                <div className="admin-stat-icon" style={{ background: '#faf5ff', color: '#7c3aed' }}>🤖</div>
                <div>
                  <div className="admin-stat-value">{allQuestions.filter((q) => q.source === 'ai').length}</div>
                  <div className="admin-stat-label">AI-Generated Questions</div>
                </div>
              </div>

              <div className="admin-stat-card">
                <div className="admin-stat-icon" style={{ background: '#fffbeb', color: '#d97706' }}>📑</div>
                <div>
                  <div className="admin-stat-value">{savedAiPapers.length}</div>
                  <div className="admin-stat-label">Saved AI Papers in Library</div>
                </div>
              </div>
            </div>

            {/* Tag Breakdown Pills */}
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center', paddingTop: '0.75rem', borderTop: '1px solid var(--border)' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#475569' }}>Tag Counts:</span>
              {['Computer', 'GK - Himachal Pradesh', 'GK', 'Math', 'Reasoning', 'Hindi', 'English'].map((tag) => {
                const count = allQuestions.filter((q) => q.tag === tag).length;
                const aiCount = allQuestions.filter((q) => q.tag === tag && q.source === 'ai').length;
                return (
                  <span
                    key={tag}
                    style={{
                      fontSize: '0.75rem',
                      padding: '0.2rem 0.55rem',
                      borderRadius: '6px',
                      background: '#f1f5f9',
                      border: '1px solid #e2e8f0',
                      color: '#334155',
                      fontWeight: 600,
                    }}
                  >
                    {tag}: {count} {aiCount > 0 && <span style={{ color: '#7c3aed' }}>(+{aiCount} AI)</span>}
                  </span>
                );
              })}
            </div>
          </div>

          {/* Deduplication Status Notification */}
          {dedupStatus && (
            <div
              style={{
                padding: '1rem',
                background: '#f0fdf4',
                border: '1px solid #86efac',
                borderRadius: '8px',
                marginBottom: '1.5rem',
                color: '#166534',
                fontSize: '0.9rem',
              }}
            >
              <strong>✓ Deduplication Scan Complete!</strong>{' '}
              {dedupStatus.duplicatesRemoved > 0
                ? `Successfully removed ${dedupStatus.duplicatesRemoved} duplicate questions. Total unique questions now: ${dedupStatus.totalRemaining}.`
                : `No duplicates found! All ${dedupStatus.totalRemaining} questions are unique.`}
            </div>
          )}

          {/* Admin Navigation Sub-tabs */}
          <div className="admin-nav-tabs">
            <button
              className={`admin-nav-btn ${adminTab === 'manage' ? 'active' : ''}`}
              onClick={() => setAdminTab('manage')}
            >
              📋 Question Bank Manager ({allQuestions.length})
            </button>
            <button
              className={`admin-nav-btn ${adminTab === 'add' ? 'active' : ''}`}
              onClick={() => setAdminTab('add')}
            >
              ✍️ Add New Question
            </button>
            <button
              className={`admin-nav-btn ${adminTab === 'ai_studio' ? 'active' : ''}`}
              onClick={() => setAdminTab('ai_studio')}
            >
              🤖 Admin AI Studio (Draft & Approve)
            </button>
            <button
              className={`admin-nav-btn ${adminTab === 'dedup' ? 'active' : ''}`}
              onClick={() => setAdminTab('dedup')}
            >
              🔍 Deduplication Scanner
            </button>
            <button
              className={`admin-nav-btn ${adminTab === 'backup' ? 'active' : ''}`}
              onClick={() => setAdminTab('backup')}
            >
              💾 Backup & Export
            </button>
          </div>

          {/* TAB 1: QUESTION BANK MANAGER */}
          {adminTab === 'manage' && (
            <div className="admin-card">
              {/* Search & Filter Bar */}
              <div
                style={{
                  display: 'flex',
                  gap: '0.75rem',
                  marginBottom: '1.25rem',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div style={{ flex: '1 1 300px', minWidth: '240px' }}>
                  <input
                    type="text"
                    className="ai-input"
                    placeholder="Search question stem, Hindi text, or options..."
                    value={adminSearch}
                    onChange={(e) => {
                      setAdminSearch(e.target.value);
                      setAdminPage(1);
                    }}
                  />
                </div>

                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <select
                    className="ai-select"
                    style={{ width: 'auto' }}
                    value={adminTagFilter}
                    onChange={(e) => {
                      setAdminTagFilter(e.target.value);
                      setAdminPage(1);
                    }}
                  >
                    <option value="all">All Subject Tags</option>
                    <option value="Computer">Computer</option>
                    <option value="GK - Himachal Pradesh">GK - Himachal Pradesh</option>
                    <option value="GK">General Knowledge</option>
                    <option value="Math">Math</option>
                    <option value="Reasoning">Reasoning</option>
                    <option value="Hindi">Hindi</option>
                    <option value="English">English</option>
                  </select>

                  <select
                    className="ai-select"
                    style={{ width: 'auto' }}
                    value={adminSourceFilter}
                    onChange={(e) => {
                      setAdminSourceFilter(e.target.value);
                      setAdminPage(1);
                    }}
                  >
                    <option value="all">All Sources</option>
                    <option value="default">Official Default Only</option>
                    <option value="ai">AI Generated Only</option>
                  </select>
                </div>
              </div>

              {/* Table of Questions (Memoized Instant Pagination & Page-Size Selector) */}
              {(() => {
                const filtered = adminFilteredQuestions;
                const pageSize = adminPageSize === 'all' ? (filtered.length || 1) : Number(adminPageSize);
                const totalPages = Math.ceil(filtered.length / pageSize) || 1;
                const currentPage = Math.min(adminPage, totalPages);
                const startIndex = (currentPage - 1) * pageSize;
                const pageItems = filtered.slice(startIndex, startIndex + pageSize);

                return (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.75rem', fontSize: '0.85rem', color: '#64748b' }}>
                      <span>
                        Showing {filtered.length === 0 ? 0 : startIndex + 1}–{Math.min(startIndex + pageSize, filtered.length)} of <strong>{filtered.length}</strong> matching questions
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>Show:</span>
                          <select
                            className="ai-select"
                            style={{ padding: '0.2rem 0.5rem', fontSize: '0.825rem', width: 'auto', background: '#fff', border: '1px solid #cbd5e1' }}
                            value={adminPageSize}
                            onChange={(e) => {
                              setAdminPageSize(e.target.value === 'all' ? 'all' : Number(e.target.value));
                              setAdminPage(1);
                            }}
                          >
                            <option value={20}>20 per page</option>
                            <option value={50}>50 per page</option>
                            <option value={100}>100 per page</option>
                            <option value="all">All ({filtered.length})</option>
                          </select>
                        </div>
                        <span style={{ fontWeight: 600, color: '#334155' }}>Page {currentPage} of {totalPages}</span>
                      </div>
                    </div>

                    <div className="admin-table-container">
                      <table className="admin-table">
                        <thead>
                          <tr>
                            <th style={{ width: '120px' }}>ID / Tag</th>
                            <th>Question Stem (En & Hi)</th>
                            <th style={{ width: '220px' }}>Options & Correct Key</th>
                            <th style={{ width: '130px', textAlign: 'center' }}>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pageItems.length === 0 ? (
                            <tr>
                              <td colSpan={4} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                                No questions found matching the selected filters.
                              </td>
                            </tr>
                          ) : (
                            pageItems.map((q, idx) => (
                              <tr key={q.id || idx}>
                                <td>
                                  <div style={{ fontWeight: 700, fontSize: '0.75rem', color: '#64748b' }}>
                                    {q.id || `Q_${startIndex + idx + 1}`}
                                  </div>
                                  <span className="q-tag-badge" style={{ marginTop: '0.2rem' }}>
                                    {q.tag}
                                  </span>
                                  <div style={{ marginTop: '0.25rem' }}>
                                    {q.source === 'ai' ? (
                                      <span className="source-badge ai">🤖 AI</span>
                                    ) : (
                                      <span className="source-badge default">🏛️ Default</span>
                                    )}
                                  </div>
                                </td>
                                <td>
                                  <div style={{ fontWeight: 600, color: '#0f172a', marginBottom: '0.25rem' }}>
                                    {q.question}
                                  </div>
                                  {q.question_hi && q.question_hi !== q.question && (
                                    <div style={{ color: '#475569', fontSize: '0.8rem', fontFamily: 'var(--font-hi)' }}>
                                      {q.question_hi}
                                    </div>
                                  )}
                                  {q.explanation && (
                                    <div style={{ marginTop: '0.35rem', fontSize: '0.75rem', color: '#059669' }}>
                                      💡 <em>{q.explanation}</em>
                                    </div>
                                  )}
                                </td>
                                <td>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', fontSize: '0.785rem' }}>
                                    {['A', 'B', 'C', 'D'].map((lettr) => {
                                      const isCorrect = q.correct_answer === lettr;
                                      const text = q.options?.[lettr];
                                      if (!text) return null;
                                      return (
                                        <div
                                          key={lettr}
                                          style={{
                                            padding: '0.15rem 0.4rem',
                                            borderRadius: '4px',
                                            background: isCorrect ? '#dcfce7' : 'transparent',
                                            fontWeight: isCorrect ? 700 : 400,
                                            color: isCorrect ? '#166534' : '#334155',
                                          }}
                                        >
                                          <strong>({lettr})</strong> {text} {isCorrect && '✓'}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </td>
                                <td style={{ textAlign: 'center' }}>
                                  <div style={{ display: 'flex', gap: '0.35rem', justifyContent: 'center' }}>
                                    <button
                                      className="admin-action-btn edit"
                                      onClick={() => setEditingQuestion({ ...normalizeQuestion(q) })}
                                      title="Edit Question"
                                    >
                                      ✏️ Edit
                                    </button>
                                    <button
                                      className="admin-action-btn delete"
                                      onClick={() => handleDeleteQuestion(q.id)}
                                      title="Delete Question"
                                    >
                                      🗑️
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>

                    {/* Pagination Bar */}
                    {totalPages > 1 && (
                      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.75rem', marginTop: '1.25rem', padding: '0.75rem', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                        <button
                          className="btn btn-outline"
                          style={{
                            padding: '0.45rem 1rem',
                            fontSize: '0.85rem',
                            fontWeight: 600,
                            color: currentPage === 1 ? '#94a3b8' : '#0f172a',
                            background: '#ffffff',
                            border: '1px solid #cbd5e1',
                            cursor: currentPage === 1 ? 'not-allowed' : 'pointer',
                          }}
                          disabled={currentPage === 1}
                          onClick={() => setAdminPage((prev) => Math.max(1, prev - 1))}
                        >
                          ← Previous
                        </button>
                        <span style={{ display: 'flex', alignItems: 'center', padding: '0 0.75rem', fontSize: '0.875rem', fontWeight: 600, color: '#1e293b' }}>
                          Page {currentPage} of {totalPages}
                        </span>
                        <button
                          className="btn btn-outline"
                          style={{
                            padding: '0.45rem 1rem',
                            fontSize: '0.85rem',
                            fontWeight: 600,
                            color: currentPage === totalPages ? '#94a3b8' : '#0f172a',
                            background: '#ffffff',
                            border: '1px solid #cbd5e1',
                            cursor: currentPage === totalPages ? 'not-allowed' : 'pointer',
                          }}
                          disabled={currentPage === totalPages}
                          onClick={() => setAdminPage((prev) => Math.min(totalPages, prev + 1))}
                        >
                          Next →
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {/* TAB 2: ADD NEW QUESTION */}
          {adminTab === 'add' && (
            <div className="admin-card">
              <h2 style={{ fontSize: '1.2rem', color: '#1e1b4b', marginBottom: '0.5rem' }}>
                ✍️ Add New Verified Question
              </h2>
              <p style={{ color: '#64748b', fontSize: '0.875rem', marginBottom: '1.25rem' }}>
                Manually insert verified questions directly into any subject category of your Question Bank.
              </p>

              <form onSubmit={handleAdminAddSubmit}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
                  <div className="ai-input-group">
                    <label className="ai-label">Subject Category Tag *</label>
                    <select
                      className="ai-select"
                      value={adminAddForm.tag}
                      onChange={(e) => setAdminAddForm({ ...adminAddForm, tag: e.target.value })}
                    >
                      <option value="Computer">Computer</option>
                      <option value="GK - Himachal Pradesh">GK - Himachal Pradesh</option>
                      <option value="GK">General Knowledge</option>
                      <option value="Math">Quantitative Aptitude</option>
                      <option value="Reasoning">Reasoning</option>
                      <option value="Hindi">General Hindi</option>
                      <option value="English">General English</option>
                    </select>
                  </div>

                  <div className="ai-input-group">
                    <label className="ai-label">Correct Option Key *</label>
                    <select
                      className="ai-select"
                      value={adminAddForm.correct_answer}
                      onChange={(e) => setAdminAddForm({ ...adminAddForm, correct_answer: e.target.value })}
                    >
                      <option value="A">Option A</option>
                      <option value="B">Option B</option>
                      <option value="C">Option C</option>
                      <option value="D">Option D</option>
                    </select>
                  </div>
                </div>

                <div className="ai-input-group" style={{ marginBottom: '1rem' }}>
                  <label className="ai-label">Question Stem (English) *</label>
                  <textarea
                    className="ai-input"
                    rows={3}
                    placeholder="Enter question text in English..."
                    value={adminAddForm.question}
                    onChange={(e) => setAdminAddForm({ ...adminAddForm, question: e.target.value })}
                    required
                  />
                </div>

                <div className="ai-input-group" style={{ marginBottom: '1rem' }}>
                  <label className="ai-label">Question Stem (हिन्दी) — Optional</label>
                  <textarea
                    className="ai-input"
                    rows={3}
                    placeholder="हिन्दी में प्रश्न दर्ज करें..."
                    value={adminAddForm.question_hi}
                    onChange={(e) => setAdminAddForm({ ...adminAddForm, question_hi: e.target.value })}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
                  <div className="ai-input-group">
                    <label className="ai-label">Option A *</label>
                    <input
                      type="text"
                      className="ai-input"
                      placeholder="Text for Option A"
                      value={adminAddForm.optionA}
                      onChange={(e) => setAdminAddForm({ ...adminAddForm, optionA: e.target.value })}
                      required
                    />
                  </div>
                  <div className="ai-input-group">
                    <label className="ai-label">Option B *</label>
                    <input
                      type="text"
                      className="ai-input"
                      placeholder="Text for Option B"
                      value={adminAddForm.optionB}
                      onChange={(e) => setAdminAddForm({ ...adminAddForm, optionB: e.target.value })}
                      required
                    />
                  </div>
                  <div className="ai-input-group">
                    <label className="ai-label">Option C</label>
                    <input
                      type="text"
                      className="ai-input"
                      placeholder="Text for Option C"
                      value={adminAddForm.optionC}
                      onChange={(e) => setAdminAddForm({ ...adminAddForm, optionC: e.target.value })}
                    />
                  </div>
                  <div className="ai-input-group">
                    <label className="ai-label">Option D</label>
                    <input
                      type="text"
                      className="ai-input"
                      placeholder="Text for Option D"
                      value={adminAddForm.optionD}
                      onChange={(e) => setAdminAddForm({ ...adminAddForm, optionD: e.target.value })}
                    />
                  </div>
                </div>

                <div className="ai-input-group" style={{ marginBottom: '1.25rem' }}>
                  <label className="ai-label">Solution & Explanation</label>
                  <input
                    type="text"
                    className="ai-input"
                    placeholder="Brief explanation for the answer key..."
                    value={adminAddForm.explanation}
                    onChange={(e) => setAdminAddForm({ ...adminAddForm, explanation: e.target.value })}
                  />
                </div>

                <button type="submit" className="btn btn-primary" style={{ padding: '0.75rem 1.5rem', fontWeight: 700 }}>
                  ✓ Save Question to Bank
                </button>
              </form>
            </div>
          )}

          {/* TAB 3: ADMIN AI STUDIO */}
          {adminTab === 'ai_studio' && (
            <div className="admin-card">
              <h2 style={{ fontSize: '1.2rem', color: '#1e1b4b', marginBottom: '0.5rem' }}>
                🤖 Admin AI Question Studio (Draft, Review & Publish)
              </h2>
              <p style={{ color: '#64748b', fontSize: '0.875rem', marginBottom: '1.25rem' }}>
                Generate draft questions using the free keyless AI model link, review them in studio, adjust options, and publish approved questions to your bank.
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
                <div className="ai-input-group" style={{ gridColumn: '1 / -1' }}>
                  <label className="ai-label">Topic Prompt</label>
                  <input
                    type="text"
                    className="ai-input"
                    value={adminAiTopic}
                    onChange={(e) => setAdminAiTopic(e.target.value)}
                    placeholder="e.g. Computer Networks, SQL Joins, HP History, Himachal Rivers..."
                  />
                </div>

                <div className="ai-input-group">
                  <label className="ai-label">Subject Tag</label>
                  <select
                    className="ai-select"
                    value={adminAiTag}
                    onChange={(e) => setAdminAiTag(e.target.value)}
                  >
                    <option value="Computer">Computer</option>
                    <option value="GK - Himachal Pradesh">GK - Himachal Pradesh</option>
                    <option value="GK">General Knowledge</option>
                    <option value="Math">Math</option>
                    <option value="Reasoning">Reasoning</option>
                  </select>
                </div>

                <div className="ai-input-group">
                  <label className="ai-label">Draft Count</label>
                  <select
                    className="ai-select"
                    value={adminAiCount}
                    onChange={(e) => setAdminAiCount(parseInt(e.target.value, 10))}
                  >
                    <option value={5}>5 Questions</option>
                    <option value={10}>10 Questions</option>
                    <option value={15}>15 Questions</option>
                  </select>
                </div>

                <div className="ai-input-group">
                  <label className="ai-label">Difficulty</label>
                  <select
                    className="ai-select"
                    value={adminAiDifficulty}
                    onChange={(e) => setAdminAiDifficulty(e.target.value)}
                  >
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                  </select>
                </div>
              </div>

              <div style={{ marginBottom: '1.5rem' }}>
                <button
                  className="btn btn-primary"
                  style={{ padding: '0.75rem 1.5rem', fontWeight: 700, background: '#7c3aed', borderColor: '#7c3aed' }}
                  disabled={adminAiLoading}
                  onClick={handleAdminAiDraftGenerate}
                >
                  {adminAiLoading ? '⏳ Generating Drafts via Keyless AI Model...' : '✨ Generate AI Drafts'}
                </button>
              </div>

              {/* Drafts List */}
              {adminAiDrafts.length > 0 && (
                <div>
                  <h3 style={{ fontSize: '1rem', color: '#1e293b', marginBottom: '0.75rem' }}>
                    Generated Drafts ({adminAiDrafts.length} Questions ready in bank):
                  </h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {adminAiDrafts.map((d, i) => (
                      <div
                        key={i}
                        style={{
                          padding: '1rem',
                          background: '#f8fafc',
                          border: '1px solid #e2e8f0',
                          borderRadius: '8px',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                          <span style={{ fontWeight: 700 }}>Q{i + 1}. <span className="q-tag-badge">{d.tag}</span></span>
                          <span className="source-badge ai">🤖 AI Generated</span>
                        </div>
                        <div style={{ fontWeight: 600, color: '#0f172a', marginBottom: '0.25rem' }}>{d.question}</div>
                        {d.question_hi && <div style={{ color: '#475569', fontSize: '0.85rem', marginBottom: '0.5rem' }}>{d.question_hi}</div>}
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.25rem', fontSize: '0.8rem' }}>
                          {['A', 'B', 'C', 'D'].map((lettr) => (
                            <div
                              key={lettr}
                              style={{
                                padding: '0.2rem 0.5rem',
                                borderRadius: '4px',
                                background: d.correct_answer === lettr ? '#dcfce7' : '#fff',
                                border: d.correct_answer === lettr ? '1px solid #86efac' : '1px solid #e2e8f0',
                                fontWeight: d.correct_answer === lettr ? 700 : 400,
                              }}
                            >
                              ({lettr}) {d.options?.[lettr]}
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: DEDUPLICATION SCANNER */}
          {adminTab === 'dedup' && (
            <div className="admin-card">
              <h2 style={{ fontSize: '1.2rem', color: '#1e1b4b', marginBottom: '0.5rem' }}>
                🔍 1-Click Bank Deduplication Scanner
              </h2>
              <p style={{ color: '#64748b', fontSize: '0.875rem', marginBottom: '1.25rem' }}>
                Scan the entire Question Bank (both 942 official questions and AI-generated questions) to automatically detect duplicate stems, normalize text, and remove redundant questions.
              </p>

              <div style={{ padding: '1.25rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', marginBottom: '1.25rem' }}>
                <h4 style={{ fontSize: '0.95rem', color: '#1e293b', marginBottom: '0.35rem' }}>How Deduplication Works:</h4>
                <ul style={{ fontSize: '0.85rem', color: '#475569', paddingLeft: '1.25rem', lineHeight: 1.6 }}>
                  <li>Normalizes question stems by trimming whitespace and converting to lowercase.</li>
                  <li>Ensures official HP JOA (IT) default questions always take priority.</li>
                  <li>Eliminates any overlapping AI-generated questions matching existing stems.</li>
                  <li>Updates both local NoSQL storage and active state instantly.</li>
                </ul>
              </div>

              <button
                className="btn btn-primary"
                style={{ padding: '0.75rem 1.75rem', fontWeight: 700, background: '#7c3aed', borderColor: '#7c3aed' }}
                disabled={isDeduplicating}
                onClick={handleRunDeduplication}
              >
                {isDeduplicating ? '⏳ Running Scanner...' : '🔍 Run Full Deduplication Scan Now'}
              </button>
            </div>
          )}

          {/* TAB 5: BACKUP & EXPORT */}
          {adminTab === 'backup' && (
            <div className="admin-card">
              <h2 style={{ fontSize: '1.2rem', color: '#1e1b4b', marginBottom: '0.5rem' }}>
                💾 Database Backup & Export
              </h2>
              <p style={{ color: '#64748b', fontSize: '0.875rem', marginBottom: '1.25rem' }}>
                Download a complete, offline JSON snapshot of your entire question bank including all verified questions, tags, translations, and AI-generated questions.
              </p>

              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                <button
                  className="btn btn-primary"
                  style={{ padding: '0.75rem 1.5rem', fontWeight: 700, background: '#0f766e', borderColor: '#0f766e' }}
                  onClick={handleExportBackup}
                >
                  📥 Download Full Bank Backup ({allQuestions.length} Questions)
                </button>
              </div>
            </div>
          )}

          {/* Question Edit Modal */}
          {editingQuestion && (
            <div className="modal-overlay">
              <div className="modal-card" style={{ maxWidth: '650px', width: '90%' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                  <div className="modal-title" style={{ margin: 0 }}>
                    ✏️ Edit Question ({editingQuestion.id})
                  </div>
                  <button
                    style={{ background: 'none', border: 'none', fontSize: '1.25rem', cursor: 'pointer', color: '#64748b' }}
                    onClick={() => setEditingQuestion(null)}
                  >
                    ✕
                  </button>
                </div>

                <form onSubmit={handleEditQuestionSave}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem', marginBottom: '0.75rem' }}>
                    <div className="ai-input-group">
                      <label className="ai-label">Subject Tag</label>
                      <select
                        className="ai-select"
                        value={editingQuestion.tag}
                        onChange={(e) => setEditingQuestion({ ...editingQuestion, tag: e.target.value })}
                      >
                        <option value="Computer">Computer</option>
                        <option value="GK - Himachal Pradesh">GK - Himachal Pradesh</option>
                        <option value="GK">General Knowledge</option>
                        <option value="Math">Math</option>
                        <option value="Reasoning">Reasoning</option>
                        <option value="Hindi">Hindi</option>
                        <option value="English">English</option>
                      </select>
                    </div>

                    <div className="ai-input-group">
                      <label className="ai-label">Correct Option</label>
                      <select
                        className="ai-select"
                        value={editingQuestion.correct_answer}
                        onChange={(e) => setEditingQuestion({ ...editingQuestion, correct_answer: e.target.value })}
                      >
                        <option value="A">Option A</option>
                        <option value="B">Option B</option>
                        <option value="C">Option C</option>
                        <option value="D">Option D</option>
                      </select>
                    </div>
                  </div>

                  <div className="ai-input-group" style={{ marginBottom: '0.75rem' }}>
                    <label className="ai-label">Question Stem (English)</label>
                    <textarea
                      className="ai-input"
                      rows={2}
                      value={editingQuestion.question || ''}
                      onChange={(e) => setEditingQuestion({ ...editingQuestion, question: e.target.value })}
                      required
                    />
                  </div>

                  <div className="ai-input-group" style={{ marginBottom: '0.75rem' }}>
                    <label className="ai-label">Question Stem (हिन्दी)</label>
                    <textarea
                      className="ai-input"
                      rows={2}
                      value={editingQuestion.question_hi || ''}
                      onChange={(e) => setEditingQuestion({ ...editingQuestion, question_hi: e.target.value })}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginBottom: '0.75rem' }}>
                    <div className="ai-input-group">
                      <label className="ai-label">Option A</label>
                      <input
                        type="text"
                        className="ai-input"
                        value={editingQuestion.options?.A || ''}
                        onChange={(e) =>
                          setEditingQuestion({
                            ...editingQuestion,
                            options: { ...editingQuestion.options, A: e.target.value },
                          })
                        }
                        required
                      />
                    </div>
                    <div className="ai-input-group">
                      <label className="ai-label">Option B</label>
                      <input
                        type="text"
                        className="ai-input"
                        value={editingQuestion.options?.B || ''}
                        onChange={(e) =>
                          setEditingQuestion({
                            ...editingQuestion,
                            options: { ...editingQuestion.options, B: e.target.value },
                          })
                        }
                        required
                      />
                    </div>
                    <div className="ai-input-group">
                      <label className="ai-label">Option C</label>
                      <input
                        type="text"
                        className="ai-input"
                        value={editingQuestion.options?.C || ''}
                        onChange={(e) =>
                          setEditingQuestion({
                            ...editingQuestion,
                            options: { ...editingQuestion.options, C: e.target.value },
                          })
                        }
                      />
                    </div>
                    <div className="ai-input-group">
                      <label className="ai-label">Option D</label>
                      <input
                        type="text"
                        className="ai-input"
                        value={editingQuestion.options?.D || ''}
                        onChange={(e) =>
                          setEditingQuestion({
                            ...editingQuestion,
                            options: { ...editingQuestion.options, D: e.target.value },
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="ai-input-group" style={{ marginBottom: '1rem' }}>
                    <label className="ai-label">Explanation</label>
                    <input
                      type="text"
                      className="ai-input"
                      value={editingQuestion.explanation || ''}
                      onChange={(e) => setEditingQuestion({ ...editingQuestion, explanation: e.target.value })}
                    />
                  </div>

                  <div className="modal-actions">
                    <button type="button" className="btn btn-outline" onClick={() => setEditingQuestion(null)}>
                      Cancel
                    </button>
                    <button type="submit" className="btn btn-primary">
                      ✓ Save Changes
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </main>
      )}
    </div>
  );
}
