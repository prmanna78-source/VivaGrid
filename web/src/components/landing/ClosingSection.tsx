import { DemoButton } from '@/components/site/DemoButton';
import styles from './landing.module.css';

export function ClosingSection() {
  return (
    <section className={styles.closingSection}>
      <div className={styles.closingInner}>
        <h2 className={styles.closingHeadline}>
          Try it on a full round
        </h2>
        <p className={styles.closingLead}>
          You get your own demo round with made-up students. It’s deleted after 24 hours.
        </p>
        <DemoButton size="large" inlineStatus />
      </div>
    </section>
  );
}
