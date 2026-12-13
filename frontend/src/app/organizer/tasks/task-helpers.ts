import type { EditionStageKind, TaskType } from "@/lib/koala-types";

export const STAGE_OPTIONS: ReadonlyArray<{
  kind: EditionStageKind;
  label: string;
}> = [
  { kind: "STAGE_I_SERIES_1", label: "Etap I – seria 1" },
  { kind: "STAGE_I_SERIES_2", label: "Etap I – seria 2" },
  { kind: "STAGE_II", label: "Etap II" },
  { kind: "STAGE_III", label: "Etap III (finał)" },
];

export const TASK_TYPE_OPTIONS: ReadonlyArray<{
  value: TaskType;
  label: string;
}> = [
  { value: "OPEN", label: "Zadanie otwarte" },
  { value: "SHORT_ANSWER", label: "Krótka odpowiedź" },
];

export function stageKindLabel(kind: EditionStageKind): string {
  return STAGE_OPTIONS.find((item) => item.kind === kind)?.label ?? kind;
}

export function taskTypeLabel(type: TaskType): string {
  return TASK_TYPE_OPTIONS.find((item) => item.value === type)?.label ?? type;
}
