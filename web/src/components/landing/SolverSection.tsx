import styles from './landing.module.css';

interface BenchmarkRow {
  students: number;
  timeS: number;
  placed: string;
  proven: boolean;
}

const BENCHMARK: Array<BenchmarkRow> = [
  { students: 30, timeS: 0.9, placed: '28 of 30 placed', proven: true },
  { students: 60, timeS: 10.2, placed: '60 of 60 placed', proven: false },
  { students: 100, timeS: 10.8, placed: '100 of 100 placed', proven: false },
  { students: 150, timeS: 11.7, placed: '150 of 150 placed', proven: false },
];

const GOALS = [
  {
    name: 'Fairest',
    desc: 'The more vivas an examiner has, the more the next one costs. So no one ends up with most of the work.',
  },
  {
    name: 'Fewest examiner days',
    desc: 'Examiners come in on as few days as possible. If two timetables tie, the fairer one wins.',
  },
  {
    name: 'Finish earliest',
    desc: 'Vivas go as early in the round as they can. If two timetables tie, the fairer one wins.',
  },
];

export function SolverSection() {
  return (
    <section id="solver" className={styles.section}>
      <div className={styles.sectionInner}>
        <div className={styles.solverTop}>
          <h2 className={styles.sectionTitle}>It gets 10 seconds to solve</h2>
          <p className={styles.sectionLead}>
            The CP-SAT solver places as many students as possible first, then works on one goal
            within 10 seconds. It handles up to 150 students, 40 examiners, 10 rooms and 100 slots.
          </p>
        </div>

        <div className={styles.benchSheet}>
          <div className={styles.benchHeaderRow}>
            <span>Round size</span>
            <span>Solve time against the 10 s limit</span>
            <span style={{ textAlign: 'right' }}>Time</span>
            <span>Outcome</span>
          </div>

          {BENCHMARK.map((row, idx) => {
            const pct = Math.min(100, Math.round((row.timeS / 12.5) * 100));
            return (
              <div key={row.students} className={styles.benchRow}>
                <div className={styles.benchSize}>
                  <span className={styles.benchStudents}>{row.students} students</span>
                  <span className={styles.benchPlaced}>{row.placed}</span>
                </div>

                <div className={styles.benchTrack}>
                  <div className={styles.benchLimitLine} aria-hidden="true">
                    {idx === 0 ? <span className={styles.benchLimitTag}>10 s limit</span> : null}
                  </div>
                  <div
                    className={[styles.benchBar, row.proven ? '' : styles.benchBarCapped]
                      .filter(Boolean)
                      .join(' ')}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <span className={styles.benchTime}>{row.timeS.toFixed(1)} s</span>
                <span className={styles.benchStatus}>
                  {row.proven ? 'Proven best' : 'Best found in time'}
                </span>
              </div>
            );
          })}
        </div>

        <div className={styles.goalsRow}>
          {GOALS.map((goal) => (
            <div key={goal.name} className={styles.goalCol}>
              <h3 className={styles.goalName}>{goal.name}</h3>
              <p className={styles.goalDesc}>{goal.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
