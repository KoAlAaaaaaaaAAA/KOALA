"use client";

import { useEffect, useState } from "react";
import { apiJson } from "@/lib/koala-client";
import type {
  AdminUserDetails,
  AdminUserListItem,
} from "@/lib/koala-types";
import { getUserRoles, type UserRole } from "@/lib/rbac";
import {
  accountStatusLabel,
  editionLabel,
  formatDateTime,
  formatFullName,
  formatSchool,
  roleLabel,
} from "./admin-helpers";
import styles from "./admin.module.css";

type ParticipantDrawerProps = {
  userId: string | null;
  currentAdminId?: string;
  onClose: () => void;
  onSelectUser: (userId: string) => void;
  onFilterTeacherTeams: (teacherId: string, teacherName: string) => void;
  onEditRoles?: (user: AdminUserListItem) => void;
  onUserUpdated: () => void;
};

export function ParticipantDrawer(props: ParticipantDrawerProps) {
  if (!props.userId) return null;

  return (
    <ParticipantDrawerContent
      key={props.userId}
      userId={props.userId}
      currentAdminId={props.currentAdminId}
      onClose={props.onClose}
      onSelectUser={props.onSelectUser}
      onFilterTeacherTeams={props.onFilterTeacherTeams}
      onEditRoles={props.onEditRoles}
      onUserUpdated={props.onUserUpdated}
    />
  );
}

type ContentProps = Omit<ParticipantDrawerProps, "userId"> & {
  userId: string;
};

