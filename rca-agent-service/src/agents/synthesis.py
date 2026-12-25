from __future__ import annotations

from typing import Any

from src.llm import LLMClient
from src.models import AgentFinding, Hypothesis, RCAReport, RootCause, VerifierResult


class HypothesisBuilder:
    def __init__(self, llm: LLMClient):
        self.llm = llm

    async def run(
        self,
        context: dict[str, Any],
        findings: list[AgentFinding],
    ) -> list[Hypothesis]:
        causes: list[str] = []
        evidence: list[str] = []
        for finding in findings:
            causes.extend(finding.suspectedCauses)
            evidence.extend(finding.findings)
        if not causes:
            return [
                Hypothesis(
                    title="No dominant root cause identified",
                    category="unknown",
                    supportingEvidence=evidence[:5],
                    confidence="low",
                )
            ]
        return [
            Hypothesis(
                title=f"Possible {causes[0].replace('_', ' ')}",
                category=causes[0],
                supportingEvidence=evidence[:5],
                confidence="medium",
            )
        ]


class Verifier:
    async def run(self, hypotheses: list[Hypothesis]) -> VerifierResult:
        strongest = hypotheses[0] if hypotheses else None
        if strongest is None or not strongest.supportingEvidence:
            return VerifierResult(
                verdict="inconclusive",
                notes=["No hypothesis had supporting evidence."],
            )
        if strongest.confidence == "low":
            return VerifierResult(
                verdict="needs_followup",
                requiredFollowUps=["Collect one more focused evidence source."],
            )
        return VerifierResult(verdict="approved")


SYNTHESIS_PROMPT = (
    "You are the lead SRE writing the final root cause analysis for a Kubernetes "
    "incident. Several specialist investigators examined the evidence; their "
    "findings are below. Identify the single most likely root cause. Prefer the "
    "most specific evidence: an application error line in the logs explains a "
    "crash better than the restart count it causes. Name concrete things "
    "(missing environment variables, bad image tags, failing probes, OOM kills) "
    "when the evidence shows them, and never invent facts it does not show. "
    "Return JSON with keys: title (one short sentence naming the cause), "
    "category (snake_case), confidence (low|medium|high), summary (2-3 "
    "sentences for an operator), explanation (markdown, citing the evidence), "
    "recommendations (list of concrete remediation steps), ruledOut (list of "
    "causes the evidence rules out)."
)


class ReportWriter:
    def __init__(self, llm: LLMClient | None = None):
        self.llm = llm

    async def synthesize(
        self,
        context: dict[str, Any],
        findings: list[AgentFinding],
    ) -> dict[str, Any] | None:
        if self.llm is None:
            return None
        try:
            return await self.llm.complete_json(
                SYNTHESIS_PROMPT,
                {
                    "incident": context.get("incident"),
                    "deployment": context.get("deployment"),
                    "app": context.get("app"),
                    "investigators": [
                        {
                            "agent": finding.agent,
                            "findings": finding.findings,
                            "signals": [
                                signal
                                for evidence in finding.evidence
                                for signal in evidence.signals
                            ],
                            "evidenceSummaries": [
                                evidence.summary for evidence in finding.evidence
                            ],
                        }
                        for finding in findings
                    ],
                },
            )
        except Exception:
            return None

    async def run(
        self,
        run_id: str,
        incident_id: str,
        context: dict[str, Any],
        findings: list[AgentFinding],
        hypotheses: list[Hypothesis],
        verifier: VerifierResult,
    ) -> RCAReport:
        best = hypotheses[0] if hypotheses else None
        approved = verifier.verdict == "approved" and best is not None
        status = "root_cause_identified" if approved else "inconclusive"
        root_cause = RootCause()
        summary = "RCA was inconclusive."
        if approved and best is not None:
            root_cause = RootCause(
                title=best.title,
                category=best.category,
                confidence=best.confidence,
                explanation="; ".join(best.supportingEvidence[:3]),
            )
            summary = f"{best.title}: {root_cause.explanation}"

        recommendations = build_recommendations(findings, status)
        ruled_out = [
            ruled_out
            for finding in findings
            for ruled_out in finding.ruledOut
        ]
        synthesis = await self.synthesize(context, findings)
        if synthesis and synthesis.get("title"):
            confidence = synthesis.get("confidence")
            if confidence not in ("low", "medium", "high"):
                confidence = "medium"
            root_cause = RootCause(
                title=str(synthesis["title"]),
                category=str(synthesis.get("category") or "unknown"),
                confidence=confidence,
                explanation=str(synthesis.get("explanation") or ""),
            )
            summary = str(synthesis.get("summary") or synthesis["title"])
            status = "root_cause_identified" if confidence != "low" else "inconclusive"
            recommendations = [str(item) for item in synthesis.get("recommendations") or []] or recommendations
            ruled_out = ruled_out + [str(item) for item in synthesis.get("ruledOut") or []]

        evidence_used = [
            evidence
            for finding in findings
            for evidence in finding.evidence
        ]
        return RCAReport(
            runId=run_id,
            incidentId=incident_id,
            status=status,
            summary=summary,
            rootCause=root_cause,
            evidenceUsed=evidence_used,
            hypotheses=hypotheses,
            ruledOutCauses=ruled_out,
            recommendations=recommendations,
            limitations=verifier.notes + verifier.unsupportedClaims,
            agentContributions=findings,
            toolCallSummary=[
                {
                    "agent": finding.agent,
                    "evidenceSources": [evidence.source for evidence in finding.evidence],
                }
                for finding in findings
            ],
        )


def build_recommendations(findings: list[AgentFinding], status: str) -> list[str]:
    recommendations = [
        follow_up
        for finding in findings
        for follow_up in finding.recommendedFollowUps
    ]
    if recommendations:
        return recommendations
    if status == "inconclusive":
        return ["Review additional telemetry and rerun RCA with a wider evidence window."]
    return ["Validate the suspected root cause in staging before applying remediation."]
