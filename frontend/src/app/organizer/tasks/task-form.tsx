"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ApiError, apiJson } from "@/lib/koala-client";
import type {
  CreateTaskPayload,
  Edition,
  EditionStageKind,
  TaskCategoryOption,
  TaskItem,
  TaskType,
  UpdateTaskPayload,
} from "@/lib/koala-types";
import { organizerStatusLabel } from "../organizer-shell";
import styles from "../organizer.module.css";
import { STAGE_OPTIONS, TASK_TYPE_OPTIONS } from "./task-helpers";

type TaskFormProps = {
  mode: "create" | "edit";
  editions: Edition[];
  categories: TaskCategoryOption[];
  initialEditionId?: string;
  task?: TaskItem;
};

export function TaskForm({
  mode,
  editions,
  categories,
  initialEditionId,
  task,
}: TaskFormProps) {
  const router = useRouter();

  const editableEditions = editions.filter((ed) => ed.status !== "FINISHED");
  const defaultEditionId =
    task?.edition.id ??
    (initialEditionId &&
    editableEditions.some((ed) => ed.id === initialEditionId)
      ? initialEditionId
      : (editableEditions.find((ed) => ed.status === "ACTIVE")?.id ??
        editableEditions[0]?.id ??
        ""));

  const [title, setTitle] = useState(task?.title ?? "");
  const [content, setContent] = useState(task?.content ?? "");
  const [type, setType] = useState<TaskType>(task?.type ?? "OPEN");
  const [maxPoints, setMaxPoints] = useState(
    task ? String(task.maxPoints) : "10",
  );
  const [answerKey, setAnswerKey] = useState(task?.answerKey ?? "");
  const [editionId, setEditionId] = useState(defaultEditionId);
  const [stageKind, setStageKind] = useState<EditionStageKind>(
    task?.stage.kind ?? "STAGE_I_SERIES_1",
  );
  const [categoryId, setCategoryId] = useState(
    task?.category.id ?? categories[0]?.id ?? "",
  );

  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const isArchived = task?.edition.status === "FINISHED";
  const editionOptions = isArchived ? editions : editableEditions;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");

    const trimmedTitle = title.trim();
    const trimmedContent = content.trim();
    const parsedPoints = Number(maxPoints);
    const trimmedKey = answerKey.trim();

    if (!trimmedTitle) {
      setError("Podaj tytuł zadania.");
      return;
    }
    if (!trimmedContent) {
      setError("Podaj treść polecenia.");
      return;
    }
    if (
      !Number.isInteger(parsedPoints) ||
      parsedPoints < 1 ||
      parsedPoints > 1000
    ) {
      setError(
        "Maksymalna liczba punktów musi być liczbą całkowitą z zakresu 1–1000.",
      );
      return;
    }
    if (type === "SHORT_ANSWER" && !trimmedKey) {
      setError("Zadanie z krótką odpowiedzią wymaga podania klucza odpowiedzi.");
      return;
    }
    if (!editionId) {
      setError("Wybierz edycję konkursu.");
      return;
    }
    if (!categoryId) {
      setError("Wybierz kategorię wiekową.");
      return;
    }

    setSubmitting(true);
    try {
      const payload: CreateTaskPayload | UpdateTaskPayload = {
        title: trimmedTitle,
        content: trimmedContent,
        type,
        maxPoints: parsedPoints,
        answerKey: trimmedKey.length > 0 ? trimmedKey : null,
        editionId,
        stageKind,
        categoryId,
      };

      if (mode === "create") {
        const created = await apiJson<TaskItem>("/api/tasks", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        router.push(`/organizer/tasks/${created.id}`);
      } else if (task) {
        await apiJson<TaskItem>(`/api/tasks/${task.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        router.push(`/organizer/tasks/${task.id}`);
      }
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
      setError(
        err instanceof Error ? err.message : "Nie udało się zapisać zadania.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={(e) => void handleSubmit(e)}>
      {isArchived && (
        <div role="alert" className={styles.errorBox}>
          To zadanie należy do zakończonej edycji (archiwum) i nie może być
          edytowane.
        </div>
      )}

      {editableEditions.length === 0 && !isArchived && (
        <div role="alert" className={styles.errorBox}>
          Brak edycji roboczej lub aktywnej. Utwórz najpierw nową edycję, aby
          dodać zadania.
        </div>
      )}

      {error && (
        <div role="alert" className={styles.errorBox}>
          {error}
        </div>
      )}

      <div className={styles.formGrid}>
        <label className={styles.field}>
          <span>Edycja konkursu</span>
          <select
            className={styles.input}
            value={editionId}
            onChange={(e) => setEditionId(e.target.value)}
            disabled={isArchived || editableEditions.length === 0}
            required
          >
            {editionOptions.map((ed) => (
              <option key={ed.id} value={ed.id}>
                {ed.name} ({organizerStatusLabel(ed.status)})
              </option>
            ))}
          </select>
        </label>

        <label className={styles.field}>
          <span>Etap konkursu</span>
          <select
            className={styles.input}
            value={stageKind}
            onChange={(e) => setStageKind(e.target.value as EditionStageKind)}
            disabled={isArchived}
            required
          >
            {STAGE_OPTIONS.map((opt) => (
              <option key={opt.kind} value={opt.kind}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className={styles.field}>
          <span>Kategoria wiekowa</span>
          <select
            className={styles.input}
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            disabled={isArchived || categories.length === 0}
            required
          >
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </label>

        <label className={styles.field}>
          <span>Typ zadania</span>
          <select
            className={styles.input}
            value={type}
            onChange={(e) => setType(e.target.value as TaskType)}
            disabled={isArchived}
            required
          >
            {TASK_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className={styles.field}>
          <span>Maksymalna liczba punktów</span>
          <input
            type="number"
            min={1}
            max={1000}
            step={1}
            className={styles.input}
            value={maxPoints}
            onChange={(e) => setMaxPoints(e.target.value)}
            disabled={isArchived}
            required
          />
          <span className={styles.fieldHint}>
            Liczba całkowita (min. 1 pkt). Po opublikowaniu i przesłaniu
            odpowiedzi przez drużyny nie będzie można jej zmienić.
          </span>
        </label>
      </div>

      <label className={styles.field}>
        <span>Tytuł zadania</span>
        <input
          type="text"
          maxLength={200}
          className={styles.input}
          placeholder="np. Zadanie 1: Liczby pierwsze"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          disabled={isArchived}
          required
        />
      </label>

      <label className={styles.field}>
        <span>Treść polecenia</span>
        <textarea
          maxLength={20000}
          className={styles.textarea}
          placeholder="Wpisz pełną treść zadania..."
          value={content}
          onChange={(e) => setContent(e.target.value)}
          disabled={isArchived}
          required
        />
      </label>

      <label className={styles.field}>
        <span>
          {type === "SHORT_ANSWER"
            ? "Klucz odpowiedzi (wymagany)"
            : "Klucz / wytyczne oceniania dla jury (opcjonalnie)"}
        </span>
        <input
          type="text"
          maxLength={1000}
          className={styles.input}
          placeholder={
            type === "SHORT_ANSWER"
              ? "np. 42"
              : "np. Kryteria przyznawania punktów przez jury..."
          }
          value={answerKey}
          onChange={(e) => setAnswerKey(e.target.value)}
          disabled={isArchived}
          required={type === "SHORT_ANSWER"}
        />
        <span className={styles.fieldHint}>
          Klucz odpowiedzi nigdy nie jest widoczny dla uczniów ani nauczycieli.
        </span>
      </label>

      <div className={styles.formActions}>
        <Link
          href={task ? `/organizer/tasks/${task.id}` : "/organizer/tasks"}
          className={styles.secondaryButton}
        >
          Anuluj
        </Link>
        {!isArchived && (
          <button
            type="submit"
            className={styles.primaryButton}
            disabled={submitting || editableEditions.length === 0}
          >
            {submitting
              ? "Zapisywanie..."
              : mode === "create"
                ? "Utwórz zadanie"
                : "Zapisz zmiany"}
          </button>
        )}
      </div>
    </form>
  );
}
