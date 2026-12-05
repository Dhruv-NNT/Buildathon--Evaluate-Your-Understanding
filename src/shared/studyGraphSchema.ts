import { z } from 'zod';

export const EDGE_RELATIONSHIPS = [
  'requires',
  'enables',
  'produces',
  'optimizes',
  'contrasts_with',
  'part_of',
] as const;

export type EdgeRelationship = (typeof EDGE_RELATIONSHIPS)[number];

export const RELATIONSHIP_LABELS: Record<EdgeRelationship, string> = {
  requires: 'requires',
  enables: 'enables',
  produces: 'produces',
  optimizes: 'optimizes',
  contrasts_with: 'contrasts with',
  part_of: 'part of',
};

export const CONCEPT_CLUSTERS = [
  'core_concept',
  'mechanism',
  'evidence',
  'context',
  'application',
] as const;

export type ConceptCluster = (typeof CONCEPT_CLUSTERS)[number];

export const CLUSTER_META: Record<
  ConceptCluster,
  { label: string; fillHex: string; strokeHex: string; textHex: string }
> = {
  core_concept: {
    label: 'Core Concept',
    fillHex: '#172536',
    strokeHex: '#38BDF8',
    textHex: '#BAE6FD',
  },
  mechanism: {
    label: 'Mechanism',
    fillHex: '#231D38',
    strokeHex: '#A78BFA',
    textHex: '#DDD6FE',
  },
  evidence: {
    label: 'Evidence',
    fillHex: '#122A25',
    strokeHex: '#10B981',
    textHex: '#A7F3D0',
  },
  context: {
    label: 'Context',
    fillHex: '#2C2014',
    strokeHex: '#F59E0B',
    textHex: '#FDE68A',
  },
  application: {
    label: 'Application',
    fillHex: '#2E1824',
    strokeHex: '#FB7185',
    textHex: '#FECDD3',
  },
};

export const SOURCE_ORIGINS = ['user_upload', 'mock_classroom', 'google_classroom'] as const;
export type SourceOrigin = (typeof SOURCE_ORIGINS)[number];

export const SOURCE_ORIGIN_META: Record<
  SourceOrigin,
  { badge: string; bannerClass: string; shortLabel: string }
> = {
  user_upload: {
    badge: 'Uploaded Material',
    bannerClass: 'bg-sky-950/70 text-sky-200 border-sky-500/40',
    shortLabel: 'Generated from your uploaded file',
  },
  mock_classroom: {
    badge: 'Sample Classroom',
    bannerClass: 'bg-amber-950/70 text-amber-200 border-amber-500/40',
    shortLabel: 'Sample Classroom material',
  },
  google_classroom: {
    badge: 'Google Classroom',
    bannerClass: 'bg-emerald-950/70 text-emerald-200 border-emerald-500/40',
    shortLabel: 'Synced from your Google Classroom account',
  },
};

export const MASTERY_STATUSES = [
  'unassessed',
  'needs_review',
  'developing',
  'proficient',
] as const;

export type MasteryStatus = (typeof MASTERY_STATUSES)[number];

export const MASTERY_META: Record<
  MasteryStatus,
  { label: string; glyph: string; badgeClass: string; ringColor: string }
> = {
  unassessed: {
    label: 'Unassessed',
    glyph: '○',
    badgeClass: 'bg-slate-800/80 text-slate-300 border-slate-600/60',
    ringColor: '#475569',
  },
  needs_review: {
    label: 'Needs Review',
    glyph: '▲',
    badgeClass: 'bg-rose-950/80 text-rose-200 border-rose-500/50',
    ringColor: '#F43F5E',
  },
  developing: {
    label: 'Developing',
    glyph: '◐',
    badgeClass: 'bg-sky-950/80 text-sky-200 border-sky-500/50',
    ringColor: '#38BDF8',
  },
  proficient: {
    label: 'Proficient',
    glyph: '●',
    badgeClass: 'bg-emerald-950/80 text-emerald-200 border-emerald-500/50',
    ringColor: '#10B981',
  },
};

export const MISCONCEPTION_CATEGORIES = [
  'sound_understanding',
  'missing_mechanism',
  'causal_reversal',
  'terminology_mixup',
  'incomplete_scope',
] as const;

export type MisconceptionCategory = (typeof MISCONCEPTION_CATEGORIES)[number];

export const MISCONCEPTION_LABELS: Record<MisconceptionCategory, string> = {
  sound_understanding: 'Sound Understanding',
  missing_mechanism: 'Missing Mechanism',
  causal_reversal: 'Causal Reversal',
  terminology_mixup: 'Terminology Mixup',
  incomplete_scope: 'Incomplete Scope',
};

