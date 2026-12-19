'use client';

import { useState } from 'react';
import { OctagonAlert } from 'lucide-react';
import styles from './landing.module.css';

interface RuleCase {
  number: string;
  rule: string;
  conflictLabel: string;
  sentence: string;
  badCells: Array<string>;
  roomClosed?: boolean;
  cells: Record<string, { student: string; examiners: string; struck?: boolean }>;
}

const RULES: Array<RuleCase> = [
  {
    number: '01',
    rule: 'One viva per student.',
    conflictLabel: 'Conflict: more than one viva',
    sentence: 'Ananya Sen has more than one viva.',
    badCells: ['10:00-A-101', '10:30-A-102'],
    cells: {
      '10:00-A-101': { student: '23CS012 Ananya Sen', examiners: 'Nair, Iyer' },
      '10:00-A-102': { student: '23CS019 Kiran Das', examiners: 'Patel, Roy' },
      '10:30-A-101': { student: '23CS027 Pooja Mehta', examiners: 'Rao, Roy' },
      '10:30-A-102': { student: '23CS012 Ananya Sen', examiners: 'Kaur, Roy' },
    },
  },
  {
    number: '02',
    rule: 'Two different examiners per viva.',
    conflictLabel: 'Conflict: same examiner twice',
    sentence: "Kiran Das's viva lists the same examiner twice.",
    badCells: ['10:00-A-102'],
    cells: {
      '10:00-A-101': { student: '23CS012 Ananya Sen', examiners: 'Nair, Iyer' },
      '10:00-A-102': { student: '23CS019 Kiran Das', examiners: 'Patel, Patel' },
      '10:30-A-101': { student: '23CS027 Pooja Mehta', examiners: 'Rao, Roy' },
      '10:30-A-102': { student: '23CS031 M. Khan', examiners: 'Kaur, Iyer' },
    },
  },
  {
    number: '03',
    rule: 'No student, examiner or room in two places in one slot.',
    conflictLabel: 'Conflict: examiner in two vivas',
    sentence: 'Dr. Nair is in two vivas on Tue 10:00.',
    badCells: ['10:00-A-101', '10:00-A-102'],
    cells: {
      '10:00-A-101': { student: '23CS012 Ananya Sen', examiners: 'Nair, Iyer' },
      '10:00-A-102': { student: '23CS019 Kiran Das', examiners: 'Nair, Roy' },
      '10:30-A-101': { student: '23CS027 Pooja Mehta', examiners: 'Rao, Roy' },
      '10:30-A-102': { student: '23CS031 M. Khan', examiners: 'Kaur, Patel' },
    },
  },
  {
    number: '04',
    rule: 'The guide never examines their own student.',
    conflictLabel: 'Conflict: student examined by guide',
    sentence: "Dr. Rao is Ishita Banerjee's guide and can't examine them.",
    badCells: ['10:30-A-101'],
    cells: {
      '10:00-A-101': { student: '23CS012 Ananya Sen', examiners: 'Nair, Iyer' },
      '10:00-A-102': { student: '23CS019 Kiran Das', examiners: 'Patel, Roy' },
      '10:30-A-101': { student: '23CS004 Ishita Banerjee', examiners: 'Rao, Iyer' },
      '10:30-A-102': { student: '23CS031 M. Khan', examiners: 'Kaur, Nair' },
    },
  },
  {
    number: '05',
    rule: 'Everyone and the room is available in that slot.',
    conflictLabel: 'Conflict: room closed',
    sentence: 'Room A-102 is closed on Tue 10:30.',
    badCells: ['10:30-A-102'],
    roomClosed: true,
    cells: {
      '10:00-A-101': { student: '23CS012 Ananya Sen', examiners: 'Nair, Iyer' },
      '10:00-A-102': { student: '23CS019 Kiran Das', examiners: 'Patel, Roy' },
      '10:30-A-101': { student: '23CS027 Pooja Mehta', examiners: 'Rao, Roy' },
      '10:30-A-102': { student: '23CS031 M. Khan', examiners: 'Kaur, Nair' },
    },
  },
  {
    number: '06',
    rule: 'No examiner is over their daily limit.',
    conflictLabel: 'Conflict: over daily limit',
    sentence: 'Dr. Kulkarni has 5 vivas on Tuesday, over the limit of 4.',
    badCells: ['10:30-A-102'],
    cells: {
      '10:00-A-101': { student: '23CS012 Ananya Sen', examiners: 'Nair, Iyer' },
      '10:00-A-102': { student: '23CS019 Kiran Das', examiners: 'Kulkarni, Roy' },
      '10:30-A-101': { student: '23CS027 Pooja Mehta', examiners: 'Rao, Roy' },
      '10:30-A-102': { student: '23CS031 M. Khan', examiners: 'Kulkarni, Kaur' },
    },
  },
  {
    number: '07',
    rule: "At least one examiner covers the student's subject, unless switched off.",
    conflictLabel: 'Conflict: no subject match',
    sentence: 'Neither examiner covers Robotics.',
    badCells: ['10:00-A-102'],
    cells: {
      '10:00-A-101': { student: '23CS012 Ananya Sen', examiners: 'Nair, Iyer' },
      '10:00-A-102': { student: '23CS104 Riya Verma', examiners: 'Patel, Roy' },
      '10:30-A-101': { student: '23CS027 Pooja Mehta', examiners: 'Rao, Roy' },
      '10:30-A-102': { student: '23CS031 M. Khan', examiners: 'Kaur, Iyer' },
    },
  },
  {
    number: '08',
    rule: 'Only active people and rooms are used.',
    conflictLabel: 'Conflict: student withdrawn',
    sentence: 'This student has withdrawn.',
    badCells: ['10:30-A-101'],
    cells: {
      '10:00-A-101': { student: '23CS012 Ananya Sen', examiners: 'Nair, Iyer' },
      '10:00-A-102': { student: '23CS019 Kiran Das', examiners: 'Patel, Roy' },
      '10:30-A-101': { student: '23CS041 Kabir Das', examiners: 'Rao, Roy', struck: true },
      '10:30-A-102': { student: '23CS031 M. Khan', examiners: 'Kaur, Iyer' },
    },
  },
];

