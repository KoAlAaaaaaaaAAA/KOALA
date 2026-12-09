"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDateTime } from "@/app/admin/admin-helpers";
import { ApiError, apiJson } from "@/lib/koala-client";
import type { Edition } from "@/lib/koala-types";
import {
  OrganizerShell,
  organizerStatusLabel,
  useOrganizerAuth,
} from "./organizer-shell";
import styles from "./organizer.module.css";

export default function OrganizerDashboardPage() {
  const router = useRouter();
  const { user, loading: authLoading, error: authError } = useOrganizerAuth();

  const [editions, setEditions] = useState<Edition[]>([]);
  const [loadingEditions, setLoadingEditions] = useState(true);
  const [editionsError, setEditionsError] = useState("");

  useEffect(() => {
    if (!user) return;
    let active = true;

    apiJson<Edition[]>("/api/editions")
      .then((data) => {
        if (active) {
          setEditions(Array.isArray(data) ? data : []);
          setEditionsError("");
        }
      })
      .catch((err: Error) => {
        if (!active) return;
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
        setEditionsError(err.message);
      })
      .finally(() => {
        if (active) setLoadingEditions(false);
      });

    return () => {
      active = false;
    };
  }, [user, router]);

  if (authLoading) {
    return (
      <main className={styles.loadingPage}>Ładowanie panelu organizatora...</main>
    );
  }

  if (authError || !user) {
    return (
      <main className={styles.loadingPage}>
        {authError || "Brak dostępu do panelu organizatora."}
      </main>
    );
  }

  const activeEdition = editions.find((e) => e.status === "ACTIVE") ?? null;
  const draftCount = editions.filter((e) => e.status === "DRAFT").length;
  const finishedCount = editions.filter((e) => e.status === "FINISHED").length;

  return (
    <OrganizerShell user={user}>
      <div className={styles.headerRow}>
        <div>
          <p className={styles.sectionLabel}>Panel organizatora</p>
          <h1 className={styles.title}>
            Witaj, {user.firstName || user.email}
          </h1>
          <p className={styles.subtitle}>
            Zarządzaj edycjami konkursu KOALA, harmonogramem etapów oraz
            przełączaniem aktywnej edycji.
          </p>
        </div>

        <div className={styles.headerActions}>
          <Link href="/organizer/editions/new" className={styles.primaryButton}>
            + Nowa edycja
          </Link>
        </div>
      </div>

      {editionsError && (
        <div role="alert" className={styles.errorBox}>
          {editionsError}
        </div>
      )}

      <section className={styles.statsGrid} aria-label="Podsumowanie edycji">
        <Link href="/organizer/editions" className={styles.statCard}>
          <span className={styles.statLabel}>Wszystkie edycje</span>
          <span className={styles.statValue}>
            {loadingEditions ? "—" : editions.length}
          </span>
          <span className={styles.statHint}>Zobacz listę edycji →</span>
        </Link>

        <Link
          href="/organizer/editions?status=ACTIVE"
          className={styles.statCard}
        >
          <span className={styles.statLabel}>Aktywna edycja</span>
          <span className={styles.statValue}>
            {loadingEditions ? "—" : activeEdition ? "1" : "0"}
          </span>
          <span className={styles.statHint}>
            {activeEdition ? activeEdition.name : "Brak aktywnej edycji"}
          </span>
        </Link>

        <Link
          href="/organizer/editions?status=DRAFT"
          className={styles.statCard}
        >
          <span className={styles.statLabel}>Szkice</span>
          <span className={styles.statValue}>
            {loadingEditions ? "—" : draftCount}
          </span>
          <span className={styles.statHint}>Gotowe do edycji i aktywacji</span>
        </Link>

        <Link
          href="/organizer/editions?status=FINISHED"
          className={styles.statCard}
        >
          <span className={styles.statLabel}>Zakończone (archiwum)</span>
          <span className={styles.statValue}>
            {loadingEditions ? "—" : finishedCount}
          </span>
          <span className={styles.statHint}>Dane historyczne</span>
        </Link>
      </section>

      {loadingEditions ? (
        <section className={styles.card}>
          <p className={styles.muted}>Ładowanie informacji o edycjach...</p>
        </section>
      ) : activeEdition ? (
        <section className={`${styles.card} ${styles.activeCard}`}>
          <div className={styles.cardTopRow}>
            <div>
              <p className={styles.sectionLabel}>Bieżąca edycja konkursu</p>
              <h2>{activeEdition.name}</h2>
            </div>
            <span className={`${styles.statusBadge} ${styles.statusActive}`}>
              {organizerStatusLabel(activeEdition.status)}
            </span>
          </div>

          <div className={styles.metaGrid}>
            <div>
              <p className={styles.metaLabel}>Start zapisów</p>
              <p className={styles.metaValue}>
                {formatDateTime(activeEdition.registrationStartsAt)}
              </p>
            </div>
            <div>
              <p className={styles.metaLabel}>Koniec zapisów</p>
              <p className={styles.metaValue}>
                {formatDateTime(activeEdition.registrationEndsAt)}
              </p>
            </div>
            <div>
              <p className={styles.metaLabel}>Zakończenie konkursu</p>
              <p className={styles.metaValue}>
                {formatDateTime(activeEdition.endsAt)}
              </p>
            </div>
            <div>
              <p className={styles.metaLabel}>Aktywowano</p>
              <p className={styles.metaValue}>
                {formatDateTime(activeEdition.activatedAt)}
              </p>
            </div>
          </div>

          {activeEdition.stages.length > 0 && (
            <>
              <p className={styles.metaLabel}>Harmonogram etapów</p>
              <div className={styles.stagesGrid}>
                {activeEdition.stages.map((stage) => (
                  <div key={stage.kind} className={styles.stageBox}>
                    <p className={styles.stageName}>{stage.name}</p>
                    <p className={styles.stageDates}>
                      Od: {formatDateTime(stage.startsAt)}
                      <br />
                      Do: {formatDateTime(stage.endsAt)}
                    </p>
                  </div>
                ))}
              </div>
            </>
          )}

          <div className={styles.formActions} style={{ marginTop: 20 }}>
            <Link
              href={`/organizer/editions/${activeEdition.id}/edit`}
              className={styles.secondaryButton}
            >
              Edytuj harmonogram
            </Link>
            <Link href="/organizer/editions" className={styles.secondaryButton}>
              Zarządzaj edycjami
            </Link>
          </div>
        </section>
      ) : (
        <section className={styles.card}>
          <h2>Brak aktywnej edycji konkursu</h2>
          <p className={styles.muted}>
            Obecnie żadna edycja nie ma statusu „Aktywna”. Utwórz nowy szkic lub
            aktywuj istniejącą edycję na liście edycji.
          </p>
          <div className={styles.formActions} style={{ marginTop: 16 }}>
            <Link
              href="/organizer/editions/new"
              className={styles.primaryButton}
            >
              + Utwórz nową edycję
            </Link>
            <Link href="/organizer/editions" className={styles.secondaryButton}>
              Przejdź do listy edycji
            </Link>
          </div>
        </section>
      )}

      <section className={styles.grid}>
        <article className={styles.card}>
          <h2>Zarządzanie edycjami</h2>
          <p className={styles.muted}>
            Przeglądaj bieżącą edycję, szkice oraz archiwum z poprzednich lat.
            Aktywacja nowej edycji automatycznie archiwizuje poprzednią bez
            usuwania danych.
          </p>
          <div style={{ marginTop: 18 }}>
            <Link href="/organizer/editions" className={styles.secondaryButton}>
              Lista edycji konkursu
            </Link>
          </div>
        </article>

        <article className={styles.card}>
          <h2>Nowa edycja konkursu</h2>
          <p className={styles.muted}>
            Zdefiniuj nazwę edycji (np. KOALA 2027), daty zapisów, datę
            zakończenia konkursu oraz terminy poszczególnych etapów.
          </p>
          <div style={{ marginTop: 18 }}>
            <Link
              href="/organizer/editions/new"
              className={styles.primaryButton}
            >
              Utwórz nową edycję
            </Link>
          </div>
        </article>
      </section>
    </OrganizerShell>
  );
}
