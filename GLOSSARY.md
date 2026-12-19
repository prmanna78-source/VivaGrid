# VivaGrid

Scheduling project vivas for one college department, and repairing the timetable when plans change.

## Language

**Round**:
One viva season, with its own dates, people, rooms and timetables.
_Avoid_: session, event, batch

**Viva**:
The examination one student needs. It exists whether or not it has been placed.
_Avoid_: exam, defence, appointment

**Slot**:
A fixed start and end time in a round when vivas can happen.
_Avoid_: period, time block

**Guide**:
The examiner who supervised a student's project and so may never examine that student.
_Avoid_: supervisor, mentor

**Booking**:
A viva placed in one slot and one room with two examiners.
_Avoid_: assignment, allocation, event

**Timetable**:
All the bookings of a round plus its unscheduled students, as a draft or as published.
_Avoid_: schedule (as a noun), version, plan

**Conflict**:
A booking that breaks a rule as things stand today.
_Avoid_: violation, clash, error

**Change**:
A new fact about who or what is unavailable, or a student withdrawing. A postponed viva is a student being unavailable for a slot, not a withdrawal.
_Avoid_: cancellation (it hides which of the two is meant)

**Repair**:
Producing a valid timetable from an existing one after changes, altering as few bookings as possible.
_Avoid_: reschedule, regenerate

**Moved booking**:
A booking whose slot, room or either examiner differs from the timetable it came from.

**Pinned booking**:
A booking the coordinator placed by hand, which later runs leave alone.
_Avoid_: locked, fixed

**Frozen booking**:
A booking that has started or starts too soon to move.

**Goal**:
What a newly generated timetable is best at: fairest, fewest examiner days, or earliest finish.
_Avoid_: strategy, mode

**Reason**:
Why a particular student is unscheduled.

**Notice**:
A message telling one person what changed for them when a timetable was published.
_Avoid_: notification, alert

**Reschedule request**:
A person saying they can't make a booked viva, with a reason, for the coordinator to act on.
_Avoid_: cancellation, swap request

**Private link**:
A personal address that opens one student's or examiner's own page without a password.
_Avoid_: magic link, invite
