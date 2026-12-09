"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ApiError, apiJson } from "@/lib/koala-client";
import type { Edition } from "@/lib/koala-types";
import {
  OrganizerShell,
  organizerStatusLabel,
  useOrganizerAuth,
} from "../../../organizer-shell";
import { EditionForm } from "../../edition-form";
import styles from "../../../organizer.module.css";

export default function EditEditionPage() {
  return (
    <Suspense
      fallback={
        <main className={styles.loadingPage}>Ładowanie panelu organizatora...</main>
      }
    >
      <EditEditionContent />
    </Suspense>
  );
}

function EditEditionContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user, loading: authLoading, error: authError } = useOrganizerAuth();

  const [edition, setEdition] = useState<Edition | null>(null);
  const [loadingEdition, setLoadingEdition] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    if (!user || !params?.id) return;
    let active = true;

    apiJson<Edition>(`/api/editions/${params.id}`)
      .then((data) => {
        if (active) {
          setEdition(data);
          setLoadError("");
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
        setLoadError(err.message);
      })
      .finally(() => {
        if (active) setLoadingEdition(false);
      });

    return () => {
      active = false;
    };
  }, [user, params?.id, router]);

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

  return (
    <OrganizerShell user={user}>
      <div className={styles.headerRow}>
        <div>
          <p className={styles.sectionLabel}>Edycje konkursu</p>
          <h1 className={styles.title}>
            {edition ? `Edycja: ${edition.name}` : "Edycja edycji konkursu"}
          </h1>
          <p className={styles.subtitle}>
            Zaktualizuj nazwę, daty zapisów, zakończenie konkursu lub terminy
            etapów.
          </p>
        </div>

        <div className={styles.headerActions}>
          <Link href="/organizer/editions" className={styles.secondaryButton}>
            ← Powrót do listy
          </Link>
        </div>
      </div>

      {loadingEdition ? (
        <section className={styles.card}>
          <p className={styles.muted}>Ładowanie danych edycji...</p>
        </section>
      ) : loadError ? (
        <div role="alert" className={styles.errorBox}>
          {loadError}
        </div>
      ) : edition?.status === "FINISHED" ? (
        <section className={styles.card}>
          <div className={styles.notice}>
            Edycja <strong>{edition.name}</strong> ma status{" "}
            <strong>{organizerStatusLabel(edition.status)}</strong> i jest
            częścią archiwum — nie można jej już edytować.
          </div>
          <Link href="/organizer/editions" className={styles.secondaryButton}>
            Wróć do listy edycji
          </Link>
        </section>
      ) : edition ? (
        <section className={styles.card}>
          <EditionForm key={edition.id} mode="edit" edition={edition} />
        </section>
      ) : null}
    </OrganizerShell>
  );
}
