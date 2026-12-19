import styles from './landing.module.css';

export function ReasonsSection() {
  return (
    <section id="reasons" className={styles.sectionInk}>
      <div className={styles.reasonsInner}>
        <p className={styles.reasonsWho}>23CS104 Riya Verma, Example</p>
        <h2 className={styles.reasonsDisplay}>
          Two suitable examiners are never free when Riya Verma is. Closest: Tue 10:00, where only
          Dr. Suresh Iyer is free.
        </h2>

        <dl className={styles.reasonsFactsRow}>
          <div className={styles.reasonsFactCell}>
            <dt className={styles.reasonsFactLabel}>Subject</dt>
            <dd className={styles.reasonsFactValue}>Robotics</dd>
          </div>
          <div className={styles.reasonsFactCell}>
            <dt className={styles.reasonsFactLabel}>Guide</dt>
            <dd className={styles.reasonsFactValue}>Dr. Meera Nair cannot examine Riya</dd>
          </div>
          <div className={styles.reasonsFactCell}>
            <dt className={styles.reasonsFactLabel}>Riya free</dt>
            <dd className={styles.reasonsFactValue}>Tue 10:00, Tue 14:00, Wed 11:00</dd>
          </div>
          <div className={styles.reasonsFactCell}>
            <dt className={styles.reasonsFactLabel}>Tue 10:00</dt>
            <dd className={styles.reasonsFactValue}>Only Dr. Suresh Iyer is free</dd>
          </div>
          <div className={styles.reasonsFactCell}>
            <dt className={styles.reasonsFactLabel}>Tue 14:00 and Wed 11:00</dt>
            <dd className={styles.reasonsFactValue}>No suitable examiner free</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
