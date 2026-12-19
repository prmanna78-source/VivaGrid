import styles from './landing.module.css';

export function StudentPreviewSection() {
  return (
    <section id="student-view" className={styles.studentSection}>
      <div className={styles.studentInner}>
        <div className={styles.studentCopyCol}>
          <h2 className={styles.sectionTitle}>What a student sees.</h2>
          <p className={styles.sectionLead}>
            Students and examiners open their own page from a private link in the URL fragment,
            with no password or account.
          </p>
        </div>

        <div className={styles.phoneWrap}>
          <div className={styles.phoneSheet} aria-label="Outline of a student private page">
            <div className={styles.phoneTop}>
              <span className={styles.phoneBrand}>VivaGrid</span>
            </div>

            <h3 className={styles.phoneHeading}>Your viva</h3>

            <div className={styles.phoneOutlineBox}>
              <span className={styles.phoneOutlineRow}>Date and time</span>
              <span className={styles.phoneOutlineRow}>Room</span>
              <span className={styles.phoneOutlineRow}>Examiners</span>
            </div>

            <div className={styles.phoneActions}>
              <span className={styles.phoneActionCell}>Add to calendar</span>
              <span className={styles.phoneActionCell}>I can&apos;t make this</span>
            </div>

            <div className={styles.phoneNotice}>
              <span className={styles.phoneNoticeTitle}>Notice</span>
              <span className={styles.phoneBefore}>Before</span>
              <span className={`${styles.phoneAfter} marked-static`}>Now</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
