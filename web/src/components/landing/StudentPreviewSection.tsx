'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import styles from './landing.module.css';

export function StudentPreviewSection() {
  const [showRequestHint, setShowRequestHint] = useState(false);
  const [calendarCopied, setCalendarCopied] = useState(false);

  return (
    <section id="student-view" className={styles.sectionSheet}>
      <div className={styles.sectionInner}>
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>What a student sees.</h2>
          <p className={styles.sectionLead}>
            Each student and examiner opens their own phone-width page through a private link,
            without a password or account.
          </p>
        </div>

        <div className={styles.studentLayout}>
          <div className={styles.phoneSheet} aria-label="Example student private page">
            <div className={styles.phoneTop}>
              <span className={styles.phoneBrand}>VivaGrid</span>
              <span className={styles.miniMeta}>Example private page</span>
            </div>

            <div>
              <h3 className={styles.phoneName}>Sneha Pillai</h3>
              <span className={styles.miniMeta}>Your viva</span>
            </div>

            <div className={styles.phoneVivaBox}>
              <span className={styles.phoneDateBig}>Tue 22 Dec</span>
              <span className={styles.phoneTime}>15:30 to 16:00 IST</span>
              <span className={styles.miniMeta}>Room Lab 2</span>
              <span className={styles.miniMeta}>Examiners Dr. Harpreet Kaur, Dr. Meera Nair</span>
            </div>

            <div className={styles.phoneActions}>
              <Button
                variant="secondary"
                size="large"
                onClick={() => setCalendarCopied((copied) => !copied)}
              >
                {calendarCopied ? 'Feed link copied' : 'Add to calendar'}
              </Button>
              <Button
                variant="secondary"
                size="large"
                onClick={() => setShowRequestHint((open) => !open)}
              >
                I can&apos;t make this
              </Button>
            </div>

            {showRequestHint ? (
              <p className={styles.phoneRequestNote}>
                This removes the slot from your availability and tells the coordinator. Your viva
                does not move until the coordinator repairs the timetable.
              </p>
            ) : null}

            <div className={styles.phoneNotice}>
              <div>
                <Chip tone="marked">New notice</Chip>
              </div>
              <p className={styles.miniStudent}>Your viva moved.</p>
              <p className={styles.phoneBefore}>Before: Tue 22 Dec, 15:00, Lab 5</p>
              <p className={`${styles.phoneAfter} marked-static`}>
                Now: Tue 22 Dec, 15:30, Lab 2
              </p>
            </div>
          </div>

          <div className={styles.studentCopy}>
            <ul className={styles.studentBullets}>
              <li>
                <strong>Private links stay out of logs.</strong> The personal token sits after the
                hash in the URL fragment, so browsers never send it in page requests.
              </li>
              <li>
                <strong>Subscribable calendar feed.</strong> Every student viva keeps one stable
                calendar identifier, so a repaired time updates the existing entry instead of
                creating a duplicate.
              </li>
              <li>
                <strong>One-tap reschedule requests.</strong> Saying you cannot make a slot removes
                it from your availability and queues a request for the coordinator to repair.
              </li>
              <li>
                <strong>Only affected people hear about changes.</strong> Notices carry the exact
                before and after slot, room and examiners.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
