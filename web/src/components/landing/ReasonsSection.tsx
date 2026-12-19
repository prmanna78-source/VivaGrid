import styles from './landing.module.css';

const REASONS = [
  {
    title: 'No availability',
    detail: 'The student has not entered any free slots.',
  },
  {
    title: 'No suitable examiner',
    detail: 'No active examiner besides the guide covers the subject.',
  },
  {
    title: 'No shared free time',
    detail: 'Two suitable examiners are never free when the student is.',
  },
  {
    title: 'No room',
    detail: 'Examiners and the student are free, but no room is open then.',
  },
  {
    title: 'Daily limits reached',
    detail: 'Suitable examiners have reached their daily limit.',
  },
];

export function ReasonsSection() {
  return (
    <section id="reasons" className={styles.sectionInk}>
      <div className={styles.reasonsInner}>
        <h2 className={styles.reasonsDisplay}>
          If a student can&apos;t be placed, you see why.
        </h2>

        <dl className={styles.reasonsFactsRow}>
          {REASONS.map((item) => (
            <div key={item.title} className={styles.reasonsFactCell}>
              <dt className={styles.reasonsFactLabel}>{item.title}</dt>
              <dd className={styles.reasonsFactValue}>{item.detail}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
