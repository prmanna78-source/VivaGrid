'use client';

import { AlertTriangle, CalendarClock, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { Button, Chip, Empty } from '@/components/ui';
import type { Examiner, Room, Student } from '@/lib/api/types';
import styles from './people.module.css';

interface StudentTableProps {
  students: Array<Student>;
  examinersById: Map<number, Examiner>;
  showInactive: boolean;
  hasExaminers: boolean;
  onAdd: () => void;
  onEdit: (student: Student) => void;
  onAvailability: (student: Student) => void;
  onToggleActive: (student: Student) => void;
}

export function StudentTable({
  students,
  examinersById,
  showInactive,
  hasExaminers,
  onAdd,
  onEdit,
  onAvailability,
  onToggleActive,
}: StudentTableProps) {
  if (students.length === 0) {
    return (
      <Empty
        title={showInactive ? 'No students match this view.' : 'No students yet.'}
        description={
          hasExaminers
            ? 'Add students one by one or import a CSV file.'
            : 'Add at least one examiner first so each student can have a guide.'
        }
        actions={
          hasExaminers ? (
            <Button variant="primary" onClick={onAdd}>
              Add student
            </Button>
          ) : undefined
        }
      />
    );
  }

  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Code</th>
            <th scope="col">Name</th>
            <th scope="col">Subject</th>
            <th scope="col">Guide</th>
            <th scope="col">Contact</th>
            <th scope="col">Availability</th>
            <th scope="col" className={styles.actionsCell}>
              Actions
            </th>
          </tr>
        </thead>
        <tbody>
          {students.map((student) => {
            const guide = examinersById.get(student.guide_id);
            return (
              <tr
                key={student.id}
                className={student.active ? undefined : styles.rowInactive}
              >
                <td className={styles.codeCell}>{student.code}</td>
                <td className={styles.nameCell}>
                  <span>{student.name}</span>
                  {!student.active ? (
                    <>
                      {' '}
                      <Chip tone="neutral">Removed</Chip>
                    </>
                  ) : null}
                </td>
                <td>
                  <div>{student.subject}</div>
                  {student.active && !student.subject_covered ? (
                    <div className={styles.warningText}>
                      <AlertTriangle size={14} strokeWidth={1.75} aria-hidden="true" />
                      <span>No examiner covers this</span>
                    </div>
                  ) : null}
                </td>
                <td>
                  {guide ? (
                    <span>
                      {guide.name}{' '}
                      <span className={styles.muted}>({guide.code})</span>
                    </span>
                  ) : (
                    <span className={styles.muted}>Unknown guide</span>
                  )}
                </td>
                <td>
                  <div className={styles.contactStack}>
                    <span>{student.email ?? 'No email'}</span>
                    {student.phone ? <span>{student.phone}</span> : null}
                  </div>
                </td>
                <td>
                  {student.submitted_at ? (
                  <span className={styles.submittedText}>Submitted</span>
                  ) : (
                    <Chip tone="neutral">Not set</Chip>
                  )}
                </td>
                <td className={styles.actionsCell}>
                  <div className={styles.rowActions}>
                    <Button
                      variant="quiet"
                      size="compact"
                      onClick={() => onAvailability(student)}
                    >
                      <CalendarClock size={14} strokeWidth={1.5} aria-hidden="true" />
                      <span>Times</span>
                    </Button>
                    <Button
                      variant="quiet"
                      size="compact"
                      onClick={() => onEdit(student)}
                    >
                      <Pencil size={14} strokeWidth={1.5} aria-hidden="true" />
                      <span>Edit</span>
                    </Button>
                    <Button
                      variant="quiet"
                      size="compact"
                      onClick={() => onToggleActive(student)}
                    >
                      {student.active ? (
                        <>
                          <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />
                          <span>Remove</span>
                        </>
                      ) : (
                        <>
                          <RotateCcw size={14} strokeWidth={1.5} aria-hidden="true" />
                          <span>Restore</span>
                        </>
                      )}
                    </Button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

interface ExaminerTableProps {
  examiners: Array<Examiner>;
  defaultDailyLimit: number;
  showInactive: boolean;
  onAdd: () => void;
  onEdit: (examiner: Examiner) => void;
  onAvailability: (examiner: Examiner) => void;
  onToggleActive: (examiner: Examiner) => void;
}

export function ExaminerTable({
  examiners,
  defaultDailyLimit,
  showInactive,
  onAdd,
  onEdit,
  onAvailability,
  onToggleActive,
}: ExaminerTableProps) {
  if (examiners.length === 0) {
    return (
      <Empty
        title={showInactive ? 'No examiners match this view.' : 'No examiners yet.'}
        description="Add examiners one by one or import a CSV file."
        actions={
          <Button variant="primary" onClick={onAdd}>
            Add examiner
          </Button>
        }
      />
    );
  }

  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Code</th>
            <th scope="col">Name</th>
            <th scope="col">Subjects</th>
            <th scope="col">Daily limit</th>
            <th scope="col">Contact</th>
            <th scope="col">Availability</th>
            <th scope="col" className={styles.actionsCell}>
              Actions
            </th>
          </tr>
        </thead>
        <tbody>
          {examiners.map((examiner) => (
            <tr
              key={examiner.id}
              className={examiner.active ? undefined : styles.rowInactive}
            >
              <td className={styles.codeCell}>{examiner.code}</td>
              <td className={styles.nameCell}>
                <span>{examiner.name}</span>
                {!examiner.active ? (
                  <>
                    {' '}
                    <Chip tone="neutral">Removed</Chip>
                  </>
                ) : null}
              </td>
              <td>
                <div className={styles.subjectList}>
                  {examiner.subjects.map((subject) => (
                    <Chip key={subject} tone="neutral">
                      {subject}
                    </Chip>
                  ))}
                </div>
              </td>
              <td className={styles.dataCell}>
                {examiner.daily_limit !== null && examiner.daily_limit !== undefined ? (
                  <span>{examiner.daily_limit} per day</span>
                ) : (
                  <span className={styles.muted}>Round default ({defaultDailyLimit})</span>
                )}
              </td>
              <td>
                <div className={styles.contactStack}>
                  <span>{examiner.email ?? 'No email'}</span>
                  {examiner.phone ? <span>{examiner.phone}</span> : null}
                </div>
              </td>
              <td>
                {examiner.submitted_at ? (
                  <span className={styles.submittedText}>Submitted</span>
                ) : (
                  <Chip tone="neutral">Not set</Chip>
                )}
              </td>
              <td className={styles.actionsCell}>
                <div className={styles.rowActions}>
                  <Button
                    variant="quiet"
                    size="compact"
                    onClick={() => onAvailability(examiner)}
                  >
                    <CalendarClock size={14} strokeWidth={1.5} aria-hidden="true" />
                    <span>Times</span>
                  </Button>
                  <Button
                    variant="quiet"
                    size="compact"
                    onClick={() => onEdit(examiner)}
                  >
                    <Pencil size={14} strokeWidth={1.5} aria-hidden="true" />
                    <span>Edit</span>
                  </Button>
                  <Button
                    variant="quiet"
                    size="compact"
                    onClick={() => onToggleActive(examiner)}
                  >
                    {examiner.active ? (
                      <>
                        <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />
                        <span>Remove</span>
                      </>
                    ) : (
                      <>
                        <RotateCcw size={14} strokeWidth={1.5} aria-hidden="true" />
                        <span>Restore</span>
                      </>
                    )}
                  </Button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface RoomTableProps {
  rooms: Array<Room>;
  showInactive: boolean;
  onAdd: () => void;
  onEdit: (room: Room) => void;
  onAvailability: (room: Room) => void;
  onToggleActive: (room: Room) => void;
}

export function RoomTable({
  rooms,
  showInactive,
  onAdd,
  onEdit,
  onAvailability,
  onToggleActive,
}: RoomTableProps) {
  if (rooms.length === 0) {
    return (
      <Empty
        title={showInactive ? 'No rooms match this view.' : 'No rooms yet.'}
        description="Add rooms one by one or import a CSV file."
        actions={
          <Button variant="primary" onClick={onAdd}>
            Add room
          </Button>
        }
      />
    );
  }

  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Code</th>
            <th scope="col">Name</th>
            <th scope="col">Status</th>
            <th scope="col" className={styles.actionsCell}>
              Actions
            </th>
          </tr>
        </thead>
        <tbody>
          {rooms.map((room) => (
            <tr
              key={room.id}
              className={room.active ? undefined : styles.rowInactive}
            >
              <td className={styles.codeCell}>{room.code}</td>
              <td className={styles.nameCell}>{room.name}</td>
              <td>
                {room.active ? (
                  <Chip tone="published">Active</Chip>
                ) : (
                  <Chip tone="neutral">Removed</Chip>
                )}
              </td>
              <td className={styles.actionsCell}>
                <div className={styles.rowActions}>
                  <Button
                    variant="quiet"
                    size="compact"
                    onClick={() => onAvailability(room)}
                  >
                    <CalendarClock size={14} strokeWidth={1.5} aria-hidden="true" />
                    <span>Times</span>
                  </Button>
                  <Button
                    variant="quiet"
                    size="compact"
                    onClick={() => onEdit(room)}
                  >
                    <Pencil size={14} strokeWidth={1.5} aria-hidden="true" />
                    <span>Edit</span>
                  </Button>
                  <Button
                    variant="quiet"
                    size="compact"
                    onClick={() => onToggleActive(room)}
                  >
                    {room.active ? (
                      <>
                        <Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />
                        <span>Remove</span>
                      </>
                    ) : (
                      <>
                        <RotateCcw size={14} strokeWidth={1.5} aria-hidden="true" />
                        <span>Restore</span>
                      </>
                    )}
                  </Button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
