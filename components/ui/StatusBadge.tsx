import type { PipelineStage } from "@/types/domain";
import { Badge, type BadgeTone } from "@/components/ui/Badge";

export const PIPELINE_STAGES: PipelineStage[] = [
  "QUOTE",
  "ORDER",
  "ARTWORK",
  "PROOF",
  "PRODUCTION",
  "COMPLETED",
];

export const STAGE_LABEL: Record<PipelineStage, string> = {
  QUOTE: "Quote",
  ORDER: "Order received",
  ARTWORK: "Artwork",
  PROOF: "Proofing",
  PRODUCTION: "In production",
  COMPLETED: "Completed",
};

const STAGE_TONE: Record<PipelineStage, BadgeTone> = {
  QUOTE: "neutral",
  ORDER: "info",
  ARTWORK: "accent",
  PROOF: "warning",
  PRODUCTION: "accent",
  COMPLETED: "success",
};

export function StageBadge({ stage }: { stage: PipelineStage }) {
  return (
    <Badge tone={STAGE_TONE[stage]} dot>
      {STAGE_LABEL[stage]}
    </Badge>
  );
}

export type ProofStatus = "pending_review" | "changes_requested" | "approved";

export const PROOF_STATUS_LABEL: Record<ProofStatus, string> = {
  pending_review: "Awaiting review",
  changes_requested: "Changes requested",
  approved: "Approved",
};

const PROOF_TONE: Record<ProofStatus, BadgeTone> = {
  pending_review: "info",
  changes_requested: "warning",
  approved: "success",
};

export function ProofStatusBadge({ status }: { status: ProofStatus }) {
  return (
    <Badge tone={PROOF_TONE[status]} dot>
      {PROOF_STATUS_LABEL[status]}
    </Badge>
  );
}
