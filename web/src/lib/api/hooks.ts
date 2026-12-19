'use client';

import useSWR from 'swr';
import { api } from './client';
import type {
  Conflict,
  EmailStatus,
  Examiner,
  Me,
  Room,
  RoundDetail,
  RoundRequest,
  Student,
  Timetable,
  TimetableSummary,
} from './types';

export const apiKeys = {
  me: () => '/me' as const,
  rounds: () => '/rounds' as const,
  round: (roundId: string) => `/rounds/${roundId}`,
  students: (roundId: string) => `/rounds/${roundId}/students`,
  examiners: (roundId: string) => `/rounds/${roundId}/examiners`,
  rooms: (roundId: string) => `/rounds/${roundId}/rooms`,
  timetables: (roundId: string) => `/rounds/${roundId}/timetables`,
  timetable: (roundId: string, number: number) =>
    `/rounds/${roundId}/timetables/${number}`,
  conflicts: (roundId: string) => `/rounds/${roundId}/conflicts`,
  requests: (roundId: string) => `/rounds/${roundId}/requests`,
  emails: (roundId: string) => `/rounds/${roundId}/emails`,
  links: (roundId: string) => `/rounds/${roundId}/links`,
  compare: (roundId: string, a: number, b: number) =>
    `/rounds/${roundId}/timetables/compare?a=${a}&b=${b}`,
};

function fetcher<T>(path: string): Promise<T> {
  return api<T>(path);
}

function roundKey(
  id: string | null | undefined,
  build: (roundId: string) => string,
): string | null {
  return id ? build(id) : null;
}

export function useMe() {
  return useSWR<Me>(apiKeys.me(), fetcher);
}

export function useRound(id: string | null | undefined) {
  return useSWR<RoundDetail>(roundKey(id, apiKeys.round), fetcher);
}

export function useStudents(id: string | null | undefined) {
  return useSWR<Array<Student>>(roundKey(id, apiKeys.students), fetcher);
}

export function useExaminers(id: string | null | undefined) {
  return useSWR<Array<Examiner>>(roundKey(id, apiKeys.examiners), fetcher);
}

export function useRooms(id: string | null | undefined) {
  return useSWR<Array<Room>>(roundKey(id, apiKeys.rooms), fetcher);
}

export function useTimetables(id: string | null | undefined) {
  return useSWR<Array<TimetableSummary>>(roundKey(id, apiKeys.timetables), fetcher);
}

export function useTimetable(
  id: string | null | undefined,
  number: number | null | undefined,
) {
  const key =
    id && number !== null && number !== undefined && Number.isFinite(number)
      ? apiKeys.timetable(id, number)
      : null;
  return useSWR<Timetable>(key, fetcher);
}

export function useConflicts(id: string | null | undefined) {
  return useSWR<Array<Conflict>>(roundKey(id, apiKeys.conflicts), fetcher);
}

export function useRequests(id: string | null | undefined) {
  return useSWR<Array<RoundRequest>>(roundKey(id, apiKeys.requests), fetcher);
}

export function useEmails(id: string | null | undefined) {
  return useSWR<EmailStatus>(roundKey(id, apiKeys.emails), fetcher);
}