const TIMES = ['10:00', '10:30'];
const ROOMS = ['A-101', 'A-102'];

export function RulesSection() {
  const [selected, setSelected] = useState(0);
  const current = RULES[selected];

  return (
    <section id="rules" className={styles.sectionSheet}>
      <div className={styles.sectionInner}>
        <div className={styles.rulesLayout}>
          <div>
            <div className={styles.rulesIntro}>
              <h2 className={styles.sectionTitle}>Eight hard rules, checked everywhere.</h2>
              <p className={styles.sectionLead}>
                One function checks every timetable after each solve, manual edit and restore.
                PostgreSQL also refuses double-booked students, rooms and examiners.
              </p>
            </div>

            <ol className={styles.rulesList}>
              {RULES.map((item, idx) => {
                const active = selected === idx;
                return (
                  <li key={item.number} className={styles.ruleRow}>
                    <button
                      type="button"
                      aria-pressed={active}
                      className={[styles.ruleButton, active ? styles.ruleButtonActive : '']
                        .filter(Boolean)
                        .join(' ')}
                      onMouseEnter={() => setSelected(idx)}
                      onFocus={() => setSelected(idx)}
                      onClick={() => setSelected(idx)}
                    >
                      <span className={styles.ruleNum}>{item.number}</span>
                      <span className={styles.ruleText}>{item.rule}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className={styles.rulePreview}>
            <div className={styles.rulePreviewHead}>
              <span className={styles.rulePreviewLabel}>{current.conflictLabel}</span>
              <span className={styles.rulePreviewSentence}>{current.sentence}</span>
            </div>

            <div className={styles.ruleMiniGrid}>
              <span className={styles.miniHeaderCorner}>IST</span>
              {ROOMS.map((room) => (
                <span key={room} className={styles.miniHeaderCell}>
                  {room}
                </span>
              ))}

              {TIMES.map((time) => (
                <div key={time} style={{ display: 'contents' }}>
                  <span className={styles.miniTimeCell}>{time}</span>
                  {ROOMS.map((room) => {
                    const key = `${time}-${room}`;
                    const cell = current.cells[key];
                    const isBad = current.badCells.includes(key);
                    return (
                      <div
                        key={key}
                        className={[
                          styles.miniSlotCell,
                          isBad ? styles.miniCellConflict : '',
                          current.roomClosed && isBad ? 'hatch' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        <span
                          className={[
                            styles.miniStudent,
                            cell.struck ? styles.miniStudentStruck : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                        >
                          {cell.student}
                        </span>
                        <span className={styles.miniMeta}>{cell.examiners}</span>
                        {isBad ? (
                          <span className={styles.miniConflictLine}>
                            <OctagonAlert size={13} strokeWidth={1.5} aria-hidden="true" />
                            <span>Rule {current.number}</span>
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            <p className={styles.ruleNote}>
              Select any rule to see the booking that breaks it.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
