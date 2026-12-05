import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  Image as ImageIcon,
  Lightbulb,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  Send,
  Volume2,
  X,
} from 'lucide-react';
import {
  CLUSTER_META,
  MASTERY_META,
  MISCONCEPTION_LABELS,
  RELATIONSHIP_LABELS,
  SOURCE_ORIGIN_META,
  getQuestionHint,
  getQuestionPrompt,
  type ConceptNode,
  type MasteryEvaluation,
  type StudyGraph,
} from '../shared/studyGraphSchema';

interface ExpandedNodePanelProps {
  graph: StudyGraph;
  node: ConceptNode;
  onClose: () => void;
  onSelectNode: (nodeId: string) => void;
  onUpdateNodeEvaluation: (nodeId: string, evaluation: MasteryEvaluation) => void;
  onTutorFocusNode: (nodeId: string, reason: string) => void;
}

interface TranscriptEntry {
  id: string;
  speaker: 'you' | 'tutor' | 'system';
  text: string;
}

function pcmFloat32ToBase64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64PcmToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

function isTangibleAnswer(text: string): boolean {
  const cleaned = text.trim();
  if (cleaned.length < 18) return false;
  const words = cleaned.split(/\s+/).filter(Boolean);
  return words.length >= 4;
}

interface CompletedQuestionRecord {
  answer: string;
  evaluation?: MasteryEvaluation;
}

