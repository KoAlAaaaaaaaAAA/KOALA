"use client";

import Link from "next/link";
import { OrganizerShell, useOrganizerAuth } from "../../organizer-shell";
import { EditionForm } from "../edition-form";
import styles from "../../organizer.module.css";

export default function NewEditionPage() {
  const { user, loading, error } = useOrganizerAuth();

  if (loading) {
    return (
      <main className={styles.loadingPage}>Ładowanie formularza edycji...</main>
    );
  }

  if (error || !user) {
    return (
      <main className={styles.loadingPage}>
        {error || "Brak dostępu do panelu organizatora."}
      </main>
    );
  }

  return (
    <OrganizerShell user={user}>
      <div className={styles.headerRow}>
        <div>
          <p className={styles.sectionLabel}>Edycje konkursu</p>
          <h1 className={styles.title}>Nowa edycja konkursu</h1>
          <p className={styles.subtitle}>
            Określ nazwę, ramy czasowe zapisów oraz harmonogram etapów nowej
            edycji.
          </p>
        </div>

        <div className={styles.headerActions}>
          <Link href="/organizer/editions" className={styles.secondaryButton}>
            ← Powrót do listy
          </Link>
        </div>
      </div>

      <section className={styles.card}>
        <EditionForm mode="create" />
      </section>
    </OrganizerShell>
  );
}
