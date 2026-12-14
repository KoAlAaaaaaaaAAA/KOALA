"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LogoutButton } from "@/components/logout-button";
import { ApiError, apiJson } from "@/lib/koala-client";
import type {
  AccountStatus,
  AdminCategory,
  AdminEdition,
  AdminSchoolRow,
  AdminTeacherRow,
  AdminTeamRow,
  AdminUserListItem,
  Paginated,
  TeamAccountStatus,
} from "@/lib/koala-types";
import {
  ALL_USER_ROLES,
  getDefaultDashboardForUser,
  getUserRoles,
  hasAnyRole,
  roleLabel,
  type UserRole,
} from "@/lib/rbac";
import {
  accountStatusLabel,
  editionLabel,
  editionStatusLabel,
  formatDateTime,
  formatFullName,
  formatSchool,
  teamStatusLabel,
} from "./admin-helpers";
import { ParticipantDrawer } from "./participant-drawer";
import { RoleEditorModal } from "./role-editor-modal";
import styles from "./admin.module.css";

type AdminUser = {
  id?: string;
  firstName?: string;
  lastName?: string;
  email: string;
  role?: string;
  roles?: string[];
};

type AdminTab = "teams" | "teachers" | "schools" | "users";

type TeacherFilter = {
  id: string;
  name: string;
};

type SchoolFilter = {
  schoolName: string;
  schoolCity: string;
};

