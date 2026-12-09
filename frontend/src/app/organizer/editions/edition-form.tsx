"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ApiError, apiJson } from "@/lib/koala-client";
import type {
  CreateEditionPayload,
  Edition,
  EditionStageKind,
  EditionStagePayload,
} from "@/lib/koala-types";
import styles from "../organizer.module.css";

const STAGE_DEFS: ReadonlyArray<{ kind: EditionStageKind; label: string }> = [
  { kind: "STAGE_I_SERIES_1", label: "Etap I – seria 1" },
  { kind: "STAGE_I_SERIES_2", label: "Etap I – seria 2" },
  { kind: "STAGE_II", label: "Etap II" },
  { kind: "STAGE_III", label: "Etap III (finał)" },
];

type StageDraft = {
  kind: EditionStageKind;
  label: string;
  startsAt: string;
  endsAt: string;
};

function toDateTimeLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toIsoString(localValue: string): string {
  return new Date(localValue).toISOString();
}

function buildInitialStages(edition?: Edition): StageDraft[] {
  return STAGE_DEFS.map((def) => {
    const existing = edition?.stages.find((s) => s.kind === def.kind);
    return {
      kind: def.kind,
      label: def.label,
      startsAt: toDateTimeLocal(existing?.startsAt),
      endsAt: toDateTimeLocal(existing?.endsAt),
    };
  });
}

function validateForm(
  name: string,
  regStart: string,
  regEnd: string,
  endsAt: string,
  stages: StageDraft[],
): string[] {
  const errors: string[] = [];
  const trimmedName = name.trim();
  if (!trimmedName) {
    errors.push("Nazwa edycji jest wymagana.");
  } else if (trimmedName.length > 100) {
    errors.push("Nazwa edycji może mieć najwyżej 100 znaków.");
  }

  if (!regStart || !regEnd || !endsAt) {
    errors.push(
      "Podaj datę rozpoczęcia zapisów, datę zakończenia zapisów oraz datę zakończenia konkursu.",
    );
    return errors;
  }

  const dRegStart = new Date(regStart);
  const dRegEnd = new Date(regEnd);
  const dEndsAt = new Date(endsAt);

  if (
    Number.isNaN(dRegStart.getTime()) ||
    Number.isNaN(dRegEnd.getTime()) ||
    Number.isNaN(dEndsAt.getTime())
  ) {
    errors.push("Podaj poprawne daty.");
    return errors;
  }

  if (dRegStart >= dRegEnd) {
    errors.push("Zapisy muszą kończyć się później, niż się zaczynają.");
  }
  if (dRegEnd > dEndsAt) {
    errors.push(
      "Zapisy muszą zakończyć się najpóźniej w dniu zakończenia konkursu.",
    );
  }

  let previous: { label: string; last: Date } | undefined;
  for (const stage of stages) {
    const start = stage.startsAt ? new Date(stage.startsAt) : null;
    const end = stage.endsAt ? new Date(stage.endsAt) : null;

    if (start && end && start >= end) {
      errors.push(`${stage.label}: koniec musi być później niż początek.`);
    }

    const known = [start, end].filter((d): d is Date => d !== null);
    if (known.length === 0) continue;

    const first = known[0];
    const last = known[known.length - 1];

    if (first < dRegStart) {
      errors.push(
        `${stage.label}: nie może zaczynać się przed otwarciem zapisów.`,
      );
    }
    if (last > dEndsAt) {
      errors.push(
        `${stage.label}: musi zakończyć się przed końcem konkursu.`,
      );
    }
    if (previous && first < previous.last) {
      errors.push(
        `${stage.label}: musi zaczynać się po etapie „${previous.label}”.`,
      );
    }
    previous = { label: stage.label, last };
  }

  return errors;
}

