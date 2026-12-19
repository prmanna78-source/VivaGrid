import styles from './landing.module.css';

export function StudentPreviewSection() {
  return (
    <section id="student-view" className={styles.studentSection}>
      <div className={styles.studentInner}>
        <div className={styles.studentCopyCol}>
          <h2 className={styles.sectionTitle}>What a student sees</h2>
          <p className={styles.sectionLead}>
            Students and examiners open their own page from a private link. There’s no account or password.
          </p>
        </div>

        <div className={styles.phoneSheet} aria-label="Example of a student private page">
          <div className={styles.phoneTop}>
            <span className={styles.phoneBrand}>VivaGrid</span>
            <span className={styles.phoneRound}>Winter project vivas</span>
          </div>

          <div className={styles.phonePersonSection}>
            <p className={styles.phonePerson}>23CS016 Sneha Pillai</p>
          </div>

          <div className={styles.phoneBlock}>
            <p className={styles.phoneSectionTitle}>Your viva</p>
            <div className={styles.phoneVivaDay}>Tue 22 Dec</div>
            <div className={styles.phoneVivaTime}>12:00 to 12:30 IST</div>
            <dl className={styles.phoneDetails}>
              <dt className={styles.phoneDetailLabel}>Room</dt>
              <dd className={styles.phoneDetailValue}>Lab 2</dd>
              <dt className={styles.phoneDetailLabel}>Examiners</dt>
              <dd className={styles.phoneDetailValue}>Kaur, Patel</dd>
            </dl>
            <div className={styles.phoneActions}>
              <span className={styles.phoneActionCell}>Copy calendar link</span>
              <span className={styles.phoneActionCell}>Download .ics</span>
              <span className={styles.phoneActionCell}>I can&apos;t make this</span>
            </div>
            <p className={styles.phoneCalendarNote}>
              Your calendar app may take hours to update. This page is always current.
            </p>
          </div>

          <div className={styles.phoneBlock}>
            <p className={styles.phoneSectionTitle}>Notices (1)</p>
            <dl className={styles.phoneNoticeList}>
              <div className={styles.phoneBefore}>
                <dt className={styles.phoneDetailLabel}>Before</dt>
                <dd className={styles.phoneBeforeValue}>11:30, Lab 5, Kulkarni and Iyer</dd>
              </div>
              <div className={`${styles.phoneAfter} marked-static`}>
                <dt className={styles.phoneDetailLabel}>Now</dt>
                <dd className={styles.phoneAfterValue}>12:00, Lab 2, Kaur and Patel</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}
