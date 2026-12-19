import styles from './landing.module.css';

const RULES = [
  'One viva per student.',
  'Two different examiners per viva.',
  'No student, examiner or room in two places in one slot.',
  'The guide never examines their own student.',
  'Everyone and the room is available in that slot.',
  'No examiner is over their daily limit.',
  "At least one examiner covers the student's subject, unless switched off.",
  'Only active people and rooms are used.',
];

export function RulesSection() {
  return (
    <section id="rules" className={styles.sectionSheet}>
      <div className={styles.sectionInner}>
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>Eight hard rules, checked everywhere.</h2>
          <p className={styles.sectionLead}>
            One check runs after every solve, manual edit and restore, and the database refuses
            double bookings.
          </p>
        </div>

        <ol className={styles.rulesGridList}>
          {RULES.map((rule, idx) => (
            <li key={rule} className={styles.ruleGridItem}>
              <span className={styles.ruleNum}>0{idx + 1}</span>
              <span className={styles.ruleText}>{rule}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
