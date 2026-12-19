import { DemoButton } from '@/components/site/DemoButton';
import styles from './landing.module.css';

export function ClosingSection() {
  return (
    <section className={styles.closingSection}>
      <div className={styles.closingInner}>
        <h2 className={styles.closingHeadline}>
          See a full round and test a repair yourself.
        </h2>
        <p className={styles.closingLead}>
          One click opens an example round with a solved timetable, real conflicts to trigger and
          a 24-hour demo round of your own.
        </p>
        <DemoButton size="large" inlineStatus />
      </div>
    </section>
  );
}
