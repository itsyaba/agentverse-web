import { assertReportCitations, type Report, type ResearchResult } from '@agentverse/contracts';

/**
 * Deterministic, explicitly labeled stand-in for ATLAS's model-based analysis.
 * It restates only what the research result contains and makes no market claims.
 */
export function buildFixtureReport(objective: string, research: ResearchResult): Report {
  const sources = research.sources.map((source) => ({ id: source.id, url: source.url, title: source.title }));
  const firstIds = research.sources.slice(0, 2).map((source) => source.id);
  const report: Report = {
    mode: 'fixture',
    executiveSummary: `Simulated analysis for: ${objective.slice(0, 300)}. This fixture report restates the ${research.mode} research summary without adding market data.`,
    competitors: [],
    opportunities: firstIds.length
      ? [{ text: 'Review the listed sources for opportunities (fixture placeholder, not an analysis).', sourceIds: firstIds }]
      : [],
    recommendations: [{
      text: 'Run this mission in live mode to get a model-written analysis grounded in real sources.',
      basis: 'suggestion',
      sourceIds: [],
    }],
    limitations: [
      'Fixture mode: no language model was used, and no claims about the market are made.',
      ...research.limitations.slice(0, 5),
    ],
    sources,
    narrationScript: `This is a simulated AgentVerse briefing. The research step returned ${research.sources.length} sources. Run the mission in live mode for a real analysis and narration.`,
  };
  return assertReportCitations(report);
}
