import type { ReactNode } from 'react';
import styles from './app.module.css';

export interface PageTitleProps {
  title: string;
  badge?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}

export function PageTitle({ title, badge, subtitle, actions }: PageTitleProps) {
  return (
    <div className={styles.pageTitleRow}>
      <div className={styles.pageTitleMain}>
        <h1 className={styles.pageTitle}>{title}</h1>
        {badge}
        {subtitle ? <span className={styles.pageTitleSub}>{subtitle}</span> : null}
      </div>
      {actions ? <div className={styles.pageTitleActions}>{actions}</div> : null}
    </div>
  );
}
