import {
  CLUSTER_META,
  MASTERY_META,
  MISCONCEPTION_LABELS,
  RELATIONSHIP_LABELS,
  SOURCE_ORIGIN_META,
  type StudyGraph,
} from '../shared/studyGraphSchema';

export function buildStudyGraphMarkdown(graph: StudyGraph): string {
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n.label]));
  const origin = SOURCE_ORIGIN_META[graph.sourceOrigin];
  const lines: string[] = [
    `# LociAI Study Graph: ${graph.title}`,
    '',
    `- **Source Provenance:** ${origin.badge} (${graph.sourceLabel})`,
    `- **Course / Context:** ${graph.courseTitle}`,
    `- **Generated:** ${new Date(graph.createdAt).toLocaleString()}`,
    `- **Document Summary:** ${graph.documentContextSummary}`,
    '',
    '---',
    '',
    '## Graph Relationships',
    '',
  ];

  graph.edges.forEach((edge) => {
    const src = nodeMap.get(edge.sourceId) || edge.sourceId;
    const tgt = nodeMap.get(edge.targetId) || edge.targetId;
    lines.push(`- **${src}** *${RELATIONSHIP_LABELS[edge.relationship]}* **${tgt}** — ${edge.explanation}`);
  });

  lines.push('', '---', '');

  graph.nodes.forEach((node, idx) => {
    const mastery = MASTERY_META[node.masteryStatus];
    const cluster = CLUSTER_META[node.cluster];
    lines.push(`## ${idx + 1}. ${node.label}`);
    lines.push('');
    lines.push(`- **Cluster:** ${cluster.label}`);
    lines.push(`- **Mastery Status:** ${mastery.glyph} ${mastery.label}`);
    lines.push(`- **Source Citation:** ${node.sourceCitation}`);
    lines.push('');
    lines.push(`**Definition:** ${node.summaryDefinition}`);
    lines.push('');
    lines.push(`**Intuition:** ${node.intuitionNote}`);
    lines.push('');

    if (node.latestEvaluation) {
      const ev = node.latestEvaluation;
      lines.push('### Latest Mastery Evaluation');
      lines.push(`- **Question:** ${ev.questionAsked}`);
      lines.push(`- **Mastery Score:** ${ev.masteryScore.toFixed(2)} / 2.00 (${Math.round(ev.masteryConfidence * 100)}% confidence)`);
      lines.push(`- **Diagnostic Category:** ${MISCONCEPTION_LABELS[ev.misconceptionCategory]}`);
      lines.push(`- **Feedback:** ${ev.nextStepAdvice}`);
      lines.push('');
    }

    lines.push('### 5 Targeted Questions');
    node.questions.forEach((q, qIdx) => {
      const prompt = typeof q === 'string' ? q : q.prompt;
      const hint = typeof q === 'string' ? '' : q.hint;
      lines.push(`${qIdx + 1}. ${prompt}`);
      if (hint) {
        lines.push(`   - *Hint:* ${hint}`);
      }
    });
    lines.push('');
  });

  return lines.join('\n');
}

export function downloadMarkdownFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
