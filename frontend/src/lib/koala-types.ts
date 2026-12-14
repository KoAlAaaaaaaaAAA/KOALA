import type { UserRole } from "./rbac";

// Typy danych używane we frontendzie KOALA

// Podstawowe informacje o drużynie
export type TeamSummary = {
  id: string;
  name: string;
  categoryName: string;
  studentsCount: number;
};

// Kategoria wiekowa drużyny
export type TeamCategory = {
  id: string;
  name: string;
  minMembers: number;
  maxMembers: number;
};

// Dane ucznia
export type Student = {
  id: string;
  firstName: string;
  login: string;
};

// Szczegółowe informacje o drużynie
export type TeamDetails = TeamSummary & {
  minMembers: number;
  maxMembers: number;
  students: Student[];
};

// Dane logowania wygenerowane dla nowego ucznia
export type StudentCredentials = {
  student: Student;
  login: string;
  temporaryPassword: string;
};

// Zadanie konkursowe
export type StudentTask = {
  id: string;
  title: string;
  status: string;
};

// Profil ucznia
export type StudentProfile = {
  firstName: string;
  login: string;
  tasks?: StudentTask[];

  team: {
    name: string;
    schoolName: string;
    categoryName: string;

    members: Array<{
      id: string;
      firstName: string;
    }>;
  } | null;
};

// --- Panel administratora ---

export type Paginated<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type AccountStatus = "ACTIVE" | "UNVERIFIED" | "DEACTIVATED";

export type TeamAccountStatus = "ACTIVE" | "DEACTIVATED";

export type TeamStatus = "COMPLETE" | "INCOMPLETE" | "DEACTIVATED";

export type AdminCategory = {
  id: string;
  name: string;
  minMembers: number;
  maxMembers: number;
  teamsCount: number;
};

export type AdminSchoolRow = {
  schoolName: string;
  schoolCity: string;
  teachersCount: number;
  teamsCount: number;
  studentsCount: number;
};

export type EditionStatus = "DRAFT" | "ACTIVE" | "FINISHED";

/** Edycja konkursu przy drużynie (KOALA-17); null – drużyna bez edycji. */
export type AdminTeamEdition = {
  id: string;
  name: string;
  status: EditionStatus;
};

/** Edycja w filtrze panelu administratora (GET /api/admin/editions). */
export type AdminEdition = AdminTeamEdition & {
  teamsCount: number;
};

export type AdminTeacherTeam = {
  id: string;
  name: string;
  edition: AdminTeamEdition | null;
  categoryId: string;
  categoryName: string;
  studentsCount: number;
};

export type AdminTeacherRow = {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  schoolName: string;
  schoolCity: string;
  status: AccountStatus;
  emailVerifiedAt: string | null;
  deactivatedAt: string | null;
  deactivationReason: string | null;
  createdAt: string;
  teamsCount: number;
  studentsCount: number;
  teams: AdminTeacherTeam[];
};

export type AdminTeamStudent = {
  id: string;
  firstName: string;
  login: string;
  status: AccountStatus;
  mustChangePassword: boolean;
};

export type AdminTeamRow = {
  id: string;
  name: string;
  category: {
    id: string;
    name: string;
    minMembers: number;
    maxMembers: number;
  };
  studentsCount: number;
  status: TeamStatus;
  teacher: {
    id: string;
    firstName: string;
    lastName: string;
    email: string | null;
    schoolName: string;
    schoolCity: string;
    status: AccountStatus;
  };
  students: AdminTeamStudent[];
  edition: AdminTeamEdition | null;
  createdAt: string;
};

export type AdminUserDetails = {
  id: string;
  role: string;
  roles?: UserRole[];
  firstName: string;
  lastName: string;
  email: string | null;
  login: string | null;
  status: AccountStatus;
  mustChangePassword: boolean;
  emailVerifiedAt: string | null;
  deactivatedAt: string | null;
  deactivationReason: string | null;
  createdAt: string;
  school: { name: string; city: string } | null;
  teams: AdminTeacherTeam[];
  team: {
    id: string;
    name: string;
    categoryName: string;
    edition: AdminTeamEdition | null;
    teacher: {
      id: string;
      firstName: string;
      lastName: string;
      email: string | null;
    };
  } | null;
};

export type AdminUserListItem = {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  login: string | null;
  role: UserRole;
  roles?: UserRole[];
  status: AccountStatus;
  createdAt: string;
};

export type UpdateUserRolesPayload = {
  roles: UserRole[];
};

// --- Edycje konkursu (KOALA-17) ---

export type EditionStageKind =
  | "STAGE_I_SERIES_1"
  | "STAGE_I_SERIES_2"
  | "STAGE_II"
  | "STAGE_III";

export type EditionStage = {
  kind: EditionStageKind;
  name: string;
  startsAt: string | null;
  endsAt: string | null;
};

export type Edition = {
  id: string;
  name: string;
  status: EditionStatus;
  registrationStartsAt: string;
  registrationEndsAt: string;
  endsAt: string;
  activatedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  stages: EditionStage[];
};

export type EditionStagePayload = {
  kind: EditionStageKind;
  startsAt?: string | null;
  endsAt?: string | null;
};

export type CreateEditionPayload = {
  name: string;
  registrationStartsAt: string;
  registrationEndsAt: string;
  endsAt: string;
  stages?: EditionStagePayload[];
};

export type UpdateEditionPayload = Partial<CreateEditionPayload>;

// --- Zadania konkursowe (KOALA-18) ---

export type TaskType = "OPEN" | "SHORT_ANSWER";

export type TaskCategoryOption = {
  id: string;
  name: string;
};

export type TaskItem = {
  id: string;
  title: string;
  content: string;
  type: TaskType;
  maxPoints: number;
  answerKey?: string | null;
  published: boolean;
  edition: {
    id: string;
    name: string;
    status: EditionStatus;
  };
  stage: {
    id: string;
    kind: EditionStageKind;
    startsAt: string | null;
    endsAt: string | null;
  };
  category: TaskCategoryOption;
  createdAt: string;
  updatedAt: string;
};

export type PaginatedTasks = {
  items: TaskItem[];
  total: number;
  page: number;
  limit: number;
};

export type CreateTaskPayload = {
  title: string;
  content: string;
  type: TaskType;
  maxPoints: number;
  answerKey?: string | null;
  editionId?: string;
  stageKind: EditionStageKind;
  categoryId: string;
};

export type UpdateTaskPayload = Partial<CreateTaskPayload>;

// --- Zadania i wysyłki ucznia ---

export type TaskSubmissionStatus =
  | "NOT_SUBMITTED"
  | "SUBMITTED"
  | "GRADED"
  | "SUPERSEDED";

export type TaskSubmissionItem = {
  id: string;
  taskId: string;
  fileName: string | null;
  fileSize?: number | null;
  fileType?: string | null;
  fileUrl?: string | null;
  answerText?: string | null;
  status: TaskSubmissionStatus;
  submittedAt: string;
  submittedBy?: {
    id: string;
    firstName: string;
    login?: string | null;
  } | null;
  score?: number | null;
};

export type StudentTaskItem = TaskItem & {
  submissionStatus?: TaskSubmissionStatus;
  latestSubmission?: TaskSubmissionItem | null;
};