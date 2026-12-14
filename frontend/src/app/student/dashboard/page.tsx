"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ApiError, apiJson } from "@/lib/koala-client";
import type { StudentProfile } from "@/lib/koala-types";
import { LogoutButton } from "@/components/logout-button";
import s from "@/app/management.module.css";

export default function StudentDashboardPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    apiJson<StudentProfile>("/api/student/me")
      .then((data) => { if (active) setProfile(data); })
      .catch((err: Error) => {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          router.replace("/student/login");
          return;
        }
        if (err instanceof ApiError && err.status === 403 && err.code === "ACCOUNT_DEACTIVATED") {
          router.replace("/student/login?reason=deactivated");
          return;
        }
        if (err instanceof ApiError && err.status === 403 && err.code === "PASSWORD_CHANGE_REQUIRED") {
          router.replace("/student/set-password");
          return;
        }
        setError(err.message);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [router]);

  return <div className={s.page}>
    <header className={s.nav}>
      <Link href="/student/dashboard" className={s.logo}>KOALA</Link>
      <nav className={s.navLinks} aria-label="Nawigacja ucznia">
        <Link href="/student/tasks">Zadania</Link>
        <span className={s.muted}>Ranking (wkrótce)</span>
        <Link href="/student/dashboard">Moja drużyna</Link>
        <Link href="/student/change-password">Zmień hasło</Link>
        <LogoutButton kind="student" className={s.logoutButton} onError={setError} />
      </nav>
    </header>
    <main className={s.main}>
      <div className={s.eyebrow}>Panel ucznia</div>
      <h1 className={s.title}>Moja drużyna</h1>
      {loading && <p>Ładowanie danych...</p>}
      {error && <div role="alert" className={s.error}>{error} <Link href="/student/login">Przejdź do logowania</Link></div>}
      {profile && <div className={s.columns} style={{ marginTop: 24 }}>
        <section className={s.card}>
          <h2>Skład drużyny</h2>
          {!profile.team ? (
            <p className={s.muted}>Nie jesteś aktualnie przypisany do żadnej drużyny.</p>
          ) : profile.team.members.length === 0 ? (
            <p className={s.muted}>Brak członków w danych z API.</p>
          ) : (
            profile.team.members.map((member) => <div key={member.id} className={s.member}>{member.firstName}</div>)
          )}
          <h2 style={{ marginTop: 24 }}>Zadania</h2>
          <p className={s.muted}>
            Przeglądaj zadania udostępnione dla aktualnego etapu konkursu i
            przesyłaj rozwiązania swojej drużyny.
          </p>
          <div style={{ marginTop: 12, marginBottom: 16 }}>
            <Link href="/student/tasks" className={s.button}>
              Przejdź do zadań
            </Link>
          </div>
          {profile.tasks && profile.tasks.length > 0 && profile.tasks.map((task) => (
            <div key={task.id} className={s.member}>
              <Link href={`/student/tasks/${task.id}`}>
                <strong>{task.title}</strong>
              </Link>
              <div className={s.muted}>Status: {task.status}</div>
            </div>
          ))}
        </section>
        <aside className={s.card}>
          <p className={s.label}>Twoja drużyna</p>
          <h2>{profile.team?.name ?? "Brak drużyny"}</h2>
          {profile.team && <>
            <p className={s.label}>Szkoła</p><p className={s.value}>{profile.team.schoolName}</p>
            <p className={s.label}>Kategoria</p><p className={s.value}>{profile.team.categoryName}</p>
          </>}
          <p className={s.label}>Zalogowano jako</p><p className={s.value}>{profile.firstName} ({profile.login})</p>
        </aside>
      </div>}
    </main>
  </div>;
}