function ParticipantDrawerContent({
  userId,
  currentAdminId,
  onClose,
  onSelectUser,
  onFilterTeacherTeams,
  onEditRoles,
  onUserUpdated,
}: ContentProps) {
  const [details, setDetails] = useState<AdminUserDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;

    apiJson<AdminUserDetails>(`/api/admin/users/${encodeURIComponent(userId)}`)
      .then((data) => {
        if (active) {
          setDetails(data);
        }
      })
      .catch((err: Error) => {
        if (active) {
          setError(err.message || "Nie udało się pobrać szczegółów konta.");
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const canManage =
    details !== null &&
    details.role !== "ADMIN" &&
    details.id !== currentAdminId;

  async function handleDeactivate(event: React.FormEvent) {
    event.preventDefault();
    if (!details) return;

    setSubmitting(true);
    setError("");
    setNotice("");

    try {
      const trimmedReason = reason.trim();
      const updated = await apiJson<AdminUserDetails>(
        `/api/admin/users/${encodeURIComponent(details.id)}/deactivate`,
        {
          method: "POST",
          body: JSON.stringify(
            trimmedReason ? { reason: trimmedReason } : {},
          ),
        },
      );
      setDetails(updated);
      setConfirmDeactivate(false);
      setReason("");
      setNotice("Konto zostało dezaktywowane.");
      onUserUpdated();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Nie udało się dezaktywować konta.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReactivate() {
    if (!details) return;

    setSubmitting(true);
    setError("");
    setNotice("");

    try {
      const updated = await apiJson<AdminUserDetails>(
        `/api/admin/users/${encodeURIComponent(details.id)}/reactivate`,
        {
          method: "POST",
          body: "{}",
        },
      );
      setDetails(updated);
      setNotice("Dostęp do konta został przywrócony.");
      onUserUpdated();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Nie udało się przywrócić konta.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const displayName = details
    ? formatFullName(
        details.firstName,
        details.lastName,
        details.email ?? details.login ?? "Uczestnik",
      )
    : "Szczegóły uczestnika";

  return (
    <div
      className={styles.drawerBackdrop}
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <aside
        className={styles.drawer}
        role="dialog"
        aria-modal="true"
        aria-labelledby="participant-drawer-title"
      >
        <div className={styles.drawerHeader}>
          <div>
            <p className={styles.drawerEyebrow}>Szczegóły uczestnika</p>
            <h2 id="participant-drawer-title" className={styles.drawerTitle}>
              {displayName}
            </h2>
          </div>

          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label="Zamknij panel szczegółów"
          >
            ✕
          </button>
        </div>

        <div className={styles.drawerBody}>
          {loading && (
            <p className={styles.muted}>Ładowanie szczegółów konta...</p>
          )}

          {error && (
            <div className={styles.error} role="alert">
              {error}
            </div>
          )}

          {notice && (
            <div className={styles.notice} role="status">
              {notice}
            </div>
          )}

          {details && !loading && (
            <>
              <div className={styles.badgeRow}>
                {getUserRoles(details).map((role) => (
                  <span key={role} className={styles.rolePill}>
                    {roleLabel(role)}
                  </span>
                ))}
                <span
                  className={`${styles.statusBadge} ${
                    details.status === "ACTIVE"
                      ? styles.statusActive
                      : details.status === "UNVERIFIED"
                        ? styles.statusUnverified
                        : styles.statusDeactivated
                  }`}
                >
                  {accountStatusLabel(details.status)}
                </span>
                {onEditRoles && details.role !== "STUDENT" && (
                  <button
                    type="button"
                    className={styles.smallButton}
                    onClick={() => {
                      const roles = getUserRoles(details);
                      onEditRoles({
                        id: details.id,
                        firstName: details.firstName,
                        lastName: details.lastName,
                        email: details.email,
                        login: details.login,
                        role: (roles[0] ?? details.role) as UserRole,
                        roles,
                        status: details.status,
                        createdAt: details.createdAt,
                      });
                    }}
                  >
                    Edytuj role
                  </button>
                )}
              </div>

              {details.status === "DEACTIVATED" && (
                <div className={styles.deactivatedBox}>
                  <strong>Konto dezaktywowane</strong>
                  <p>Data: {formatDateTime(details.deactivatedAt)}</p>
                  <p>
                    Powód:{" "}
                    {details.deactivationReason || "Nie podano powodu."}
                  </p>
                </div>
              )}

              <dl className={styles.detailsList}>
                {details.email && (
                  <div className={styles.detailsRow}>
                    <dt>E-mail</dt>
                    <dd>{details.email}</dd>
                  </div>
                )}

                {details.login && (
                  <div className={styles.detailsRow}>
                    <dt>Login</dt>
                    <dd>
                      <code>{details.login}</code>
                    </dd>
                  </div>
                )}

                {details.school && (
                  <div className={styles.detailsRow}>
                    <dt>Szkoła</dt>
                    <dd>
                      {formatSchool(details.school.name, details.school.city)}
                    </dd>
                  </div>
                )}

                <div className={styles.detailsRow}>
                  <dt>Data rejestracji</dt>
                  <dd>{formatDateTime(details.createdAt)}</dd>
                </div>

                {details.role !== "STUDENT" && (
                  <div className={styles.detailsRow}>
                    <dt>Weryfikacja e-mail</dt>
                    <dd>
                      {details.emailVerifiedAt
                        ? `Zweryfikowano (${formatDateTime(details.emailVerifiedAt)})`
                        : "Niezweryfikowany"}
                    </dd>
                  </div>
                )}

                {details.role === "STUDENT" && (
                  <div className={styles.detailsRow}>
                    <dt>Hasło</dt>
                    <dd>
                      {details.mustChangePassword
                        ? "Tymczasowe (wymagana zmiana przy logowaniu)"
                        : "Zmienione przez ucznia"}
                    </dd>
                  </div>
                )}
              </dl>

              {details.role === "TEACHER" && (
                <section className={styles.drawerSection}>
                  <div className={styles.drawerSectionHeader}>
                    <h3>Przypisane drużyny ({details.teams.length})</h3>
                    {details.teams.length > 0 && (
                      <button
                        type="button"
                        className={styles.linkButton}
                        onClick={() => {
                          onFilterTeacherTeams(details.id, displayName);
                          onClose();
                        }}
                      >
                        Pokaż w tabeli drużyn
                      </button>
                    )}
                  </div>

                  {details.teams.length === 0 ? (
                    <p className={styles.muted}>
                      Nauczyciel nie utworzył jeszcze żadnej drużyny.
                    </p>
                  ) : (
                    <ul className={styles.subList}>
                      {details.teams.map((team) => (
                        <li key={team.id} className={styles.subListItem}>
                          <div>
                            <strong>{team.name}</strong>
                            <div className={styles.mutedSmall}>
                              {team.categoryName} · {editionLabel(team.edition)}
                            </div>
                          </div>
                          <span className={styles.countPill}>
                            {team.studentsCount} cz.
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}

              {details.team && (
                <section className={styles.drawerSection}>
                  <h3>Drużyna ucznia</h3>
                  <div className={styles.subCard}>
                    <p className={styles.subCardTitle}>{details.team.name}</p>
                    <p className={styles.mutedSmall}>
                      Kategoria: {details.team.categoryName}
                    </p>
                    <p className={styles.mutedSmall}>
                      Edycja: {editionLabel(details.team.edition)}
                    </p>
                    <div className={styles.supervisorRow}>
                      <span className={styles.mutedSmall}>Opiekun:</span>
                      <button
                        type="button"
                        className={styles.linkButton}
                        onClick={() => onSelectUser(details.team!.teacher.id)}
                      >
                        {formatFullName(
                          details.team.teacher.firstName,
                          details.team.teacher.lastName,
                          details.team.teacher.email ?? "Nauczyciel",
                        )}
                      </button>
                    </div>
                  </div>
                </section>
              )}

              {canManage && (
                <section className={styles.drawerSection}>
                  <h3>Moderacja konta</h3>

                  {details.status !== "DEACTIVATED" ? (
                    !confirmDeactivate ? (
                      <div className={styles.moderationBox}>
                        <p className={styles.mutedSmall}>
                          Jeśli konto narusza regulamin konkursu, możesz je
                          ręcznie dezaktywować.
                        </p>
                        <button
                          type="button"
                          className={styles.dangerButton}
                          onClick={() => {
                            setConfirmDeactivate(true);
                            setError("");
                            setNotice("");
                          }}
                        >
                          Dezaktywuj konto
                        </button>
                      </div>
                    ) : (
                      <form
                        className={styles.deactivateForm}
                        onSubmit={handleDeactivate}
                      >
                        <label className={styles.fieldLabel}>
                          Powód dezaktywacji (opcjonalny)
                          <textarea
                            className={styles.textarea}
                            rows={3}
                            maxLength={500}
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                            placeholder="Np. naruszenie regulaminu konkursu"
                            disabled={submitting}
                          />
                        </label>
                        <p className={styles.mutedSmall}>
                          Logowanie, aktywne sesje i linki resetu hasła
                          przestaną działać natychmiast.
                        </p>
                        <div className={styles.formActions}>
                          <button
                            type="submit"
                            className={styles.dangerButton}
                            disabled={submitting}
                          >
                            {submitting
                              ? "Dezaktywowanie..."
                              : "Potwierdź dezaktywację"}
                          </button>
                          <button
                            type="button"
                            className={styles.secondaryButton}
                            disabled={submitting}
                            onClick={() => {
                              setConfirmDeactivate(false);
                              setReason("");
                            }}
                          >
                            Anuluj
                          </button>
                        </div>
                      </form>
                    )
                  ) : (
                    <div className={styles.moderationBox}>
                      <p className={styles.mutedSmall}>
                        Przywrócenie konta ponownie umożliwi logowanie
                        użytkownikowi.
                      </p>
                      <button
                        type="button"
                        className={styles.primaryButton}
                        disabled={submitting}
                        onClick={handleReactivate}
                      >
                        {submitting ? "Przywracanie..." : "Przywróć konto"}
                      </button>
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
