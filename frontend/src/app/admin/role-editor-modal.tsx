"use client";

import { useEffect, useState } from "react";
import { ApiError, apiJson } from "@/lib/koala-client";
import type { AdminUserListItem } from "@/lib/koala-types";
import {
  getUserRoles,
  MANAGEABLE_ROLES,
  roleLabel,
  type UserRole,
} from "@/lib/rbac";
import { formatFullName } from "./admin-helpers";
import styles from "./admin.module.css";

type RoleEditorModalProps = {
  user: AdminUserListItem | null;
  currentAdminId?: string;
  onClose: () => void;
  onSaved: (updatedRoles: UserRole[]) => void;
};

export function RoleEditorModal(props: RoleEditorModalProps) {
  if (!props.user) return null;

  return (
    <RoleEditorModalContent
      key={props.user.id}
      user={props.user}
      currentAdminId={props.currentAdminId}
      onClose={props.onClose}
      onSaved={props.onSaved}
    />
  );
}

function RoleEditorModalContent({
  user,
  currentAdminId,
  onClose,
  onSaved,
}: Omit<RoleEditorModalProps, "user"> & { user: AdminUserListItem }) {
  const initialRoles = getUserRoles(user);
  const [selectedRoles, setSelectedRoles] = useState<UserRole[]>(initialRoles);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isSelf = Boolean(currentAdminId && user.id === currentAdminId);
  const isStudentAccount =
    initialRoles.length === 1 && initialRoles[0] === "STUDENT";

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  function toggleRole(role: UserRole) {
    setError("");
    if (isSelf && role === "ADMIN" && selectedRoles.includes("ADMIN")) {
      setError("Nie możesz odebrać sobie własnych uprawnień administratora.");
      return;
    }

    setSelectedRoles((prev) =>
      prev.includes(role) ? prev.filter((item) => item !== role) : [...prev, role],
    );
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");

    if (selectedRoles.length === 0) {
      setError("Użytkownik musi mieć przypisaną co najmniej jedną rolę.");
      return;
    }

    if (isSelf && !selectedRoles.includes("ADMIN")) {
      setError("Nie możesz odebrać sobie własnych uprawnień administratora.");
      return;
    }

    setSaving(true);
    try {
      await apiJson<unknown>(
        `/api/admin/users/${encodeURIComponent(user.id)}/roles`,
        {
          method: "PATCH",
          body: JSON.stringify({ roles: selectedRoles }),
        },
      );
      onSaved(selectedRoles);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setError(
          "Endpoint aktualizacji ról (/api/admin/users/:id/roles) nie jest jeszcze dostępny po stronie backendu.",
        );
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Nie udało się zaktualizować ról użytkownika.",
        );
      }
    } finally {
      setSaving(false);
    }
  }

  const displayName = formatFullName(
    user.firstName,
    user.lastName,
    user.email ?? user.login ?? "Użytkownik",
  );

  return (
    <div
      className={styles.modalBackdrop}
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      <div
        className={styles.modalCard}
        role="dialog"
        aria-modal="true"
        aria-labelledby="role-editor-title"
      >
        <div className={styles.drawerHeader}>
          <div>
            <p className={styles.drawerEyebrow}>Edycja uprawnień</p>
            <h2 id="role-editor-title" className={styles.drawerTitle}>
              {displayName}
            </h2>
            <p className={styles.mutedSmall}>
              {user.email ?? (user.login ? `Login: ${user.login}` : "Brak danych")}
            </p>
          </div>
          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            disabled={saving}
            aria-label="Zamknij edycję ról"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className={styles.modalBody}>
          {isSelf && (
            <div className={styles.notice} role="note">
              Edytujesz własne konto. Ze względów bezpieczeństwa nie możesz
              odebrać sobie roli <strong>Administrator</strong>.
            </div>
          )}

          {isStudentAccount ? (
            <div className={styles.notice} role="note">
              Konto ucznia należy do drużyny konkursowej i ma przypisaną stałą
              rolę <strong>Uczeń</strong>.
            </div>
          ) : (
            <fieldset className={styles.rolesFieldset}>
              <legend className={styles.rolesLegend}>
                Przypisane role użytkownika
              </legend>
              <div className={styles.rolesGrid}>
                {MANAGEABLE_ROLES.map((role) => {
                  const checked = selectedRoles.includes(role);
                  const lockedSelfAdmin = isSelf && role === "ADMIN";
                  return (
                    <label
                      key={role}
                      className={`${styles.roleCheckboxCard} ${
                        checked ? styles.roleCheckboxChecked : ""
                      } ${lockedSelfAdmin ? styles.roleCheckboxLocked : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={saving || lockedSelfAdmin}
                        onChange={() => toggleRole(role)}
                      />
                      <div>
                        <div className={styles.roleCheckboxTitle}>
                          {roleLabel(role)}
                        </div>
                        <div className={styles.cellMeta}>
                          {lockedSelfAdmin
                            ? "Zablokowane (własne uprawnienia)"
                            : role}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}

          {error && (
            <div className={styles.error} role="alert">
              {error}
            </div>
          )}

          <div className={styles.modalActions}>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={onClose}
              disabled={saving}
            >
              Anuluj
            </button>
            {!isStudentAccount && (
              <button
                type="submit"
                className={styles.primaryButton}
                disabled={saving}
              >
                {saving ? "Zapisywanie..." : "Zapisz role"}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
