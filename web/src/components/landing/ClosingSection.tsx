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
          One click creates a private demo round that lasts 24 hours.
        </p>
        <DemoButton size="large" inlineStatus />
      </div>
    </section>
  );
}