export function EditionForm({
  mode,
  edition,
}: {
  mode: "create" | "edit";
  edition?: Edition;
}) {
  const router = useRouter();

  const [name, setName] = useState(edition?.name ?? "");
  const [registrationStartsAt, setRegistrationStartsAt] = useState(
    toDateTimeLocal(edition?.registrationStartsAt),
  );
  const [registrationEndsAt, setRegistrationEndsAt] = useState(
    toDateTimeLocal(edition?.registrationEndsAt),
  );
  const [endsAt, setEndsAt] = useState(toDateTimeLocal(edition?.endsAt));
  const [stages, setStages] = useState<StageDraft[]>(() =>
    buildInitialStages(edition),
  );

  const [errors, setErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    return () => {
      if (mode === "create") {
        setName("");
        setRegistrationStartsAt("");
        setRegistrationEndsAt("");
        setEndsAt("");
        setStages(buildInitialStages());
        setErrors([]);
        setSubmitting(false);
      }
    };
  }, [mode]);

  function updateStage(
    kind: EditionStageKind,
    field: "startsAt" | "endsAt",
    value: string,
  ) {
    setStages((prev) =>
      prev.map((s) => (s.kind === kind ? { ...s, [field]: value } : s)),
    );
  }

  function clearStage(kind: EditionStageKind) {
    setStages((prev) =>
      prev.map((s) =>
        s.kind === kind ? { ...s, startsAt: "", endsAt: "" } : s,
      ),
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const validationErrors = validateForm(
      name,
      registrationStartsAt,
      registrationEndsAt,
      endsAt,
      stages,
    );
    if (validationErrors.length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors([]);
    setSubmitting(true);

    const stagePayloads: EditionStagePayload[] = stages.map((s) => ({
      kind: s.kind,
      startsAt: s.startsAt ? toIsoString(s.startsAt) : null,
      endsAt: s.endsAt ? toIsoString(s.endsAt) : null,
    }));

    const payload: CreateEditionPayload = {
      name: name.trim(),
      registrationStartsAt: toIsoString(registrationStartsAt),
      registrationEndsAt: toIsoString(registrationEndsAt),
      endsAt: toIsoString(endsAt),
      stages: stagePayloads,
    };

    try {
      if (mode === "create") {
        await apiJson<Edition>("/api/editions", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setName("");
        setRegistrationStartsAt("");
        setRegistrationEndsAt("");
        setEndsAt("");
        setStages(buildInitialStages());
      } else if (edition) {
        await apiJson<Edition>(`/api/editions/${edition.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      }

      setSubmitting(false);
      router.push("/organizer/editions");
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace("/login");
        return;
      }
      if (
        err instanceof ApiError &&
        err.status === 403 &&
        err.code === "ACCOUNT_DEACTIVATED"
      ) {
        router.replace("/login?reason=deactivated");
        return;
      }
      setErrors([
        err instanceof Error
          ? err.message
          : "Nie udało się zapisać edycji konkursu.",
      ]);
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className={styles.form} noValidate>
      {errors.length > 0 && (
        <div role="alert" className={styles.errorBox}>
          {errors.map((msg) => (
            <p key={msg} style={{ margin: "4px 0" }}>
              {msg}
            </p>
          ))}
        </div>
      )}

      {mode === "create" && (
        <div className={styles.notice}>
          Nowa edycja powstaje jako <strong>szkic</strong>. Po zapisaniu możesz
          ją aktywować na liście edycji.
        </div>
      )}

      <label className={styles.field}>
        <span>Nazwa edycji</span>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="np. KOALA 2027"
          maxLength={100}
          required
          className={styles.input}
        />
        <span className={styles.fieldHint}>
          Unikalna nazwa edycji widoczna w panelu (maks. 100 znaków).
        </span>
      </label>

      <div className={styles.formGrid}>
        <label className={styles.field}>
          <span>Data rozpoczęcia zapisów</span>
          <input
            type="datetime-local"
            value={registrationStartsAt}
            onChange={(e) => setRegistrationStartsAt(e.target.value)}
            required
            className={styles.input}
          />
        </label>

        <label className={styles.field}>
          <span>Data zakończenia zapisów</span>
          <input
            type="datetime-local"
            value={registrationEndsAt}
            onChange={(e) => setRegistrationEndsAt(e.target.value)}
            required
            className={styles.input}
          />
        </label>

        <label className={styles.field}>
          <span>Data zakończenia konkursu</span>
          <input
            type="datetime-local"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
            required
            className={styles.input}
          />
        </label>
      </div>

      <div>
        <p className={styles.sectionLabel} style={{ marginBottom: 6 }}>
          Harmonogram etapów (opcjonalnie)
        </p>
        <p className={styles.muted} style={{ marginTop: 0, marginBottom: 14 }}>
          Możesz uzupełnić terminy teraz lub później — daty etapów muszą
          mieścić się między rozpoczęciem zapisów a końcem konkursu.
        </p>

        <div className={styles.editionsList}>
          {stages.map((stage) => (
            <div key={stage.kind} className={styles.stageFormCard}>
              <div className={styles.stageFormHeader}>
                <h3 className={styles.stageFormTitle}>{stage.label}</h3>
                {(stage.startsAt || stage.endsAt) && (
                  <button
                    type="button"
                    onClick={() => clearStage(stage.kind)}
                    className={styles.linkButton}
                  >
                    Wyczyść terminy
                  </button>
                )}
              </div>

              <div className={styles.formGrid}>
                <label className={styles.field}>
                  <span>Początek etapu</span>
                  <input
                    type="datetime-local"
                    value={stage.startsAt}
                    onChange={(e) =>
                      updateStage(stage.kind, "startsAt", e.target.value)
                    }
                    className={styles.input}
                  />
                </label>

                <label className={styles.field}>
                  <span>Koniec etapu</span>
                  <input
                    type="datetime-local"
                    value={stage.endsAt}
                    onChange={(e) =>
                      updateStage(stage.kind, "endsAt", e.target.value)
                    }
                    className={styles.input}
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className={styles.formActions}>
        <button
          type="submit"
          disabled={submitting}
          className={styles.primaryButton}
        >
          {submitting
            ? "Zapisywanie..."
            : mode === "create"
              ? "Utwórz szkic edycji"
              : "Zapisz zmiany"}
        </button>

        <Link href="/organizer/editions" className={styles.secondaryButton}>
          Anuluj
        </Link>
      </div>
    </form>
  );
}