export function ExpandedNodePanel({
  graph,
  node,
  onClose,
  onSelectNode,
  onUpdateNodeEvaluation,
  onTutorFocusNode,
}: ExpandedNodePanelProps) {
  const [selectedQuestionIdx, setSelectedQuestionIdx] = useState<number | null>(null);
  const [expandedHints, setExpandedHints] = useState<Record<number, boolean>>({});
  const [completedByQuestion, setCompletedByQuestion] = useState<Record<string, CompletedQuestionRecord>>({});
  const [customPromptTopic, setCustomPromptTopic] = useState<string | null>(null);
  const [answerDraft, setAnswerDraft] = useState('');
  const [sketchImage, setSketchImage] = useState<File | null>(null);
  const [isGrading, setIsGrading] = useState(false);
  const [gradeError, setGradeError] = useState<string | null>(null);

  const [voiceStatus, setVoiceStatus] = useState<'idle' | 'connecting' | 'connected' | 'completed' | 'error'>('idle');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [micActive, setMicActive] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [textReply, setTextReply] = useState('');
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);
  const [waveformBars, setWaveformBars] = useState<number[]>(() => Array(18).fill(0.14));

  const wsRef = useRef<WebSocket | null>(null);
  const liveReadyRef = useRef(false);
  const micGateOpenRef = useRef(false);
  const micMutedRef = useRef(false);
  const micGateTimerRef = useRef<number | null>(null);
  const outputCloseTimerRef = useRef<number | null>(null);
  const answerDraftRef = useRef('');
  const activeQuestionRef = useRef<string | null>(null);
  const finalizedQuestionRef = useRef<string | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const nextPlaybackTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const evaluatorBoxRef = useRef<HTMLDivElement | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    micMutedRef.current = micMuted;
  }, [micMuted]);

  useEffect(() => {
    answerDraftRef.current = answerDraft;
  }, [answerDraft]);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  const nodeMap = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph.nodes]);

  const connectedEdges = useMemo(
    () => graph.edges.filter((e) => e.sourceId === node.id || e.targetId === node.id),
    [graph.edges, node.id],
  );

  const relationshipStrings = useMemo(
    () =>
      connectedEdges.map((e) => {
        const src = nodeMap.get(e.sourceId)?.label || e.sourceId;
        const tgt = nodeMap.get(e.targetId)?.label || e.targetId;
        return `${src} ${RELATIONSHIP_LABELS[e.relationship]} ${tgt}: ${e.explanation}`;
      }),
    [connectedEdges, nodeMap],
  );

  useEffect(() => {
    setSelectedQuestionIdx(null);
    setExpandedHints({});
    setCompletedByQuestion({});
    setCustomPromptTopic(null);
    setAnswerDraft('');
    answerDraftRef.current = '';
    activeQuestionRef.current = null;
    finalizedQuestionRef.current = null;
    setSketchImage(null);
    setGradeError(null);
  }, [node.id]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [transcripts]);

  useEffect(() => {
    if (voiceStatus !== 'connected') {
      setWaveformBars(Array(18).fill(0.14));
      return;
    }
    let rafId = 0;
    const freqData = new Uint8Array(32);

    const tick = () => {
      if (analyserRef.current) {
        analyserRef.current.getByteFrequencyData(freqData);
        const bars = Array.from({ length: 18 }, (_, i) => {
          const val = freqData[i % 16] / 255;
          return Math.max(0.14, Math.min(1, val * 1.25));
        });
        setWaveformBars(bars);
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [voiceStatus]);

  const stopMicCaptureOnly = () => {
    if (micGateTimerRef.current) {
      window.clearTimeout(micGateTimerRef.current);
      micGateTimerRef.current = null;
    }
    liveReadyRef.current = false;
    micGateOpenRef.current = false;

    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (inputAudioCtxRef.current) {
      inputAudioCtxRef.current.close().catch(() => {});
      inputAudioCtxRef.current = null;
    }
    setMicActive(false);
  };

  const stopAudioIO = () => {
    if (outputCloseTimerRef.current) {
      window.clearTimeout(outputCloseTimerRef.current);
      outputCloseTimerRef.current = null;
    }
    stopMicCaptureOnly();

    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop();
      } catch {
        // ignore
      }
    });
    activeSourcesRef.current = [];
    nextPlaybackTimeRef.current = 0;
    analyserRef.current = null;

    if (outputAudioCtxRef.current) {
      outputAudioCtxRef.current.close().catch(() => {});
      outputAudioCtxRef.current = null;
    }
  };

  const disconnectVoiceEvaluator = (preserveCompletedStatus = false) => {
    stopAudioIO();
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setVoiceStatus((prev) => (preserveCompletedStatus && prev === 'completed' ? 'completed' : 'idle'));
  };

  useEffect(() => {
    return () => {
      disconnectVoiceEvaluator();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const appendTranscript = (speaker: TranscriptEntry['speaker'], chunk: string) => {
    if (!chunk) return;
    if (speaker === 'you') {
      const prev = answerDraftRef.current;
      const spacer = prev && !prev.endsWith(' ') && !chunk.startsWith(' ') ? ' ' : '';
      const next = `${prev}${spacer}${chunk}`.trimStart();
      answerDraftRef.current = next;
      setAnswerDraft(next);
    }
    setTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker && speaker !== 'system') {
        const updated = [...prev];
        updated[updated.length - 1] = {
          ...last,
          text: `${last.text}${chunk}`,
        };
        return updated;
      }
      return [...prev, { id: `${Date.now()}-${Math.random()}`, speaker, text: chunk }];
    });
  };

  const play24kPcmChunk = (base64Audio: string) => {
    const ctx = outputAudioCtxRef.current;
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const floatSamples = base64PcmToFloat32(base64Audio);
    const buffer = ctx.createBuffer(1, floatSamples.length, 24000);
    buffer.getChannelData(0).set(floatSamples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    if (analyserRef.current) {
      source.connect(analyserRef.current);
      analyserRef.current.connect(ctx.destination);
    } else {
      source.connect(ctx.destination);
    }

    const now = ctx.currentTime;
    const startAt = Math.max(now, nextPlaybackTimeRef.current);
    source.start(startAt);
    nextPlaybackTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.push(source);
    source.onended = () => {
      activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
    };
  };

  const buildTutorPayloadContext = (questionText: string) => ({
    graphTitle: graph.title,
    courseTitle: graph.courseTitle,
    sourceLabel: graph.sourceLabel,
    documentContextSummary: graph.documentContextSummary,
    nodeId: node.id,
    nodeLabel: node.label,
    nodeDefinition: node.summaryDefinition,
    intuitionNote: node.intuitionNote,
    relationships: relationshipStrings,
    selectedQuestion: questionText,
    latestEvaluation: node.latestEvaluation
      ? {
          masteryTier: node.latestEvaluation.masteryTier,
          misconceptionCategory: node.latestEvaluation.misconceptionCategory,
          studentAnswer: node.latestEvaluation.studentAnswer,
        }
      : null,
    validNodes: graph.nodes.map((n) => ({ id: n.id, label: n.label })),
  });

  // Request microphone synchronously inside the user's click gesture so browsers/iframes permit capture
  const acquireMicrophoneStream = async () => {
    setMicError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicError('Microphone capture is not supported in this browser or context. You can type replies below.');
      setMicActive(false);
      return;
    }
    if (mediaStreamRef.current) {
      setMicActive(true);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const inCtx = new AudioContext({ sampleRate: 16000 });
      if (inCtx.state === 'suspended') {
        await inCtx.resume();
      }
      inputAudioCtxRef.current = inCtx;

      const source = inCtx.createMediaStreamSource(stream);
      const processor = inCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (event) => {
        const ws = wsRef.current;
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        if (!liveReadyRef.current || !micGateOpenRef.current || micMutedRef.current) return;
        const channel = event.inputBuffer.getChannelData(0);
        ws.send(JSON.stringify({ type: 'audio', data: pcmFloat32ToBase64(channel) }));
      };

      source.connect(processor);
      processor.connect(inCtx.destination);
      setMicActive(true);
    } catch (err) {
      const errName = err instanceof Error ? err.name : '';
      const friendly =
        errName === 'NotAllowedError' || errName === 'PermissionDeniedError'
          ? 'Microphone permission was blocked. Allow microphone access in your browser bar and click Enable Microphone.'
          : errName === 'NotFoundError'
            ? 'No microphone device was detected. Connect a mic or reply via text below.'
            : 'Could not access your microphone. Click Enable Microphone to retry or type your answer below.';
      setMicError(friendly);
      setMicActive(false);
    }
  };

  const gradeAnswerText = async (questionText: string, answerText: string) => {
    const trimmed = answerText.trim();
    if (!isTangibleAnswer(trimmed) && !sketchImage) {
      setGradeError('Provide a short explanation (at least 4 words) or attach a sketch before scoring.');
      return;
    }
    setIsGrading(true);
    setGradeError(null);

    try {
      const formData = new FormData();
      formData.append('conceptLabel', node.label);
      formData.append('conceptDefinition', node.summaryDefinition);
      formData.append('documentContextSummary', graph.documentContextSummary);
      formData.append('relationshipsSummary', relationshipStrings.join(' | '));
      formData.append('questionAsked', questionText);
      formData.append('studentAnswer', trimmed || 'See attached diagram sketch.');
      if (sketchImage) {
        formData.append('image', sketchImage);
      }

      const res = await fetch('/api/classify/check', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json().catch(() => ({}))) as {
        evaluation?: MasteryEvaluation;
        error?: string;
      };
      if (!res.ok || !data.evaluation) {
        throw new Error(data.error || 'Classification evaluation failed.');
      }

      const evaluation = data.evaluation;
      setCompletedByQuestion((prev) => ({
        ...prev,
        [questionText]: {
          answer: trimmed || 'See attached diagram sketch.',
          evaluation,
        },
      }));
      onUpdateNodeEvaluation(node.id, evaluation);
    } catch (err) {
      setGradeError(err instanceof Error ? err.message : 'Unable to grade response right now.');
    } finally {
      setIsGrading(false);
    }
  };

  const finalizeOneShotVoiceAnswer = (questionText: string, capturedAnswer: string) => {
    if (finalizedQuestionRef.current === questionText) return;
    finalizedQuestionRef.current = questionText;

    // Immediately cut microphone input and close the live WebSocket so each question is one turn
    stopMicCaptureOnly();
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }
    setVoiceStatus('completed');

    // Allow any already-buffered tutor audio to finish playing naturally before closing output context
    if (outputCloseTimerRef.current) {
      window.clearTimeout(outputCloseTimerRef.current);
    }
    const remainingMs = outputAudioCtxRef.current
      ? Math.max(0, (nextPlaybackTimeRef.current - outputAudioCtxRef.current.currentTime) * 1000)
      : 0;
    outputCloseTimerRef.current = window.setTimeout(() => {
      if (outputAudioCtxRef.current) {
        outputAudioCtxRef.current.close().catch(() => {});
        outputAudioCtxRef.current = null;
      }
      analyserRef.current = null;
      nextPlaybackTimeRef.current = 0;
    }, Math.min(4000, remainingMs + 250));

    const trimmed = capturedAnswer.trim();
    setCompletedByQuestion((prev) => ({
      ...prev,
      [questionText]: {
        answer: trimmed,
        evaluation: prev[questionText]?.evaluation,
      },
    }));

    void gradeAnswerText(questionText, trimmed);
  };

  const launchVoiceEvaluatorForQuestion = async (questionText: string) => {
    setVoiceError(null);
    setAnswerDraft('');
    answerDraftRef.current = '';
    activeQuestionRef.current = questionText;
    finalizedQuestionRef.current = null;

    if (outputCloseTimerRef.current) {
      window.clearTimeout(outputCloseTimerRef.current);
      outputCloseTimerRef.current = null;
    }

    // Start mic + output audio unlock synchronously inside click gesture
    void acquireMicrophoneStream();

    if (voiceStatus === 'connected' && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      micGateOpenRef.current = false;
      if (micGateTimerRef.current) window.clearTimeout(micGateTimerRef.current);
      micGateTimerRef.current = window.setTimeout(() => {
        micGateOpenRef.current = true;
      }, 1100);

      appendTranscript('system', `Prompting: "${questionText}"`);
      wsRef.current.send(
        JSON.stringify({
          type: 'context_update',
          context: buildTutorPayloadContext(questionText),
        }),
      );
      return;
    }

    // Close any prior WS without discarding an already-authorized mic stream
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }
    liveReadyRef.current = false;
    micGateOpenRef.current = false;
    setVoiceStatus('connecting');
    setTranscripts([]);

    if (!outputAudioCtxRef.current) {
      try {
        const outCtx = new AudioContext({ sampleRate: 24000 });
        if (outCtx.state === 'suspended') {
          await outCtx.resume();
        }
        const analyser = outCtx.createAnalyser();
        analyser.fftSize = 64;
        analyserRef.current = analyser;
        outputAudioCtxRef.current = outCtx;
      } catch {
        // Output audio optional if blocked
      }
    }

    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${wsProtocol}//${window.location.host}/ws/tutor`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'init',
          context: buildTutorPayloadContext(questionText),
        }),
      );
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data) as {
          type: string;
          data?: string;
          text?: string;
          message?: string;
          nodeId?: string;
          reason?: string;
        };

        if (msg.type === 'ready') {
          liveReadyRef.current = true;
          setVoiceStatus('connected');
          if (micGateTimerRef.current) window.clearTimeout(micGateTimerRef.current);
          micGateTimerRef.current = window.setTimeout(() => {
            micGateOpenRef.current = true;
          }, 1200);
        } else if (msg.type === 'audio' && msg.data) {
          play24kPcmChunk(msg.data);
        } else if (msg.type === 'input_transcript' && msg.text) {
          appendTranscript('you', msg.text);
        } else if (msg.type === 'output_transcript' && msg.text) {
          appendTranscript('tutor', msg.text);
        } else if (msg.type === 'turn_complete') {
          micGateOpenRef.current = true;
          const currentQ = activeQuestionRef.current;
          const captured = answerDraftRef.current;
          if (currentQ && isTangibleAnswer(captured)) {
            finalizeOneShotVoiceAnswer(currentQ, captured);
          }
        } else if (msg.type === 'interrupted') {
          activeSourcesRef.current.forEach((src) => {
            try {
              src.stop();
            } catch {
              // ignore
            }
          });
          activeSourcesRef.current = [];
          nextPlaybackTimeRef.current = 0;
        } else if (msg.type === 'focus_node' && msg.nodeId) {
          onTutorFocusNode(msg.nodeId, msg.reason || 'Related concept');
        } else if (msg.type === 'error') {
          setVoiceError(msg.message || 'Voice Evaluator encountered an error.');
          setVoiceStatus('error');
        } else if (msg.type === 'closed') {
          liveReadyRef.current = false;
          setVoiceStatus((prev) => (prev === 'completed' ? 'completed' : 'idle'));
        }
      } catch {
        // ignore
      }
    };

    ws.onerror = () => {
      setVoiceError('WebSocket connection to Live Voice Evaluator failed.');
      setVoiceStatus('error');
      liveReadyRef.current = false;
    };

    ws.onclose = () => {
      liveReadyRef.current = false;
      setVoiceStatus((prev) => (prev === 'error' || prev === 'completed' ? prev : 'idle'));
    };
  };

  const handleQuestionClick = (idx: number) => {
    setSelectedQuestionIdx(idx);
    setCustomPromptTopic(null);
    setGradeError(null);
    const q = node.questions[idx];
    if (!q) return;
    const promptText = getQuestionPrompt(q);
    const existing = completedByQuestion[promptText];
    if (existing) {
      // Already answered once for this question: show captured answer & evaluation without re-opening voice chat
      disconnectVoiceEvaluator(false);
      activeQuestionRef.current = promptText;
      finalizedQuestionRef.current = promptText;
      setAnswerDraft(existing.answer);
      answerDraftRef.current = existing.answer;
      setVoiceStatus('completed');
    } else {
      void launchVoiceEvaluatorForQuestion(promptText);
    }
    window.setTimeout(() => {
      evaluatorBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 80);
  };

  const handleToggleHint = (idx: number) => {
    setExpandedHints((prev) => ({
      ...prev,
      [idx]: !prev[idx],
    }));
  };

  const handleStartLiveConceptChat = () => {
    setSelectedQuestionIdx(null);
    const opening = `Walk me through "${node.label}" in your own words and how it connects to the rest of these notes.`;
    setCustomPromptTopic(opening);
    setGradeError(null);
    const existing = completedByQuestion[opening];
    if (existing) {
      disconnectVoiceEvaluator(false);
      activeQuestionRef.current = opening;
      finalizedQuestionRef.current = opening;
      setAnswerDraft(existing.answer);
      answerDraftRef.current = existing.answer;
      setVoiceStatus('completed');
    } else {
      void launchVoiceEvaluatorForQuestion(opening);
    }
    window.setTimeout(() => {
      evaluatorBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 80);
  };

  const handleSendTextReply = () => {
    const trimmed = textReply.trim();
    if (!trimmed) return;
    appendTranscript('you', trimmed);
    setTextReply('');
    const currentQ = activeQuestionRef.current;
    if (currentQ && isTangibleAnswer(answerDraftRef.current)) {
      finalizeOneShotVoiceAnswer(currentQ, answerDraftRef.current);
      return;
    }
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'text', text: trimmed }));
    }
  };

  const activeQuestion =
    selectedQuestionIdx !== null && node.questions[selectedQuestionIdx]
      ? getQuestionPrompt(node.questions[selectedQuestionIdx])
      : customPromptTopic;

  const handleGradeResponse = async () => {
    if (!activeQuestion) return;
    const saved = completedByQuestion[activeQuestion];
    const currentAnswer = saved?.answer || answerDraftRef.current || answerDraft;
    if (!isTangibleAnswer(currentAnswer) && !sketchImage) {
      setGradeError('Speak or type a complete explanation (at least 4 words) to score your understanding.');
      return;
    }
    if (finalizedQuestionRef.current === activeQuestion) {
      await gradeAnswerText(activeQuestion, currentAnswer);
    } else {
      finalizeOneShotVoiceAnswer(activeQuestion, currentAnswer);
    }
  };

  const handleSketchPick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (file) setSketchImage(file);
  };

  const cluster = CLUSTER_META[node.cluster];
  const mastery = MASTERY_META[node.masteryStatus];
  const originMeta = SOURCE_ORIGIN_META[graph.sourceOrigin];
  const latestEval = node.latestEvaluation;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      onClick={onClose}
      className="fixed inset-0 z-40 bg-[#06090D]/70 backdrop-blur-[3px] flex items-center justify-center p-4 sm:p-6"
    >
      <motion.aside
        initial={{ opacity: 0, scale: 0.94, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[86vh] rounded-2xl border border-[#2B394D] bg-[#10161F] text-[#F1F5F9] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Clean Concept Header */}
        <div className="px-6 py-4 border-b border-[#243040] bg-[#141B24] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span style={{ color: cluster.textHex }}>{cluster.label}</span>
              <span aria-hidden="true">·</span>
              <span>{originMeta.badge}</span>
              <span aria-hidden="true">·</span>
              <span className="truncate max-w-[200px]">{node.sourceCitation}</span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-white">{node.label}</h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <span style={{ color: mastery.ringColor }}>{mastery.glyph}</span>
              <span className="hidden sm:inline">{mastery.label}</span>
            </span>
            <button
              type="button"
              onClick={handleStartLiveConceptChat}
              className="px-3 py-1.5 rounded-lg bg-amber-500 text-[#0B1016] text-xs font-bold hover:bg-amber-400 transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <Mic className="w-3.5 h-3.5" />
              <span>Talk Live</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1E293B]"
              aria-label="Close concept card"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Concise Body */}
        <div className="p-6 space-y-6 overflow-y-auto">
          {/* Concept Definition & Core Intuition */}
          <div className="space-y-3">
            <p className="text-[15px] text-slate-100 leading-relaxed">{node.summaryDefinition}</p>
            <p className="text-xs text-slate-300 rounded-lg border border-[#243040] bg-[#0B1016] px-3.5 py-2.5 leading-relaxed">
              <span className="font-semibold text-amber-400">Intuition: </span>
              {node.intuitionNote}
            </p>
          </div>

          {/* Clickable Connected Concepts */}
          {connectedEdges.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-[#202B3A]">
              <p className="text-xs font-medium text-slate-400">Connected concepts</p>
              <div className="flex flex-wrap gap-2">
                {connectedEdges.map((edge) => {
                  const isOutgoing = edge.sourceId === node.id;
                  const neighborId = isOutgoing ? edge.targetId : edge.sourceId;
                  const neighbor = nodeMap.get(neighborId);
                  if (!neighbor) return null;
                  return (
                    <button
                      key={edge.id}
                      type="button"
                      title={edge.explanation}
                      onClick={() => onSelectNode(neighbor.id)}
                      className="px-3 py-1.5 rounded-lg border border-[#263242] bg-[#141B24] hover:border-amber-500/60 transition-colors text-xs flex items-center gap-1.5"
                    >
                      <span className="font-mono text-[11px] text-amber-400">
                        {isOutgoing
                          ? `→ ${RELATIONSHIP_LABELS[edge.relationship]}`
                          : `← ${RELATIONSHIP_LABELS[edge.relationship]} by`}
                      </span>
                      <span className="font-medium text-white">{neighbor.label}</span>
                      <ArrowRight className="w-3 h-3 text-slate-500" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 5 Questions with Toggleable 1-Sentence Source Hints */}
          <div className="space-y-2.5 pt-2 border-t border-[#202B3A]">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-white">
                Check your understanding
              </h3>
              <span className="text-[11px] text-slate-400">Click any question to speak aloud</span>
            </div>

            <div className="space-y-2">
              {node.questions.slice(0, 5).map((qItem, idx) => {
                const isSelected = selectedQuestionIdx === idx;
                const isHintOpen = Boolean(expandedHints[idx]);
                const promptText = getQuestionPrompt(qItem);
                const hintText = getQuestionHint(qItem, node.intuitionNote);
                const questionRecord = completedByQuestion[promptText];
                const questionEval = questionRecord?.evaluation;

                return (
                  <div
                    key={`${node.id}-q-${idx}`}
                    className={`rounded-xl border transition-colors ${
                      isSelected
                        ? 'border-amber-500 bg-amber-500/12'
                        : 'border-[#243040] bg-[#141B24] hover:border-amber-500/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                      <button
                        type="button"
                        onClick={() => handleQuestionClick(idx)}
                        className="flex-1 text-left text-xs leading-snug flex items-start gap-2.5 text-slate-100"
                      >
                        <span
                          className={`font-mono text-[11px] tabular-nums shrink-0 mt-0.5 ${
                            isSelected ? 'text-amber-400 font-semibold' : 'text-slate-500'
                          }`}
                        >
                          0{idx + 1}
                        </span>
                        <span className={isSelected ? 'font-medium text-white' : ''}>{promptText}</span>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {questionEval && (
                          <span
                            className="text-[11px] font-mono tabular-nums font-semibold mr-1"
                            style={{ color: MASTERY_META[questionEval.masteryTier].ringColor }}
                          >
                            {questionEval.masteryScore.toFixed(1)}/2
                          </span>
                        )}
                        {hintText && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleHint(idx);
                            }}
                            aria-expanded={isHintOpen}
                            className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors flex items-center gap-1 whitespace-nowrap ${
                              isHintOpen
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'text-slate-400 hover:text-amber-300 hover:bg-[#1E293B]'
                            }`}
                          >
                            <Lightbulb className="w-3 h-3" />
                            <span>{isHintOpen ? 'Hide' : 'Hint'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleQuestionClick(idx)}
                          aria-label={questionRecord ? `View answer for question ${idx + 1}` : `Ask question ${idx + 1} aloud`}
                          className="p-1 rounded-md hover:bg-[#1E293B]"
                        >
                          {questionRecord ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Volume2
                              className={`w-3.5 h-3.5 ${isSelected ? 'text-amber-400' : 'text-slate-400'}`}
                            />
                          )}
                        </button>
                      </div>
                    </div>

                    {isHintOpen && hintText && (
                      <div className="px-3.5 pb-2.5 pt-1 border-t border-[#202B3A] text-xs text-slate-300 leading-relaxed">
                        <span className="font-medium text-amber-400">Source note: </span>
                        {hintText}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Instant Live Voice & Calibrated Check */}
          {activeQuestion && (() => {
            const hasTangible = isTangibleAnswer(answerDraft) || Boolean(sketchImage);
            const activeRecord = completedByQuestion[activeQuestion];
            const displayedEval =
              activeRecord?.evaluation ||
              (latestEval?.questionAsked === activeQuestion ? latestEval : undefined);

            return (
              <div
                ref={evaluatorBoxRef}
                className="rounded-xl border border-amber-500/35 bg-[#141B24] p-4 space-y-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    {voiceStatus === 'connecting' ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                        <span className="text-amber-200 font-medium">Connecting live voice evaluator...</span>
                      </>
                    ) : voiceStatus === 'connected' ? (
                      <>
                        <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                        <span className="text-white font-medium">
                          {micActive && !micMuted
                            ? 'Listening for your answer — 1 attempt per question'
                            : micError
                              ? 'Voice ready — enable mic or type below'
                              : 'Live voice connected'}
                        </span>
                      </>
                    ) : voiceStatus === 'completed' ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span className="text-emerald-200 font-medium">
                          Answer captured — voice turn ended
                        </span>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void launchVoiceEvaluatorForQuestion(activeQuestion)}
                        className="text-amber-400 hover:underline font-medium flex items-center gap-1.5"
                      >
                        <Mic className="w-3.5 h-3.5" />
                        <span>Reconnect Live Voice</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {voiceStatus === 'connected' && (
                      <div className="flex items-center gap-0.5 h-4" aria-hidden="true">
                        {waveformBars.map((level, i) => (
                          <span
                            key={i}
                            className="w-0.5 rounded-full bg-amber-400/80 transition-transform duration-75"
                            style={{ height: '14px', transform: `scaleY(${level})` }}
                          />
                        ))}
                      </div>
                    )}
                    {voiceStatus === 'connected' && micActive && (
                      <button
                        type="button"
                        onClick={() => setMicMuted((m) => !m)}
                        className="p-1.5 rounded-lg border border-[#263242] bg-[#0B1016] text-white"
                        title={micMuted ? 'Unmute mic' : 'Mute mic'}
                      >
                        {micMuted ? <MicOff className="w-3.5 h-3.5 text-rose-400" /> : <Mic className="w-3.5 h-3.5 text-emerald-400" />}
                      </button>
                    )}
                    {voiceStatus === 'connected' && (
                      <button
                        type="button"
                        onClick={() => disconnectVoiceEvaluator(false)}
                        className="p-1.5 rounded-lg border border-rose-500/40 bg-rose-950/40 text-rose-200 hover:bg-rose-950/70"
                        title="End voice session"
                      >
                        <PhoneOff className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline Mic Permission Retry Banner if Blocked */}
                {micError && voiceStatus !== 'completed' && (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-950/40 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100">
                    <span className="leading-snug flex-1 min-w-[200px]">{micError}</span>
                    <button
                      type="button"
                      onClick={() => void acquireMicrophoneStream()}
                      className="px-3 py-1.5 rounded-lg bg-amber-500 text-[#0B1016] font-semibold hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
                    >
                      <Mic className="w-3.5 h-3.5" />
                      <span>Enable Microphone</span>
                    </button>
                  </div>
                )}

                {voiceError && (
                  <div className="text-xs text-rose-200 bg-rose-950/50 border border-rose-500/40 rounded-lg px-3 py-2">
                    {voiceError}
                  </div>
                )}

                {transcripts.length > 0 && (
                  <div className="max-h-32 overflow-y-auto rounded-lg border border-[#243040] bg-[#0B1016] p-3 space-y-2 text-xs">
                    {transcripts.map((entry) => (
                      <div
                        key={entry.id}
                        className={
                          entry.speaker === 'tutor'
                            ? 'text-slate-100 leading-relaxed'
                            : entry.speaker === 'you'
                              ? 'text-sky-200 leading-relaxed'
                              : 'text-slate-500 italic'
                        }
                      >
                        {entry.speaker !== 'system' && (
                          <span className="font-mono text-[10px] font-semibold uppercase text-amber-400 mr-1.5">
                            {entry.speaker === 'you' ? 'You' : 'Tutor'}
                          </span>
                        )}
                        <span>{entry.text}</span>
                      </div>
                    ))}
                    <div ref={transcriptEndRef} />
                  </div>
                )}

                {voiceStatus === 'connected' && (
                  <form
                    className="flex items-center gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSendTextReply();
                    }}
                  >
                    <input
                      type="text"
                      value={textReply}
                      onChange={(e) => setTextReply(e.target.value)}
                      placeholder="Or type your answer once here (4+ words)..."
                      className="flex-1 px-3 py-2 rounded-lg border border-[#263242] bg-[#0B1016] text-xs text-white placeholder:text-slate-500"
                    />
                    <button
                      type="submit"
                      disabled={!textReply.trim()}
                      className="p-2 rounded-lg bg-amber-500 text-[#0B1016] hover:bg-amber-400 disabled:opacity-40"
                      aria-label="Send answer"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                )}

                {/* Evaluation Gate + Attractive Mastery Score Card */}
                <div className="pt-3 border-t border-[#243040] space-y-3">
                  {!activeRecord && (
                    <>
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-slate-300 font-medium">
                          {hasTangible
                            ? 'Tangible answer ready — score understanding'
                            : 'Speak or enter your answer (4+ words) to unlock evaluation'}
                        </span>
                        <label className="cursor-pointer text-sky-400 hover:underline flex items-center gap-1">
                          <ImageIcon className="w-3 h-3" />
                          <span>{sketchImage ? sketchImage.name : 'Attach sketch'}</span>
                          <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={handleSketchPick} />
                        </label>
                      </div>

                      <textarea
                        rows={2}
                        value={answerDraft}
                        onChange={(e) => {
                          setAnswerDraft(e.target.value);
                          answerDraftRef.current = e.target.value;
                        }}
                        placeholder="Your spoken answer streams here automatically, or type your explanation..."
                        className="w-full px-3 py-2 rounded-lg border border-[#263242] bg-[#0B1016] text-xs text-white placeholder:text-slate-500"
                      />
                    </>
                  )}

                  {gradeError && (
                    <p className="text-xs text-rose-200 bg-rose-950/50 border border-rose-500/40 rounded-lg px-3 py-1.5">
                      {gradeError}
                    </p>
                  )}

                  {(hasTangible || activeRecord) && !displayedEval && (
                    <button
                      type="button"
                      disabled={isGrading || (!hasTangible && !activeRecord?.answer)}
                      onClick={handleGradeResponse}
                      className="w-full py-2.5 px-3 rounded-lg bg-emerald-500 text-[#0B1016] text-xs font-bold hover:bg-emerald-400 transition-colors disabled:opacity-40 flex items-center justify-center gap-2"
                    >
                      {isGrading ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Evaluating your answer...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{voiceStatus === 'connected' ? 'Finish Voice & Evaluate Answer' : 'Evaluate Answer'}</span>
                        </>
                      )}
                    </button>
                  )}

                  {isGrading && activeRecord && (
                    <div className="rounded-xl border border-[#243040] bg-[#0B1016] p-4 flex items-center gap-3 text-xs text-slate-200">
                      <Loader2 className="w-4 h-4 animate-spin text-emerald-400 shrink-0" />
                      <span>Scoring your explanation against the source material...</span>
                    </div>
                  )}

                  {displayedEval && (() => {
                    const tierMeta = MASTERY_META[displayedEval.masteryTier];
                    const scoreRatio = Math.max(0, Math.min(1, displayedEval.masteryScore / 2));
                    const radius = 26;
                    const circumference = 2 * Math.PI * radius;
                    const strokeOffset = circumference * (1 - scoreRatio);
                    const pct = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 100);

                    return (
                      <div className="rounded-xl border border-[#2A384D] bg-[#0B1016] p-4 space-y-4">
                        {/* Hero Radial Gauge + Tier Readout */}
                        <div className="flex items-start gap-4">
                          <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
                            <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64" aria-hidden="true">
                              <circle
                                cx="32"
                                cy="32"
                                r={radius}
                                fill="none"
                                stroke="#1E293B"
                                strokeWidth="5"
                              />
                              <circle
                                cx="32"
                                cy="32"
                                r={radius}
                                fill="none"
                                stroke={tierMeta.ringColor}
                                strokeWidth="5"
                                strokeLinecap="round"
                                strokeDasharray={circumference}
                                strokeDashoffset={strokeOffset}
                                className="transition-all duration-500 ease-out"
                              />
                            </svg>
                            <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
                              <span className="font-mono tabular-nums text-sm font-bold text-white">
                                {displayedEval.masteryScore.toFixed(2)}
                              </span>
                              <span className="font-mono tabular-nums text-[9px] text-slate-500 mt-0.5">
                                / 2.00
                              </span>
                            </div>
                          </div>

                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-white">
                                <span style={{ color: tierMeta.ringColor }}>{tierMeta.glyph}</span>
                                <span>{tierMeta.label}</span>
                              </span>
                              <span className="font-mono tabular-nums text-[11px] text-slate-400">
                                {displayedEval.isOnTopic ? 'On-topic' : 'Off-topic'} · {pct(displayedEval.masteryConfidence)}% confidence
                              </span>
                            </div>
                            <p className="text-xs text-slate-200 leading-relaxed">
                              {displayedEval.nextStepAdvice}
                            </p>
                          </div>
                        </div>

                        {/* Calibrated Mastery Tier Distribution */}
                        <div className="grid grid-cols-3 gap-3 pt-3 border-t border-[#1D2736]">
                          {(
                            [
                              { label: 'Proficient', value: displayedEval.tierProbabilities.proficient, color: '#34D399' },
                              { label: 'Developing', value: displayedEval.tierProbabilities.developing, color: '#FBBF24' },
                              { label: 'Needs Review', value: displayedEval.tierProbabilities.needs_review, color: '#FB7185' },
                            ] as const
                          ).map((item) => (
                            <div key={item.label} className="space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="text-slate-400">{item.label}</span>
                                <span className="font-mono tabular-nums text-slate-200">{pct(item.value)}%</span>
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-[#1B2432] overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-all duration-500"
                                  style={{ width: `${pct(item.value)}%`, backgroundColor: item.color }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Diagnostic Tag & Captured Response */}
                        <div className="pt-2.5 border-t border-[#1D2736] space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2 text-slate-400">
                            <span>Diagnostic signal</span>
                            <span className="font-medium text-slate-200">
                              {MISCONCEPTION_LABELS[displayedEval.misconceptionCategory]}
                            </span>
                          </div>
                          {displayedEval.studentAnswer && (
                            <p className="text-[11px] text-slate-400 leading-relaxed line-clamp-2">
                              <span className="text-slate-300 font-medium">Your answer: </span>
                              {displayedEval.studentAnswer}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            );
          })()}
        </div>
      </motion.aside>
    </motion.div>
  );
}
