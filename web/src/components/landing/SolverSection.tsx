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
    desc: 'Each extra viva for an examiner costs more than the last, spreading load evenly across the department.',
  },
  {
    name: 'Fewest examiner days',
    desc: 'Examiners come in on as few days as possible, with fairness breaking ties.',
  },
  {
    name: 'Finish earliest',
    desc: 'Vivas sit as early in the round as possible, with fairness breaking ties.',
  },
];

export function SolverSection() {
  return (
    <section id="solver" className={styles.section}>
      <div className={styles.sectionInner}>
        <div className={styles.solverTop}>
          <h2 className={styles.sectionTitle}>Ten-second solver, with stated limits.</h2>
          <p className={styles.sectionLead}>
            OR-Tools CP-SAT runs in stages: place as many students as possible first, then optimise
            for one goal. Rounds cap at 150 students, 40 examiners, 10 rooms and 100 slots.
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

          <p className={styles.benchCaption}>
            Measured with the benchmark script using a 10 s solver budget per round. Larger rounds
            return the best valid timetable found before the clock stops rather than a mathematical
            proof.
          </p>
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
