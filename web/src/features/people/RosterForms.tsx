'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { Button, Dialog, ErrorNote, Field, Select } from '@/components/ui';
import { api } from '@/lib/api/client';
import type {
  Examiner,
  ExaminerIn,
  ExaminerPatch,
  Room,
  RoomIn,
  RoomPatch,
  Student,
  StudentIn,
  StudentPatch,
} from '@/lib/api/types';
import {
  formatCsvSubjects,
  getFieldErrors,
  parseSubjects,
  toErrorLike,
} from './helpers';
import styles from './people.module.css';

interface StudentDialogProps {
  roundId: string;
  open: boolean;
  student: Student | null;
  activeExaminers: Array<Examiner>;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function StudentDialog({
  roundId,
  open,
  student,
  activeExaminers,
  onClose,
  onSaved,
}: StudentDialogProps) {
  const [code, setCode] = useState(student?.code ?? '');
  const [name, setName] = useState(student?.name ?? '');
  const [subject, setSubject] = useState(student?.subject ?? '');
  const [guideId, setGuideId] = useState(
    student ? String(student.guide_id) : activeExaminers[0] ? String(activeExaminers[0].id) : '',
  );
  const [email, setEmail] = useState(student?.email ?? '');
  const [phone, setPhone] = useState(student?.phone ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const fields = getFieldErrors(error);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const parsedGuideId = Number(guideId);
    try {
      if (student) {
        const body: StudentPatch = {
          code: code.trim(),
          name: name.trim(),
          subject: subject.trim(),
          guide_id: parsedGuideId,
          email: email.trim() || null,
          phone: phone.trim() || null,
        };
        await api(`/rounds/${roundId}/students/${student.id}`, {
          method: 'PATCH',
          body,
        });
        onSaved(`Saved ${name.trim()}.`);
      } else {
        const body: StudentIn = {
          code: code.trim(),
          name: name.trim(),
          subject: subject.trim(),
          guide_id: parsedGuideId,
          email: email.trim() || null,
          phone: phone.trim() || null,
        };
        await api(`/rounds/${roundId}/students`, {
          method: 'POST',
          body,
        });
        onSaved(`Added ${name.trim()}.`);
      }
      onClose();
    } catch (error_) {
      setError(error_);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={student ? `Edit student ${student.code}` : 'Add student'}
      footer={
        <div className={styles.dialogFooterEnd}>
          <Button variant="quiet" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="student-form"
            busy={busy}
            disabled={activeExaminers.length === 0}
          >
            {student ? 'Save changes' : 'Add student'}
          </Button>
        </div>
      }
    >
      <form
        id="student-form"
        className={styles.formGrid}
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
      >
        <ErrorNote error={toErrorLike(error)} />
        <div className={styles.formRow}>
          <Field
            label="Code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
            maxLength={40}
            error={fields.code}
            placeholder="23CS001"
          />
          <Field
            label="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={120}
            error={fields.name}
          />
        </div>
        <div className={styles.formRow}>
          <Field
            label="Subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            required
            maxLength={80}
            error={fields.subject}
            placeholder="Databases"
          />
          <Select
            label="Guide"
            value={guideId}
            onChange={(e) => setGuideId(e.target.value)}
            required
            error={fields.guide_id}
          >
            {activeExaminers.map((examiner) => (
              <option key={examiner.id} value={examiner.id}>
                {examiner.name} ({examiner.code})
              </option>
            ))}
          </Select>
        </div>
        <div className={styles.formRow}>
          <Field
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fields.email}
            hint="Optional. Used to send notices."
          />
          <Field
            label="Phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            error={fields.phone}
            hint="Optional. 10 digits or +country code."
          />
        </div>
      </form>
    </Dialog>
  );
}

interface ExaminerDialogProps {
  roundId: string;
  open: boolean;
  examiner: Examiner | null;
  defaultDailyLimit: number;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function ExaminerDialog({
  roundId,
  open,
  examiner,
  defaultDailyLimit,
  onClose,
  onSaved,
}: ExaminerDialogProps) {
  const [code, setCode] = useState(examiner?.code ?? '');
  const [name, setName] = useState(examiner?.name ?? '');
  const [subjectsRaw, setSubjectsRaw] = useState(
    examiner ? formatCsvSubjects(examiner.subjects) : '',
  );
  const [dailyLimitRaw, setDailyLimitRaw] = useState(
    examiner?.daily_limit !== null && examiner?.daily_limit !== undefined
      ? String(examiner.daily_limit)
      : '',
  );
  const [email, setEmail] = useState(examiner?.email ?? '');
  const [phone, setPhone] = useState(examiner?.phone ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const fields = getFieldErrors(error);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const subjects = parseSubjects(subjectsRaw);
    const dailyLimit =
      dailyLimitRaw.trim() === '' ? null : Number(dailyLimitRaw.trim());
    try {
      if (examiner) {
        const body: ExaminerPatch = {
          code: code.trim(),
          name: name.trim(),
          subjects,
          daily_limit: dailyLimit,
          email: email.trim() || null,
          phone: phone.trim() || null,
        };
        await api(`/rounds/${roundId}/examiners/${examiner.id}`, {
          method: 'PATCH',
          body,
        });
        onSaved(`Saved ${name.trim()}.`);
      } else {
        const body: ExaminerIn = {
          code: code.trim(),
          name: name.trim(),
          subjects,
          daily_limit: dailyLimit,
          email: email.trim() || null,
          phone: phone.trim() || null,
        };
        await api(`/rounds/${roundId}/examiners`, {
          method: 'POST',
          body,
        });
        onSaved(`Added ${name.trim()}.`);
      }
      onClose();
    } catch (error_) {
      setError(error_);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={examiner ? `Edit examiner ${examiner.code}` : 'Add examiner'}
      footer={
        <div className={styles.dialogFooterEnd}>
          <Button variant="quiet" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="examiner-form" busy={busy}>
            {examiner ? 'Save changes' : 'Add examiner'}
          </Button>
        </div>
      }
    >
      <form
        id="examiner-form"
        className={styles.formGrid}
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
      >
        <ErrorNote error={toErrorLike(error)} />
        <div className={styles.formRow}>
          <Field
            label="Code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
            maxLength={40}
            error={fields.code}
            placeholder="EX01"
          />
          <Field
            label="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={120}
            error={fields.name}
          />
        </div>
        <Field
          label="Subjects"
          value={subjectsRaw}
          onChange={(e) => setSubjectsRaw(e.target.value)}
          required
          error={fields.subjects}
          hint="Separate subjects with commas or |."
          placeholder="Databases, Machine Learning"
        />
        <Field
          label="Daily limit"
          type="number"
          min={0}
          max={20}
          value={dailyLimitRaw}
          onChange={(e) => setDailyLimitRaw(e.target.value)}
          error={fields.daily_limit}
          hint={`Leave blank to use the round default (${defaultDailyLimit} per day).`}
        />
        <div className={styles.formRow}>
          <Field
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fields.email}
            hint="Optional. Used to send notices."
          />
          <Field
            label="Phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            error={fields.phone}
            hint="Optional. 10 digits or +country code."
          />
        </div>
      </form>
    </Dialog>
  );
}

interface RoomDialogProps {
  roundId: string;
  open: boolean;
  room: Room | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function RoomDialog({
  roundId,
  open,
  room,
  onClose,
  onSaved,
}: RoomDialogProps) {
  const [code, setCode] = useState(room?.code ?? '');
  const [name, setName] = useState(room?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const fields = getFieldErrors(error);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (room) {
        const body: RoomPatch = {
          code: code.trim(),
          name: name.trim(),
        };
        await api(`/rounds/${roundId}/rooms/${room.id}`, {
          method: 'PATCH',
          body,
        });
        onSaved(`Saved ${name.trim()}.`);
      } else {
        const body: RoomIn = {
          code: code.trim(),
          name: name.trim(),
        };
        await api(`/rounds/${roundId}/rooms`, {
          method: 'POST',
          body,
        });
        onSaved(`Added ${name.trim()}.`);
      }
      onClose();
    } catch (error_) {
      setError(error_);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={room ? `Edit room ${room.code}` : 'Add room'}
      footer={
        <div className={styles.dialogFooterEnd}>
          <Button variant="quiet" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="room-form" busy={busy}>
            {room ? 'Save changes' : 'Add room'}
          </Button>
        </div>
      }
    >
      <form
        id="room-form"
        className={styles.formGrid}
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
      >
        <ErrorNote error={toErrorLike(error)} />
        <div className={styles.formRow}>
          <Field
            label="Code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
            maxLength={40}
            error={fields.code}
            placeholder="R01"
          />
          <Field
            label="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={120}
            error={fields.name}
            placeholder="Seminar Hall"
          />
        </div>
      </form>
    </Dialog>
  );
}