export interface MasteryEvaluation {
  questionAsked: string;
  studentAnswer: string;
  evaluatedAt: string;
  isOnTopic: boolean;
  onTopicProbability: number;
  masteryTier: Exclude<MasteryStatus, 'unassessed'>;
  masteryScore: number;
  masteryConfidence: number;
  tierProbabilities: {
    needs_review: number;
    developing: number;
    proficient: number;
  };
  misconceptionCategory: MisconceptionCategory;
  misconceptionConfidence: number;
  misconceptionProbabilities: Record<string, number>;
  nextStepAdvice: string;
}

export interface ConceptQuestionItem {
  prompt: string;
  hint: string;
}

export type ConceptQuestion = ConceptQuestionItem | string;

export function getQuestionPrompt(q: ConceptQuestion): string {
  return typeof q === 'string' ? q : q.prompt;
}

export function getQuestionHint(q: ConceptQuestion, fallbackHint?: string): string {
  if (typeof q === 'string') return fallbackHint || '';
  return q.hint || fallbackHint || '';
}

export interface ConceptNode {
  id: string;
  label: string;
  cluster: ConceptCluster;
  summaryDefinition: string;
  intuitionNote: string;
  sourceCitation: string;
  questions: ConceptQuestion[]; // 5 targeted questions + optional 1-sentence hints
  x: number;
  y: number;
  masteryStatus: MasteryStatus;
  latestEvaluation?: MasteryEvaluation;
}

export interface ConceptEdge {
  id: string;
  sourceId: string;
  targetId: string;
  relationship: EdgeRelationship;
  explanation: string;
}

export interface StudyGraph {
  id: string;
  title: string;
  courseTitle: string;
  sourceOrigin: SourceOrigin;
  sourceLabel: string;
  documentContextSummary: string;
  createdAt: string;
  nodes: ConceptNode[];
  edges: ConceptEdge[];
}

export interface ClassroomAssignment {
  id: string;
  title: string;
  dueLabel: string;
  kind: 'assignment' | 'material';
  description: string;
  studyText: string;
  preloadedGraph?: StudyGraph;
}

export interface ClassroomCourse {
  id: string;
  name: string;
  section: string;
  teacherName: string;
  source: 'demo' | 'google';
  assignments: ClassroomAssignment[];
}

export const GeneratedQuestionSchema = z.union([
  z.object({
    prompt: z.string().min(6).max(360),
    hint: z.string().min(6).max(360).default(''),
  }),
  z.string().min(6).max(360),
]);

export const GeneratedNodeSchema = z.object({
  id: z.string().min(2).max(80),
  label: z.string().min(2).max(80),
  cluster: z.enum(CONCEPT_CLUSTERS).default('core_concept'),
  summaryDefinition: z.string().min(8).max(600),
  intuitionNote: z.string().min(6).max(400),
  sourceCitation: z.string().min(2).max(200),
  questions: z.array(GeneratedQuestionSchema).min(3).max(6),
});

export const GeneratedEdgeSchema = z.object({
  sourceId: z.string().min(2).max(80),
  targetId: z.string().min(2).max(80),
  relationship: z.enum(EDGE_RELATIONSHIPS),
  explanation: z.string().min(6).max(360),
});

export const GeneratedGraphPayloadSchema = z.object({
  title: z.string().min(2).max(160),
  documentContextSummary: z.string().min(12).max(1400),
  nodes: z.array(GeneratedNodeSchema).min(8).max(20),
  edges: z.array(GeneratedEdgeSchema).min(6).max(40),
});

export type GeneratedGraphPayload = z.infer<typeof GeneratedGraphPayloadSchema>;

/**
 * Seeds 10–20 circular nodes into concentric cluster-grouped rings before physics settling.
 */
export function layoutConceptNodes(
  rawNodes: Array<z.infer<typeof GeneratedNodeSchema>>,
): ConceptNode[] {
  const centerX = 520;
  const centerY = 340;
  const count = rawNodes.length;

  return rawNodes.map((node, idx) => {
    const ring = idx < Math.ceil(count / 2) ? 165 : 295;
    const angle = (idx / Math.max(1, count)) * Math.PI * 2 - Math.PI / 2;
    const normalizedQuestions: ConceptQuestionItem[] = node.questions.slice(0, 5).map((q) =>
      typeof q === 'string'
        ? { prompt: q, hint: node.intuitionNote }
        : { prompt: q.prompt, hint: q.hint || node.intuitionNote },
    );

    return {
      id: node.id,
      label: node.label,
      cluster: node.cluster,
      summaryDefinition: node.summaryDefinition,
      intuitionNote: node.intuitionNote,
      sourceCitation: node.sourceCitation,
      questions: normalizedQuestions,
      x: Math.round(centerX + Math.cos(angle) * ring),
      y: Math.round(centerY + Math.sin(angle) * ring * 0.82),
      masteryStatus: 'unassessed',
    };
  });
}
