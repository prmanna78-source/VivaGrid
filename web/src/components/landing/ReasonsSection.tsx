import styles from './landing.module.css';

export function ReasonsSection() {
  return (
    <section id="reasons" className={styles.section}>
      <div className={styles.sectionInner}>
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>Every unplaced student gets a real reason.</h2>
          <p className={styles.sectionLead}>
            When the solver cannot place someone, a separate pass checks the final timetable and
            names the exact bottleneck and facts behind it.
          </p>
        </div>

        <article className={styles.reasonCard} aria-label="Example unscheduled student reason">
          <div className={styles.reasonMain}>
            <div>
              <p className={styles.reasonStudent}>23CS104 Riya Verma (Example)</p>
              <p className={styles.reasonCode}>Reason code: NO_COMMON_SLOT</p>
            </div>
            <p className={styles.reasonSentence}>
              Two suitable examiners are never free when Riya Verma is. Closest: Tue 10:00, where
              only Dr. Suresh Iyer is free.
            </p>
          </div>

          <div className={styles.reasonFacts}>
            <h3 className={styles.factsHeading}>Facts checked</h3>
            <dl className={styles.factsList}>
              <dt className={styles.factsTerm}>Subject</dt>
              <dd className={styles.factsDetail}>Robotics</dd>

              <dt className={styles.factsTerm}>Guide</dt>
              <dd className={styles.factsDetail}>Dr. Meera Nair (cannot examine Riya)</dd>

              <dt className={styles.factsTerm}>Riya free</dt>
              <dd className={styles.factsDetail}>Tue 10:00, Tue 14:00, Wed 11:00</dd>

              <dt className={styles.factsTerm}>Tue 10:00</dt>
              <dd className={styles.factsDetail}>Dr. Suresh Iyer free (1 of 2 examiners needed)</dd>

              <dt className={styles.factsTerm}>Tue 14:00</dt>
              <dd className={styles.factsDetail}>No suitable examiner free</dd>

              <dt className={styles.factsTerm}>Wed 11:00</dt>
              <dd className={styles.factsDetail}>No suitable examiner free</dd>
            </dl>
          </div>
        </article>
      </div>
    </section>
  );
}
