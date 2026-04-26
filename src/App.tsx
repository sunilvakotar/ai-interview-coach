/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Trophy, 
  Target, 
  MessageSquare, 
  Zap, 
  ChevronRight, 
  RefreshCcw,
  Loader2,
  CheckCircle2,
  BarChart3,
  BrainCircuit,
  Timer as TimerIcon,
  AlertCircle,
  Play,
  StopCircle,
  Trash2,
  Download
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { analyzeInterviewResponse, type InterviewAnalysis } from '@/src/lib/gemini';
import { PRINCIPAL_ARCHITECT_QUESTIONS } from '@/src/constants';
import VideoRecorder, { type VideoRecorderHandle } from '@/src/components/VideoRecorder';
import { cn } from '@/src/lib/utils';
import { getSavedDirectory, selectDirectory, saveSession, loadHistory, getVideoUrl, deleteSession, type SessionMetadata } from '@/src/lib/storage';
import { convertWebmToMp4 } from '@/src/lib/videoConverter';

type AppState = 'IDLE' | 'SETUP' | 'RECORDING' | 'PROCESSING' | 'RESULT' | 'SESSION_COMPLETE' | 'HISTORY' | 'HISTORY_DETAIL';

export default function App() {
  const [state, setState] = useState<AppState>('IDLE');
  const recorderRef = useRef<VideoRecorderHandle>(null);
  
  const [questionCount, setQuestionCount] = useState(3);
  const [questions, setQuestions] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  
  const [timer, setTimer] = useState(180); // 3 minutes
  const [isRecording, setIsRecording] = useState(false);
  const [sessionEvaluations, setSessionEvaluations] = useState<InterviewAnalysis[]>([]);
  const [currentEvaluation, setCurrentEvaluation] = useState<InterviewAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Storage and History state
  const [sessionVideos, setSessionVideos] = useState<Blob[]>([]);
  const [dirHandle, setDirHandle] = useState<any>(null);
  const [historySessions, setHistorySessions] = useState<SessionMetadata[]>([]);
  const [selectedHistorySession, setSelectedHistorySession] = useState<SessionMetadata | null>(null);
  const [historyVideoUrls, setHistoryVideoUrls] = useState<string[]>([]);

  // Dialog and Conversion state
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [convertingVideoIndex, setConvertingVideoIndex] = useState<number | null>(null);
  const [conversionProgress, setConversionProgress] = useState(0);

  // Custom question bank state
  const [questionSource, setQuestionSource] = useState<'default' | 'custom'>('default');
  const [customQuestionsInput, setCustomQuestionsInput] = useState(() => {
    return localStorage.getItem('customQuestions') || '';
  });

  const [userName, setUserName] = useState(() => {
    return localStorage.getItem('userName') || '';
  });

  useEffect(() => {
    localStorage.setItem('customQuestions', customQuestionsInput);
  }, [customQuestionsInput]);

  useEffect(() => {
    localStorage.setItem('userName', userName);
  }, [userName]);

  useEffect(() => {
    getSavedDirectory().then(handle => {
      if (handle) setDirHandle(handle);
    });
  }, []);

  // Timer logic
  useEffect(() => {
    let interval: number;
    if (isRecording && timer > 0) {
      interval = window.setInterval(() => {
        setTimer((prev) => prev - 1);
      }, 1000);
    } else if (timer === 0 && isRecording) {
      recorderRef.current?.stop();
    }
    return () => clearInterval(interval);
  }, [isRecording, timer]);

  const handleStartInterview = () => {
    let pool = [...PRINCIPAL_ARCHITECT_QUESTIONS];
    
    if (questionSource === 'custom') {
      const parsedCustom = customQuestionsInput.split('\n').map(q => q.trim()).filter(q => q.length > 0);
      if (parsedCustom.length > 0) {
        pool = parsedCustom;
      }
    }

    const shuffled = pool.sort(() => 0.5 - Math.random());
    const actualCount = Math.min(questionCount, pool.length);
    const selected = shuffled.slice(0, actualCount);
    
    setQuestions(selected);
    setCurrentIndex(0);
    setSessionEvaluations([]);
    setSessionVideos([]);
    setCurrentEvaluation(null);
    setState('SETUP');
    setTimer(180);
  };

  const handleNextQuestionOrFinish = () => {
    if (currentIndex + 1 < questions.length) {
      setCurrentIndex(prev => prev + 1);
      setTimer(180);
      setState('SETUP');
    } else {
      setState('SESSION_COMPLETE');
      if (dirHandle) {
        saveSession(dirHandle, questions, sessionEvaluations, sessionVideos).catch(err => {
          console.error("Auto-save failed", err);
        });
      }
    }
  };

  const handleRecordingComplete = async (blob: Blob) => {
    setState('PROCESSING');
    setError(null);
    setSessionVideos(prev => [...prev, blob]);
    try {
      const reader = new FileReader();
      reader.readAsDataURL(blob);
      reader.onloadend = async () => {
        const base64data = (reader.result as string).split(',')[1];
        const result = await analyzeInterviewResponse(base64data, blob.type, questions[currentIndex]);
        setSessionEvaluations(prev => [...prev, result]);
        setCurrentEvaluation(result);
        // Show result for current question before moving on
        // Actually, let's just go straight to next question or end result
        // User wants "summary of given answer" after each one? Or at end?
        // Prompt says "submit the answer for review ... Tool should give summary"
        // I will show the evaluation for THIS question, with a "Continue" button if there are more
        setState('RESULT'); 
      };
    } catch (err) {
      console.error(err);
      setError("AI analysis failed. Please try again.");
      setState('SETUP');
    }
  };

  const handleLoadHistory = async () => {
    if (!dirHandle) return;
    try {
      const history = await loadHistory(dirHandle);
      setHistorySessions(history);
      setState('HISTORY');
    } catch (err) {
      setError("Failed to load history.");
    }
  };

  const handleViewSession = async (session: SessionMetadata) => {
    setSelectedHistorySession(session);
    setState('HISTORY_DETAIL');
    if (dirHandle) {
      try {
        const urls = await Promise.all(session.questions.map((_, i) => getVideoUrl(dirHandle, session.id, i)));
        setHistoryVideoUrls(urls.filter(Boolean) as string[]);
      } catch (err) {
        console.error("Failed to load videos");
      }
    }
  };

  const confirmDeleteSession = async () => {
    if (!dirHandle || !selectedHistorySession) return;
    try {
      await deleteSession(dirHandle, selectedHistorySession.id);
      const updatedHistory = historySessions.filter(s => s.id !== selectedHistorySession.id);
      setHistorySessions(updatedHistory);
      setShowDeleteConfirm(false);
      setState('HISTORY');
    } catch (err) {
      console.error("Failed to delete session", err);
      setError("Failed to delete session.");
    }
  };

  const handleDownloadVideo = async (webmUrl: string, index: number) => {
    try {
      setConvertingVideoIndex(index);
      setConversionProgress(0);
      const mp4Url = await convertWebmToMp4(webmUrl, (prog) => {
        setConversionProgress(prog);
      });
      // Trigger download
      const a = document.createElement('a');
      a.href = mp4Url;
      a.download = `ArchitectAI_Q${index + 1}.mp4`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      console.error("Conversion failed:", err);
      setError("Failed to convert video to MP4.");
    } finally {
      setConvertingVideoIndex(null);
    }
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Calculate session average for final summary
  const averageScore = sessionEvaluations.length > 0
    ? Math.round(sessionEvaluations.reduce((acc, curr) => acc + (curr.overallScore || 0), 0) / sessionEvaluations.length)
    : 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans overflow-hidden flex flex-col">
      <div className={cn(
        "flex-1 flex overflow-hidden",
        state === 'IDLE' ? "flex-col max-w-4xl mx-auto w-full p-6 md:p-12 overflow-y-auto" : "flex-row"
      )}>
        <header className={cn(
          "flex justify-between items-center",
          state === 'IDLE' ? "mb-12" : "h-16 px-8 border-b border-slate-200 bg-white shrink-0 absolute top-0 left-0 right-0 z-10"
        )}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-slate-900 rounded-lg flex items-center justify-center">
              <BrainCircuit className="text-white w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-slate-800">ArchitectAI</h1>
              <p className="text-[10px] text-slate-500 font-medium uppercase tracking-widest leading-none">Principal Solution Architecture</p>
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-6">
            {['IDLE', 'HISTORY', 'HISTORY_DETAIL'].includes(state) ? (
              <nav className="flex gap-4 text-sm font-medium text-slate-400">
                <button onClick={() => setState('IDLE')} className={state === 'IDLE' ? "text-slate-900 italic" : "hover:text-slate-900"}>Practice</button>
                <button 
                  onClick={handleLoadHistory}
                  disabled={!dirHandle}
                  className={cn(
                    state === 'HISTORY' || state === 'HISTORY_DETAIL' ? "text-slate-900 italic" : "hover:text-slate-900",
                    !dirHandle && "opacity-50 cursor-not-allowed"
                  )}
                >
                  History
                </button>
                <span className="opacity-50 line-through">Community</span>
              </nav>
            ) : (
              <div className="flex items-center gap-6">
                {(state === 'SETUP' || state === 'RECORDING') && (
                  <div className="flex items-center gap-3 mr-4">
                    {!isRecording ? (
                      <button
                        onClick={() => recorderRef.current?.start()}
                        className="px-4 py-2 bg-slate-900 text-white rounded-full font-bold text-xs shadow-md hover:bg-slate-800 transition-all flex items-center gap-2"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        START RECORDING
                      </button>
                    ) : (
                      <>
                        <button
                          onClick={() => {
                            recorderRef.current?.stop();
                            handleStartInterview();
                          }}
                          className="px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-full font-bold text-xs hover:bg-slate-50 transition-all"
                        >
                          RESTART
                        </button>
                        <button
                          onClick={() => recorderRef.current?.stop()}
                          className="px-4 py-2 bg-red-600 text-white rounded-full font-bold text-xs shadow-md shadow-red-200/50 hover:bg-red-700 transition-all flex items-center gap-2 animate-bounce-subtle"
                        >
                          <StopCircle className="w-3 h-3" />
                          SUBMIT
                        </button>
                      </>
                    )}
                    <button 
                      onClick={() => setState('IDLE')}
                      className="px-3 py-2 text-slate-400 font-bold hover:text-slate-900 transition-colors uppercase tracking-widest text-[10px]"
                    >
                      EXIT
                    </button>
                  </div>
                )}
                <div className="text-right">
                  <p className="text-[10px] text-slate-400 font-bold uppercase tracking-tighter">Remaining Time</p>
                  <p className={cn("text-lg font-mono font-bold", timer < 30 ? "text-red-600" : "text-slate-900")}>
                    {formatTime(timer)}
                  </p>
                </div>
                <div className="h-8 w-[1px] bg-slate-200" />
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-full bg-slate-200 flex items-center justify-center text-xs font-bold">
                    {userName ? userName.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() : 'JD'}
                  </div>
                  <span className="text-sm font-medium">{userName || 'Jordan Davis'}</span>
                </div>
              </div>
            )}
          </div>
        </header>

        {state !== 'IDLE' && (
          <aside className="w-80 bg-white border-r border-slate-200 p-6 flex flex-col gap-6 pt-24 shrink-0 overflow-y-auto">
            <div className="metric-card shadow-sm">
              <div className="flex justify-between items-center mb-3">
                <h3 className="text-sm font-semibold">Session Status</h3>
                <span className={cn(
                  "text-[10px] px-2 py-0.5 rounded-full font-bold",
                  isRecording ? "bg-red-100 text-red-700" : "bg-blue-100 text-blue-700"
                )}>
                  {isRecording ? "RECORDING" : (state === 'RESULT' ? "ANALYZED" : (state === 'SETUP' ? `Q${currentIndex + 1}/${questions.length}` : "READY"))}
                </span>
              </div>
              <div className="space-y-4">
                <div className="flex justify-between items-end">
                  <div>
                    <p className="text-[11px] text-slate-500 mb-1">Confidence Target</p>
                    <div className="w-32 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="bg-blue-600 h-full w-[85%]"></div>
                    </div>
                  </div>
                  <span className="text-xs font-bold">85%</span>
                </div>
                <div className="flex justify-between items-end">
                  <div>
                    <p className="text-[11px] text-slate-500 mb-1">Time Usage</p>
                    <div className="w-32 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="bg-green-500 h-full" style={{ width: `${(180-timer)/1.8}%` }}></div>
                    </div>
                  </div>
                  <span className="text-xs font-bold">{Math.round((180-timer)/1.8)}%</span>
                </div>
              </div>
            </div>

            <div className="space-y-4">
              <h3 className="text-xs font-bold uppercase text-slate-400 tracking-widest">Architect Tips</h3>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                <p className="text-[11px] font-semibold text-slate-700 mb-1">STAR/CARL Focus</p>
                <p className="text-[11px] text-slate-500 leading-relaxed">Ensure you quantify the impact. Principal roles are about scale and influence.</p>
              </div>
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                <p className="text-[11px] font-semibold text-slate-700 mb-1">Executive Presence</p>
                <p className="text-[11px] text-slate-500 leading-relaxed">Speak slowly and emphasize key decision trade-offs.</p>
              </div>
            </div>

            {state === 'RESULT' && (
              <div className="mt-auto space-y-3">
                <div className="p-4 bg-slate-900 text-white rounded-2xl flex flex-col justify-center items-center text-center">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">Session Avg</span>
                  <div className="text-3xl font-bold">{averageScore}/10</div>
                </div>
                <button 
                  onClick={() => setState('IDLE')}
                  className="w-full bg-slate-100 text-slate-900 py-3 rounded-xl font-semibold text-sm hover:bg-slate-200 transition-colors flex items-center justify-center gap-2"
                >
                  <ChevronRight className="w-4 h-4 rotate-180" /> EXIT SESSION
                </button>
              </div>
            )}
          </aside>
        )}

        <main className={cn(
          "flex-1 flex flex-col pt-16",
          state === 'IDLE' && "p-0 pt-0"
        )}>
          <div className={cn(
            "flex-1 p-8 overflow-y-auto",
            state === 'IDLE' ? "p-0" : ""
          )}>
            <AnimatePresence mode="wait">
              {state === 'IDLE' && (
                <motion.div
                  key="idle"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  className="space-y-12"
                >
                  <div className="space-y-6">
                    <h2 className="text-6xl md:text-8xl font-bold tracking-tight text-slate-900 leading-[0.85]">
                      Land your next <br />
                      <span className="text-slate-400 italic font-serif">Principal role</span>
                    </h2>
                    <p className="text-xl text-slate-500 max-w-2xl leading-relaxed">
                      Master the HireVue experience for high-stakes Solution Architecture interviews. 
                      Refine your STAR methodology and executive presence with real-time AI feedback.
                    </p>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-8 items-start w-full flex-wrap">
                    <div className="flex flex-col gap-3 w-full sm:w-auto">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Candidate Name</span>
                      <input 
                        type="text" 
                        value={userName}
                        onChange={(e) => setUserName(e.target.value)}
                        placeholder="e.g. Jordan Davis"
                        className="px-4 py-2 w-full sm:w-64 bg-white rounded-full border border-slate-200 shadow-sm text-sm font-medium focus:ring-2 focus:ring-slate-900 focus:outline-none"
                      />
                    </div>

                    <div className="flex flex-col gap-3">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Questions per session</span>
                      <div className="flex gap-2 p-1 bg-white rounded-full border border-slate-200 shadow-sm">
                        {[1, 3, 5, 10].map((count) => (
                          <button
                            key={count}
                            onClick={() => setQuestionCount(count)}
                            className={cn(
                              "px-4 py-2 rounded-full text-xs font-bold transition-all",
                              questionCount === count ? "bg-slate-900 text-white shadow-md" : "text-slate-500 hover:text-slate-900"
                            )}
                          >
                            {count} Qs
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col gap-3">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Question Source</span>
                      <div className="flex gap-2 p-1 bg-white rounded-full border border-slate-200 shadow-sm">
                        <button
                          onClick={() => setQuestionSource('default')}
                          className={cn(
                            "px-4 py-2 rounded-full text-xs font-bold transition-all",
                            questionSource === 'default' ? "bg-slate-900 text-white shadow-md" : "text-slate-500 hover:text-slate-900"
                          )}
                        >
                          Default
                        </button>
                        <button
                          onClick={() => setQuestionSource('custom')}
                          className={cn(
                            "px-4 py-2 rounded-full text-xs font-bold transition-all",
                            questionSource === 'custom' ? "bg-slate-900 text-white shadow-md" : "text-slate-500 hover:text-slate-900"
                          )}
                        >
                          Custom
                        </button>
                      </div>
                    </div>
                    
                    <button
                      onClick={handleStartInterview}
                      disabled={questionSource === 'custom' && !customQuestionsInput.trim()}
                      className="px-8 py-5 bg-slate-900 text-white rounded-full font-bold flex items-center gap-3 hover:bg-slate-800 transition-all group shadow-xl shadow-slate-200 self-end disabled:opacity-50 disabled:cursor-not-allowed ml-auto"
                    >
                      START PRACTICE SESSION
                      <ChevronRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
                    </button>
                  </div>

                  {questionSource === 'custom' && (
                    <motion.div 
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      className="flex flex-col gap-3 w-full"
                    >
                      <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Your Question Bank (One per line)</label>
                      <textarea 
                        value={customQuestionsInput}
                        onChange={(e) => setCustomQuestionsInput(e.target.value)}
                        placeholder="Paste your custom interview questions here...&#10;For example:&#10;What is your greatest weakness?&#10;Describe a time you failed."
                        className="w-full h-40 p-4 rounded-2xl border border-slate-200 bg-white shadow-sm focus:ring-2 focus:ring-slate-900 focus:outline-none resize-y text-sm text-slate-700"
                      />
                    </motion.div>
                  )}

                  <div className="flex flex-col gap-3 w-full bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Local Storage</span>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-4 justify-between">
                      <div className="text-sm font-medium text-slate-600 truncate">
                        {dirHandle ? `Connected: ${dirHandle.name}` : 'No storage folder selected.'}
                      </div>
                      <button
                        onClick={async () => {
                          const handle = await selectDirectory();
                          if (handle) setDirHandle(handle);
                        }}
                        className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-900 rounded-lg text-xs font-bold transition-colors whitespace-nowrap"
                      >
                        {dirHandle ? 'CHANGE FOLDER' : 'SELECT FOLDER'}
                      </button>
                    </div>
                    {dirHandle && (
                      <p className="text-xs text-slate-400">Sessions will be auto-saved to this folder.</p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-8 pt-12 border-t border-slate-200">
                    <div className="space-y-3">
                      <div className="w-10 h-10 bg-slate-100 rounded-xl flex items-center justify-center">
                        <Zap className="w-5 h-5 text-slate-900" />
                      </div>
                      <h3 className="font-bold text-lg">Real-time Multimodal AI</h3>
                      <p className="text-sm text-slate-500 leading-relaxed">Gemini analyzes your content, structure, and delivery instantly.</p>
                    </div>
                    <div className="space-y-3">
                      <div className="w-10 h-10 bg-slate-100 rounded-xl flex items-center justify-center">
                        <MessageSquare className="w-5 h-5 text-slate-900" />
                      </div>
                      <h3 className="font-bold text-lg">STAR/CARL Focus</h3>
                      <p className="text-sm text-slate-500 leading-relaxed">Never miss a detail in your situational storytelling format.</p>
                    </div>
                    <div className="space-y-3">
                      <div className="w-10 h-10 bg-slate-100 rounded-xl flex items-center justify-center">
                        <BarChart3 className="w-5 h-5 text-slate-900" />
                      </div>
                      <h3 className="font-bold text-lg">Executive Presence</h3>
                      <p className="text-sm text-slate-500 leading-relaxed">Evaluation of confidence, tonality, and body language.</p>
                    </div>
                  </div>
                </motion.div>
              )}

              {state === 'SETUP' && (
                <motion.div
                  key="setup"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  className="space-y-8"
                >
                   <div className="relative group">
                    <VideoRecorder 
                      ref={recorderRef}
                      isRecording={isRecording}
                      setIsRecording={setIsRecording}
                      onRecordingComplete={handleRecordingComplete}
                    />
                    
                    <div className="absolute bottom-10 left-10 right-10 pointer-events-none">
                      <div className="bg-slate-900/60 backdrop-blur-xl border border-white/20 p-8 rounded-3xl shadow-2xl">
                        <p className="text-white/60 text-[10px] font-bold uppercase tracking-widest mb-3">Question {currentIndex + 1} of {questions.length}</p>
                        <p className="text-white text-2xl font-medium leading-relaxed italic">
                          "{questions[currentIndex]}"
                        </p>
                      </div>
                    </div>
                  </div>


                </motion.div>
              )}

              {state === 'PROCESSING' && (
                <motion.div
                  key="processing"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="flex flex-col items-center justify-center h-full space-y-8"
                >
                  <div className="relative">
                    <div className="w-32 h-32 border-4 border-slate-100 rounded-full" />
                    <div className="absolute inset-0 w-32 h-32 border-4 border-slate-900 border-t-transparent rounded-full animate-spin" />
                    <BrainCircuit className="absolute inset-0 m-auto w-10 h-10 text-slate-900 animate-pulse" />
                  </div>
                  <div className="text-center space-y-3">
                    <h2 className="text-3xl font-bold tracking-tight">Compiling Analysis...</h2>
                    <p className="text-slate-500 font-medium">Our AI is mapping your response against Principal Architect benchmarks.</p>
                  </div>
                </motion.div>
              )}

              {state === 'RESULT' && currentEvaluation && (
                <motion.div
                  key="result"
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="space-y-8 pb-10"
                >
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                    <div className="lg:col-span-2 space-y-8">
                      <div className="metric-card shadow-sm space-y-6">
                        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                          <div className="flex items-center gap-3">
                            <div className="p-2 bg-slate-100 rounded-xl text-slate-900">
                              <Trophy className="w-6 h-6" />
                            </div>
                            <h3 className="text-2xl font-bold tracking-tight text-slate-800">Feedback: Q{currentIndex + 1}</h3>
                          </div>
                          
                          <button
                            onClick={handleNextQuestionOrFinish}
                            className="px-6 py-2 bg-slate-900 text-white rounded-full font-bold text-sm hover:bg-slate-800 transition-all flex items-center gap-2"
                          >
                            {currentIndex + 1 < questions.length ? "NEXT QUESTION" : "FINISH SESSION"}
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>
                        
                        <div className="prose prose-slate prose-sm max-w-none">
                          <div className="text-slate-600 leading-relaxed text-base italic font-medium">
                            <ReactMarkdown>{currentEvaluation.summary}</ReactMarkdown>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-6 pt-6">
                          <div className="p-6 bg-slate-50 rounded-2xl border border-slate-100 flex flex-col justify-center items-center text-center">
                            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">STAR Methodology</span>
                            <div className="text-4xl font-bold text-slate-900">{currentEvaluation.starCarlScore}/10</div>
                          </div>
                          <div className="p-6 bg-slate-900 text-white rounded-2xl flex flex-col justify-center items-center text-center">
                            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500 mb-2">Confidence Rank</span>
                            <div className="text-4xl font-bold">{currentEvaluation.overallScore}/10</div>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="metric-card bg-white space-y-4">
                          <h4 className="flex items-center gap-2 font-bold text-slate-400 text-[10px] uppercase tracking-widest">
                            <Target className="w-3 h-3 text-blue-500" /> Content Relevance
                          </h4>
                          <p className="text-sm text-slate-600 leading-relaxed font-medium">
                            {currentEvaluation.relevance}
                          </p>
                        </div>
                        <div className="metric-card bg-white space-y-4">
                          <h4 className="flex items-center gap-2 font-bold text-slate-400 text-[10px] uppercase tracking-widest">
                            <CheckCircle2 className="w-3 h-3 text-green-500" /> Structural Depth
                          </h4>
                          <p className="text-sm text-slate-600 leading-relaxed font-medium">
                            {currentEvaluation.formatEvaluation}
                          </p>
                        </div>
                        <div className="md:col-span-2 metric-card bg-white space-y-4">
                          <h4 className="flex items-center gap-2 font-bold text-slate-400 text-[10px] uppercase tracking-widest">
                            <Zap className="w-3 h-3 text-orange-500" /> Presence & Tonality
                          </h4>
                          <p className="text-sm text-slate-600 leading-relaxed font-medium">
                            {currentEvaluation.confidenceAndBodyLanguage}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-8">
                      <div className="bg-white border border-slate-200 rounded-3xl p-8 sticky top-24">
                        <h4 className="text-[10px] font-bold tracking-widest uppercase text-slate-400 mb-6 flex items-center gap-2">
                          <BrainCircuit className="w-3 h-3" /> Career Insight
                        </h4>
                        <p className="text-base text-slate-700 leading-relaxed font-serif italic mb-8">
                          "{questions[currentIndex]}"
                        </p>
                        
                        <div className="space-y-4 pt-8 border-t border-slate-100">
                          <h5 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Session Progress</h5>
                          <div className="space-y-3">
                             <div className="flex justify-between text-[10px] font-bold text-slate-500">
                               <span>{currentIndex + 1} OF {questions.length} COMPLETED</span>
                               <span>{Math.round(((currentIndex + 1) / questions.length) * 100)}%</span>
                             </div>
                             <div className="w-full h-1 bg-slate-100 rounded-full overflow-hidden">
                               <div className="bg-slate-900 h-full transition-all duration-500" style={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }}></div>
                             </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}

              {state === 'SESSION_COMPLETE' && (
                <motion.div
                  key="complete"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="space-y-8 max-w-2xl mx-auto"
                >
                  <div className="text-center space-y-4">
                    <div className="w-20 h-20 bg-slate-900 rounded-full flex items-center justify-center mx-auto text-white shadow-2xl">
                       <CheckCircle2 className="w-10 h-10" />
                    </div>
                    <h2 className="text-4xl font-bold tracking-tight">Interview Session Complete</h2>
                    <p className="text-slate-500 font-medium italic">
                      "You've completed {questions.length} senior-level architectural challenges. Consistency is the key to Principal mastery."
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="bg-slate-900 text-white p-8 rounded-2xl space-y-2 text-center shadow-sm">
                       <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Final Session Score</span>
                       <div className="text-6xl font-bold">{averageScore}/10</div>
                    </div>
                    
                    <div className="space-y-4">
                       <div className="metric-card h-full bg-white flex flex-col justify-start overflow-hidden">
                          <h4 className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-4 shrink-0">Questions Answered</h4>
                          <div className="space-y-3 overflow-y-auto max-h-64 pr-2">
                             {questions.map((q, i) => (
                               <div key={i} className="flex items-start justify-between gap-4 p-3 rounded-xl border border-slate-100 bg-slate-50">
                                 <div className="flex gap-3 items-start">
                                   <div className="w-5 h-5 rounded-full bg-green-500 shrink-0 flex items-center justify-center text-[10px] text-white mt-0.5 shadow-sm shadow-green-200">✓</div>
                                   <span className="text-xs font-medium text-slate-700 leading-relaxed">{q}</span>
                                 </div>
                                 <div className="shrink-0 flex flex-col items-end">
                                   <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Score</span>
                                   <span className="text-sm font-bold text-slate-900">{sessionEvaluations[i]?.overallScore || 0}/10</span>
                                 </div>
                               </div>
                             ))}
                          </div>
                       </div>
                    </div>
                  </div>

                  <div className="flex justify-center gap-4 pt-8">
                     <button
                      onClick={() => setState('IDLE')}
                      className="px-10 py-4 bg-slate-900 text-white rounded-full font-bold shadow-xl hover:bg-slate-800 transition-all flex items-center gap-2"
                    >
                      EXIT TO DASHBOARD
                    </button>
                    <button
                      onClick={handleStartInterview}
                      className="px-10 py-4 bg-white border border-slate-200 text-slate-900 rounded-full font-bold hover:bg-slate-50 transition-all flex items-center gap-2"
                    >
                      <RefreshCcw className="w-4 h-4" /> START NEW SESSION
                    </button>
                  </div>
                </motion.div>
              )}

              {state === 'HISTORY' && (
                <motion.div
                  key="history"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="space-y-6 max-w-4xl mx-auto w-full"
                >
                  <h2 className="text-3xl font-bold tracking-tight">Practice History</h2>
                  {historySessions.length === 0 ? (
                    <div className="text-center py-20 text-slate-500">No sessions found in the selected folder.</div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {historySessions.map((session) => (
                        <div 
                          key={session.id} 
                          onClick={() => handleViewSession(session)}
                          className="bg-white border border-slate-200 p-6 rounded-2xl cursor-pointer hover:shadow-lg hover:border-slate-300 transition-all space-y-4"
                        >
                          <div className="flex justify-between items-start">
                            <div>
                              <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{new Date(session.date).toLocaleDateString()}</div>
                              <div className="font-bold text-lg mt-1">{session.questions.length} Questions</div>
                            </div>
                            <div className="w-12 h-12 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold shadow-sm">
                              {session.averageScore}/10
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </motion.div>
              )}

              {state === 'HISTORY_DETAIL' && selectedHistorySession && (
                <motion.div
                  key="history_detail"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="space-y-8 max-w-4xl mx-auto w-full pb-20"
                >
                  <div className="flex items-center gap-4">
                    <button onClick={() => setState('HISTORY')} className="p-2 hover:bg-slate-200 rounded-full transition-colors">
                      <ChevronRight className="w-5 h-5 rotate-180" />
                    </button>
                    <h2 className="text-3xl font-bold tracking-tight">Session Review</h2>
                    <div className="ml-auto flex items-center gap-3">
                      <button 
                        onClick={() => setShowDeleteConfirm(true)}
                        className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-full transition-all"
                        title="Delete Session"
                      >
                        <Trash2 className="w-5 h-5" />
                      </button>
                      <div className="bg-slate-900 text-white px-4 py-2 rounded-full font-bold text-sm">
                        Score: {selectedHistorySession.averageScore}/10
                      </div>
                    </div>
                  </div>

                  <div className="space-y-12">
                    {selectedHistorySession.questions.map((q, i) => {
                      const evalResult = selectedHistorySession.evaluations[i];
                      const videoUrl = historyVideoUrls[i];
                      return (
                        <div key={i} className="bg-white border border-slate-200 rounded-3xl p-8 space-y-6">
                          <div className="flex items-start justify-between gap-4">
                            <h3 className="font-serif italic text-lg font-medium text-slate-800">"{q}"</h3>
                            {videoUrl && (
                              <button 
                                onClick={() => handleDownloadVideo(videoUrl, i)}
                                disabled={convertingVideoIndex !== null}
                                className={cn(
                                  "shrink-0 p-2 rounded-full transition-all flex items-center gap-2",
                                  convertingVideoIndex === i 
                                    ? "bg-blue-50 text-blue-600 cursor-not-allowed" 
                                    : "text-slate-400 hover:text-blue-600 hover:bg-blue-50"
                                )}
                                title="Download MP4 Video"
                              >
                                {convertingVideoIndex === i ? (
                                  <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    <span className="text-[10px] font-bold uppercase tracking-widest">{conversionProgress}%</span>
                                  </>
                                ) : (
                                  <Download className="w-5 h-5" />
                                )}
                              </button>
                            )}
                          </div>
                          
                          {videoUrl && (
                            <div className="w-full aspect-video bg-black rounded-2xl overflow-hidden">
                              <video src={videoUrl} controls className="w-full h-full object-cover" />
                            </div>
                          )}

                          {evalResult && (
                            <div className="space-y-6 pt-6 border-t border-slate-100">
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div className="bg-slate-50 p-4 rounded-xl">
                                  <h4 className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">Relevance</h4>
                                  <p className="text-sm font-medium text-slate-700">{evalResult.relevance}</p>
                                </div>
                                <div className="bg-slate-50 p-4 rounded-xl">
                                  <h4 className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">Structure</h4>
                                  <p className="text-sm font-medium text-slate-700">{evalResult.formatEvaluation}</p>
                                </div>
                                <div className="bg-slate-50 p-4 rounded-xl">
                                  <h4 className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">Delivery</h4>
                                  <p className="text-sm font-medium text-slate-700">{evalResult.confidenceAndBodyLanguage}</p>
                                </div>
                              </div>
                              <div className="bg-slate-900 text-white p-6 rounded-xl">
                                <h4 className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-2">Summary</h4>
                                <p className="text-sm leading-relaxed">{evalResult.summary}</p>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </main>

        <AnimatePresence>
          {showDeleteConfirm && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4"
            >
              <motion.div
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-white rounded-3xl p-8 max-w-sm w-full shadow-2xl border border-slate-200"
              >
                <div className="w-12 h-12 bg-red-50 text-red-600 rounded-full flex items-center justify-center mb-6">
                  <Trash2 className="w-6 h-6" />
                </div>
                <h3 className="text-xl font-bold text-slate-900 mb-2">Delete Session</h3>
                <p className="text-sm text-slate-500 leading-relaxed mb-8">
                  Are you sure you want to permanently delete this session? This action cannot be undone and video files will be removed from your computer.
                </p>
                <div className="flex gap-3 w-full">
                  <button
                    onClick={() => setShowDeleteConfirm(false)}
                    className="flex-1 px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-900 rounded-xl text-sm font-bold transition-colors"
                  >
                    CANCEL
                  </button>
                  <button
                    onClick={confirmDeleteSession}
                    className="flex-1 px-4 py-3 bg-red-600 hover:bg-red-700 text-white rounded-xl text-sm font-bold transition-colors shadow-lg shadow-red-200"
                  >
                    DELETE
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {error && (
          <div className="fixed bottom-10 left-10 p-4 bg-red-600 text-white rounded-xl shadow-2xl flex items-center gap-3 z-50">
            <AlertCircle className="w-5 h-5 font-bold" />
            <p className="font-medium text-sm">{error}</p>
            <button onClick={() => setError(null)} className="ml-4 opacity-50 hover:opacity-100">✕</button>
          </div>
        )}
      </div>
    </div>
  );
}
