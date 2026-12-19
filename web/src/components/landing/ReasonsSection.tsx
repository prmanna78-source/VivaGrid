import styles from './landing.module.css';

const REASONS = [
  {
    title: 'No availability',
    detail: 'The student hasn’t said when they’re free.',
  },
  {
    title: 'No suitable examiner',
    detail: 'Only the student’s own guide covers the subject, or nobody does.',
  },
  {
    title: 'No shared free time',
    detail: 'No slot works for the student and two suitable examiners.',
  },
  {
    title: 'No room',
    detail: 'Everyone is free at the same time, but no room is open then.',
  },
  {
    title: 'Daily limits reached',
    detail: 'The examiners who could take it are full on those days.',
  },
];

export function ReasonsSection() {
  return (
    <section id="reasons" className={styles.sectionInk}>
      <div className={styles.reasonsInner}>
        <h2 className={styles.reasonsDisplay}>
          Why someone has no slot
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