export default function AdminPage() {
  const router = useRouter();

  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState("");

  // Nawigacja i odświeżanie danych
  const [activeTab, setActiveTab] = useState<AdminTab>("teams");
  const [refreshTick, setRefreshTick] = useState(0);

  // Kategorie do filtrów i podsumowania
  const [categories, setCategories] = useState<AdminCategory[]>([]);

  // Wspólne parametry filtrów / wyszukiwania / paginacji
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  // Edycje konkursu (KOALA-17): "" – wszystkie, "none" – drużyny bez edycji.
  const [editions, setEditions] = useState<AdminEdition[]>([]);
  const [editionId, setEditionId] = useState("");
  const [teamStatus, setTeamStatus] = useState<"" | TeamAccountStatus>("");
  const [teacherStatus, setTeacherStatus] = useState<"" | AccountStatus>("");
  const [userRoleFilter, setUserRoleFilter] = useState<"" | UserRole>("");
  const [userStatusFilter, setUserStatusFilter] = useState<"" | AccountStatus>(
    "",
  );
  const [teamSort, setTeamSort] = useState<"name" | "newest">("name");
  const [teacherSort, setTeacherSort] = useState<"newest" | "name">("newest");
  const [teacherFilter, setTeacherFilter] = useState<TeacherFilter | null>(
    null,
  );
  const [schoolFilter, setSchoolFilter] = useState<SchoolFilter | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Dane list
  const [teamsData, setTeamsData] = useState<Paginated<AdminTeamRow> | null>(
    null,
  );
  const [teachersData, setTeachersData] =
    useState<Paginated<AdminTeacherRow> | null>(null);
  const [schoolsData, setSchoolsData] =
    useState<Paginated<AdminSchoolRow> | null>(null);
  const [usersData, setUsersData] =
    useState<Paginated<AdminUserListItem> | null>(null);
  const [usersApiMissing, setUsersApiMissing] = useState(false);
  const [settledFetchKey, setSettledFetchKey] = useState("");
  const [listError, setListError] = useState("");
  const [usersNotice, setUsersNotice] = useState("");

  // Rozwinięte gałęzie drzewa (drużyny -> uczniowie, nauczyciele -> drużyny -> uczniowie)
  const [expandedTeamIds, setExpandedTeamIds] = useState<
    Record<string, boolean>
  >({});
  const [expandedTeacherIds, setExpandedTeacherIds] = useState<
    Record<string, boolean>
  >({});
  const [teacherTeamsCache, setTeacherTeamsCache] = useState<
    Record<string, AdminTeamRow[]>
  >({});
  const [loadingTeacherTeams, setLoadingTeacherTeams] = useState<
    Record<string, boolean>
  >({});

  // Panel szczegółów wybranego uczestnika i modal ról
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [roleEditingUser, setRoleEditingUser] =
    useState<AdminUserListItem | null>(null);

  // 1. Weryfikacja zalogowanego administratora
  useEffect(() => {
    let active = true;

    async function loadAdmin() {
      try {
        const response = await fetch("/api/auth/me", {
          cache: "no-store",
          credentials: "same-origin",
        });

        if (response.status === 401) {
          router.replace("/login");
          return;
        }

        if (!response.ok) {
          const errBody = await response.json().catch(() => null);
          if (
            response.status === 403 &&
            errBody?.code === "ACCOUNT_DEACTIVATED"
          ) {
            router.replace("/login?reason=deactivated");
            return;
          }
          throw new Error(
            typeof errBody?.message === "string"
              ? errBody.message
              : "Nie udało się pobrać danych użytkownika.",
          );
        }

        const data = await response.json();
        const user: AdminUser = data.user ?? data;

        if (!hasAnyRole(user, ["ADMIN"])) {
          router.replace(getDefaultDashboardForUser(user));
          return;
        }

        if (active) {
          setAdmin(user);
        }
      } catch (err) {
        if (active) {
          setAuthError(
            err instanceof Error
              ? err.message
              : "Wystąpił błąd podczas pobierania danych.",
          );
        }
      } finally {
        if (active) {
          setAuthLoading(false);
        }
      }
    }

    loadAdmin();

    return () => {
      active = false;
    };
  }, [router]);

  // 2. Debounce wyszukiwarki
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);

    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // 3. Pobieranie kategorii do filtra
  useEffect(() => {
    if (!admin) return;
    let active = true;

    apiJson<AdminCategory[]>("/api/admin/categories")
      .then((data) => {
        if (active && Array.isArray(data)) {
          setCategories(data);
        }
      })
      .catch(() => {
        // Błąd listy głównych danych obsłuży odpowiednie zapytanie
      });

    apiJson<AdminEdition[]>("/api/admin/editions")
      .then((data) => {
        if (active && Array.isArray(data)) {
          setEditions(data);
        }
      })
      .catch(() => {
        // Bez listy edycji filtr pokazuje tylko „Wszystkie edycje”
      });

    return () => {
      active = false;
    };
  }, [admin, refreshTick]);

  // 4. Wyliczenie zapytania i pobieranie danych aktywnej zakładki
  const params = new URLSearchParams();
  params.set("page", String(page));
  params.set("pageSize", String(pageSize));
  if (debouncedSearch) params.set("search", debouncedSearch);

  let currentEndpoint = "";
  if (activeTab === "teams") {
    if (categoryId) params.set("categoryId", categoryId);
    if (teamStatus) params.set("status", teamStatus);
    if (editionId) params.set("editionId", editionId);
    if (teacherFilter) params.set("teacherId", teacherFilter.id);
    params.set("sort", teamSort);
    currentEndpoint = `/api/admin/teams?${params.toString()}`;
  } else if (activeTab === "teachers") {
    if (categoryId) params.set("categoryId", categoryId);
    if (teacherStatus) params.set("status", teacherStatus);
    if (schoolFilter) {
      params.set("schoolName", schoolFilter.schoolName);
      params.set("schoolCity", schoolFilter.schoolCity);
    }
    params.set("sort", teacherSort);
    currentEndpoint = `/api/admin/teachers?${params.toString()}`;
  } else if (activeTab === "schools") {
    currentEndpoint = `/api/admin/schools?${params.toString()}`;
  } else {
    if (userRoleFilter) params.set("role", userRoleFilter);
    if (userStatusFilter) params.set("status", userStatusFilter);
    currentEndpoint = `/api/admin/users?${params.toString()}`;
  }

  const fetchKey = `${currentEndpoint}#${refreshTick}`;
  const listLoading = Boolean(admin) && settledFetchKey !== fetchKey;

  useEffect(() => {
    if (!admin) return;
    let active = true;

    apiJson<Paginated<unknown>>(currentEndpoint)
      .then((data) => {
        if (!active) return;
        setListError("");
        if (activeTab === "teams") {
          setTeamsData(data as Paginated<AdminTeamRow>);
        } else if (activeTab === "teachers") {
          setTeachersData(data as Paginated<AdminTeacherRow>);
        } else if (activeTab === "schools") {
          setSchoolsData(data as Paginated<AdminSchoolRow>);
        } else {
          setUsersApiMissing(false);
          setUsersData(data as Paginated<AdminUserListItem>);
        }
      })
      .catch((err: Error) => {
        if (!active) return;
        if (
          activeTab === "users" &&
          err instanceof ApiError &&
          err.status === 404
        ) {
          setUsersApiMissing(true);
          setUsersData({
            items: [],
            total: 0,
            page: 1,
            pageSize,
            totalPages: 0,
          });
          setListError("");
          return;
        }
        setListError(
          err.message || "Nie udało się pobrać listy uczestników.",
        );
      })
      .finally(() => {
        if (active) {
          setSettledFetchKey(fetchKey);
        }
      });

    return () => {
      active = false;
    };
  }, [admin, activeTab, currentEndpoint, fetchKey, pageSize]);

  const handleUserUpdated = useCallback(() => {
    setTeacherTeamsCache({});
    setRefreshTick((tick) => tick + 1);
  }, []);

  const handleFilterTeacherTeams = useCallback(
    (teacherId: string, teacherName: string) => {
      setActiveTab("teams");
      setTeacherFilter({ id: teacherId, name: teacherName });
      setPage(1);
    },
    [],
  );

  function switchTab(tab: AdminTab) {
    setActiveTab(tab);
    setPage(1);
    setListError("");
    setUsersNotice("");
  }

  function resetFilters() {
    setSearchInput("");
    setDebouncedSearch("");
    setCategoryId("");
    setEditionId("");
    setTeamStatus("");
    setTeacherStatus("");
    setUserRoleFilter("");
    setUserStatusFilter("");
    setTeacherFilter(null);
    setSchoolFilter(null);
    setTeamSort("name");
    setTeacherSort("newest");
    setPage(1);
  }

  function toggleTeamExpand(teamId: string) {
    setExpandedTeamIds((prev) => ({
      ...prev,
      [teamId]: !prev[teamId],
    }));
  }

  async function toggleTeacherExpand(teacherId: string) {
    const nextExpanded = !expandedTeacherIds[teacherId];
    setExpandedTeacherIds((prev) => ({
      ...prev,
      [teacherId]: nextExpanded,
    }));

    if (nextExpanded && !teacherTeamsCache[teacherId]) {
      setLoadingTeacherTeams((prev) => ({ ...prev, [teacherId]: true }));
      try {
        const res = await apiJson<Paginated<AdminTeamRow>>(
          `/api/admin/teams?teacherId=${encodeURIComponent(teacherId)}&pageSize=100`,
        );
        setTeacherTeamsCache((prev) => ({
          ...prev,
          [teacherId]: res.items,
        }));
      } catch {
        // W razie błędu pokazujemy podstawowe drużyny z wiersza nauczyciela
      } finally {
        setLoadingTeacherTeams((prev) => ({ ...prev, [teacherId]: false }));
      }
    }
  }

  const hasActiveFilters =
    Boolean(searchInput.trim()) ||
    Boolean(categoryId) ||
    (activeTab === "teams" &&
      (Boolean(teamStatus) || Boolean(teacherFilter) || Boolean(editionId))) ||
    (activeTab === "teachers" &&
      (Boolean(teacherStatus) || Boolean(schoolFilter))) ||
    (activeTab === "users" &&
      (Boolean(userRoleFilter) || Boolean(userStatusFilter)));

  const currentPagination =
    activeTab === "teams"
      ? teamsData
      : activeTab === "teachers"
        ? teachersData
        : activeTab === "schools"
          ? schoolsData
          : usersData;

  const totalTeamsAcrossCategories = categories.reduce(
    (sum, cat) => sum + cat.teamsCount,
    0,
  );

  if (authLoading) {
    return (
      <main className={styles.loading}>
        Ładowanie panelu administratora...
      </main>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.navbar}>
        <Link href="/admin" className={styles.logo}>
          KOALA
        </Link>

        <span className={styles.appName}>
          Konkurs matematyczno-informatyczny
        </span>

        <div className={styles.navRight}>
          {admin && (
            <span className={styles.userName}>
              {formatFullName(admin.firstName, admin.lastName, admin.email)}
            </span>
          )}

          <LogoutButton
            className={styles.logoutButton}
            onError={setAuthError}
          />
        </div>
      </header>

      <main className={styles.container}>
        <div className={styles.headerRow}>
          <div>
            <p className={styles.sectionLabel}>Strefa administratora</p>
            <h1 className={styles.title}>Panel administratora</h1>
            <p className={styles.subtitle}>
              Monitoruj przebieg zapisów, przeglądaj listę nauczycieli,
              przypisanych drużyn i uczniów oraz weryfikuj poprawność zgłoszeń.
            </p>
          </div>

          {categories.length > 0 && (
            <div className={styles.summaryStats} aria-label="Podsumowanie drużyn">
              <button
                type="button"
                className={`${styles.statChip} ${
                  categoryId === "" && activeTab === "teams"
                    ? styles.statChipActive
                    : ""
                }`}
                onClick={() => {
                  setActiveTab("teams");
                  setCategoryId("");
                  setPage(1);
                }}
              >
                Wszystkie drużyny: <strong>{totalTeamsAcrossCategories}</strong>
              </button>
              {categories.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  className={`${styles.statChip} ${
                    categoryId === category.id ? styles.statChipActive : ""
                  }`}
                  onClick={() => {
                    if (activeTab === "schools" || activeTab === "users") {
                      setActiveTab("teams");
                    }
                    setCategoryId(category.id);
                    setPage(1);
                  }}
                >
                  {category.name}: <strong>{category.teamsCount}</strong>
                </button>
              ))}
            </div>
          )}
        </div>

        {authError && (
          <div className={styles.error} role="alert">
            {authError}
          </div>
        )}

        {admin && (
          <section className={styles.card}>
            {/* Zakładki widoków */}
            <div className={styles.tabsRow} role="tablist" aria-label="Widoki uczestników">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "teams"}
                className={`${styles.tabButton} ${
                  activeTab === "teams" ? styles.tabActive : ""
                }`}
                onClick={() => switchTab("teams")}
              >
                Drużyny i składy
                {teamsData && activeTab === "teams" && (
                  <span className={styles.tabCount}>{teamsData.total}</span>
                )}
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "teachers"}
                className={`${styles.tabButton} ${
                  activeTab === "teachers" ? styles.tabActive : ""
                }`}
                onClick={() => switchTab("teachers")}
              >
                Nauczyciele i drużyny
                {teachersData && activeTab === "teachers" && (
                  <span className={styles.tabCount}>{teachersData.total}</span>
                )}
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "schools"}
                className={`${styles.tabButton} ${
                  activeTab === "schools" ? styles.tabActive : ""
                }`}
                onClick={() => switchTab("schools")}
              >
                Szkoły
                {schoolsData && activeTab === "schools" && (
                  <span className={styles.tabCount}>{schoolsData.total}</span>
                )}
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "users"}
                className={`${styles.tabButton} ${
                  activeTab === "users" ? styles.tabActive : ""
                }`}
                onClick={() => switchTab("users")}
              >
                Zarządzanie użytkownikami
                {usersData && activeTab === "users" && !usersApiMissing && (
                  <span className={styles.tabCount}>{usersData.total}</span>
                )}
              </button>
            </div>

            {/* Pasek wyszukiwania i filtrów */}
            <form
              className={styles.filtersBar}
              onSubmit={(event) => {
                event.preventDefault();
                setDebouncedSearch(searchInput.trim());
                setPage(1);
              }}
            >
              <div className={styles.searchWrap}>
                <label htmlFor="admin-search" className={styles.srOnly}>
                  Wyszukaj
                </label>
                <input
                  id="admin-search"
                  type="search"
                  className={styles.searchInput}
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  placeholder={
                    activeTab === "teams"
                      ? "Szukaj po nazwie drużyny, nauczycielu, szkole lub uczniu..."
                      : activeTab === "teachers"
                        ? "Szukaj po imieniu, nazwisku, e-mailu, szkole lub drużynie..."
                        : activeTab === "users"
                          ? "Szukaj po imieniu, nazwisku, adresie e-mail lub loginie..."
                          : "Szukaj po nazwie szkoły lub mieście..."
                  }
                  maxLength={100}
                />
              </div>

              {(activeTab === "teams" || activeTab === "teachers") && (
                <div className={styles.filterGroup}>
                  <label htmlFor="admin-category" className={styles.srOnly}>
                    Kategoria
                  </label>
                  <select
                    id="admin-category"
                    className={styles.select}
                    value={categoryId}
                    onChange={(event) => {
                      setCategoryId(event.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">Wszystkie kategorie</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {activeTab === "teams" && (
                <>
                  <div className={styles.filterGroup}>
                    <label htmlFor="admin-edition" className={styles.srOnly}>
                      Edycja konkursu
                    </label>
                    <select
                      id="admin-edition"
                      className={styles.select}
                      value={editionId}
                      onChange={(event) => {
                        setEditionId(event.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="">Wszystkie edycje</option>
                      {editions.map((edition) => (
                        <option key={edition.id} value={edition.id}>
                          {edition.name} – {editionStatusLabel(edition.status)} (
                          {edition.teamsCount})
                        </option>
                      ))}
                      <option value="none">Bez edycji</option>
                    </select>
                  </div>

                  <div className={styles.filterGroup}>
                    <label htmlFor="admin-team-status" className={styles.srOnly}>
                      Status konta opiekuna
                    </label>
                    <select
                      id="admin-team-status"
                      className={styles.select}
                      value={teamStatus}
                      onChange={(event) => {
                        setTeamStatus(
                          event.target.value as "" | TeamAccountStatus,
                        );
                        setPage(1);
                      }}
                    >
                      <option value="">Wszystkie statusy</option>
                      <option value="ACTIVE">Aktywne</option>
                      <option value="DEACTIVATED">Dezaktywowane</option>
                    </select>
                  </div>

                  <div className={styles.filterGroup}>
                    <label htmlFor="admin-team-sort" className={styles.srOnly}>
                      Sortowanie
                    </label>
                    <select
                      id="admin-team-sort"
                      className={styles.select}
                      value={teamSort}
                      onChange={(event) => {
                        setTeamSort(event.target.value as "name" | "newest");
                        setPage(1);
                      }}
                    >
                      <option value="name">Sortuj: Nazwa A–Z</option>
                      <option value="newest">Sortuj: Najnowsze</option>
                    </select>
                  </div>
                </>
              )}

              {activeTab === "teachers" && (
                <>
                  <div className={styles.filterGroup}>
                    <label
                      htmlFor="admin-teacher-status"
                      className={styles.srOnly}
                    >
                      Status konta nauczyciela
                    </label>
                    <select
                      id="admin-teacher-status"
                      className={styles.select}
                      value={teacherStatus}
                      onChange={(event) => {
                        setTeacherStatus(
                          event.target.value as "" | AccountStatus,
                        );
                        setPage(1);
                      }}
                    >
                      <option value="">Wszystkie statusy</option>
                      <option value="ACTIVE">Aktywne</option>
                      <option value="UNVERIFIED">Niezweryfikowane</option>
                      <option value="DEACTIVATED">Dezaktywowane</option>
                    </select>
                  </div>

                  <div className={styles.filterGroup}>
                    <label
                      htmlFor="admin-teacher-sort"
                      className={styles.srOnly}
                    >
                      Sortowanie
                    </label>
                    <select
                      id="admin-teacher-sort"
                      className={styles.select}
                      value={teacherSort}
                      onChange={(event) => {
                        setTeacherSort(
                          event.target.value as "newest" | "name",
                        );
                        setPage(1);
                      }}
                    >
                      <option value="newest">Sortuj: Najnowsi</option>
                      <option value="name">Sortuj: Nazwisko A–Z</option>
                    </select>
                  </div>
                </>
              )}

              {activeTab === "users" && (
                <>
                  <div className={styles.filterGroup}>
                    <label htmlFor="admin-user-role" className={styles.srOnly}>
                      Rola użytkownika
                    </label>
                    <select
                      id="admin-user-role"
                      className={styles.select}
                      value={userRoleFilter}
                      onChange={(event) => {
                        setUserRoleFilter(event.target.value as "" | UserRole);
                        setPage(1);
                      }}
                    >
                      <option value="">Wszystkie role</option>
                      {ALL_USER_ROLES.map((role) => (
                        <option key={role} value={role}>
                          {roleLabel(role)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className={styles.filterGroup}>
                    <label
                      htmlFor="admin-user-status"
                      className={styles.srOnly}
                    >
                      Status konta użytkownika
                    </label>
                    <select
                      id="admin-user-status"
                      className={styles.select}
                      value={userStatusFilter}
                      onChange={(event) => {
                        setUserStatusFilter(
                          event.target.value as "" | AccountStatus,
                        );
                        setPage(1);
                      }}
                    >
                      <option value="">Wszystkie statusy</option>
                      <option value="ACTIVE">Aktywne</option>
                      <option value="UNVERIFIED">Niezweryfikowane</option>
                      <option value="DEACTIVATED">Dezaktywowane</option>
                    </select>
                  </div>
                </>
              )}

              {hasActiveFilters && (
                <button
                  type="button"
                  className={styles.clearButton}
                  onClick={resetFilters}
                >
                  Wyczyść filtry
                </button>
              )}
            </form>

            {/* Aktywne filtry kontekstowe (np. z kliknięcia nauczyciela/szkoły) */}
            {(activeTab === "teams" && teacherFilter) ||
            (activeTab === "teachers" && schoolFilter) ? (
              <div className={styles.activeChipsRow}>
                {activeTab === "teams" && teacherFilter && (
                  <span className={styles.filterChip}>
                    Przypisany nauczyciel:{" "}
                    <strong>{teacherFilter.name}</strong>
                    <button
                      type="button"
                      className={styles.chipRemove}
                      aria-label="Usuń filtr nauczyciela"
                      onClick={() => {
                        setTeacherFilter(null);
                        setPage(1);
                      }}
                    >
                      ✕
                    </button>
                  </span>
                )}

                {activeTab === "teachers" && schoolFilter && (
                  <span className={styles.filterChip}>
                    Szkoła:{" "}
                    <strong>
                      {formatSchool(
                        schoolFilter.schoolName,
                        schoolFilter.schoolCity,
                      )}
                    </strong>
                    <button
                      type="button"
                      className={styles.chipRemove}
                      aria-label="Usuń filtr szkoły"
                      onClick={() => {
                        setSchoolFilter(null);
                        setPage(1);
                      }}
                    >
                      ✕
                    </button>
                  </span>
                )}
              </div>
            ) : null}

            {listError && (
              <div className={styles.error} role="alert">
                {listError}
              </div>
            )}

            {/* ZAKŁADKA: DRUŻYNY */}
            {activeTab === "teams" && (
              <div className={styles.tableWrap}>
                {listLoading && !teamsData ? (
                  <p className={styles.stateMessage}>Ładowanie drużyn...</p>
                ) : !teamsData || teamsData.items.length === 0 ? (
                  <div className={styles.emptyState}>
                    <p>
                      {hasActiveFilters
                        ? "Brak drużyn spełniających wybrane kryteria."
                        : "Nie zarejestrowano jeszcze żadnych drużyn."}
                    </p>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        className={styles.secondaryButton}
                        onClick={resetFilters}
                      >
                        Pokaż wszystkie drużyny
                      </button>
                    )}
                  </div>
                ) : (
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>Nazwa drużyny</th>
                        <th>Kategoria</th>
                        <th>Edycja</th>
                        <th>Liczba członków</th>
                        <th>Przypisany Nauczyciel</th>
                        <th>Status</th>
                        <th className={styles.actionsCol}>Akcje</th>
                      </tr>
                    </thead>
                    <tbody>
                      {teamsData.items.map((team) => {
                        const isExpanded = Boolean(expandedTeamIds[team.id]);
                        const teacherName = formatFullName(
                          team.teacher.firstName,
                          team.teacher.lastName,
                          team.teacher.email ?? "Nauczyciel",
                        );

                        return (
                          <Fragment key={team.id}>
                            <tr
                              className={
                                isExpanded ? styles.rowExpanded : undefined
                              }
                            >
                              <td>
                                <div className={styles.treePrimaryCell}>
                                  <button
                                    type="button"
                                    className={styles.expandButton}
                                    aria-expanded={isExpanded}
                                    aria-label={
                                      isExpanded
                                        ? `Zwiń skład drużyny ${team.name}`
                                        : `Rozwiń skład drużyny ${team.name}`
                                    }
                                    onClick={() => toggleTeamExpand(team.id)}
                                  >
                                    {isExpanded ? "▾" : "▸"}
                                  </button>
                                  <div>
                                    <button
                                      type="button"
                                      className={styles.nameButton}
                                      onClick={() => toggleTeamExpand(team.id)}
                                    >
                                      {team.name}
                                    </button>
                                    <div className={styles.cellMeta}>
                                      {formatSchool(
                                        team.teacher.schoolName,
                                        team.teacher.schoolCity,
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </td>

                              <td>
                                <span className={styles.categoryName}>
                                  {team.category.name}
                                </span>
                                <div className={styles.cellMeta}>
                                  Limit: {team.category.minMembers}–
                                  {team.category.maxMembers} os.
                                </div>
                              </td>

                              <td>
                                <span
                                  className={
                                    team.edition?.status === "ACTIVE"
                                      ? undefined
                                      : styles.cellMeta
                                  }
                                >
                                  {editionLabel(team.edition)}
                                </span>
                              </td>

                              <td>
                                <span
                                  className={`${styles.membersCount} ${
                                    team.studentsCount <
                                    team.category.minMembers
                                      ? styles.membersLow
                                      : ""
                                  }`}
                                >
                                  {team.studentsCount} /{" "}
                                  {team.category.maxMembers}
                                </span>
                              </td>

                              <td>
                                <button
                                  type="button"
                                  className={styles.participantLink}
                                  onClick={() =>
                                    setSelectedUserId(team.teacher.id)
                                  }
                                >
                                  {teacherName}
                                </button>
                                {team.teacher.email && (
                                  <div className={styles.cellMeta}>
                                    {team.teacher.email}
                                  </div>
                                )}
                              </td>

                              <td>
                                <span
                                  className={`${styles.statusBadge} ${
                                    team.status === "COMPLETE"
                                      ? styles.statusActive
                                      : team.status === "INCOMPLETE"
                                        ? styles.statusUnverified
                                        : styles.statusDeactivated
                                  }`}
                                >
                                  {teamStatusLabel(team.status)}
                                </span>
                              </td>

                              <td className={styles.actionsCol}>
                                <div className={styles.rowActions}>
                                  <button
                                    type="button"
                                    className={styles.smallButton}
                                    onClick={() =>
                                      setSelectedUserId(team.teacher.id)
                                    }
                                  >
                                    Szczegóły
                                  </button>
                                </div>
                              </td>
                            </tr>

                            {isExpanded && (
                              <tr className={styles.treeRow}>
                                <td colSpan={7} className={styles.treeCell}>
                                  <div className={styles.treeBranch}>
                                    <div className={styles.treeBranchHeader}>
                                      <strong>
                                        Skład drużyny ({team.students.length})
                                      </strong>
                                      <button
                                        type="button"
                                        className={styles.linkButton}
                                        onClick={() =>
                                          setSelectedUserId(team.teacher.id)
                                        }
                                      >
                                        Opiekun: {teacherName} →
                                      </button>
                                    </div>

                                    {team.students.length === 0 ? (
                                      <p className={styles.mutedSmall}>
                                        Brak przypisanych uczniów w tej
                                        drużynie.
                                      </p>
                                    ) : (
                                      <ul className={styles.studentTreeList}>
                                        {team.students.map((student) => (
                                          <li
                                            key={student.id}
                                            className={styles.studentTreeItem}
                                          >
                                            <div
                                              className={
                                                styles.studentTreeInfo
                                              }
                                            >
                                              <button
                                                type="button"
                                                className={
                                                  styles.participantLink
                                                }
                                                onClick={() =>
                                                  setSelectedUserId(student.id)
                                                }
                                              >
                                                {student.firstName}
                                              </button>
                                              <code className={styles.loginCode}>
                                                {student.login}
                                              </code>
                                              <span
                                                className={`${styles.statusBadge} ${
                                                  student.status === "ACTIVE"
                                                    ? styles.statusActive
                                                    : styles.statusDeactivated
                                                }`}
                                              >
                                                {accountStatusLabel(
                                                  student.status,
                                                )}
                                              </span>
                                              {student.mustChangePassword && (
                                                <span
                                                  className={styles.metaTag}
                                                >
                                                  Hasło tymczasowe
                                                </span>
                                              )}
                                            </div>
                                            <button
                                              type="button"
                                              className={styles.smallButton}
                                              onClick={() =>
                                                setSelectedUserId(student.id)
                                              }
                                            >
                                              Szczegóły / Moderacja
                                            </button>
                                          </li>
                                        ))}
                                      </ul>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* ZAKŁADKA: NAUCZYCIELE I PRZYPISANE DRUŻYNY */}
            {activeTab === "teachers" && (
              <div className={styles.tableWrap}>
                {listLoading && !teachersData ? (
                  <p className={styles.stateMessage}>Ładowanie nauczycieli...</p>
                ) : !teachersData || teachersData.items.length === 0 ? (
                  <div className={styles.emptyState}>
                    <p>
                      {hasActiveFilters
                        ? "Brak nauczycieli spełniających wybrane kryteria."
                        : "Brak zarejestrowanych nauczycieli."}
                    </p>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        className={styles.secondaryButton}
                        onClick={resetFilters}
                      >
                        Pokaż wszystkich nauczycieli
                      </button>
                    )}
                  </div>
                ) : (
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>Nauczyciel</th>
                        <th>Szkoła</th>
                        <th>Drużyny i uczniowie</th>
                        <th>Status konta</th>
                        <th className={styles.actionsCol}>Akcje</th>
                      </tr>
                    </thead>
                    <tbody>
                      {teachersData.items.map((teacher) => {
                        const isExpanded = Boolean(
                          expandedTeacherIds[teacher.id],
                        );
                        const fullName = formatFullName(
                          teacher.firstName,
                          teacher.lastName,
                          teacher.email ?? "Nauczyciel",
                        );
                        const cachedTeams = teacherTeamsCache[teacher.id];
                        const isLoadingTeams = Boolean(
                          loadingTeacherTeams[teacher.id],
                        );

                        return (
                          <Fragment key={teacher.id}>
                            <tr
                              className={
                                isExpanded ? styles.rowExpanded : undefined
                              }
                            >
                              <td>
                                <div className={styles.treePrimaryCell}>
                                  <button
                                    type="button"
                                    className={styles.expandButton}
                                    aria-expanded={isExpanded}
                                    aria-label={
                                      isExpanded
                                        ? `Zwiń drużyny nauczyciela ${fullName}`
                                        : `Rozwiń drużyny nauczyciela ${fullName}`
                                    }
                                    onClick={() =>
                                      void toggleTeacherExpand(teacher.id)
                                    }
                                  >
                                    {isExpanded ? "▾" : "▸"}
                                  </button>
                                  <div>
                                    <button
                                      type="button"
                                      className={styles.participantLink}
                                      onClick={() =>
                                        setSelectedUserId(teacher.id)
                                      }
                                    >
                                      {fullName}
                                    </button>
                                    {teacher.email && (
                                      <div className={styles.cellMeta}>
                                        {teacher.email}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>

                              <td>
                                <div>{teacher.schoolName || "—"}</div>
                                {teacher.schoolCity && (
                                  <div className={styles.cellMeta}>
                                    {teacher.schoolCity}
                                  </div>
                                )}
                              </td>

                              <td>
                                <button
                                  type="button"
                                  className={styles.nameButton}
                                  onClick={() =>
                                    void toggleTeacherExpand(teacher.id)
                                  }
                                >
                                  {teacher.teamsCount} drużyn ·{" "}
                                  {teacher.studentsCount} uczniów
                                </button>
                              </td>

                              <td>
                                <span
                                  className={`${styles.statusBadge} ${
                                    teacher.status === "ACTIVE"
                                      ? styles.statusActive
                                      : teacher.status === "UNVERIFIED"
                                        ? styles.statusUnverified
                                        : styles.statusDeactivated
                                  }`}
                                >
                                  {accountStatusLabel(teacher.status)}
                                </span>
                              </td>

                              <td className={styles.actionsCol}>
                                <button
                                  type="button"
                                  className={styles.smallButton}
                                  onClick={() => setSelectedUserId(teacher.id)}
                                >
                                  Szczegóły
                                </button>
                              </td>
                            </tr>

                            {isExpanded && (
                              <tr className={styles.treeRow}>
                                <td colSpan={5} className={styles.treeCell}>
                                  <div className={styles.treeBranch}>
                                    <div className={styles.treeBranchHeader}>
                                      <strong>
                                        Przypisane drużyny ({teacher.teamsCount})
                                      </strong>
                                      {teacher.teamsCount > 0 && (
                                        <button
                                          type="button"
                                          className={styles.linkButton}
                                          onClick={() =>
                                            handleFilterTeacherTeams(
                                              teacher.id,
                                              fullName,
                                            )
                                          }
                                        >
                                          Filtruj w tabeli drużyn →
                                        </button>
                                      )}
                                    </div>

                                    {isLoadingTeams ? (
                                      <p className={styles.mutedSmall}>
                                        Ładowanie struktury drużyn...
                                      </p>
                                    ) : teacher.teams.length === 0 ? (
                                      <p className={styles.mutedSmall}>
                                        Ten nauczyciel nie ma jeszcze żadnej
                                        drużyny.
                                      </p>
                                    ) : cachedTeams ? (
                                      <div className={styles.teacherTeamsTree}>
                                        {cachedTeams.map((team) => (
                                          <div
                                            key={team.id}
                                            className={styles.teacherTeamNode}
                                          >
                                            <div
                                              className={
                                                styles.teacherTeamHeader
                                              }
                                            >
                                              <div>
                                                <strong>{team.name}</strong>{" "}
                                                <span
                                                  className={styles.mutedSmall}
                                                >
                                                  ({team.category.name} ·{" "}
                                                  {team.studentsCount}/
                                                  {team.category.maxMembers}{" "}
                                                  os. ·{" "}
                                                  {editionLabel(team.edition)})
                                                </span>
                                              </div>
                                              <span
                                                className={`${styles.statusBadge} ${
                                                  team.status === "COMPLETE"
                                                    ? styles.statusActive
                                                    : team.status ===
                                                        "INCOMPLETE"
                                                      ? styles.statusUnverified
                                                      : styles.statusDeactivated
                                                }`}
                                              >
                                                {teamStatusLabel(team.status)}
                                              </span>
                                            </div>

                                            {team.students.length === 0 ? (
                                              <p className={styles.mutedSmall}>
                                                Brak przypisanych uczniów.
                                              </p>
                                            ) : (
                                              <ul
                                                className={
                                                  styles.studentTreeList
                                                }
                                              >
                                                {team.students.map(
                                                  (student) => (
                                                    <li
                                                      key={student.id}
                                                      className={
                                                        styles.studentTreeItem
                                                      }
                                                    >
                                                      <div
                                                        className={
                                                          styles.studentTreeInfo
                                                        }
                                                      >
                                                        <button
                                                          type="button"
                                                          className={
                                                            styles.participantLink
                                                          }
                                                          onClick={() =>
                                                            setSelectedUserId(
                                                              student.id,
                                                            )
                                                          }
                                                        >
                                                          {student.firstName}
                                                        </button>
                                                        <code
                                                          className={
                                                            styles.loginCode
                                                          }
                                                        >
                                                          {student.login}
                                                        </code>
                                                        <span
                                                          className={`${styles.statusBadge} ${
                                                            student.status ===
                                                            "ACTIVE"
                                                              ? styles.statusActive
                                                              : styles.statusDeactivated
                                                          }`}
                                                        >
                                                          {accountStatusLabel(
                                                            student.status,
                                                          )}
                                                        </span>
                                                      </div>
                                                      <button
                                                        type="button"
                                                        className={
                                                          styles.smallButton
                                                        }
                                                        onClick={() =>
                                                          setSelectedUserId(
                                                            student.id,
                                                          )
                                                        }
                                                      >
                                                        Szczegóły
                                                      </button>
                                                    </li>
                                                  ),
                                                )}
                                              </ul>
                                            )}
                                          </div>
                                        ))}
                                      </div>
                                    ) : (
                                      <ul className={styles.studentTreeList}>
                                        {teacher.teams.map((team) => (
                                          <li
                                            key={team.id}
                                            className={styles.studentTreeItem}
                                          >
                                            <div>
                                              <strong>{team.name}</strong>{" "}
                                              <span
                                                className={styles.mutedSmall}
                                              >
                                                ({team.categoryName})
                                              </span>
                                            </div>
                                            <span className={styles.countPill}>
                                              {team.studentsCount} os.
                                            </span>
                                          </li>
                                        ))}
                                      </ul>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* ZAKŁADKA: SZKOŁY */}
            {activeTab === "schools" && (
              <div className={styles.tableWrap}>
                {listLoading && !schoolsData ? (
                  <p className={styles.stateMessage}>Ładowanie szkół...</p>
                ) : !schoolsData || schoolsData.items.length === 0 ? (
                  <div className={styles.emptyState}>
                    <p>
                      {hasActiveFilters
                        ? "Brak szkół pasujących do wyszukiwania."
                        : "Brak zgłoszonych szkół."}
                    </p>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        className={styles.secondaryButton}
                        onClick={resetFilters}
                      >
                        Pokaż wszystkie szkoły
                      </button>
                    )}
                  </div>
                ) : (
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>Nazwa szkoły</th>
                        <th>Miasto</th>
                        <th>Nauczyciele</th>
                        <th>Drużyny</th>
                        <th>Uczniowie</th>
                        <th className={styles.actionsCol}>Akcje</th>
                      </tr>
                    </thead>
                    <tbody>
                      {schoolsData.items.map((school) => (
                        <tr
                          key={`${school.schoolName}::${school.schoolCity}`}
                        >
                          <td>
                            <strong>{school.schoolName}</strong>
                          </td>
                          <td>{school.schoolCity}</td>
                          <td>{school.teachersCount}</td>
                          <td>{school.teamsCount}</td>
                          <td>{school.studentsCount}</td>
                          <td className={styles.actionsCol}>
                            <button
                              type="button"
                              className={styles.smallButton}
                              onClick={() => {
                                setActiveTab("teachers");
                                setSchoolFilter({
                                  schoolName: school.schoolName,
                                  schoolCity: school.schoolCity,
                                });
                                setPage(1);
                              }}
                            >
                              Pokaż nauczycieli
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* ZAKŁADKA: ZARZĄDZANIE UŻYTKOWNIKAMI I ROLAMI */}
            {activeTab === "users" && (
              <>
                {usersNotice && (
                  <div className={styles.notice} role="status">
                    {usersNotice}
                  </div>
                )}

                {usersApiMissing ? (
                  <div className={styles.notice} role="status">
                    Endpoint listy użytkowników (<code>GET /api/admin/users</code>)
                    nie jest jeszcze dostępny po stronie backendu. Po jego
                    wdrożeniu tabela wszystkich kont i edycja ról załadują się
                    automatycznie.
                  </div>
                ) : (
                  <div className={styles.tableWrap}>
                    {listLoading && !usersData ? (
                      <p className={styles.stateMessage}>
                        Ładowanie użytkowników...
                      </p>
                    ) : !usersData || usersData.items.length === 0 ? (
                      <div className={styles.emptyState}>
                        <p>
                          {hasActiveFilters
                            ? "Brak użytkowników spełniających wybrane kryteria."
                            : "Brak zarejestrowanych użytkowników."}
                        </p>
                        {hasActiveFilters && (
                          <button
                            type="button"
                            className={styles.secondaryButton}
                            onClick={resetFilters}
                          >
                            Pokaż wszystkich użytkowników
                          </button>
                        )}
                      </div>
                    ) : (
                      <table className={styles.table}>
                        <thead>
                          <tr>
                            <th>Imię i nazwisko</th>
                            <th>E-mail / Login</th>
                            <th>Przypisane role</th>
                            <th>Status konta</th>
                            <th>Data rejestracji</th>
                            <th className={styles.actionsCol}>Akcje</th>
                          </tr>
                        </thead>
                        <tbody>
                          {usersData.items.map((account) => {
                            const fullName = formatFullName(
                              account.firstName,
                              account.lastName,
                              account.email ?? account.login ?? "Użytkownik",
                            );
                            const assignedRoles = getUserRoles(account);

                            return (
                              <tr key={account.id}>
                                <td>
                                  <button
                                    type="button"
                                    className={styles.participantLink}
                                    onClick={() =>
                                      setSelectedUserId(account.id)
                                    }
                                  >
                                    {fullName}
                                  </button>
                                </td>

                                <td>
                                  {account.email ? (
                                    <span>{account.email}</span>
                                  ) : account.login ? (
                                    <code className={styles.loginCode}>
                                      {account.login}
                                    </code>
                                  ) : (
                                    <span className={styles.cellMeta}>—</span>
                                  )}
                                </td>

                                <td>
                                  <div className={styles.rolesInline}>
                                    {assignedRoles.map((role) => (
                                      <span
                                        key={role}
                                        className={styles.rolePill}
                                      >
                                        {roleLabel(role)}
                                      </span>
                                    ))}
                                  </div>
                                </td>

                                <td>
                                  <span
                                    className={`${styles.statusBadge} ${
                                      account.status === "ACTIVE"
                                        ? styles.statusActive
                                        : account.status === "UNVERIFIED"
                                          ? styles.statusUnverified
                                          : styles.statusDeactivated
                                    }`}
                                  >
                                    {accountStatusLabel(account.status)}
                                  </span>
                                </td>

                                <td>
                                  <span className={styles.cellMeta}>
                                    {formatDateTime(account.createdAt)}
                                  </span>
                                </td>

                                <td className={styles.actionsCol}>
                                  <div className={styles.rowActions}>
                                    <button
                                      type="button"
                                      className={styles.smallButton}
                                      onClick={() =>
                                        setRoleEditingUser(account)
                                      }
                                    >
                                      Edytuj role
                                    </button>
                                    <button
                                      type="button"
                                      className={styles.smallButton}
                                      onClick={() =>
                                        setSelectedUserId(account.id)
                                      }
                                    >
                                      Szczegóły
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
              </>
            )}

            {/* Paginacja */}
            {currentPagination && currentPagination.total > 0 && (
              <div className={styles.paginationBar}>
                <div className={styles.paginationInfo}>
                  Łącznie wyników: <strong>{currentPagination.total}</strong>
                  {listLoading && (
                    <span className={styles.refreshingHint}>
                      {" "}
                      · Odświeżanie...
                    </span>
                  )}
                </div>

                <div className={styles.paginationControls}>
                  <label className={styles.pageSizeLabel}>
                    Na stronie:
                    <select
                      className={styles.pageSizeSelect}
                      value={pageSize}
                      onChange={(event) => {
                        setPageSize(Number(event.target.value));
                        setPage(1);
                      }}
                    >
                      <option value={10}>10</option>
                      <option value={20}>20</option>
                      <option value={50}>50</option>
                    </select>
                  </label>

                  <button
                    type="button"
                    className={styles.pageButton}
                    disabled={page <= 1 || listLoading}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Poprzednia
                  </button>

                  <span className={styles.pageIndicator}>
                    Strona {currentPagination.page} z{" "}
                    {Math.max(1, currentPagination.totalPages)}
                  </span>

                  <button
                    type="button"
                    className={styles.pageButton}
                    disabled={
                      page >= currentPagination.totalPages || listLoading
                    }
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Następna
                  </button>
                </div>
              </div>
            )}
          </section>
        )}
      </main>

      <ParticipantDrawer
        userId={selectedUserId}
        currentAdminId={admin?.id}
        onClose={() => setSelectedUserId(null)}
        onSelectUser={(nextId) => setSelectedUserId(nextId)}
        onFilterTeacherTeams={handleFilterTeacherTeams}
        onEditRoles={(account) => setRoleEditingUser(account)}
        onUserUpdated={handleUserUpdated}
      />

      <RoleEditorModal
        user={roleEditingUser}
        currentAdminId={admin?.id}
        onClose={() => setRoleEditingUser(null)}
        onSaved={(updatedRoles) => {
          const editedName = roleEditingUser
            ? formatFullName(
                roleEditingUser.firstName,
                roleEditingUser.lastName,
                roleEditingUser.email ?? roleEditingUser.login ?? "użytkownika",
              )
            : "użytkownika";
          setRoleEditingUser(null);
          setUsersNotice(
            `Zaktualizowano role dla ${editedName}: ${updatedRoles.map(roleLabel).join(", ")}.`,
          );
          handleUserUpdated();
        }}
      />
    </div>
  );
}
